# Real-Time Driver GPS Tracking System

A full-stack prototype for chauffeur fleet GPS tracking and live dispatch monitoring. Drivers stream geolocation updates over an idempotent REST API while dispatchers track live vehicle movement, driver availability, and historical routes in real time via Socket.IO and Leaflet.

> **Prototype Scope & Focus:**
> - **Implemented & focused on:** Real-time GPS ingestion, deduplication & out-of-order handling, `O(1)` latest location updates, live Socket.IO dispatch map, driver trip lifecycle (`start` / `complete`), offline retry queue & recovery, route history visualization, JWT/RBAC security, and automated/load testing.
> - **Pre-seeded / Not included in this prototype:** There are **no APIs or UI screens for user/driver registration, booking creation, or assigning bookings to drivers**. Demo accounts, drivers, and bookings are pre-populated via `npm run seed` so evaluation stays focused on the core GPS tracking and live dispatch workflow. See **[docs/LIMITATIONS.md](docs/LIMITATIONS.md)** for full details.

---

## Demo

### Dispatch Live Map
![Dispatch Live Map](docs/screenshots/dashboard.png)

### Driver GPS Console
![Driver GPS Console](docs/screenshots/driver-page.png)

### Location History Route
![Location History](docs/screenshots/history.png)

### Login
![Login Page](docs/screenshots/login.png)

---

## Architecture Diagram

```mermaid
flowchart LR
  subgraph Browser["Browser (Next.js)"]
    DriverPage["Driver Page<br/>navigator.geolocation"]
    Dashboard["Dispatch Dashboard<br/>Leaflet Map"]
  end
  subgraph Backend["Express.js + Socket.IO"]
    API["REST API /api/v1/*"]
    WS["Socket.IO Server"]
    Auth["JWT Middleware"]
    Svc["Services"]
  end
  DB[(PostgreSQL in Docker)]
  DriverPage -- "POST /drivers/location (JWT)" --> API
  API --> Auth --> Svc --> DB
  Svc -- "emit driver:location:update" --> WS
  WS -- "live updates (JWT handshake)" --> Dashboard
  Dashboard -- "GET /dispatch/live-drivers" --> API
  Dashboard -- "GET /drivers/:id/location-history" --> API
  FutureMobile["Future: React Native app"] -. "same REST API" .-> API
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 24 LTS |
| Frontend | Next.js 16 (App Router), React 19, TypeScript 5.8, Tailwind CSS v4 |
| Map | Leaflet 1.9 + `react-leaflet` v5 + OpenStreetMap tiles (no API key required) |
| Backend | Express.js 5, TypeScript 5.8, Zod v4, Pino, `express-rate-limit` |
| Real-time | Socket.IO v4 (JWT-authenticated `dispatchers` room) |
| Database | PostgreSQL 16 (Docker), `pg` pool, `node-pg-migrate` raw SQL migrations |
| Auth | JWT access tokens (`jsonwebtoken`) + `bcrypt` password hashing |
| Testing | Jest 29, `ts-jest`, Supertest, `autocannon` |

---

## Repository Structure

```text
gps-tracking-system/
├── .env.example
├── .gitattributes
├── .gitignore
├── LICENSE
├── README.md
├── docker-compose.yml
├── docker/
│   └── init-test-db.sql
├── docs/
│   ├── API.md
│   ├── ARCHITECTURE.md
│   ├── LIMITATIONS.md
│   ├── SCALABILITY.md
│   └── screenshots/
│       ├── dashboard.png
│       ├── driver-page.png
│       ├── history.png
│       └── login.png
└── apps/
    ├── backend/
    │   ├── .env.example
    │   ├── jest.config.js
    │   ├── package.json
    │   ├── tsconfig.json
    │   ├── scripts/
    │   │   ├── load-test.js
    │   │   ├── migrate.ts
    │   │   ├── prepare-test-db.ts
    │   │   ├── seed.ts
    │   │   └── socket-test.js
    │   ├── src/
    │   │   ├── app.ts
    │   │   ├── index.ts
    │   │   ├── config/env.ts
    │   │   ├── db/
    │   │   │   ├── pool.ts
    │   │   │   └── migrations/001_init.sql
    │   │   ├── middlewares/
    │   │   │   ├── auth.ts
    │   │   │   ├── errorHandler.ts
    │   │   │   ├── requestLogger.ts
    │   │   │   └── validate.ts
    │   │   ├── modules/
    │   │   │   ├── auth/
    │   │   │   ├── bookings/
    │   │   │   ├── drivers/
    │   │   │   └── location/
    │   │   ├── realtime/
    │   │   │   ├── events.ts
    │   │   │   ├── socket.ts
    │   │   │   └── socketAuth.ts
    │   │   ├── types/express.d.ts
    │   │   └── utils/
    │   │       ├── AppError.ts
    │   │       ├── asyncHandler.ts
    │   │       ├── logger.ts
    │   │       └── uuid.ts
    │   └── tests/
    │       ├── setup.ts
    │       ├── helpers/testDb.ts
    │       ├── unit/
    │       │   └── location.schema.test.ts
    │       └── integration/
    │           ├── auth.test.ts
    │           ├── bookings.test.ts
    │           ├── dispatch.test.ts
    │           ├── location.auth.test.ts
    │           ├── location.ordering.test.ts
    │           └── location.validation.test.ts
    └── frontend/
        ├── .env.example
        ├── next.config.ts
        ├── package.json
        ├── postcss.config.mjs
        ├── tsconfig.json
        └── src/
            ├── app/
            │   ├── globals.css
            │   ├── layout.tsx
            │   ├── page.tsx
            │   ├── login/page.tsx
            │   ├── driver/page.tsx
            │   └── dashboard/
            │       ├── page.tsx
            │       └── history/page.tsx
            ├── components/
            │   ├── ConnectionStatus.tsx
            │   ├── DriverDetailPanel.tsx
            │   ├── DriverList.tsx
            │   ├── DriverMarker.tsx
            │   ├── Map.tsx
            │   └── ProtectedRoute.tsx
            ├── hooks/
            │   ├── useGeolocation.ts
            │   └── useLiveDrivers.ts
            └── lib/
                ├── api.ts
                ├── auth.ts
                ├── driverUtils.ts
                ├── socket.ts
                └── types.ts
