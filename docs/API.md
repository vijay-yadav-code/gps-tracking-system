# API Reference

Base URL: `http://localhost:4000/api/v1`

All error responses share a consistent JSON envelope:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable description",
    "details": {}
  }
}
```

Standard error codes:
- `VALIDATION_ERROR` (`400`)
- `UNAUTHORIZED` (`401`)
- `FORBIDDEN` (`403`)
- `NOT_FOUND` (`404`)
- `CONFLICT` (`409`)
- `BOOKING_NOT_ACTIVE` (`409`)
- `RATE_LIMITED` (`429`)
- `INTERNAL_ERROR` (`500`)

---

## Important Identifier Convention

- In `POST /api/v1/drivers/location`, `driverId` and `bookingId` in the JSON body use business codes (`"DRIVER-001"`, `"BOOKING-001"`), not internal UUIDs. The backend resolves them to `drivers.id` and `bookings.id`.
- Read and lifecycle path/query parameters (`:driverId`, `:id`, `bookingId`) accept **either** internal UUIDs or business codes (`DRIVER-001`, `BOOKING-001`).

---

## Endpoints

### 1. Health Check

- **Method & Path:** `GET /api/v1/health`
- **Auth:** Public
- **Response (`200`):**
  ```json
  { "ok": true }
  ```
- **Example:**
  ```bash
  curl http://localhost:4000/api/v1/health
  ```

---

### 2. Login

- **Method & Path:** `POST /api/v1/auth/login`
- **Auth:** Public (rate-limited by IP: `LOGIN_RATE_LIMIT_MAX`, default `20` failed attempts per 15 min)
- **Request Body:**
  ```json
  {
    "email": "driver1@test.com",
    "password": "password123"
  }
  ```
- **Behavior:** If an `offline` driver logs in, `drivers.status` transitions to `on_trip` when the driver has an `active` booking, otherwise to `available`, and emits `driver:status:update`.
- **Response (`200`):**
  ```json
  {
    "token": "<jwt>",
    "user": {
      "id": "uuid",
      "role": "driver",
      "name": "Driver One",
      "driverId": "uuid",
      "driverCode": "DRIVER-001"
    }
  }
  ```
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `429 RATE_LIMITED`
- **Example:**
  ```bash
  curl -X POST http://localhost:4000/api/v1/auth/login \
    -H "Content-Type: application/json" \
    -d '{"email":"driver1@test.com","password":"password123"}'
  ```

---

### 3. Logout

- **Method & Path:** `POST /api/v1/auth/logout`
- **Auth:** Bearer JWT (`driver` or `dispatcher`)
- **Behavior:** If authenticated as a `driver`, sets `drivers.status = 'offline'` and emits `driver:status:update`.
- **Response (`200`):**
  ```json
  { "ok": true }
  ```
- **Errors:** `401 UNAUTHORIZED`
- **Example:**
  ```bash
  curl -X POST http://localhost:4000/api/v1/auth/logout \
    -H "Authorization: Bearer $TOKEN"
  ```

---

### 4. Current User

- **Method & Path:** `GET /api/v1/auth/me`
- **Auth:** Bearer JWT (`driver` or `dispatcher`)
- **Response (`200`):**
  ```json
  {
    "user": {
      "id": "uuid",
      "role": "driver",
      "name": "Driver One",
      "driverId": "uuid",
      "driverCode": "DRIVER-001"
    }
  }
  ```
- **Errors:** `401 UNAUTHORIZED`
- **Example:**
  ```bash
  curl http://localhost:4000/api/v1/auth/me \
    -H "Authorization: Bearer $TOKEN"
  ```

---

### 5. Ingest Driver Location

- **Method & Path:** `POST /api/v1/drivers/location`
- **Auth:** Bearer JWT (`driver` only; rate-limited per authenticated driver at `LOCATION_RATE_LIMIT_MAX`, default `120` requests/min)
- **Request Body:**
  ```json
  {
    "driverId": "DRIVER-001",
    "bookingId": "BOOKING-001",
    "latitude": 51.5074,
    "longitude": -0.1278,
    "accuracy": 8,
    "heading": 180,
    "speed": 12.5,
    "recordedAt": "2026-12-23T12:00:00Z"
  }
  ```
  - `accuracy` (`>= 0`), `heading` (`[0, 360]`), and `speed` (`>= 0`) are optional and nullable.
  - `recordedAt` must include an ISO timezone offset (`Z` or `±HH:MM`) and be within `[now - 24h, now + 5m]`.
- **Responses:**
  - New point applied to latest (`201`, emits `driver:location:update`):
    ```json
    {
      "accepted": true,
      "appliedToLatest": true,
      "id": 42,
      "recordedAt": "2026-12-23T12:00:00.000Z"
    }
    ```
  - Out-of-order older point (`201`, stored in history, does not overwrite latest or emit):
    ```json
    {
      "accepted": true,
      "appliedToLatest": false,
      "id": 43,
      "recordedAt": "2026-12-23T11:59:50.000Z"
    }
    ```
  - Duplicate `(driverId, recordedAt)` (`200`, ignored, does not emit):
    ```json
    {
      "accepted": false,
      "reason": "duplicate"
    }
    ```
- **Errors (precedence order):**
  1. `401 UNAUTHORIZED` — missing/invalid token
  2. `429 RATE_LIMITED` — per-driver rate limit exceeded
  3. `400 VALIDATION_ERROR` — invalid body or `recordedAt` outside allowed skew window
  4. `403 FORBIDDEN` — non-driver role, or `driverId` does not match authenticated driver
  5. `404 NOT_FOUND` — `bookingId` does not exist
  6. `403 FORBIDDEN` — booking belongs to another driver
  7. `409 BOOKING_NOT_ACTIVE` — booking status is not `assigned` or `active`
- **Example:**
  ```bash
  curl -X POST http://localhost:4000/api/v1/drivers/location \
    -H "Authorization: Bearer $DRIVER_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"driverId":"DRIVER-001","bookingId":"BOOKING-001","latitude":51.5074,"longitude":-0.1278,"accuracy":8,"heading":180,"speed":12.5,"recordedAt":"2026-12-23T12:00:00Z"}'
  ```

---

### 6. Get Driver's Latest Location

- **Method & Path:** `GET /api/v1/drivers/:driverId/location`
- **Auth:** Bearer JWT (`dispatcher` or self `driver`)
- **Path Param:** `:driverId` (UUID or `driver_code`)
- **Response (`200`):**
  ```json
  {
    "driverId": "uuid",
    "driverCode": "DRIVER-001",
    "bookingId": "uuid",
    "bookingCode": "BOOKING-001",
    "latitude": 51.5074,
    "longitude": -0.1278,
    "accuracy": 8,
    "heading": 180,
    "speed": 12.5,
    "recordedAt": "2026-12-23T12:00:00.000Z"
  }
  ```
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`
- **Example:**
  ```bash
  curl http://localhost:4000/api/v1/drivers/DRIVER-001/location \
    -H "Authorization: Bearer $DISPATCHER_TOKEN"
  ```

