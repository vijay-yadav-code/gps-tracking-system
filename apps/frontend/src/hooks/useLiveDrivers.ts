'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import type {
  DriverLocationUpdateEvent,
  DriverStatusUpdateEvent,
  LiveDriver,
  LiveDriversResponse,
} from '@/lib/types';

interface UseLiveDriversOptions {
  onUnauthorized: () => void;
}

export function useLiveDrivers({ onUnauthorized }: UseLiveDriversOptions) {
  const [driversMap, setDriversMap] = useState<Record<string, LiveDriver>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDrivers = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<LiveDriversResponse>('/dispatch/live-drivers');
      const nextMap: Record<string, LiveDriver> = {};
      for (const driver of res.drivers) {
        nextMap[driver.driverId] = driver;
      }
      setDriversMap(nextMap);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Failed to load live drivers'
      );
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void fetchDrivers();

    const socket = getSocket();

    const handleConnect = () => {
      void fetchDrivers();
    };

    const handleConnectError = (err: Error) => {
      if (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN') {
        onUnauthorized();
      }
    };

    const handleLocationUpdate = (event: DriverLocationUpdateEvent) => {
      setDriversMap((prev) => {
        const existing = prev[event.driverId];
        if (!existing) {
          void fetchDrivers();
          return prev;
        }
        if (
          existing.recordedAt &&
          Date.parse(event.recordedAt) < Date.parse(existing.recordedAt)
        ) {
          return prev;
        }
        return {
          ...prev,
          [event.driverId]: {
            ...existing,
            bookingId: event.bookingId,
            latitude: event.latitude,
            longitude: event.longitude,
            accuracy: event.accuracy,
            heading: event.heading,
            speed: event.speed,
            recordedAt: event.recordedAt,
          },
        };
      });
    };

    const handleStatusUpdate = (event: DriverStatusUpdateEvent) => {
      setDriversMap((prev) => {
        const existing = prev[event.driverId];
        if (!existing) {
          void fetchDrivers();
          return prev;
        }
        return {
          ...prev,
          [event.driverId]: {
            ...existing,
            status: event.status,
            bookingId: event.bookingId,
            bookingCode: event.bookingCode,
            bookingStatus: event.bookingStatus,
            startedAt: event.startedAt,
          },
        };
      });
    };

    socket.on('connect', handleConnect);
    socket.on('connect_error', handleConnectError);
    socket.on('driver:location:update', handleLocationUpdate);
    socket.on('driver:status:update', handleStatusUpdate);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('connect_error', handleConnectError);
      socket.off('driver:location:update', handleLocationUpdate);
      socket.off('driver:status:update', handleStatusUpdate);
    };
  }, [fetchDrivers, onUnauthorized]);

  return {
    driversMap,
    drivers: Object.values(driversMap),
    loading,
    error,
    refetch: fetchDrivers,
  };
}
