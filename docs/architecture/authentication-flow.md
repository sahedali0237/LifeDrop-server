# Authentication and Authorization Flow — LifeDrop

> **Project status:** Requirements-defined only. No authentication or authorization code exists on disk.
> There is no Better Auth configuration, no JWT middleware, no session handling, and no role-based
> authorization. Everything below is **planned**, derived from `requirement.md`. No files were invented
> or created as part of this diagram. No secrets or environment variable values are exposed.

```mermaid
flowchart TD
    %% =====================
    %% Actors / Roles
    %% =====================
    subgraph Roles [User Roles]
        AdminUser[Admin<br/>Assigned by admin in DB]
        DonorUser[Donor<br/>Default role on registration]
        VolunteerUser[Volunteer<br/>Promoted from Donor by admin]
    end

    %% =====================
    %% Client / Frontend
    %% =====================
    subgraph Client [Frontend — Next.js — Planned]
        direction TB
        LoginPage[Login Page<br/>/login]
        RegisterPage[Register Page<br/>/register]
        PublicPage[Public Pages<br/>/, /donation-requests, /search-donors]
        PrivatePage[Private Pages<br/>/dashboard/*, /funding]
        ClientStore[Auth State / Session<br/>Stored in cookies / local storage]
        AuthGuard[Route Guard<br/>Redirects unauthenticated users to login]
    end

    %% =====================
    %% Authentication — Better Auth
    %% =====================
    subgraph AuthN [Authentication — Better Auth + MongoDB Adapter — Planned]
        direction TB
        RegFlow[Registration Flow<br/>Name, email, password, avatar, blood group, district/upazila]
        LoginFlow[Login Flow<br/>Email + password]
        BetterAuth[Better Auth<br/>User creation, credential verification, session issuance]
        JWT[JWT Token<br/>Signed session token issued by Better Auth]
        SessionStore[Session Store<br/>MongoDB — Better Auth adapter collections]
    end

    %% =====================
    %% Backend Middleware — Express
    %% =====================
    subgraph Middleware [Express Middleware — Planned]
        direction TB
        JwtVerify[JWT Verification Middleware<br/>Verify token signature, extract user identity]
        RoleCheck[Role-Based Authorization Middleware<br/>Admin / Volunteer / Donor guards]
        BlockedCheck[Blocked-User Check Middleware<br/>Reject requests from blocked users]
    end

    %% =====================
    %% Backend API
    %% =====================
    subgraph API [Express.js API — Planned]
        direction TB
        UserMe[GET /api/users/me<br/>Own profile]
        UserPatch[PATCH /api/users/me<br/>Update own profile]
        UserAll[GET /api/users<br/>Admin only — all users]
        UserStatus[PATCH /api/users/:id/status<br/>Admin only — block/unblock]
        UserRole[PATCH /api/users/:id/role<br/>Admin only — change role]
        ReqCreate[POST /api/donation-requests<br/>Create request — active users only]
        ReqClaim[POST /api/donation-requests/:id/claim<br/>Claim pending request]
        ReqStatus[PATCH /api/donation-requests/:id/status<br/>Role-dependent status updates]
        ReqAll[GET /api/donation-requests/all<br/>Admin & Volunteer]
        Funding[POST /api/funding/checkout<br/>Authenticated users]
    end

    %% =====================
    %% Database
    %% =====================
    subgraph Database [MongoDB — Planned]
        direction TB
        UsersColl[(users<br/>Better Auth + profile: role, status, bloodGroup, district, upazila)]
        SessionsColl[(sessions<br/>Better Auth session collection])
        VerificationColl[(verifications<br/>Better Auth verification collection])
    end

    %% =====================
    %% Flow: Registration
    %% =====================
    RegisterPage -->|Submit form| RegFlow
    RegFlow -->|Validate client-side| RegFlow
    RegFlow -->|POST /api/register| BetterAuth
    BetterAuth -->|Create user| UsersColl
    BetterAuth -->|Default role: donor| UsersColl
    BetterAuth -->|Default status: active| UsersColl
    BetterAuth -->|Issue session / JWT| JWT
    JWT -->|Return to client| ClientStore
    ClientStore -->|Redirect to| LoginPage

    %% =====================
    %% Flow: Login
    %% =====================
    LoginPage -->|Submit email + password| LoginFlow
    LoginFlow -->|POST /api/login| BetterAuth
    BetterAuth -->|Verify credentials| UsersColl
    BetterAuth -->|Issue session / JWT| JWT
    JWT -->|Return to client| ClientStore
    ClientStore -->|Redirect to| PrivatePage

    %% =====================
    %% Flow: Authenticated Request
    %% =====================
    PrivatePage -->|Include JWT in Authorization header| ClientStore
    ClientStore -->|API request| JwtVerify
    JwtVerify -->|Verify token| SessionsColl
    JwtVerify -->|Extract userId| UsersColl
    UsersColl -->|Return user record: id, email, role, status| JwtVerify
    JwtVerify -->|Attach user to request context| RoleCheck

    %% =====================
    %% Authorization (Role-Based)
    %% =====================
    RoleCheck -->|Read user role from context| UsersColl
    
    %% Admin paths
    RoleCheck -->|Admin: all endpoints| UserAll
    RoleCheck -->|Admin: block/unblock| UserStatus
    RoleCheck -->|Admin: change role| UserRole
    RoleCheck -->|Admin: all requests| ReqAll
    RoleCheck -->|Admin: dashboard stats| UserAll
    
    %% Volunteer paths
    RoleCheck -->|Volunteer: view all requests| ReqAll
    RoleCheck -->|Volunteer: claim only (pending → inprogress)| ReqClaim
    RoleCheck -.->|Volunteer: CANNOT complete or cancel| ReqStatus
    RoleCheck -.->|Volunteer: CANNOT block/unblock| UserStatus
    RoleCheck -.->|Volunteer: CANNOT change roles| UserRole
    RoleCheck -.->|Volunteer: CANNOT manage users| UserAll
    
    %% Donor paths
    RoleCheck -->|Donor: own profile| UserMe
    RoleCheck -->|Donor: update own profile| UserPatch
    RoleCheck -->|Donor: create request| ReqCreate
    RoleCheck -->|Donor: own requests| UserMe
    RoleCheck -->|Donor: claim pending request| ReqClaim
    
    %% Blocked user restriction
    UsersColl -->|Check status: active | blocked| BlockedCheck
    BlockedCheck -.->|Blocked: can log in, access public pages| LoginPage
    BlockedCheck -.->|Blocked: reject request creation| ReqCreate
    BlockedCheck -.->|Blocked: deny protected actions (dashboard, claim, edit)| PrivatePage

    %% =====================
    %% Dashboard Access by Role
    %% =====================
    AuthGuard -->|Authenticated + role| PrivatePage
    PrivatePage -->|Admin| UserAll
    PrivatePage -->|Admin| UserStatus
    PrivatePage -->|Admin| UserRole
    PrivatePage -->|Admin| ReqAll
    PrivatePage -->|Volunteer| ReqAll
    PrivatePage -->|Volunteer| ReqClaim
    PrivatePage -->|Donor| UserMe
    PrivatePage -->|Donor| UserPatch
    PrivatePage -->|Donor| ReqCreate
    PrivatePage -->|Donor| ReqClaim

    %% =====================
    %% Session Persistence
    %% =====================
    ClientStore -->|Persist across refresh| SessionsColl
    SessionsColl -->|Validate on each request| JwtVerify

    %% =====================
    %% Styling
    %% =====================
    classDef planned fill:#f9f,stroke:#333,stroke-dasharray: 5 5;
    classDef active fill:#e1f5e1,stroke:#333;
    classDef authn fill:#e1f0ff,stroke:#333;
    classDef authz fill:#fff0e1,stroke:#333;
    class AdminUser,DonorUser,VolunteerUser active;
    class Client,ClientStore,AuthGuard active;
    class AuthN,BetterAuth,JWT,SessionStore authn;
    class Middleware,JwtVerify,RoleCheck,BlockedCheck authz;
    class Roles,Client,API,Database planned;
```

