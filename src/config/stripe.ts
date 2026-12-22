/**
 * Stripe configuration helpers.
 * Reads Stripe-related environment variables at use time so the backend can
 * still start when Stripe is not configured; the Stripe routes themselves
 * throw a clear error if a required value is missing.
 *
 * Never expose STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET to the client —
 * they are read only in this server-side module.
 */

import { getEnv } from './env';

/** Secret key for server-side Stripe API calls (Checkout, webhook verification). */
export const getStripeSecretKey = (): string => getEnv('STRIPE_SECRET_KEY');

/** Webhook signing secret used to verify Stripe webhook signatures. */
export const getStripeWebhookSecret = (): string => getEnv('STRIPE_WEBHOOK_SECRET');

/** Public-facing application URL used for Checkout success/cancel redirects. */
export const getAppUrl = (): string => getEnv('NEXT_PUBLIC_APP_URL');

/** Default donation currency. */
export const STRIPE_CURRENCY = 'usd';

/** Minimum/maximum donation amount in minor units (e.g. cents for USD). */
export const MIN_AMOUNT_MINOR = 50; // $0.50
export const MAX_AMOUNT_MINOR = 1_000_000; // $10,000
