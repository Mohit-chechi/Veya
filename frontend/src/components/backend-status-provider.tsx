'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import {
  checkBackendHealth,
  type BackendHealthData,
  type HealthStatus,
} from '@/api/health';

interface BackendStatusContextValue {
  status: HealthStatus;
  healthData: BackendHealthData | null;
  errorMessage: string | null;
  lastCheckedAt: Date | null;
  runHealthCheck: () => Promise<void>;
}

const BackendStatusContext = createContext<BackendStatusContextValue | null>(null);

export function BackendStatusProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<HealthStatus>('checking');
  const [healthData, setHealthData] = useState<BackendHealthData | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);

  const activeControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);

  const runHealthCheck = useCallback(async () => {
    if (activeControllerRef.current) {
      activeControllerRef.current.abort();
    }

    const currentSeq = ++requestSeqRef.current;
    const controller = new AbortController();
    activeControllerRef.current = controller;

    setStatus('checking');
    setErrorMessage(null);

    try {
      const outcome = await checkBackendHealth(controller.signal);
      if (currentSeq === requestSeqRef.current) {
        setStatus(outcome.status);
        setHealthData(outcome.data);
        setErrorMessage(outcome.errorMessage);
        setLastCheckedAt(outcome.checkedAt);
      }
    } catch (err: unknown) {
      if (currentSeq === requestSeqRef.current) {
        setStatus('unavailable');
        setHealthData(null);
        setErrorMessage(err instanceof Error ? err.message : 'Unknown connection error');
        setLastCheckedAt(new Date());
      }
    } finally {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    void runHealthCheck();
    return () => {
      activeControllerRef.current?.abort();
    };
  }, [runHealthCheck]);

  return (
    <MotionConfig reducedMotion="user">
      <BackendStatusContext.Provider
        value={{
          status,
          healthData,
          errorMessage,
          lastCheckedAt,
          runHealthCheck,
        }}
      >
        {children}
      </BackendStatusContext.Provider>
    </MotionConfig>
  );
}

export function useBackendStatus(): BackendStatusContextValue {
  const ctx = useContext(BackendStatusContext);
  if (!ctx) {
    throw new Error('useBackendStatus must be used within BackendStatusProvider');
  }
  return ctx;
}