## Authentication vs Authorization

| Concern | Where enforced | What it does |
|---------|---------------|--------------|
| **Authentication** | Better Auth | Verifies identity (who you are) — registration, login, session/JWT issuance |
| **Authorization** | Express middleware | Verifies permissions (what you can do) — role checks, blocked-user checks, endpoint access |

## Role Permission Matrix (from `requirement.md`)

| Capability | Donor | Volunteer | Admin |
|------------|-------|-----------|-------|
| View own profile | Yes | Yes | Yes |
| Update own profile | Yes | Yes | Yes |
| Create donation request | Yes (if active) | Yes (if active) | Yes (if active) |
| View public pending requests | Yes | Yes | Yes |
| View all requests (dashboard) | Own only | All | All |
| Claim pending request (pending → inprogress) | Yes | Yes | Yes |
| Complete/Cancel request (inprogress → done/canceled) | Owner only | No | Full privileges |
| Edit/delete requests | Own only, pending only | No | All, pending only |
| Search donors | Yes | Yes | Yes |
| View all users | No | No | Yes |
| Block/unblock users | No | No | Yes |
| Change user roles | No | No | Yes |
| View dashboard stats | Not required | Yes | Yes |
| Give funding | Yes | Yes | Yes |

## Blocked-User Behavior

