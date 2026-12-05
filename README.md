# InStadium

InStadium is a cross-platform stadium discovery and fan-engagement platform built around three experiences:

- Mobile-first exploration of stadiums, sports, players, and upcoming matches
- Assisted discovery using search, geolocation, and QR-based deep links
- Content and operations support through backend APIs for discovery, QR, chat, auth, and client workflows

This README is architecture-first and flow-first. It gives a complete high-level view with enough technical baseline for production readiness, while leaving clear space for deeper technical appendices you can add later.

## 1) Product Vision (High Level)

### What the platform does

- Helps fans find stadiums quickly based on sport, city, and proximity
- Offers rich stadium detail pages with galleries, timelines, match windows, and nearby context
- Enables instant stadium access via QR scans and deep links
- Supports guided fan interaction through chat assistance, discovery flows, and QR operations
- Provides authentication-aware experiences for protected capabilities

### Who uses InStadium

- Sports fans and visitors
- Platform operations teams
- Platform operators and client-portal users
- Partner/client users through portal-facing endpoints

## 2) System Context Diagram

This diagram shows the platform boundary and its major external actors and services.
It explains where user interactions terminate and which external systems are used for identity, data, and enrichment.
Use this as the top-level reference before looking at internal architecture.

```mermaid
flowchart TB
      fan[Fan / Visitor]
      admin[Admin / Ops User]
      mobile[InStadium Mobile App\nExpo + React Native]
      backend[InStadium Backend API\nExpress + TypeScript]
      db[(Neon Postgres)]
      auth[Email + Password Auth]
      maps[Location Services]
      qr[QR Generation / Scan Flows]
      ai[AI Chat Services]

      fan --> mobile
      admin --> mobile

      mobile --> backend
      mobile --> auth
      mobile --> maps
      mobile --> qr

      backend --> db
      backend --> auth
      backend --> ai
      backend --> qr
```

## 3) Container Architecture

This view breaks the system into runtime containers: mobile client, API services, and data/integration layer.
It highlights the primary dependency direction and helps reason about ownership boundaries.
This is useful for release planning and component-level responsibility mapping.

```mermaid
flowchart LR
      subgraph Client Layer
         app[Expo Router App\nScreens + Components]
         chat[Floating Chatbot UI]
         authctx[Auth Provider Context]
      end

      subgraph API Layer
         server[Express Server]
         routes[Route Modules\nstadiums, sports, players, qr, chat, auth, debug, client-portal]
      end

      subgraph Data + Integrations
         prisma[Prisma Client]
         neon[(Neon Postgres)]
         authsvc[Auth: scrypt + JWT]
         ext[Location / QR / AI Integrations]
      end

      app --> authctx
      app --> chat
      app --> server
      server --> routes
      routes --> prisma
      prisma --> neon
      routes --> authsvc
      routes --> ext
```

## 4) App Functional Map

This map presents the functional pillars of the app and the user-facing capabilities inside each pillar.
It is intentionally grouped by business function so product, design, and engineering can discuss scope with the same model.
The category blocks use a consistent light palette for clear readability.

```mermaid
mindmap
      root((InStadium App))
            Discovery
                  Explore Feed
                  Sports Index
                  Search Stadium
                  Find Stadium Nearby
            Stadium Experience
                  Hero and Overview
                  Gallery
                  Timeline
                  Matches
                  Players
                  Maps and Nearby Places
            Engagement
                  Floating Chatbot
                  Stadium Q and A
                  Matchday Assistance
            Access
                  Email Sign In and Sign Up
                  Authenticated Endpoints
                  Client Portal
            Entry Points
                  Home Navigation
                  QR Scan and Resolve
                  Deep Link Open
```

## 5) Runtime Architecture (Request Path)

This sequence captures the most important runtime behavior: public content retrieval and authenticated profile validation.
It shows where identity validation happens and where data retrieval happens.
This helps confirm separation between authentication provider and application data store.

