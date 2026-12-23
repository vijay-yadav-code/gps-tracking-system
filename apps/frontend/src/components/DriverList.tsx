'use client';

import {
  formatRelativeTime,
  hasValidCoords,
  isDriverStale,
  STATUS_BADGE_CLASSES,
} from '@/lib/driverUtils';
import type { DriverStatus, LiveDriver } from '@/lib/types';

export type StatusFilter = 'all' | DriverStatus;

interface DriverListProps {
  drivers: LiveDriver[];
  selectedDriverId: string | null;
  searchQuery: string;
  statusFilter: StatusFilter;
  nowMs: number;
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (value: StatusFilter) => void;
  onSelectDriver: (driverId: string) => void;
}

export default function DriverList({
  drivers,
  selectedDriverId,
  searchQuery,
  statusFilter,
  nowMs,
  onSearchChange,
  onStatusFilterChange,
  onSelectDriver,
}: DriverListProps) {
  const q = searchQuery.trim().toLowerCase();
  const filtered = drivers.filter((driver) => {
    if (statusFilter !== 'all' && driver.status !== statusFilter) {
      return false;
    }
    if (!q) {
      return true;
    }
    return (
      driver.name.toLowerCase().includes(q) ||
      driver.driverCode.toLowerCase().includes(q) ||
      (driver.bookingCode ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:w-80 lg:border-r lg:border-b-0">
      <div className="space-y-3 border-b border-slate-200 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Drivers ({filtered.length})
          </h2>
        </div>

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search name, driver ID, booking..."
          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
        />

        <select
          aria-label="Filter drivers by status"
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value as StatusFilter)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
        >
          <option value="all">All statuses</option>
          <option value="available">Available</option>
          <option value="on_trip">On trip</option>
          <option value="offline">Offline</option>
        </select>
      </div>

      <div className="max-h-72 flex-1 divide-y divide-slate-100 overflow-y-auto lg:max-h-none">
        {filtered.length === 0 ? (
          <p className="p-4 text-sm text-slate-500">
            No drivers match your filter.
          </p>
        ) : (
          filtered.map((driver) => {
            const stale = isDriverStale(driver, nowMs);
            const selected = driver.driverId === selectedDriverId;
            const validCoords = hasValidCoords(driver);

            return (
              <button
                key={driver.driverId}
                type="button"
                onClick={() => onSelectDriver(driver.driverId)}
                className={`w-full px-4 py-3 text-left transition hover:bg-slate-50 ${
                  selected ? 'bg-blue-50/70' : 'bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {driver.name}
                    </div>
                    <div className="font-mono text-xs text-slate-500">
                      {driver.driverCode}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASSES[driver.status]}`}
                    >
                      {driver.status}
                    </span>
                    {stale && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                        Stale
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-2 space-y-0.5 text-xs text-slate-600">
                  <div>
                    Booking:{' '}
                    <span className="font-mono text-slate-800">
                      {driver.bookingCode ?? '—'}
                    </span>
                  </div>
                  <div className="font-mono text-slate-600">
                    {validCoords
                      ? `${driver.latitude.toFixed(5)}, ${driver.longitude.toFixed(5)}`
                      : '—'}
                  </div>
                  <div className="text-slate-500">
                    Updated: {formatRelativeTime(driver.recordedAt, nowMs)}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
