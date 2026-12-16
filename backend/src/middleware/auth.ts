/**
 * Session verification middleware.
 * Extracts the session cookie from the Cookie header, verifies it
 * via Better Auth, and attaches the authenticated user to req.user.
 * Identity is derived from the verified session — never from client-submitted
 * requester or donor identity.
 *
 * Better Auth sessions are cookie-based (session_token), not Bearer JWT.
 * Clients must send the session cookie (credentials: 'include') with requests.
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
  // Better Auth sessions are cookie-based, not Bearer JWT.
  // Forward the Cookie header so getSession() can read the signed session token.
  const cookieHeader = req.headers.cookie;

  if (!cookieHeader) {
    return next(
      new AppError('Missing session cookie', HTTP.UNAUTHORIZED, 'MISSING_TOKEN'),
    );
  }

  try {
    const auth = getAuthInstance();
    // Verify the session via Better Auth (reads session_token from cookies)
    const session = await auth.api.getSession({
      headers: {
        cookie: cookieHeader,
      },
    });

    if (!session || !session.user) {
      return next(
        new AppError('Invalid or expired session', HTTP.UNAUTHORIZED, 'INVALID_TOKEN'),
      );
    }

    // Better Auth user includes role and status via additionalFields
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
