# Implementation Roadmap — LifeDrop

> **Project status:** Requirements-defined only. No application source code exists on disk.
> There is no frontend, backend, database, authentication, or authorization code.
> Every task below is marked **[Planned]** and derives from `requirement.md` Sections 1–22
> and the five architecture documents in `docs/architecture/`. No features are invented
> and no confirmed technical decisions are changed.

## Confirmed Technical Decisions (from `requirement.md` Section 22)

| Decision | Value |
|----------|-------|
| Brand | LifeDrop |
| Tagline | Every Drop Can Save a Life. |
| Frontend language | TypeScript |
| UI library | Shadcn UI |
| Payment gateway | SSLCommerz |
| AI integration | OpenAI API |
| Frontend framework | Next.js App Router |
| Backend framework | Express.js with TypeScript, modular architecture |
| Database | MongoDB |
| Authentication | Better Auth with MongoDB adapter and JWT-based API verification |
| Location data | Bangladesh district/upazila dataset (nuhil/bangladesh-geocode) |
| Commit requirements | Frontend: ≥20 meaningful commits; Backend: ≥12 meaningful commits |

## Phase 1 — Foundation

**Reference:** `requirement.md` Section 18 (Phase 1), Sections 2, 4, 5, 14, 16, 18

**Dependencies:** None (starting point)

### Backend Tasks

- [ ] **[Planned]** Initialize backend project (`package.json`, `tsconfig.json`, Express.js with TypeScript)
  - *Depends on: None*
- [ ] **[Planned]** Configure environment variables (`.env.example`) — MongoDB URI, Better Auth secret, JWT secret, SSLCommerz keys, OpenAI key, ImageBB key, CORS origin
  - *Depends on: Backend project initialization*
  - *Security: Never commit secrets; reference Section 14*
- [ ] **[Planned]** Set up MongoDB connection (`config/db.ts`)
  - *Depends on: Environment variables*
- [ ] **[Planned]** Configure Better Auth with MongoDB adapter (`config/auth.ts`)
  - *Depends on: MongoDB connection*
  - *Security: Store auth secret server-side only; reference Section 14*
- [ ] **[Planned]** Implement JWT verification middleware (`middleware/auth.ts`)
  - *Depends on: Better Auth configuration*
  - *Security: Verify token signature, extract user identity; reference Section 3, Section 16*
- [ ] **[Planned]** Implement role-based authorization middleware (`middleware/rbac.ts`) — Admin / Volunteer / Donor guards
  - *Depends on: JWT verification middleware*
  - *Security: Enforce permissions on API; identity from verified token, not client-submitted; reference Section 3*
- [ ] **[Planned]** Implement blocked-user check middleware (`middleware/blocked.ts`) — deny protected actions for blocked users; blocked users can log in and access public pages only
  - *Depends on: JWT verification middleware*
  - *Security: Check `status === 'blocked'` on every protected endpoint; reference Section 3, Section 20 (decision 4 — Approach A)*
- [ ] **[Planned]** Implement centralized error handling middleware (`middleware/error.ts`)
  - *Depends on: Express app setup*
  - *Security: Never return password hashes or secret fields; reference Section 14*
- [ ] **[Planned]** Implement CORS middleware (`middleware/cors.ts`) — production frontend origin
  - *Depends on: Environment variables*
  - *Security: Configure production CORS; reference Section 14*
- [ ] **[Planned]** Create modular Express route structure (`routes/`) with controllers, services, models, utils
  - *Depends on: All middleware*

### Frontend Tasks

- [ ] **[Planned]** Initialize frontend project (Next.js App Router, TypeScript, Shadcn UI, Tailwind CSS)
  - *Depends on: None*
- [ ] **[Planned]** Configure environment variables (`.env.example`) — API base URL, auth config
  - *Depends on: Frontend project initialization*
- [ ] **[Planned]** Set up root layout, providers, and theme provider (dark/light mode)
  - *Depends on: Frontend project initialization*
