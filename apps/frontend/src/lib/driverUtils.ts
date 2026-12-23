import type { DriverStatus, LiveDriver } from './types';

export const STALE_THRESHOLD_MS = 30_000;

export const STATUS_COLORS: Record<DriverStatus, string> = {
  available: '#22c55e',
  on_trip: '#3b82f6',
  offline: '#9ca3af',
};

export const STATUS_BADGE_CLASSES: Record<DriverStatus, string> = {
  available: 'bg-emerald-100 text-emerald-800',
  on_trip: 'bg-blue-100 text-blue-800',
  offline: 'bg-slate-200 text-slate-700',
};

export function hasValidCoords<
  T extends Pick<LiveDriver, 'latitude' | 'longitude'>,
>(driver: T): driver is T & { latitude: number; longitude: number } {
  return (
    driver.latitude !== null &&
    driver.longitude !== null &&
    Number.isFinite(driver.latitude) &&
    Number.isFinite(driver.longitude)
  );
}

export function isDriverStale(driver: LiveDriver, nowMs: number): boolean {
  if (driver.status !== 'on_trip' || !driver.recordedAt) {
    return false;
  }
  const recordedMs = Date.parse(driver.recordedAt);
  if (Number.isNaN(recordedMs)) {
    return false;
  }
  return nowMs - recordedMs > STALE_THRESHOLD_MS;
}

export function formatRelativeTime(iso: string | null, nowMs: number): string {
  if (!iso) {
    return '—';
  }
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) {
    return '—';
  }
  const diffSeconds = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSeconds < 60) {
    return `${diffSeconds}s ago`;
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  return `${diffHours}h ago`;
}
