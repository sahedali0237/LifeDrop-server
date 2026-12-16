# Backend Architecture — LifeDrop

> **Project status:** Requirements-defined only. No backend source code exists on disk.
> There is no `server.ts`, `app.ts`, `routes/`, `controllers/`, `services/`,
> `middleware/`, `config/`, `models/`, or `utils/` directory. Everything below is
> **planned**, derived from the API surface and modular structure proposed in
> `requirement.md`. No files were invented or created as part of this diagram.

```mermaid
flowchart TD
    %% =====================
    %% Entry Point & App
    %% =====================
    subgraph Entry [Entry Point — Planned]
        direction TB
        Server[server.ts<br/>Node/Express server entry point — port, DB connect, start listen]
        App[app.ts<br/>Express application instance — middleware registration, route mounting]
    end

    %% =====================
    %% Configuration
    %% =====================
    subgraph Config [Configuration — Planned]
        direction TB
        Env[config/env.ts<br/>Environment variables — MongoDB URI, Auth secret, SSLCommerz keys, OpenAI key, ImageBB key]
        DBConfig[config/db.ts<br/>MongoDB connection — mongoose / native driver]
        AuthConfig[config/auth.ts<br/>Better Auth configuration — MongoDB adapter, JWT]
    end

    %% =====================
    %% Middleware
    %% =====================
    subgraph Middleware [Middleware — Planned]
        direction TB
        AuthMiddleware[middleware/auth.ts<br/>JWT verification — extract user identity from token]
        RoleMiddleware[middleware/rbac.ts<br/>Role-based authorization — Admin / Volunteer / Donor guards]
        ValidationMiddleware[middleware/validate.ts<br/>Request validation — Zod schemas]
        ErrorMiddleware[middleware/error.ts<br/>Centralized error handling — consistent responses, no secret leakage]
        CorsMiddleware[middleware/cors.ts<br/>CORS configuration — production frontend origin]
    end

    %% =====================
    %% Routes
    %% =====================
    subgraph Routes [Routes — Planned]
        direction TB
        UserRoutes[routes/users.ts<br/>GET /api/users/me, PATCH /api/users/me, GET /api/users, PATCH /api/users/:id/status, PATCH /api/users/:id/role]
        AuthRoutes[routes/auth.ts<br/>POST /api/register, POST /api/login — provided natively by Better Auth via MongoDB adapter]
        RequestRoutes[routes/donation-requests.ts<br/>POST /api/donation-requests, GET /api/donation-requests/public, GET /api/donation-requests/mine, GET /api/donation-requests/all, GET /api/donation-requests/:id, PATCH /api/donation-requests/:id, DELETE /api/donation-requests/:id, POST /api/donation-requests/:id/claim, PATCH /api/donation-requests/:id/status]
        FundingRoutes[routes/funding.ts<br/>GET /api/funding, POST /api/funding/checkout, POST /api/funding/webhook, GET /api/funding/summary]
        DashboardRoutes[routes/dashboard.ts<br/>GET /api/dashboard/admin-stats, GET /api/dashboard/volunteer-stats, GET /api/dashboard/donor-summary]
        ChatbotRoutes[routes/chatbot.ts<br/>POST /api/chatbot/message]
        ContactRoutes[routes/contact.ts<br/>POST /api/contact]
    end

    %% =====================
    %% Controllers
    %% =====================
    subgraph Controllers [Controllers — Planned]
        direction TB
        UserCtrl[controllers/users.controller.ts<br/>User & profile operations]
        RequestCtrl[controllers/donation-requests.controller.ts<br/>Donation request CRUD, claim, status transitions]
        FundingCtrl[controllers/funding.controller.ts<br/>Funding checkout, webhook, summary]
        DashboardCtrl[controllers/dashboard.controller.ts<br/>Admin, volunteer, donor statistics]
        ChatbotCtrl[controllers/chatbot.controller.ts<br/>Chatbot message proxy]
        ContactCtrl[controllers/contact.controller.ts<br/>Contact form submission]
    end

    %% =====================
    %% Services
    %% =====================
    subgraph Services [Services — Business Logic — Planned]
        direction TB
        UserService[services/user.service.ts<br/>User business logic — profile, block/unblock, role promotion]
        RequestService[services/request.service.ts<br/>Request business logic — create, claim, status transition policy]
        FundingService[services/funding.service.ts<br/>Funding business logic — checkout session, webhook verification, record persistence]
        DashboardService[services/dashboard.service.ts<br/>Statistics aggregation — admin, volunteer, donor]
        ChatbotService[services/chatbot.service.ts<br/>Chatbot logic — OpenAI API proxy, medical disclaimer]
        ContactService[services/contact.service.ts<br/>Contact form business logic]
        ImageBBService[services/imagebb.service.ts<br/>Avatar upload to ImageBB]
        SSLCommerzService[services/sslcommerz.service.ts<br/>SSLCommerz checkout session & webhook verification]
        OpenAIService[services/openai.service.ts<br/>OpenAI API client — chatbot responses]
    end

    %% =====================
    %% Database / Repositories
    %% =====================
    subgraph Database [MongoDB Database — Planned]
        direction TB
        UsersModel[models/user.model.ts<br/>users collection — Better Auth + profile fields]
        RequestModel[models/donation-request.model.ts<br/>donation_requests collection — pending \| inprogress \| done \| canceled]
        FundingModel[models/funding.model.ts<br/>funding collection — transactions & summary]
        ContactModel[models/contact.model.ts<br/>contact_messages collection — optional]
    end

    %% =====================
    %% Utilities
    %% =====================
    subgraph Utils [Utilities — Planned]
        direction TB
        ApiResponse[utils/api-response.ts<br/>Standardized API response shape]
        AsyncHandler[utils/async-handler.ts<br/>Async route handler wrapper]
        AppError[utils/app-error.ts<br/>Custom application error class]
        Constants[utils/constants.ts<br/>Status enums, role enums, blood groups]
    end

    %% =====================
    %% Request Flow
    %% =====================
    Client[Client<br/>Next.js Frontend / API Consumer]

    %% Entry -> Config -> Middleware -> Routes
    Server --> App
    App --> Env
    App --> DBConfig
    App --> AuthConfig
    App --> CorsMiddleware
    App --> AuthMiddleware
    App --> RoleMiddleware
    App --> ValidationMiddleware
    App --> AuthRoutes
    App --> UserRoutes
    App --> RequestRoutes
    App --> FundingRoutes
    App --> DashboardRoutes
    App --> ChatbotRoutes
    App --> ContactRoutes
    App --> ErrorMiddleware

    %% Routes -> Controllers
    AuthRoutes -.->|Handled natively by Better Auth| AuthRoutes
    UserRoutes --> UserCtrl
    RequestRoutes --> RequestCtrl
    FundingRoutes --> FundingCtrl
    DashboardRoutes --> DashboardCtrl
    ChatbotRoutes --> ChatbotCtrl
    ContactRoutes --> ContactCtrl

    %% Controllers -> Services
    UserCtrl --> UserService
    RequestCtrl --> RequestService
    FundingCtrl --> FundingService
    DashboardCtrl --> DashboardService
    ChatbotCtrl --> ChatbotService
    ContactCtrl --> ContactService

    %% Services -> External Services
    UserService --> ImageBBService
    FundingService --> SSLCommerzService
    ChatbotService --> OpenAIService

    %% Services -> Database
    UserService --> UsersModel
    RequestService --> RequestModel
    FundingService --> FundingModel
    ContactService --> ContactModel
    DashboardService --> UsersModel
    DashboardService --> RequestModel
    DashboardService --> FundingModel

    %% Database <-> External
    ImageBBService -->|Upload avatar| ImageBB[(ImageBB<br/>External Service)]
    SSLCommerzService -->|Checkout & Webhook| SSLCommerz[(SSLCommerz<br/>External Service)]
    OpenAIService -->|Chat completions| OpenAI[(OpenAI API<br/>External Service)]

    %% Services -> Utils
    UserService --> ApiResponse
    RequestService --> ApiResponse
    FundingService --> ApiResponse
    DashboardService --> ApiResponse
    ChatbotService --> ApiResponse
    ContactService --> ApiResponse

    %% Middleware cross-cutting
    AuthMiddleware -->|Verify JWT| AuthConfig
    RoleMiddleware -->|Check role| AuthMiddleware
    ValidationMiddleware -->|Zod schema| UserRoutes

    %% Response flow
    UserService -->|Response| UserCtrl
    RequestService -->|Response| RequestCtrl
    FundingService -->|Response| FundingCtrl
    DashboardService -->|Response| DashboardCtrl
    ChatbotService -->|Response| ChatbotCtrl
    ContactService -->|Response| ContactCtrl

    UserCtrl -->|JSON Response| App
    RequestCtrl -->|JSON Response| App
    FundingCtrl -->|JSON Response| App
    DashboardCtrl -->|JSON Response| App
    ChatbotCtrl -->|JSON Response| App
    ContactCtrl -->|JSON Response| App

    App -->|HTTP Response| Client

    %% =====================
    %% Styling
    %% =====================
    classDef planned fill:#f9f,stroke:#333,stroke-dasharray: 5 5;
    classDef active fill:#e1f5e1,stroke:#333;
    class Client active;
    class Entry,Config,Middleware,Routes,Controllers,Services,Database,Utils planned;
```

