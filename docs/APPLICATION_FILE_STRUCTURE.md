# EduLyfe / EduTrack ERP — Application File Structure

`edutrack-monorepo` is organized as a **pnpm + Turborepo** monorepo (`pnpm@9.15.4`, `turbo@^2.3.4`) with applications in `apps/*` and shared libraries in `packages/*`.

---

## 1. Root Monorepo Layout

```text
EduTech/
├── package.json                  # Root workspace scripts & devDependencies
├── pnpm-workspace.yaml           # Workspace globs: apps/* and packages/*
├── turbo.json                    # Turborepo task pipeline (dev, build, lint, test, typecheck)
├── netlify.toml                  # Netlify hosting config for apps/web_app
├── render.yaml                   # Render hosting config for @edutrack/api
├── docker-compose.yml            # Local Docker Compose (pgvector/pg16, backend, web)
├── docker/                       # Container entrypoint scripts (docker/backend/entrypoint.sh)
├── apps/
│   ├── backend/                  # @edutrack/api — Node.js / Express 4 / Prisma backend
│   ├── web_app/                  # @edutrack/web — React 18 / Vite / TypeScript frontend
│   ├── mobile_app/               # @edutrack/mobile — Expo / React Native mobile app
│   └── database/                 # SQL scripts and database artifacts
├── packages/
│   ├── config/                   # Shared workspace configuration
│   ├── types/                    # @edutrack/types — Shared TypeScript interfaces & DTOs
│   ├── ui/                       # @edutrack/ui — Shared UI primitives
│   └── validation/               # @edutrack/validation — Shared validation schemas
├── postman/                      # Newman / Postman API collections & env templates
├── testing/                      # Additional test suites
├── docs/                         # Technical documentation, audits, and runbooks
└── infrastructure/               # Infrastructure and deployment assets
```

---

## 2. Backend Structure (`apps/backend/`)

```text
apps/backend/
├── package.json                  # @edutrack/api dependencies & scripts
├── Dockerfile                    # Multi-stage Node 20 container build
├── prisma/
│   └── schema.prisma             # Sole Source of Truth for PostgreSQL tables, relations & enums
└── src/
    ├── server.ts                 # HTTP + WebSocket server bootstrap (default port 3000)
    ├── app.ts                    # Express middleware (CORS, helmet, compression, PerfTelemetry)
    ├── routes.ts                 # Central /api router mounting all modules & public endpoints
    ├── auth/                     # JWT verification, session derivation, login middleware
    ├── rbac/                     # Role & permission guards (checkPermission, checkRole)
    ├── middleware/               # Request middleware
    ├── middlewares/              # Tenant isolation (resolveTenantMiddleware), rate limiting
    ├── lib/                      # prismaClient.ts (transient retry proxy), rlsContext.ts
    ├── config/                   # env.ts, supabase.ts
    ├── cache/                    # InMemoryCacheAdapter
    ├── events/                   # Legacy event bus definitions
    ├── jobs/                     # queue.adapter.ts, worker.service.ts, scheduler.service.ts
    ├── observability/            # Telemetry & diagnostics
    ├── routes/                   # Standalone route modules (e.g., razorpay.routes.ts)
    ├── services/                 # Shared backend services (e.g., storage.service.ts)
    ├── tests/                    # Backend integration specs
    ├── types/                    # Express & shared backend TypeScript types
    ├── utils/                    # Logger and shared utilities
    ├── workflows/                # EventBus & workflow orchestration
    └── modules/                  # Domain-driven backend modules:
        ├── academic/
        ├── academic-management/
        ├── admin/
        ├── admission/
        ├── admission-management/
        ├── ai-teacher-copilot/
        ├── chatbot/
        ├── classroom/
        ├── communication/
        ├── compatibility/
        ├── dashboard/
        ├── departments/
        ├── fees/
        ├── import/
        ├── lead-management/
        ├── learning-activities/
        ├── notifications/
        ├── parent-management/
        ├── staff-management/
        ├── student/
        ├── student-management/
        └── user-management/
```

---

## 3. Web Application Structure (`apps/web_app/`)

```text
apps/web_app/
├── package.json                  # @edutrack/web dependencies & scripts
├── vite.config.ts                # Vite dev server (127.0.0.1:5173) & chunk splitting
├── index.html                    # Root HTML entry
└── src/
    ├── main.tsx                  # React root mount
    ├── app/
    │   ├── App.tsx               # Root application component
    │   ├── providers.tsx         # ErrorBoundary, Theme, Language, Redux, React Query, Auth
    │   ├── router.tsx            # Lazy route definitions & layout shells
    │   └── store/                # Redux store & baseQueryWithReauth
    ├── api/                      # Legacy/module API helpers
    ├── shared/                   # Shared RTK Query APIs (admission.api.ts, parentPortal.api.ts, etc.) & slices
    ├── lib/                      # api-client.ts (Axios), interceptors/, queryClient.ts, supabase.ts
    ├── auth/                     # Auth helpers
    ├── context/                  # AuthContext.tsx, WorkspaceContext, ThemeContext, LanguageContext
    ├── config/                   # route_registry.tsx & navigation config
    ├── constants/                # App constants
    ├── components/               # Reusable UI components
    ├── layouts/                  # AppShell, AppSidebar, AppNavbar, WorkspaceShell
    ├── features/                 # Cross-cutting UI features (e.g., notifications)
    ├── hooks/                    # Shared React hooks
    ├── i18n/                     # Localization dictionaries
    ├── pages/                    # Route wrapper pages (e.g., ParentDashboardRouter.tsx)
    ├── rbac/                     # ProtectedRoute & frontend permission guards
    ├── services/                 # Client-side services (translation, dashboard cache)
    ├── store/                    # Additional store helpers
    ├── styles/                   # globals.css & Tailwind styles
    ├── theme/                    # Theme tokens
    ├── types/                    # Frontend TypeScript types
    ├── utils/                    # Frontend utilities
    └── modules/                  # Feature modules:
        ├── academic/
        ├── admin/
        ├── admission/
        ├── ai-teacher-copilot/
        ├── auth/
        ├── classroom/
        ├── common/
        ├── communication/
        ├── dashboard/            # AdminDashboard, ParentDashboard, StudentDashboard, TeacherDashboard
        ├── fees/
        ├── import/
        ├── learning-activities/
        ├── parent/
        ├── student/
        └── teacher/
```

---

## 4. Mobile Application Structure (`apps/mobile_app/`)

- **Package**: `@edutrack/mobile` (`expo@~51.0.28`, `react-native@0.74.5`)
- **Entry**: `apps/mobile_app/index.js`
- **API & State**: `apps/mobile_app/src/api/client.ts` (Axios with single-flight token refresh and `GET` deduplication), `@tanstack/react-query`, `zustand`.
