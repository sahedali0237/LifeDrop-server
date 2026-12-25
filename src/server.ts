/**
 * Server entry point.
 * Exports the Express app for Vercel serverless handler compatibility.
 * Do NOT call startServer() at module level — Vercel requires a handler export,
 * not a listening server. Initialization is handled on-demand via the auth
 * interceptor in app.ts.
 */

import 'dotenv/config';

import { app } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { getEnv } from './config/env.js';

// PORT is retained for environment validation; do NOT call app.listen() in
// serverless — the app is invoked as a handler instead.
const PORT = Number(getEnv('PORT')) || 5000;

// Export the Express app as the default export for Vercel serverless handler.
// The auth interceptor in app.ts handles on-demand DB/auth initialization
// on the first /api/auth* request, avoiding cold-start failures.
export default async function handler(req: any, res: any) {
  app(req, res);
}
