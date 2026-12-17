# Starting the EduLyfe / EduTrack ERP Application

This guide covers how to install dependencies, configure environment prerequisites, and run the backend API, web application, mobile application, or full Docker stack locally and in production.

---

## 1. Prerequisites

- **Node.js**: `20.x` (e.g., `20.18.0` as configured in `render.yaml`)
- **pnpm**: `9.15.4` (configured in root `package.json`)
- **Environment files**:
  - `apps/backend/.env` — Database (`DATABASE_URL`, `DIRECT_URL`), Supabase (`SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), and auth secrets (`JWT_SECRET`, `JWT_REFRESH_SECRET`).
  - `apps/web_app/.env` — Vite frontend variables (`VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, etc.).
  - `apps/mobile_app/.env` — Expo variables (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WS_URL`, etc.).

---

## 2. Initial Setup (First Time)

Run from the repository root (`EduTech/`):

```powershell
pnpm install
pnpm run prisma:generate
```

---

## 3. Starting in Development Mode

### Option A: Start Backend & Web Separately (Recommended)

1. **Start the Backend API (`http://127.0.0.1:3000`)**:

   ```powershell
   pnpm run dev:api
   ```
   - Runs `nodemon` inside `apps/backend`.
   - Default port: `3000` (`env.PORT || 3000` in `apps/backend/src/server.ts`).
   - WebSocket notifications endpoint: `/ws/notifications`.

2. **Start the Web Application (`http://127.0.0.1:5173`)** in a separate terminal:
   ```powershell
   pnpm run dev:web
   ```
   - Runs `vite` on `127.0.0.1:5173` (`apps/web_app/vite.config.ts`).
   - Proxies `/ws` WebSocket traffic to `http://127.0.0.1:3000`.

### Option B: Start All Workspaces Together (Turborepo)

```powershell
pnpm run dev
```

### Option C: Start the Mobile Application (Expo)

From root:

```powershell
pnpm run dev:mobile
```

Or directly inside `apps/mobile_app` (clearing Metro bundler cache):

```powershell
cd apps\mobile_app
npx expo start -c
```

Additional mobile scripts in `apps/mobile_app/package.json`:

- `pnpm --filter @edutrack/mobile run start:lan` — Start on LAN host
- `pnpm --filter @edutrack/mobile run start:tunnel` — Start with Expo tunnel
- `pnpm --filter @edutrack/mobile run android` — Run Android native build
- `pnpm --filter @edutrack/mobile run ios` — Run iOS native build
- `pnpm --filter @edutrack/mobile run web` — Run Expo web

---

## 4. Production Build & Startup

1. **Build all workspaces** (builds `@edutrack/validation`, generates Prisma Client, compiles backend TypeScript, and builds the Vite web bundle):

   ```powershell
   pnpm run build
   ```

   Or build individually:

   ```powershell
   pnpm run build:api
   pnpm run build:web
   ```

2. **Start the compiled Backend API**:

   ```powershell
   pnpm --filter @edutrack/api run start
   ```

   _(Executes `node dist/server.js` inside `apps/backend`)_

3. **Preview the built Web App**:
   ```powershell
   pnpm --filter @edutrack/web run preview
   ```

---

## 5. Docker Local Stack

To start local PostgreSQL (`pgvector/pg16`), backend, and web containers via `docker-compose.yml`:

```powershell
docker compose up --build
```

---

## 6. Useful Utility & Verification Commands

| Purpose                                            | Command                                      |
| -------------------------------------------------- | -------------------------------------------- |
| Typecheck all workspaces                           | `pnpm run typecheck`                         |
| Lint all workspaces                                | `pnpm run lint`                              |
| Full verification (lint + typecheck + build)       | `pnpm run verify`                            |
| Generate Prisma Client                             | `pnpm run prisma:generate`                   |
| Validate `schema.prisma`                           | `pnpm run prisma:validate`                   |
| Check if backend port `3000` is occupied (Windows) | `pnpm --filter @edutrack/api run check-port` |
| Clean build artifacts                              | `pnpm run clean`                             |
