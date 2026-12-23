# System Architecture

## 1. End-to-End Data Flow

1. **Driver Client (`/driver`):** Polls `navigator.geolocation.getCurrentPosition()` every ~5 seconds (configurable `1000–20000 ms`) while tracking is active.
2. **REST Ingestion (`POST /api/v1/drivers/location`):** Sends the coordinate payload with a Bearer JWT over HTTPS/HTTP. If offline or experiencing a `5xx`/`429`/network error, the browser queues up to 50 points in memory and retries with exponential backoff (`1s → 2s → 4s → 8s → 16s → 30s`).
3. **Auth & Validation:** Express verifies the JWT (`requireAuth`), checks per-driver rate limits, validates coordinate ranges and timestamp skew via Zod (`[-90, 90]`, `[-180, 180]`, `[now - 24h, now + 5m]`), enforces driver ownership (`req.user.driverId`), and verifies booking ownership and status (`assigned` or `active`).
4. **Transactional Persistence:** Inside a single PostgreSQL transaction, the backend appends to `driver_locations` (deduplicated) and conditionally updates `latest_driver_locations` (monotonically by `recorded_at`).
5. **Real-Time Broadcast (`Socket.IO`):** Only when the point is both non-duplicate and newer than the existing latest timestamp does the server emit `driver:location:update` to the `dispatchers` room.
6. **Dispatch Dashboard (`/dashboard`):** Loads the initial snapshot from `GET /api/v1/dispatch/live-drivers`, joins the `dispatchers` Socket.IO room, and updates markers and driver rows reactively in memory without page refreshes.

---

## 2. Why REST for Ingestion + Socket.IO Only for Push

- **Reliability over flaky mobile/cellular networks:** HTTP `POST` requests have explicit status codes (`201`, `200`, `409`, `429`), built-in retry semantics, and clean client-side queue management without maintaining long-lived bidirectional WebSockets from driver devices.
- **Idempotency:** Safe retries never corrupt state because `(driver_id, recorded_at)` is deduplicated at the database level.
- **Mobile-app readiness:** A future React Native or native iOS/Android driver app uses the exact same REST endpoints, JWT authentication, and JSON payload schema with zero backend changes.

---

## 3. Separate `latest_driver_locations` Table (O(1) Reads)

- `driver_locations` is an append-only historical table that grows linearly with trip duration and fleet size.
- `latest_driver_locations` maintains exactly **one row per driver** (`driver_id PRIMARY KEY`).
- `GET /api/v1/dispatch/live-drivers` and `GET /api/v1/drivers/:driverId/location` query `latest_driver_locations` directly rather than scanning or running `DISTINCT ON` / `ORDER BY recorded_at DESC` over millions of historical rows.

---

## 4. Deduplication & Out-of-Order Protection

Both guarantees are enforced atomically in PostgreSQL:

1. **History deduplication:**
   ```sql
   INSERT INTO driver_locations
     (driver_id, booking_id, latitude, longitude, accuracy, heading, speed, recorded_at)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
   ON CONFLICT (driver_id, recorded_at) DO NOTHING
   RETURNING id;
   ```
   A retried request with the same `(driver_id, recorded_at)` returns no row, responds `200 { accepted: false, reason: 'duplicate' }`, and emits nothing.

2. **Monotonic latest-location upsert:**
   ```sql
   INSERT INTO latest_driver_locations
     (driver_id, booking_id, latitude, longitude, accuracy, heading, speed, recorded_at)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
   ON CONFLICT (driver_id) DO UPDATE SET
     booking_id  = EXCLUDED.booking_id,
     latitude    = EXCLUDED.latitude,
     longitude   = EXCLUDED.longitude,
     accuracy    = EXCLUDED.accuracy,
     heading     = EXCLUDED.heading,
     speed       = EXCLUDED.speed,
     recorded_at = EXCLUDED.recorded_at,
     updated_at  = now()
   WHERE EXCLUDED.recorded_at > latest_driver_locations.recorded_at
   RETURNING driver_id;
   ```
   If an older point arrives out of order after a newer point, it is still saved in `driver_locations` for accurate route history (`201 { accepted: true, appliedToLatest: false }`), but the `WHERE` guard prevents overwriting `latest_driver_locations` and suppresses the live socket broadcast so the map marker never jumps backward.

---

## 5. Transaction Boundary

Both writes run inside one `BEGIN ... COMMIT` transaction (`withTransaction`). This ensures `latest_driver_locations` never diverges from `driver_locations` on partial failure, while allowing the controller to determine the exact outcome (`normal`, `duplicate`, or `out-of-order`) solely from the two `RETURNING` results—without an extra `SELECT` round-trip.

Booking transitions (`POST /bookings/:id/start` and `POST /bookings/:id/complete`) also run inside `BEGIN ... SELECT ... FOR UPDATE ... COMMIT` transactions, backed by the partial unique index `idx_bookings_one_active_per_driver` (`WHERE status = 'active'`).

---

## 6. Authentication & Authorization Model

- **Passwords:** Hashed with `bcrypt` (cost factor 10).
- **Stateless JWT:** Contains `{ sub, role, name, driverId?, driverCode? }`, verified by `requireAuth`.
- **RBAC (`requireRole`):** Separates `driver` endpoints (`/drivers/location`, `/drivers/me/active-booking`, `/bookings/:id/start|complete`) from `dispatcher` endpoints (`/dispatch/live-drivers`, `/bookings`).
- **Resource ownership:** Drivers can only submit locations matching `req.user.driverId` and bookings assigned to them, and can only query their own location/history.
- **Socket.IO handshake (`socketAuth`):** Verifies the JWT on `socket.handshake.auth.token` and permits only `role === 'dispatcher'` into the `dispatchers` room.

---

## 7. Browser Frontend Scope & Mobile-Ready Backend

The prototype implements the driver interface as a browser page (`/driver`) to keep setup self-contained without native iOS/Android toolchains. Because the backend exposes a clean API-first contract (REST ingestion + JWT auth + Socket.IO broadcast), replacing the browser driver UI with a native mobile app requires **zero backend changes**.

---

## 8. Socket Room Design

Only dispatchers connect to Socket.IO and join the `dispatchers` room. Drivers never connect to Socket.IO; they interact exclusively via REST. This halves concurrent WebSocket connection count and ensures location broadcasts never leak to other drivers.
