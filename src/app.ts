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
import { connectDB } from './config/db.js';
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

app.use(helmet());
app.use(corsMiddleware);
/**
 * Parse JSON while capturing the raw body.
 * Stripe webhook signature verification requires the raw request body; it is
 * exposed on req.rawBody and used by POST /api/stripe/webhook.
 */
app.use(
  express.json({
    verify: (_req: any, _res: Response, buf: Buffer) => {
      _req.rawBody = buf;
    },
  }),
);
app.use(express.urlencoded({ extended: true }));

// --- Better Auth routes ---
// Better Auth's handler uses Web API Request/Response. We adapt it to Express.
// Express 5.x path-to-regexp does not support '*' glob or greedy params,
// so we mount a path-prefix middleware registered synchronously at module load
// (before the 404 handler) to intercept /api/auth* requests.
// The middleware callback is async to allow awaiting the Better Auth handler.
let authInitialized = false;
let authHandler: ((req: any) => Promise<any>) | null = null;

const initAuthRoutes = async (): Promise<void> => {
  if (authInitialized) return;

  await connectDB();
  createAuthInstance();
  const auth = getAuthInstance();

  authHandler = auth.handler;

  authInitialized = true;
};

// Intercept all /api/auth* paths via path-prefix middleware.
// Registered synchronously at module load so it sits before the 404 handler.
// The callback is async to allow awaiting Better Auth's handler.
// Express 5.x matches /api/auth/ (with trailing slash) for sub-paths.
app.use(async (req: any, res: any, next: Function) => {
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
      res.status(503).json({ success: false, message: 'Auth not initialized' });
    }
  } else {
    next();
  }
});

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

// Export authReady so the server can await auth route mounting before listening.
export const authReady = initAuthRoutes().catch((error) => {
  console.error('[Auth] Failed to initialize:', error);
});

// Export app both as named and default export for compatibility.
export { app };
export default app;