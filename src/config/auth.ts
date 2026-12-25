import { betterAuth } from 'better-auth';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { jwt } from 'better-auth/plugins/jwt';
import mongoose from 'mongoose';
import { parseAllowedOrigins } from '../middleware/cors.js';
import type { BetterAuthOptions } from 'better-auth';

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

  // Google and GitHub OAuth credentials.
  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const githubClientId = process.env.GITHUB_CLIENT_ID;
  const githubClientSecret = process.env.GITHUB_CLIENT_SECRET;

  // Trusted origins for Better Auth's CSRF/origin check.
  // Use the parsed CLIENT_URL origins (comma-separated, trimmed) and the baseURL.
  const trustedOrigins = [...parseAllowedOrigins(), baseURL].filter(
    Boolean,
  );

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
    socialProviders: {
      google: {
        clientId: googleClientId!,
        clientSecret: googleClientSecret!,
      },
      github: {
        clientId: githubClientId!,
        clientSecret: githubClientSecret!,
      },
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: false,
          defaultValue: 'donor',
          // Never accept role values from public registration/update payloads.
          input: false,
        },
        status: {
          type: 'string',
          required: false,
          defaultValue: 'active',
          // Account status can only be changed through admin endpoints.
          input: false,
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
