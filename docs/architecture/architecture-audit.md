# Architecture Consistency Audit — LifeDrop

> **Audit type:** Pre-development review
> **Audit date:** Pre-implementation (no source code exists)
> **Status:** All findings are advisory; no documents have been modified.

## 1. Audit Scope

The following documents were inspected in full:

| # | Document | Source |
|---|----------|--------|
| 1 | `requirement.md` | Project requirements specification (710 lines, 22 sections) |
| 2 | `docs/architecture/system-architecture.md` | System architecture diagram (Mermaid) |
| 3 | `docs/architecture/frontend-architecture.md` | Frontend architecture diagram (Mermaid) |
| 4 | `docs/architecture/backend-architecture.md` | Backend architecture diagram (Mermaid) |
| 5 | `docs/architecture/authentication-flow.md` | Authentication and authorization flow (Mermaid) |
| 6 | `docs/architecture/database-architecture.md` | MongoDB database architecture (ER diagram) |
| 7 | `docs/architecture/implementation-roadmap.md` | Implementation roadmap (6 phases, tasks, acceptance criteria) |

**Confirmed project status:** The project directory `D:\LifeDrop` contains only `requirement.md` and the six architecture documents above. No application source code, `package.json`, `app/`, `routes/`, `controllers/`, `models/`, or configuration files exist. Every component in the architecture documents is marked **(Planned)**.

## 2. Audit Methodology

Each requirement section in `requirement.md` (Sections 1–22) was traced to its representation in the architecture documents. Frontend routes (Section 17), backend API endpoints (Section 16), database entities (Section 15), authentication/authorization rules (Sections 3–4), donation lifecycle (Section 6), payment security (Section 11), external integrations (Sections 4.1, 12), and UI/UX requirements (Section 13) were all cross-checked.

Unresolved decisions from Section 20 ("Decisions to confirm before implementation") were identified as implementation blockers.

## 3. Issue Register

### 3.1 Coverage Gaps — Requirements Not Fully Represented

| ID | Severity | Affected Document | Req. Section | Explanation | Recommended Resolution |
|----|----------|-------------------|--------------|-------------|------------------------|
| ARCH-001 | High | `docs/architecture/backend-architecture.md` | Section 3, Section 4, Section 20 (decision 4) | The backend-architecture.md routes subgraph does not explicitly list `POST /api/register` or `POST /api/login`. These endpoints exist conceptually (Better Auth handles them) and appear in authentication-flow.md, but they are absent from the backend routes inventory. | Add auth routes (`POST /api/register`, `POST /api/login`) to the Routes subgraph in backend-architecture.md, or add a note that Better Auth provides these endpoints natively. |
| ARCH-002 | Medium | `docs/architecture/frontend-architecture.md` | Section 17 | The DashboardLayout subgraph lists pages but does not explicitly name the route `/dashboard/donation-requests/[id]/edit` in its node labels. The route is referenced in text (Section 6.5, Section 17) but not as a distinct node. | Add an explicit node for `EditReq[app/dashboard/donation-requests/[id]/edit/page.tsx]` to the DashboardLayout subgraph. |
| ARCH-003 | Medium | `docs/architecture/implementation-roadmap.md` | Section 4, Frontend Architecture | Phase 1 frontend tasks do not explicitly include auth client setup (`lib/auth.ts`, Better Auth client, sign-in/sign-up flows). These appear in the frontend architecture diagram but are not roadmap tasks. | Add a Phase 1 frontend task: "Set up Better Auth auth client (`lib/auth.ts`) with sign-in and sign-up flows." |
| ARCH-004 | Low | `docs/architecture/database-architecture.md` | Section 15 | The `contact_messages` entity is described as optional ("if contact form submissions are persisted") in Section 15, but the roadmap includes `/api/contact` as a Phase 5 task and database-architecture.md includes `ContactMessage` as a full entity. The optionality is not resolved. | Decide whether contact form submissions are persisted. If yes, keep `ContactMessage` and `/api/contact`. If no, remove both or mark contact as transient (email-only, no DB). |

