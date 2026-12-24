/**
 * CORS middleware configuration.
 * Restricts cross-origin requests to the deployed frontend origin.
 */

import cors from 'cors';
import { getEnv } from '../config/env.js';
import { AppError } from '../utils/app-error.js';
import "dotenv/config";

const getAllowedOrigin = (): string => getEnv('CORS_ORIGIN');

export const corsMiddleware = cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) {
      return callback(null, true);
    }

    // In development, allow localhost origins regardless of CORS_ORIGIN
    if (process.env.NODE_ENV === 'development' && origin.includes('localhost')) {
      return callback(null, true);
    }

    if (origin === getAllowedOrigin()) {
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
