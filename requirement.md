# Blood Donation Management Platform --- Development Requirements

**Document purpose:** Working product and engineering requirements for
implementation, testing, and deployment.

## 1. Product overview

Build LifeDrop, a responsive full-stack Blood Donation Management Platform that
connects people who need blood with potential donors. The application
supports donor registration, donor discovery, donation requests,
donation coordination, role-based dashboards, organization funding, and
an informational AI chatbot.

### Primary objectives

- Make it easy to find donors by blood group and location.
- Let users create and manage blood donation requests.
- Give administrators control over users, roles, requests, and
  platform statistics.
- Give volunteers limited request-management capabilities.
- Support contributions to the organization through an online payment
  provider.
- Provide accessible, general blood-donation information through an AI
  chatbot.

## 2. Technology requirements

---

Layer Required / suggested technology

---

Frontend Next.js App Router

UI Shadcn UI, DaisyUI, or Hero UI

Language TypeScript or JavaScript; TypeScript is
recommended for consistency

Authentication Better Auth

Auth persistence Better Auth MongoDB Adapter

API security JWT verification and role-based authorization

Backend Express.js

Backend architecture Modular pattern

Database MongoDB

Payments Stripe or SSLCommerz

Avatar upload ImageBB

Location data Bangladesh district and upazila dataset:
https://github.com/nuhil/bangladesh-geocode

---

Use environment variables for frontend configuration and all sensitive
backend/database credentials. Never commit secrets.

## 3. Roles and authorization

### 3.1 Roles

- **Donor:** Default role assigned to every newly registered user.
- **Volunteer:** A donor promoted by an administrator.
- **Admin:** A user whose role is assigned by editing the database, as
  specified in the assignment.

### 3.2 Permission matrix

---

Capability Donor Volunteer Admin

---

View own Yes Yes Yes
profile

Update own Yes Yes Yes
profile

Create donation Yes, if active Yes, if active Yes, if active
request

View public Yes Yes Yes
pending  
 requests

View all Own only All All
requests in  
 dashboard

Update donation Own request, Status only Full
status subject to status request-management
rules privileges

Edit/delete Own only No All
requests

Search donors Yes Yes Yes

View all users No No Yes

Block/unblock No No Yes
users

Change user No No Yes
roles

View dashboard Not required Yes Yes
funding  
 statistics

Give funding Yes Yes Yes

---

**Security rules** - Enforce every permission on the Express API. Hiding
a button in the frontend is not authorization. - Derive the acting
user's identity from the verified authentication token/session, not from
client-submitted requester or donor identity. - Prevent users from
promoting themselves or changing their own role through profile
updates. - A blocked user must not be able to create a donation request.
Define and consistently enforce whether blocked users may log in or only
lose protected actions; the brief explicitly prohibits request creation
but does not fully specify login behavior. - Prevent volunteers from
using admin-only request actions. - Protect against changing or deleting
another donor's request.

## 4. Authentication and registration

### 4.1 Registration

Provide a registration page with: - Name - Email - Avatar image (upload
using ImageBB) - Blood group selector: `A+`, `A-`, `B+`, `B-`, `AB+`,
`AB-`, `O+`, `O-` - District selector - Upazila selector, dependent on
selected district - Password - Confirm password

Defaults: - Role: `donor` - Status: `active`

Validation: - Required fields must be validated on both client and
server. - Validate email format and password requirements. - Confirm
password must match. - Validate blood group against the allowed
values. - Upazila must belong to the selected district. - Do not accept
a role or status supplied by an untrusted registration request.

The assignment says email verification, forgot-password, reset-password,
and social login are not required. Do not make them blockers for the
examiner.

### 4.2 Login

- Login using email and password.
- Provide navigation between login and registration.
- Persist authentication correctly across browser refreshes.
- Ensure private routes do not redirect an authenticated user to login
  after refresh.

## 5. Profile

**Route:** `/dashboard/profile`

All roles can view and update their own: - Name - Avatar - District -
Upazila - Blood group - Email (read-only)

Interaction: 1. Initially show the profile in a non-editable form. 2.
Show an Edit button. 3. Clicking Edit enables editable fields and shows
Save. 4. Saving persists changes to the database. 5. After a successful
save, return the form to read-only mode. 6. Email remains read-only at
all times.

