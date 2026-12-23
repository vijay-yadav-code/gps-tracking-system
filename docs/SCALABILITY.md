# How This Scales to 1,000+ Active Drivers

## 1. Capacity Math

- **Target fleet:** `1,000` active drivers reporting once every `5 seconds`
- **Sustained ingestion rate:** `1,000 / 5 = 200 writes/second`
- **Peak burst (reconnect flushes):** `~500–1,000 req/s` when drivers reconnect after transient cellular drops
- **History growth:** `200 rows/s × 3,600 s/hr = 720,000 rows/hour` (~17.3M rows/day at continuous 1,000-driver load)

The current single-node Express + PostgreSQL architecture handles the sustained `200 req/s` target load cleanly (verified in the load test below). Scaling reliably beyond 1,000+ concurrent drivers and multi-month history requires the targeted upgrades below.

---

## 2. Bottlenecks & Scaling Strategy

1. **Database writes (`driver_locations`):**
   - Buffer incoming coordinates for `500ms–1s` in a flush worker and perform multi-row `INSERT` or PostgreSQL `COPY` batches instead of one transaction per ping.
   - Tune `pg.Pool` (`max: 20` per instance) behind PgBouncer.
   - Use **PostgreSQL declarative monthly range partitioning** on `driver_locations (recorded_at)` once the table grows past ~50M rows so old partitions can be archived or dropped with zero vacuum pressure.

2. **Dashboard reads (`latest_driver_locations`):**
   - Already O(1) per driver via the dedicated `latest_driver_locations` table.
   - At 1,000+ active drivers or high dispatcher concurrency, maintain latest coordinates in **Redis** (`HSET driver:latest <driverId> <json>` or per-driver keys) and serve `GET /dispatch/live-drivers` from Redis while asynchronously persisting to PostgreSQL.

3. **Socket.IO fan-out:**
   - Replace the default in-memory Socket.IO adapter with `@socket.io/redis-adapter` so any API instance can broadcast to all connected dispatchers.
   - Enable sticky sessions at the load balancer (ALB / Nginx) for WebSocket upgrade handshakes.
   - Keep broadcasts scoped exclusively to the `dispatchers` room.

4. **Stateless backend horizontal scaling:**
   - Express API instances hold no per-user session state (JWT auth is stateless). Run `N` instances behind Nginx or AWS ALB with auto-scaling on CPU/event-loop lag.

5. **History query isolation:**
   - Route heavy `GET /drivers/:driverId/location-history` queries to a **PostgreSQL read replica** via PgBouncer so long route scans never compete with real-time ingestion writes.

6. **Backpressure & abuse protection:**
   - Per-driver rate limiting (`LOCATION_RATE_LIMIT_MAX`, default `120 req/min`), strict timestamp skew bounds (`>24h` stale and `>5m` future rejected before touching DB), and client-side exponential backoff (`1s → 30s`).

7. **Cross-instance event distribution:**
   - Use Redis Pub/Sub between ingestion workers and Socket.IO gateways so ingestion scaling and WebSocket connection scaling decouple cleanly.

---

## 3. Load Test Results (`autocannon`)

Tested via `apps/backend/scripts/load-test.js`:
- **Setup:** Provisioned `120` dedicated test drivers (`LT-DRIVER-001`..`120`) with active bookings and pre-signed JWTs, sending unique monotonically increasing `recordedAt` timestamps and varying coordinates across `60` concurrent HTTP connections for `30 seconds` at `overallRate: 200` (simulating 1,000 drivers updating every 5s without duplicate conflicts or rate-limit blocks).

```text
Provisioned 120 load-test drivers. Starting 30s load test at 200 req/s...

┌─────────┬──────┬───────┬────────┬────────┬──────────┬──────────┬────────┐
│ Stat    │ 2.5% │ 50%   │ 97.5%  │ 99%    │ Avg      │ Stdev    │ Max    │
├─────────┼──────┼───────┼────────┼────────┼──────────┼──────────┼────────┤
│ Latency │ 2 ms │ 30 ms │ 308 ms │ 396 ms │ 46.01 ms │ 67.21 ms │ 489 ms │
└─────────┴──────┴───────┴────────┴────────┴──────────┴──────────┴────────┘
┌───────────┬─────────┬─────────┬────────┬────────┬────────┬─────────┬─────────┐
│ Stat      │ 1%      │ 2.5%    │ 50%    │ 97.5%  │ Avg    │ Stdev   │ Min     │
├───────────┼─────────┼─────────┼────────┼────────┼────────┼─────────┼─────────┤
│ Req/Sec   │ 184     │ 184     │ 200    │ 212    │ 200.1  │ 5.38    │ 184     │
├───────────┼─────────┼─────────┼────────┼────────┼─────────┼─────────┤
│ Bytes/Sec │ 98.1 kB │ 98.1 kB │ 106 kB │ 113 kB │ 106 kB │ 2.85 kB │ 98.1 kB │
└───────────┴─────────┴─────────┴────────┴────────┴────────┴─────────┴─────────┘

6k requests in 30.2s, 3.19 MB read
Summary: 2xx=6003 non2xx=0 errors=0 timeouts=0 req/s=200.1 p99=396ms
```

All `6,003` requests executed the full auth + Zod validation + booking/driver verification + dual-table PostgreSQL transaction + Socket.IO emit pipeline with **0 failed requests, 0 errors, 0 timeouts, 30 ms median latency, and 396 ms p99 latency**.
