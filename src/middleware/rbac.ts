/**
 * Role-based authorization middleware.
 * Guards endpoints by role: Admin / Volunteer / Donor.
 * The acting user's identity comes from the verified auth token (req.user),
 * never from client-submitted data.
 */

import type { NextFunction, RequestHandler, Response } from 'express';
import { AuthenticatedRequest, authMiddleware } from './auth.js';
import { blockedCheck } from './blocked.js';
import { AppError } from '../utils/app-error.js';
import { HTTP } from '../utils/constants.js';

export type Role = 'admin' | 'volunteer' | 'donor';

/**
 * Creates middleware that requires the user to have one of the allowed roles.
 * Usage: rbac(['admin']) or rbac(['admin', 'volunteer'])
 */
export const rbac = (allowedRoles: Role[]): RequestHandler[] => {
  return [
    authMiddleware,
    (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
      const user = req.user;
      if (!user) {
        return next(
          new AppError('Authentication required', HTTP.UNAUTHORIZED, 'NOT_AUTHENTICATED'),
        );
      }

      if (!allowedRoles.includes(user.role as Role)) {
        return next(
          new AppError(
            `Insufficient permissions: ${user.role} cannot access this endpoint`,
            HTTP.FORBIDDEN,
            'INSUFFICIENT_ROLE',
          ),
        );
      }

      next();
    },
  ];
};

/**
 * Centralized route authorization chain:
 * 1. Verify the JWT and load the trusted user from MongoDB (authMiddleware)
 * 2. Reject blocked accounts (blockedCheck)
 * 3. Enforce one of the allowed roles (rbac role check)
 *
 * Usage: router.get('/path', authorize(['admin']), handler)
 */
export const authorize = (allowedRoles: Role[]): RequestHandler[] => {
  const [, roleCheck] = rbac(allowedRoles);
  return [authMiddleware, blockedCheck, roleCheck];
};
