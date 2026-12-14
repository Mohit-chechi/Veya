'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import {
  DEFAULT_AUDIO_PROCESSING_SETTINGS,
  loadAudioInputConfig,
  saveAudioInputConfig,
  type AudioProcessingSettings,
} from '../services/audio-constraints';
import {
  MicrophoneManager,
  mapMediaError,
  type MicrophoneState,
  type MicrophoneErrorDetails,
  type AudioDiagnostics,
  type AudioInputDeviceInfo,
} from '../services/microphone';

export interface UseMicrophoneResult {
  state: MicrophoneState;
  subscribeLevel: (listener: (level: number) => void) => () => void;
  getLastLevel: () => number;
  error: MicrophoneErrorDetails | null;
  actualSampleRate: number | null;
  diagnostics: AudioDiagnostics;
  availableDevices: AudioInputDeviceInfo[];
  devicesHaveLabels: boolean;
  selectedDeviceId: string | null;
  audioSettings: AudioProcessingSettings;
  deviceNotice: string | null;
  isRefreshingDevices: boolean;
  start: (deviceId?: string, settingsOverride?: Partial<AudioProcessingSettings>) => Promise<void>;
  stop: () => void;
  resetError: () => void;
  selectDevice: (deviceId: string) => Promise<void>;
  updateAudioSettings: (patch: Partial<AudioProcessingSettings>) => void;
  refreshDevices: () => Promise<void>;
  unlockDeviceLabels: () => Promise<void>;
  toggleSilentDestination: (enabled: boolean) => void;
}

const initialDiagnostics: AudioDiagnostics = {
  audioContextState: 'uninitialized',
  sampleRate: null,
  trackLabel: null,
  trackReadyState: 'uninitialized',
  trackEnabled: null,
  trackMuted: null,
  rawRms: 0,
  peakAmplitude: 0,
  updateCount: 0,
  lastUpdateTime: null,
  hasSilentDestinationNode: false,
  observation: 'Idle (waiting to start)',
};

/**
 * React hook connecting UI components to the MicrophoneManager service.
 * Discovers physically present microphones automatically, validates configured
 * devices before calls/tests, persists audio input settings, and broadcasts
 * 22 Hz meter levels without React render churn.
 */
