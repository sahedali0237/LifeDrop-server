/**
 * Unit tests for verifyBearerToken utility.
 *
 * These tests require a running MongoDB instance. They create JWKS keys
 * directly in the database, sign JWTs with jose, and verify them.
 *
 * Run with: npx tsx src/utils/jwt-verify.test.ts
 */

import { assert } from 'console';
import { generateKeyPair, exportJWK, SignJWT, jwtVerify } from 'jose';
import mongoose from 'mongoose';
import { verifyBearerToken, type JWTPayload } from './jwt-verify';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/lifedrop';
const BASE_URL = process.env.BETTER_AUTH_URL || 'http://localhost:5000';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => Promise<void>) {
  return fn()
    .then(() => {
      passed++;
      console.log(`  PASS: ${name}`);
    })
    .catch((err: unknown) => {
      failed++;
      console.log(`  FAIL: ${name} — ${err instanceof Error ? err.message : String(err)}`);
    });
}

async function main() {
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db!;

  // Clean up test data
  await db.collection('jwks').deleteMany({});
  await db.collection('user').deleteMany({});

  console.log('\n=== JWT Bearer Verification Tests ===\n');

  // --- Test 1: Valid JWT ---
  await test('valid JWT is accepted', async () => {
    const { publicKey, privateKey } = await generateKeyPair('Ed25519', {
      extractable: true,
    });
    const jwk = await exportJWK(publicKey);
    await db.collection('jwks').insertOne({
      _id: new mongoose.Types.ObjectId(),
      publicKey: JSON.stringify(jwk),
      privateKey: JSON.stringify(await exportJWK(privateKey)),
      alg: 'EdDSA',
      crv: 'Ed25519',
      createdAt: new Date(),
    });

    const inserted = await db.collection('jwks').findOne({});
    const kid = inserted!._id.toString();

    const jwt = await new SignJWT({
      sub: 'test-user-id',
      email: 'test@example.com',
      role: 'donor',
      status: 'active',
    })
      .setProtectedHeader({ alg: 'EdDSA', kid })
      .setIssuer(BASE_URL)
      .setAudience(BASE_URL)
      .setExpirationTime('15m')
      .sign(privateKey);

    const result = await verifyBearerToken(jwt);
    if (!result || result.payload.sub !== 'test-user-id') {
      throw new Error('Valid JWT was not accepted');
    }
  });

  // --- Test 2: Invalid token (malformed) ---
  await test('malformed token is rejected', async () => {
    const result = await verifyBearerToken('not-a-jwt');
    if (result) throw new Error('Malformed token was accepted');
  });

  // --- Test 3: Invalid token (wrong signature) ---
  await test('token with wrong signature is rejected', async () => {
    const { publicKey } = await generateKeyPair('Ed25519', { extractable: true });
    const { privateKey: wrongPrivateKey } = await generateKeyPair('Ed25519', {
      extractable: true,
    });
    const jwk = await exportJWK(publicKey);
    await db.collection('jwks').insertOne({
      _id: new mongoose.Types.ObjectId(),
      publicKey: JSON.stringify(jwk),
      privateKey: JSON.stringify(await exportJWK(wrongPrivateKey)),
      alg: 'EdDSA',
      crv: 'Ed25519',
      createdAt: new Date(),
    });

    const inserted = await db.collection('jwks').findOne({});
    const kid = inserted!._id.toString();

    const jwt = await new SignJWT({ sub: 'user' })
      .setProtectedHeader({ alg: 'EdDSA', kid })
      .setIssuer(BASE_URL)
      .setAudience(BASE_URL)
      .setExpirationTime('15m')
      .sign(wrongPrivateKey);

    const result = await verifyBearerToken(jwt);
    if (result) throw new Error('Wrong-signature token was accepted');
  });

  // --- Test 4: Expired token ---
  await test('expired token is rejected', async () => {
    const { publicKey, privateKey } = await generateKeyPair('Ed25519', {
      extractable: true,
    });
    const jwk = await exportJWK(publicKey);
    await db.collection('jwks').insertOne({
      _id: new mongoose.Types.ObjectId(),
      publicKey: JSON.stringify(jwk),
      privateKey: JSON.stringify(await exportJWK(privateKey)),
      alg: 'EdDSA',
      crv: 'Ed25519',
      createdAt: new Date(),
    });

    const inserted = await db.collection('jwks').findOne({});
    const kid = inserted!._id.toString();

    const jwt = await new SignJWT({ sub: 'user' })
      .setProtectedHeader({ alg: 'EdDSA', kid })
      .setIssuer(BASE_URL)
      .setAudience(BASE_URL)
      .setExpirationTime('0s') // already expired
      .sign(privateKey);

    const result = await verifyBearerToken(jwt);
    if (result) throw new Error('Expired token was accepted');
  });

  // --- Test 5: Missing kid ---
  await test('token without kid is rejected', async () => {
    const { privateKey } = await generateKeyPair('Ed25519', { extractable: true });
    const jwt = await new SignJWT({ sub: 'user' })
      .setProtectedHeader({ alg: 'EdDSA' }) // no kid
      .setIssuer(BASE_URL)
      .setAudience(BASE_URL)
      .setExpirationTime('15m')
      .sign(privateKey);

    const result = await verifyBearerToken(jwt);
    if (result) throw new Error('Token without kid was accepted');
  });

  // --- Test 6: Unknown kid ---
  await test('token with unknown kid is rejected', async () => {
    const { privateKey } = await generateKeyPair('Ed25519', { extractable: true });
    const jwt = await new SignJWT({ sub: 'user' })
      .setProtectedHeader({ alg: 'EdDSA', kid: 'unknown-key-id' })
      .setIssuer(BASE_URL)
      .setAudience(BASE_URL)
      .setExpirationTime('15m')
      .sign(privateKey);

    const result = await verifyBearerToken(jwt);
    if (result) throw new Error('Token with unknown kid was accepted');
  });

  // --- Test 7: Wrong issuer ---
  await test('token with wrong issuer is rejected', async () => {
    const { publicKey, privateKey } = await generateKeyPair('Ed25519', {
      extractable: true,
    });
    const jwk = await exportJWK(publicKey);
    await db.collection('jwks').insertOne({
      _id: new mongoose.Types.ObjectId(),
      publicKey: JSON.stringify(jwk),
      privateKey: JSON.stringify(await exportJWK(privateKey)),
      alg: 'EdDSA',
      crv: 'Ed25519',
      createdAt: new Date(),
    });

    const inserted = await db.collection('jwks').findOne({});
    const kid = inserted!._id.toString();

    const jwt = await new SignJWT({ sub: 'user' })
      .setProtectedHeader({ alg: 'EdDSA', kid })
      .setIssuer('http://evil.com') // wrong issuer
      .setAudience(BASE_URL)
      .setExpirationTime('15m')
      .sign(privateKey);

    const result = await verifyBearerToken(jwt);
    if (result) throw new Error('Wrong issuer token was accepted');
  });

  // --- Test 8: Wrong audience ---
  await test('token with wrong audience is rejected', async () => {
    const { publicKey, privateKey } = await generateKeyPair('Ed25519', {
      extractable: true,
    });
    const jwk = await exportJWK(publicKey);
    await db.collection('jwks').insertOne({
      _id: new mongoose.Types.ObjectId(),
      publicKey: JSON.stringify(jwk),
      privateKey: JSON.stringify(await exportJWK(privateKey)),
      alg: 'EdDSA',
      crv: 'Ed25519',
      createdAt: new Date(),
    });

    const inserted = await db.collection('jwks').findOne({});
    const kid = inserted!._id.toString();

    const jwt = await new SignJWT({ sub: 'user' })
      .setProtectedHeader({ alg: 'EdDSA', kid })
      .setIssuer(BASE_URL)
      .setAudience('http://evil.com') // wrong audience
      .setExpirationTime('15m')
      .sign(privateKey);

    const result = await verifyBearerToken(jwt);
    if (result) throw new Error('Wrong audience token was accepted');
  });

  // Clean up
  await db.collection('jwks').deleteMany({});
  await db.collection('user').deleteMany({});
  await mongoose.disconnect();

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
