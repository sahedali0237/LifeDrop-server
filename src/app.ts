/**
 * Express application instance.
 * Registers middleware, connects to MongoDB, configures Better Auth,
 * mounts route modules, and sets up centralized error handling.
 */

import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import helmet from 'helmet';
import { validateEnv } from './config/env';
import { connectDB } from './config/db';
import { createAuthInstance, getAuthInstance } from './config/auth';
import { corsMiddleware } from './middleware/cors';
import { errorHandler } from './middleware/error';

dotenv.config();

// Validate environment variables before starting
validateEnv();

const app = express();

// --- Security headers ---
app.use(helmet());

// --- CORS ---
app.use(corsMiddleware);

// --- Body parsing (capture raw body for Better Auth Web API conversion) ---
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// --- Health check ---
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({ success: true, message: 'LifeDrop API is healthy' });
});

// --- Better Auth initialization & routes ---
// Better Auth's handler uses Web API Request/Response. We adapt it to Express.
let authInitialized = false;

const initAuthRoutes = async (): Promise<void> => {
  if (authInitialized) return;

  await connectDB();
  createAuthInstance();
  const auth = getAuthInstance();

  // Mount Better Auth handler at /api/auth/*
  // Express 5.x does not support '*' glob or greedy route params.
  // Use a RegExp route to match /api/auth and all its sub-paths.
  app.all(/^\/api\/auth(\/|$)/, async (req: Request, res: Response) => {
    try {
      // Build Web API URL from Express request
      const url = new URL(
        req.originalUrl,
        `http://${req.headers.host || 'localhost'}`,
      );

      // Build Web API Request headers
      const headers: Record<string, string> = {};
      if (req.headers) {
        for (const [key, values] of Object.entries(req.headers)) {
          if (values) {
            headers[key] = Array.isArray(values) ? values.join(', ') : values;
          }
        }
      }

      // Get raw body
      const body = req.body ? JSON.stringify(req.body) : undefined;

      const webReq = new Request(url.toString(), {
        method: req.method,
        headers,
        body,
      });

      // Call Better Auth handler
      const webRes = await auth.handler(webReq);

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
  });

  authInitialized = true;
};

// Promise that resolves when auth routes are mounted. Await this before
// starting the server to avoid a race between route mounting and listening.
export const authReady = initAuthRoutes().catch((error) => {
  console.error('[Auth] Failed to initialize:', error);
});

// --- API routes (mounted in Phase 2+) ---
// app.use('/api/users', userRoutes);
// app.use('/api/donation-requests', requestRoutes);
// app.use('/api/funding', fundingRoutes);
// app.use('/api/dashboard', dashboardRoutes);
// app.use('/api/chatbot', chatbotRoutes);
// app.use('/api/contact', contactRoutes);

// --- 404 handler ---
app.use((_req: Request, res: Response) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// --- Centralized error handler ---
app.use(errorHandler);

export { app };
export default app;
