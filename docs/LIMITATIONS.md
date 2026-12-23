# Known Limitations & Migration Path

## 1. Browser-Only Driver Frontend

The driver GPS sender is implemented as a Next.js browser page (`/driver`) rather than a native iOS/Android application.

### Browser Geolocation vs. Native Mobile App

| Capability | Browser Prototype (`/driver`) | Native Mobile App (Future) |
|---|---|---|
| Background tracking | Requires browser tab to stay open and visible; OS/browser throttles or pauses timers when backgrounded | True background tracking via `expo-location` or `react-native-background-geolocation` |
| OS services | No Android foreground service or iOS background location modes | Android foreground service notification; iOS `Always` location permission + background modes |
| Permissions | Browser prompts per origin/session; HTTPS required outside `localhost` | Persistent OS-level permission management |
| Offline persistence | In-memory queue (max 50 entries); lost if tab closes | Durable SQLite / AsyncStorage offline queue surviving app restarts |
| Accuracy & battery | Limited by browser Geolocation API timer polling | Native fused location provider with motion/activity detection |
| Push notifications | Not supported in prototype | Native APNs / FCM dispatch assignment notifications |

### Migration Path to Native Mobile

The backend is already **mobile-ready** with no server-side changes required:
1. Reuse the exact `POST /api/v1/auth/login` JWT flow and `GET /api/v1/drivers/me/active-booking` contract.
2. Replace the browser `hooks/useGeolocation.ts` + `lib/api.ts` layer with a React Native / Expo background location service backed by SQLite queuing.
3. Keep the exact `POST /api/v1/drivers/location` JSON payload schema (`driverId`, `bookingId`, `latitude`, `longitude`, `accuracy`, `heading`, `speed`, `recordedAt`) and Socket.IO client contract unchanged.

---

## 2. Other Prototype Limitations

- **No driver/booking creation or assignment endpoints/UI:** User registration, driver onboarding, booking creation, and booking-to-driver assignment are intentionally out of scope for this prototype. Accounts, drivers, and bookings are pre-seeded via `apps/backend/scripts/seed.ts` (`npm run seed`) so the prototype focuses strictly on live GPS tracking, dispatch monitoring, trip `start`/`complete`, and route history.
- **No Redis cache:** `latest_driver_locations` is read directly from PostgreSQL. At 1,000+ active drivers, adding a Redis hash/cache for latest coordinates offloads dashboard reads.
- **Single backend instance:** Socket.IO uses the default in-memory adapter; horizontal scaling across multiple API nodes requires `@socket.io/redis-adapter`.
- **Skipped bonus features:** Geofencing, ETA calculation, smooth marker animation along roads, and push notifications are intentionally out of scope.
- **JWT stored in `sessionStorage`:** Chosen over `localStorage` so multiple driver tabs and a dispatcher tab can be demoed simultaneously in one browser without overwriting tokens; production deployments should use `HttpOnly` Secure cookies with refresh token rotation.
- **No refresh tokens:** Access tokens expire after `JWT_EXPIRES_IN` (`7d` by default), requiring re-login on expiry.
- **In-memory retry queue on `/driver`:** Closing or refreshing the driver tab discards queued unsent coordinates.
- **No marker animation:** Dashboard markers jump directly to newly received coordinates rather than interpolating smoothly.
- **Plaintext seed credentials in README:** Provided strictly for local demonstration and never for production environments.
- **Read endpoints are not rate-limited:** Rate limiting is enforced on `POST /auth/login` (`LOGIN_RATE_LIMIT_MAX`) and `POST /drivers/location` (`LOCATION_RATE_LIMIT_MAX`), not on read endpoints.
- **No audit log table:** Administrative actions and booking state changes are not written to a separate audit trail beyond timestamps and `driver_locations`.
- **Single PostgreSQL instance:** No read replicas or connection pooler (PgBouncer) in local Docker setup.
- **No local HTTPS:** Browser `navigator.geolocation` works on `http://localhost`, but any non-localhost deployment requires HTTPS.
- **Tab close does not auto-set driver `offline`:** Explicit Logout calls `POST /auth/logout` to mark the driver `offline`; closing the tab without logging out preserves the last status until logout or next login (a heartbeat presence timeout is a natural future improvement).
- **Location history response cap:** `GET /drivers/:driverId/location-history` returns at most the latest `limit` points (default `1000`, max `5000`; UI requests `2000`, ~2.8 hours at 5s intervals). Cursor-based pagination is a future improvement for multi-day history exports.