### 3.2 Frontend Route Coverage

All 14 routes from Section 17 are represented in frontend-architecture.md:

| Route (Section 17) | Access | Represented in Frontend Architecture? |
|--------------------|--------|---------------------------------------|
| `/` | Public | Yes — `app/page.tsx` (Home) |
| `/login` | Public | Yes — `app/login/page.tsx` |
| `/register` | Public | Yes — `app/register/page.tsx` |
| `/donation-requests` | Public | Yes — `app/donation-requests/page.tsx` |
| `/donation-requests/[id]` | Authenticated | Yes — `app/donation-requests/[id]/page.tsx` |
| `/search-donors` | Public | Yes — `app/search-donors/page.tsx` |
| `/funding` | Authenticated | Yes — `app/funding/page.tsx` |
| `/dashboard` | Authenticated; role-specific | Yes — `app/dashboard/page.tsx` |
| `/dashboard/profile` | Authenticated | Yes — `app/dashboard/profile/page.tsx` |
| `/dashboard/create-donation-request` | Active authenticated | Yes — `app/dashboard/create-donation-request/page.tsx` |
| `/dashboard/my-donation-requests` | Donor | Yes — `app/dashboard/my-donation-requests/page.tsx` |
| `/dashboard/all-users` | Admin | Yes — `app/dashboard/all-users/page.tsx` |
| `/dashboard/all-blood-donation-request` | Admin, Volunteer | Yes — `app/dashboard/all-blood-donation-request/page.tsx` |
| `/dashboard/donation-requests/[id]/edit` | Owner or Admin | Referenced in text; not a distinct node (see ARCH-002) |

**Finding:** Frontend route coverage is complete at the page level. The only gap is the missing distinct node for the edit route (ARCH-002).

### 3.3 Backend API Endpoint Coverage

All endpoints from Section 16 are represented in backend-architecture.md and authentication-flow.md:

| Endpoint (Section 16) | Method | Access | Represented? |
|----------------------|--------|--------|--------------|
| `/api/users/me` | GET | Authenticated | Yes |
| `/api/users/me` | PATCH | Authenticated | Yes |
| `/api/users` | GET | Admin only | Yes |
| `/api/users/:id/status` | PATCH | Admin only | Yes |
| `/api/users/:id/role` | PATCH | Admin only | Yes |
| `/api/donors/search` | GET | Public | Yes |
| `/api/donation-requests` | POST | Authenticated | Yes |
| `/api/donation-requests/public` | GET | Public | Yes |
| `/api/donation-requests/mine` | GET | Authenticated | Yes |
| `/api/donation-requests/all` | GET | Volunteer/Admin | Yes |
| `/api/donation-requests/:id` | GET | Authenticated | Yes |
| `/api/donation-requests/:id` | PATCH | Owner/Admin | Yes |
| `/api/donation-requests/:id` | DELETE | Owner/Admin | Yes |
| `/api/donation-requests/:id/claim` | POST | Authenticated | Yes |
| `/api/donation-requests/:id/status` | PATCH | Role-dependent | Yes |
| `/api/funding` | GET | Authenticated | Yes |
| `/api/funding/checkout` | POST | Authenticated | Yes |
| `/api/funding/webhook` | POST | Server verification | Yes |
| `/api/funding/summary` | GET | Admin/Volunteer | Yes |
| `/api/dashboard/admin-stats` | GET | Admin | Yes |
| `/api/dashboard/volunteer-stats` | GET | Volunteer | Yes |
| `/api/dashboard/donor-summary` | GET | Donor | Yes |
| `/api/chatbot/message` | POST | Authenticated | Yes |
| `/api/contact` | POST | Public | Yes |

