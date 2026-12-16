/**
 * Better Auth configuration with MongoDB adapter.
 * Sets up email/password authentication.
 *
 * Better Auth manages its own collections (user, session, verification, account)
 * internally via the MongoDB adapter, using the same MongoDB connection as mongoose.
 *
 * The auth instance is created after MongoDB is connected (see app.ts).
 * It provides `handler` (Web API Request/Response) for /api/auth routes
 * and `api.getSession()` for session verification in custom middleware.
 */

import { betterAuth } from 'better-auth';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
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

  authInstance = betterAuth({
    database: mongodbAdapter(db, {
      usePlural: false,
      transaction: true,
    }),
    secret: process.env.BETTER_AUTH_SECRET!,
    baseURL: process.env.BETTER_AUTH_URL!,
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
