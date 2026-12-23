'use client';

import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import { hasValidCoords } from '@/lib/driverUtils';
import type { LiveDriver } from '@/lib/types';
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

interface FitBoundsOnceProps {
  drivers: LiveDriver[];
}

function FitBoundsOnce({ drivers }: FitBoundsOnceProps) {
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

interface MapProps {
  drivers: LiveDriver[];
  selectedDriverId: string | null;
  nowMs: number;
  onSelectDriver: (driverId: string) => void;
}

export default function Map({
  drivers,
  selectedDriverId,
  nowMs,
  onSelectDriver,
}: MapProps) {
  const mappableDrivers = drivers.filter(hasValidCoords);

  return (
    <MapContainer
      center={DEFAULT_CENTER}
      zoom={DEFAULT_ZOOM}
      className="h-full min-h-[420px] w-full z-0"
    >
      <TileLayer
        attribution="© OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBoundsOnce drivers={drivers} />
      {mappableDrivers.map((driver) => (
        <DriverMarker
          key={driver.driverId}
          driver={driver}
          selected={driver.driverId === selectedDriverId}
          nowMs={nowMs}
          onSelect={onSelectDriver}
        />
      ))}
    </MapContainer>
  );
}
