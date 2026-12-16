# Pre-Development Decisions — LifeDrop

> **Status:** Pre-development review complete. All five architectural decisions are APPROVED. No application source code exists.
> **Purpose:** Document all approved architectural decisions and resolved documentation corrections before implementation begins.
> Every final decision is marked **APPROVED**.

## Source Documents Reviewed

| Document | Role in this review |
|----------|---------------------|
| `requirement.md` | Primary requirements specification (Sections 1–22) |
| `docs/architecture/architecture-audit.md` | Pre-development consistency audit |
| `docs/architecture/system-architecture.md` | System architecture diagram |
| `docs/architecture/frontend-architecture.md` | Frontend architecture diagram |
| `docs/architecture/backend-architecture.md` | Backend architecture diagram |
| `docs/architecture/authentication-flow.md` | Authentication and authorization flow |
| `docs/architecture/database-architecture.md` | MongoDB database architecture |
| `docs/architecture/implementation-roadmap.md` | Implementation roadmap (6 phases) |

---

## Part 1: Approved Architectural Decisions

The following five decisions were identified in `requirement.md` Section 20
("Decisions to confirm before implementation") and are now **APPROVED**.
Two Section 20 decisions (payment provider and AI provider) were already
resolved by Section 22 (SSLCommerz and OpenAI API respectively) and are not
repeated here.

### Cross-Decision Consistency Requirement

Decisions 1 (Volunteer Status Transitions) and 3 (Donation Completion Authority)
must use exactly the same volunteer permissions. No contradictory status-transition
rules may be introduced in any document. Under both decisions:
- Volunteers can only claim a pending request (`pending → inprogress`).
- Volunteers **cannot** move a request to `done` or `canceled`.
- Only the request owner can move an `inprogress` request to `done` or `canceled`.

---

### Decision 1: Volunteer Status Transitions — APPROVED

**Reference:** `requirement.md` Section 20 (decision 3), Section 6.1,
Section 8.2

**Approved Approach: C** — Volunteers have a custom transition policy.

#### Approved Decision

Volunteers can only claim a pending request (`pending → inprogress`).
Volunteers **cannot** move a request to `done` or `canceled`. Only the request
owner can move an `inprogress` request to `done` or `canceled`. This is
consistent with Decision 3 (Donation Completion Authority — Approach A).

#### The Problem

Section 6.1 defines four request statuses: `pending`, `inprogress`, `done`,
`canceled`. It states that `done` and `canceled` are terminal states, and
that a new request starts as `pending` and moves to `inprogress` when a donor
claims it. Section 8.2 states that "Volunteer may update donation status
only" but does not enumerate which transitions a volunteer is permitted to
make. Section 6.1's implementation note explicitly says: "The brief says
volunteers may update donation status but does not enumerate their allowed
transitions. Confirm whether volunteer status updates should follow the same
transition rules before implementation."

#### Relevant Requirements

- Section 6.1: Allowed statuses, expected lifecycle, terminal states,
  server-side transition policy
- Section 6.1 implementation note: Volunteer transitions must be confirmed
- Section 8.2: Volunteer may update donation status only; must not edit/delete
  requests or perform admin-only actions
- Section 3.2 permission matrix: Volunteer "Update donation: Full status subject
  to status subject to status transition rules"

#### Possible Implementation Approaches

| Approach | Description | Status |
|----------|-------------|--------|
| **A** — Volunteers follow the same transition rules as all other actors | Volunteers can move `pending` → `inprogress` (claim), `inprogress` → `done`, and `inprogress` → `canceled`. `done`/`canceled` remain terminal for everyone. | Not selected |
| **B** — Volunteers have a restricted subset of transitions | Volunteers can only move `inprogress` → `done` or `inprogress` → `canceled` (completion/cancellation), but cannot perform the `pending` → `inprogress` claim action. Claiming remains donor-only. | Not selected |
| **C** — Volunteers have a custom transition matrix | Define a volunteer-specific set of allowed transitions (e.g., `pending` → `inprogress` only, or `inprogress` → `canceled` only) that differs from both donors and admins. | **APPROVED** |

#### Security and Business Logic Implications

- **Approach C** (approved) limits volunteers to the claim transition only,
  reducing the surface area for unauthorized state changes. Volunteers cannot
  complete or cancel requests, which aligns with Decision 3 (Approach A) where
  completion authority is reserved for the request owner only.
