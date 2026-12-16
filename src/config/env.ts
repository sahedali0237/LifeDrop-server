/**
 * Environment variable configuration.
 * Validates required environment variables on import.
 * Never exports secret values directly — consumers read from process.env.
 */

import { AppError } from '../utils/app-error';

const requiredEnv = [
  'PORT',
  'MONGODB_URI',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'CORS_ORIGIN',
];

// Phase 1: the above are required to start the backend.
// The following are optional for Phase 1 and only required for later integrations:
// - SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWORD  (Phase 5: payments)
// - OPENAI_API_KEY                                   (Phase 5: AI chatbot)
// - IMAGEBB_API_KEY                                  (Phase 2: avatar upload)

export const validateEnv = (): void => {
  const missing: string[] = [];
  for (const key of requiredEnv) {
    if (!process.env[key]) {
      missing.push(key);
    }
  }
  if (missing.length > 0) {
    throw new AppError(
      `Missing required environment variables: ${missing.join(', ')}`,
      500,
      'MISSING_ENV_VARS',
    );
  }
};

export const getEnv = (key: string): string => {
  const value = process.env[key];
  if (!value) {
    throw new AppError(
      `Missing environment variable: ${key}`,
      500,
      'MISSING_ENV_VAR',
    );
  }
  return value;
};
