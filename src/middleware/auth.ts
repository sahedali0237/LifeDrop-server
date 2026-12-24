/**
 * JWT Bearer authentication middleware.
 *
 * Extracts the Authorization: Bearer <token> header, verifies the JWT
 * signature against the JWKS public key stored in MongoDB, and loads
 * trusted user role and status from MongoDB (never from client-submitted
 * JWT claims).
 *
 * This satisfies requirement.md §2: "API security: JWT verification and
 * role-based authorization" and §20.8: "JWT-based API verification".
 *
 * Token handling strategy:
 *   - Tokens are transmitted via Authorization: Bearer header.
 *   - Clients obtain a JWT by logging in (POST /api/auth/sign-in/email,
 *     sets session cookie) then calling GET /api/auth/token (returns JWT).
 *   - JWTs are short-lived (15 minutes) and should be stored in memory,
 *     NOT in localStorage (XSS risk — see requirement §7).
 *   - On token expiry, the client must re-authenticate to obtain a new JWT.
 */

import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { verifyBearerToken } from '../utils/jwt-verify.js';
import { AppError } from '../utils/app-error.js';
import { HTTP } from '../utils/constants.js';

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
      new AppError(
        'Missing or invalid Authorization header',
        HTTP.UNAUTHORIZED,
        'MISSING_TOKEN',
      ),
    );
  }

  const token = authHeader.slice(7);

  try {
    // Verify JWT signature, expiration, issuer, audience against JWKS
    const verified = await verifyBearerToken(token);
    if (!verified) {
      return next(
        new AppError(
          'Invalid or expired token',
          HTTP.UNAUTHORIZED,
          'INVALID_TOKEN',
        ),
      );
    }

    const userId = verified.payload.sub;

    // Load trusted user data from MongoDB — never trust client-submitted claims
    const db = mongoose.connection.db;
    if (!db) {
      return next(
        new AppError(
          'Database unavailable',
          HTTP.INTERNAL_SERVER_ERROR,
          'DB_UNAVAILABLE',
        ),
      );
    }

    let user;
    try {
      user = await db
        .collection('user')
        .findOne({ _id: new mongoose.Types.ObjectId(userId) });
    } catch {
      // Invalid ObjectId format
      return next(
        new AppError(
          'Invalid token subject',
          HTTP.UNAUTHORIZED,
          'INVALID_TOKEN_SUBJECT',
        ),
      );
    }

    if (!user) {
      return next(
        new AppError('User not found', HTTP.UNAUTHORIZED, 'USER_NOT_FOUND'),
      );
    }

    // Role and status come from trusted server-side data, not JWT claims
    req.user = {
      id: (user.id as string) || user._id.toString(),
      email: user.email as string,
      role: (user.role as string) || 'donor',
      status: (user.status as string) || 'active',
    };

    next();
  } catch {
    return next(
      new AppError('Authentication failed', HTTP.UNAUTHORIZED, 'AUTH_FAILED'),
    );
  }
};

/**
 * Optional JWT authentication for endpoints that also serve anonymous users
 * (for example public donation-request browsing).
 *
 * If a valid Bearer token is present and belongs to an existing, non-blocked
 * user, req.user is populated with the authoritative role/status loaded from
 * MongoDB. Missing, invalid, expired, or blocked-user tokens are treated as
 * anonymous so the endpoint can still return a public-safe response.
 */
export const optionalAuthMiddleware = async (
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next();
  }

  try {
    const verified = await verifyBearerToken(token);
    if (!verified) {
      return next();
    }

    const db = mongoose.connection.db;
    if (!db) {
      return next();
    }

    const user = await db
      .collection('user')
      .findOne({ _id: new mongoose.Types.ObjectId(verified.payload.sub) });

    if (!user || user.status === 'blocked') {
      return next();
    }

    req.user = {
      id: (user.id as string) || user._id.toString(),
      email: user.email as string,
      role: (user.role as string) || 'donor',
      status: (user.status as string) || 'active',
    };
  } catch {
    // Fall through as anonymous for malformed/expired tokens or missing user.
  }

  next();
};