- One shared server-side transition policy must be implemented consistently
  across all roles to avoid permission gaps.
- Implementation complexity is moderate: the transition policy must check both
  the requested transition and the acting user's role.

#### Recommendation (Not a Decision)

**Approved: Approach C** — a custom volunteer transition policy limited to
`pending → inprogress` (claim) only. Volunteers cannot complete or cancel
requests. This is consistent with Decision 3 (Approach A).

---

### Decision 2: Blocked Account Behavior — APPROVED

**Reference:** `requirement.md` Section 20 (decision 4), Section 3, Section 4.2

**Approved Approach: A** — Blocked users can log in but are restricted from protected actions.

#### Approved Decision

Blocked users can authenticate successfully (log in with email + password) and
receive a JWT/session, and can access public pages. However, backend middleware
must check `status === 'blocked'` on every protected API endpoint and reject the
request. Blocked users cannot create donation requests or perform any other
protected action. This aligns with Section 3's explicit statement that the
prohibition is on request creation, not login.

#### The Problem

Section 3 states: "A blocked user must not be able to create a donation
request. Define and consistently enforce whether blocked users may log in or
only lose protected actions; the brief explicitly prohibits request creation
but does not fully specify login behavior." Section 4.2 requires login with
email and password and persistence across refreshes, but does not address
blocked-user login.

#### Relevant Requirements

- Section 3: Blocked user must not create donation requests; login behavior
  not fully specified
- Section 3 security rules: "A blocked user must not be able to create a
  donation request"
- Section 4.2: Login using email and password; persist authentication across
  refreshes
- Section 20 (decision 4): Explicitly calls this out as a decision to confirm

#### Possible Implementation Approaches

| Approach | Description | Status |
|----------|-------------|--------|
| **A** — Blocked users can log in but cannot perform protected actions | Blocked users authenticate successfully, receive a JWT/session, but every protected API endpoint checks `status === 'blocked'` and rejects the request. They can view public pages but not dashboard, create requests, claim, or edit. | **APPROVED** |
| **B** — Blocked users cannot log in at all | Authentication is rejected for blocked users at the login step. They receive an error indicating their account is blocked and cannot obtain a session/JWT. | Not selected |
| **C** — Hybrid: blocked users can log in but are immediately redirected to a blocked-account notice page | Similar to A, but the frontend detects blocked status on login and routes to a dedicated notice explaining the block and how to appeal. | Not selected |

#### Security and Business Logic Implications

- **Approach A** (approved) preserves the ability to audit blocked-user login
  attempts and allows blocked users to view public information (donor search,
  public requests). Requires middleware to check `status` on every protected
  request. Provides a clear audit trail.
- The prohibition is specifically on request creation and other protected
  actions, not on login itself, per Section 3.
- Middleware must enforce blocked status consistently across all protected
  endpoints, not just in the frontend UI.

#### Recommendation (Not a Decision)

**Approved: Approach A** — blocked users can authenticate but are blocked from
protected actions via middleware. This provides the clearest audit trail,
allows blocked users to still view public pages, and aligns with Section 3's
explicit statement that the prohibition is on request creation, not login.

---

### Decision 3: Donation Completion Authority — APPROVED

**Reference:** `requirement.md` Section 20 (decision 7), Section 6.1,
Section 6.3, Section 8.2, Section 9.3

**Approved Approach: A** — Only the request owner can move an in-progress request to `done` or `canceled`.

#### Approved Decision

Only the request owner can move an `inprogress` request to `done` or `canceled`.
Volunteers cannot perform these actions. Volunteers can only claim a pending
request (`pending → inprogress`). This is consistent with Decision 1 (Approach C).

#### The Problem

Section 6.1 states: "The request owner can change an `inprogress` request to
`done` or `canceled`, using the corresponding action buttons." Section 6.3
describes the donor dashboard showing Done/Cancel actions only when status is
`inprogress`. Section 8.2 states that "Volunteer may update donation status
only." Section 9.3 describes the claim flow changing `pending → inprogress`.
Section 20 (decision 7) asks to "define the exact allowed actors and
transitions in one shared backend policy."

#### Relevant Requirements

