/**
 * Unit tests for auth middleware, RBAC, and blocked-account logic.
 *
 * Run with: npx tsx src/middleware/auth.test.ts
 */

import { AppError } from '../utils/app-error.js';
import { HTTP } from '../utils/constants.js';
import { authMiddleware } from './auth.js';
import { rbac, type Role } from './rbac.js';
import { blockedCheck } from './blocked.js';

let passed = 0;
let failed = 0;

// Use a mutable object so the `called` flag is shared by reference,
// not copied by value when destructured.
function captureNext() {
  const state = { called: false, captured: null as AppError | null };
  const next = ((err?: unknown) => {
    state.called = true;
    if (err) state.captured = err as AppError;
  }) as unknown as (err?: any) => void;
  return { next, state };
}

async function main() {
  console.log('\n=== Auth Middleware / RBAC / Blocked Tests ===\n');

  // ---------- Test 1: Missing Authorization header ----------
  {
    const { next, state } = captureNext();
    const req: any = { headers: {} };
    await authMiddleware(req, {} as any, next);
    if (!state.called) throw new Error('next() was not called');
    if (!state.captured) throw new Error('No error passed to next()');
    if (state.captured.statusCode !== HTTP.UNAUTHORIZED) throw new Error('Expected 401');
    if (state.captured.errorCode !== 'MISSING_TOKEN') throw new Error('Expected MISSING_TOKEN');
    passed++;
    console.log('  PASS: missing Authorization header is rejected');
  }

  // ---------- Test 2: Non-Bearer header ----------
  {
    const { next, state } = captureNext();
    const req: any = { headers: { authorization: 'Basic abc123' } };
    await authMiddleware(req, {} as any, next);
    if (!state.called) throw new Error('next() was not called');
    if (!state.captured) throw new Error('No error passed to next()');
    if (state.captured.statusCode !== HTTP.UNAUTHORIZED) throw new Error('Expected 401');
    if (state.captured.errorCode !== 'MISSING_TOKEN') throw new Error('Expected MISSING_TOKEN');
    passed++;
    console.log('  PASS: non-Bearer header is rejected');
  }

  // ---------- Test 3: Empty Bearer token ----------
  {
    const { next, state } = captureNext();
    const req: any = { headers: { authorization: 'Bearer ' } };
    await authMiddleware(req, {} as any, next);
    if (!state.called) throw new Error('next() was not called');
    if (!state.captured) throw new Error('No error passed to next()');
    if (state.captured.statusCode !== HTTP.UNAUTHORIZED) throw new Error('Expected 401');
    passed++;
    console.log('  PASS: empty Bearer token is rejected');
  }

  // ---------- Test 4: RBAC - donor blocked from admin ----------
  {
    const chain = rbac(['admin'] as Role[]);
    const roleCheck = chain[1];
    const { next, state } = captureNext();
    const req: any = { user: { id: 'u1', role: 'donor', status: 'active' } };
    roleCheck(req, {} as any, next);
    if (!state.called) throw new Error('next() was not called');
    if (!state.captured) throw new Error('No error passed to next()');
    if (state.captured.statusCode !== HTTP.FORBIDDEN) throw new Error('Expected 403');
    if (state.captured.errorCode !== 'INSUFFICIENT_ROLE') throw new Error('Expected INSUFFICIENT_ROLE');
    passed++;
    console.log('  PASS: rbac blocks donor from admin endpoint');
  }

  // ---------- Test 5: RBAC - admin allowed ----------
  {
    const chain = rbac(['admin'] as Role[]);
    const roleCheck = chain[1];
    const { next, state } = captureNext();
    const req: any = { user: { id: 'u1', role: 'admin', status: 'active' } };
    roleCheck(req, {} as any, next);
    if (!state.called) throw new Error('next() was not called');
    passed++;
    console.log('  PASS: rbac allows admin to admin endpoint');
  }

  // ---------- Test 6: RBAC - volunteer allowed ----------
  {
    const chain = rbac(['admin', 'volunteer'] as Role[]);
    const roleCheck = chain[1];
    const { next, state } = captureNext();
    const req: any = { user: { id: 'u1', role: 'volunteer', status: 'active' } };
    roleCheck(req, {} as any, next);
    if (!state.called) throw new Error('next() was not called');
    passed++;
    console.log('  PASS: rbac allows volunteer to volunteer/admin endpoint');
  }

  // ---------- Test 7: Blocked user rejected ----------
  {
    const { next, state } = captureNext();
    const req: any = { user: { id: 'u1', role: 'donor', status: 'blocked' } };
    blockedCheck(req, {} as any, next);
    if (!state.called) throw new Error('next() was not called');
    if (!state.captured) throw new Error('No error passed to next()');
    if (state.captured.statusCode !== HTTP.FORBIDDEN) throw new Error('Expected 403');
    if (state.captured.errorCode !== 'ACCOUNT_BLOCKED') throw new Error('Expected ACCOUNT_BLOCKED');
    passed++;
    console.log('  PASS: blockedCheck rejects blocked user');
  }

  // ---------- Test 8: Active user passes blockedCheck ----------
  {
    const { next, state } = captureNext();
    const req: any = { user: { id: 'u1', role: 'donor', status: 'active' } };
    blockedCheck(req, {} as any, next);
    if (!state.called) throw new Error('next() was not called');
    passed++;
    console.log('  PASS: blockedCheck allows active user');
  }

  // ---------- Test 9: Missing user in blockedCheck ----------
  {
    const { next, state } = captureNext();
    const req: any = { user: undefined };
    blockedCheck(req, {} as any, next);
    if (!state.called) throw new Error('next() was not called');
    if (!state.captured) throw new Error('No error passed to next()');
    if (state.captured.statusCode !== HTTP.UNAUTHORIZED) throw new Error('Expected 401');
    passed++;
    console.log('  PASS: blockedCheck rejects missing user');
  }

  // ---------- Test 10: Missing user in rbac ----------
  {
    const chain = rbac(['admin'] as Role[]);
    const roleCheck = chain[1];
    const { next, state } = captureNext();
    const req: any = { user: undefined };
    roleCheck(req, {} as any, next);
    if (!state.called) throw new Error('next() was not called');
    if (!state.captured) throw new Error('No error passed to next()');
    if (state.captured.statusCode !== HTTP.UNAUTHORIZED) throw new Error('Expected 401');
    if (state.captured.errorCode !== 'NOT_AUTHENTICATED') throw new Error('Expected NOT_AUTHENTICATED');
    passed++;
    console.log('  PASS: rbac rejects missing user');
  }

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
