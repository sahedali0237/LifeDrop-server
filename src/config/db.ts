/**
 * MongoDB connection setup using Mongoose.
 * Connects on import; exports the mongoose instance for models.
 */

import mongoose from 'mongoose';
import { getEnv } from './env';

let isConnected = false;

export const connectDB = async (): Promise<void> => {
  if (isConnected) {
    return;
  }

  const uri = getEnv('MONGODB_URI');

  try {
    await mongoose.connect(uri);
    isConnected = true;
    console.log('[DB] MongoDB connected successfully');
  } catch (error) {
    console.error('[DB] MongoDB connection error:', error);
    process.exit(1);
  }
};

export const db = mongoose.connection;

export const disconnectDB = async (): Promise<void> => {
  if (isConnected) {
    await mongoose.connection.close();
    isConnected = false;
    console.log('[DB] MongoDB disconnected');
  }
};

export { mongoose };
