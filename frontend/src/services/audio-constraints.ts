/**
 * Shared browser microphone device validation & audio processing constraint utilities.
 * Imported via relative .ts extension so both Next.js and Node CLI suites execute cleanly.
 */

export interface AudioProcessingSettings {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
}

export interface StoredAudioInputConfig extends AudioProcessingSettings {
  selectedDeviceId: string | null;
}

export const DEFAULT_AUDIO_PROCESSING_SETTINGS: AudioProcessingSettings = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

const STORAGE_KEY = 'callsathi.audioInputConfig.v1';

export function loadAudioInputConfig(): StoredAudioInputConfig {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return {
      selectedDeviceId: null,
      ...DEFAULT_AUDIO_PROCESSING_SETTINGS,
    };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        selectedDeviceId: null,
        ...DEFAULT_AUDIO_PROCESSING_SETTINGS,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredAudioInputConfig>;
    return {
      selectedDeviceId:
        typeof parsed.selectedDeviceId === 'string' && parsed.selectedDeviceId.trim()
          ? parsed.selectedDeviceId.trim()
          : null,
      echoCancellation:
        typeof parsed.echoCancellation === 'boolean'
          ? parsed.echoCancellation
          : DEFAULT_AUDIO_PROCESSING_SETTINGS.echoCancellation,
      noiseSuppression:
        typeof parsed.noiseSuppression === 'boolean'
          ? parsed.noiseSuppression
          : DEFAULT_AUDIO_PROCESSING_SETTINGS.noiseSuppression,
      autoGainControl:
        typeof parsed.autoGainControl === 'boolean'
          ? parsed.autoGainControl
          : DEFAULT_AUDIO_PROCESSING_SETTINGS.autoGainControl,
    };
  } catch {
    return {
      selectedDeviceId: null,
      ...DEFAULT_AUDIO_PROCESSING_SETTINGS,
    };
  }
}

export function saveAudioInputConfig(config: StoredAudioInputConfig): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Verifies against enumerateDevices() (when supported & non-empty) that a selected deviceId
 * is physically present before calling getUserMedia(), preventing stale ghost device selection.
 */
export async function verifyAudioInputPresent(targetDeviceId?: string): Promise<void> {
  if (
    !targetDeviceId ||
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return;
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const audioInputs = devices.filter((d) => d.kind === 'audioinput' && Boolean(d.deviceId));
    if (audioInputs.length === 0) {
      // Permission might not be granted yet; let getUserMedia prompt normally.
      return;
    }
    const found = audioInputs.some((d) => d.deviceId === targetDeviceId);
    if (!found) {
      throw new DOMException(
        'The selected microphone is no longer connected.',
        'NotFoundError'
      );
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotFoundError') {
      throw err;
    }
    // Enumeration failures shouldn't block default capture
  }
}

/**
 * Builds consistent getUserMedia constraints using selected device and user processing toggles.
 */
export function buildAudioTrackConstraints(options: {
  targetDeviceId?: string;
  audioSettings?: Partial<AudioProcessingSettings>;
  monoIdeal?: boolean;
}): MediaTrackConstraints {
  const settings: AudioProcessingSettings = {
    echoCancellation:
      options.audioSettings?.echoCancellation ??
      DEFAULT_AUDIO_PROCESSING_SETTINGS.echoCancellation,
    noiseSuppression:
      options.audioSettings?.noiseSuppression ??
      DEFAULT_AUDIO_PROCESSING_SETTINGS.noiseSuppression,
    autoGainControl:
      options.audioSettings?.autoGainControl ??
      DEFAULT_AUDIO_PROCESSING_SETTINGS.autoGainControl,
  };

  const constraints: MediaTrackConstraints = {
    echoCancellation: { ideal: settings.echoCancellation },
    noiseSuppression: { ideal: settings.noiseSuppression },
    autoGainControl: { ideal: settings.autoGainControl },
  };

  if (options.monoIdeal) {
    constraints.channelCount = { ideal: 1 };
  }

  if (options.targetDeviceId) {
    constraints.deviceId = { exact: options.targetDeviceId };
  }

  return constraints;
}