export function useMicrophone(): UseMicrophoneResult {
  const [state, setState] = useState<MicrophoneState>('idle');
  const [error, setError] = useState<MicrophoneErrorDetails | null>(null);
  const [actualSampleRate, setActualSampleRate] = useState<number | null>(null);
  const [diagnostics, setDiagnostics] = useState<AudioDiagnostics>(initialDiagnostics);
  const [availableDevices, setAvailableDevices] = useState<AudioInputDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [audioSettings, setAudioSettings] = useState<AudioProcessingSettings>(
    DEFAULT_AUDIO_PROCESSING_SETTINGS
  );
  const [deviceNotice, setDeviceNotice] = useState<string | null>(null);
  const [isRefreshingDevices, setIsRefreshingDevices] = useState<boolean>(false);

  const isMountedRef = useRef<boolean>(true);
  const managerRef = useRef<MicrophoneManager | null>(null);
  const lastLevelRef = useRef<number>(0);
  const levelListenersRef = useRef<Set<(level: number) => void>>(new Set());
  const selectedDeviceIdRef = useRef<string | null>(null);
  const audioSettingsRef = useRef<AudioProcessingSettings>(DEFAULT_AUDIO_PROCESSING_SETTINGS);

  if (!managerRef.current) {
    managerRef.current = new MicrophoneManager({
      onStateChange: (newState) => {
        if (isMountedRef.current) {
          setState(newState);
          if (newState !== 'active') {
            lastLevelRef.current = 0;
            for (const listener of levelListenersRef.current) {
              listener(0);
            }
          }
        }
      },
      onLevelChange: (level) => {
        if (isMountedRef.current) {
          lastLevelRef.current = level;
          for (const listener of levelListenersRef.current) {
            listener(level);
          }
        }
      },
      onError: (newError) => {
        if (isMountedRef.current) {
          setError(newError);
        }
      },
      onSampleRateChange: (rate) => {
        if (isMountedRef.current) {
          setActualSampleRate(rate);
        }
      },
      onDiagnosticsChange: (newDiag) => {
        if (isMountedRef.current) {
          setDiagnostics(newDiag);
        }
      },
    });
  }

  const subscribeLevel = useCallback((listener: (level: number) => void) => {
    levelListenersRef.current.add(listener);
    listener(lastLevelRef.current);
    return () => {
      levelListenersRef.current.delete(listener);
    };
  }, []);

  const getLastLevel = useCallback(() => lastLevelRef.current, []);

  const refreshDevices = useCallback(async () => {
    if (!managerRef.current) return;
    if (isMountedRef.current) {
      setIsRefreshingDevices(true);
    }
    try {
      const devices = await managerRef.current.getAvailableAudioInputs();
      if (!isMountedRef.current) return;
      setAvailableDevices(devices);

      const currentSelected = selectedDeviceIdRef.current;
      if (currentSelected) {
        const stillPresent = devices.some((d) => d.deviceId === currentSelected);
        if (!stillPresent) {
          selectedDeviceIdRef.current = null;
          setSelectedDeviceId(null);
          saveAudioInputConfig({
            selectedDeviceId: null,
            ...audioSettingsRef.current,
          });
          if (devices.length > 0) {
            setDeviceNotice('Previously selected microphone was disconnected; switched to available system default.');
          } else {
            setDeviceNotice('No microphone detected on this device.');
          }
        } else {
          setDeviceNotice(null);
        }
      } else {
        setDeviceNotice(null);
      }
    } finally {
      if (isMountedRef.current) {
        setIsRefreshingDevices(false);
      }
    }
  }, []);

  const unlockDeviceLabels = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      return;
    }

    setDeviceNotice(null);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      await refreshDevices();
    } catch (err: unknown) {
      if (isMountedRef.current) {
        const mapped = mapMediaError(err);
        setDeviceNotice(mapped.message);
      }
    } finally {
      if (stream) {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
        });
      }
    }
  }, [refreshDevices]);

  const start = useCallback(
    async (deviceId?: string, settingsOverride?: Partial<AudioProcessingSettings>) => {
      if (managerRef.current) {
        const target = deviceId || selectedDeviceIdRef.current || undefined;
        const effectiveSettings = settingsOverride ?? audioSettingsRef.current;
        await managerRef.current.start(target, effectiveSettings);
        await refreshDevices();
      }
    },
    [refreshDevices]
  );

  const stop = useCallback(() => {
    if (managerRef.current) {
      managerRef.current.stop();
    }
  }, []);

  const resetError = useCallback(() => {
    if (isMountedRef.current) {
      setError(null);
      setState('idle');
    }
  }, []);

  const selectDevice = useCallback(
    async (deviceId: string) => {
      const normalized = deviceId.trim() ? deviceId.trim() : null;
      selectedDeviceIdRef.current = normalized;
      setSelectedDeviceId(normalized);
      setDeviceNotice(null);
      saveAudioInputConfig({
        selectedDeviceId: normalized,
        ...audioSettingsRef.current,
      });

      if (managerRef.current && state === 'active') {
        managerRef.current.stop();
        await managerRef.current.start(normalized || undefined, audioSettingsRef.current);
        await refreshDevices();
      }
    },
    [state, refreshDevices]
  );

  const updateAudioSettings = useCallback((patch: Partial<AudioProcessingSettings>) => {
    const next: AudioProcessingSettings = {
      ...audioSettingsRef.current,
      ...patch,
    };
    audioSettingsRef.current = next;
    setAudioSettings(next);
    saveAudioInputConfig({
      selectedDeviceId: selectedDeviceIdRef.current,
      ...next,
    });
  }, []);

  const toggleSilentDestination = useCallback((enabled: boolean) => {
    if (managerRef.current) {
      managerRef.current.setSilentDestination(enabled);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;

    const stored = loadAudioInputConfig();
    selectedDeviceIdRef.current = stored.selectedDeviceId;
    audioSettingsRef.current = {
      echoCancellation: stored.echoCancellation,
      noiseSuppression: stored.noiseSuppression,
      autoGainControl: stored.autoGainControl,
    };
    setSelectedDeviceId(stored.selectedDeviceId);
    setAudioSettings(audioSettingsRef.current);

    void refreshDevices();

    const mediaDevices =
      typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    const handleDeviceChange = () => {
      void refreshDevices();
    };
    if (mediaDevices && typeof mediaDevices.addEventListener === 'function') {
      mediaDevices.addEventListener('devicechange', handleDeviceChange);
    }

    const handlePageHide = () => {
      managerRef.current?.destroy();
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      isMountedRef.current = false;
      if (mediaDevices && typeof mediaDevices.removeEventListener === 'function') {
        mediaDevices.removeEventListener('devicechange', handleDeviceChange);
      }
      window.removeEventListener('pagehide', handlePageHide);
      managerRef.current?.destroy();
    };
  }, [refreshDevices]);

  const devicesHaveLabels =
    availableDevices.length > 0 && availableDevices.every((d) => d.hasRealLabel);

  return {
    state,
    subscribeLevel,
    getLastLevel,
    error,
    actualSampleRate,
    diagnostics,
    availableDevices,
    devicesHaveLabels,
    selectedDeviceId,
    audioSettings,
    deviceNotice,
    isRefreshingDevices,
    start,
    stop,
    resetError,
    selectDevice,
    updateAudioSettings,
    refreshDevices,
    unlockDeviceLabels,
    toggleSilentDestination,
  };
}