---

### 7. Get Driver Location History

- **Method & Path:** `GET /api/v1/drivers/:driverId/location-history`
- **Auth:** Bearer JWT (`dispatcher` or self `driver`)
- **Path Param:** `:driverId` (UUID or `driver_code`)
- **Query Params:**
  - `bookingId` (optional UUID or `booking_code`)
  - `limit` (optional integer `1..5000`, default `1000` — returns the latest `limit` points ordered chronologically `ASC`)
- **Response (`200`):**
  ```json
  {
    "driverId": "uuid",
    "bookingId": "uuid-or-null",
    "points": [
      {
        "latitude": 51.5007,
        "longitude": -0.1246,
        "accuracy": 6,
        "heading": 15,
        "speed": 8.5,
        "recordedAt": "2026-12-23T11:40:00.000Z"
      }
    ]
  }
  ```
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`
- **Example:**
  ```bash
  curl "http://localhost:4000/api/v1/drivers/DRIVER-001/location-history?bookingId=BOOKING-000&limit=100" \
    -H "Authorization: Bearer $DISPATCHER_TOKEN"
  ```

---

### 8. Get Driver's Active/Assigned Booking

- **Method & Path:** `GET /api/v1/drivers/me/active-booking`
- **Auth:** Bearer JWT (`driver` only)
- **Response (`200`):**
  ```json
  {
    "booking": {
      "id": "uuid",
      "bookingCode": "BOOKING-001",
      "status": "active",
      "startedAt": "2026-12-23T11:55:00.000Z"
    }
  }
  ```
  Returns `{ "booking": null }` if none exist. Prioritizes `active` over `assigned`.
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`
- **Example:**
  ```bash
  curl http://localhost:4000/api/v1/drivers/me/active-booking \
    -H "Authorization: Bearer $DRIVER_TOKEN"
  ```