## 6. Donation request lifecycle

### 6.1 Request statuses

Allowed values: - `pending` - `inprogress` - `done` - `canceled`

Expected lifecycle: - New request starts as `pending`. - A donor
confirms willingness to donate; request changes from `pending` to
`inprogress` and donor name/email are associated with it. - The request
owner can change an `inprogress` request to `done` or `canceled`, using
the corresponding action buttons. - Hide Done and Cancel actions for
`pending`, `done`, and `canceled` states. - `done` and `canceled` are
terminal states in the stated assignment flow.

Implementation note: define an explicit server-side status-transition
policy. The brief says volunteers may update donation status but does
not enumerate their allowed transitions. Confirm whether volunteer
status updates should follow the same transition rules before
implementation.

### 6.2 Create donation request

**Route:** `/dashboard/create-donation-request`

Fields: - Requester name (read-only, from authenticated user) -
Requester email (read-only, from authenticated user) - Recipient name -
Recipient district - Recipient upazila - Hospital name - Full address -
Blood group - Donation date - Donation time - Request message explaining
the need for blood

Do not show a status input. The server sets status to `pending`.

On submission: - Validate all required fields. - Derive requester
identity from the authenticated user. - Reject blocked users. - Save the
request and show a clear success/error state.

### 6.3 Donor dashboard home

**Route:** `/dashboard`

- Show a welcome message using the logged-in donor's name.
- Show up to three most recent requests created by that donor.
- Hide the recent-requests section if the donor has no requests.
- Show a View My All Requests link/button to
  `/dashboard/my-donation-requests`.

Each request row should include: - Recipient name - Recipient district
and upazila - Donation date and time - Blood group - Status - Donor name
and email when status is `inprogress` - View action - Edit action -
Delete action with confirmation modal - Done and Cancel actions only
when status is `inprogress`

### 6.4 My donation requests

**Route:** `/dashboard/my-donation-requests`

- List only the current donor's own requests.
- Use a table with the same fields and actions as the dashboard's
  recent-request table.
- Include filtering by `pending`, `inprogress`, `done`, and
  `canceled`.
- Pagination is a challenge requirement. If pagination is not
  implemented, show all results in one table.

### 6.5 Edit and delete requests

- Provide an edit page/form for the selected request and an Update
  Donation Request action.
- Only the request owner and admin may edit/delete, subject to the
  role policy.
- Show a confirmation modal before deletion.
- Re-check ownership and permissions on the server for every
  operation.

## 7. Admin dashboard

### 7.1 Admin home

**Route:** `/dashboard`

- Show a welcome section.
- Show statistic cards for:
  - Total users/donors
  - Total funding
  - Total blood donation requests
- Each card includes an icon, count/value, and label.
- Dashboard UI requirements also call for charts/graphs. The optional
  task suggests daily, weekly, and monthly request charts.

### 7.2 All users

**Route:** `/dashboard/all-users`

Show users in a table with: - Avatar - Email - Name - Role - Status -
Actions

Required behavior: - Filter by `active` and `blocked`. - Admin can block
an active user. - Admin can unblock a blocked user. - Admin can promote
a donor to volunteer. - Admin can promote a donor or volunteer to
admin. - A three-dot actions menu is suggested to keep the table
clean. - Pagination may be implemented.

Protect role and status updates with admin-only server authorization.
Consider preventing accidental self-demotion or locking out the final
administrator.

### 7.3 All blood donation requests

**Route:** `/dashboard/all-blood-donation-request`

- Admin can view and filter all users' requests.
- Provide the same request information and management actions
  available in the donor's My Donation Requests page.
- Admin has the full request-management privilege described in the
  brief.

## 8. Volunteer dashboard

### 8.1 Volunteer home

**Route:** `/dashboard`

- Use the same welcome and statistics layout as the admin home.
- Include total funding in the statistics.

### 8.2 All blood donation requests

**Route:** `/dashboard/all-blood-donation-request`

- View all donation requests.
- Filter by request status.
- Volunteer may update donation status only.
- Volunteer must not edit/delete requests, manage users, change roles,
  or perform other admin-only actions.

## 9. Public pages

### 9.1 Home page

**Route:** `/`

Navbar before login: - Logo - Donation Requests link - Login link

Navbar after login: - Logo - Donation Requests link - Funding link -
User avatar with dropdown containing Dashboard and Logout