- [ ] **[Planned]** Set up Better Auth auth client (`lib/auth.ts`) with sign-in and sign-up flows
  - *Depends on: Frontend project initialization, environment variables*
  - *Reference: Section 4*

### Database Tasks

- [ ] **[Planned]** Create MongoDB database and collections: `users`, `donation_requests`, `funding`, `contact_messages` (optional)
  - *Depends on: MongoDB connection*
  - *Reference: Section 15*
- [ ] **[Planned]** Add indexes: `users.email`, `donation_requests.requester/status/createdAt`, `donation_requests.bloodGroup/district/upazila`, `funding.transactionId`
  - *Depends on: Collection creation*
  - *Reference: Section 15*

### Acceptance Criteria — Phase 1

- [ ] Backend server starts and listens on configured port
- [ ] MongoDB connection succeeds; collections and indexes exist
- [ ] Better Auth registration and login flow works end-to-end
- [ ] JWT verification middleware rejects invalid/missing tokens
- [ ] Role-based middleware enforces Admin/Volunteer/Donor guards
- [ ] CORS configured for frontend origin
- [ ] Centralized error handler returns consistent responses without leaking secrets
- [ ] All environment variables documented in `.env.example`; no secrets committed
- [ ] Better Auth auth client (`lib/auth.ts`) configured with sign-in and sign-up flows

### Security Testing Checkpoint — Phase 1

- [ ] Verify JWT verification rejects expired and tampered tokens
- [ ] Verify role middleware blocks unauthorized role access (e.g., Donor cannot access Admin endpoints)
- [ ] Verify blocked-user middleware denies protected actions for blocked users (Decision 2 — Approach A)
- [ ] Verify API responses never include password hashes or auth secrets
- [ ] Verify CORS blocks unauthorized origins

---

## Phase 2 — Core User Experience

**Reference:** `requirement.md` Section 18 (Phase 2), Sections 4, 5, 9, 13, 17

**Dependencies:** Phase 1 complete

### Backend Tasks

- [ ] **[Planned]** Implement user routes and controllers: `GET /api/users/me`, `PATCH /api/users/me`
  - *Depends on: Phase 1 auth middleware*
  - *Reference: Section 16*
- [ ] **[Planned]** Implement user profile update with validation — email read-only, role/status not client-settable
  - *Depends on: User routes*
  - *Security: Prevent role/status changes via profile updates; reference Section 3, Section 4.1*
- [ ] **[Planned]** Implement ImageBB avatar upload integration (server-side or client-side with secure endpoint)
  - *Depends on: Environment variables (ImageBB key)*
  - *Reference: Section 4.1*

### Frontend Tasks

- [ ] **[Planned]** Build public layout: navbar (before/after login), footer, home page (`/`)
  - *Depends on: Frontend project initialization, theme provider*
  - *Reference: Section 9.1*
- [ ] **[Planned]** Build login page (`/login`) — email + password, navigation to register
  - *Depends on: Auth client setup, backend login API*
  - *Reference: Section 4.2*
- [ ] **[Planned]** Build registration page (`/register`) — name, email, avatar (ImageBB), blood group, district/upazila dependent selectors, password, confirm password
  - *Depends on: Backend registration API, district/upazila data*
  - *Reference: Section 4.1, Section 5 (location data)*
- [ ] **[Planned]** Implement client-side form validation (Zod) for register/login — email format, password match, blood group validation
  - *Depends on: Registration/login pages*
  - *Reference: Section 4.1, Section 14*
- [ ] **[Planned]** Implement auth persistence — session survives browser refresh, private routes remain accessible
  - *Depends on: Login/register, auth client*
  - *Reference: Section 4.2*
- [ ] **[Planned]** Build profile page (`/dashboard/profile`) — view/edit workflow, read-only email, edit/save toggle
  - *Depends on: Backend profile API, dashboard shell*
  - *Reference: Section 5*
