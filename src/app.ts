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

 // Better Auth interceptor – intercepts /api/auth* paths.
 // Now registered AFTER express.json() and express.urlencoded() so that
 // req.body is populated when Better Auth validates the request body.

// Ensures DB and auth are initialized on each request (for Vercel serverless
// cold-start scenarios). If initialization fails, logs the error and allows
// a retry via 503.
app.use(async (req: any, res: any, next: Function) => {
  // Ensure DB and auth are initialized before processing auth requests
  if (!authHandler) {
    try {
      await connectDB();
      await createAuthInstance();
      const authInst = getAuthInstance();
      authHandler = authInst.handler;
      console.log('[Auth] Initialized auth on-demand for request:', req.path);
    } catch (initError) {
      console.error('[Auth] On-demand init failed for', req.path, ':', initError);
      res.status(503).json({ success: false, message: 'Auth initialization failed, retry later' });
      return;
    }
  }

  if (req.path === '/api/auth' || req.path.startsWith('/api/auth/')) {
    if (authHandler) {
      try {
        // Build Web API URL from Express request
        const url = new URL(
          req.originalUrl,
          `http://${req.get('host') || 'localhost'}`,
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

        // Get raw body (JSON) for POST/PUT requests
        // NOTE: Express 5.x lowercases req.method, so we uppercase for comparison
        const methodUpper = req.method.toUpperCase();
        const body =
          methodUpper === 'POST' || methodUpper === 'PUT'
            ? (req.body ? JSON.stringify(req.body) : undefined)
            : undefined;

        // Build Web API Request for Better Auth
        // Express 5.x may lowercase the method; normalize to uppercase
        const webReq = new Request(url.toString(), {
          method: methodUpper,
          headers,
          body,
        });

        // Call Better Auth handler
        const webRes: any = await authHandler(webReq);

        // Convert Web API Response to Express response
        res.status(webRes.status);
        webRes.headers.forEach((value: string, key: string) => {
          res.setHeader(key, value);
        });

        const responseBody = await webRes.text();
        if (responseBody) {
          res.send(responseBody);
        } else {
          res.end();
        }
      } catch (error) {
        console.error('[Auth] Error:', error);
        res.status(500).json({ success: false, message: 'Authentication error' });
      }
    } else {
      // Auth not initialized – log and return 503
      console.warn('[Auth] Handler not initialized – auth request rejected');
      res.status(503).json({ success: false, message: 'Auth not initialized' });
    }
  } else {
    next();
  }
});

// --- Better Auth setup ---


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