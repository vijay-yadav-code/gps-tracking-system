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

// Wired to Socket.IO in Commit #10; remains a safe no-op when Socket.IO is not initialized.
export function emitDriverLocation(_payload: DriverLocationUpdateEvent): void {}

export function emitDriverStatus(_payload: DriverStatusUpdateEvent): void {}