**Not in Section 16 but implied by Section 4 / Better Auth:**
- `POST /api/register` — implied by Section 4.1 registration; appears in authentication-flow.md; missing from backend-architecture.md routes subgraph (ARCH-001).
- `POST /api/login` — implied by Section 4.2 login; appears in authentication-flow.md; missing from backend-architecture.md routes subgraph (ARCH-001).

**Finding:** Backend API endpoint coverage is complete except for the two auth endpoints that Better Auth natively provides but are not inventoried in the backend routes subgraph (ARCH-001).

### 3.4 Authentication and Authorization Consistency

| Requirement (Section) | Representation | Consistency |
|----------------------|----------------|-------------|
| Roles: Donor (default), Volunteer (promoted), Admin (DB-assigned) (3.1) | system-architecture.md, authentication-flow.md, roadmap Phase 1 | Consistent |
| Permission matrix (3.2) | authentication-flow.md table, roadmap Phase 4 acceptance criteria | Consistent |
| Enforce permissions on Express API, not frontend UI (3) | backend-architecture.md middleware, roadmap security checkpoints | Consistent |
| Identity from verified token, not client-submitted (3) | backend-architecture.md JWT middleware, authentication-flow.md | Consistent |
| Prevent self role/status changes via profile (3) | roadmap Phase 2 backend task | Consistent |
| Blocked users cannot create requests (3) | backend-architecture.md, roadmap Phase 3 acceptance criteria | Consistent |
| Prevent volunteers from admin-only actions (3) | authentication-flow.md (volunteer CANNOT paths), roadmap Phase 4 | Consistent |
| Protect against editing/deleting another donor's request (3) | backend-architecture.md, roadmap Phase 3 | Consistent |
| Email verification, forgot/reset, social login NOT required (4) | Not implemented anywhere; correctly omitted | Consistent |
| Login: email + password (4.2) | authentication-flow.md, backend-architecture.md | Consistent |
| Auth persistence across refresh (4.2) | roadmap Phase 2, Phase 6 | Consistent |
| Private routes don't redirect after refresh (4.2) | frontend-architecture.md AuthGuard, roadmap Phase 6 | Consistent |

**Finding:** Authentication and authorization are consistently represented across all documents. The only unresolved aspect is Section 3's instruction to "define and consistently enforce whether blocked users may log in or only lose protected actions" — this is correctly flagged as an unresolved decision (Section 20, decision 4) in the roadmap.

### 3.5 Database Entities, Fields, and Relationships

| Entity (Section 15) | Fields | Represented in DB Architecture? |
|---------------------|--------|---------------------------------|
| `users` | `_id`, `name`, `email`, `avatar`, `bloodGroup`, `district`, `upazila`, `role`, `status`, auth fields, `createdAt`, `updatedAt` | Yes — all fields present |
| `donation_requests` | `_id`, `requesterId`, `requesterName`, `requesterEmail`, `recipientName`, `recipientDistrict`, `recipientUpazila`, `hospitalName`, `fullAddress`, `bloodGroup`, `donationDate`, `donationTime`, `requestMessage`, `status`, `donorId`, `donorName`, `donorEmail`, `createdAt`, `updatedAt` | Yes — all fields present |
| `funding` | `_id`, `userId`, `userName`, `amount`, `currency`, `paymentProvider`, `transactionId`, `paymentStatus`, `createdAt` | Yes — all fields present |
| `contact_messages` | `_id`, `name`, `email`, `message`, `createdAt` | Yes — marked optional |

**Relationships and cardinality:**
- User → DonationRequest (requester): 1:N — represented
- User → DonationRequest (donor): 1:N (nullable donorId) — represented
- User → Funding: 1:N — represented
- ContactMessage: standalone, no relationships — represented

**Indexes (Section 15):** `users.email`, `donation_requests.requester/status/createdAt`, `donation_requests.bloodGroup/district/upazila`, `funding.transactionId` — all represented.

**Finding:** Database architecture is fully consistent with Section 15. The only open item is whether `contact_messages` is optional or required (ARCH-004).

