/**
 * Better Auth configuration with MongoDB adapter.
 * Sets up email/password authentication and JWT-based API verification.
 *
 * Better Auth manages its own collections (user, session, verification, account, jwks)
 * internally via the MongoDB adapter, using the same MongoDB connection as mongoose.
 *
 * The auth instance is created after MongoDB is connected (see app.ts).
 * It provides `handler` (Web API Request/Response) for /api/auth routes
 * including:
 *   POST /api/auth/sign-up/email   - Registration
 *   POST /api/auth/sign-in/email   - Login (sets session cookie)
 *   GET  /api/auth/token           - Exchange session cookie for JWT Bearer token
 *   GET  /api/auth/jwks            - JWKS public key set
 *   GET  /api/auth/get-session     - Verify session (also returns set-auth-jwt header)
 *
 * JWT flow:
 *   1. Client logs in via POST /api/auth/sign-in/email (sets session_token cookie)
 *   2. Client calls GET /api/auth/token with the session cookie → receives JWT
 *   3. Client stores JWT in memory (NOT localStorage — XSS risk)
 *   4. Client sends Authorization: Bearer <jwt> on protected requests
 *   5. Express middleware verifies JWT signature via JWKS public key from MongoDB
 */

import { betterAuth } from 'better-auth';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { jwt } from 'better-auth/plugins/jwt';
import mongoose from 'mongoose';

let authInstance: any = null;

/**
 * Create the Better Auth instance once MongoDB is connected.
 * Must be called after mongoose.connect() resolves.
 */
export const createAuthInstance = () => {
  if (authInstance) {
    return authInstance;
  }

  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection not established. Call connectDB() first.');
  }

  const baseURL = process.env.BETTER_AUTH_URL!;

  // Trusted origins for Better Auth's CSRF/origin check.
  // baseURL (the backend itself) plus the configured frontend origin (CORS_ORIGIN)
  // so the browser, served from localhost:3000, can call auth endpoints on localhost:5000.
  const trustedOrigins = [baseURL, process.env.CORS_ORIGIN!].filter(Boolean);

  authInstance = betterAuth({
    database: mongodbAdapter(db, {
      usePlural: false,
      transaction: true,
    }),
    secret: process.env.BETTER_AUTH_SECRET!,
    baseURL,
    trustedOrigins,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: false,
          defaultValue: 'donor',
        },
        status: {
          type: 'string',
          required: false,
          defaultValue: 'active',
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // 1 day
    },
    plugins: [
      jwt({
        jwks: {
          jwksPath: '/jwks',
          keyPairConfig: {
            alg: 'EdDSA',
            crv: 'Ed25519',
          },
        },
        jwt: {
          issuer: baseURL,
          audience: baseURL,
          expirationTime: '15m',
        },
      }),
    ],
  });

  return authInstance;
};

/**
 * Get the Better Auth instance (must be created first via createAuthInstance).
 */
export const getAuthInstance = () => {
  if (!authInstance) {
    throw new Error(
      'Better Auth instance not created. Call createAuthInstance() after connecting to MongoDB.',
    );
  }
  return authInstance;
};
