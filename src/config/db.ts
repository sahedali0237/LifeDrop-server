/**
 * MongoDB connection setup using Mongoose.
 * Connects on import; exports the mongoose instance for models.
 */

import mongoose from 'mongoose';
import { getEnv } from './env.js';
import Donation from '../models/Donation.js';

let isConnected = false;

/**
 * Ensure the funding.transactionId unique index exists.
 *
 * Duplicate funding records must not be created on Stripe webhook retries
 * (idempotency via Stripe event ID + unique transactionId). The index
 * enforces uniqueness at the database level.
 *
 * Safety: only the first record of a duplicate transactionId is kept;
 * duplicates are never deleted or overwritten. If existing records contain
 * duplicate transactionId values, a duplicate-key error is caught and the
 * index is not created — the operator must resolve duplicates manually.
 */
const ensureFundingIndex = async (): Promise<void> => {
  try {
    const fundingCollection = mongoose.connection.collection('funding');
    await fundingCollection.createIndex(
      { transactionId: 1 },
      { name: 'funding_transactionId_unique', unique: true },
    );
    console.log('[DB] funding.transactionId unique index ensured');
  } catch (error: any) {
    if (error?.code === 11000) {
      console.warn(
        '[DB] Could not create unique index on funding.transactionId: duplicate transactionId values exist in existing records. Resolve duplicates manually, then restart.',
      );
    } else if (error?.code === 'IndexAlreadyExists' || String(error?.message ?? '').includes('IndexAlreadyExists')) {
      // Index already exists from a previous run
    } else {
      // Other errors (e.g. collection-level permission) — do not block startup
      console.log('[DB] funding.transactionId index check:', error?.message ?? error);
    }
  }
};

/**
 * Ensure the donation.stripeSessionId unique index exists.
 * Prevents duplicate Donation records when Stripe webhooks are retried.
 */
const ensureDonationIndex = async (): Promise<void> => {
  try {
    const donationCollection = mongoose.connection.collection('donations');
    await donationCollection.createIndex(
      { stripeSessionId: 1 },
      { name: 'donation_stripeSessionId_unique', unique: true },
    );
    console.log('[DB] donation.stripeSessionId unique index ensured');
  } catch (error: any) {
    if (error?.code === 11000) {
      console.warn(
        '[DB] Could not create unique index on donation.stripeSessionId: duplicate stripeSessionId values exist in existing records. Resolve duplicates manually, then restart.',
      );
    } else if (error?.code === 'IndexAlreadyExists' || String(error?.message ?? '').includes('IndexAlreadyExists')) {
      // Index already exists from a previous run
    } else {
      console.log('[DB] donation.stripeSessionId index check:', error?.message ?? error);
    }
  }
};

export const connectDB = async (): Promise<void> => {
  if (isConnected) {
    return;
  }

  const uri = getEnv('MONGODB_URI');

  try {
    await mongoose.connect(uri);
    isConnected = true;
    console.log('[DB] MongoDB connected successfully');
  } catch (error) {
    console.error('[DB] MongoDB connection error:', error);
    process.exit(1);
  }

  await ensureFundingIndex();
  await ensureDonationIndex();
};

export const db = mongoose.connection;

export const disconnectDB = async (): Promise<void> => {
  if (isConnected) {
    await mongoose.connection.close();
    isConnected = false;
    console.log('[DB] MongoDB disconnected');
  }
};

export { mongoose };
