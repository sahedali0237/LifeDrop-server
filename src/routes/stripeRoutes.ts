import { Router, Request, Response } from 'express';
import Stripe from 'stripe';
import { Donation, DonationStatus } from '../models/Donation';
import { optionalAuthMiddleware } from '../middleware/auth';
import { AppError } from '../utils/app-error';
import { HTTP } from '../utils/constants';
import {
  getStripeWebhookSecret,
  getAppUrl,
  STRIPE_CURRENCY,
  MIN_AMOUNT_MINOR,
  MAX_AMOUNT_MINOR,
} from '../config/stripe';

const router = Router();

/** Stripe server-side client. Secret key is never sent to the client. */
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  // Use the Stripe API version pinned by the installed SDK. Omitting it lets
  // the SDK fall back to its bundled default version.
});

/**
 * In-memory record of recently processed webhook event IDs.
 * Provides a fast idempotency short-circuit for duplicate webhook deliveries
 * within the same server process. Database-level guards (below) are the
 * source of truth and survive restarts.
 */
const processedEvents = new Set<string>();
const EVENT_TTL_MS = 10 * 60 * 1000; // 10 minutes

/** Record an event id as processed (returns false if already seen). */
const markEventProcessed = (eventId: string): boolean => {
  if (processedEvents.has(eventId)) return false;
  processedEvents.add(eventId);
  setTimeout(() => processedEvents.delete(eventId), EVENT_TTL_MS);
  return true;
};

interface CheckoutBody {
  amountMinor?: unknown;
  currency?: unknown;
  name?: unknown;
  email?: unknown;
  message?: unknown;
}

/**
 * POST /api/stripe/checkout
 * Create a Stripe Checkout Session for a one-time donation and save a pending
 * Donation record. Guests are allowed; logged-in users are associated via userId.
 */
router.post(
  '/checkout',
  optionalAuthMiddleware,
  async (req: Request, res: Response) => {
    const user = (req as any).user;
    const body = (req.body ?? {}) as CheckoutBody;

    const amountMinor = Number(body.amountMinor);
    if (
      !Number.isInteger(amountMinor) ||
      amountMinor < MIN_AMOUNT_MINOR ||
      amountMinor > MAX_AMOUNT_MINOR
    ) {
      res.status(HTTP.BAD_REQUEST).json({
        success: false,
        message: `Amount must be a whole number between ${MIN_AMOUNT_MINOR} and ${MAX_AMOUNT_MINOR} minor units`,
      });
      return;
    }

    const currency =
      typeof body.currency === 'string' && body.currency.trim()
        ? body.currency.trim()
        : STRIPE_CURRENCY;

    const name =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : 'Anonymous donor';
    const email =
      typeof body.email === 'string' && body.email.trim()
        ? body.email.trim()
        : '';
    const message =
      typeof body.message === 'string' ? body.message.trim() : '';

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(HTTP.BAD_REQUEST).json({
        success: false,
        message: 'Invalid email address',
      });
      return;
    }

    try {
      const appUrl = getAppUrl();
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        currency,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: amountMinor,
              product_data: {
                name: 'LifeDrop donation',
                description: message || undefined,
              },
            },
          },
        ],
        // Intentionally do NOT set payment_method_types so Stripe's dashboard
        // dynamic payment methods apply.
        metadata: {
          userId: user?.id ?? '',
          name,
          email,
          message,
        },
        success_url: `${appUrl}/donate/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appUrl}/donate/cancel`,
      });

      if (!session.id) {
        throw new Error('Stripe did not return a session id');
      }

      // Save a pending Donation record before redirecting the donor.
      const donation = await Donation.create({
        userId: user?.id ?? null,
        name,
        email,
        amountMinor,
        currency,
        status: 'pending' as DonationStatus,
        stripeSessionId: session.id,
      });

      res.json({
        success: true,
        data: {
          url: session.url,
          sessionId: session.id,
          donationId: donation._id.toString(),
        },
      });
    } catch (error: any) {
      console.error('[Stripe] Checkout session creation error:', error);
      res.status(HTTP.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: error?.type === 'StripeError'
          ? 'Payment provider error. Please try again.'
          : 'Failed to create checkout session',
      });
    }
  },
);

