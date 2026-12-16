/**
 * Funding type definitions.
 * Mirrors the funding collection schema from database-architecture.md.
 */

export interface Funding {
  _id?: string;
  userId: string;
  userName: string;
  amount: number;
  currency: string;
  paymentProvider: string;
  transactionId: string;
  paymentStatus: string;
  createdAt?: Date;
}

export interface FundingSummary {
  totalFunding: number;
  totalContributors: number;
  currency: string;
}
