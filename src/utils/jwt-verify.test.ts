/**
 * Unit tests for verifyBearerToken utility.
 *
 * These tests require a running MongoDB instance. They create JWKS keys
 * directly in a dedicated TEST database, sign JWTs with jose, and verify them.
 *
 * Safety (test database isolation):
 *   - Connects to a dedicated test database, NEVER the application's normal
 *     production database (MONGODB_URI is used only to derive the test URI).
 *   - Aborts immediately if the resolved database is not clearly a test
 *     database (database name must contain "test").
 *   - Every document created by this suite is tagged with a unique TEST_RUN_ID.
 *   - Cleanup removes ONLY documents tagged with this test run's ID.
 *   - Better Auth's real signing key (if present in the jwks collection) is
 *     never deleted or overwritten — it has no testRunId tag.
 *   - All unscoped `deleteMany({})` operations have been removed.
 *
 * Run with: npx tsx src/utils/jwt-verify.test.ts
 * Required env: MONGODB_URI (used to derive test DB), MONGODB_TEST_URI (optional,
 *   explicit test database URI), BETTER_AUTH_URL
 */

import dotenv from 'dotenv';
dotenv.config();
import { generateKeyPair, exportJWK, SignJWT, jwtVerify } from 'jose';
import mongoose from 'mongoose';
import { verifyBearerToken, type JWTPayload } from './jwt-verify.js';

// ┌─────────────────────────────────────────────────────────────────────┐
// │ Test database isolation                                             │
// └─────────────────────────────────────────────────────────────────────┘

const MONGODB_URI = process.env.MONGODB_URI!;
// Prefer an explicit test database URI; otherwise derive one from the
// production URI by pointing at a dedicated test database name.
const MONGODB_TEST_URI =
  process.env.MONGODB_TEST_URI || deriveTestDatabaseUri(MONGODB_URI);

// Unique identifier for this test run. Every document we create is tagged
// with it so cleanup can be scoped precisely to our own documents.
const TEST_RUN_ID = `jwt-verify-${Date.now()}-${process.pid}`;

/**
 * Derive a test-database URI from a production MongoDB URI by inserting a
 * dedicated test database name into the connection path. Never returns a
 * URI that targets the production database.
 */
function deriveTestDatabaseUri(uri: string): string {
  const testDbName = 'lifedrop_jwt_test';
  const queryIdx = uri.indexOf('?');
  const base = queryIdx === -1 ? uri : uri.slice(0, queryIdx);
  const query = queryIdx === -1 ? '' : uri.slice(queryIdx);
  const schemeIdx = base.indexOf('://');
  if (schemeIdx === -1) {
    throw new Error('Refusing to derive test URI: invalid MongoDB URI.');
  }
  const authorityStart = schemeIdx + 3;
  const pathIdx = base.indexOf('/', authorityStart);
  // Drop any existing database path (e.g. /LifeDrop-database) before
  // appending the dedicated test database name.
  const hostPart = pathIdx === -1 ? base : base.slice(0, pathIdx);
  return `${hostPart}/${testDbName}${query}`;
}

/**
 * Explicit safeguard: abort testing if the configured database is not
 * clearly a test database (database name must contain "test").
 * @throws if the database name is missing or does not include "test"
 */
function assertTestDatabase(dbName: string | undefined): void {
  if (!dbName || !dbName.toLowerCase().includes('test')) {
    throw new Error(
      'Refusing to run JWT tests against a non-test database. ' +
        'Set MONGODB_TEST_URI to a database whose name contains "test".',
    );
  }
}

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
  // 1. Connect to the dedicated test database (never the production database).
  await mongoose.connect(MONGODB_TEST_URI);
  const db = mongoose.connection.db!;

  // 2. Explicit safeguard: abort if not a test database.
  assertTestDatabase(db.databaseName);

  console.log('\n=== JWT Bearer Verification Tests (isolated test database) ===\n');

  // 3. Clean up any leftover documents from previous runs of this suite.
  //    Scoped to documents tagged with a testRunId — never touches
  //    untagged production/Better Auth documents.
  await db.collection('jwks').deleteMany({ testRunId: { $exists: true } });

  const BASE_URL = process.env.BETTER_AUTH_URL || 'http://localhost:5000';

  // --- Test 1: Valid JWT ---
  await test('valid JWT is accepted', async () => {
    const { publicKey, privateKey } = await generateKeyPair('Ed25519', {
      extractable: true,
    });
    const jwk = await exportJWK(publicKey);
    const insertResult = await db.collection('jwks').insertOne({
      _id: new mongoose.Types.ObjectId(),
      testRunId: TEST_RUN_ID,
      publicKey: JSON.stringify(jwk),
      privateKey: JSON.stringify(await exportJWK(privateKey)),
      alg: 'EdDSA',
      crv: 'Ed25519',
      createdAt: new Date(),
    });

    const kid = insertResult.insertedId.toString();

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
    const insertResult = await db.collection('jwks').insertOne({
      _id: new mongoose.Types.ObjectId(),
      testRunId: TEST_RUN_ID,
      publicKey: JSON.stringify(jwk),
      privateKey: JSON.stringify(await exportJWK(wrongPrivateKey)),
      alg: 'EdDSA',
      crv: 'Ed25519',
      createdAt: new Date(),
    });

    const kid = insertResult.insertedId.toString();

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
    const insertResult = await db.collection('jwks').insertOne({
      _id: new mongoose.Types.ObjectId(),
      testRunId: TEST_RUN_ID,
      publicKey: JSON.stringify(jwk),
      privateKey: JSON.stringify(await exportJWK(privateKey)),
      alg: 'EdDSA',
      crv: 'Ed25519',
      createdAt: new Date(),
    });

    const kid = insertResult.insertedId.toString();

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
    const insertResult = await db.collection('jwks').insertOne({
      _id: new mongoose.Types.ObjectId(),
      testRunId: TEST_RUN_ID,
      publicKey: JSON.stringify(jwk),
      privateKey: JSON.stringify(await exportJWK(privateKey)),
      alg: 'EdDSA',
      crv: 'Ed25519',
      createdAt: new Date(),
    });

    const kid = insertResult.insertedId.toString();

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
    const insertResult = await db.collection('jwks').insertOne({
      _id: new mongoose.Types.ObjectId(),
      testRunId: TEST_RUN_ID,
      publicKey: JSON.stringify(jwk),
      privateKey: JSON.stringify(await exportJWK(privateKey)),
      alg: 'EdDSA',
      crv: 'Ed25519',
      createdAt: new Date(),
    });

    const kid = insertResult.insertedId.toString();

    const jwt = await new SignJWT({ sub: 'user' })
      .setProtectedHeader({ alg: 'EdDSA', kid })
      .setIssuer(BASE_URL)
      .setAudience('http://evil.com') // wrong audience
      .setExpirationTime('15m')
      .sign(privateKey);

    const result = await verifyBearerToken(jwt);
    if (result) throw new Error('Wrong audience token was accepted');
  });

  // Clean up: remove ONLY documents from this test run (tagged with TEST_RUN_ID).
  // Untagged documents — including Better Auth's real signing key — are never touched.
  await db.collection('jwks').deleteMany({ testRunId: TEST_RUN_ID });
  await mongoose.disconnect();

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