/**
 * POST /api/stripe/webhook
 * Stripe webhook endpoint. Reads the raw body (captured by express.json's
 * `verify` option in app.ts) and verifies the signature before processing.
 */
router.post('/webhook', async (req: Request, res: Response) => {
  const signature = req.headers['stripe-signature'] as string | undefined;
  const rawBody = (req as any).rawBody;

  if (!signature || !rawBody || !Buffer.isBuffer(rawBody)) {
    res.status(HTTP.BAD_REQUEST).json({
      success: false,
      message: 'Missing Stripe signature or raw request body',
    });
    return;
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      getStripeWebhookSecret(),
    );
  } catch (error: any) {
    console.error('[Stripe] Webhook signature verification failed:', error.message);
    res.status(HTTP.BAD_REQUEST).json({
      success: false,
      message: 'Invalid webhook signature',
    });
    return;
  }

  // Idempotency: ignore duplicate deliveries of the same event.
  if (!markEventProcessed(event.id)) {
    console.log(`[Stripe] Duplicate webhook event ignored: ${event.id}`);
    res.status(HTTP.OK).json({ received: true });
    return;
  }

  try {
    await handleEvent(event);
    res.status(HTTP.OK).json({ received: true });
  } catch (error: any) {
    // Log webhook errors without leaking secrets or raw payloads.
    console.error(
      `[Stripe] Webhook event processing failed: ${event.id} (${event.type})`,
      error?.message ?? error,
    );
    // Return 200 so Stripe does not retry a permanently failing event;
    // the error is logged for operator investigation.
    res.status(HTTP.OK).json({ received: true, processed: false });
  }
});

/**
 * Dispatch a verified Stripe event to the appropriate handler.
 * Only transitions a Donation forward (pending → paid/failed/refunded), so
 * processing the same event twice is a safe no-op.
 */
async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status === 'paid') {
        await markDonationPaid(session);
      }
      break;
    }
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired': {
      const session = event.data.object as Stripe.Checkout.Session;
      await markDonationFailed(session);
      break;
    }
    case 'charge.refunded': {
      const charge = event.data.object as Stripe.Charge;
      await markDonationRefunded(charge.payment_intent as string | null);
      break;
    }
    default:
      // Unhandled event types are acknowledged but ignored.
      break;
  }
}

/**
 * Mark a Donation paid. Idempotent: only transitions from `pending`.
 * Requires payment_status === "paid" (callers enforce this).
 */
async function markDonationPaid(session: Stripe.Checkout.Session): Promise<void> {
  const paymentIntentId =
    (session.payment_intent as string | null) ?? undefined;

  const result = await Donation.updateOne(
    {
      stripeSessionId: session.id,
      status: 'pending',
    },
    {
      $set: {
        status: 'paid' as DonationStatus,
        paidAt: new Date(),
        ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
      },
    },
  );

  if (result.matchedCount === 0) {
    const existing = await Donation.findOne({ stripeSessionId: session.id });
    console.log(
      `[Stripe] Donation for session ${session.id} already processed (status: ${existing?.status ?? 'none'})`,
    );
  }
}

/**
 * Mark a Donation failed. Idempotent: only transitions from `pending`.
 */
async function markDonationFailed(session: Stripe.Checkout.Session): Promise<void> {
  const result = await Donation.updateOne(
    {
      stripeSessionId: session.id,
      status: 'pending',
    },
    { $set: { status: 'failed' as DonationStatus } },
  );

  if (result.matchedCount === 0) {
    const existing = await Donation.findOne({ stripeSessionId: session.id });
    console.log(
      `[Stripe] Donation for session ${session.id} already processed (status: ${existing?.status ?? 'none'})`,
    );
  }
}

/**
 * Mark a Donation refunded by Stripe PaymentIntent id. Idempotent.
 */
async function markDonationRefunded(paymentIntentId: string | null): Promise<void> {
  if (!paymentIntentId) return;

  const result = await Donation.updateOne(
    {
      stripePaymentIntentId: paymentIntentId,
      status: { $ne: 'refunded' },
    },
    { $set: { status: 'refunded' as DonationStatus } },
  );

  if (result.matchedCount === 0) {
    console.log(
      `[Stripe] No payable donation found for payment_intent ${paymentIntentId} (already refunded or not found)`,
    );
  }
}

