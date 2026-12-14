'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import type { AudioProcessingSettings } from '../services/audio-constraints';
import {
  PcmConversionManager,
  type PcmConversionState,
  type PcmConversionErrorDetails,
  type PcmConversionStatistics,
} from '../services/pcm-conversion';
import { TARGET_PCM_METADATA } from '../services/pcm-converter';

export interface UsePcmConversionResult {
  state: PcmConversionState;
  statistics: PcmConversionStatistics;
  error: PcmConversionErrorDetails | null;
  start: (deviceId?: string, audioSettings?: Partial<AudioProcessingSettings>) => Promise<void>;
  stop: () => void;
  resetError: () => void;
}

const initialStatistics: PcmConversionStatistics = {
  state: 'idle',
  inputSampleRate: null,
  targetFormat: `${TARGET_PCM_METADATA.sampleRate} Hz, 16-bit mono PCM (LE)`,
  inputSampleFrames: 0,
  outputSampleFrames: 0,
  chunksProduced: 0,
  bytesProduced: 0,
  durationSeconds: 0,
  lastChunkTime: null,
  observation: 'Idle (waiting to start)',
};

/**
 * React hook connecting UI components to the PcmConversionManager.
 * Manages streaming sample-rate conversion to 16 kHz 16-bit mono PCM,
 * throttled statistics updates, and unmount / pagehide cleanup.
 */
export function usePcmConversion(): UsePcmConversionResult {
  const [state, setState] = useState<PcmConversionState>('idle');
  const [statistics, setStatistics] = useState<PcmConversionStatistics>(initialStatistics);
  const [error, setError] = useState<PcmConversionErrorDetails | null>(null);

  const isMountedRef = useRef<boolean>(true);
  const managerRef = useRef<PcmConversionManager | null>(null);

  if (!managerRef.current) {
    managerRef.current = new PcmConversionManager({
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

