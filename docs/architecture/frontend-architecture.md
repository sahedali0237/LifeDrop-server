# Frontend Architecture — LifeDrop

> **Project status:** Requirements-defined only. No frontend source code exists on disk.
> There is no `app/` directory, no `package.json`, no components, no hooks, and no
> TypeScript configuration. Everything below is **planned**, derived from the
> routes and structure proposed in `requirement.md`. No files were invented or
> created as part of this diagram.

```mermaid
flowchart TD
    %% =====================
    %% Entry / Router
    %% =====================
    subgraph AppRouter [Next.js App Router — Planned]
        direction TB
        RootLayout[root/layout.tsx<br/>Root layout — HTML, fonts, metadata]
        Providers[providers.tsx<br/>Context providers wrapper]
        Middleware[middleware.ts<br/>Route guards & auth redirect]
        NotFound[app/not-found.tsx<br/>404 page]
        Loading[app/loading.tsx<br/>Loading UI]
    end

    %% =====================
    %% Public Pages
    %% =====================
    subgraph Public [Public Pages — Planned]
        direction TB
        Home[app/page.tsx<br/>Home — hero, contact, search donors]
        PublicReqs[app/donation-requests/page.tsx<br/>Pending requests listing]
        SearchDonors[app/search-donors/page.tsx<br/>Donor search by blood/district/upazila]
        ReqDetail[app/donation-requests/[id]/page.tsx<br/>Request details + claim donor]
    end

    %% =====================
    %% Authentication Pages
    %% =====================
    subgraph AuthPages [Authentication Pages — Planned]
        direction TB
        Login[app/login/page.tsx<br/>Email + password login]
        Register[app/register/page.tsx<br/>Registration — avatar, blood group, district/upazila]
    end

    %% =====================
    %% Dashboard Layouts
    %% =====================
    subgraph DashboardLayout [Dashboard Layouts — Planned]
        direction TB
        DashLayout[app/dashboard/layout.tsx<br/>Dashboard shell — sidebar + user profile area]
        DashHome[app/dashboard/page.tsx<br/>Role-specific home — Donor / Volunteer / Admin]
        DashProfile[app/dashboard/profile/page.tsx<br/>View & edit own profile]
        CreateReq[app/dashboard/create-donation-request/page.tsx<br/>Create donation request]
        MyReqs[app/dashboard/my-donation-requests/page.tsx<br/>Own requests — filters & pagination]
        EditReq[app/dashboard/donation-requests/[id]/edit/page.tsx<br/>Edit request — owner or admin]
        AdminUsers[app/dashboard/all-users/page.tsx<br/>All users — Admin only]
        AdminReqs[app/dashboard/all-blood-donation-request/page.tsx<br/>All requests — Admin & Volunteer]
    end

    %% =====================
    %% Funding Page
    %% =====================
    subgraph FundingPage [Funding Page — Planned]
        direction TB
        Funding[app/funding/page.tsx<br/>Funding records + Give Fund button]
    end

    %% =====================
    %% Shared Components
    %% =====================
    subgraph SharedComponents [Shared Components — Planned]
        direction TB
        Navbar[components/navbar.tsx<br/>Public navbar — login/register links]
        Footer[components/footer.tsx<br/>Site footer]
        Sidebar[components/dashboard/sidebar.tsx<br/>Dashboard sidebar navigation]
        DashboardHeader[components/dashboard/header.tsx<br/>Dashboard top header + user area]
        RequestCard[components/request-card.tsx<br/>Donation request card]
        UserTable[components/user-table.tsx<br/>Users table for admin]
        StatsCard[components/stats-card.tsx<br/>Statistic cards for dashboards]
        ContactForm[components/contact-form.tsx<br/>Contact form submission]
    end

    %% =====================
    %% UI Components (Shadcn)
    %% =====================
    subgraph UIComponents [UI Components — Shadcn UI — Planned]
        direction TB
        Button[components/ui/button.tsx]
        Input[components/ui/input.tsx]
        Card[components/ui/card.tsx]
        Dialog[components/ui/dialog.tsx]
        Select[components/ui/select.tsx]
        Table[components/ui/table.tsx]
        Badge[components/ui/badge.tsx]
        Avatar[components/ui/avatar.tsx]
        Form[components/ui/form.tsx]
        Toast[components/ui/toast.tsx]
    end

    %% =====================
    %% Hooks
    %% =====================
    subgraph Hooks [Custom Hooks — Planned]
        direction TB
        UseAuth[hooks/use-auth.ts<br/>Auth state & session]
        UseApi[hooks/use-api.ts<br/>API request wrapper]
        UseDonors[hooks/use-donors.ts<br/>Donor search logic]
        UseRequests[hooks/use-requests.ts<br/>Request CRUD logic]
        UseFunding[hooks/use-funding.ts<br/>Funding logic]
        UseTheme[hooks/use-theme.ts<br/>Dark/light mode toggle]
    end

    %% =====================
    %% Context Providers
    %% =====================
    subgraph ContextProviders [Context Providers — Planned]
        direction TB
        AuthProvider[context/AuthProvider.tsx<br/>Better Auth session context]
        ThemeProvider[context/ThemeProvider.tsx<br/>Dark/light mode context]
    end

    %% =====================
    %% API Service Layer
    %% =====================
    subgraph ApiService [API Service Layer — Planned]
        direction TB
        ApiClient[lib/api.ts<br/>Axios / fetch client with auth header]
        UserApi[lib/api/users.ts<br/>users/me, users, status, role]
        RequestApi[lib/api/requests.ts<br/>CRUD, claim, status]
        FundingApi[lib/api/funding.ts<br/>checkout, webhook, summary]
        ChatApi[lib/api/chatbot.ts<br/>message proxy]
        ContactApi[lib/api/contact.ts<br/>contact form]
    end

    %% =====================
    %% Auth Client
    %% =====================
    subgraph AuthClient [Auth Client — Planned]
        direction TB
        AuthLib[lib/auth.ts<br/>Better Auth client]
        SignIn[lib/auth/sign-in.ts<br/>Sign-in flow]
        SignUp[lib/auth/sign-up.ts<br/>Sign-up flow]
    end

    %% =====================
    %% Type Definitions
    %% =====================
    subgraph Types [Type Definitions — Planned]
        direction TB
        TypesUser[types/user.ts<br/>User, Role, Status]
        TypesRequest[types/request.ts<br/>DonationRequest, status enum]
        TypesFunding[types/funding.ts<br/>Funding record]
        TypesApi[types/api.ts<br/>API response shapes]
    end

    %% =====================
    %% Form Validation
    %% =====================
    subgraph FormValidation [Form Validation — Planned]
        direction TB
        RegisterSchema[lib/validations/register.schema.ts<br/>Zod — register]
        LoginSchema[lib/validations/login.schema.ts<br/>Zod — login]
        RequestSchema[lib/validations/request.schema.ts<br/>Zod — donation request]
        ProfileSchema[lib/validations/profile.schema.ts<br/>Zod — profile update]
    end

    %% =====================
    %% Theme Provider
    %% =====================
    subgraph Theme [Theme — Dark/Light Mode — Planned]
        direction TB
        ThemeCss[app/globals.css<br/>Tailwind CSS + theme variables]
        ThemeToggle[components/theme-toggle.tsx<br/>Dark/light mode switch]
    end

    %% =====================
    %% Data Flow
    %% =====================

    %% Router -> Pages
    RootLayout --> Providers
    Providers --> Middleware
    Middleware -->|Protects private routes| DashLayout
    Middleware -->|Redirects unauth| Login
    Middleware -->|Redirects unauth| Register
    RootLayout --> Home
    RootLayout --> PublicReqs
    RootLayout --> SearchDonors
    RootLayout --> ReqDetail
    RootLayout --> Login
    RootLayout --> Register
    RootLayout --> Funding

    %% Dashboard layout -> role pages
    DashLayout --> DashHome
    DashLayout --> DashProfile
    DashLayout --> CreateReq
    DashLayout --> MyReqs
    DashLayout --> EditReq
    DashLayout --> AdminUsers
    DashLayout --> AdminReqs
    DashLayout --> Funding

    %% Pages -> Shared Components
    Home --> Navbar
    Home --> Footer
    PublicReqs --> Navbar
    SearchDonors --> Navbar
    Login --> Navbar
    Register --> Navbar
    DashLayout --> Sidebar
    DashLayout --> DashboardHeader
    DashHome --> StatsCard
    MyReqs --> RequestCard
    AdminUsers --> UserTable
    AdminReqs --> RequestCard
    Funding --> RequestCard

    %% Components -> UI Components
    Navbar --> Button
    Sidebar --> Button
    RequestCard --> Card
    RequestCard --> Badge
    UserTable --> Table
    StatsCard --> Card
    ContactForm --> Input
    ContactForm --> Button

    %% Pages -> Hooks
    Home --> UseAuth
    Login --> UseAuth
    Register --> UseAuth
    DashProfile --> UseAuth
    CreateReq --> UseRequests
    MyReqs --> UseRequests
    SearchDonors --> UseDonors
    Funding --> UseFunding
    DashHome --> UseTheme

    %% Hooks -> Context Providers
    UseAuth --> AuthProvider
    UseTheme --> ThemeProvider

    %% Hooks -> API Service Layer
    UseAuth --> ApiClient
    UseRequests --> ApiClient
    UseDonors --> ApiClient
    UseFunding --> ApiClient

    %% API Service Layer -> Auth Client
    ApiClient --> AuthLib

    %% API Service Layer -> Backend (Express)
    ApiClient -->|HTTP REST calls| ExpressBackend[(Express.js Backend API<br/>Planned)]

    %% Type Definitions -> API & Forms
    TypesUser --> UserApi
    TypesRequest --> RequestApi
    TypesFunding --> FundingApi
    RegisterSchema --> TypesUser
    LoginSchema --> TypesUser
    RequestSchema --> TypesRequest
    ProfileSchema --> TypesUser

    %% Theme
    ThemeCss --> ThemeToggle
    ThemeToggle --> UseTheme

    %% =====================
    %% Styling
    %% =====================
    classDef planned fill:#f9f,stroke:#333,stroke-dasharray: 5 5;
    classDef active fill:#e1f5e1,stroke:#333;
    class AppRouter,Public,AuthPages,DashboardLayout,FundingPage,SharedComponents,UIComponents,Hooks,ContextProviders,ApiService,AuthClient,Types,FormValidation,Theme planned;
```

## Notes

- **No frontend code exists.** The `app/`, `components/`, `hooks/`, `context/`, `lib/`, `types/`, and `context/` directories shown above are **proposed only**, based on the routes and structure described in `requirement.md`. None of these files exist on disk.
- **All nodes are marked `(Planned)`** and styled with dashed borders to make the unimplemented status visually clear.
- **Communication with backend** is shown via `lib/api.ts` → `Express.js Backend API`, representing the REST API calls the frontend would make once the backend is built.
- No source code was modified or invented, per your instructions.