- Section 6.1: Request owner changes `inprogress` → `done`/`canceled`;
  `done`/`canceled` are terminal
- Section 6.3: Donor dashboard shows Done/Cancel only when `inprogress`
- Section 8.2: Volunteer may update donation status only
- Section 9.3: Donor claim changes `pending` → `inprogress`
- Section 20 (decision 7): Define exact allowed actors and transitions

#### Possible Implementation Approaches

| Approach | Description | Status |
|----------|-------------|--------|
| **A** — Request owner completes/cancels; volunteer cannot change to done/canceled | Only the request owner (the user who created the request) can move `inprogress` → `done` or `inprogress` → `canceled`. Volunteers can only claim (`pending` → `inprogress`) but not complete or cancel. | **APPROVED** |
| **B** — Request owner and volunteer both can complete/cancel | Both the request owner and any volunteer can move `inprogress` → `done` or `inprogress` → `canceled`. Admin retains full privileges. | Not selected |
| **C** — Request owner completes; volunteer cancels only | Request owner moves `inprogress` → `done`. Volunteer moves `inprogress` → `canceled` only. Neither can perform the other's terminal action. | Not selected |

#### Security and Business Logic Implications

- **Approach A** (approved) is the most conservative: completion authority stays
  with the request owner, matching Section 6.1's explicit statement.
  Volunteers are limited to claiming, which is lower risk.
- This is fully consistent with Decision 1 (Approach C), where volunteers
  cannot complete or cancel requests.
- Terminal states (`done`/`canceled`) remain terminal for all roles.

#### Recommendation (Not a Decision)

**Approved: Approach A** — only the request owner can move a request to
`done` or `canceled`. Volunteers remain limited to the claim transition
(`pending → inprogress`). This is consistent with Decision 1 (Approach C).

---

### Decision 4: Donation Request Editing Rules — APPROVED

**Reference:** `requirement.md` Section 20 (decision 6), Section 6.2,
Section 6.5, Section 6.3

**Approved Approach: A** — Only `pending` requests can be edited or deleted by their owner or an admin.

#### Approved Decision

Only `pending` requests can be edited or deleted. Once a request is claimed
(`inprogress`) or reaches a terminal state (`done`/`canceled`), it cannot be
modified by any role (owner or admin).

#### The Problem

Section 6.5 states: "Provide an edit page/form for the selected request and
an Update Donation Request action. Only the request owner and admin may
edit/delete, subject to the role policy." However, it does not specify whether
editing is restricted by request status. Section 6.2 says new requests start
as `pending`. Section 6.3 shows Edit action on dashboard rows but does not
state whether Edit is available for `inprogress`, `done`, or `canceled`
requests. Section 20 (decision 6) asks: "Define whether only pending requests
can be edited, or whether in-progress requests can also be edited."

#### Relevant Requirements

- Section 6.5: Edit/delete by owner or admin only; server re-checks ownership
- Section 6.2: Server sets status to `pending` on creation
- Section 6.3: Edit action appears on dashboard request rows
- Section 20 (decision 6): Define editing by request status

#### Possible Implementation Approaches

| Approach | Description | Status |
|----------|-------------|--------|
| **A** — Only `pending` requests can be edited or deleted | Once a request is claimed (`inprogress`) or terminal (`done`/`canceled`), it cannot be modified. This prevents changing details after a donor has committed. | **APPROVED** |
| **B** — `pending` and `inprogress` requests can be edited; `done`/`canceled` cannot | Edits are allowed until a terminal state is reached. Useful if recipient details change after a donor claims but before donation occurs. | Not selected |
| **C** — Only `pending` requests can be edited; `inprogress` can be edited only by admin | Donors can edit their own pending requests. Once claimed, only admin can edit. Balances donor flexibility with donor-commitment integrity. | Not selected |

#### Security and Business Logic Implications

- **Approach A** (approved) is the safest: once a donor commits (`inprogress`),
  the request details are frozen. Prevents bait-and-switch where recipient
  details change after a donor has agreed to donate.
- Simplest to enforce server-side: the edit endpoint checks `status === 'pending'` before allowing modification.
- Protects donor commitment integrity.

#### Recommendation (Not a Decision)

**Approved: Approach A** — only `pending` requests can be edited or deleted.
This protects the integrity of the donor commitment and is the simplest to
enforce server-side.