Hero/banner: - Clear heading - Join as a Donor button → registration
page - Search Donors button → donor search page

Other sections: - Relevant featured content - Contact form - Contact
phone number - Relevant footer with useful links

### 9.2 Public donation requests

Provide a public page listing only requests with `pending` status.

Each card/table row: - Recipient name - Location - Blood group - Date -
Time - View button

The View action opens a private request-details page. Unauthenticated
visitors must be redirected to login.

### 9.3 Donation request details

Private page containing all information submitted when the request was
created.

Include a Donate button. Clicking it opens a confirmation modal
containing: - Donor name (read-only, from logged-in user) - Donor email
(read-only, from logged-in user) - Confirm action

On successful confirmation: - Associate the authenticated donor with the
request. - Change status from `pending` to `inprogress`. - Prevent
multiple donors from claiming the same pending request through
concurrent requests (use an atomic database update or equivalent).

## 10. Donor search

**Public route:** Create a dedicated donor-search page.

Search form: - Blood group selector with all eight supported groups -
District selector - Upazila selector - Search button

Behavior: - Show no donor results by default. - After submission,
display donors matching the selected search criteria. - Ensure upazila
selection is consistent with the selected district. - Return only
appropriate donor information; do not expose passwords, authentication
data, or private account fields. - Decide whether blocked users should
be excluded from public donor search; recommended behavior is to return
active users only.

## 11. Funding and payment

**Route:** Private funding page (suggested route: `/funding`).

- Display funding records in a table.
- Each row shows contributor name, amount, and funding date.
- Provide a Give Fund button at the top.
- Integrate Stripe or SSLCommerz.
- Display total funding on admin and volunteer dashboards.

Payment integrity: - Create payment sessions/intents on the server. -
Verify payment completion using the provider's trusted server-side
confirmation mechanism/webhook. - Record funding only after verified
successful payment. - Do not trust a client-side success redirect as
proof of payment. - Store provider transaction/reference identifiers to
prevent duplicate records. - Keep secret payment keys on the server
only.

## 12. AI-powered blood donation chatbot

Provide a chatbot that answers general questions about: - Donor
eligibility - Preparing for donation - The donation process - Aftercare

Requirements: - Responses should be clear, relevant, and easy to
understand. - Clearly state that the chatbot provides general
information, not personal medical advice. - Encourage users to consult a
qualified healthcare professional for personal medical questions. - Do
not present uncertain medical claims as definitive. - Keep AI
credentials on the server; never expose provider API keys in frontend
code. - Include loading, error, and empty states.

The assignment does not prescribe an AI provider or exact model. Select
one during implementation based on availability, cost, and project
constraints.

## 13. UI/UX requirements

- Create an original design; do not copy previous projects, module
  examples, or conceptual-session projects.
- Use a consistent visual system for typography, headings, buttons,
  colors, spacing, and navigation.
- Use readable contrast and balanced paragraph spacing.
- Maintain consistent image dimensions and card sizes.
- Use equal-width/equal-height cards where appropriate.
- Keep the same logo and navbar styling throughout public pages.
- Use the current X logo if including a social link.
- Make all public and dashboard pages responsive on mobile, tablet,
  and desktop.
- Dashboard must use a sidebar rather than a top navbar as its primary
  navigation.
- Dashboard should be full-width, responsive, and include a user
  profile area.
- Include useful charts/graphs for quick data visualization.
- Avoid clutter, inconsistent alignment, and excessive decoration.

## 14. Deployment, security, and quality requirements

- Frontend and backend must work in production.
- No production CORS, 404, or 504 errors.
- The live site must load correctly.
- Refreshing any valid route must not produce an error.
- Authenticated users must remain authenticated when refreshing
  private routes.
- Configure frontend and backend environment variables correctly.
- Secure MongoDB credentials and all API/payment/AI secrets.
- Configure production CORS for the deployed frontend origin.
- Ensure the Express server handles errors consistently.
- Validate input on both client and server.
- Add loading, empty, success, and failure states.
- Never return password hashes or secret fields in API responses.
- Test authorization against direct API requests, not only the UI.

## 15. Suggested data model

The assignment does not prescribe database schemas. The following is a
proposed starting point to review before implementation.

### User