- [ ] **[Planned]** Implement role-specific dashboard shell — responsive sidebar, user profile area, full-width layout
  - *Depends on: Auth persistence, backend user API*
  - *Reference: Section 13*

### Acceptance Criteria — Phase 2

- [ ] Public home page loads with navbar/footer; nav links change after login
- [ ] Login page authenticates and redirects to dashboard
- [ ] Registration creates user with default role `donor` and status `active`
- [ ] Avatar upload via ImageBB works; avatar displays on profile
- [ ] District/upazila dependent selectors work (upazila filtered by district)
- [ ] Profile view/edit workflow functions; email remains read-only
- [ ] Authentication persists across browser refresh on private routes
- [ ] Dashboard shell uses sidebar navigation; responsive on mobile/tablet/desktop

### Security Testing Checkpoint — Phase 2

- [ ] Verify registration rejects client-supplied role/status values
- [ ] Verify profile update cannot change email, role, or status
- [ ] Verify login credentials validated server-side
- [ ] Verify unauthenticated access to `/dashboard/*` redirects to login

---

## Phase 3 — Donation Workflows

**Reference:** `requirement.md` Section 18 (Phase 3), Sections 6, 9.2, 9.3, 16, 17

**Dependencies:** Phase 2 complete

### Backend Tasks

- [ ] **[Planned]** Implement donation request routes and controllers:
  - `POST /api/donation-requests` — create (server sets `pending`, reject blocked users)
  - `GET /api/donation-requests/mine` — own requests
  - `GET /api/donation-requests/public` — pending only
  - `GET /api/donation-requests/:id` — details
  - `PATCH /api/donation-requests/:id` — edit (owner or admin only)
  - `DELETE /api/donation-requests/:id` — delete (owner or admin only)
  - `POST /api/donation-requests/:id/claim` — claim pending request (atomic update)
  - `PATCH /api/donation-requests/:id/status` — role-dependent status transitions
  - *Depends on: Auth middleware, role middleware, database models*
  - *Reference: Section 6, Section 16*
- [ ] **[Planned]** Implement server-side status-transition policy:
  - `pending` → `inprogress` (claim): donor, volunteer, or admin
  - `inprogress` → `done` or `inprogress` → `canceled`: request owner only (volunteers cannot complete or cancel)
  - `done` and `canceled` are terminal states for all roles
  - Volunteers follow a custom transition policy (Decision 3 — Approach C): claim only, no completion/cancellation
  - Donation completion authority (Decision 7 — Approach A): request owner only
  - Decisions 3 and 7 use exactly the same volunteer permissions — cross-decision consistency verified
  - *Depends on: Donation request routes*
  - *Reference: Section 6.1, Section 20 (decision 3, 7)*
- [ ] **[Planned]** Implement concurrency protection for claim — atomic database update to prevent multiple donors claiming same pending request
  - *Depends on: Claim endpoint*
  - *Reference: Section 9.3*

### Frontend Tasks

- [ ] **[Planned]** Build public pending-requests listing page (`/donation-requests`)
  - *Depends on: Backend public requests API*
  - *Reference: Section 9.2*
- [ ] **[Planned]** Build private request-details page (`/donation-requests/[id]`) — redirect unauthenticated to login
  - *Depends on: Backend request details API, auth guard*
  - *Reference: Section 9.3*
- [ ] **[Planned]** Build create donation request page (`/dashboard/create-donation-request`) — requester name/email read-only from auth, recipient details, hospital, address, blood group, date/time, message; server sets `pending`; reject blocked users
  - *Depends on: Backend create request API, auth context*
  - *Reference: Section 6.2*
- [ ] **[Planned]** Build donor dashboard home (`/dashboard`) — welcome message, up to 3 recent requests, View My All Requests link
  - *Depends on: Backend mine requests API, dashboard shell*
  - *Reference: Section 6.3*
