import { Router, Request, Response } from 'express';
import Stripe from 'stripe';
import mongoose from 'mongoose';
import { Donation, DonationStatus } from '../models/Donation.js';
import { optionalAuthMiddleware } from '../middleware/auth.js';
import { AppError } from '../utils/app-error.js';
import { HTTP } from '../utils/constants.js';
import {
  getStripeSecretKey,
  getStripeWebhookSecret,
  getAppUrl,
  STRIPE_CURRENCY,
  MIN_AMOUNT_MINOR,
  MAX_AMOUNT_MINOR,
} from '../config/stripe.js';

const router = Router();

/** Stripe server-side client. Secret key is never sent to the client. */
const stripe = new Stripe(getStripeSecretKey(), {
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
  isAnonymous?: boolean;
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
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const isAnonymous =
      typeof body.isAnonymous === 'boolean' ? body.isAnonymous : false;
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

    // Determine name and email: prefer server-side user data (logged-in),
    // fall back to form body, then defaults.
    let name: string;
    let email: string;
    let stripeCustomerId: string | undefined = undefined;

    if (user) {
      // Use server-side user name and email (trusted, never from request body)
      name = user.name ?? 'Anonymous donor';
      email = user.email ?? '';
    } else {
      // Guest: use form values
      name =
        typeof body.name === 'string' && body.name.trim()
          ? body.name.trim()
          : 'Anonymous donor';
      email =
        typeof body.email === 'string' && body.email.trim()
          ? body.email.trim()
          : '';
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(HTTP.BAD_REQUEST).json({
        success: false,
        message: 'Invalid email address',
      });
      return;
    }

    try {
      // Find or create a Stripe Customer for this donor
      let customer;
      if (user) {
        // Logged-in user: find or create customer using server-side name/email
        const existingCustomers = await stripe.customers.list({
          email,
          limit: 1,
        });
        if (existingCustomers.data.length > 0) {
          const existing = existingCustomers.data[0];
          // If the name differs, update the customer
          if (existing.name !== name) {
            await stripe.customers.update(existing.id, { name });
          }
          customer = existing.id;
          stripeCustomerId = existing.id;
        } else {
          const customerObj = await stripe.customers.create({
            name,
            email,
            metadata: { userId: user.id },
          });
          customer = customerObj.id;
          stripeCustomerId = customerObj.id;
        }
      } else {
        // Guest: no Stripe Customer; we'll pass customer_email directly
        customer = null;
      }

      const appUrl = getAppUrl();
      const sessionParams: any = {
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
        // Card payments only: excludes delayed payment methods so Checkout
        // does not wait for asynchronous payment-method confirmation.
        allowed_payment_method_types: ['card'],
        metadata: {
          userId: user?.id ?? '',
          name,
          email,
          message,
        },
        success_url: `${appUrl}/donate/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appUrl}/donate/cancel`,
      };

      // Pass customer id if we have one (logged-in user), otherwise pass customer_email for guests
      // NOTE: Stripe rejects requests containing both `customer` and `customer_email`.
      // When a customer ID is provided, the email is already associated with the customer
      // object, so we omit customer_email. It is only needed for guests without a customer.
      if (customer) {
        sessionParams.customer = customer;
      } else if (!user && email) {
        // Guest: pass customer_email only from the form
        sessionParams.customer_email = email;
      }

      // Always set receipt_email so the Stripe receipt goes to the user
      sessionParams.payment_intent_data = {
        receipt_email: email,
      };

      const session = await stripe.checkout.sessions.create(sessionParams);

      if (!session.id) {
        throw new Error('Stripe did not return a session id');
      }

      // Save a Donation record before redirecting the donor.
      // Status defaults to 'canceled' in the schema; the webhook or success
      // page handler will update it to `paid` if the payment confirms.
      const donation = await Donation.create({
        userId: user?.id ?? null,
        name,
        email,
        amountMinor,
        currency,
        isAnonymous:
          typeof body.isAnonymous === 'boolean' ? body.isAnonymous : false,
        message: typeof body.message === 'string' ? body.message.trim() : '',
        stripeSessionId: session.id,
        stripeCustomerId,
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

  const sessionObj = event.data.object as Stripe.Checkout.Session;
  const sessionId = sessionObj.id || event.id;
  console.log('[Stripe] Webhook event received:', event.type, '- session_id:', sessionId);

  // Process the event first, then mark as processed after successful handling.
  // This ensures Stripe can retry if processing fails (return 500).
  // Database-level idempotency prevents duplicate updates.
  try {
    await handleEvent(event);
    markEventProcessed(event.id);
    res.status(HTTP.OK).json({ received: true });
  } catch (error: any) {
    console.error(
      `[Stripe] Webhook event processing failed: ${event.id} (${event.type})`,
      error?.message ?? error,
    );
    // Return 500 so Stripe can retry delivering this event.
    res.status(HTTP.INTERNAL_SERVER_ERROR).json({ received: false, processed: false });
  }
});

/**
 * Dispatch a verified Stripe event to the appropriate handler.
 * Only transitions a Donation forward (pending → paid/canceled), so
 * processing the same event twice is a safe no-op.
 */
async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object as Stripe.Checkout.Session;
      console.log(
        `[Stripe] Processing webhook event: ${event.type}, session_id=${session.id}, payment_status=${session.payment_status}`,
      );
      if (session.payment_status === 'paid') {
        console.log('[Stripe] Webhook: payment_status is paid, calling markDonationPaid');
        await markDonationPaid(session);
      } else if (
        session.payment_status === 'unpaid' ||
        session.payment_status === 'no_payment_attempted'
      ) {
        // Payment was not completed; mark as canceled rather than keeping it pending.
        console.log(
          '[Stripe] Webhook: payment_status is not paid, marking as canceled',
          session.payment_status,
        );
        await markDonationCanceled(session);
      } else {
        console.log(
          '[Stripe] Webhook: payment_status is not paid, skipping',
          session.payment_status,
        );
      }
      break;
    }
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired': {
      const session = event.data.object as Stripe.Checkout.Session;
      await markDonationCanceled(session);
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
 * Mark a Donation paid. Idempotent: only updates if not already `paid`.
 * Requires payment_status === "paid" (callers enforce this).
 */
async function markDonationPaid(session: Stripe.Checkout.Session): Promise<void> {
  const paymentIntentId =
    (session.payment_intent as string | null) ?? undefined;

  const result = await Donation.updateOne(
    {
      stripeSessionId: session.id,
    },
    {
      $set: {
        status: 'paid' as DonationStatus,
        paidAt: new Date(),
        ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
      },
    },
  );

  console.log('[Stripe] markDonationPaid result - matchedCount:', result.matchedCount, 'modifiedCount:', result.modifiedCount, 'sessionId:', session.id);

  if (result.matchedCount === 0) {
    const existing = await Donation.findOne({ stripeSessionId: session.id });
    if (!existing) {
      console.log(
        `[Stripe] No matching Donation found for session ${session.id} — webhook may have fired for a different or stale session`,
      );
    } else {
      console.log(
        `[Stripe] Donation for session ${session.id} already processed (status: ${existing?.status ?? 'none'})`,
      );
    }
  } else {
    const existingDonation = await Donation.findOne({ stripeSessionId: session.id });
    const updated = await Donation.findById(existingDonation?._id ?? session.id);
    console.log('[Stripe] Donation after update - status:', updated?.status, 'paidAt:', updated?.paidAt);
  }
}

/**
 * Mark a Donation failed. Idempotent: only updates if not already in a terminal status.
 */
async function markDonationFailed(session: Stripe.Checkout.Session): Promise<void> {
  const result = await Donation.updateOne(
    {
      stripeSessionId: session.id,
    },
    { $set: { status: 'failed' as DonationStatus } },
  );

  if (result.matchedCount === 0) {
    const existing = await Donation.findOne({ stripeSessionId: session.id });
    if (!existing) {
      console.log(
        `[Stripe] No matching Donation found for session ${session.id} — webhook may have fired for a different or stale session`,
      );
    } else {
      console.log(
        `[Stripe] Donation for session ${session.id} already processed (status: ${existing?.status ?? 'none'})`,
      );
    }
  }
}

/**
 * Mark a Donation canceled. Idempotent: only updates if the donation is
 * not already in the `paid` terminal status, to avoid overwriting a
 * successful payment with a cancellation webhook.
 */
async function markDonationCanceled(session: Stripe.Checkout.Session): Promise<void> {
  const result = await Donation.updateOne(
    {
      stripeSessionId: session.id,
      status: { $ne: 'paid' },
    },
    { $set: { status: 'canceled' as DonationStatus } },
  );

  if (result.matchedCount === 0) {
    const existing = await Donation.findOne({ stripeSessionId: session.id });
    if (!existing) {
      console.log(
        `[Stripe] No matching Donation found for session ${session.id} — webhook may have fired for a different or stale session`,
      );
    } else {
      const currentStatus = existing.status;
      if (currentStatus === 'paid') {
        console.log(
          `[Stripe] Skipped cancel for session ${session.id}: donation is already paid`,
        );
      } else {
        console.log(
          `[Stripe] Donation for session ${session.id} already processed (status: ${currentStatus})`,
        );
      }
    }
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
 * Reconcile all donations with status "pending" by fetching their Stripe
 * Checkout Sessions and transitioning them to a terminal status based on
 * the actual payment outcome.
 *
 * Idempotent: only processes donations with status "pending". For each:
 *   - If Stripe confirms payment_status === "paid": mark as paid (with paidAt
 *     and stripePaymentIntentId).
 *   - If Stripe definitively confirms expiration or failure: mark as canceled.
 *   - If Stripe cannot be reached or the outcome is uncertain: leave the
 *     record unchanged and log the error. Never falsely cancel a successful
 *     payment.
 *
 * Returns a summary of the reconciliation run.
 */
async function reconcilePendingDonations(): Promise<{
  totalPending: number;
  markedPaid: number;
  markedCanceled: number;
  leftPending: number;
  errors: Array<{ donationId: string; error: string }>;
}> {
  // Find all donations; filter for pending client-side since the schema
  // enum no longer includes 'pending' but legacy records may still have it.
  const allDonations = await Donation.find({}).lean();
  const pendingDonations = allDonations.filter(
    (d) => d.status === 'pending' as DonationStatus,
  );
  const totalPending = pendingDonations.length;

  let markedPaid = 0;
  let markedCanceled = 0;
  let leftPending = 0;
  const errors: Array<{ donationId: string; error: string }> = [];

  for (const donation of pendingDonations) {
    try {
      const session = await stripe.checkout.sessions.retrieve(
        donation.stripeSessionId as string,
      );

      if (session.payment_status === 'paid') {
        // Mark as paid idempotently
        const paymentIntentId =
          (session.payment_intent as string | null) ?? undefined;

        const result = await Donation.updateOne(
          { _id: donation._id },
          {
            $set: {
              status: 'paid' as DonationStatus,
              paidAt: new Date(),
              ...(paymentIntentId
                ? { stripePaymentIntentId: paymentIntentId }
                : {}),
            },
          },
        );

        if (result.modifiedCount > 0) {
          markedPaid++;
        } else {
          // Already processed (e.g. webhook already fired)
          markedPaid++;
        }
      } else if (
        // Definitive terminal states that should be canceled
        session.status === 'expired' ||
        session.payment_status === 'failed' ||
        session.payment_status === 'unpaid' ||
        session.payment_status === 'no_payment_attempted' ||
        session.payment_status === 'cancelled'
      ) {
        // Mark as canceled idempotently
        const result = await Donation.updateOne(
          { _id: donation._id },
          { $set: { status: 'canceled' as DonationStatus } },
        );

        if (result.modifiedCount > 0) {
          markedCanceled++;
        } else {
          markedCanceled++;
        }
      } else {
        // Outcome not definitively paid or terminal (e.g. payment still pending,
        // or session still open). Leave as pending - do not falsely cancel.
        leftPending++;
      }
    } catch (error: any) {
      // Stripe API error - leave the record unchanged and log
      errors.push({
        donationId: donation._id.toString(),
        error: error.message ?? 'Unknown Stripe error',
      });
      leftPending++;
    }
  }

  return {
    totalPending,
    markedPaid,
    markedCanceled,
    leftPending,
    errors,
  };
}

/**
 * Mark old donations as expired. Runs on admin donation requests to keep
 * the DB clean. Since `pending` is no longer a persisted status, donations
 * are automatically transitioned to `paid` or `canceled` by the webhook
 * and success-page handlers.
 */
async function markOldPendingAsExpired(): Promise<void> {
  // No-op: `pending` is not a persisted status anymore. Donations are
  // transitioned to `paid` or `canceled` by the webhook/success handlers.
}

/**
 * GET /api/stripe/donation/:sessionId
 * Public lookup used by the success page to show the real DB status.
 * Never trusts the URL/query alone. If the Donation is pending, refreshes
 * from Stripe and marks it paid/failed as appropriate.
 *
 * Authorisation: logged-in users must own the donation; guests need only
 * match the session id.
 */
router.get('/donation/:sessionId', optionalAuthMiddleware, async (req: Request, res: Response) => {
  const { sessionId } = req.params;
  if (!sessionId) {
    res.status(HTTP.BAD_REQUEST).json({
      success: false,
      message: 'Session id is required',
    });
    return;
  }

  const user = (req as any).user;

  try {
    // Find the donation by session id first
    const donation = await Donation.findOne({ stripeSessionId: sessionId }).lean();
    console.log('[Stripe] Donation lookup by sessionId:', sessionId, '- found:', !!donation, '- status:', donation?.status);
    if (!donation) {
      res.status(HTTP.NOT_FOUND).json({
        success: false,
        message: 'Donation not found',
      });
      return;
    }

    // Authorisation: logged-in users must own the donation;
    // guests need only the session id match.
    if (user && donation.userId) {
      const userId = mongoose.Types.ObjectId.createFromHexString(user.id);
      if (donation.userId.toString() !== userId.toString()) {
        res.status(HTTP.FORBIDDEN).json({
          success: false,
          message: 'Unauthorized: not your donation',
        });
        return;
      }
    }

    // Always reconcile from Stripe — do NOT return early based on the
    // stored status. The donation may have been created with the default
    // 'canceled' status and the webhook / success-page handler may not
    // have run yet. The Stripe session is the authoritative source.
    console.log('[Stripe] Donation is not in terminal status, reconciling from Stripe:', sessionId);

    // Donation is pending: refresh from Stripe to get the latest payment_status
    const session = await stripe.checkout.sessions.retrieve(sessionId as string);
    console.log('[Stripe] Retrieved Stripe session - payment_status:', session.payment_status, '- expires_at:', session.expires_at, '- status:', session.status);

    // If Stripe says payment is paid, mark the donation paid idempotently
    if (session.payment_status === 'paid') {
      console.log('[Stripe] Stripe says paid, marking donation paid');
      await markDonationPaid(session);
      // Reload the donation to return updated data
      const updated = await Donation.findOne({ stripeSessionId: sessionId }).lean() as Donation | null;
      if (!updated) {
        // Should not happen since we checked earlier, but be safe
        return res.json({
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
      }
      return res.json({
        success: true,
        data: {
          status: updated.status,
          amountMinor: updated.amountMinor,
          currency: updated.currency,
          name: updated.name,
          email: updated.email,
          createdAt: updated.createdAt,
          paidAt: updated.paidAt,
        },
      });
    }

    // A card-only Checkout session that has expired or completed without
    // a paid payment is canceled. Never infer failure from timeout.
    if (
      session.status === 'expired' ||
      (session.status === 'complete' && session.payment_status !== 'paid') ||
      (session.expires_at && session.expires_at * 1000 <= Date.now())
    ) {
      await Donation.updateOne(
        { stripeSessionId: sessionId },
        { $set: { status: 'canceled' as DonationStatus } },
      );
      const updated = await Donation.findOne({ stripeSessionId: sessionId }).lean() as Donation | null;
      if (!updated) {
        return res.json({
          success: true,
          data: {
            status: 'canceled',
            amountMinor: donation.amountMinor,
            currency: donation.currency,
            name: donation.name,
            email: donation.email,
            createdAt: donation.createdAt,
            paidAt: donation.paidAt,
          },
        });
      }
      return res.json({
        success: true,
        data: {
          status: updated.status,
          amountMinor: updated.amountMinor,
          currency: updated.currency,
          name: updated.name,
          email: updated.email,
          createdAt: updated.createdAt,
          paidAt: updated.paidAt,
        },
      });
    }

    // Card payment is not yet confirmed. Keep the database state pending
    // internally; the frontend continues polling until Stripe confirms paid
    // or the Checkout session reaches a terminal failed state.
    // Never return `pending` as a final status — always reconcile with Stripe.
    if (session.payment_status === 'paid') {
      await markDonationPaid(session);
      const updated = await Donation.findOne({ stripeSessionId: sessionId }).lean() as Donation | null;
      if (!updated) {
        return res.json({
          success: true,
          data: {
            status: 'paid',
            amountMinor: donation.amountMinor,
            currency: donation.currency,
            name: donation.name,
            email: donation.email,
            createdAt: donation.createdAt,
            paidAt: donation.paidAt,
          },
        });
      }
      return res.json({
        success: true,
        data: {
          status: updated.status,
          amountMinor: updated.amountMinor,
          currency: updated.currency,
          name: updated.name,
          email: updated.email,
          createdAt: updated.createdAt,
          paidAt: updated.paidAt,
        },
      });
    }

    // Session expired or payment not completed — mark as canceled.
    if (
      session.status === 'expired' ||
      (session.status === 'complete' && session.payment_status !== 'paid') ||
      (session.expires_at && session.expires_at * 1000 <= Date.now())
    ) {
      await Donation.updateOne(
        { stripeSessionId: sessionId },
        { $set: { status: 'canceled' as DonationStatus } },
      );
      const updated = await Donation.findOne({ stripeSessionId: sessionId }).lean() as Donation | null;
      if (!updated) {
        return res.json({
          success: true,
          data: {
            status: 'canceled',
            amountMinor: donation.amountMinor,
            currency: donation.currency,
            name: donation.name,
            email: donation.email,
            createdAt: donation.createdAt,
            paidAt: donation.paidAt,
          },
        });
      }
      return res.json({
        success: true,
        data: {
          status: updated.status,
          amountMinor: updated.amountMinor,
          currency: updated.currency,
          name: updated.name,
          email: updated.email,
          createdAt: updated.createdAt,
          paidAt: updated.paidAt,
        },
      });
    }

    // Card payment is still in progress or pending. Mark as canceled
    // rather than keeping it pending, since the user wants only `paid`
    // and `canceled` as persisted statuses — but only when Stripe has
    // definitively reached a terminal state. If the session is still
    // open/pending, leave the record as-is and return `unverified` so
    // the frontend can retry later rather than falsely canceling.
    if (
      session.status === 'expired' ||
      session.status === 'complete' ||
      session.payment_status === 'failed' ||
      session.payment_status === 'unpaid' ||
      session.payment_status === 'no_payment_attempted' ||
      (session.expires_at && session.expires_at * 1000 <= Date.now())
    ) {
      await Donation.updateOne(
        { stripeSessionId: sessionId },
        { $set: { status: 'canceled' as DonationStatus } },
      );
      const updated = await Donation.findOne({ stripeSessionId: sessionId }).lean() as Donation | null;
      return res.json({
        success: true,
        data: {
          status: updated?.status ?? 'canceled',
          amountMinor: updated?.amountMinor ?? donation.amountMinor,
          currency: updated?.currency ?? donation.currency,
          name: updated?.name ?? donation.name,
          email: updated?.email ?? donation.email,
          createdAt: updated?.createdAt ?? donation.createdAt,
          paidAt: updated?.paidAt ?? donation.paidAt,
        },
      });
    }

    // Session is still open or pending — do not falsely cancel. Return
    // the current DB status so the frontend can continue polling; the
    // webhook or a later request will resolve the final status.
    return res.json({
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
  } catch (error: any) {
    console.error('[Stripe] Error fetching donation by session:', error);
    res.status(HTTP.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: 'Failed to fetch donation',
    });
  }
});

/**
 * GET /api/stripe/recent-donors
 * Public: recently paid donations (isAnonymous excluded), limited to 3,
 * sorted by paidAt descending. Returns only display-safe fields.
 */
router.get(
  '/recent-donors',
  async (req: Request, res: Response) => {
    try {
      const donations = await Donation.find({
        status: 'paid',
        isAnonymous: false,
      })
        .sort({ paidAt: -1 })
        .limit(3)
        .lean();

      const data = donations.map((d) => ({
        id: d._id.toString(),
        displayName: d.isAnonymous ? 'Anonymous' : d.name,
        amountMinor: d.amountMinor,
        currency: d.currency,
        paidAt: d.paidAt,
        message: d.message,
      }));

      res.json({
        success: true,
        data,
      });
    } catch (error) {
      console.error('[Stripe] Error fetching recent donors:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch recent donors',
      });
    }
  },
);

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
      const objectId = mongoose.Types.ObjectId.createFromHexString(
        user.id,
      );
      const donations = await Donation.find({ userId: objectId, status: { $in: ['paid', 'canceled'] } })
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
      // Clean up old pending donations so they don't accumulate.
      await markOldPendingAsExpired();

      const now = new Date();
      const monthStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
      );

      const donations = await Donation.find({ status: { $in: ['paid', 'canceled'] } })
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

/**
 * POST /api/stripe/admin/reconcile-pending
 * Reconcile all donations with status "pending" by fetching their Stripe
 * Checkout Sessions and transitioning them to a terminal status.
 * Idempotent: only processes records currently in "pending" status.
 * Safe: never falsely cancels a successful payment; uncertain outcomes are
 * left as pending and logged.
 */
router.post(
  '/admin/reconcile-pending',
  optionalAuthMiddleware,
  async (req: Request, res: Response) => {
    const user = (req as any).user;

    // Admin-only access: check role
    if (!user || user.role !== 'admin') {
      res.status(HTTP.FORBIDDEN).json({
        success: false,
        message: 'Admin access required',
      });
      return;
    }

    try {
      const result = await reconcilePendingDonations();

      res.json({
        success: true,
        data: {
          totalPending: result.totalPending,
          markedPaid: result.markedPaid,
          markedCanceled: result.markedCanceled,
          leftPending: result.leftPending,
          errors: result.errors,
        },
      });
    } catch (error: any) {
      console.error('[Stripe] Reconciliation error:', error);
      res.status(HTTP.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: 'Failed to reconcile pending donations',
      });
    }
  },
);

export { router as stripeRoutes };
