/**
 * Blocked-user check middleware.
 *
 * Decision 2 — Approach A (APPROVED):
 * Blocked users can log in and access public pages, but every protected API
 * endpoint checks `status === 'blocked'` and rejects the request.
 * Blocked users cannot create donation requests or perform any other
 * protected action.
 */

import type { NextFunction, Response } from 'express';
import { AuthenticatedRequest, authMiddleware } from './auth.js';
import { AppError } from '../utils/app-error.js';
import { HTTP } from '../utils/constants.js';

/**
 * Middleware that rejects requests from blocked users.
 * Must be used after authMiddleware so req.user is populated.
 */
export const blockedCheck = (
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void => {
  const user = req.user;
  if (!user) {
    return next(
      new AppError('Authentication required', HTTP.UNAUTHORIZED, 'NOT_AUTHENTICATED'),
    );
  }

  if (user.status === 'blocked') {
    return next(
      new AppError(
        'Account is blocked. Protected actions are disabled.',
        HTTP.FORBIDDEN,
        'ACCOUNT_BLOCKED',
      ),
    );
  }

  next();
};

export const blockedAuth = [authMiddleware, blockedCheck];