- [ ] **[Planned]** Build My Donation Requests page (`/dashboard/my-donation-requests`) — table, filters (pending/inprogress/done/canceled), pagination (or all results)
  - *Depends on: Backend mine requests API*
  - *Reference: Section 6.4*
- [ ] **[Planned]** Build edit request page (`/dashboard/donation-requests/[id]/edit`) — owner or admin only; only `pending` requests can be edited or deleted (`inprogress`, `done`, `canceled` are frozen); confirmation modal for delete
  - *Depends on: Backend edit/delete APIs, role middleware*
  - *Reference: Section 6.5, Section 20 (decision 6 — Approach A)*
- [ ] **[Planned]** Implement donor claim flow — Donate button on request details, confirmation modal, claim changes status to `inprogress`, associates donor
  - *Depends on: Backend claim API, atomic concurrency protection*
  - *Reference: Section 9.3*

### Acceptance Criteria — Phase 3

- [ ] Donor can create a donation request; server sets status to `pending`
- [ ] Blocked users cannot create donation requests
- [ ] Public page shows only `pending` requests
- [ ] Donor can claim a pending request; status changes to `inprogress`; donor name/email associated
- [ ] Atomic claim prevents double-claim under concurrent requests
- [ ] Request owner can edit/delete own requests; admin can edit/delete any; only `pending` requests can be edited or deleted (Decision 4 — Approach A)
- [ ] Done/Cancel actions visible only when status is `inprogress`; only request owner can complete/cancel (Decision 7 — Approach A)
- [ ] Volunteer can claim pending requests only; cannot complete or cancel (Decision 3 — Approach C)
- [ ] My Donation Requests table supports status filtering and pagination

### Security Testing Checkpoint — Phase 3

- [ ] Verify direct API request to create request with blocked user is rejected
- [ ] Verify direct API request to edit/delete another user's request is rejected (owner/admin only)
- [ ] Verify edit/delete is rejected for non-`pending` requests (Decision 4 — Approach A)
- [ ] Verify claim endpoint uses atomic update (no race condition double-claim)
- [ ] Verify status transitions follow server-side policy: volunteers can only claim (`pending → inprogress`), cannot complete or cancel (Decision 3 — Approach C); only request owner can complete/cancel (Decision 7 — Approach A)

---

## Phase 4 — Admin and Volunteer

**Reference:** `requirement.md` Section 18 (Phase 4), Sections 3, 7, 8, 16, 17

**Dependencies:** Phase 3 complete

### Backend Tasks

- [ ] **[Planned]** Implement admin user management routes: `GET /api/users` (status filter, pagination), `PATCH /api/users/:id/status` (block/unblock), `PATCH /api/users/:id/role` (promote)
  - *Depends on: Auth middleware, admin role middleware*
  - *Reference: Section 7.2, Section 16*
- [ ] **[Planned]** Implement admin all-requests route: `GET /api/donation-requests/all`
  - *Depends on: Request models, admin middleware*
  - *Reference: Section 7.3, Section 16*
- [ ] **[Planned]** Implement dashboard statistics routes: `GET /api/dashboard/admin-stats`, `GET /api/dashboard/volunteer-stats`, `GET /api/dashboard/donor-summary`
  - *Depends on: User, request, funding models*
  - *Reference: Section 7.1, Section 8.1, Section 16*
- [ ] **[Planned]** Implement volunteer status-update permission — volunteer may only claim pending requests (`pending → inprogress`); cannot complete or cancel requests (`inprogress → done/canceled`); cannot edit/delete, manage users, or change roles
  - *Depends on: Role middleware, status-transition policy*
  - *Reference: Section 8.2, Section 3, Section 20 (decision 3 — Approach C)*
- [ ] **[Planned]** Implement self-demotion / final-admin lockout protection (decision required per Section 20)
  - *Depends on: Role promotion endpoints*
  - *Reference: Section 7.2, Section 20 (decision 3)*

