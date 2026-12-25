/**
 * Environment variable configuration.
 * Validates required environment variables on import.
 * Never exports secret values directly — consumers read from process.env.
 */

import { AppError } from '../utils/app-error.js';

const requiredEnv = [
  'PORT',
  'MONGODB_URI',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'CLIENT_URL',
  'CORS_ORIGIN',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'NEXT_PUBLIC_APP_URL',
  'GROQ_API_KEY',
  'GROQ_MODEL',
];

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