### 3.6 Donation Lifecycle and Status Transitions

| Requirement (Section 6) | Representation | Consistency |
|------------------------|----------------|-------------|
| Statuses: pending, inprogress, done, canceled (6.1) | database-architecture.md, backend-architecture.md, roadmap Phase 3 | Consistent |
| New request starts as pending (6.1) | roadmap Phase 3 (`POST /api/donation-requests` sets pending) | Consistent |
| pending → inprogress on claim; donor name/email associated (6.1) | roadmap Phase 3 claim flow | Consistent |
| Owner changes inprogress → done/canceled (6.1) | roadmap Phase 3, backend status endpoint | Consistent |
| Done/canceled are terminal states (6.1) | roadmap Phase 3 status-transition policy | Consistent |
| Hide Done/Cancel for pending/done/canceled (6.1) | frontend-architecture.md (actions conditional on status) | Consistent |
| Server-side status-transition policy (6.1 implementation note) | roadmap Phase 3 backend task | Consistent |
| Volunteer status updates — transitions not enumerated (6.1) | Flagged as unresolved decision (Section 20, decision 3) | Correctly flagged |
| Atomic claim to prevent multiple donors (9.3) | roadmap Phase 3 concurrency protection | Consistent |
| Edit/delete: owner or admin only (6.5) | roadmap Phase 3, backend-architecture.md | Consistent |
| Confirmation modal before deletion (6.5) | frontend-architecture.md | Consistent |
| Re-check ownership on server for every operation (6.5) | backend-architecture.md middleware | Consistent |

**Finding:** Donation lifecycle is consistently represented. The volunteer transition rules are correctly identified as an unresolved decision (Section 20, decision 3).

### 3.7 Payment Verification and Webhook Security

| Requirement (Section 11) | Representation | Consistency |
|-------------------------|----------------|-------------|
| Create payment sessions on server (11) | backend-architecture.md SSLCommerzService, roadmap Phase 5 | Consistent |
| Verify payment via provider webhook/server-side (11) | backend-architecture.md, roadmap Phase 5 | Consistent |
| Record funding only after verified payment (11) | roadmap Phase 5 acceptance criteria | Consistent |
| Do not trust client-side success redirect (11) | roadmap Phase 5 security checkpoint | Consistent |
| Store transactionId to prevent duplicates (11) | database-architecture.md (`transactionId` unique), roadmap Phase 5 | Consistent |
| Secret keys server-side only (11) | roadmap Phase 1 env vars, Phase 5 security note | Consistent |
| SSLCommerz confirmed as provider (22) | roadmap confirmed decisions | Consistent |
| Funding totals on admin/volunteer dashboards (11) | roadmap Phase 4, Phase 5 acceptance criteria | Consistent |

**Finding:** Payment security is consistently represented. SSLCommerz is confirmed (Section 22), removing the Stripe vs. SSLCommerz ambiguity from Section 2 (decision 1 in Section 20 is resolved by Section 22).

### 3.8 OpenAI and ImageBB Integration Plans

| Requirement | Representation | Consistency |
|-------------|----------------|-------------|
| ImageBB avatar upload (4.1, Section 2) | frontend-architecture.md, backend-architecture.md (ImageBBService), roadmap Phase 2 | Consistent |
| Avatar on registration page (4.1) | frontend-architecture.md Register page | Consistent |
| OpenAI chatbot (12, Section 2) | backend-architecture.md (OpenAIService), frontend-architecture.md (Chatbot UI), roadmap Phase 5 | Consistent |
| Chatbot: donor eligibility, preparation, process, aftercare (12) | roadmap Phase 5 chatbot route | Consistent |
| Medical disclaimer, not personal advice (12) | roadmap Phase 5 acceptance criteria | Consistent |
| API key server-side only (12) | roadmap Phase 5 security note | Consistent |
| Loading, error, empty states (12) | frontend-architecture.md, roadmap Phase 5 | Consistent |
| OpenAI confirmed as provider (22) | roadmap confirmed decisions | Consistent |