- `_id`
- `name`
- `email`
- `avatar`
- `bloodGroup`
- `district`
- `upazila`
- `role`: `donor | volunteer | admin`
- `status`: `active | blocked`
- Authentication fields managed by Better Auth
- `createdAt`
- `updatedAt`

### DonationRequest

- `_id`
- `requesterId`
- `requesterName` (optional snapshot)
- `requesterEmail` (optional snapshot)
- `recipientName`
- `recipientDistrict`
- `recipientUpazila`
- `hospitalName`
- `fullAddress`
- `bloodGroup`
- `donationDate`
- `donationTime`
- `requestMessage`
- `status`: `pending | inprogress | done | canceled`
- `donorId` (nullable until claimed)
- `donorName` (optional snapshot)
- `donorEmail` (optional snapshot)
- `createdAt`
- `updatedAt`

### Funding

- `_id`
- `userId`
- `userName` (optional snapshot)
- `amount`
- `currency`
- `paymentProvider`
- `transactionId`
- `paymentStatus`
- `createdAt`

### ContactMessage (if contact form submissions are persisted)

- `_id`
- `name`
- `email`
- `message`
- `createdAt`

Use indexes for common lookups such as user email, request
requester/status/date, donor search fields, and funding payment
reference. Avoid duplicating fields unless snapshots are useful for
preserving historical display data.

## 16. Proposed API surface

These are suggested REST endpoints, not endpoint names mandated by the
assignment. Align them with the chosen Express module structure.

### Users

- `GET /api/users/me`
- `PATCH /api/users/me`
- `GET /api/users` --- admin only; supports status filter and
  pagination
- `PATCH /api/users/:id/status` --- admin only
- `PATCH /api/users/:id/role` --- admin only
- `GET /api/donors/search` --- public search using blood group,
  district, and upazila

### Donation requests

- `POST /api/donation-requests`
- `GET /api/donation-requests/public` --- pending requests only
- `GET /api/donation-requests/mine`
- `GET /api/donation-requests/all` --- volunteer/admin
- `GET /api/donation-requests/:id`
- `PATCH /api/donation-requests/:id`
- `DELETE /api/donation-requests/:id`
- `POST /api/donation-requests/:id/claim`
- `PATCH /api/donation-requests/:id/status`

### Funding

- `GET /api/funding`
- `POST /api/funding/checkout`
- `POST /api/funding/webhook` --- provider-specific signature
  verification
- `GET /api/funding/summary` --- admin/volunteer dashboard

### Dashboard

- `GET /api/dashboard/admin-stats`
- `GET /api/dashboard/volunteer-stats`
- `GET /api/dashboard/donor-summary`

### Chatbot

- `POST /api/chatbot/message`

### Contact

- `POST /api/contact`

Apply authentication and role middleware to protected endpoints. Use
consistent response shapes, HTTP status codes, validation, and
centralized error handling.

## 17. Recommended frontend routes

Route Access

---

`/` Public
`/login` Public
`/register` Public
`/donation-requests` Public
`/donation-requests/[id]` Authenticated
`/search-donors` Public
`/funding` Authenticated
`/dashboard` Authenticated; role-specific home
`/dashboard/profile` Authenticated
`/dashboard/create-donation-request` Active authenticated user
`/dashboard/my-donation-requests` Donor
`/dashboard/all-users` Admin
`/dashboard/all-blood-donation-request` Admin, Volunteer
`/dashboard/donation-requests/[id]/edit` Owner or Admin

Route guards improve user experience, but server-side API authorization
remains mandatory.

## 18. Development phases and completion checklist

### Phase 1 --- Foundation

- [ ] Create client and server repositories/projects.
- [ ] Configure TypeScript, linting, formatting, and environment
      variables.
- [ ] Set up MongoDB connection.
- [ ] Configure Better Auth and MongoDB adapter.
- [ ] Implement JWT verification and role middleware.
- [ ] Create modular Express structure and centralized error handling.

### Phase 2 --- Core user experience

- [ ] Build public layout, home page, navbar, and footer.
- [ ] Build registration and login.
- [ ] Implement ImageBB avatar upload.
- [ ] Load district/upazila data and dependent selectors.
- [ ] Build profile view/edit workflow.
- [ ] Implement role-specific dashboard shell and responsive sidebar.

