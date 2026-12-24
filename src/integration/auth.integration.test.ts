/**
 * Integration tests for the full JWT Bearer authentication flow.
 *
 * SELF-CONTAINED SERVER (TASK 1):
 *   - This suite launches its own backend server process (src/server.ts)
 *     as a child process. It never uses an externally running dev server.
 *   - The child server receives MONGODB_URI pointing exclusively at the
 *     dedicated test database lifedrop_auth_integration_test. The
 *     production MONGODB_URI is read only to derive the test URI and is
 *     never passed to the child process.
 *   - The suite waits for the child server's /health endpoint before
 *     running tests and stops the child server on success, failure, or
 *     interruption.
 *
 * STRICT DATABASE SAFEGUARDS (TASK 2):
 *   - The resolved test database name must be exactly
 *     lifedrop_auth_integration_test (exact match — never a loose
 *     contains("test") check). Missing, malformed, or production
 *     database URIs abort the suite before any server starts.
 *   - MongoDB URI derivation replaces the existing database path while
 *     preserving query parameters.
 *   - The child server receives only the validated test database URI.
 *
 * SAFE CLEANUP (TASK 3):
 *   - A unique email is used per test run.
 *   - Only documents belonging to the unique test user are removed from
 *     the Better Auth collections that registration/login may create:
 *     user, session, account, and verification — each deletion is
 *     scoped by email or userId.
 *   - No unscoped deleteMany({}), dropDatabase(), or broad collection
 *     deletion is ever used. JWKS signing keys are never touched.
 *
 * Tests:
 *   1. Health check (GET /health)
 *   2. User registration (POST /api/auth/sign-up/email)
 *   3. User login (POST /api/auth/sign-in/email) → session cookie
 *   4. JWT token exchange (GET /api/auth/token) → Bearer JWT
 *   5–10. PENDING (no real protected routes exist yet — Phase 2+)
 *   11. Cookie-based get-session → 200
 *   12. Bearer token on get-session (informational)
 *
 * Run with: npx tsx src/integration/auth.integration.test.ts
 */

import dotenv from 'dotenv';
dotenv.config();

import { spawn, type ChildProcess } from 'child_process';
import { join, dirname } from 'path';
import mongoose from 'mongoose';

const EXPECTED_TEST_DB_NAME = 'lifedrop_auth_integration_test';
const HEALTH_TIMEOUT_MS = 30_000;
const HEALTH_POLL_INTERVAL_MS = 250;
const CHILD_SHUTDOWN_GRACE_MS = 5_000;

// The parent process may hold the production MONGODB_URI. It is used only
// to derive the dedicated test database URI; it is never inherited by the
// child server.
const PARENT_MONGODB_URI = process.env.MONGODB_URI;
const EXPLICIT_TEST_URI = process.env.MONGODB_TEST_URI;

const TEST_USER_EMAIL = `integration-test-${Date.now()}-${process.pid}@example.com`;
const TEST_PASSWORD = 'SecurePass123!';

interface ParsedMongoUri {
  scheme: string; // e.g. 'mongodb://' or 'mongodb+srv://'
  userinfo: string | undefined; // 'user:pass' (credentials), without '@'
  hosts: string; // host:port[,host:port...]
  dbPath: string | undefined; // database name if present in the path
  query: string; // query string without leading '?'
}

const MONGO_SCHEME_RE = /^mongodb(?:\+srv)?:\/\//i;

/**
 * Parse a MongoDB connection string into its components without relying on
 * the WHATWG URL API (which rejects some valid MongoDB URIs, e.g. those
 * with no database path or certain auth formats).
 *
 * Returns null when the URI is missing, uses a non-MongoDB scheme, or is
 * otherwise malformed.
 */
