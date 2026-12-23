'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ApiError, apiFetch } from '@/lib/api';
import { clearAuth } from '@/lib/auth';
import { disconnectSocket } from '@/lib/socket';
import type { LocationHistoryPoint, LocationHistoryResponse } from '@/lib/types';

const HISTORY_LIMIT = 2000;

const Map = dynamic(() => import('@/components/Map'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[420px] items-center justify-center bg-slate-100 text-sm text-slate-500">
      Loading map...
    </div>
  ),
});

function HistoryPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const driverId = searchParams.get('driverId');
  const bookingId = searchParams.get('bookingId');

  const [scope, setScope] = useState<'booking' | 'all'>(
    bookingId ? 'booking' : 'all'
  );
  const [points, setPoints] = useState<LocationHistoryPoint[]>([]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setScope(bookingId ? 'booking' : 'all');
  }, [bookingId]);

  const fetchHistory = useCallback(async () => {
    if (!driverId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setFocusedIndex(null);

    try {
      const params = new URLSearchParams({ limit: String(HISTORY_LIMIT) });
      if (scope === 'booking' && bookingId) {
        params.set('bookingId', bookingId);
      }

      const res = await apiFetch<LocationHistoryResponse>(
        `/drivers/${encodeURIComponent(driverId)}/location-history?${params.toString()}`
      );
      setPoints(res.points);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        disconnectSocket();
        clearAuth();
        router.replace('/login');
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Failed to load location history'
      );
    } finally {
      setLoading(false);
    }
  }, [bookingId, driverId, router, scope]);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:h-screen lg:overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
        <div className="flex items-center gap-4">
          <Link
            href="/dashboard"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            ← Back to Dashboard
          </Link>
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Location History
            </h1>
            <p className="font-mono text-xs text-slate-500">
              Driver: {driverId ?? '—'}
              {scope === 'booking' && bookingId ? ` · Booking: ${bookingId}` : ''}
            </p>
          </div>
        </div>

        {bookingId && (
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setScope('booking')}
              className={`rounded-md px-3 py-1.5 transition ${
                scope === 'booking'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Selected booking
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded-md px-3 py-1.5 transition ${
                scope === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All driver history
            </button>
          </div>
        )}
      </header>

      {!driverId ? (
        <div className="p-6">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Missing <code className="font-mono">driverId</code> query parameter.{' '}
            <Link href="/dashboard" className="underline">
              Return to dashboard
            </Link>
            .
          </div>
        </div>
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="flex items-center justify-between border-b border-red-200 bg-red-50 px-5 py-2 text-sm text-red-700"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void fetchHistory()}
                className="rounded border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                Retry
              </button>
            </div>
          )}

          {points.length === HISTORY_LIMIT && (
            <div className="border-b border-blue-200 bg-blue-50 px-5 py-2 text-xs text-blue-800">
              Showing the latest {HISTORY_LIMIT.toLocaleString()} recorded route points.
            </div>
          )}

          <div className="flex flex-1 flex-col overflow-hidden lg:flex-row">
            <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:w-80 lg:border-r lg:border-b-0">
              <div className="border-b border-slate-200 px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Route Points ({points.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Click any point to center the map.
                </p>
              </div>

              <div className="max-h-72 flex-1 divide-y divide-slate-100 overflow-y-auto lg:max-h-none">
                {loading ? (
                  <p className="p-4 text-sm text-slate-500">
                    Loading history...
                  </p>
                ) : points.length === 0 ? (
                  <p className="p-4 text-sm text-slate-500">
                    No location history for this driver/booking.
                  </p>
                ) : (
                  points.map((pt, idx) => {
                    const active = idx === focusedIndex;
                    return (
                      <button
                        key={`${pt.recordedAt}-${idx}`}
                        type="button"
                        onClick={() => setFocusedIndex(idx)}
                        className={`w-full px-4 py-2.5 text-left transition hover:bg-slate-50 ${
                          active ? 'bg-blue-50' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-900">
                            #{idx + 1} ·{' '}
                            {new Date(pt.recordedAt).toLocaleTimeString()}
                          </span>
                          {idx === 0 && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                              Start
                            </span>
                          )}
                          {idx === points.length - 1 && points.length > 1 && (
                            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-800">
                              End
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-slate-600">
                          {pt.latitude.toFixed(5)}, {pt.longitude.toFixed(5)}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            <main className="relative flex-1 bg-slate-100">
              {loading ? (
                <div className="flex h-full min-h-[420px] items-center justify-center text-sm text-slate-500">
                  Loading route map...
                </div>
              ) : points.length === 0 ? (
                <div className="flex h-full min-h-[420px] items-center justify-center p-6 text-sm text-slate-500">
                  No location history for this driver/booking.
                </div>
              ) : (
                <Map
                  historyPoints={points}
                  focusedPointIndex={focusedIndex}
                />
              )}
            </main>
          </div>
        </>
      )}
    </div>
  );
}

export default function HistoryPage() {
  return (
    <ProtectedRoute role="dispatcher">
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
            Loading history view...
          </div>
        }
      >
        <HistoryPageContent />
      </Suspense>
    </ProtectedRoute>
  );
}