---

### 9. Live Drivers Snapshot (Dispatch)

- **Method & Path:** `GET /api/v1/dispatch/live-drivers`
- **Auth:** Bearer JWT (`dispatcher` only)
- **Response (`200`):**
  ```json
  {
    "drivers": [
      {
        "driverId": "uuid",
        "driverCode": "DRIVER-001",
        "name": "Driver One",
        "status": "on_trip",
        "bookingId": "uuid",
        "bookingCode": "BOOKING-001",
        "bookingStatus": "active",
        "startedAt": "2026-12-23T11:55:00.000Z",
        "latitude": 51.5074,
        "longitude": -0.1278,
        "accuracy": 8,
        "heading": 180,
        "speed": 12.5,
        "recordedAt": "2026-12-23T12:00:00.000Z"
      }
    ]
  }
  ```
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`
- **Example:**
  ```bash
  curl http://localhost:4000/api/v1/dispatch/live-drivers \
    -H "Authorization: Bearer $DISPATCHER_TOKEN"
  ```

---

### 10. List Bookings

- **Method & Path:** `GET /api/v1/bookings`
- **Auth:** Bearer JWT (`dispatcher` only)
- **Response (`200`):**
  ```json
  {
    "bookings": [
      {
        "id": "uuid",
        "bookingCode": "BOOKING-001",
        "driverId": "uuid",
        "driverCode": "DRIVER-001",
        "driverName": "Driver One",
        "status": "active",
        "startedAt": "2026-12-23T11:55:00.000Z",
        "completedAt": null,
        "createdAt": "2026-12-23T11:50:00.000Z"
      }
    ]
  }
  ```
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`
- **Example:**
  ```bash
  curl http://localhost:4000/api/v1/bookings \
    -H "Authorization: Bearer $DISPATCHER_TOKEN"
  ```

---

### 11. Start Booking

- **Method & Path:** `POST /api/v1/bookings/:id/start`
- **Auth:** Bearer JWT (`driver` assigned to the booking)
- **Path Param:** `:id` (UUID or `booking_code`)
- **Behavior:** Runs in a `FOR UPDATE` transaction; moves booking `assigned` → `active`, sets `started_at = now()`, sets driver `status = 'on_trip'`, enforces one active booking per driver (`idx_bookings_one_active_per_driver`), and emits `driver:status:update`.
- **Response (`200`):**
  ```json
  {
    "booking": {
      "id": "uuid",
      "bookingCode": "BOOKING-002",
      "driverId": "uuid",
      "status": "active",
      "startedAt": "2026-12-23T12:05:00.000Z",
      "completedAt": null,
      "createdAt": "2026-12-23T11:50:00.000Z"
    }
  }
  ```
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`
- **Example:**
  ```bash
  curl -X POST http://localhost:4000/api/v1/bookings/BOOKING-002/start \
    -H "Authorization: Bearer $DRIVER2_TOKEN"
  ```

---

### 12. Complete Booking

- **Method & Path:** `POST /api/v1/bookings/:id/complete`
- **Auth:** Bearer JWT (`driver` assigned to the booking)
- **Path Param:** `:id` (UUID or `booking_code`)
- **Behavior:** Runs in a `FOR UPDATE` transaction; moves booking `active` → `completed`, sets `completed_at = now()`, sets driver `status = 'available'`, and emits `driver:status:update`. Subsequent `POST /drivers/location` calls for this booking return `409 BOOKING_NOT_ACTIVE`.
- **Response (`200`):**
  ```json
  {
    "booking": {
      "id": "uuid",
      "bookingCode": "BOOKING-001",
      "driverId": "uuid",
      "status": "completed",
      "startedAt": "2026-12-23T11:55:00.000Z",
      "completedAt": "2026-12-23T12:20:00.000Z",
      "createdAt": "2026-12-23T11:50:00.000Z"
    }
  }
  ```
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`
- **Example:**
  ```bash
  curl -X POST http://localhost:4000/api/v1/bookings/BOOKING-001/complete \
    -H "Authorization: Bearer $DRIVER_TOKEN"
  ```

