/**
 * Local development server entry point.
 * Starts the Express app on PORT (default 5000) and connects to MongoDB.
 * Not used for production (Vercel serverless uses server.ts directly).
 */
process.env.NODE_ENV = 'development';
import 'dotenv/config';

import http from 'http';
import { app } from './app.js';
import { connectDB } from './config/db.js';
import { getEnv } from './config/env.js';

const PORT = Number(getEnv('PORT')) || 5000;

async function start() {
  try {
    // Connect to MongoDB before starting the server
    await connectDB();
    console.log('[DB] Connected to MongoDB');

    const server = http.createServer(app);
    server.listen(PORT, () => {
      console.log(`[Server] LifeDrop API listening on http://localhost:${PORT}`);
    });

    // Graceful shutdown
    process.on('SIGINT', async () => {
      console.log('[Server] Shutting down...');
      server.close();
      await import('./config/db.js').then((m) => m.disconnectDB());
      process.exit(0);
    });
  } catch (error) {
    console.error('[Server] Failed to start:', error);
    process.exit(1);
  }
}

start();