```

---

## Prerequisites

- **Node.js 24+ LTS** and **npm**
- **Docker** (Docker Desktop / Docker Engine with Compose v2)

---

## Local Setup

> **Note:** Docker Compose runs **only PostgreSQL** (`gps_postgres` on port `5432`). The backend and frontend run directly on the host via `npm run dev` for fast TypeScript and Next.js hot-reload during development.

1. **Start PostgreSQL in Docker:**
   ```bash
   docker compose up -d
   ```

2. **Install backend dependencies and configure environment:**
   ```bash
   cd apps/backend
   npm install
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*

3. **Run database migrations and seed demo data:**
   ```bash
   npm run migrate:up
   npm run seed
   ```

4. **Start the backend API & Socket.IO server (`http://localhost:4000`):**
   ```bash
   npm run dev
   ```

5. **In a second terminal, install frontend dependencies and configure environment:**
   ```bash
   cd apps/frontend
   npm install
   cp .env.example .env
   ```

6. **Start the frontend Next.js app (`http://localhost:3000`):**
   ```bash
   npm run dev
   ```

---

## Test Credentials

All seeded demo accounts use password: `password123`

| Role | Email | Password | Driver Code | Initial Booking | Initial Status |
|---|---|---|---|---|---|
| Dispatcher | `dispatcher@test.com` | `password123` | — | — | — |
| Driver 1 | `driver1@test.com` | `password123` | `DRIVER-001` | `BOOKING-001` (`active`), `BOOKING-000` (`completed`) | `offline` (becomes `on_trip` on login) |
| Driver 2 | `driver2@test.com` | `password123` | `DRIVER-002` | `BOOKING-002` (`assigned`) | `offline` (becomes `available` on login) |
| Driver 3 | `driver3@test.com` | `password123` | `DRIVER-003` | — | `offline` (becomes `available` on login) |

---

## How to Demo

