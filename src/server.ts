/**
 * Server entry point.
 * Connects to MongoDB, then starts the Express server on the configured port.
 */

import 'dotenv/config';

import { app, authReady, initAuthRoutes } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { getEnv } from './config/env.js';

const PORT = Number(getEnv('PORT')) || 5000;

const startServer = async (): Promise<void> => {
  try {
    // Ensure auth routes are mounted before listening.
    // initAuthRoutes has already been called at app startup, but we await
    // any additional setup or validation here.
    await initAuthRoutes();

    await connectDB();

    app.listen(PORT, () => {
      console.log(`[Server] LifeDrop backend running on http://localhost:${PORT}`);
      console.log(`[Server] Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`[Server] Health check: http://localhost:${PORT}/health`);
    });
  } catch (error) {
    console.error('[Server] Failed to start server:', error);
    disconnectDB();
    process.exit(1);
  }
};

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('[Server] SIGTERM received. Shutting down gracefully...');
  await disconnectDB();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('[Server] SIGINT received. Shutting down gracefully...');
  await disconnectDB();
  process.exit(0);
});

startServer();
