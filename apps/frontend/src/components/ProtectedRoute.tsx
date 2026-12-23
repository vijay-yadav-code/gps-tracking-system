'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { clearAuth, getToken, getUser } from '@/lib/auth';
import type { UserRole } from '@/lib/types';

interface ProtectedRouteProps {
  role?: UserRole;
  children: ReactNode;
}

export default function ProtectedRoute({ role, children }: ProtectedRouteProps) {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    const token = getToken();
    const user = getUser();

    if (!token || !user) {
      clearAuth();
      router.replace('/login');
      return;
    }

    if (role && user.role !== role) {
      router.replace(user.role === 'driver' ? '/driver' : '/dashboard');
      return;
    }

    setAuthorized(true);
  }, [role, router]);

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Verifying session...
      </div>
    );
  }

  return <>{children}</>;
}
