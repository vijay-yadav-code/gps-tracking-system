'use client';

import L from 'leaflet';
import { useEffect, useMemo, useRef } from 'react';
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
} from 'react-leaflet';
import { hasValidCoords } from '@/lib/driverUtils';
import type { LiveDriver, LocationHistoryPoint } from '@/lib/types';
import DriverMarker from './DriverMarker';

// Fix Leaflet default icon asset paths under Next.js bundling
delete (L.Icon.Default.prototype as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const DEFAULT_CENTER: [number, number] = [51.5074, -0.1278];
const DEFAULT_ZOOM = 12;

function createPinIcon(color: string, size = 16) {
  return L.divIcon({
    className: 'gps-route-marker',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function FitDriversOnce({ drivers }: { drivers: LiveDriver[] }) {
  const map = useMap();
  const hasFittedRef = useRef(false);

  useEffect(() => {
    if (hasFittedRef.current || drivers.length === 0) {
      return;
    }

    const withCoords = drivers.filter(hasValidCoords);
    hasFittedRef.current = true;

    if (withCoords.length === 0) {
      return;
    }

    if (withCoords.length === 1) {
      map.setView([withCoords[0].latitude, withCoords[0].longitude], 13);
      return;
    }

    const bounds = L.latLngBounds(
      withCoords.map((d) => [d.latitude, d.longitude] as [number, number])
    );
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
  }, [drivers, map]);

  return null;
}

function HistoryViewportController({
  points,
  focusedPointIndex,
}: {
  points: LocationHistoryPoint[];
  focusedPointIndex: number | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (points.length === 0) {
      return;
    }
    if (points.length === 1) {
      map.setView([points[0].latitude, points[0].longitude], 14);
      return;
    }
    const bounds = L.latLngBounds(
      points.map((p) => [p.latitude, p.longitude] as [number, number])
    );
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
  }, [points, map]);

  useEffect(() => {
    if (
      focusedPointIndex === null ||
      focusedPointIndex < 0 ||
      focusedPointIndex >= points.length
    ) {
      return;
    }
    const pt = points[focusedPointIndex];
    map.setView([pt.latitude, pt.longitude], Math.max(map.getZoom(), 15), {
      animate: true,
    });
  }, [focusedPointIndex, points, map]);

  return null;
}

interface MapProps {
  drivers?: LiveDriver[];
  selectedDriverId?: string | null;
  nowMs?: number;
  onSelectDriver?: (driverId: string) => void;
  historyPoints?: LocationHistoryPoint[];
  focusedPointIndex?: number | null;
}

export default function Map({
  drivers = [],
  selectedDriverId = null,
  nowMs = Date.now(),
  onSelectDriver,
  historyPoints,
  focusedPointIndex = null,
}: MapProps) {
  const isHistoryMode = historyPoints !== undefined;
  const mappableDrivers = drivers.filter(hasValidCoords);

  const startIcon = useMemo(() => createPinIcon('#22c55e', 18), []);
  const endIcon = useMemo(() => createPinIcon('#ef4444', 18), []);
  const focusIcon = useMemo(() => createPinIcon('#2563eb', 16), []);

  const startPoint = historyPoints?.[0] ?? null;
  const endPoint =
    historyPoints && historyPoints.length > 1
      ? historyPoints[historyPoints.length - 1]
      : null;
  const focusedPoint =
    historyPoints &&
    focusedPointIndex !== null &&
    focusedPointIndex >= 0 &&
    focusedPointIndex < historyPoints.length
      ? historyPoints[focusedPointIndex]
      : null;

  return (
    <MapContainer
      center={DEFAULT_CENTER}
      zoom={DEFAULT_ZOOM}
      className="z-0 h-full min-h-[420px] w-full"
    >
      <TileLayer
        attribution="© OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {!isHistoryMode && (
        <>
          <FitDriversOnce drivers={drivers} />
          {onSelectDriver &&
            mappableDrivers.map((driver) => (
              <DriverMarker
                key={driver.driverId}
                driver={driver}
                selected={driver.driverId === selectedDriverId}
                nowMs={nowMs}
                onSelect={onSelectDriver}
              />
            ))}
        </>
      )}

      {isHistoryMode && historyPoints && (
        <>
          <HistoryViewportController
            points={historyPoints}
            focusedPointIndex={focusedPointIndex}
          />

          {historyPoints.length > 1 && (
            <Polyline
              positions={historyPoints.map(
                (p) => [p.latitude, p.longitude] as [number, number]
              )}
              pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.85 }}
            />
          )}

          {startPoint && (
            <Marker
              position={[startPoint.latitude, startPoint.longitude]}
              icon={startIcon}
            >
              <Tooltip direction="top" offset={[0, -8]}>
                <div className="text-xs">
                  <div className="font-semibold">Start</div>
                  <div>{new Date(startPoint.recordedAt).toLocaleString()}</div>
                </div>
              </Tooltip>
            </Marker>
          )}

          {endPoint && (
            <Marker
              position={[endPoint.latitude, endPoint.longitude]}
              icon={endIcon}
            >
              <Tooltip direction="top" offset={[0, -8]}>
                <div className="text-xs">
                  <div className="font-semibold">End</div>
                  <div>{new Date(endPoint.recordedAt).toLocaleString()}</div>
                </div>
              </Tooltip>
            </Marker>
          )}

          {focusedPoint && (
            <Marker
              position={[focusedPoint.latitude, focusedPoint.longitude]}
              icon={focusIcon}
            >
              <Tooltip direction="top" offset={[0, -8]} permanent>
                <div className="text-xs font-medium">
                  {new Date(focusedPoint.recordedAt).toLocaleTimeString()}
                </div>
              </Tooltip>
            </Marker>
          )}
        </>
      )}
    </MapContainer>
  );
}