**Finding:** External integrations are consistently represented. OpenAI is confirmed (Section 22), resolving the AI provider ambiguity from Section 2 (decision 2 in Section 20 is resolved by Section 22).

### 3.9 Missing Requirements, Conflicting Decisions, and Ambiguous Specifications

### Previously unresolved decisions from Section 20 — ALL NOW APPROVED

All five decisions from `requirement.md` Section 20 have been approved and are
recorded in `docs/architecture/pre-development-decisions.md`:

| Decision | Section | Approved Approach | Status |
|----------|---------|-------------------|--------|
| Volunteer status transitions: all valid or restricted subset? | 20 (decision 3) | **Approach C** — Custom policy; volunteers can only claim (`pending → inprogress`), cannot complete or cancel | APPROVED |
| Blocked account behavior: prevent login or restrict actions? | 20 (decision 4) | **Approach A** — Blocked users can log in and access public pages, but backend middleware denies protected actions | APPROVED |
| Donation completion authority: who can move to done/canceled? | 20 (decision 7) | **Approach A** — Only the request owner can move `inprogress → done` or `inprogress → canceled`; volunteers cannot | APPROVED |
| Request editing rules: pending only or also in-progress? | 20 (decision 6) | **Approach A** — Only `pending` requests can be edited or deleted | APPROVED |
| Funding visibility: which roles see full funding records? | 20 (decision 5) | **Approach B** — Admin and Volunteer see full funding records; Donors see aggregate totals or their own contributions only | APPROVED |

**Cross-decision consistency:** Decisions 1 and 3 use exactly the same
volunteer permissions — volunteers can only claim (`pending → inprogress`)
and cannot complete or cancel requests. No contradictory status-transition
rules exist in any document.

### Minor inconsistencies in requirement.md itself (not architecture defects)

- **Section 3.2 permission matrix:** Donor row for "View dashboard" says "Not required" but Section 6.3 describes a donor dashboard home page. This is a wording inconsistency in the requirements, not an architecture error.
- **Section 16 API surface:** Does not include `POST /api/register` or `POST /api/login`. These are handled natively by Better Auth but are absent from the proposed endpoint list. Addressed in backend-architecture.md via the AuthRoutes node (ARCH-001 resolved).
- **Section 13:** "Use the current X logo if including a social link" — but Section 4 states social login is not required. The X logo is therefore optional/decorative only.
- **Section 15:** `ContactMessage` is described as optional ("if contact form submissions are persisted"), but confirmed as required per ARCH-004 resolution. Contact form submissions are persisted to MongoDB.

### 3.10 Implementation Dependencies and Phase Ordering

| Check | Result |
|-------|--------|
| Phase 1 has no dependencies | Correct — it is the starting point |
| Phase 2 depends on Phase 1 | Correct — auth middleware, DB, and auth client must exist before login/register/profile |
| Phase 3 depends on Phase 2 | Correct — donation features need auth, profiles, and dashboard shell |
| Phase 4 depends on Phase 3 | Correct — admin/volunteer features need request models and status policies |
| Phase 5 depends on Phase 4 | Correct — search/funding/AI need user models and auth |
| Phase 6 depends on Phase 5 | Correct — polish and delivery come last |
| Backend before frontend within phases | Roadmap states: "backend infrastructure tasks must complete before dependent frontend page tasks" — correct ordering principle |
| SSLCommerz credentials needed before Phase 5 | Correct — Phase 5 funding tasks depend on env vars from Phase 1 |
| OpenAI key needed before Phase 5 | Correct — Phase 5 chatbot task depends on env vars from Phase 1 |

**Finding:** Phase ordering and dependencies are logically sound. No circular dependencies or missing prerequisites identified.

## 4. Overall Audit Summary