```mermaid
sequenceDiagram
      autonumber
      participant U as User
      participant A as Mobile App
      participant B as Backend API
      participant D as Database

      U->>A: Open app and browse stadium content
      A->>B: GET /api/stadiums
      B->>D: Read stadium records
      D-->>B: Stadium data
      B-->>A: JSON response

      U->>A: Sign in for protected features
      A->>B: POST /api/auth/login (email, password)
      B->>D: Find user, check scrypt password hash
      D-->>B: User record
      B-->>A: Signed session token (JWT)
      A->>B: GET /api/auth/me (Bearer token)
      B->>B: Verify token signature and expiry
      B-->>A: Authorized profile data
```

## 6) Data Flow Diagrams

### DFD Level 0 (Context)

This context DFD represents the system as one process and focuses on external data exchanges.
It is used for business-level communication and scoping integrations.
It intentionally avoids internal implementation details.

```mermaid
flowchart LR
      user[External User]
      platform((InStadium Platform))
      auth[Auth Provider]
      data[(Stadium Data Store)]
      services[External Service Providers]

      user -->|search, browse, scan, submit| platform
      platform -->|content, suggestions, responses| user
      platform -->|verify identity| auth
      auth -->|auth status/claims| platform
      platform -->|read/write| data
      platform -->|lookup/enrichment| services
```

### DFD Level 1 (Operational)

This Level 1 DFD decomposes the platform into major operational processes.
It ties each process to internal data stores and selected external systems.
Use it to trace data ownership and identify operational dependencies.

```mermaid
flowchart TB
      U[User]

      P1((P1 Discover Stadiums))
      P2((P2 View Stadium Detail))
      P3((P3 Authentication Flow))
      P4((P4 QR Resolve and Open))
      P5((P5 AI Chat Assistance))

      D1[(D1 Stadium Catalog)]
      D2[(D2 User and Access Data)]
      D3[(D3 QR Mappings)]

      E1[Token Signing (JWT)]
      E2[Location Services]
      E3[AI Service]

      U --> P1
      U --> P2
      U --> P3
      U --> P4
      U --> P5

      P1 <--> D1
      P2 <--> D1
      P3 <--> D2
      P4 <--> D3
      P5 <--> D1

      P3 <--> E1
      P2 <--> E2
      P5 <--> E3
```

## 7) Primary User Journey Flow

This flow models the most common user path from app entry to meaningful action.
It combines multiple entry mechanisms such as search, nearby, QR, and assistant.
The final decision gate shows when authentication becomes necessary.

```mermaid
flowchart TD
      A[Open App] --> B[Home / Explore]
      B --> C{User intent}

      C -->|Find a stadium| D[Search or Filter]
      C -->|Use location| E[Find Nearby]
      C -->|Scan code| F[QR Scan]
      C -->|Ask assistant| G[Chat Interaction]

      D --> H[Open Stadium Detail]
      E --> H
      F --> H
      G --> H

      H --> I[View Gallery, Matches, Players, Map]
      I --> J{Needs protected action?}
      J -->|No| K[Continue browsing]
      J -->|Yes| L[Authenticate]
      L --> M[Access protected flows]
```

## 8) Activity Diagram: Stadium Discovery to Decision

This activity diagram drills into the discovery branch of the user journey.
It emphasizes iterative refinement and the repeated loop until a stadium is selected.
This is a practical baseline for UX and search quality improvements.

```mermaid
flowchart TD
      S([Start]) --> P[Open discovery surface]
      P --> Q{Input mode}
      Q -->|Text search| R[Enter query]
      Q -->|Sport filter| T[Select sport]
      Q -->|Nearby| U[Grant location access]

      R --> V[Fetch matching stadiums]
      T --> V
      U --> V

      V --> W[Render candidate list]
      W --> X{User selects one?}
      X -->|No| Y[Refine query/filter]
      Y --> V
      X -->|Yes| Z[Open detail page]
      Z --> AA[Review key content and context]
      AA --> AB([End])
```

## 9) Activity Diagram: Authenticated Operations

This diagram describes the guardrail behavior around protected actions.
It shows the local auth check, backend token validation, and user recovery path.
Use it for designing secure access while preserving smooth UX.

```mermaid
flowchart TD
      A([Start Protected Action]) --> B[Check local auth state]
      B --> C{Signed in?}
      C -->|No| D[Show auth screen]
      D --> E[Sign in or sign up]
      E --> F[Receive session token]
      C -->|Yes| F
      F --> G[Call protected backend API]
      G --> H{Token valid on backend?}
      H -->|No| I[Show re-auth message]
      H -->|Yes| J[Perform requested operation]
      I --> K([End])
      J --> K
```

