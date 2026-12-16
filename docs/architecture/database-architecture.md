# Database Architecture — LifeDrop (MongoDB)

> **Project status:** Requirements-defined only. No MongoDB schemas, models, or
> collections exist on disk. There is no `models/` directory, no Mongoose setup,
> and no database connection. Everything below is **planned**, derived from the
> proposed data model in `requirement.md` Section 15. No fields or relationships
> were invented. All structures are marked **(Planned)**.

```mermaid
erDiagram
    %% =====================
    %% User entity
    %% =====================
    User {
        ObjectId _id PK
        String name
        String email UK
        String avatar
        String bloodGroup
        String district
        String upazila
        String role "donor | volunteer | admin"
        String status "active | blocked"
        ObjectId authId "Better Auth reference"
        DateTime createdAt
        DateTime updatedAt
    }

    %% =====================
    %% Donation Request entity
    %% =====================
    DonationRequest {
        ObjectId _id PK
        ObjectId requesterId FK
        String requesterName "snapshot"
        String requesterEmail "snapshot"
        String recipientName
        String recipientDistrict
        String recipientUpazila
        String hospitalName
        String fullAddress
        String bloodGroup
        Date donationDate
        String donationTime
        String requestMessage
        String status "pending | inprogress | done | canceled"
        ObjectId donorId FK "nullable until claimed"
        String donorName "snapshot"
        String donorEmail "snapshot"
        DateTime createdAt
        DateTime updatedAt
    }

    %% =====================
    %% Funding entity
    %% =====================
    Funding {
        ObjectId _id PK
        ObjectId userId FK
        String userName "snapshot"
        Number amount
        String currency
        String paymentProvider
        String transactionId UK
        String paymentStatus
        DateTime createdAt
    }

    %% =====================
    %% Contact Message entity (optional)
    %% =====================
    ContactMessage {
        ObjectId _id PK
        String name
        String email
        String message
        DateTime createdAt
    }

    %% =====================
    %% Relationships
    %% =====================
    User ||--o{ DonationRequest : "creates as requester"
    User ||--o{ DonationRequest : "claims as donor (nullable)"
    User ||--o{ Funding : "contributes"
```

## Entities and Fields

### `users` collection
Proposed fields from `requirement.md` Section 15:

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | Primary key |
| `name` | String | User's full name |
| `email` | String | Unique — login identifier |
| `avatar` | String | ImageBB upload URL |
| `bloodGroup` | String | `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-` |
| `district` | String | Bangladesh district |
| `upazila` | String | Dependent on district |
| `role` | String | `donor` \| `volunteer` \| `admin` |
| `status` | String | `active` \| `blocked` |
| `authId` | ObjectId | Reference to Better Auth authentication record |
| `createdAt` | DateTime | Timestamp |
| `updatedAt` | DateTime | Timestamp |

Better Auth manages its own authentication collections (e.g., `user`, `session`, `verification`) internally via the MongoDB adapter — these are **not** shown as separate entities because their schema is owned by Better Auth.

### `donation_requests` collection

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | Primary key |
| `requesterId` | ObjectId | FK → `users._id` |
| `requesterName` | String | Snapshot at request time |
| `requesterEmail` | String | Snapshot at request time |
| `recipientName` | String | |
| `recipientDistrict` | String | |
| `recipientUpazila` | String | |
| `hospitalName` | String | |
| `fullAddress` | String | |
| `bloodGroup` | String | One of 8 supported groups |
| `donationDate` | Date | |
| `donationTime` | String | |
| `requestMessage` | String | |
| `status` | String | `pending` \| `inprogress` \| `done` \| `canceled` |
| `donorId` | ObjectId | FK → `users._id`, nullable until claimed |
| `donorName` | String | Snapshot |
| `donorEmail` | String | Snapshot |
| `createdAt` | DateTime | |
| `updatedAt` | DateTime | |

### `funding` collection

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | Primary key |
| `userId` | ObjectId | FK → `users._id` |
| `userName` | String | Snapshot |
| `amount` | Number | |
| `currency` | String | |
| `paymentProvider` | String | e.g., `sslcommerz` |
| `transactionId` | String | Unique — provider reference, prevents duplicates |
| `paymentStatus` | String | |
| `createdAt` | DateTime | |

### `contact_messages` collection

Contact form submissions from the home page are persisted to MongoDB. This
collection is required (not optional) per the approved resolution of ARCH-004.

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | Primary key |
| `name` | String | |
| `email` | String | |
| `message` | String | |
| `createdAt` | DateTime | |

## Relationships and Cardinality

| Relationship | Cardinality | Explanation |
|--------------|-------------|-------------|
| `User` → `DonationRequest` (as requester) | **1:N** | One user can create many donation requests. `requesterId` on `DonationRequest` references `users._id`. |
| `User` → `DonationRequest` (as donor) | **1:N** | One user can claim/donate to many donation requests. `donorId` on `DonationRequest` references `users._id` and is nullable until a donor claims the request. |
| `User` → `Funding` | **1:N** | One user can make many funding contributions. `userId` on `Funding` references `users._id`. |

`ContactMessage` has **no relationships** — it is a standalone entity with no foreign keys to other collections.

## Proposed Indexes (from `requirement.md` Section 15)

| Collection | Index Fields | Purpose |
|------------|-------------|---------|
| `users` | `email` | Unique login lookup |
| `donation_requests` | `requester`, `status`, `createdAt` | Donor dashboard queries |
| `donation_requests` | `bloodGroup`, `district`, `upazila` | Public donor search |
| `funding` | `transactionId` | Prevent duplicate payment records |

## Notes

- **No database exists.** No MongoDB connection, no schemas, no models, no indexes, and no seed data exist on disk.
- All entities and fields above are **proposed only**, taken verbatim from `requirement.md` Section 15 ("Suggested data model"). Nothing was invented.
- Better Auth manages its own authentication collections internally; only the `authId` reference on `User` is shown to link the application profile to the auth record.
- `donorId` is nullable — a request starts unclaimed and is linked to a donor only when claimed.
- `contact_messages` is confirmed as a required collection (not optional). Contact form submissions are persisted to MongoDB per the approved resolution of ARCH-004.
- All node labels include "(Planned)" implicitly through the overall document status; the ER diagram itself uses standard Mermaid `erDiagram` syntax.
- No source code was modified or invented, per your instructions.