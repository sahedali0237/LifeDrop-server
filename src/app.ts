/**
 * Express application instance.
 * Registers middleware, connects to MongoDB, configures Better Auth,
 * mounts route modules, and sets up centralized error handling.
 */

import express from 'express';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';
import helmet from 'helmet';
import { validateEnv } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createAuthInstance, getAuthInstance } from './config/auth.js';

dotenv.config();

import { dashboardRoutes } from './routes/dashboardRoutes.js';
import { userRoutes } from './routes/userRoutes.js';
import { fundingRoutes } from './routes/fundingRoutes.js';
import { requestRoutes } from './routes/requestRoutes.js';
import { stripeRoutes } from './routes/stripeRoutes.js';
import { aiChatRoutes } from './routes/aiChatRoutes.js';
import { corsMiddleware } from './middleware/cors.js';
import { errorHandler } from './middleware/error.js';

validateEnv();

const app = express();

// --- CORS must be registered FIRST, before any other middleware that
//     might read the origin header, and before express.json() so that
//     req.body is populated correctly for CORS preflight requests. ---
app.use(helmet());
app.use(corsMiddleware);

// Parse JSON while capturing the raw body.
// Stripe webhook signature verification requires the raw request body; it is
// exposed on req.rawBody and used by POST /api/stripe/webhook.
// Registered BEFORE the auth interceptor so that req.body is populated for
// Better Auth validation, and the raw body is still captured via the verify
// callback for webhook compatibility.
app.use(
  express.json({
    verify: (_req: any, _res: Response, buf: Buffer) => {
      _req.rawBody = buf;
    },
  }),
);
app.use(express.urlencoded({ extended: true }));

// --- Guard variables to prevent re-initialization loops ---
let initAttempted = false;
let initPromise: Promise<void> | null = null;

/**
 * Ensure DB and Auth are initialized before processing auth requests.
 * Uses a shared promise so concurrent requests wait for the same initialization.
 * On serverless cold starts, this runs on the first auth request rather than
 * at module load time, avoiding cold-start failures.
 *
 * Important: express.json() and express.urlencoded() must be registered before
 * this interceptor, so req.body is already populated and won't be consumed
 * twice (Better Auth gets the parsed body, webhooks get rawBody).
 */
async function ensureAuthInitialized(): Promise<void> {
  // If already initialized, return early
  if (authHandler) {
    return;
  }

  // If initialization is already in progress, wait for it to complete
  if (initPromise) {
    await initPromise;
    return;
  }

  // Mark that we're attempting initialization to prevent concurrent attempts
  initAttempted = true;
  initPromise = (async () => {
    try {
      await connectDB();
      await createAuthInstance();
      const authInst = getAuthInstance();
      authHandler = authInst.handler;
      console.log('[Auth] Initialized auth on-demand successfully');
    } catch (initError) {
      console.error('[Auth] On-demand initialization failed:', initError);
      // Clear the promise so future calls can retry
      initPromise = null;
      throw initError;
    }
  })();

  try {
    await initPromise;
  } catch (initError) {
    // Initialization failed – authHandler remains null
    console.error('[Auth] Initialization failed after retry attempt:', initError);
    throw initError;
  }
}

