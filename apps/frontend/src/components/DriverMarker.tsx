'use client';

import L from 'leaflet';
import { useMemo } from 'react';
import { Marker, Tooltip } from 'react-leaflet';
import { isDriverStale, STATUS_COLORS } from '@/lib/driverUtils';
import type { LiveDriver } from '@/lib/types';

interface DriverMarkerProps {
  driver: LiveDriver & { latitude: number; longitude: number };
  selected: boolean;
  nowMs: number;
  onSelect: (driverId: string) => void;
}

export default function DriverMarker({
  driver,
  selected,
  nowMs,
  onSelect,
}: DriverMarkerProps) {
  const stale = isDriverStale(driver, nowMs);
  const fillColor = STATUS_COLORS[driver.status];

  const icon = useMemo(() => {
    const borderColor = stale ? '#f59e0b' : selected ? '#0f172a' : '#ffffff';
    const borderWidth = stale || selected ? 3 : 2;
    const size = selected ? 20 : 16;

    return L.divIcon({
      className: 'gps-driver-marker',
      html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${fillColor};border:${borderWidth}px solid ${borderColor};box-shadow:0 1px 4px rgba(0,0,0,0.35);"></div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
  }, [fillColor, selected, stale]);

  const zIndexOffset = selected
    ? 1000
    : driver.status === 'on_trip'
      ? 500
      : driver.status === 'available'
        ? 300
        : 0;

  return (
    <Marker
      position={[driver.latitude, driver.longitude]}
      icon={icon}
      zIndexOffset={zIndexOffset}
      eventHandlers={{
        click: () => onSelect(driver.driverId),
      }}
    >
      <Tooltip direction="top" offset={[0, -8]}>
        <div className="text-xs">
          <div className="font-semibold">
            {driver.name} ({driver.driverCode})
          </div>
          <div>
            Status: {driver.status}
            {stale ? ' · Stale GPS' : ''}
          </div>
          {driver.bookingCode && <div>Booking: {driver.bookingCode}</div>}
        </div>
      </Tooltip>
    </Marker>
  );
}
