/**
 * Standalone JWT Bearer token verification for Express middleware.
 *
 * Better Auth's built-in verifyJWT() requires an active AuthEndpointContext,
 * which is not available in plain Express middleware. This utility performs
 * the same verification independently:
 *
 * 1. Decodes the JWT JOSE header to extract the `kid` (key ID).
 * 2. Queries the MongoDB `jwks` collection for the matching public key.
 * 3. Imports the public JWK using jose.
 * 4. Calls jose's jwtVerify to validate signature, expiration, issuer, and audience.
 * 5. Returns the payload if valid, null otherwise.
 *
 * Sensitive private keys are never exposed — only public JWKs are queried.
 */

import { decodeProtectedHeader, importJWK, jwtVerify } from 'jose';
import mongoose from 'mongoose';

export interface JWTPayload {
  sub: string;
  email?: string;
  name?: string;
  role?: string;
  status?: string;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
  [key: string]: unknown;
}

export interface VerifiedJWT {
  payload: JWTPayload;
}

/**
 * Verify a Bearer JWT token against the JWKS public keys stored in MongoDB.
 * Returns the verified payload, or null if the token is invalid/expired.
 */
export async function verifyBearerToken(
  token: string,
): Promise<VerifiedJWT | null> {
  try {
    // 1. Decode the JOSE header to extract the kid
    const header = decodeProtectedHeader(token);
    const kid = header.kid;
    if (!kid || typeof kid !== 'string') {
      return null;
    }

    // 2. Query MongoDB jwks collection for the matching public key
    const db = mongoose.connection.db;
    if (!db) {
      return null;
    }

    const keys = await db.collection('jwks').find().toArray();
    const keyDoc = keys.find((k) => k._id.toString() === kid);
    if (!keyDoc) {
      return null;
    }

    // 3. Import the public JWK using jose
    const publicKey = JSON.parse(keyDoc.publicKey as string);
    const alg = (keyDoc.alg as string) || 'EdDSA';
    const cryptoKey = await importJWK(publicKey, alg);

    // 4. Verify signature, expiration, issuer, audience
    const baseURL = process.env.BETTER_AUTH_URL!;
    const { payload } = await jwtVerify(token, cryptoKey, {
      issuer: baseURL,
      audience: baseURL,
      algorithms: [alg],
    });

    // 5. Validate required claims
    if (!payload.sub || !payload.aud) {
      return null;
    }

    return {
      payload: payload as unknown as JWTPayload,
    };
  } catch {
    // Token malformed, expired, signature invalid, etc.
    return null;
  }
}