### Frontend Tasks

- [ ] **[Planned]** Build admin dashboard home (`/dashboard` — admin role) — welcome, statistic cards (total users, total funding, total requests), charts
  - *Depends on: Backend admin stats API, dashboard shell*
  - *Reference: Section 7.1*
- [ ] **[Planned]** Build all-users page (`/dashboard/all-users`) — table with avatar/email/name/role/status/actions, filter by active/blocked, block/unblock, promote to volunteer/admin, three-dot actions menu
  - *Depends on: Backend user management APIs*
  - *Reference: Section 7.2*
- [ ] **[Planned]** Build admin all-requests page (`/dashboard/all-blood-donation-request`) — view/filter all requests, full management actions
  - *Depends on: Backend all-requests API*
  - *Reference: Section 7.3*
- [ ] **[Planned]** Build volunteer dashboard home (`/dashboard` — volunteer role) — same layout as admin, includes total funding
  - *Depends on: Backend volunteer stats API, dashboard shell*
  - *Reference: Section 8.1*
- [ ] **[Planned]** Build volunteer all-requests page (`/dashboard/all-blood-donation-request`) — view all, filter by status, update status only
  - *Depends on: Backend all-requests API, volunteer role middleware*
  - *Reference: Section 8.2*

### Acceptance Criteria — Phase 4

- [ ] Admin can view all users with role/status filters
- [ ] Admin can block/unblock users
- [ ] Admin can promote donor to volunteer, and donor/volunteer to admin
- [ ] Volunteer can view all requests and claim pending requests only; cannot complete or cancel, cannot block/unblock, change roles, or manage users
- [ ] Admin and volunteer dashboards show statistics cards
- [ ] Self-demotion / final-admin lockout protection enforced (if implemented per decision)

### Security Testing Checkpoint — Phase 4

- [ ] Verify direct API request to block/unblock or change role is admin-only
- [ ] Verify volunteer cannot access admin-only endpoints (block/unblock, role change, all users)
- [ ] Verify admin cannot accidentally demote self or lock out final admin (if protection implemented)
- [ ] Verify all authorization enforced on Express API, not just frontend UI

---

## Phase 5 — Search, Funding, and AI

**Reference:** `requirement.md` Section 18 (Phase 5), Sections 10, 11, 12, 16

**Dependencies:** Phase 4 complete

### Backend Tasks

- [ ] **[Planned]** Implement donor search route: `GET /api/donors/search` — blood group, district, upazila; return active users only (recommended); exclude passwords/auth fields
  - *Depends on: User model, district/upazila data*
  - *Reference: Section 10, Section 16*
- [ ] **[Planned]** Implement funding routes: `GET /api/funding`, `POST /api/funding/checkout`, `POST /api/funding/webhook`, `GET /api/funding/summary`
  - *Depends on: SSLCommerz service, auth middleware*
  - *Reference: Section 11, Section 16*
- [ ] **[Planned]** Implement SSLCommerz checkout session creation on server; server-side webhook verification; record funding only after verified payment; store transactionId to prevent duplicates
  - *Depends on: Funding routes, SSLCommerz credentials*
  - *Security: Secret keys server-side only; do not trust client-side redirect; reference Section 11*
- [ ] **[Planned]** Implement chatbot route: `POST /api/chatbot/message` — server-side OpenAI proxy, medical-safety disclaimer, loading/error/empty states
  - *Depends on: OpenAI service, auth middleware*
  - *Security: OpenAI API key server-side only; reference Section 12*
- [ ] **[Planned]** Implement contact form route: `POST /api/contact`
  - *Depends on: Contact model*
  - *Reference: Section 16, Section 15*

### Frontend Tasks

- [ ] **[Planned]** Build donor search page (`/search-donors`) — blood group/district/upazila form, no results by default, results after submission, dependent upazila selector
  - *Depends on: Backend donor search API, district/upazila data*
  - *Reference: Section 10*