| Dimension | Status |
|-----------|--------|
| Requirements coverage | Complete — every Section 1–22 requirement is represented in at least one architecture document |
| Frontend route coverage | Complete — all 14 Section 17 routes represented (1 minor node-label gap: ARCH-002) |
| Backend API endpoint coverage | Complete — all Section 16 endpoints represented; 2 auth endpoints implied by Better Auth not in routes subgraph (ARCH-001) |
| Authentication/authorization | Consistent — Sections 3–4 rules correctly reflected; unresolved decisions properly flagged |
| Database entities/fields/relationships | Consistent — Section 15 model fully represented; ContactMessage optionality unresolved (ARCH-004) |
| Donation lifecycle | Consistent — Section 6 statuses, transitions, and claim flow correctly represented |
| Payment security | Consistent — Section 11 server-side verification, webhook, transactionId, server-side secrets all represented |
| OpenAI / ImageBB | Consistent — Section 12 and Section 4.1 integrations correctly represented |
| Unresolved decisions | All 5 decisions from Section 20 are now APPROVED (2 resolved earlier by Section 22: SSLCommerz, OpenAI; 3 newly approved: volunteer transitions C, blocked behavior A, completion authority A, editing A, funding visibility B). Cross-decision consistency verified between Decisions 1 and 3. |
| Phase ordering | Logically sound; no circular dependencies |

**Pre-development conclusion:** The architecture documents are internally consistent and faithfully reflect `requirement.md`. No features were invented. No confirmed technical decisions were changed. The project is ready to begin implementation once the 5 unresolved Section 20 decisions are confirmed and the minor documentation gaps (ARCH-001 through ARCH-004) are addressed.

## 5. Prioritized List of Required Corrections

All corrections have been resolved. The table below shows the final status:

| Priority | Issue ID | Correction Required | Affected Document | Status |
|----------|----------|---------------------|-------------------|--------|
| 1 | — | Confirm Section 20 decision 4: Blocked account behavior — Approach A (blocked users can log in, denied protected actions) | `requirement.md` (decision), roadmap | RESOLVED |
| 2 | — | Confirm Section 20 decision 3: Volunteer status transitions — Approach C (custom policy, claim only) | `requirement.md` (decision), roadmap | RESOLVED |
| 3 | — | Confirm Section 20 decision 7: Donation completion authority — Approach A (owner only completes/cancels) | `requirement.md` (decision), roadmap | RESOLVED |
| 4 | — | Confirm Section 20 decision 6: Request editing rules — Approach A (pending only) | `requirement.md` (decision), roadmap | RESOLVED |
| 5 | — | Confirm Section 20 decision 5: Funding visibility — Approach B (admin/volunteer see all; donors see aggregate/own) | `requirement.md` (decision), roadmap | RESOLVED |
| 6 | ARCH-001 | Add `POST /api/register` and `POST /api/login` to backend routes inventory (noted as Better Auth-native) | `docs/architecture/backend-architecture.md` | RESOLVED |
| 7 | ARCH-002 | Add explicit node for `/dashboard/donation-requests/[id]/edit` route in DashboardLayout subgraph | `docs/architecture/frontend-architecture.md` | RESOLVED |
| 8 | ARCH-003 | Add Phase 1 frontend task for Better Auth auth client setup (`lib/auth.ts`) | `docs/architecture/implementation-roadmap.md` | RESOLVED |
| 9 | ARCH-004 | Decide whether `contact_messages` collection and `/api/contact` endpoint are required — confirmed as required/persisted | `requirement.md` Section 15/16, `docs/architecture/database-architecture.md`, roadmap | RESOLVED |

---

**Audit conclusion:** No application source code exists. All architecture documents are planning artifacts marked "(Planned)." The audit identifies no blocking inconsistencies in the architecture itself; the only true blockers are the 5 unresolved business decisions from `requirement.md` Section 20, which must be confirmed before implementation begins.