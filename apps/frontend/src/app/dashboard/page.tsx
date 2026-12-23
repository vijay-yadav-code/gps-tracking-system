'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import DriverDetailPanel from '@/components/DriverDetailPanel';
import DriverList, { type StatusFilter } from '@/components/DriverList';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ApiError, apiFetch } from '@/lib/api';
import { clearAuth } from '@/lib/auth';
import { disconnectSocket } from '@/lib/socket';
import type { LiveDriver, LiveDriversResponse } from '@/lib/types';

const Map = dynamic(() => import('@/components/Map'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[420px] items-center justify-center bg-slate-100 text-sm text-slate-500">
      Loading map...
    </div>
  ),
});

function DashboardPageContent() {
  const router = useRouter();
  const [driversMap, setDriversMap] = useState<Record<string, LiveDriver>>({});
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const fetchDrivers = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<LiveDriversResponse>('/dispatch/live-drivers');
      const nextMap: Record<string, LiveDriver> = {};
      for (const d of res.drivers) {
        nextMap[d.driverId] = d;
      }
      setDriversMap(nextMap);
      setSelectedDriverId((prev) => prev ?? res.drivers[0]?.driverId ?? null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        disconnectSocket();
        clearAuth();
        router.replace('/login');
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Failed to load live drivers'
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void fetchDrivers();
  }, [fetchDrivers]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  function handleLogout() {
    disconnectSocket();
    clearAuth();
    router.replace('/login');
  }

  const drivers = Object.values(driversMap);
  const selectedDriver = selectedDriverId
    ? driversMap[selectedDriverId] ?? null
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:h-screen lg:overflow-hidden">
      <header className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            Dispatch Live Map
          </h1>
          <p className="text-xs text-slate-500">
            Real-time chauffeur GPS monitoring
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          Logout
        </button>
      </header>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between border-b border-red-200 bg-red-50 px-5 py-2 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void fetchDrivers()}
            className="rounded border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-1 flex-col overflow-hidden lg:flex-row">
        <DriverList
          drivers={drivers}
          selectedDriverId={selectedDriverId}
          searchQuery={searchQuery}
          statusFilter={statusFilter}
          nowMs={nowMs}
          onSearchChange={setSearchQuery}
          onStatusFilterChange={setStatusFilter}
          onSelectDriver={setSelectedDriverId}
        />

        <main className="relative flex-1 bg-slate-100">
          {loading ? (
            <div className="flex h-full min-h-[420px] items-center justify-center text-sm text-slate-500">
              Loading drivers...
            </div>
          ) : (
            <Map
              drivers={drivers}
              selectedDriverId={selectedDriverId}
              nowMs={nowMs}
              onSelectDriver={setSelectedDriverId}
            />
          )}
        </main>

        <DriverDetailPanel driver={selectedDriver} nowMs={nowMs} />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <ProtectedRoute role="dispatcher">
      <DashboardPageContent />
    </ProtectedRoute>
  );
}
