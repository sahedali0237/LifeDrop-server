# LifeDrop Backend

LifeDrop is a Blood Donation Management Platform backend built with Express.js
and TypeScript. It connects people who need blood with potential donors and
supports donor registration, donation requests, role-based access, funding, and
an AI-powered blood-donation chatbot.

This document describes the **backend** repository only. All details here are
verified against the actual source code and `requirement.md`.

---

## Tech stack

| Layer | Technology |
|-------|------------|
| Backend framework | Express.js (TypeScript) |
| Database | MongoDB (Mongoose) |
| Authentication | Better Auth with MongoDB adapter |
| API security | JWT verification + role-based authorization (jose) |
| Validation | Zod |
| Security headers | Helmet |
| CORS | cors |
| Env loading | dotenv |
| Runtime | tsx (dev), node (build/start) |

Source: `package.json`, `requirement.md` §2 (technology requirements).

---

## Project structure (actual)

```
backend/
├── .env                    # gitignored; local secrets (never committed)
├── .gitignore
├── package.json            # name: "backend", license: ISC
├── package-lock.json
├── requirement.md          # product & engineering requirements
├── server.log              # gitignored
├── start-server.bat
├── start-server.ps1
├── tsconfig.json
└── src/
    ├── app.ts              # Express app: middleware, auth, 404, error handler
    ├── app_fixed.ts        # duplicate of app.ts
    ├── server.ts           # entry point (connects DB, awaits authReady, listens)
    ├── config/
    │   ├── db.ts           # MongoDB connection
    │   ├── env.ts          # environment variable validation
    │   └── auth.ts         # Better Auth instance (JWT + MongoDB adapter)
    ├── middleware/
    │   ├── auth.ts         # JWT Bearer verification middleware
    │   ├── rbac.ts         # role-based authorization (admin/volunteer/donor)
    │   ├── blocked.ts      # blocked-user guard
    │   ├── cors.ts         # CORS configuration
    │   └── error.ts        # centralized JSON error handler
    ├── utils/
    │   ├── app-error.ts
    │   ├── async-handler.ts
    │   ├── api-response.ts
    │   ├── constants.ts    # roles, statuses, blood groups, HTTP codes
    │   └── jwt-verify.ts   # standalone JWT verification against MongoDB JWKS
    ├── types/
    │   ├── api.ts
    │   ├── funding.ts
    │   ├── request.ts
    │   └── user.ts
    └── integration/
        └── auth.integration.test.ts
    (and test files: middleware/auth.test.ts, utils/jwt-verify.test.ts)
```

Note: There are **no** business route handler files (users, donation-requests,
funding, chatbot, contact) in `src/`. Their route mounts in `app.ts` are
commented out (see "Implemented vs planned API endpoints" below).

---

## Environment variables

Verified directly from `src/config/env.ts`. `validateEnv()` throws if any
required variable is missing.

### Required (validated on startup)

| Variable | Description | Example |
|----------|-------------|---------|
| `PORT` | HTTP server port | `5000` |
| `MONGODB_URI` | MongoDB connection string | `mongodb://...` |
| `BETTER_AUTH_SECRET` | Better Auth signing secret | random string |
| `BETTER_AUTH_URL` | Base URL of the auth API | `http://localhost:5000` |
| `CORS_ORIGIN` | Allowed frontend origin | `http://localhost:3000` |

### Optional (documented in `env.ts` comments; required for later phases)

| Variable | Purpose |
|----------|---------|
| `STRIPE_SECRET_KEY` | Phase 5: payments |
| `STRIPE_WEBHOOK_SECRET` | Phase 5: payment webhook |
| `OPENAI_API_KEY` | Phase 5: AI chatbot |
| `IMAGEBB_API_KEY` | Phase 2: avatar upload |

`NODE_ENV` is used at runtime (e.g. CORS localhost allowance, stack traces)
but is not in the required list in `env.ts`.

Source: `src/config/env.ts`, `.env` (gitignored).

---

## Authentication & JWT behavior

Verified from `src/config/auth.ts` and `src/middleware/auth.ts`.

### Auth provider

Better Auth with the MongoDB adapter, using the same MongoDB connection as
Mongoose. Better Auth manages its own collections internally (`user`,
`session`, `verification`, `account`, `jwks`).

- Email/password authentication enabled; email verification is **not** required
  (`requireEmailVerification: false`).
- Session: expires in 7 days, update age 1 day.
- User additional fields: `role` (default `donor`), `status` (default `active`).

### Auth routes (provided by Better Auth handler at `/api/auth/*`)

| Method | Route | Purpose |
|--------|-------|---------|
| `POST` | `/api/auth/sign-up/email` | Registration |
| `POST` | `/api/auth/sign-in/email` | Login (sets `session_token` cookie) |
| `GET` | `/api/auth/token` | Exchange session cookie for a JWT Bearer token |
| `GET` | `/api/auth/jwks` | JWKS public key set |
| `GET` | `/api/auth/get-session` | Verify session (returns `set-auth-jwt` header) |

### JWT flow

1. Client logs in via `POST /api/auth/sign-in/email` (sets a session cookie).
2. Client calls `GET /api/auth/token` with the session cookie → receives a JWT.
3. Client stores the JWT **in memory** (not localStorage — XSS risk).
4. Client sends `Authorization: Bearer <jwt>` on protected requests.
5. Express middleware verifies the JWT signature via the JWKS public key stored
   in MongoDB (`jwks` collection).