function parseMongoUri(uri: string): ParsedMongoUri | null {
  if (!uri || typeof uri !== 'string') return null;
  const schemeMatch = uri.match(MONGO_SCHEME_RE);
  if (!schemeMatch) return null;

  const scheme = schemeMatch[0];
  let rest = uri.slice(scheme.length);

  let userinfo: string | undefined;
  const atIdx = rest.indexOf('@');
  if (atIdx !== -1) {
    userinfo = rest.slice(0, atIdx);
    rest = rest.slice(atIdx + 1);
  }

  const qIdx = rest.indexOf('?');
  const hostPath = qIdx === -1 ? rest : rest.slice(0, qIdx);
  const query = qIdx === -1 ? '' : rest.slice(qIdx + 1);

  const slashIdx = hostPath.indexOf('/');
  let hosts: string;
  let dbPath: string | undefined;
  if (slashIdx === -1) {
    hosts = hostPath;
    dbPath = undefined;
  } else {
    hosts = hostPath.slice(0, slashIdx);
    dbPath = hostPath.slice(slashIdx + 1);
  }

  if (!hosts) return null;
  return { scheme, userinfo, hosts, dbPath, query };
}

/**
 * Extract the database name from a MongoDB URI. Returns undefined when the
 * URI is missing, malformed, uses a non-MongoDB scheme, or has no database
 * path segment.
 */
function parseMongoDatabaseName(uri: string): string | undefined {
  const parsed = parseMongoUri(uri);
  return parsed?.dbPath;
}

/**
 * Replace the database path of a MongoDB URI with the dedicated test
 * database name while preserving the scheme, credentials, hosts, port,
 * and query parameters. Handles URIs with or without an existing database
 * path.
 */
function deriveTestDatabaseUri(uri: string): string {
  const parsed = parseMongoUri(uri);
  if (!parsed) {
    throw new Error(
      'Cannot derive test database URI: source MongoDB URI is malformed or uses a non-MongoDB scheme.',
    );
  }
  return (
    `${parsed.scheme}` +
    `${parsed.userinfo ? parsed.userinfo + '@' : ''}` +
    `${parsed.hosts}/` +
    `${EXPECTED_TEST_DB_NAME}` +
    `${parsed.query ? '?' + parsed.query : ''}`
  );
}

/**
 * Resolve and strictly validate the test database URI.
 * Throws if the URI is missing, malformed, or does not target exactly
 * lifedrop_auth_integration_test. Runs before any server process starts.
 *
 * Safeguards:
 *   - Exact-match on the database name (never a loose contains("test")).
 *   - When MONGODB_TEST_URI is explicitly provided, its database name must
 *     equal the dedicated integration-test database.
 *   - When derived from MONGODB_URI, the existing database path (if any)
 *     is replaced with the test database name, so production is never
 *     targeted.
 */
function resolveValidatedTestDatabaseUri(): string {
  const source = EXPLICIT_TEST_URI ?? PARENT_MONGODB_URI;

  if (!source) {
    throw new Error(
      'Integration test aborted: MONGODB_URI is not set. Cannot resolve a test database URI.',
    );
  }

  // When an explicit test URI is provided, validate it directly.
  if (EXPLICIT_TEST_URI) {
    const parsed = parseMongoUri(EXPLICIT_TEST_URI);
    if (!parsed) {
      throw new Error(
        'Integration test aborted: MONGODB_TEST_URI is malformed or uses a non-MongoDB scheme.',
      );
    }
    if (!parsed.dbPath || parsed.dbPath !== EXPECTED_TEST_DB_NAME) {
      throw new Error(
        `Integration test aborted: MONGODB_TEST_URI targets database "${
          parsed.dbPath ?? '<none>'
        }", but the dedicated integration-test database is "${EXPECTED_TEST_DB_NAME}".`,
      );
    }
    return EXPLICIT_TEST_URI;
  }

  // Otherwise derive the test URI from the parent MONGODB_URI. The parent
  // URI may point at the production database (or have no database path);
  // we always replace the database path with the dedicated test database.
  const parentParsed = parseMongoUri(PARENT_MONGODB_URI!);
  if (!parentParsed) {
    throw new Error(
      'Integration test aborted: MONGODB_URI is malformed or uses a non-MongoDB scheme.',
    );
  }

  const testUri = deriveTestDatabaseUri(PARENT_MONGODB_URI!);

  // Confirm the derived URI targets exactly the dedicated test database.
  const derivedDbName = parseMongoDatabaseName(testUri);
  if (derivedDbName !== EXPECTED_TEST_DB_NAME) {
    throw new Error(
      `Integration test aborted: derived test database "${derivedDbName}" is not "${EXPECTED_TEST_DB_NAME}".`,
    );
  }

  return testUri;
}

