/**
 * JWT verification middleware.
 * Extracts the Bearer token from the Authorization header, verifies it
 * via Better Auth, and attaches the authenticated user to req.user.
 * Identity is derived from the verified token — never from client-submitted
 * requester or donor identity.
 */

import { Request, Response, NextFunction } from 'express';
import { getAuthInstance } from '../config/auth';
import { AppError } from '../utils/app-error';
import { HTTP } from '../utils/constants';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
    status: string;
  };
}

export const authMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(
      new AppError('Missing or invalid Authorization header', HTTP.UNAUTHORIZED, 'MISSING_TOKEN'),
    );
  }

  const token = authHeader.slice(7);

  try {
    const auth = getAuthInstance();
    // Verify the session token via Better Auth
    const session = await auth.api.getSession({
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    if (!session || !session.user) {
      return next(
        new AppError('Invalid or expired token', HTTP.UNAUTHORIZED, 'INVALID_TOKEN'),
      );
    }

    // Better Auth user type includes role and status via our custom user model
    req.user = {
      id: session.user.id,
      email: session.user.email,
      role: (session.user as any).role || 'donor',
      status: (session.user as any).status || 'active',
    };

    next();
  } catch (error) {
    return next(
      new AppError('Authentication failed', HTTP.UNAUTHORIZED, 'AUTH_FAILED'),
    );
  }
};