---

## Socket.IO Real-Time Protocol

- **URL:** `http://localhost:4000` (WebSocket transport)
- **Handshake Auth:** Client passes `{ auth: { token: "<jwt>" } }`.
  - Missing/invalid JWT → connection rejected with `Error("UNAUTHORIZED")`.
  - Non-dispatcher JWT (e.g. `driver`) → connection rejected with `Error("FORBIDDEN")`.
- **Room:** Authenticated dispatcher sockets automatically join the `dispatchers` room.

### Server-to-Client Events

#### `driver:location:update`
Emitted only when an ingested point is both new (non-duplicate) and newer than the existing `latest_driver_locations.recorded_at`:

```json
{
  "driverId": "uuid",
  "driverCode": "DRIVER-001",
  "bookingId": "uuid",
  "latitude": 51.5074,
  "longitude": -0.1278,
  "accuracy": 8,
  "heading": 180,
  "speed": 12.5,
  "recordedAt": "2026-12-23T12:00:00.000Z"
}
```

#### `driver:status:update`
Emitted on driver login (`offline` → `available`/`on_trip`), driver logout (`offline`), booking start (`on_trip`), and booking complete (`available`):

```json
{
  "driverId": "uuid",
  "driverCode": "DRIVER-001",
  "status": "on_trip",
  "bookingId": "uuid-or-null",
  "bookingCode": "BOOKING-001-or-null",
  "bookingStatus": "active-or-null",
  "startedAt": "2026-12-23T11:55:00.000Z-or-null"
}
```

### Reconnection Behavior

The frontend Socket.IO client listens to `connect`/`disconnect` on `socket` and `reconnect_attempt`/`reconnect_error`/`reconnect_failed` on `socket.io` (the Socket.IO Manager). Whenever `connect` fires (including after a temporary disconnect), the dashboard re-fetches `GET /api/v1/dispatch/live-drivers` so missed updates are immediately reconciled.

---

## Quick End-to-End Test with curl

```bash
# 1. Login as driver1 and dispatcher
DRIVER_TOKEN=$(curl -s -X POST http://localhost:4000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"driver1@test.com","password":"password123"}' | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).token))")

DISPATCH_TOKEN=$(curl -s -X POST http://localhost:4000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"dispatcher@test.com","password":"password123"}' | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).token))")

# 2. Check active booking
curl -s http://localhost:4000/api/v1/drivers/me/active-booking \
  -H "Authorization: Bearer $DRIVER_TOKEN"

# 3. Post a GPS coordinate
NOW_ISO=$(node -e "console.log(new Date().toISOString())")
curl -s -X POST http://localhost:4000/api/v1/drivers/location \
  -H "Authorization: Bearer $DRIVER_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"driverId\":\"DRIVER-001\",\"bookingId\":\"BOOKING-001\",\"latitude\":51.5112,\"longitude\":-0.1225,\"accuracy\":6,\"heading\":95,\"speed\":11.2,\"recordedAt\":\"$NOW_ISO\"}"

# 4. Inspect live drivers and history as dispatcher
curl -s http://localhost:4000/api/v1/dispatch/live-drivers \
  -H "Authorization: Bearer $DISPATCH_TOKEN"

curl -s "http://localhost:4000/api/v1/drivers/DRIVER-001/location-history?bookingId=BOOKING-001" \
  -H "Authorization: Bearer $DISPATCH_TOKEN"
```
