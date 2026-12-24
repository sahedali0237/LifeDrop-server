/**
 * Unit tests for the donation request status transition workflow.
 *
 * Covers REQUEST_STATUS_TRANSITIONS and canTransitionRequestStatus:
 *   pending    → inprogress | canceled
 *   inprogress → done | canceled
 *   done / canceled are terminal
 *
 * Pure logic tests — no database or server required.
 *
 * Run with: npx tsx src/utils/constants.test.ts
 */

import {
  REQUEST_STATUS,
  REQUEST_STATUS_TRANSITIONS,
  canTransitionRequestStatus,
} from './constants.js';

let passed = 0;
let failed = 0;

const check = (label: string, actual: boolean, expected: boolean) => {
  if (actual === expected) {
    passed++;
    console.log(`  PASS: ${label}`);
  } else {
    failed++;
    console.log(`  FAIL: ${label} (expected ${expected}, got ${actual})`);
  }
};

function main() {
  console.log('\n=== Request Status Transition Tests ===\n');

  // Allowed transitions from pending
  check('pending → inprogress is allowed', canTransitionRequestStatus('pending', 'inprogress'), true);
  check('pending → canceled is allowed', canTransitionRequestStatus('pending', 'canceled'), true);
  check('pending → done is rejected', canTransitionRequestStatus('pending', 'done'), false);
  check('pending → pending is rejected', canTransitionRequestStatus('pending', 'pending'), false);

  // Allowed transitions from inprogress
  check('inprogress → done is allowed', canTransitionRequestStatus('inprogress', 'done'), true);
  check('inprogress → canceled is allowed', canTransitionRequestStatus('inprogress', 'canceled'), true);
  check('inprogress → inprogress is rejected', canTransitionRequestStatus('inprogress', 'inprogress'), false);

  // Terminal states
  check('done → inprogress is rejected', canTransitionRequestStatus('done', 'inprogress'), false);
  check('done → done is rejected', canTransitionRequestStatus('done', 'done'), false);
  check('canceled → inprogress is rejected', canTransitionRequestStatus('canceled', 'inprogress'), false);
  check('canceled → pending is rejected', canTransitionRequestStatus('canceled', 'pending'), false);

  // Unknown source statuses are never allowed
  check('unknown status is rejected', canTransitionRequestStatus('weird', 'pending'), false);

  // The transition table matches the allowed-destination helper
  const allStatuses = Object.values(REQUEST_STATUS) as string[];
  let tableConsistent = true;
  for (const from of allStatuses) {
    for (const to of allStatuses) {
      const expected = Array.isArray(REQUEST_STATUS_TRANSITIONS[from as keyof typeof REQUEST_STATUS_TRANSITIONS])
        ? (REQUEST_STATUS_TRANSITIONS[from as keyof typeof REQUEST_STATUS_TRANSITIONS] as readonly string[]).includes(to)
        : false;
      if (canTransitionRequestStatus(from, to) !== expected) tableConsistent = false;
    }
  }
  check('transition table is consistent with the helper', tableConsistent, true);

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main();