// Use a dedicated ephemeral port so the child test server can never bind to
// (or accidentally talk to) an already-running development server on port 5000.
const PORT =
  Number(process.env.INTEGRATION_TEST_PORT) ||
  Math.floor(20000 + Math.random() * 20000);
const BASE = `http://127.0.0.1:${PORT}`;
// Development CORS allows localhost origins; Better Auth also expects the
// Origin header to match this child's BETTER_AUTH_URL.
const ORIGIN = `http://localhost:${PORT}`;

interface TestServer {
  child: ChildProcess;
  readStderr: () => string;
}

/**
 * Launch the backend server as a child process with ONLY the validated
 * test database URI as MONGODB_URI. Other required environment variables
 * (PORT, BETTER_AUTH_SECRET, BETTER_AUTH_URL, CORS_ORIGIN, ...) are
 * inherited from the parent process but never logged or printed.
 */
function startTestServer(testUri: string): TestServer {
  const childEnv = { ...process.env };
  childEnv.MONGODB_URI = testUri;
  delete childEnv.MONGODB_TEST_URI;
  // Isolate the child's port and auth base URL from any running dev server.
  childEnv.PORT = String(PORT);
  childEnv.BETTER_AUTH_URL = ORIGIN;
  // Run the child test server in development mode so the CORS middleware
  // permits localhost origins (the test client hits http://127.0.0.1:PORT).
  // NODE_ENV is not a secret and is safe to set explicitly.
  childEnv.NODE_ENV = 'development';

  // tsx's package entry is its ESM loader; the executable CLI lives at
  // dist/cli.mjs next to it (same as `npx tsx`).
  const tsxCli = join(dirname(require.resolve('tsx')), 'cli.mjs');
  // ESM-compatible __dirname replacement
  const __filenameToPath = new URL(import.meta.url).pathname;
  const __dirname = dirname(__filenameToPath);
  const serverEntry = join(__dirname, '..', 'server.ts'); // src/server.ts

  let capturedStderr = '';
  const child = spawn(process.execPath, [tsxCli, serverEntry], {
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stderr?.on('data', (chunk) => {
    const text = chunk.toString();
    capturedStderr += text;
    process.stderr.write(chunk); // surface server logs (no secrets logged by the app)
  });
  child.stdout?.on('data', (chunk) => {
    process.stdout.write(chunk);
  });

  return {
    child,
    readStderr: () => capturedStderr,
  };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Wait for the child server's /health endpoint. Abort (throw) if the
 * child process exits first or the timeout elapses — never fall back to
 * an externally running development server.
 */
async function waitForHealth(
  server: TestServer,
  base: string,
): Promise<void> {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  let lastError: unknown = null;

  while (Date.now() < deadline) {
    if (server.child.exitCode !== null) {
      throw new Error(
        `Test server exited before becoming healthy (code ${server.child.exitCode}). Stderr:\n${server.readStderr()}`,
      );
    }
    try {
      const res = await fetch(`${base}/health`);
      if (res.status === 200) return;
    } catch (err) {
      lastError = err;
    }
    await sleep(HEALTH_POLL_INTERVAL_MS);
  }

  throw new Error(
    `Test server did not become healthy within ${HEALTH_TIMEOUT_MS}ms. ` +
      `Last error: ${lastError}. Stderr:\n${server.readStderr()}`,
  );
}

/**
 * Stop the child server reliably: SIGTERM, then SIGKILL after a grace
 * period. Waits for the process to exit.
 */
async function stopServer(server: TestServer): Promise<void> {
  if (!server.child || server.child.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    const done = () => resolve();
    server.child.once('exit', done);
    server.child.kill('SIGTERM');
    setTimeout(() => {
      try {
        server.child.kill('SIGKILL');
      } catch {}
      done();
    }, CHILD_SHUTDOWN_GRACE_MS);
  });
}

let passed = 0;
let failed = 0;
let pending = 0;

function test(name: string, fn: () => Promise<void>) {
  return fn()
    .then(() => {
      passed++;
      console.log(`  PASS: ${name}`);
    })
    .catch((err: unknown) => {
      failed++;
      console.log(
        `  FAIL: ${name} — ${err instanceof Error ? err.message : String(err)}`,
      );
    });
}

function testPending(name: string) {
  pending++;
  console.log(`  PENDING: ${name}`);
}

async function request(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: unknown; headers: Record<string, string> }> {
  const url = new URL(path, BASE);
  const fetchOpts: RequestInit = {
    method,
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers },
  };
  if (body) fetchOpts.body = JSON.stringify(body);
  const res = await fetch(url.toString(), fetchOpts);
  const responseHeaders: Record<string, string> = {};
  res.headers.forEach((v, k) => {
    responseHeaders[k] = v;
  });
  let bodyText: string | undefined;
  try {
    bodyText = await res.text();
  } catch {}
  let parsed: unknown = bodyText;
  if (bodyText && bodyText.startsWith('{')) {
    try {
      parsed = JSON.parse(bodyText);
    } catch {}
  }
  return { status: res.status, body: parsed, headers: responseHeaders };
}

/**
 * Scoped cleanup of Better Auth documents created for the unique test
 * user. Runs against the dedicated test database only, never against
 * the production database. Collections touched:
 *   - user            (deleteOne by _id)
 *   - session         (deleteMany by userId)
 *   - account         (deleteMany by userId)
 *   - verification    (deleteMany by email/identifier)
 *
 * No unscoped deleteMany({}), dropDatabase(), or broad collection
 * deletion is used. The jwks collection (signing keys) is never touched.
 */
async function cleanupTestData(testUri: string): Promise<void> {
  let connected = false;
  try {
    await mongoose.connect(testUri);
    connected = true;
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('MongoDB connection is not ready during cleanup');
    }
    if (db.databaseName !== EXPECTED_TEST_DB_NAME) {
      throw new Error(
        `Refusing cleanup: connected to "${db.databaseName}", expected "${EXPECTED_TEST_DB_NAME}"`,
      );
    }

    const userDoc = await db.collection('user').findOne({
      email: TEST_USER_EMAIL,
    });
    if (userDoc) {
      const userId = userDoc._id;
      const userIdString = userId.toString();
      const userIdFilter = { $or: [{ userId }, { userId: userIdString }] };
      await db.collection('session').deleteMany(userIdFilter);
      await db.collection('account').deleteMany(userIdFilter);
      await db
        .collection('verification')
        .deleteMany({
          $or: [{ email: TEST_USER_EMAIL }, { identifier: TEST_USER_EMAIL }],
        });
      await db.collection('user').deleteOne({ _id: userId });
    }
  } catch (cleanupErr) {
    console.error(
      'Cleanup warning: could not remove test data:',
      cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr),
    );
  } finally {
    if (connected) {
      await mongoose.disconnect().catch(() => {});
    }
  }
}

