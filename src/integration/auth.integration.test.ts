/**
 * Integration tests for the full JWT Bearer authentication flow.
 *
 * Requires a running MongoDB instance and the backend server started
 * via `npx tsx src/server.ts`.
 *
 * Tests:
 * 1. Health check (GET /health)
 * 2. User registration (POST /api/auth/sign-up/email)
 * 3. User login (POST /api/auth/sign-in/email)
 * 4. JWT token exchange (GET /api/auth/token)
 * 5. Valid JWT access to protected endpoint
 * 6. Invalid JWT rejection
 * 7. Missing token rejection
 *
 * Run with: npx tsx src/integration/auth.integration.test.ts
 */

import { AppError } from '../utils/app-error';
import { HTTP } from '../utils/constants';

const BASE = 'http://localhost:5000';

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

async function request(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: unknown; headers: Record<string, string> }> {
  const url = new URL(path, BASE);
  const fetchOpts: RequestInit = {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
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

async function main() {
  console.log('\n=== JWT Bearer Integration Tests ===\n');
  console.log('NOTE: Ensure the server is running (npx tsx src/server.ts) before running these tests.\n');

  const testEmail = `test-${Date.now()}@example.com`;
  const testPassword = 'SecurePass123!';
  let accessToken = '';

  // --- Test 1: Health check ---
  await test('GET /health returns 200', async () => {
    const res = await request('GET', '/health');
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    if (!(res.body as any)?.success) throw new Error('Response missing success flag');
  });

  // --- Test 2: Registration ---
  await test('POST /api/auth/sign-up/email registers a user', async () => {
    const res = await request('POST', '/api/auth/sign-up/email', {
      name: 'Test User',
      email: testEmail,
      password: testPassword,
    });
    if (res.status !== 200 && res.status !== 201) {
      throw new Error(`Expected 200/201, got ${res.status}: ${JSON.stringify(res.body)}`);
    }
  });

  // --- Test 3: Login ---
  await test('POST /api/auth/sign-in/email logs in and sets session cookie', async () => {
    const res = await request('POST', '/api/auth/sign-in/email', {
      email: testEmail,
      password: testPassword,
    });
    if (res.status !== 200) {
      throw new Error(`Expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
    }
    const setCookie = res.headers['set-cookie'];
    if (!setCookie) throw new Error('No session cookie set on login');
  });

  // --- Test 4: JWT token exchange ---
  await test('GET /api/auth/token returns a JWT', async () => {
    const loginRes = await request('POST', '/api/auth/sign-in/email', {
      email: testEmail,
      password: testPassword,
    });
    const cookie = loginRes.headers['set-cookie'];
    if (!cookie) throw new Error('No session cookie from login');

    const res = await request('GET', '/api/auth/token', undefined, {
      Cookie: Array.isArray(cookie) ? cookie.join('; ') : cookie,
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

  // --- Test 5: Valid JWT access ---
  await test('Valid Bearer JWT accesses protected endpoint', async () => {
    if (!accessToken) throw new Error('No access token available');
    const res = await request('GET', '/api/auth/get-session', undefined, {
      Authorization: `Bearer ${accessToken}`,
    });
    if (res.status !== 200) {
      throw new Error(`Expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
    }
  });

  // --- Test 6: Invalid JWT rejection ---
  await test('Invalid Bearer JWT is rejected', async () => {
    const res = await request('GET', '/api/auth/get-session', undefined, {
      Authorization: 'Bearer invalid.token.here',
    });
    if (res.status !== 401) {
      throw new Error(`Expected 401, got ${res.status}`);
    }
  });

  // --- Test 7: Missing token rejection ---
  await test('Missing Authorization header is rejected', async () => {
    const res = await request('GET', '/api/auth/get-session');
    if (res.status !== 401) {
      throw new Error(`Expected 401, got ${res.status}`);
    }
  });

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Integration test failed:', err);
  process.exit(1);
});
