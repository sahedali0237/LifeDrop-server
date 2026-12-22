import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type DonationStatus = 'pending' | 'paid' | 'failed' | 'refunded';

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
      default: 'pending',
      enum: ['pending', 'paid', 'failed', 'refunded'],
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
