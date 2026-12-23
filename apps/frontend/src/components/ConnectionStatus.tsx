'use client';

import { useEffect, useState } from 'react';
import { getSocket } from '@/lib/socket';

type SocketState = 'connected' | 'reconnecting' | 'disconnected';

const STATE_CONFIG: Record<
  SocketState,
  { label: string; dotClass: string; badgeClass: string }
> = {
  connected: {
    label: 'Connected',
    dotClass: 'bg-emerald-500',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  reconnecting: {
    label: 'Reconnecting…',
    dotClass: 'bg-amber-500',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  disconnected: {
    label: 'Disconnected',
    dotClass: 'bg-red-500',
    badgeClass: 'border-red-200 bg-red-50 text-red-800',
  },
};

export default function ConnectionStatus() {
  const [status, setStatus] = useState<SocketState>('reconnecting');

  useEffect(() => {
    const socket = getSocket();
    const manager = socket.io;

    setStatus(socket.connected ? 'connected' : 'reconnecting');

    const handleConnect = () => setStatus('connected');
    const handleDisconnect = () => setStatus('disconnected');
    const handleReconnectAttempt = () => setStatus('reconnecting');
    const handleReconnectError = () => setStatus('reconnecting');
    const handleReconnectFailed = () => setStatus('disconnected');

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    manager.on('reconnect_attempt', handleReconnectAttempt);
    manager.on('reconnect_error', handleReconnectError);
    manager.on('reconnect_failed', handleReconnectFailed);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      manager.off('reconnect_attempt', handleReconnectAttempt);
      manager.off('reconnect_error', handleReconnectError);
      manager.off('reconnect_failed', handleReconnectFailed);
    };
  }, []);

  const cfg = STATE_CONFIG[status];

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${cfg.badgeClass}`}
    >
      <span className={`h-2 w-2 rounded-full ${cfg.dotClass}`} />
      <span>{cfg.label}</span>
    </div>
  );
}