// Better Auth interceptor – intercepts /api/auth* paths.
// Registered AFTER express.json() and express.urlencoded() so that
// req.body is populated when Better Auth validates the request body,
// and req.rawBody is available for webhook compatibility.
app.use(async (req: any, res: any, next: Function) => {
  // Ensure DB and auth are initialized before processing auth requests
  if (req.path === '/api/auth' || req.path.startsWith('/api/auth/')) {
    console.log('[Auth] Diagnostics - method:', req.method);
    console.log('[Auth] Diagnostics - url:', req.url);
    console.log('[Auth] Diagnostics - originalUrl:', req.originalUrl);
    console.log('[Auth] Diagnostics - path:', req.path);
    console.log('[Auth] Diagnostics - baseUrl:', req.baseUrl);
    console.log('[Auth] Diagnostics - host:', req.get('host'));
    console.log('[Auth] Diagnostics - origin:', req.get('origin'));
    try {
      await ensureAuthInitialized();
    } catch (initError) {
      console.error('[Auth] Initialization error for', req.path, ':', initError);
      res.status(503).json({ success: false, message: 'Auth initialization failed, retry later' });
      return;
    }
  }

  if (req.path === '/api/auth' || req.path.startsWith('/api/auth/')) {
    if (authHandler) {
      console.log('[Auth] Request matched the auth interceptor');
      try {
        // Build Web API URL from Express request
        const protocol =
          req.headers['x-forwarded-proto']?.toString().split(',')[0] ||
          req.protocol;

        const host = req.get('host') || 'localhost';

        const url = new URL(
          req.originalUrl,
          `${protocol}://${host}`,
        );

        // Build Web API Request headers from Express headers
        const headers: Record<string, string> = {};
        if (req.headers) {
          for (const [key, values] of Object.entries(req.headers)) {
            if (values) {
              headers[key] =
                Array.isArray(values) ? values.join(', ') : String(values);
            }
          }
        }

        // Get the raw body captured by express.json() verify callback.
        // This is available for webhook compatibility but Better Auth uses
        // the parsed req.body. We send the raw body so Better Auth can parse it.
        // req.rawBody may be a Buffer (from express.json verify callback)
        // or a string; normalise to a string so Better Auth can parse it.
        const rawBody: string | undefined = req.rawBody
          ? typeof req.rawBody === 'string'
            ? req.rawBody
            : Buffer.isBuffer(req.rawBody)
              ? req.rawBody.toString('utf8')
              : JSON.stringify(req.rawBody)
          : undefined;

        // Better Auth uses the parsed req.body, which is populated by
        // express.json() registered earlier. The rawBody is forwarded
        // so the backend still has access to the unparsed body if needed.
        const body = req.body || undefined;

        // Normalize method for Express 5.x which lowercases req.method
        const methodUpper = req.method.toUpperCase();

        // Build Web API Request for Better Auth
        const webReq = new Request(url.toString(), {
          method: methodUpper,
          headers,
          body: rawBody, // Send raw body; Better Auth will parse it
        });

        // Call Better Auth handler
        console.log('[Auth] webReq.url:', webReq.url);
        const webRes: any = await authHandler(webReq);

        // Convert Web API Response to Express response
        res.status(webRes.status);
        console.log('[Auth] Better Auth response status:', webRes.status);
        // Forward response headers. Set-Cookie must be collected and set as an
        // array because Express/Node's res.setHeader() keeps only the LAST value
        // when called repeatedly for the same name. Better Auth may emit multiple
        // Set-Cookie headers (e.g. session token + CSRF), so dropping all but the
        // last one breaks session persistence.
        const setCookies: string[] = [];
        webRes.headers.forEach((value: string, key: string) => {
          if (key.toLowerCase() === 'set-cookie') {
            setCookies.push(value);
          } else {
            res.setHeader(key, value);
          }
        });
        if (setCookies.length > 0) {
          res.setHeader('Set-Cookie', setCookies);
        }

        const responseBody = await webRes.text();
        if (responseBody) {
          res.send(responseBody);
        } else {
          res.end();
        }
      } catch (error) {
        // Log the error without exposing secrets/passwords
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        console.error('[Auth] Request error for', req.path, ':', errorMsg);
        console.error('[Auth] Error stack:', error instanceof Error ? error.stack : 'No stack available');
        res.status(500).json({ success: false, message: 'Authentication error' });
      }
    } else {
      // Auth not initialized after ensureAuthInitialized – return 503
      console.warn('[Auth] Handler not initialized after ensure – auth request rejected');
      res.status(503).json({ success: false, message: 'Auth not initialized' });
    }
  } else {
    next();
  }
});

// --- Better Auth setup ---


// Module-scoped state shared between initAuthRoutes and the auth interceptor.
let authHandler: ((req: any) => Promise<any>) | null = null;

/** Initialize auth routes – called at app startup. */
export const initAuthRoutes = async (): Promise<void> => {
  try {
    await connectDB();
    createAuthInstance();
    const auth = getAuthInstance();
    authHandler = auth.handler;
    console.log('[Auth] Auth routes initialized successfully');
  } catch (error) {
    console.error('[Auth] Failed to initialize auth routes:', error);
    throw error;
  }
};

// Init is handled on-demand via the auth interceptor to avoid cold-start
// failures in Vercel serverless. The authHandler is initialized on the first
// /api/auth* request rather than at module load time.

// --- API routes (mounted in Phase 2+) ---
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/users', userRoutes);
app.use('/api/funding', fundingRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/stripe', stripeRoutes);
app.use('/api/ai', aiChatRoutes);

// --- Health check ---
app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "LifeDrop API is running",
    health: "/health",
  });
});

// --- 404 handler ---
app.use((_req: Request, res: Response) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// --- Centralized error handler ---
app.use(errorHandler);

// Exported for the server entry point to await before listening.
export const authReady = Promise.resolve();

// Export app both as named and default export for compatibility.
export { app };
export default app;