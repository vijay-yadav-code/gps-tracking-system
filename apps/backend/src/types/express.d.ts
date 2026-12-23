export interface AuthUser {
  id: string;
  role: 'driver' | 'dispatcher';
  name: string;
  driverId?: string;
  driverCode?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      validatedQuery?: unknown;
    }
  }
}

export {};