async function main() {
  // --- Strict validation BEFORE starting any server (TASK 2) ---
  const testUri = resolveValidatedTestDatabaseUri();
  console.log('\n=== JWT Bearer Integration Tests (self-contained test server) ===\n');
  console.log(`Target database: ${EXPECTED_TEST_DB_NAME}`);

  let sessionCookie = '';
  let accessToken = '';

  let server: TestServer | null = null;
  let shuttingDown = false;

  async function initiateShutdown(exitCode: number): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    if (server) {
      await cleanupTestData(testUri);
      await stopServer(server);
    }
    process.exit(exitCode);
  }

  process.on('SIGINT', () => void initiateShutdown(130));
  process.on('SIGTERM', () => void initiateShutdown(143));

  try {
    // --- Launch the child test server (TASK 1) ---
    server = startTestServer(testUri);
    await waitForHealth(server, BASE);

    // --- Test 1: Health check ---
    await test('GET /health returns 200', async () => {
      const res = await request('GET', '/health');
      if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
      if (!(res.body as any)?.success) throw new Error('Response missing success flag');
    });

    // --- Test 2: Registration ---
    await test('POST /api/auth/sign-up/email registers a user', async () => {
      const res = await request('POST', '/api/auth/sign-up/email', {
        name: 'Integration Test User',
        email: TEST_USER_EMAIL,
        password: TEST_PASSWORD,
      });
      if (res.status !== 200 && res.status !== 201) {
        throw new Error(
          `Expected 200/201, got ${res.status}: ${JSON.stringify(res.body)}`,
        );
      }
    });

    // --- Test 3: Login ---
    await test('POST /api/auth/sign-in/email logs in and sets session cookie', async () => {
      const res = await request('POST', '/api/auth/sign-in/email', {
        email: TEST_USER_EMAIL,
        password: TEST_PASSWORD,
      });
      if (res.status !== 200) {
        throw new Error(`Expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
      }
      const setCookie = res.headers['set-cookie'];
      if (!setCookie) throw new Error('No session cookie set on login');
      sessionCookie = Array.isArray(setCookie) ? setCookie.join('; ') : setCookie;
    });

    // --- Test 4: JWT token exchange ---
    await test('GET /api/auth/token returns a JWT', async () => {
      const res = await request('GET', '/api/auth/token', undefined, {
        Cookie: sessionCookie,
      });
      if (res.status !== 200) {
        throw new Error(`Expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
      }
      const token = (res.body as any)?.token;
      if (!token || typeof token !== 'string') {
        throw new Error('No token in response');
      }
      accessToken = token;
      console.log(`    Obtained JWT (length: ${token.length})`);
    });

    // --- PENDING: Protected route coverage ---
    testPending('Valid Bearer JWT → 200 on real protected route (PENDING: no real route yet)');
    testPending('Invalid Bearer JWT → 401 on real protected route (PENDING: no real route yet)');
    testPending('Missing Authorization header → 401 on real protected route (PENDING: no real route yet)');
    testPending('Expired Bearer JWT → 401 on real protected route (PENDING: no real route yet)');
    testPending('Blocked user → 403 on real protected route (PENDING: no real route yet)');
    testPending('Insufficient role → 403 on real protected route (PENDING: no real route yet)');

    // --- Test 11: Cookie-based get-session (Better Auth native) ---
    await test('GET /api/auth/get-session with session cookie → 200', async () => {
      const res = await request('GET', '/api/auth/get-session', undefined, {
        Cookie: sessionCookie,
      });
      if (res.status !== 200) {
        throw new Error(`Expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
      }
    });

    // --- Test 12: Bearer token on get-session (informational) ---
    await test('GET /api/auth/get-session with Bearer token (informational)', async () => {
      const res = await request('GET', '/api/auth/get-session', undefined, {
        Authorization: `Bearer ${accessToken}`,
      });
      console.log(`    Status: ${res.status}`);
    });
  } finally {
    // --- Safe cleanup: always runs, even on failure (TASK 3) ---
    if (server) {
      await cleanupTestData(testUri);
      await stopServer(server);
    }
  }

  console.log(
    `\n=== Results: ${passed} passed, ${failed} failed, ${pending} pending ===\n`,
  );
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Integration test suite failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