1. Open **`http://localhost:3000/login`** in **Window 1** and sign in as `dispatcher@test.com` / `password123`. You will land on `/dashboard` with a green `Connected` Socket.IO badge and `DRIVER-001` visible in London.
2. Click **New Tab Login ↗** in the header (or open **`http://localhost:3000/login`** in a second visible window/tab — `sessionStorage` is tab-scoped, so multiple accounts run side-by-side in the same browser without interfering; even if a duplicated tab calls Logout, the active driver's next GPS ping automatically restores its live status) and sign in as `driver1@test.com` / `password123` (`/driver`).
3. **Simulate moving GPS coordinates on desktop (Chrome / Edge DevTools):**
   - Press `F12` on the Driver tab → open the **Sensors** panel (`Ctrl+Shift+P` → type `Show Sensors`).
   - Under **Location**, select a preset (e.g. `London`) or enter custom coordinates (e.g. `51.5123`, `-0.1195`) and click **Start Tracking**.
   - Change the coordinates in **Sensors** every few seconds and watch the `DRIVER-001` marker move automatically on the Dispatch Dashboard without refreshing.
4. **Test booking lifecycle:** Log in as `driver2@test.com` in another visible window → click **Start Trip** (`BOOKING-002` moves to `active`, status changes to `on_trip`) → **Start Tracking** → **Complete Trip** (flushes any queued updates, marks `BOOKING-002` `completed`, and stops tracking).
5. **View route history:** On `/dashboard`, select `Driver One` and click **View history →** (`/dashboard/history`). Toggle **All driver history** to view the seeded central London `BOOKING-000` route plus live updates.

---

## API Documentation

Full REST endpoint contracts, error formats, Socket.IO events, and `curl` examples are documented in **[docs/API.md](docs/API.md)**.

---

## Testing

### Automated Unit & Integration Suite

Ensure Docker Postgres is running, then run:

```bash
cd apps/backend
npm run test:prepare
npm test
```

- `npm run test:prepare` creates the isolated `gps_tracking_test` database (if missing) and applies migrations.
- `npm test` runs Jest (`--runInBand`) covering Zod schema unit tests and Supertest integration tests (`auth`, `location.validation`, `location.auth`, `location.ordering`, `dispatch`, `bookings`).

### Load Test

With the backend running on port `4000`:

```bash
cd apps/backend
node scripts/load-test.js
```

### Manual Verification Checklist

- [ ] **GPS tracking start / stop** — Driver page **Start Tracking** begins `POST /drivers/location` requests; **Stop Tracking** halts them (verify in browser Network tab).
- [ ] **New coordinates received** — Dashboard marker moves smoothly to new coordinates without refreshing `/dashboard`.
- [ ] **Multiple drivers tracked** — Open 2 visible driver windows (`driver1` and `driver2`) + 1 dashboard window side by side; update DevTools Sensors independently and verify both markers move independently.
- [ ] **Network disconnect / recovery** — Toggle DevTools Network → **Offline** on `/driver`; banner switches to `Network offline — queued, will retry` and queue count rises; switch back **Online** and verify queued points flush and update `/dashboard`.
- [ ] **Invalid / unauthorised requests** — Calling `POST /drivers/location` with mismatched `driverId`, expired/missing JWT, or a driver token on `/dispatch/live-drivers` returns structured `4xx` JSON errors.
- [ ] **Booking completed** — Clicking **Complete Trip** (or calling `POST /bookings/:id/complete`) stops tracking and subsequent `POST /drivers/location` calls return `409 BOOKING_NOT_ACTIVE`.
- [ ] **Historical tracking** — Opening `/dashboard/history?driverId=<uuid>&bookingId=<uuid>` renders the route polyline with Start/End markers and clickable timestamped points.
- [ ] **Stale GPS & Logout** — Pausing updates for >30s on an `on_trip` driver surfaces the amber `Stale` badge on `/dashboard`; clicking **Logout** on `/driver` immediately transitions status to `offline`.
- [ ] **Socket reconnect** — Stop the backend, wait ~5s (badge switches to `Reconnecting…` via `socket.io.on('reconnect_attempt')`), restart the backend, and verify badge returns to `Connected` and driver state re-syncs.

---

## Architecture Decisions

See **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for data flow, why REST ingestion + Socket.IO broadcast are separated, O(1) `latest_driver_locations` design, deduplication/out-of-order SQL guards, and room/auth isolation.

---

## Performance & Scalability

See **[docs/SCALABILITY.md](docs/SCALABILITY.md)** for 1,000+ active driver capacity math, batching/partitioning/Redis scaling upgrades, and `autocannon` load test results (`200.1 req/s`, `p99 = 396 ms`, `0` errors).

---

## Limitations

See **[docs/LIMITATIONS.md](docs/LIMITATIONS.md)** for prototype trade-offs, browser geolocation vs. native mobile comparison, and the zero-backend-change mobile migration path.

---

## Future Improvements

- Admin / dispatcher CRUD APIs and UI for driver onboarding, booking creation, and booking assignment
- Redis cache for `latest_driver_locations` and `@socket.io/redis-adapter` for multi-instance Socket.IO horizontal scaling
- PostgreSQL monthly declarative partitioning on `driver_locations` + read replica for history queries
- Native mobile driver client (React Native / Expo) with background location tracking and persistent SQLite offline queue
- `HttpOnly` cookie session + refresh token rotation
- Smooth road-snapped marker interpolation, geofencing alerts, and ETA calculation

---

## Environment Variables

### Backend (`apps/backend/.env`)

| Variable | Description | Default / Example |
|---|---|---|
| `NODE_ENV` | Runtime environment (`development`, `test`, `production`) | `development` |
| `PORT` | HTTP and Socket.IO port | `4000` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@localhost:5432/gps_tracking` |
| `DATABASE_URL_TEST` | Isolated test database connection string (must end in `_test`) | `postgresql://postgres:postgres@localhost:5432/gps_tracking_test` |
| `JWT_SECRET` | Secret key used to sign/verify JWTs | `change_me_super_secret_dev_only` |
| `JWT_EXPIRES_IN` | JWT expiration duration | `7d` |
| `CORS_ORIGIN` | Allowed frontend origin for CORS and Socket.IO | `http://localhost:3000` |
| `LOG_LEVEL` | Pino log level | `info` |
| `LOCATION_RATE_LIMIT_MAX` | Max `POST /drivers/location` requests per minute per driver | `120` |
| `LOGIN_RATE_LIMIT_MAX` | Max failed `POST /auth/login` attempts per 15 min per IP | `20` |

### Frontend (`apps/frontend/.env`)

| Variable | Description | Default / Example |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Backend REST API origin | `http://localhost:4000` |
| `NEXT_PUBLIC_WS_URL` | Backend Socket.IO server origin | `http://localhost:4000` |
