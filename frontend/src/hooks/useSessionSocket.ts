'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import {
  SessionSocketManager,
  type SessionSocketState,
} from '../services/session-socket';

export interface UseSessionSocketResult {
  state: SessionSocketState;
  sessionId: string | null;
  error: string | null;
  roundTripTimeMs: number | null;
  isPingPending: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  sendPing: () => Promise<void>;
  manager: SessionSocketManager | null;
}

export function useSessionSocket(): UseSessionSocketResult {
  const [state, setState] = useState<SessionSocketState>('disconnected');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roundTripTimeMs, setRoundTripTimeMs] = useState<number | null>(null);
  const [isPingPending, setIsPingPending] = useState<boolean>(false);

  const isMountedRef = useRef<boolean>(true);
  const managerRef = useRef<SessionSocketManager | null>(null);

  if (!managerRef.current) {
    managerRef.current = new SessionSocketManager({
      onStateChange: (newState) => {
        if (isMountedRef.current) {
          setState(newState);
        }
      },
      onSessionReady: (ready) => {
        if (isMountedRef.current) {
          setSessionId(ready.sessionId);
        }
      },
      onError: (err) => {
        if (isMountedRef.current) {
          setError(err);
        }
      },
      onRoundTripMeasured: (rtt) => {
        if (isMountedRef.current) {
          setRoundTripTimeMs(Math.round(rtt * 10) / 10);
        }
      },
    });
  }

  const connect = useCallback(async () => {
    if (managerRef.current) {
      setError(null);
      await managerRef.current.connect();
    }
  }, []);

  const disconnect = useCallback(() => {
    if (managerRef.current) {
      managerRef.current.disconnect();
      setSessionId(null);
    }
  }, []);

  const sendPing = useCallback(async () => {
    if (!managerRef.current || isPingPending) return;
    setIsPingPending(true);
    try {
      await managerRef.current.sendPing();
    } catch (err) {
      if (isMountedRef.current) {
        setError(err instanceof Error ? err.message : 'Ping failed');
      }
    } finally {
      if (isMountedRef.current) {
        setIsPingPending(false);
      }
    }
  }, [isPingPending]);

  useEffect(() => {
    isMountedRef.current = true;

    const handlePageHide = () => {
      managerRef.current?.destroy();
    };

    window.addEventListener('pagehide', handlePageHide);

    return () => {
      isMountedRef.current = false;
      window.removeEventListener('pagehide', handlePageHide);
      managerRef.current?.destroy();
      managerRef.current = null;
    };
  }, []);

  return {
    state,
    sessionId,
    error,
    roundTripTimeMs,
    isPingPending,
    connect,
    disconnect,
    sendPing,
    manager: managerRef.current,
  };
}

