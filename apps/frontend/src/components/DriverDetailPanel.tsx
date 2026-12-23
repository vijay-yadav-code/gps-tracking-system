'use client';

import Link from 'next/link';
import {
  formatRelativeTime,
  hasValidCoords,
  isDriverStale,
  STATUS_BADGE_CLASSES,
} from '@/lib/driverUtils';
import type { LiveDriver } from '@/lib/types';

interface DriverDetailPanelProps {
  driver: LiveDriver | null;
  nowMs: number;
}

function formatMetric(value: number | null, suffix = '', digits = 1): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  return `${value.toFixed(digits)}${suffix}`;
}

export default function DriverDetailPanel({
  driver,
  nowMs,
}: DriverDetailPanelProps) {
  if (!driver) {
    return (
      <aside className="w-full shrink-0 border-t border-slate-200 bg-white p-5 lg:w-[300px] lg:border-t-0 lg:border-l">
        <h2 className="text-sm font-semibold text-slate-900">Driver Details</h2>
        <p className="mt-3 text-sm text-slate-500">
          Select a driver from the list or map to view details.
        </p>
      </aside>
    );
  }

  const stale = isDriverStale(driver, nowMs);
  const validCoords = hasValidCoords(driver);
  const historyHref = driver.bookingId
    ? `/dashboard/history?driverId=${encodeURIComponent(driver.driverId)}&bookingId=${encodeURIComponent(driver.bookingId)}`
    : `/dashboard/history?driverId=${encodeURIComponent(driver.driverId)}`;

  return (
    <aside className="flex w-full shrink-0 flex-col justify-between border-t border-slate-200 bg-white p-5 lg:w-[300px] lg:border-t-0 lg:border-l">
      <div className="space-y-5">
        <div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {driver.name}
              </h2>
              <p className="font-mono text-xs text-slate-500">
                {driver.driverCode}
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASSES[driver.status]}`}
            >
              {driver.status}
            </span>
          </div>

          {stale && (
            <div className="mt-2 inline-block rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
              Stale GPS (&gt;30s)
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <div className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Booking
          </div>
          <dl className="mt-2 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Code</dt>
              <dd className="font-mono font-medium text-slate-900">
                {driver.bookingCode ?? '—'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Status</dt>
              <dd className="font-medium text-slate-900">
                {driver.bookingStatus ?? '—'}
              </dd>
            </div>
            {driver.startedAt && (
              <div className="flex justify-between">
                <dt className="text-slate-500">Started</dt>
                <dd className="text-slate-900">
                  {new Date(driver.startedAt).toLocaleTimeString()}
                </dd>
              </div>
            )}
          </dl>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <div className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Location
          </div>
          {validCoords ? (
            <dl className="mt-2 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500">Latitude</dt>
                <dd className="font-mono text-slate-900">
                  {driver.latitude.toFixed(6)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Longitude</dt>
                <dd className="font-mono text-slate-900">
                  {driver.longitude.toFixed(6)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Accuracy</dt>
                <dd className="font-mono text-slate-900">
                  {formatMetric(driver.accuracy, ' m')}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Speed</dt>
                <dd className="font-mono text-slate-900">
                  {formatMetric(driver.speed, ' m/s', 2)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Heading</dt>
                <dd className="font-mono text-slate-900">
                  {formatMetric(driver.heading, '°')}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Last update</dt>
                <dd className="text-slate-900">
                  {formatRelativeTime(driver.recordedAt, nowMs)}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-xs text-slate-500">
              No coordinates recorded yet
            </p>
          )}
        </div>
      </div>

      <div className="mt-6">
        <Link
          href={historyHref}
          className="block w-full rounded-lg bg-slate-900 px-4 py-2.5 text-center text-sm font-medium text-white transition hover:bg-slate-800"
        >
          View history →
        </Link>
      </div>
    </aside>
  );
}