## Request Flow

```
Client Request
    ↓
server.ts → app.ts (Express app)
    ↓
CORS → JWT Auth Middleware → Role Middleware → Validation Middleware
    ↓
Route module (e.g., routes/donation-requests.ts)
    ↓
Controller (e.g., controllers/donation-requests.controller.ts)
    ↓
Service (e.g., services/request.service.ts)
    ↓
Database model / External service (ImageBB, SSLCommerz, OpenAI)
    ↓
Service → Controller → Express app → HTTP Response → Client
```

## Notes

- **No backend code exists.** All files and directories shown above (`server.ts`, `app.ts`, `routes/`, `controllers/`, `services/`, `models/`, `middleware/`, `config/`, `utils/`) are **proposed only**, based on the API surface described in `requirement.md`. None exist on disk.
- **All nodes are marked `(Planned)`** and styled with dashed borders to make the unimplemented status visually clear.
- **Modules included:** Users, Donation Requests, Funding, Dashboard Statistics, Chatbot, Contact Messages — exactly as listed in the requirements.
- **Auth routes:** `POST /api/register` and `POST /api/login` are provided natively by Better Auth via its MongoDB adapter. They are not custom Express route handlers and do not have custom controllers. See `AuthRoutes` in the Routes subgraph.
- **External service integrations shown:** ImageBB (avatar upload), SSLCommerz (payment checkout + webhook), OpenAI (chatbot).
- No source code was modified or invented, per your instructions.