## 10) Sequence Diagram: QR Flow

This sequence captures QR-driven navigation into a stadium detail page.
It highlights backend QR mapping lookup and deterministic deep-link resolution.
This is the reference flow for scan reliability and campaign QR operations.

```mermaid
sequenceDiagram
      autonumber
      participant U as User
      participant A as Mobile App
      participant B as Backend
      participant Q as QR Mapping Store

      U->>A: Scan stadium QR
      A->>B: GET /api/qr/resolve?code=...
      B->>Q: Lookup mapping by code
      Q-->>B: Stadium mapping
      B-->>A: Resolved stadium id + metadata
      A->>A: Navigate to /stadium/[id]
      A-->>U: Stadium detail displayed
```

## 11) Sequence Diagram: Client Portal Access

This sequence shows a protected access path for authenticated portal access.
It models authenticated entry into client-context data.
Use this as the baseline for secure portal flow validation.

```mermaid
sequenceDiagram
      autonumber
      participant U as User
      participant A as Mobile App
      participant B as Backend
      participant D as Client Context Store

      U->>A: Open client portal area
      A->>A: Read saved session token (SecureStore)
      A->>B: GET /api/client-portal/{clientId}
      B->>D: Load client-scoped data
      D-->>B: Portal payload
      B-->>A: Authorized response
      A-->>U: Client portal content rendered
```

## 12) State Diagram: App Access and Interaction

This state model shows the major user-interaction states and transitions.
It separates public browsing, authenticated mode, and protected operations.
This is useful for reasoning about navigation, token lifecycle, and sign-out behavior.

```mermaid
stateDiagram-v2
      [*] --> Bootstrapping
      Bootstrapping --> PublicBrowsing

      PublicBrowsing --> Discovering: search/filter/nearby
      Discovering --> ViewingStadium: select stadium
      ViewingStadium --> PublicBrowsing: back/navigation

      PublicBrowsing --> AuthFlow: protected action
      AuthFlow --> Authenticated: successful sign in
      AuthFlow --> PublicBrowsing: cancel/fail

      Authenticated --> ProtectedOps: portal and admin-safe actions
      ProtectedOps --> Authenticated
      Authenticated --> PublicBrowsing: sign out

      PublicBrowsing --> [*]
```

## 13) Backend Capability Map

This capability map groups route domains into public and protected areas.
It clarifies which domains are data-centric and which depend on external identity/services.
Use this as a handoff reference for backend ownership and API governance.

```mermaid
flowchart LR
      subgraph Public API Domain
         A[stadiums]
         B[sports]
         C[players]
         D[chat]
         E[qr resolve/open/download]
         F[health]
      end

      subgraph Protected API Domain
         G[auth me]
         K[client portal]
         L[debug]
         M[qr mappings/generate-all]
      end

      A --> DB[(Neon + Prisma)]
      B --> DB
      C --> DB
      D --> EXT[AI/Integration Services]
      E --> DB
      G --> AUTH[Token Verification]
      K --> DB
      L --> DB
      M --> DB
```

## 14) Deployment View (High Level)

This deployment diagram presents logical deployment zones and external managed dependencies.
It is intentionally cloud-agnostic while still showing production-critical runtime relationships.
Use it to align mobile, backend, and managed-service release planning.

```mermaid
flowchart TB
      subgraph User Devices
         M1[Android App]
         M2[iOS App]
      end

      subgraph App Runtime
         EX[Expo Runtime + Router]
      end

      subgraph Backend Runtime
         API[Node.js + Express API]
         ORM[Prisma Client]
      end

      subgraph Managed Services
         PG[(Neon Postgres)]
         CK[Auth API]
         EXT[Location + AI + QR Integrations]
      end

      M1 --> EX
      M2 --> EX
      EX --> API
      API --> ORM
      ORM --> PG
      API --> CK
      API --> EXT
```

## 15) Repository Landscape

This view maps the codebase into practical engineering domains.
It is designed for onboarding and helps contributors locate where to add features.
Use this section as the navigation guide for repo-level collaboration.

