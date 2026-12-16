# System Architecture — LifeDrop

> **Project status:** Requirements-defined only. No application source code exists yet.
> All components below are **planned** and marked accordingly.

```mermaid
flowchart TD
    %% =====================
    %% External Users / Roles
    %% =====================
    subgraph Users [Users / Roles]
        Admin[Admin<br/>Promoted by admin]
        Donor[Donor<br/>Default role on registration]
        Volunteer[Volunteer<br/>Promoted from Donor]
    end

    %% =====================
    %% Frontend Subgraph
    %% =====================
    subgraph Frontend [Next.js App Router — Frontend (Planned)]
        direction TB
        Public[Public Pages<br/>/, /login, /register, /donation-requests, /search-donors]
        Dash[Dashboard Shell<br/>Sidebar layout, role-based home]
        Profile[Profile Page<br/>/dashboard/profile — view & edit own]
        CreateReq[Create Donation Request<br/>/dashboard/create-donation-request]
        MyReq[My Donation Requests<br/>/dashboard/my-donation-requests]
        AllUsers[All Users<br/>/dashboard/all-users — Admin only]
        AllReq[All Donation Requests<br/>/dashboard/all-blood-donation-request — Admin & Volunteer]
        Funding[Funding Page<br/>/funding — Give Fund]
        Chatbot[AI Chatbot UI<br/>Blood donation Q&A]
        AuthGuard[Auth Guard / Route Protection<br/>Middleware for private routes]
    end

    %% =====================
    %% Authentication Layer
    %% =====================
    subgraph Auth [Authentication — Better Auth + MongoDB Adapter (Planned)]
        direction TB
        BetterAuth[Better Auth<br/>Registration, login, session]
        JWT[JWT Verification Middleware<br/>Verify token on protected API calls]
        Session[User Session<br/>Identity persisted across refresh]
    end

    %% =====================
    %% Backend Subgraph
    %% =====================
    subgraph Backend [Express.js Backend — Modular Architecture (Planned)]
        direction TB
        Router[Express Router<br/>REST API routes]
        UserCtrl[User Controller<br/>Me, profile, all-users, status, role]
        ReqCtrl[Donation Request Controller<br/>CRUD, claim, status transitions]
        FundCtrl[Funding Controller<br/>Checkout, webhook, summary]
        ChatCtrl[Chatbot Controller<br/>Message proxy to OpenAI]
        ContactCtrl[Contact Controller<br/>Contact form submissions]
        RoleAuth[Role-Based Authorization Middleware<br/>Admin / Volunteer / Donor guards]
        ErrorHandler[Centralized Error Handler<br/>Consistent responses, no secret leakage]
        Validator[Input Validation<br/>Zod / schema validation on server]
    end

    %% =====================
    %% Database Subgraph
    %% =====================
    subgraph Database [MongoDB Database (Planned)]
        direction TB
        UsersColl[(users<br/>Better Auth + profile fields)]
        ReqColl[(donation_requests<br/>pending \| inprogress \| done \| canceled)]
        FundColl[(funding<br/>transactions & summary)]
        ContactColl[(contact_messages<br/>optional)]
    end

    %% =====================
    %% External Services Subgraph
    %% =====================
    subgraph External [External Services (Planned)]
        direction TB
        ImageBB[ImageBB<br/>Avatar image upload]
        SSLCommerz[SSLCommerz<br/>Payment checkout & webhook]
        OpenAI[OpenAI API<br/>Chatbot responses]
    end

    %% =====================
    %% User -> Frontend
    %% =====================
    Admin -->|Accesses role-specific pages| Dash
    Donor -->|Accesses role-specific pages| Dash
    Volunteer -->|Accesses role-specific pages| Dash

    %% =====================
    %% Frontend -> Auth / Backend
    %% =====================
    Public -->|Register / Login| BetterAuth
    AuthGuard -->|Protects private routes| JWT
    Dash -->|API requests| Router
    Profile -->|GET / PATCH /api/users/me| Router
    CreateReq -->|POST /api/donation-requests| Router
    MyReq -->|GET /api/donation-requests/mine| Router
    AllUsers -->|GET /api/users — Admin| Router
    AllReq -->|GET /api/donation-requests/all — Volunteer/Admin| Router
    Funding -->|POST /api/funding/checkout| Router
    Chatbot -->|POST /api/chatbot/message| Router

    %% =====================
    %% Auth flow
    %% =====================
    BetterAuth -->|Issues JWT session| Session
    Session -->|Stored client-side;| JWT
    JWT -->|Verifies on every protected call| Router

    %% =====================
    %% Backend middleware chain
    %% =====================
    Router -->|1. JWT Verification| JWT
    Router -->|2. Role-Based Authorization| RoleAuth
    Router -->|3. Input Validation| Validator
    Router -->|4. Route Controllers| UserCtrl
    Router -->|4. Route Controllers| ReqCtrl
    Router -->|4. Route Controllers| FundCtrl
    Router -->|4. Route Controllers| ChatCtrl
    Router -->|4. Route Controllers| ContactCtrl
    Router -->|5. Centralized Error Handling| ErrorHandler

    %% =====================
    %% Backend -> Database
    %% =====================
    UserCtrl -->|Read/Write| UsersColl
    ReqCtrl -->|Read/Write| ReqColl
    FundCtrl -->|Read/Write| FundColl
    ContactCtrl -->|Read/Write| ContactColl

    %% =====================
    %% Backend -> External Services
    %% =====================
    Profile -->|Avatar upload via ImageBB| ImageBB
    FundCtrl -->|Create checkout session| SSLCommerz
    SSLCommerz -->|Server-side webhook verification| FundCtrl
    ChatCtrl -->|Proxy AI requests| OpenAI

    %% =====================
    %% Styling
    %% =====================
    classDef planned fill:#f9f,stroke:#333,stroke-dasharray: 5 5;
    classDef active fill:#e1f5e1,stroke:#333;
    class Admin,Donor,Volunteer active;
    class Frontend,Auth,Backend,Database,External planned;
```