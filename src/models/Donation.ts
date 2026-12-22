import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type DonationStatus = 'paid' | 'canceled' | 'failed' | 'refunded' | 'expired';

export interface Donation extends Document {
  /** Authenticated donor who made the donation; null for guest donations. */
  userId: mongoose.Types.ObjectId | null;
  name: string;
  email: string;
  /** Amount in minor currency units (e.g. cents for USD). */
  amountMinor: number;
  currency: string;
  status: DonationStatus;
  /** Stripe Checkout Session id (unique). */
  stripeSessionId: string;
  /** Stripe PaymentIntent id (populated after payment). */
  stripePaymentIntentId?: string;
  paidAt?: Date;
  createdAt: Date;
  /** When true, donor name is shown as "Anonymous" everywhere except success page. */
  isAnonymous: boolean;
  /** Optional message attached to the donation (max 200 chars). */
  message: string;
  /** Stripe Customer id (set when a logged-in user's customer is created/reused). */
  stripeCustomerId?: string;
}

const DonationSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'user',
      default: null,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    amountMinor: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'usd', uppercase: true },
    status: {
      type: String,
      required: true,
      default: 'canceled',
      enum: ['paid', 'canceled', 'failed', 'refunded', 'expired'],
      index: true,
    },
    stripeSessionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    stripePaymentIntentId: { type: String, index: true },
    paidAt: { type: Date },
    isAnonymous: { type: Boolean, default: false },
    message: { type: String, default: '', maxlength: 200 },
  },
  { timestamps: { createdAt: 'createdAt', updatedAt: false } },
);

/**
 * Ensure the unique index on stripeSessionId exists at startup so duplicate
 * Checkout sessions cannot create duplicate donation records (webhook
 * idempotency is enforced at the database level).
 */
DonationSchema.post('init', () => {
  // Index is ensured explicitly in config/db.ts to avoid relying on auto-index
  // in production.
});

export const Donation: Model<Donation> =
  mongoose.models.Donation || mongoose.model<Donation>('Donation', DonationSchema);

export default Donation;