```mermaid
flowchart TB
      root[instadium-app]
      root --> app[app/\nRoute-driven screens]
      root --> components[components/\nReusable UI + feature blocks]
      root --> providers[providers/\nCross-cutting contexts]
      root --> hooks[hooks/\nComposable logic]
      root --> constants[constants/\nTheme + shared constants]
      root --> backend[backend/\nExpress API + Prisma]
      root --> assets[assets/\nImages and static resources]
      root --> scripts[scripts/\nProject automation]
      root --> android[android/\nNative Android project files]
      root --> web[web/\nOptional web workspace]
```

## 16) Non-Technical Feature Summary

- Stadium discovery and exploration journey
- Rich stadium content presentation with locally-curated timelines, match schedules, and nearby landmarks as API fallback
- Centralised stadium image resolution with three-tier fallback (API → ID map → fuzzy name match)
- Multi-entry navigation (search, nearby, QR)
- Assisted conversational support via chatbot surface
- Role-aware and token-aware protected operations
- Authenticated portal and operational support workflows
- Match ticket booking via BookMyShow deep links (tapping any upcoming match opens the relevant BMS search/event page)

## 17) Technical Baseline (Production Grade)

This section gives a concise but practical technical baseline for operating and evolving the platform.
It is not a deep implementation manual, but it is sufficient for engineering planning and production alignment.
Detailed technical internals can be expanded in the reserved appendices below.

### 17.1 Core Technology Stack

- Mobile App: Expo 54, React Native 0.81, Expo Router, TypeScript
- Backend API: Node.js, Express, TypeScript
- Data Access: Prisma Client with PostgreSQL adapter
- Primary Database: Neon Postgres
- Identity and Access: email + password accounts in Postgres (scrypt hashes), signed JWT session tokens
- Integrations: Location providers, QR workflows, AI-assisted chat path, BookMyShow deep-link ticket booking

### 17.2 Service Responsibility Model

- Mobile layer handles rendering, local interaction state, and user input orchestration
- API layer handles business rules, route authorization, and integration dispatch
- Data layer persists core entities and operational records
- External services provide identity, enrichment, and selected intelligence capabilities

### 17.3 API Domain Summary

- Discovery Domain: stadiums, sports, players
- Engagement Domain: chat and contextual assistance
- Access Domain: auth profile resolution, client portal, admin and debug surfaces
- Utility Domain: health checks, QR resolve/open/download and mapping generation

### 17.4 Data Domains (High Level)

- Catalog Data: stadium metadata, sport associations, media assets, match windows
- Local Content Layer: curated fallback data (`stadium-content-data.ts`) for timelines, upcoming matches, nearby places, and gallery images — merged at hook level when API fields are null
- Operational Data: QR mappings and client context records
- Access Context: claims-backed profile context and protected-route policy inputs

### 17.5 Security and Access Posture

- Protected routes require a valid bearer token signed by the backend (AUTH_JWT_SECRET)
- Public routes remain open only for safe read-oriented discovery capabilities
- Role and admin constraints are applied through configured allow-lists where required
- CORS and secure headers are enforced at API boundary level

### 17.6 Reliability and Operations Baseline

- Health endpoint available for service checks and runtime verification
- API startup includes port fallback logic for local and shared development reliability
- Structured logging middleware is enabled for request-level observability
- Environment-driven configuration supports deployment-specific tuning

### 17.7 Configuration Baseline

- Root app environment defines client runtime API base URL and auth publishable keys
- Backend environment defines database connections, auth issuer details, and service keys
- Optional integration flags and endpoints are configured through explicit env vars

### 17.8 Delivery Readiness Notes

- Route-level ownership is domain grouped for maintainable scaling
- App and backend can run independently but are designed for concurrent local integration
- Current structure supports phased rollout of deeper API and data documentation

## 18) Quick Start (Operational)

### App

1. Install dependencies:

```bash
npm install
```

2. Start Expo:

```bash
npm run start
```

### Backend (shared with the website)

The app now uses the same backend as the website: the Next.js API in the **InStadiumWeb** repo. Start it there and point the app at it:

```bash
# in InStadiumWeb
npm run dev                         # http://localhost:3000

# in this repo (.env)
EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:3000   # Android emulator
# or http://<your-laptop-ip>:3000 on a phone, or the deployed web URL
```

