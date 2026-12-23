/**
 * Application-wide constants.
 * Status enums, role enums, blood groups, and other fixed values.
 */

/** User roles */
export const USER_ROLES = {
  DONOR: 'donor',
  VOLUNTEER: 'volunteer',
  ADMIN: 'admin',
} as const;

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES];

/** User account status */
export const USER_STATUS = {
  ACTIVE: 'active',
  BLOCKED: 'blocked',
} as const;

export type UserStatus = (typeof USER_STATUS)[keyof typeof USER_STATUS];

/** Donation request statuses */
export const REQUEST_STATUS = {
  PENDING: 'pending',
  INPROGRESS: 'inprogress',
  DONE: 'done',
  CANCELED: 'canceled',
} as const;

export type RequestStatus = (typeof REQUEST_STATUS)[keyof typeof REQUEST_STATUS];

/**
 * Allowed donation request status transitions.
 * Workflow: pending → inprogress → done, with cancellation allowed
 * from pending and inprogress. `done` and `canceled` are terminal.
 */
export const REQUEST_STATUS_TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  [REQUEST_STATUS.PENDING]: [REQUEST_STATUS.INPROGRESS, REQUEST_STATUS.CANCELED],
  [REQUEST_STATUS.INPROGRESS]: [REQUEST_STATUS.DONE, REQUEST_STATUS.CANCELED],
  [REQUEST_STATUS.DONE]: [],
  [REQUEST_STATUS.CANCELED]: [],
};

/** Returns true when `from` → `to` is a permitted status transition. */
export const canTransitionRequestStatus = (from: string, to: string): boolean => {
  const allowed = (
    REQUEST_STATUS_TRANSITIONS as Record<string, readonly string[]>
  )[from];
  return Array.isArray(allowed) && allowed.includes(to);
};

/** Supported blood groups */
export const BLOOD_GROUPS = [
  'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-',
] as const;

export type BloodGroup = (typeof BLOOD_GROUPS)[number];

/** HTTP status code aliases for readability */
export const HTTP = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
} as const;