### Phase 3 --- Donation workflows

- [ ] Create donation request form.
- [ ] Implement donor dashboard recent requests.
- [ ] Implement My Donation Requests table, filters, and pagination.
- [ ] Implement edit/delete with confirmation.
- [ ] Implement public pending-request listing.
- [ ] Implement private request details and donor claim flow.
- [ ] Implement valid status transitions and concurrency protection.

### Phase 4 --- Admin and volunteer

- [ ] Implement admin statistics.
- [ ] Implement all-users table and filters.
- [ ] Implement block/unblock actions.
- [ ] Implement role promotion actions.
- [ ] Implement admin all-request management.
- [ ] Implement volunteer all-request view and status-only permission.

### Phase 5 --- Search, funding, and AI

- [ ] Implement donor search.
- [ ] Implement funding records and payment checkout.
- [ ] Verify payments server-side and persist confirmed funding.
- [ ] Show funding totals in admin and volunteer dashboards.
- [ ] Implement AI chatbot and medical-safety disclaimer.

### Phase 6 --- Polish and delivery

- [ ] Add responsive states and consistent UI.
- [ ] Add charts/graphs.
- [ ] Test all role permissions and blocked-user restrictions.
- [ ] Test authentication persistence on route refresh.
- [ ] Test production CORS, deep links, and API availability.
- [ ] Add README with project name, purpose, live URL, key features,
      and npm packages.
- [ ] Verify frontend has at least 20 meaningful commits.
- [ ] Verify backend has at least 12 meaningful commits.
- [ ] Deploy and test the live application.
- [ ] Prepare submission details: admin email, admin password,
      frontend URL, client repository, server repository.

## 19. Optional tasks

Choose optional tasks after the core requirements work: - \[ \] Add
animations using Framer Motion or AOS. - \[ \] Allow donor-search
results to be downloaded as PDF. - \[ \] Add daily, weekly, and monthly
donation-request charts to the admin dashboard.

## 20. Decisions to confirm before implementation

1.  **Payment provider:** Stripe or SSLCommerz? For a Bangladesh-focused
    assignment, assess SSLCommerz setup and test credentials before
    committing to it.
2.  **AI provider:** Which model/API will power the chatbot, and what
    usage limits are appropriate?
3.  **Volunteer status transitions:** Can volunteers move requests
    through every valid status transition, or only selected transitions?
4.  **Blocked account behavior:** Should blocked users be prevented from
    logging in, or may they log in but be restricted from creating
    requests and other actions?
5.  **Funding visibility:** The brief calls the funding page private but
    does not specify whether all authenticated roles can see all
    contributors and amounts. Confirm the intended visibility.
6.  **Request editing rules:** The brief does not clearly restrict
    editing by request status. Define whether only pending requests can
    be edited, or whether in-progress requests can also be edited.
7.  **Donation completion authority:** The donor dashboard describes the
    request owner using Done/Cancel actions, while the volunteer section
    permits status updates. Define the exact allowed actors and
    transitions in one shared backend policy.

## 21. Source notes and interpretation

- The requirements above are based on the uploaded assignment brief.
- The REST endpoints, proposed schemas, indexes, security hardening,
  and phased plan are implementation recommendations; they are not
  prescribed verbatim by the assignment.
- The brief's final page contains a stray reference to a "Polling and
  Survey application." This conflicts with the title and the detailed
  Blood Donation Application requirements and is treated as a template
  artifact.
- The assignment explicitly says email verification, forgot/reset
  password, and social login are not required for the examiner.
- The assignment asks for at least 20 meaningful client-side commits
  and 12 meaningful server-side commits, plus a README and
  production-ready deployment.

## 22. Confirmed project decisions

The following choices have been confirmed for the initial implementation:

- **Brand:** LifeDrop
- **Tagline:** Every Drop Can Save a Life.
- **Frontend language:** TypeScript
- **UI library:** Shadcn UI
- **Payment gateway:** SSLCommerz
- **AI integration:** OpenAI API
- **Frontend framework:** Next.js App Router
- **Backend framework:** Express.js with TypeScript
- **Database:** MongoDB
- **Authentication:** Better Auth with MongoDB adapter and JWT-based API verification

These decisions establish the initial implementation direction. Exact package versions, provider configuration, environment variable names, and deployment settings should be finalized during setup.
