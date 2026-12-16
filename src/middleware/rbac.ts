/**
 * Role-based authorization middleware.
 * Guards endpoints by role: Admin / Volunteer / Donor.
 * The acting user's identity comes from the verified auth token (req.user),
 * never from client-submitted data.
 */

import { AuthenticatedRequest, authMiddleware } from './auth';
import { AppError } from '../utils/app-error';
import { HTTP } from '../utils/constants';

export type Role = 'admin' | 'volunteer' | 'donor';

/**
 * Creates middleware that requires the user to have one of the allowed roles.
 * Usage: rbac(['admin']) or rbac(['admin', 'volunteer'])
 */
export const rbac = (allowedRoles: Role[]) => {
  return [
    authMiddleware,
    (req: AuthenticatedRequest, _res: Response, next: Function): void => {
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
