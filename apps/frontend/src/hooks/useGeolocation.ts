'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';
import type { IngestLocationPayload, IngestLocationResponse } from '@/lib/types';

const MAX_QUEUE_SIZE = 50;
const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30_000;

export type BannerTone = 'green' | 'grey' | 'blue' | 'orange' | 'red';

export interface TrackingBanner {
  text: string;
  tone: BannerTone;
}

export interface CoordinatesSnapshot {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  recordedAt: string;
}

interface UseGeolocationOptions {
  driverCode: string | undefined;
  bookingCode: string | null | undefined;
  intervalMs: number;
  onUnauthorized: () => void;
  onBookingInactive: () => Promise<void> | void;
}

function sanitizeNullableNumber(
  value: number | null | undefined,
  min = 0,
  max = Number.POSITIVE_INFINITY
): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  if (value < min || value > max) {
    return null;
  }
  return value;
}

export function useGeolocation({
  driverCode,
  bookingCode,
  intervalMs,
  onUnauthorized,
  onBookingInactive,
}: UseGeolocationOptions) {
  const [trackingActive, setTrackingActive] = useState(false);
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [gpsSupported] = useState(
    typeof navigator !== 'undefined' && 'geolocation' in navigator
  );
  const [coords, setCoords] = useState<CoordinatesSnapshot | null>(null);
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);
  const [queueSize, setQueueSize] = useState(0);
  const [gpsStatus, setGpsStatus] = useState<TrackingBanner | null>(null);
  const [bookingStoppedNotice, setBookingStoppedNotice] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const trackingActiveRef = useRef(false);
  const intervalIdRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const backoffTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<IngestLocationPayload[]>([]);
  const flushingRef = useRef(false);
  const retryAttemptRef = useRef(0);

  const driverCodeRef = useRef(driverCode);
  const bookingCodeRef = useRef(bookingCode);
  const onUnauthorizedRef = useRef(onUnauthorized);
  const onBookingInactiveRef = useRef(onBookingInactive);

  useEffect(() => {
    driverCodeRef.current = driverCode;
  }, [driverCode]);

  useEffect(() => {
    bookingCodeRef.current = bookingCode;
  }, [bookingCode]);

  useEffect(() => {
    onUnauthorizedRef.current = onUnauthorized;
  }, [onUnauthorized]);

  useEffect(() => {
    onBookingInactiveRef.current = onBookingInactive;
  }, [onBookingInactive]);

  const clearTimers = useCallback(() => {
    if (intervalIdRef.current !== null) {
      clearInterval(intervalIdRef.current);
      intervalIdRef.current = null;
    }
    if (backoffTimerRef.current !== null) {
      clearTimeout(backoffTimerRef.current);
      backoffTimerRef.current = null;
    }
  }, []);

  const stopTracking = useCallback(
    (opts?: { keepBookingNotice?: boolean }) => {
      trackingActiveRef.current = false;
      setTrackingActive(false);
      clearTimers();
      queueRef.current = [];
      setQueueSize(0);
      retryAttemptRef.current = 0;
      setGpsStatus(null);
      if (!opts?.keepBookingNotice) {
        setBookingStoppedNotice(false);
      }
    },
    [clearTimers]
  );

  const stopPollingOnly = useCallback(() => {
    trackingActiveRef.current = false;
    setTrackingActive(false);
    if (intervalIdRef.current !== null) {
      clearInterval(intervalIdRef.current);
      intervalIdRef.current = null;
    }
    if (backoffTimerRef.current !== null) {
      clearTimeout(backoffTimerRef.current);
      backoffTimerRef.current = null;
    }
  }, []);

  const enqueuePayload = useCallback((payload: IngestLocationPayload) => {
    if (queueRef.current.length >= MAX_QUEUE_SIZE) {
      queueRef.current.shift();
    }
    queueRef.current.push(payload);
    setQueueSize(queueRef.current.length);
  }, []);

  const handleNonRetryableApiError = useCallback(
    (err: ApiError) => {
      if (err.status === 409 || err.code === 'BOOKING_NOT_ACTIVE') {
        stopTracking({ keepBookingNotice: true });
        setBookingStoppedNotice(true);
        setErrorMessage(null);
        void onBookingInactiveRef.current();
        return;
      }

      if (err.status === 401) {
        stopTracking();
        onUnauthorizedRef.current();
        return;
      }

      stopTracking();
      setErrorMessage(err.message);
    },
    [stopTracking]
  );

  const isTransientError = useCallback((err: unknown): boolean => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return true;
    }
    if (err instanceof ApiError) {
      return err.status >= 500 || err.status === 429;
    }
    // Network errors from fetch throw TypeError
    return true;
  }, []);

  const scheduleBackoffFlush = useCallback((flushFn: () => Promise<boolean>) => {
    if (backoffTimerRef.current !== null || !trackingActiveRef.current) {
      return;
    }
    const delay = Math.min(
      BASE_BACKOFF_MS * 2 ** retryAttemptRef.current,
      MAX_BACKOFF_MS
    );
    backoffTimerRef.current = setTimeout(() => {
      backoffTimerRef.current = null;
      if (trackingActiveRef.current && queueRef.current.length > 0) {
        void flushFn();
      }
    }, delay);
  }, []);

  const flushQueue = useCallback(async (): Promise<boolean> => {
    if (flushingRef.current) {
      return false;
    }
    if (queueRef.current.length === 0) {
      return true;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return false;
    }

    flushingRef.current = true;
    try {
      while (queueRef.current.length > 0) {
        const nextPayload = queueRef.current[0];
        try {
          await apiFetch<IngestLocationResponse>('/drivers/location', {
            method: 'POST',
            body: nextPayload,
          });
          queueRef.current.shift();
          setQueueSize(queueRef.current.length);
          setLastSentAt(new Date().toISOString());
          retryAttemptRef.current = 0;
        } catch (err) {
          if (err instanceof ApiError && !isTransientError(err)) {
            handleNonRetryableApiError(err);
            return false;
          }
          retryAttemptRef.current += 1;
          scheduleBackoffFlush(flushQueue);
          return false;
        }
      }
      return true;
    } finally {
      flushingRef.current = false;
    }
  }, [handleNonRetryableApiError, isTransientError, scheduleBackoffFlush]);

  const sendOrQueue = useCallback(
    async (payload: IngestLocationPayload) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueuePayload(payload);
        return;
      }

      if (queueRef.current.length > 0) {
        enqueuePayload(payload);
        await flushQueue();
        return;
      }

      try {
        await apiFetch<IngestLocationResponse>('/drivers/location', {
          method: 'POST',
          body: payload,
        });
        setLastSentAt(new Date().toISOString());
        setErrorMessage(null);
        retryAttemptRef.current = 0;
      } catch (err) {
        if (err instanceof ApiError && !isTransientError(err)) {
          handleNonRetryableApiError(err);
          return;
        }
        enqueuePayload(payload);
        retryAttemptRef.current += 1;
        scheduleBackoffFlush(flushQueue);
      }
    },
    [
      enqueuePayload,
      flushQueue,
      handleNonRetryableApiError,
      isTransientError,
      scheduleBackoffFlush,
    ]
  );

  const pollOnce = useCallback(() => {
    if (!trackingActiveRef.current) {
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      stopTracking();
      setErrorMessage('GPS not supported in this browser');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!trackingActiveRef.current) {
          return;
        }
        const currentDriverCode = driverCodeRef.current;
        const currentBookingCode = bookingCodeRef.current;
        if (!currentDriverCode || !currentBookingCode) {
          return;
        }

        const recordedAt = new Date().toISOString();
        const snapshot: CoordinatesSnapshot = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: sanitizeNullableNumber(pos.coords.accuracy, 0),
          heading: sanitizeNullableNumber(pos.coords.heading, 0, 360),
          speed: sanitizeNullableNumber(pos.coords.speed, 0),
          recordedAt,
        };

        setCoords(snapshot);
        setGpsStatus(null);

        void sendOrQueue({
          driverId: currentDriverCode,
          bookingId: currentBookingCode,
          ...snapshot,
        });
      },
      (geoErr) => {
        if (!trackingActiveRef.current) {
          return;
        }
        if (geoErr.code === 1) {
          setGpsStatus({ text: 'GPS permission denied', tone: 'red' });
        } else if (geoErr.code === 2) {
          setGpsStatus({ text: 'GPS unavailable', tone: 'red' });
        } else if (geoErr.code === 3) {
          setGpsStatus({ text: 'GPS timeout', tone: 'orange' });
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 4000,
        maximumAge: 0,
      }
    );
  }, [sendOrQueue, stopTracking]);

  const startTracking = useCallback(() => {
    if (!gpsSupported) {
      setErrorMessage('GPS not supported in this browser');
      return;
    }
    if (!driverCodeRef.current || !bookingCodeRef.current) {
      return;
    }

    clearTimers();
    setBookingStoppedNotice(false);
    setErrorMessage(null);
    setGpsStatus(null);
    trackingActiveRef.current = true;
    setTrackingActive(true);

    pollOnce();
    intervalIdRef.current = setInterval(pollOnce, intervalMs);
  }, [clearTimers, gpsSupported, intervalMs, pollOnce]);

  const flushBeforeBookingComplete = useCallback(async (): Promise<boolean> => {
    stopPollingOnly();
    if (queueRef.current.length === 0) {
      return true;
    }
    const flushed = await flushQueue();
    return flushed && queueRef.current.length === 0;
  }, [flushQueue, stopPollingOnly]);

  const clearQueue = useCallback(() => {
    queueRef.current = [];
    setQueueSize(0);
    retryAttemptRef.current = 0;
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      if (trackingActiveRef.current && queueRef.current.length > 0) {
        void flushQueue();
      }
    };
    const handleOffline = () => {
      setOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushQueue]);

  useEffect(() => {
    return () => {
      clearTimers();
      trackingActiveRef.current = false;
    };
  }, [clearTimers]);

  let banner: TrackingBanner;
  if (!gpsSupported) {
    banner = { text: 'GPS not supported in this browser', tone: 'red' };
  } else if (bookingStoppedNotice) {
    banner = {
      text: 'Booking completed or inactive — tracking stopped',
      tone: 'blue',
    };
  } else if (!online && (trackingActive || queueSize > 0)) {
    banner = { text: 'Network offline — queued, will retry', tone: 'orange' };
  } else if (gpsStatus) {
    banner = gpsStatus;
  } else if (queueSize > 0) {
    banner = {
      text: `Retrying failed updates (${queueSize} queued)`,
      tone: 'orange',
    };
  } else if (trackingActive) {
    banner = { text: 'Tracking active', tone: 'green' };
  } else {
    banner = { text: 'Tracking stopped', tone: 'grey' };
  }

  return {
    trackingActive,
    gpsSupported,
    online,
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
  };
}
