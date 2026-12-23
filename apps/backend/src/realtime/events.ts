import { getIO } from './socket';

export type DriverStatus = 'offline' | 'available' | 'on_trip';
export type BookingStatus = 'pending' | 'assigned' | 'active' | 'completed';

export interface DriverLocationUpdateEvent {
  driverId: string;
  driverCode: string;
  bookingId: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  recordedAt: string;
}

export interface DriverStatusUpdateEvent {
  driverId: string;
  driverCode: string;
  status: DriverStatus;
  bookingId: string | null;
  bookingCode: string | null;
  bookingStatus: BookingStatus | null;
  startedAt: string | null;
}

export function emitDriverLocation(payload: DriverLocationUpdateEvent): void {
  getIO()?.to('dispatchers').emit('driver:location:update', payload);
}

export function emitDriverStatus(payload: DriverStatusUpdateEvent): void {
  getIO()?.to('dispatchers').emit('driver:status:update', payload);
}