- [ ] **[Planned]** Build funding page (`/funding`) — funding records table, Give Fund button, SSLCommerz payment flow; Admin and Volunteer see all funding records; Donors see aggregate totals or their own contributions only (Decision 5 — Approach B)
  - *Depends on: Backend funding API, SSLCommerz integration*
  - *Reference: Section 11*
- [ ] **[Planned]** Build AI chatbot UI — loading, error, empty states, medical disclaimer
  - *Depends on: Backend chatbot API*
  - *Reference: Section 12*
- [ ] **[Planned]** Build contact form (`/`) — submission to `/api/contact`
  - *Depends on: Backend contact API*
  - *Reference: Section 9.1*

### Acceptance Criteria — Phase 5

- [ ] Donor search returns matching donors by blood group/district/upazila; no passwords exposed
- [ ] Funding checkout creates SSLCommerz session; webhook verifies payment; funding recorded only after verification
- [ ] Duplicate transactionId prevents duplicate funding records
- [ ] Chatbot responds with disclaimer; API key never exposed to frontend
- [ ] Funding totals display on admin and volunteer dashboards
- [ ] Funding visibility enforced: Admin and Volunteer see all funding records; Donors see aggregate totals or their own contributions only (Decision 5 — Approach B)

### Security Testing Checkpoint — Phase 5

- [ ] Verify SSLCommerz webhook signature verification rejects tampered callbacks
- [ ] Verify client-side success redirect alone does not record funding
- [ ] Verify OpenAI API key is never in frontend bundle
- [ ] Verify donor search excludes blocked users (if decision made) and excludes private fields

---

## Phase 6 — Polish and Delivery

**Reference:** `requirement.md` Section 18 (Phase 6), Sections 13, 14, 18, 22

**Dependencies:** Phase 5 complete

### Frontend Tasks

- [ ] **[Planned]** Add responsive states and consistent UI across all pages (mobile, tablet, desktop)
  - *Depends on: All frontend pages*
  - *Reference: Section 13*
- [ ] **[Planned]** Add charts/graphs for admin dashboard statistics
  - *Depends on: Admin dashboard, stats data*
  - *Reference: Section 7.1, Section 13*
- [ ] **[Planned]** Add loading, empty, success, and failure states to all pages and forms
  - *Depends on: All frontend pages*
  - *Reference: Section 14*

### Backend Tasks

- [ ] **[Planned]** Ensure Express server handles errors consistently across all endpoints
  - *Dependson: All backend routes*
  - *Reference: Section 14*
- [ ] **[Planned]** Configure production CORS for deployed frontend origin
  - *Depends on: Deployment environment*
  - *Reference: Section 14*

### Testing Tasks (Frontend + Backend)

- [ ] **[Planned]** Test all role permissions (Donor / Volunteer / Admin) against direct API requests, not only UI
  - *Depends on: All backend APIs*
  - *Reference: Section 14*
- [ ] **[Planned]** Test blocked-user restrictions (cannot create requests; login behavior per decision)
  - *Depends on: Auth middleware, blocked-user middleware*
  - *Reference: Section 3, Section 14*
- [ ] **[Planned]** Test authentication persistence on route refresh
  - *Depends on: Auth client, session handling*
  - *Reference: Section 4.2, Section 14*
- [ ] **[Planned]** Test production CORS, deep links, and API availability
  - *Depends on: Deployment configuration*
  - *Reference: Section 14*

### Deployment Tasks

- [ ] **[Planned]** Deploy frontend and backend to production
  - *Depends on: All code complete, environment variables configured*
  - *Reference: Section 14*
- [ ] **[Planned]** Verify live site loads correctly; no production CORS, 404, or 504 errors
  - *Depends on: Deployment*
  - *Reference: Section 14*
- [ ] **[Planned]** Add README with project name, purpose, live URL, key features, and npm packages
  - *Depends on: All code complete*
  - *Reference: Section 18*