**APPROVED (Decision 2 — Approach A):** Blocked users can log in and access
public pages, but backend middleware denies all protected actions. Blocked
users cannot create donation requests.

- Blocked users **can** authenticate successfully and receive a JWT/session.
- Blocked users **can** view public pages (donor search, public requests).
- Blocked users **cannot** create donation requests or perform any other
  protected action (dashboard, claim, edit, funding, etc.).
- Backend middleware checks `status === 'blocked'` on every protected API
  endpoint and rejects the request.
- This aligns with Section 3's explicit statement that the prohibition is on
  request creation, not login.

## Approved Security Decisions

The following decisions from `requirement.md` Section 20 were previously
unresolved and are now **APPROVED**. All are recorded in
`docs/architecture/pre-development-decisions.md`:

| # | Decision | Approved Approach | Reference |
|---|----------|-------------------|-----------|
| 1 | Volunteer status transitions | **Approach C** — Custom policy; volunteers can only claim (`pending → inprogress`), cannot complete or cancel | Section 20 (decision 3), Section 6.1, Section 8.2 |
| 2 | Blocked account behavior | **Approach A** — Blocked users can log in and access public pages, but backend middleware denies protected actions | Section 20 (decision 4), Section 3, Section 4.2 |
| 3 | Donation completion authority | **Approach A** — Only the request owner can move `inprogress → done` or `inprogress → canceled`; volunteers cannot | Section 20 (decision 7), Section 6.1, Section 6.3, Section 8.2, Section 9.3 |
| 4 | Donation request editing rules | **Approach A** — Only `pending` requests can be edited or deleted; `inprogress`, `done`, `canceled` are frozen | Section 20 (decision 6), Section 6.2, Section 6.5 |
| 5 | Funding visibility | **Approach B** — Admin and Volunteer see full funding records; Donors see aggregate totals or their own contributions only | Section 20 (decision 5), Section 11 |

**Cross-decision consistency:** Decisions 1 and 3 use exactly the same
volunteer permissions — volunteers can only claim (`pending → inprogress`)
and cannot complete or cancel requests.

## Notes

- **No auth code exists.** No Better Auth setup, no JWT middleware, no role checks, no blocked-user middleware — none of this exists on disk.
- All nodes are marked **(Planned)** and styled with dashed borders.
- No secrets or environment variable values are exposed anywhere in this diagram.
- No source code was modified or invented, per your instructions.