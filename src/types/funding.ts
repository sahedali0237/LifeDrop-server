/**
 * Funding type definitions.
 * Mirrors the funding collection schema from database-architecture.md.
 *
 * Payment provider: Stripe (exclusive).
 * - Webhooks: deduplicate by Stripe event ID (`event.id`) to make
 *   retries idempotent.
 * - Currency: the original transaction currency is stored (BDT or USD);
 *   amounts are never combined across currencies or converted.
 */

/** Payment lifecycle states for a funding record. */
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'canceled';

/** Currencies supported by Stripe funding records. */
export type PaymentCurrency = 'BDT' | 'USD';

/** Payment providers supported by the backend. */
export type PaymentProvider = 'stripe';

export interface Funding {
  _id?: string;
  userId: string;
  userName: string;
  amount: number;
  /** Original transaction currency; never converted. */
  currency: PaymentCurrency;
  paymentProvider: PaymentProvider;
  /** Provider reference (e.g. Stripe payment intent / event ID). Unique index prevents duplicate records on webhook retries. */
  transactionId: string;
  paymentStatus: PaymentStatus;
  createdAt?: Date;
}

export interface FundingSummary {
  totalFunding: number;
  totalContributors: number;
  currency: string;
}