**Using the Express backend on Render:** the Express server in `backend/` also serves the 3D venue and ticket APIs (`/api/stadiums/:id/layout`, `/directions`, `/crowd`, `/facility-route`, `/api/tickets`) using the same venue engine as the website, and redirects `/stadium/:id/3d` to the website's 3D viewer (`WEB_BASE_URL`, default `https://instadium.vercel.app`). So the app works with only:

```bash
EXPO_PUBLIC_API_BASE_URL=https://instadiumapp.onrender.com
```

Optionally set `EXPO_PUBLIC_WEB_BASE_URL` to call the website directly instead. `EXPO_PUBLIC_*` values are baked in when the JS bundle is built: restart Metro with `--clear` after changing them, and rebuild for release builds (EAS).

The old Express server in `backend/` is superseded. Every route the app calls (`/api/stadiums`, `/api/sports`, `/api/players`, `/api/qr/resolve`, `/api/chat`, `/api/auth/me`, `/api/visits`, `/api/inquiries`) is served by InStadiumWeb. `npm run backend:dev` still works if you need it for comparison.

`react-native-webview` is a native module, so rebuild the dev client once after pulling (`npx expo run:android` / `npx expo run:ios`, or an EAS development build).

## 18A) 3D Venue Guide and Ticket Wallet

```mermaid
flowchart LR
      scan[Scan ticket QR\nor add manually]
      wallet[Tickets tab\nwallet]
      dirs[Directions\nbest gate, queue, steps]
      guide[3D guide\nWebView of /stadium/id/3d]
      api[(InStadiumWeb API)]

      scan --> wallet
      wallet --> dirs
      wallet --> guide
      scan -- POST /api/tickets --> api
      wallet -- GET /api/tickets --> api
      dirs -- GET /api/stadiums/:id/directions --> api
      guide -- embed=1&seat... --> api
```

- **Stadium screen → "Explore in 3D"** opens the 3D model of the venue (`app/venue-3d/[id].tsx`). It shows the web viewer in embed mode, so web and app share one implementation.
- **Tickets tab** (`app/(tabs)/tickets.tsx`): the signed-in user's tickets, each with "Guide me in 3D" (opens the guided walk from the gate to the seat) and native turn-by-turn directions with the recommended gate and a simulated queue time.
- **Add ticket** (`app/add-ticket.tsx`): choose the stadium, then the stand, level, block, row and seat from the venue layout API. Scanning the QR from the website's 3D guide (`instadiumapp://add-ticket?...`) opens this screen pre-filled. It works from the in-app scanner or the phone camera.
- Stadium layouts are modelled from capacity and public information, and gate queues are simulated. The UI says so wherever those numbers appear.

## 19) Reserved Space for Future Deep Technical Documentation

These sections are intentionally left for detailed engineering depth so this README stays readable while still being complete.

### 19.1 API Contract Details (To Be Expanded)

- Endpoint-by-endpoint request and response contracts
- Validation schema references and error code taxonomy
- Authorization matrix by route, role, and environment

### 19.2 Data Model and Schema Details (To Be Expanded)

- Entity relationship diagrams and index strategy
- Migration workflows and backward-compatibility policy
- Data lifecycle, retention, archival, and recovery playbooks

### 19.3 Security and Compliance Details (To Be Expanded)

- Threat model, trust boundaries, and abuse scenarios
- Secret rotation, credential policies, and audit strategy
- Compliance mapping for required controls

### 19.4 Performance and Reliability Details (To Be Expanded)

- SLO, error budget, and incident response model
- Performance test strategy and capacity planning
- Query optimization, caching, and degradation paths

### 19.5 CI/CD and Release Engineering Details (To Be Expanded)

- Branching strategy and deployment promotion rules
- Quality gates, rollback plans, and hotfix procedures
- Release checklist and post-release verification

### 19.6 Mobile Platform Engineering Details (To Be Expanded)

- Device capability matrix and platform-specific caveats
- Offline behavior and synchronization strategy
- Notification delivery policies and retry model

## 20) Documentation Status

- High-level architecture: complete
- High-level data and activity flows: complete
- Production-grade technical baseline: complete
- Deep technical appendices: intentionally reserved for next phase

---