- [ ] **[Planned]** Verify frontend has ≥20 meaningful commits; backend has ≥12 meaningful commits
  - *Depends on: All development complete*
  - *Reference: Section 21*
- [ ] **[Planned]** Prepare submission details: admin email, admin password, frontend URL, client repository, server repository
  - *Depends on: Deployment complete*
  - *Reference: Section 18*

### Acceptance Criteria — Phase 6

- [ ] All public and dashboard pages responsive on mobile, tablet, desktop
- [ ] Charts/graphs render on admin dashboard
- [ ] All role permissions tested via direct API requests
- [ ] Blocked-user restrictions enforced
- [ ] Authentication persists on route refresh
- [ ] Production CORS configured; no CORS/404/504 errors
- [ ] Live site loads correctly
- [ ] README present with required content
- [ ] Commit minimums met (frontend ≥20, backend ≥12)
- [ ] Submission details prepared

### Security Testing Checkpoint — Phase 6

- [ ] Full authorization test suite against direct API requests (all roles, all endpoints)
- [ ] Blocked-user behavior verified (login + protected actions per confirmed decision)
- [ ] Production CORS verified for deployed frontend origin
- [ ] No secrets exposed in frontend bundle or API responses

---

## Decisions — All APPROVED (`requirement.md` Section 20)

The following decisions from Section 20 are now **APPROVED** and recorded in
`docs/architecture/pre-development-decisions.md`:

| # | Decision | Approved Approach | Affected Phase(s) | Status |
|---|----------|-------------------|-------------------|--------|
| 1 | Payment provider: SSLCommerz (confirmed in Section 22) | SSLCommerz (confirmed by Section 22) | Phase 5 | RESOLVED |
| 2 | AI provider/model: OpenAI API (confirmed in Section 22) | OpenAI API (confirmed by Section 22) | Phase 5 | RESOLVED |
| 3 | Volunteer status transitions | **Approach C** — Custom policy; volunteers can only claim (`pending → inprogress`), cannot complete or cancel | Phase 3, Phase 4 | APPROVED |
| 4 | Blocked account behavior | **Approach A** — Blocked users can log in and access public pages, but backend middleware denies protected actions | Phase 1, Phase 2, Phase 6 | APPROVED |
| 5 | Funding visibility | **Approach B** — Admin and Volunteer see full funding records; Donors see aggregate totals or their own contributions only | Phase 5 | APPROVED |
| 6 | Request editing rules | **Approach A** — Only `pending` requests can be edited or deleted; `inprogress`, `done`, `canceled` are frozen | Phase 3 | APPROVED |
| 7 | Donation completion authority | **Approach A** — Only the request owner can move `inprogress → done` or `inprogress → canceled`; volunteers cannot | Phase 3, Phase 4 | APPROVED |

**Cross-decision consistency:** Decisions 3 and 7 use exactly the same
volunteer permissions — volunteers can only claim (`pending → inprogress`)
and cannot complete or cancel requests.

---

## Task Dependency Summary (Implementation Order)

```
Phase 1 (Foundation)
    └── Phase 2 (Core UX)
            └── Phase 3 (Donation Workflows)
                    └── Phase 4 (Admin & Volunteer)
                            └── Phase 5 (Search, Funding, AI)
                                    └── Phase 6 (Polish & Delivery)
```

Within each phase, backend infrastructure tasks (routes, middleware, models) must complete before dependent frontend page tasks.

---

## Notes

- **All tasks are marked [Planned]** because no application source code exists on disk.
- **No features are invented.** All tasks derive from `requirement.md` Sections 1–22 and the confirmed decisions in Section 22.
- **No confirmed technical decisions are changed.** SSLCommerz, OpenAI, Better Auth, MongoDB, Next.js App Router, Express.js, TypeScript, Shadcn UI remain as confirmed.
- **No application source code or architecture documents were modified** during creation of this roadmap.