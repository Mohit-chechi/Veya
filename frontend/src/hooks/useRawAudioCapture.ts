'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import type { AudioProcessingSettings } from '../services/audio-constraints';
import {
  RawAudioWorkletManager,
  type RawCaptureState,
  type RawCaptureErrorDetails,
  type RawAudioStatistics,
} from '../services/raw-audio-worklet';

export interface UseRawAudioCaptureResult {
  state: RawCaptureState;
  statistics: RawAudioStatistics;
  error: RawCaptureErrorDetails | null;
  start: (deviceId?: string, audioSettings?: Partial<AudioProcessingSettings>) => Promise<void>;
  stop: () => void;
  resetError: () => void;
}

const initialStatistics: RawAudioStatistics = {
  state: 'idle',
  sampleRate: null,
  channels: 1,
  blockCount: 0,
  sampleFrameCount: 0,
  durationSeconds: 0,
  rawRms: 0,
  peakAmplitude: 0,
  lastUpdateTime: null,
  observation: 'Idle (waiting to start)',
};

/**
 * React hook connecting UI components to the RawAudioWorkletManager.
 * Manages raw Float32 audio capture, statistics throttling, and safe unmount cleanup.
 */
export function useRawAudioCapture(): UseRawAudioCaptureResult {
  const [state, setState] = useState<RawCaptureState>('idle');
  const [statistics, setStatistics] = useState<RawAudioStatistics>(initialStatistics);
  const [error, setError] = useState<RawCaptureErrorDetails | null>(null);

  const isMountedRef = useRef<boolean>(true);
  const managerRef = useRef<RawAudioWorkletManager | null>(null);

  if (!managerRef.current) {
    managerRef.current = new RawAudioWorkletManager({
      onStateChange: (newState) => {
        if (isMountedRef.current) {
          setState(newState);
        }
      },
      onStatisticsChange: (newStats) => {
        if (isMountedRef.current) {
          setStatistics(newStats);
        }
      },
      onError: (newError) => {
        if (isMountedRef.current) {
          setError(newError);
        }
      },
    });
  }

  const start = useCallback(
    async (deviceId?: string, audioSettings?: Partial<AudioProcessingSettings>) => {
      if (managerRef.current) {
        await managerRef.current.start(deviceId, audioSettings);
      }
    },
    []
  );

  const stop = useCallback(() => {
    if (managerRef.current) {
      managerRef.current.stop();
    }
  }, []);

  const resetError = useCallback(() => {
    setError(null);
  }, []);

  // Cleanup on unmount or pagehide
  useEffect(() => {
    isMountedRef.current = true;

    const handlePageHide = () => {
      if (managerRef.current) {
        managerRef.current.destroy();
      }
    };

    window.addEventListener('pagehide', handlePageHide);

    return () => {
      isMountedRef.current = false;
      window.removeEventListener('pagehide', handlePageHide);
      if (managerRef.current) {
        managerRef.current.destroy();
      }
    };
  }, []);

  return {
    state,
    statistics,
    error,
    start,
    stop,
    resetError,
  };
}