---

### Decision 5: Funding Visibility — APPROVED

**Reference:** `requirement.md` Section 20 (decision 5), Section 11

**Approved Approach: B** — Admins and volunteers can view all funding records; donors see aggregate funding statistics or their own contributions only.

#### Approved Decision

Admins and Volunteers can view all funding records (full table with contributor
name, amount, date). Donors can view aggregate funding totals or their own
contributions only, not the full funding table of all contributors.

#### The Problem

Section 11 states: "Display total funding on admin and volunteer dashboards."
and "Display funding records in a table. Each row shows contributor name,
amount, and funding date." on the funding page. However, it does not specify
whether all authenticated roles (Donor, Volunteer, Admin) can see all funding
records and contributor names/amounts, or whether funding visibility is
restricted to certain roles. Section 20 (decision 5) asks to "Confirm the
intended visibility."

#### Relevant Requirements

- Section 11: Funding page shows table with contributor name, amount, date;
  total funding on admin and volunteer dashboards
- Section 3.2: Volunteer can "View dashboard funding statistics"; Admin can
  view all users and requests
- Section 14: Never return password hashes or secret fields (not directly about
  funding but relevant to data exposure)
- Section 20 (decision 5): Confirm intended funding visibility

#### Possible Implementation Approaches

| Approach | Description | Status |
|----------|-------------|--------|
| **A** — All authenticated roles can see all funding records | Donor, Volunteer, and Admin can all view the full funding table (contributor name, amount, date) and totals. | Not selected |
| **B** — Only Admin and Volunteer can see all funding records; Donors see only totals or their own contributions | Donors see aggregated totals or only their own funding history. Admin and Volunteer see the full table. | **APPROVED** |
| **C** — Only Admin can see all funding records; Volunteer sees totals only; Donors see nothing | Most restrictive. Funding data is limited to administrative roles. | Not selected |

#### Security and Business Logic Implications

- **Approach B** (approved) balances transparency with privacy: operational
  roles (Admin/Volunteer) see full records; donors see limited information.
- Prevents contributor names and amounts from being exposed to all donors,
  addressing privacy concerns for contributors.
- Consistent with Section 11's requirement that volunteers see funding
  statistics (they see full records, which includes totals).
- The funding table endpoint (`GET /api/funding`) must filter by role: Admin
  and Volunteer see all records; Donor sees only their own contributions or
  aggregated totals.

#### Recommendation (Not a Decision)

**Approved: Approach B** — Admin and Volunteer see full funding records;
Donors see aggregated totals or their own contributions only. This balances
the requirement that volunteers see funding statistics (Section 11) with
prudent privacy for contributor information.

---

## Part 2: Minor Audit Issues — Resolved Documentation Corrections

The following four issues were identified in the architecture audit
(`docs/architecture/architecture-audit.md`, Section 3.1) as minor documentation
gaps. All have been **RESOLVED**.

### ARCH-001: Missing Auth Routes in Backend Architecture — RESOLVED

- **Severity:** High
- **Affected Document:** `docs/architecture/backend-architecture.md`
- **Requirement Section:** Section 3, Section 4, Section 16
- **Problem:** The backend Routes subgraph does not list `POST /api/register`
  or `POST /api/login`. These are handled natively by Better Auth but are
  absent from the routes inventory in the diagram.
- **Resolution:** Added a note in `docs/architecture/backend-architecture.md`
  that Better Auth provides `/api/register` and `/api/login` natively through
  its MongoDB adapter, and these endpoints are handled by Better Auth rather
  than custom Express route handlers.
- **Status:** RESOLVED

### ARCH-002: Edit Request Route Not a Distinct Node — RESOLVED

- **Severity:** Medium
- **Affected Document:** `docs/architecture/frontend-architecture.md`
- **Requirement Section:** Section 17
- **Problem:** The DashboardLayout subgraph references the edit route in text
  but does not have a distinct node for
  `app/dashboard/donation-requests/[id]/edit/page.tsx`.
- **Resolution:** Added an explicit `EditReq` node for the edit request page
  in the DashboardLayout subgraph of `docs/architecture/frontend-architecture.md`.
- **Status:** RESOLVED

### ARCH-003: Auth Client Setup Missing from Roadmap — RESOLVED

