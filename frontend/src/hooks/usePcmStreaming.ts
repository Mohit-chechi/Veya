'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import type { AudioProcessingSettings } from '../services/audio-constraints';
import {
  PcmStreamingManager,
  type PcmStreamingState,
  type PcmStreamingStatistics,
} from '../services/pcm-streaming';
import { SessionSocketManager } from '../services/session-socket';
import { TARGET_PCM_METADATA } from '../services/pcm-converter';

export interface UsePcmStreamingResult {
  state: PcmStreamingState;
  statistics: PcmStreamingStatistics;
  error: string | null;
  start: (deviceId?: string, audioSettings?: Partial<AudioProcessingSettings>) => Promise<void>;
  stop: () => Promise<void>;
  resetError: () => void;
}

const initialStatistics: PcmStreamingStatistics = {
  state: 'idle',
  streamId: null,
  inputSampleRate: null,
  targetFormat: `${TARGET_PCM_METADATA.sampleRate} Hz, 16-bit mono PCM (LE)`,
  inputSampleFrames: 0,
  outputSampleFrames: 0,
  chunksSent: 0,
  bytesSent: 0,
  durationSeconds: 0,
  lastChunkTime: null,
  serverSummary: null,
  observation: 'Idle (waiting to start)',
};

/**
 * React hook connecting UI components to PcmStreamingManager.
 * Coordinates browser-to-backend 16 kHz PCM streaming over WebSocket,
 * server confirmation statistics, and safe unmount / pagehide teardown.
 */
export function usePcmStreaming(
  sessionSocket: SessionSocketManager | null
): UsePcmStreamingResult {
  const [state, setState] = useState<PcmStreamingState>('idle');
  const [statistics, setStatistics] = useState<PcmStreamingStatistics>(initialStatistics);
  const [error, setError] = useState<string | null>(null);

  const isMountedRef = useRef<boolean>(true);
  const managerRef = useRef<PcmStreamingManager | null>(null);

  // Initialize or re-bind manager when sessionSocket changes
  if (sessionSocket && (!managerRef.current || (managerRef.current as any).sessionSocket !== sessionSocket)) {
    if (managerRef.current) {
      managerRef.current.destroy();
    }
    managerRef.current = new PcmStreamingManager(sessionSocket, {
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
        await managerRef.current.start(deviceId, undefined, audioSettings);
      } else {
        setError('WebSocket session manager is not available.');
      }
    },
    []
  );

  const stop = useCallback(async () => {
    if (managerRef.current) {
      await managerRef.current.stop();
    }
  }, []);

  const resetError = useCallback(() => {
    setError(null);
  }, []);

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
    statistics,
    error,
    start,
    stop,
    resetError,
  };
}

