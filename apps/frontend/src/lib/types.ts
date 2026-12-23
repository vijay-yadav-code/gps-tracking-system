export type UserRole = 'driver' | 'dispatcher';
export type DriverStatus = 'offline' | 'available' | 'on_trip';
export type BookingStatus = 'pending' | 'assigned' | 'active' | 'completed';

export interface AuthUser {
  id: string;
  role: UserRole;
  name: string;
  driverId?: string;
  driverCode?: string;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface MeResponse {
  user: AuthUser;
}

export interface DriverBooking {
  id: string;
  bookingCode: string;
  status: BookingStatus;
  startedAt: string | null;
}

export interface ActiveBookingResponse {
  booking: DriverBooking | null;
}

export interface BookingActionResponse {
  booking: {
    id: string;
    bookingCode: string;
    driverId: string | null;
    status: BookingStatus;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
  };
}

export interface LiveDriver {
  driverId: string;
  driverCode: string;
  name: string;
  status: DriverStatus;
  bookingId: string | null;
  bookingCode: string | null;
  bookingStatus: BookingStatus | null;
  startedAt: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  recordedAt: string | null;
}

export interface LiveDriversResponse {
  drivers: LiveDriver[];
}

export interface LocationHistoryPoint {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  recordedAt: string;
}

export interface LocationHistoryResponse {
  driverId: string;
  bookingId: string | null;
  points: LocationHistoryPoint[];
}

export interface IngestLocationPayload {
  driverId: string;
  bookingId: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  recordedAt: string;
}

export type IngestLocationResponse =
  | {
      accepted: true;
      appliedToLatest: boolean;
      id: number;
      recordedAt: string;
    }
  | {
      accepted: false;
      reason: 'duplicate';
    };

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