- **Severity:** Medium
- **Affected Document:** `docs/architecture/implementation-roadmap.md`
- **Requirement Section:** Section 4
- **Problem:** Phase 1 frontend tasks do not explicitly include setting up the
  Better Auth auth client (`lib/auth.ts`) with sign-in/sign-up flows, even
  though the frontend architecture diagram includes it.
- **Resolution:** Added a Phase 1 frontend task in
  `docs/architecture/implementation-roadmap.md` for setting up the Better Auth
  auth client (`lib/auth.ts`) with sign-in and sign-up flows.
- **Status:** RESOLVED

### ARCH-004: Contact Messages Optionality Unresolved — RESOLVED

- **Severity:** Low
- **Affected Document:** `docs/architecture/database-architecture.md`,
  `docs/architecture/implementation-roadmap.md`
- **Requirement Section:** Section 15, Section 16
- **Problem:** Section 15 describes `ContactMessage` as optional ("if contact
  form submissions are persisted"), but the database architecture includes it
  as a full entity and the roadmap includes `/api/contact` as a Phase 5 task.
- **Resolution:** Contact form submissions **are** persisted to MongoDB. The
  `ContactMessage` entity is kept as a full entity in
  `docs/architecture/database-architecture.md`, and `/api/contact` remains a
  Phase 5 task in the implementation roadmap. The optionality language in
  Section 15 of `requirement.md` is noted but overridden by the confirmed
  decision to persist contact submissions.
- **Status:** RESOLVED

---

## Part 3: Summary of All Decisions Requiring Your Approval

| # | Decision | Section Reference | Approved Approach | Status |
|---|----------|-------------------|-------------------|--------|
| 1 | Volunteer status transitions — all valid or restricted subset? | Section 20 (decision 3), Section 6.1, Section 8.2 | **Approach C** — Custom transition policy; volunteers can only claim (`pending → inprogress`), cannot complete or cancel | APPROVED |
| 2 | Blocked account behavior — prevent login or restrict actions only? | Section 20 (decision 4), Section 3, Section 4.2 | **Approach A** — Blocked users can log in and access public pages, but backend middleware denies protected actions | APPROVED |
| 3 | Donation completion authority — who can move to done/canceled? | Section 20 (decision 7), Section 6.1, Section 6.3, Section 8.2, Section 9.3 | **Approach A** — Only the request owner can move `inprogress → done` or `inprogress → canceled`; volunteers cannot | APPROVED |
| 4 | Donation request editing rules — pending only or also in-progress? | Section 20 (decision 6), Section 6.2, Section 6.5 | **Approach A** — Only `pending` requests can be edited or deleted; `inprogress`, `done`, `canceled` are frozen | APPROVED |
| 5 | Funding visibility — which roles see full funding records? | Section 20 (decision 5), Section 11 | **Approach B** — Admin and Volunteer see full funding records; Donors see aggregate totals or their own contributions only | APPROVED |

### Documentation Corrections (All Resolved)

| ID | Severity | Affected Document | Status |
|----|----------|-------------------|--------|
| ARCH-001 | High | `docs/architecture/backend-architecture.md` | RESOLVED |
| ARCH-002 | Medium | `docs/architecture/frontend-architecture.md` | RESOLVED |
| ARCH-003 | Medium | `docs/architecture/implementation-roadmap.md` | RESOLVED |
| ARCH-004 | Low | `docs/architecture/database-architecture.md` | RESOLVED |

---

## Instructions for Implementation

1. **All five decisions are APPROVED** (see Part 1 and Part 3 above). Do not
   re-open or change them without explicit re-approval.
2. **Cross-decision consistency:** Decisions 1 and 3 must use exactly the same
   volunteer permissions — volunteers can only claim (`pending → inprogress`)
   and cannot complete or cancel requests.
3. **All four documentation corrections (ARCH-001 through ARCH-004) are
   RESOLVED** (see Part 2 above). The affected architecture documents have been
   updated accordingly.
4. **Do not modify any source code** — these are documentation decisions only.
   All implementation components remain marked **Planned** until actual source
   code exists.
5. Once these documents are updated, implementation can begin per the
   implementation roadmap, starting with Phase 1 (Foundation).

**All decisions above are APPROVED.** All documentation corrections are
RESOLVED. The project is cleared to begin Phase 1 implementation.