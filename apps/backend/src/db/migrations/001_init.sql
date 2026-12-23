-- Up Migration
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('driver', 'dispatcher')),
  name          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE drivers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  driver_code  TEXT UNIQUE NOT NULL,
  status       TEXT NOT NULL DEFAULT 'offline'
               CHECK (status IN ('offline','available','on_trip')),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE bookings (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code TEXT UNIQUE NOT NULL,
  driver_id    UUID REFERENCES drivers(id),
  status       TEXT NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending','assigned','active','completed')),
  started_at   TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enforce at most one concurrent active booking per driver at the DB level
CREATE UNIQUE INDEX idx_bookings_one_active_per_driver
  ON bookings (driver_id)
  WHERE status = 'active';

CREATE TABLE driver_locations (
  id          BIGSERIAL PRIMARY KEY,
  driver_id   UUID NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  booking_id  UUID REFERENCES bookings(id),
  latitude    DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude   DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy    DOUBLE PRECISION,
  heading     DOUBLE PRECISION CHECK (heading IS NULL OR (heading BETWEEN 0 AND 360)),
  speed       DOUBLE PRECISION CHECK (speed IS NULL OR speed >= 0),
  recorded_at TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (driver_id, recorded_at)
);

-- Note: UNIQUE (driver_id, recorded_at) already creates the B-tree index used for forward/backward (DESC) scans per driver.
CREATE INDEX idx_driver_locations_booking
  ON driver_locations (booking_id, recorded_at);

CREATE TABLE latest_driver_locations (
  driver_id    UUID PRIMARY KEY REFERENCES drivers(id) ON DELETE CASCADE,
  booking_id   UUID REFERENCES bookings(id),
  latitude     DOUBLE PRECISION NOT NULL,
  longitude    DOUBLE PRECISION NOT NULL,
  accuracy     DOUBLE PRECISION,
  heading      DOUBLE PRECISION,
  speed        DOUBLE PRECISION,
  recorded_at  TIMESTAMPTZ NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Down Migration
DROP TABLE IF EXISTS latest_driver_locations;
DROP TABLE IF EXISTS driver_locations;
DROP INDEX IF EXISTS idx_bookings_one_active_per_driver;
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS drivers;
DROP TABLE IF EXISTS users;
