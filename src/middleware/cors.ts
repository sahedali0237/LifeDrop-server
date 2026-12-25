/**
 * CORS middleware configuration.
 * Reads allowed origins from CLIENT_URL (comma-separated, trimmed).
 * Also used to populate Better Auth trustedOrigins.
 */

import cors from 'cors';
import { getEnv } from '../config/env.js';
import { AppError } from '../utils/app-error.js';
import "dotenv/config";

/** Export CLIENT_URL origins parser for use by Better Auth trustedOrigins. */
export const parseAllowedOrigins = (): string[] => {
  const clientUrl = getEnv('CLIENT_URL');
  return clientUrl
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
};

const allowedOrigins = parseAllowedOrigins();

export const corsMiddleware = cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) {
      return callback(null, true);
    }

    // In development, allow localhost origins regardless of CLIENT_URL
    if (process.env.NODE_ENV === 'development' && origin.includes('localhost')) {
      return callback(null, true);
    }

    // Check if the origin is in the allowed list
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    // Check for preview pattern: https://life-drop-client-<subdomain>-sahed-ali.vercel.app
    const previewPattern = /^https:\/\/life-drop-client-[\w-]+-sahed-ali\.vercel\.app$/;
    if (previewPattern.test(origin)) {
      return callback(null, true);
    }

    return callback(
      new AppError(`CORS policy does not allow origin: ${origin}`, 403, 'CORS_ERROR'),
    );
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});