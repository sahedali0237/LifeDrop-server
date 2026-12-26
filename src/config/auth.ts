import { betterAuth } from 'better-auth';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { jwt } from 'better-auth/plugins/jwt';
import mongoose from 'mongoose';
import { parseAllowedOrigins } from '../middleware/cors.js';
import type { BetterAuthOptions } from 'better-auth';

let authInstance: any = null;
let authInitPromise: Promise<void> | null = null;

/**
 * Create the Better Auth instance once MongoDB is connected.
 * Uses a shared initialization promise to prevent race conditions
 * from concurrent requests. The promise is cached so subsequent calls
 * await the same initialization.
 *
 * Must be called after mongoose.connect() resolves.
 * Returns the existing authInstance if already successfully created.
 */
export const createAuthInstance = async () => {
  // If already successfully initialized, return early.
  if (authInstance) {
    return authInstance;
  }

  // If initialization is already in progress, wait for it to complete.
  if (authInitPromise) {
    await authInitPromise;
    // After the promise resolves, check if initialization succeeded.
    if (authInstance) {
      return authInstance;
    }
    // If it failed, authInitPromise is reset below; fall through to re-initialize.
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

  // CLIENT_URL may be comma-separated (e.g. "origin1,origin2").
  // Use the first origin for OAuth callback redirect URIs.
  const clientUrlOrigins = parseAllowedOrigins();
  const productionClientUrl = clientUrlOrigins[0] || 'http://localhost:3000';

  // Trusted origins for Better Auth's CSRF/origin check.
  // Use the parsed CLIENT_URL origins (comma-separated, trimmed) and the baseURL.
  // Also include localhost for development.
  // Note: explicitly include the production vercel preview pattern so that
  // preview deployments work without relying on the filter logic.
  const allowedOrigins = [
    ...parseAllowedOrigins(),
    baseURL,
    'http://localhost:3000',
  ].filter(Boolean);

  // Ensure the production frontend origin is always included in trustedOrigins,
  // even if CLIENT_URL parsing fails or returns an unexpected value.
  // This explicitly trusts the production Vercel frontend origin.
  const productionFrontendOrigin = 'https://life-drop-client-swart.vercel.app';
  if (!allowedOrigins.includes(productionFrontendOrigin)) {
    allowedOrigins.push(productionFrontendOrigin);
  }


  // Include origins matching the preview pattern in trustedOrigins so that
  // Better Auth's CSRF/origin validation works for preview deployments.
  // The pattern uses a wildcard subdomain: life-drop-client-<subdomain>-sahed-ali.vercel.app
  const previewPattern = /^https:\/\/life-drop-client-[\w-]+-sahed-ali\.vercel\.app$/;

  // Mirror the CORS preview pattern into trustedOrigins. Keep all allowed
  // origins, and additionally include any that match the preview pattern so
  // that preview deployments work even if not explicitly in CLIENT_URL.
  const trustedOrigins = [...new Set([...allowedOrigins, ...allowedOrigins.filter((o) => previewPattern.test(o))])];

  // Also add the explicit production preview origin pattern directly.
  // This ensures that even if CLIENT_URL doesn't contain the preview subdomain,
  // Better Auth's origin validation still works for Vercel preview deployments.
  const explicitPreviewOrigin = 'https://life-drop-client-sahed-ali.vercel.app';
  if (!trustedOrigins.includes(explicitPreviewOrigin) && previewPattern.test(explicitPreviewOrigin)) {
    trustedOrigins.push(explicitPreviewOrigin);
  }

  // Create a shared initialization promise. This ensures that concurrent
  // requests await the same initialization attempt rather than starting
  // multiple independent inits.
  authInitPromise = (async () => {
    try {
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
            redirectURI: `${productionClientUrl}/api/auth/callback/google`,
          },
          github: {
            clientId: githubClientId!,
            clientSecret: githubClientSecret!,
            redirectURI: `${productionClientUrl}/api/auth/callback/github`,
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
        advanced: {
          defaultCookieAttributes: {
            sameSite: 'none' as const,
            secure: true,
          },
        },
      });
      // Success: clear the promise so future initializations can retry.
      authInitPromise = null;
      return authInstance;
    } catch (error) {
      console.error('[Auth] createAuthInstance failed:', error);
      // Clear the promise so that subsequent calls can retry.
      authInitPromise = null;
      throw error;
    }
  })();

  await authInitPromise;
  // After the promise resolves, check if initialization succeeded.
  if (authInstance) {
    return authInstance;
  }
  // If authInstance is still null after the await, initialization threw
  // (or returned without setting it), so fall through to throw.
  throw new Error('Better Auth instance creation failed');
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
