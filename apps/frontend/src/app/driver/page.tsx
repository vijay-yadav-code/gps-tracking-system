'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { useGeolocation, type BannerTone } from '@/hooks/useGeolocation';
import { ApiError, apiFetch } from '@/lib/api';
import { clearAuth, getUser } from '@/lib/auth';
import { disconnectSocket } from '@/lib/socket';
import type {
  ActiveBookingResponse,
  AuthUser,
  BookingActionResponse,
  DriverBooking,
  MeResponse,
} from '@/lib/types';

const BANNER_STYLES: Record<BannerTone, string> = {
  green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  grey: 'border-slate-200 bg-slate-100 text-slate-700',
  blue: 'border-blue-200 bg-blue-50 text-blue-800',
  orange: 'border-amber-200 bg-amber-50 text-amber-800',
  red: 'border-red-200 bg-red-50 text-red-800',
};

function formatNumber(value: number | null | undefined, digits = 5): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return value.toFixed(digits);
}

function DriverPageContent() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(() => getUser());
  const [booking, setBooking] = useState<DriverBooking | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [bookingActionLoading, setBookingActionLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [intervalMs, setIntervalMs] = useState(5000);

  const handleUnauthorized = useCallback(() => {
    disconnectSocket();
    clearAuth();
    router.replace('/login');
  }, [router]);

  const refreshActiveBooking = useCallback(async () => {
    const res = await apiFetch<ActiveBookingResponse>('/drivers/me/active-booking');
    setBooking(res.booking);
  }, []);

  const {
    trackingActive,
    gpsSupported,
    coords,
    lastSentAt,
    queueSize,
    banner,
    errorMessage,
    startTracking,
    stopTracking,
    flushBeforeBookingComplete,
    clearQueue,
    setBookingStoppedNotice,
  } = useGeolocation({
    driverCode: user?.driverCode,
    bookingCode: booking?.bookingCode ?? null,
    intervalMs,
    onUnauthorized: handleUnauthorized,
    onBookingInactive: refreshActiveBooking,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadInitialData() {
      setLoading(true);
      setLoadError(null);
      try {
        const [meRes, bookingRes] = await Promise.all([
          apiFetch<MeResponse>('/auth/me'),
          apiFetch<ActiveBookingResponse>('/drivers/me/active-booking'),
        ]);
        if (!cancelled) {
          setUser(meRes.user);
          setBooking(bookingRes.booking);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Failed to load driver details'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadInitialData();
    return () => {
      cancelled = true;
    };
  }, [handleUnauthorized]);

  async function handleLogout() {
    setLoggingOut(true);
    stopTracking();
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // Best-effort logout
    } finally {
      disconnectSocket();
      clearAuth();
      router.replace('/login');
    }
  }

  async function handleStartTrip() {
    if (!booking) return;
    setActionError(null);
    setBookingActionLoading(true);
    try {
      const res = await apiFetch<BookingActionResponse>(
        `/bookings/${encodeURIComponent(booking.id)}/start`,
        { method: 'POST' }
      );
      setBooking({
        id: res.booking.id,
        bookingCode: res.booking.bookingCode,
        status: res.booking.status,
        startedAt: res.booking.startedAt,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      setActionError(err instanceof Error ? err.message : 'Failed to start trip');
    } finally {
      setBookingActionLoading(false);
    }
  }

  async function handleCompleteTrip() {
    if (!booking) return;
    setActionError(null);
    setBookingActionLoading(true);
    try {
      const flushed = await flushBeforeBookingComplete();
      if (!flushed) {
        setActionError(
          'Failed to flush pending GPS updates before completing trip. Please retry when online.'
        );
        return;
      }

      await apiFetch<BookingActionResponse>(
        `/bookings/${encodeURIComponent(booking.id)}/complete`,
        { method: 'POST' }
      );
      clearQueue();
      setBookingStoppedNotice(true);
      await refreshActiveBooking();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      setActionError(err instanceof Error ? err.message : 'Failed to complete trip');
    } finally {
      setBookingActionLoading(false);
    }
  }

  const clampedIntervalValid = intervalMs >= 1000 && intervalMs <= 20000;
  const canStartTracking =
    !loading &&
    gpsSupported &&
    !trackingActive &&
    Boolean(booking) &&
    clampedIntervalValid &&
    !bookingActionLoading;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Driver GPS Console
            </h1>
            <p className="text-sm text-slate-600">
              {user ? `${user.name} (${user.driverCode ?? '—'})` : 'Loading driver...'}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <a
              href="/login"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              New Tab Login ↗
            </a>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
            >
              {loggingOut ? 'Logging out...' : 'Logout'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${BANNER_STYLES[banner.tone]}`}
        >
          {banner.text}
        </div>

        {(loadError || actionError || errorMessage) && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {loadError ?? actionError ?? errorMessage}
          </div>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Current Booking
              </h2>
              {loading ? (
                <p className="mt-1 text-sm text-slate-500">Loading booking...</p>
              ) : booking ? (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                  <span className="font-mono font-semibold text-slate-900">
                    {booking.bookingCode}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                      booking.status === 'active'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {booking.status}
                  </span>
                  {booking.startedAt && (
                    <span className="text-xs text-slate-500">
                      Started {new Date(booking.startedAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-sm text-slate-500">
                  No active booking. Tracking disabled.
                </p>
              )}
            </div>

            {booking && (
              <div className="flex items-center gap-2">
                {booking.status === 'assigned' && (
                  <button
                    type="button"
                    onClick={handleStartTrip}
                    disabled={bookingActionLoading}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    {bookingActionLoading ? 'Starting...' : 'Start Trip'}
                  </button>
                )}
                {booking.status === 'active' && (
                  <button
                    type="button"
                    onClick={handleCompleteTrip}
                    disabled={bookingActionLoading}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {bookingActionLoading ? 'Completing...' : 'Complete Trip'}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            GPS Tracking Controls
          </h2>

          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end">
            <div>
              <label
                htmlFor="intervalMs"
                className="block text-sm font-medium text-slate-700"
              >
                Update interval (ms)
              </label>
              <input
                id="intervalMs"
                type="number"
                min={1000}
                max={20000}
                step={500}
                disabled={trackingActive}
                value={intervalMs}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setIntervalMs(Number.isFinite(val) ? val : 5000);
                }}
                className="mt-1 w-40 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
              />
              <p className="mt-1 text-xs text-slate-500">Min 1000ms, max 20000ms</p>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={startTracking}
                disabled={!canStartTracking}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Start Tracking
              </button>
              <button
                type="button"
                onClick={() => stopTracking()}
                disabled={!trackingActive}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Stop Tracking
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Live Telemetry
          </h2>

          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-xs font-medium text-slate-500">Latitude</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {formatNumber(coords?.latitude)}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-xs font-medium text-slate-500">Longitude</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {formatNumber(coords?.longitude)}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-xs font-medium text-slate-500">Accuracy (m)</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {formatNumber(coords?.accuracy, 1)}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-xs font-medium text-slate-500">Speed (m/s)</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {formatNumber(coords?.speed, 2)}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-xs font-medium text-slate-500">Heading (°)</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {formatNumber(coords?.heading, 1)}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-xs font-medium text-slate-500">Retry Queue</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {queueSize}
              </dd>
            </div>
          </dl>

          <p className="mt-4 text-xs text-slate-500">
            Last sent:{' '}
            {lastSentAt ? new Date(lastSentAt).toLocaleTimeString() : 'Never'}
          </p>
        </section>
      </main>
    </div>
  );
}

export default function DriverPage() {
  return (
    <ProtectedRoute role="driver">
      <DriverPageContent />
    </ProtectedRoute>
  );
}