### JWT properties

- Algorithm: EdDSA / Ed25519 key pair
- Expiration: 15 minutes (short-lived; client must re-authenticate after expiry)
- Issuer / Audience: `BETTER_AUTH_URL`

### JWT Bearer middleware (`src/middleware/auth.ts`)

- Extracts `Authorization: Bearer <token>`.
- Verifies signature, expiration, issuer, and audience against JWKS using
  `src/utils/jwt-verify.ts` (jose `jwtVerify`).
- Loads trusted user `role` and `status` from MongoDB (`user` collection) —
  **never from client-submitted JWT claims**.
- Populates `req.user` with `{ id, email, role, status }`.

### Authorization middleware

- `rbac(['role1', 'role2'])` — combines `authMiddleware` with a role check
  (403 `INSUFFICIENT_ROLE` if not allowed).
- `blockedCheck` / `blockedAuth` — rejects requests from users whose
  `status === 'blocked'` with 403 `ACCOUNT_BLOCKED`.

Decision (per `middleware/blocked.ts`): blocked users **can log in** and access
public pages, but every protected API endpoint rejects them.

Source: `src/config/auth.ts`, `src/middleware/auth.ts`, `src/middleware/rbac.ts`,
`src/middleware/blocked.ts`, `src/utils/jwt-verify.ts`, `requirement.md` §3,
§4.

---

## Implemented vs planned API endpoints

The business API route mounts in `src/app.ts` are **all commented out**
(`// app.use('/api/users', userRoutes);`, etc.), and no route handler files
exist for them. Only the endpoints below are actually implemented.

### Implemented (running in `src/app.ts`)

| Method | Route | Handler | Notes |
|--------|-------|---------|-------|
| `GET` | `/health` | Express route handler | Health check |
| `POST` | `/api/auth/sign-up/email` | Better Auth handler | Registration |
| `POST` | `/api/auth/sign-in/email` | Better Auth handler | Login; sets session cookie |
| `GET` | `/api/auth/token` | Better Auth handler | Exchange cookie for JWT |
| `GET` | `/api/auth/jwks` | Better Auth handler | JWKS public keys |
| `GET` | `/api/auth/get-session` | Better Auth handler | Session verification |

### Planned (NOT implemented — do not claim as available)

These are the suggested endpoints from `requirement.md` §16 ("Proposed API
surface") and are **not mounted** in the current source. They remain planned
for future phases.

#### Users
- `GET /api/users/me`
- `PATCH /api/users/me`
- `GET /api/users` — admin only; status filter + pagination
- `PATCH /api/users/:id/status` — admin only
- `PATCH /api/users/:id/role` — admin only
- `GET /api/donors/search` — public search (blood group, district, upazila)

#### Donation requests
- `POST /api/donation-requests`
- `GET /api/donation-requests/public` — pending requests only
- `GET /api/donation-requests/mine`
- `GET /api/donation-requests/all` — volunteer/admin
- `GET /api/donation-requests/:id`
- `PATCH /api/donation-requests/:id`
- `DELETE /api/donation-requests/:id`
- `POST /api/donation-requests/:id/claim`
- `PATCH /api/donation-requests/:id/status`

#### Funding
- `GET /api/funding`
- `POST /api/funding/checkout` — Stripe Checkout session creation (planned)
- `POST /api/funding/webhook` — Stripe webhook signature verification, event-ID deduplication (planned)
- `GET /api/funding/summary` — admin/volunteer dashboard

#### Dashboard
- `GET /api/dashboard/admin-stats`
- `GET /api/dashboard/volunteer-stats`
- `GET /api/dashboard/donor-summary`

#### Chatbot
- `POST /api/chatbot/message`

#### Contact
- `POST /api/contact`

Source: `src/app.ts` (commented-out mounts), `requirement.md` §16.

---

## Roles & authorization

Verified from `src/utils/constants.ts`, `src/config/auth.ts`, and `requirement.md`
§3.

| Role | How assigned |
|------|--------------|
| `donor` | Default for every newly registered user |
| `volunteer` | Donor promoted by an administrator |
| `admin` | Role assigned by editing the database |

Account status: `active` | `blocked`. Default `active`.

Protected endpoints derive the acting user's identity from the verified
authentication token (loaded from MongoDB), never from client-submitted data.
Blocked users are rejected from protected actions via `blockedCheck`.

Source: `src/utils/constants.ts`, `src/middleware/rbac.ts`,
`src/middleware/blocked.ts`, `requirement.md` §3.

---

## Available scripts

From `package.json`:

| Script | Command |
|--------|---------|
| `dev` | `npx tsx src/server.ts` |
| `build` | `tsc` |
| `start` | `node dist/server.js` |
| `test` | `echo "Error: no test specified" && exit 1` (no test script configured) |

There is one health-check route: `GET /health`.

---

## License

ISC (verified in `package.json`: `"license": "ISC"`).

---

## Status

- Phase 1 foundation is in place: Express + TypeScript, MongoDB connection,
  Better Auth with JWT verification, CORS, helmet, centralized error handling,
  and the `/health` and `/api/auth/*` routes.
- Business API endpoints (users, donation requests, funding, chatbot, contact,
  dashboard) are **planned only** and are not implemented in the current source.
