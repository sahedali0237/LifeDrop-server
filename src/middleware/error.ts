/**
 * Centralized error handling middleware.
 * Returns consistent JSON error responses without leaking secrets
 * (password hashes, auth secrets, internal stack traces in production).
 */

import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/app-error.js';
import { errorResponse, ApiResponse } from '../utils/api-response.js';
import { HTTP } from '../utils/constants.js';

interface ErrorResponseBody {
  success: boolean;
  message: string;
  error?: string;
  stack?: string;
}

export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response<ErrorResponseBody>,
  _next: NextFunction,
): void => {
  let statusCode: number = HTTP.INTERNAL_SERVER_ERROR;
  let message = 'Internal server error';
  let error: string | undefined;
  let stack: string | undefined;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    error = err.errorCode;
  } else {
    message = err.message || 'Internal server error';
  }

  // Only include stack trace in non-production environments
  if (process.env.NODE_ENV !== 'production') {
    stack = err.stack;
  }

  const response: ErrorResponseBody = {
    success: false,
    message,
  };

  if (error) {
    response.error = error;
  }
  if (stack) {
    response.stack = stack;
  }

  res.status(statusCode as any).json(response);
};