/**
 * GET /api/stripe/donation/:sessionId
 * Public lookup used by the success page to show the real DB status.
 * Never trusts the URL/query alone.
 */
router.get('/donation/:sessionId', async (req: Request, res: Response) => {
  const { sessionId } = req.params;
  if (!sessionId) {
    res.status(HTTP.BAD_REQUEST).json({
      success: false,
      message: 'Session id is required',
    });
    return;
  }

  try {
    const donation = await Donation.findOne({ stripeSessionId: sessionId }).lean();
    if (!donation) {
      res.status(HTTP.NOT_FOUND).json({
        success: false,
        message: 'Donation not found',
      });
      return;
    }

    res.json({
      success: true,
      data: {
        status: donation.status,
        amountMinor: donation.amountMinor,
        currency: donation.currency,
        name: donation.name,
        email: donation.email,
        createdAt: donation.createdAt,
        paidAt: donation.paidAt,
      },
    });
  } catch (error) {
    console.error('[Stripe] Error fetching donation by session:', error);
    res.status(HTTP.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: 'Failed to fetch donation',
    });
  }
});

/**
 * GET /api/stripe/donations
 * Authenticated user's own donations (amount, date, status).
 */
router.get(
  '/donations',
  optionalAuthMiddleware,
  async (req: Request, res: Response) => {
    const user = (req as any).user;
    if (!user) {
      res.status(HTTP.UNAUTHORIZED).json({
        success: false,
        message: 'Authentication required',
      });
      return;
    }

    try {
      const objectId = (require('mongoose')).Types.ObjectId.createFromHexString(
        user.id,
      );
      const donations = await Donation.find({ userId: objectId })
        .sort({ createdAt: -1 })
        .lean();

      res.json({
        success: true,
        data: {
          donations: donations.map((d) => ({
            id: d._id.toString(),
            amountMinor: d.amountMinor,
            currency: d.currency,
            status: d.status,
            createdAt: d.createdAt,
            paidAt: d.paidAt,
            stripePaymentIntentId: d.stripePaymentIntentId,
          })),
        },
      });
    } catch (error) {
      console.error('[Stripe] Error fetching user donations:', error);
      res.status(HTTP.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: 'Failed to fetch donations',
      });
    }
  },
);

/**
 * GET /api/stripe/admin/donations
 * Admin-only: all donations with donor, email, amount, status, date,
 * Stripe payment id, and all-time / this-month totals.
 */
router.get(
  '/admin/donations',
  optionalAuthMiddleware,
  async (req: Request, res: Response) => {
    const user = (req as any).user;
    if (!user || user.role !== 'admin') {
      res.status(HTTP.FORBIDDEN).json({
        success: false,
        message: 'Admin access required',
      });
      return;
    }

    try {
      const now = new Date();
      const monthStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
      );

      const donations = await Donation.find({})
        .sort({ createdAt: -1 })
        .lean();
      const allTimeTotal = await Donation.aggregate([
        { $match: { status: 'paid' } },
        { $group: { _id: null, total: { $sum: '$amountMinor' } } },
      ]);
      const thisMonthTotal = await Donation.aggregate([
        {
          $match: {
            status: 'paid',
            createdAt: { $gte: monthStart },
          },
        },
        { $group: { _id: null, total: { $sum: '$amountMinor' } } },
      ]);

      res.json({
        success: true,
        data: {
          donations: donations.map((d) => ({
            id: d._id.toString(),
            donor: d.name,
            email: d.email,
            amountMinor: d.amountMinor,
            currency: d.currency,
            status: d.status,
            createdAt: d.createdAt,
            paidAt: d.paidAt,
            stripePaymentIntentId: d.stripePaymentIntentId,
            userId: d.userId?.toString() ?? null,
          })),
          totals: {
            allTimeMinor: (allTimeTotal[0]?.total ?? 0),
            thisMonthMinor: (thisMonthTotal[0]?.total ?? 0),
            currency: STRIPE_CURRENCY,
          },
        },
      });
    } catch (error) {
      console.error('[Stripe] Error fetching admin donations:', error);
      res.status(HTTP.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: 'Failed to fetch donations',
      });
    }
  },
);

export { router as stripeRoutes };
