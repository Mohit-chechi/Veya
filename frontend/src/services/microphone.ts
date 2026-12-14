/**
 * CallSathi Browser Microphone Service (V2C2 Debug & Diagnostics).
 *
 * Handles:
 * - Requesting microphone access with preference constraints (audio only, no video).
 * - Real-time input level measurement via Web Audio API (AnalyserNode RMS).
 * - Silent GainNode(0) destination path to ensure the Web Audio clock pulls frames
 *   on platforms (e.g. Windows Chromium) that require a destination connection.
 * - Comprehensive developer diagnostics: AudioContext state, track properties,
 *   raw RMS (6 decimals), peak amplitude, update counter, and device selection.
 * - Lifecycle management, attempt sequencing, and early cancellation.
 * - Idempotent resource teardown on Stop, unmount, or device disconnection.
 * - Categorized DOMException error mapping.
 *
 * Strict isolation:
 * - When connected to destination for clocking, gain is set strictly to 0.0
 *   (zero audible monitoring, zero acoustic feedback).
 * - Does not stream audio or transmit over network.
 */

import {
  buildAudioTrackConstraints,
  verifyAudioInputPresent,
  type AudioProcessingSettings,
} from './audio-constraints.ts';

export type MicrophoneState =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'stopping'
  | 'error';

export type MicrophoneErrorCode =
  | 'PERMISSION_DENIED'
  | 'DEVICE_NOT_FOUND'
  | 'DEVICE_BUSY'
  | 'CONSTRAINTS_UNSATISFIED'
  | 'INSECURE_CONTEXT'
  | 'NOT_SUPPORTED'
  | 'AUDIO_CONTEXT_FAILED'
  | 'TRACK_DISCONNECTED'
  | 'UNKNOWN';

export interface MicrophoneErrorDetails {
  code: MicrophoneErrorCode;
  message: string;
  originalErrorName?: string;
}

export interface AudioDiagnostics {
  audioContextState: AudioContextState | 'uninitialized';
  sampleRate: number | null;
  trackLabel: string | null;
  trackReadyState: MediaStreamTrackState | 'uninitialized';
  trackEnabled: boolean | null;
  trackMuted: boolean | null;
  rawRms: number;
  peakAmplitude: number;
  updateCount: number;
  lastUpdateTime: string | null;
  hasSilentDestinationNode: boolean;
  observation: string;
}

export interface AudioInputDeviceInfo {
  deviceId: string;
  label: string;
  hasRealLabel: boolean;
}

export interface MicrophoneCallbacks {
  onStateChange: (state: MicrophoneState) => void;
  onLevelChange: (level: number) => void;
  onError: (error: MicrophoneErrorDetails | null) => void;
  onSampleRateChange?: (sampleRate: number | null) => void;
  onDiagnosticsChange?: (diagnostics: AudioDiagnostics) => void;
}

/**
 * Maps browser DOMExceptions and standard Errors to understandable, user-friendly messages.
 */
export function mapMediaError(error: unknown): MicrophoneErrorDetails {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return {
          code: 'PERMISSION_DENIED',
          message:
            'Microphone access was denied or dismissed. Please allow microphone permissions in your browser settings (e.g. clicking the site/lock icon in your URL address bar) and retry.',
          originalErrorName: error.name,
        };
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return {
          code: 'DEVICE_NOT_FOUND',
          message:
            'No microphone was detected on this device. Please connect a microphone and retry.',
          originalErrorName: error.name,
        };
      case 'NotReadableError':
      case 'TrackStartError':
        return {
          code: 'DEVICE_BUSY',
          message:
            'Microphone is unavailable or in use by another application. Please close other software using the microphone and retry.',
          originalErrorName: error.name,
        };
      case 'OverconstrainedError':
        return {
          code: 'CONSTRAINTS_UNSATISFIED',
          message:
            'The requested microphone audio settings could not be satisfied by your device.',
          originalErrorName: error.name,
        };
      case 'SecurityError':
        return {
          code: 'INSECURE_CONTEXT',
          message:
            'Microphone access is restricted on insecure origins. Browsers require HTTPS (or localhost for development).',
          originalErrorName: error.name,
        };
      default:
        break;
    }
  }

  if (error instanceof Error) {
    return {
      code: 'UNKNOWN',
      message: error.message || 'An unexpected error occurred while accessing the microphone.',
      originalErrorName: error.name,
    };
  }

  return {
    code: 'UNKNOWN',
    message: 'An unknown error occurred while accessing the microphone.',
  };
}

export class MicrophoneManager {
  private state: MicrophoneState = 'idle';
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private silentGainNode: GainNode | null = null;
  private animationFrameId: number | null = null;
  private attemptSeq: number = 0;
  private isPendingPermission: boolean = false;
  private boundTrackEndedHandler: (() => void) | null = null;
  private boundTrackMuteHandler: (() => void) | null = null;
  private boundTrackUnmuteHandler: (() => void) | null = null;
  private actualSampleRate: number | null = null;
  private callbacks: MicrophoneCallbacks;

  // Diagnostics state
  private updateCount: number = 0;
  private lastRms: number = 0;
  private lastPeak: number = 0;
  private lastUpdateTime: string | null = null;
  private useSilentDestination: boolean = true;
  private selectedDeviceId: string | null = null;

  constructor(callbacks: MicrophoneCallbacks) {
    this.callbacks = callbacks;
  }

  public getState(): MicrophoneState {
    return this.state;
  }

  public getActualSampleRate(): number | null {
    return this.actualSampleRate;
  }

  public isUsingSilentDestination(): boolean {
    return this.useSilentDestination;
  }

  public getSelectedDeviceId(): string | null {
    return this.selectedDeviceId;
  }

  private setState(newState: MicrophoneState): void {
    this.state = newState;
    this.callbacks.onStateChange(newState);
    this.emitDiagnostics();
  }

  /**
   * Helper to enumerate available audio input devices (without storing device IDs in logs).
   */
  public async getAvailableAudioInputs(): Promise<AudioInputDeviceInfo[]> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.enumerateDevices !== 'function'
    ) {
      return [];
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter(
        (d) => d.kind === 'audioinput' && typeof d.deviceId === 'string' && d.deviceId.length > 0
      );
      return audioInputs.map((d, index) => ({
        deviceId: d.deviceId,
        label: d.label?.trim() || `Microphone ${index + 1} (Grant access to inspect name)`,
        hasRealLabel: Boolean(d.label && d.label.trim().length > 0),
      }));
    } catch {
      return [];
    }
  }

  /**
   * Toggles the silent destination path (source -> analyser -> gain(0) -> destination).
   * Safe to call while active to immediately test whether destination clocking is required.
   */
  public setSilentDestination(enable: boolean): void {
    this.useSilentDestination = enable;
    if (this.state === 'active' && this.audioContext && this.analyserNode) {
      if (enable && !this.silentGainNode) {
        try {
          const silentGain = this.audioContext.createGain();
          silentGain.gain.value = 0.0;
          this.analyserNode.connect(silentGain);
          silentGain.connect(this.audioContext.destination);
          this.silentGainNode = silentGain;
        } catch {}
      } else if (!enable && this.silentGainNode) {
        try {
          this.silentGainNode.disconnect();
        } catch {}
        this.silentGainNode = null;
      }
    }
    this.emitDiagnostics();
  }

  /**
   * Generates and emits the current diagnostics snapshot.
   */
  private emitDiagnostics(): void {
    if (!this.callbacks.onDiagnosticsChange) return;

    const audioTrack = this.stream?.getAudioTracks()[0] || null;

    let observation = 'Idle (waiting to start)';
    if (this.state === 'requesting') {
      observation = 'Requesting browser microphone permission...';
    } else if (this.state === 'stopping') {
      observation = 'Stopping capture and releasing audio resources...';
    } else if (this.state === 'error') {
      observation = 'Capture error occurred. See error details above.';
    } else if (this.state === 'active') {
      if (this.audioContext?.state !== 'running') {
        observation = `AudioContext state is "${this.audioContext?.state}". Audio pipeline is not actively running.`;
      } else if (audioTrack?.muted) {
        observation =
          'Microphone track is muted by system, hardware, or privacy settings.';
      } else if (this.lastRms === 0 && this.lastPeak === 0) {
        observation =
          'No signal detected: Analyser is returning digital zeros (0.000000).';
      } else if (this.lastRms > 0 && Math.round(this.lastRms * 4.0 * 100) === 0) {
        observation =
          'Low signal detected: Audio is quiet and rounds to 0% on standard scale.';
      } else {
        observation = 'Microphone signal detected and actively analyzing.';
      }
    }

    const snapshot: AudioDiagnostics = {
      audioContextState: this.audioContext?.state || 'uninitialized',
      sampleRate: this.actualSampleRate,
      trackLabel: audioTrack?.label || null,
      trackReadyState: audioTrack?.readyState || 'uninitialized',
      trackEnabled: audioTrack ? audioTrack.enabled : null,
      trackMuted: audioTrack ? audioTrack.muted : null,
      rawRms: this.lastRms,
      peakAmplitude: this.lastPeak,
      updateCount: this.updateCount,
      lastUpdateTime: this.lastUpdateTime,
      hasSilentDestinationNode: this.silentGainNode !== null,
      observation,
    };

    this.callbacks.onDiagnosticsChange(snapshot);
  }

  /**
   * Initiates microphone permission request and audio processing pipeline.
   * Safe against concurrent calls, partial initialization failures, and late responses.
   *
   * @param targetDeviceId Optional specific audio deviceId to capture.
   */
  public async start(
    targetDeviceId?: string,
    audioSettings?: Partial<AudioProcessingSettings>
  ): Promise<void> {
    // If already active or requesting, ignore duplicate calls
    if (this.state === 'active' || this.isPendingPermission) {
      return;
    }

    // 1. Check API availability
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.setState('error');
      this.callbacks.onError({
        code: 'NOT_SUPPORTED',
        message:
          'Microphone capture is not supported in this browser. Please use a modern browser such as Chrome, Edge, or Firefox.',
      });
      return;
    }

    // 2. Check secure context (localhost or HTTPS)
    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === '[::1]');
    if (typeof window !== 'undefined' && !window.isSecureContext && !isLocalhost) {
      this.setState('error');
      this.callbacks.onError({
        code: 'INSECURE_CONTEXT',
        message:
          'Microphone access requires a secure context (HTTPS, or localhost for development).',
      });
      return;
    }

    const currentAttempt = ++this.attemptSeq;
    this.isPendingPermission = true;
    this.setState('requesting');
    this.callbacks.onError(null);

    const audioConstraints = buildAudioTrackConstraints({
      targetDeviceId,
      audioSettings,
    });
    if (targetDeviceId) {
      this.selectedDeviceId = targetDeviceId;
    }

    const constraints: MediaStreamConstraints = {
      audio: audioConstraints,
      video: false,
    };

    let stream: MediaStream | null = null;
    try {
      await verifyAudioInputPresent(targetDeviceId);
      stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err: unknown) {
      // If user cancelled or superseded while permission was pending, discard error
      if (currentAttempt !== this.attemptSeq) {
        return;
      }
      this.setState('error');
      this.callbacks.onError(mapMediaError(err));
      return;
    } finally {
      this.isPendingPermission = false;
    }

    // Check if Stop was clicked or unmounted while getUserMedia was resolving
    if (currentAttempt !== this.attemptSeq) {
      if (stream) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {}
        });
      }
      return;
    }

    // 3. AudioContext & AnalyserNode setup
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      if (!AudioContextClass) {
        throw new Error('Web Audio API (AudioContext) is not supported in this browser.');
      }

      const audioContext = new AudioContextClass();

      // Account for browser autoplay / suspended state
      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }

      // Check once more in case cancellation occurred during resume()
      if (currentAttempt !== this.attemptSeq) {
        try {
          audioContext.close().catch(() => {});
        } catch {}
        if (stream) {
          stream.getTracks().forEach((track) => {
            try {
              track.stop();
            } catch {}
          });
        }
        return;
      }

      const sourceNode = audioContext.createMediaStreamSource(stream);
      const analyserNode = audioContext.createAnalyser();
      analyserNode.fftSize = 256;
      analyserNode.smoothingTimeConstant = 0.3;

      sourceNode.connect(analyserNode);

      // Silent processing path: Connect analyser -> GainNode(0) -> destination
      // On several desktop browsers (notably Chromium on Windows with WASAPI), an AudioContext graph
      // requires a path to destination to clock audio frames through MediaStreamAudioSourceNode.
      // Setting gain.value = 0.0 guarantees zero audible sound to speakers while clocking frames.
      let silentGain: GainNode | null = null;
      if (this.useSilentDestination) {
        try {
          silentGain = audioContext.createGain();
          silentGain.gain.value = 0.0;
          analyserNode.connect(silentGain);
          silentGain.connect(audioContext.destination);
        } catch {}
      }

      this.stream = stream;
      this.audioContext = audioContext;
      this.sourceNode = sourceNode;
      this.analyserNode = analyserNode;
      this.silentGainNode = silentGain;
      this.actualSampleRate = audioContext.sampleRate;
      this.callbacks.onSampleRateChange?.(this.actualSampleRate);

      // Listen for track events
      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        this.boundTrackEndedHandler = () => {
          this.handleTrackEnded();
        };
        this.boundTrackMuteHandler = () => {
          this.emitDiagnostics();
        };
        this.boundTrackUnmuteHandler = () => {
          this.emitDiagnostics();
        };
        audioTrack.addEventListener('ended', this.boundTrackEndedHandler);
        audioTrack.addEventListener('mute', this.boundTrackMuteHandler);
        audioTrack.addEventListener('unmute', this.boundTrackUnmuteHandler);
      }

      this.setState('active');
      this.startMeterLoop();
    } catch (err: unknown) {
      // Partial initialization failure: release acquired stream immediately
      if (stream) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {}
        });
      }
      this.cleanupOwnedResources();
      this.setState('error');
      this.callbacks.onError({
        code: 'AUDIO_CONTEXT_FAILED',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to initialize audio processing pipeline.',
      });
    }
  }

  /**
   * Starts dual-rate measurement loop:
   * - Responsive input level updates at ~22 Hz (~45ms) for smooth meter animation.
   * - Throttled developer diagnostics updates at ~3 Hz (~333ms) to avoid layout thrashing and unnecessary re-renders.
   */
  private startMeterLoop(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    let lastMeterUpdate = 0;
    let lastDiagUpdate = 0;
    const sampleBuffer = new Float32Array(this.analyserNode?.fftSize || 256);

    const pad2 = (n: number) => String(n).padStart(2, '0');
    const pad3 = (n: number) => String(n).padStart(3, '0');

    const tick = (timestamp: number) => {
      if (!this.analyserNode || this.state !== 'active') {
        return;
      }

      // Fast loop: Throttle meter level to ~22 updates/sec (approx 45ms between updates)
      if (timestamp - lastMeterUpdate >= 45) {
        lastMeterUpdate = timestamp;
        this.analyserNode.getFloatTimeDomainData(sampleBuffer);

        let sumSquares = 0;
        let peak = 0;
        for (let i = 0; i < sampleBuffer.length; i++) {
          const sample = sampleBuffer[i];
          sumSquares += sample * sample;
          const abs = Math.abs(sample);
          if (abs > peak) peak = abs;
        }

        const rms = Math.sqrt(sumSquares / sampleBuffer.length);

        // Scale RMS to relative 0..1 meter (conversational speech typically yields RMS 0.02 - 0.25)
        const relativeLevel = Math.min(1, Math.max(0, rms * 4.0));
        this.callbacks.onLevelChange(relativeLevel);

        // Slow loop: Throttle developer diagnostics to ~3 updates/sec (~333ms)
        if (timestamp - lastDiagUpdate >= 333) {
          lastDiagUpdate = timestamp;
          this.lastRms = rms;
          this.lastPeak = peak;
          this.updateCount++;

          const now = new Date();
          this.lastUpdateTime = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}.${pad3(now.getMilliseconds())}`;

          this.emitDiagnostics();
        }
      }

      this.animationFrameId = requestAnimationFrame(tick);
    };

    this.animationFrameId = requestAnimationFrame(tick);
  }

  /**
   * Stops microphone capture, disconnects nodes, closes context, and resets level to 0.
   */
  public stop(): void {
    this.attemptSeq++;
    this.setState('stopping');
    this.cleanupOwnedResources();
    this.setState('idle');
    this.callbacks.onLevelChange(0);
    this.lastRms = 0;
    this.lastPeak = 0;
    this.emitDiagnostics();
  }

  /**
   * Complete teardown on unmount or navigation.
   */
  public destroy(): void {
    this.attemptSeq++;
    this.cleanupOwnedResources();
    this.setState('idle');
    this.callbacks.onLevelChange(0);
    this.lastRms = 0;
    this.lastPeak = 0;
    this.emitDiagnostics();
  }

  /**
   * Handles unexpected track termination (e.g. device unplugged).
   */
  private handleTrackEnded(): void {
    this.cleanupOwnedResources();
    this.setState('error');
    this.callbacks.onError({
      code: 'TRACK_DISCONNECTED',
      message:
        'Microphone input stopped because the device was disconnected or ended by the operating system.',
    });
    this.callbacks.onLevelChange(0);
    this.lastRms = 0;
    this.lastPeak = 0;
    this.emitDiagnostics();
  }

  /**
   * Releases all owned browser resources safely and idempotently.
   */
  private cleanupOwnedResources(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    if (this.stream) {
      const audioTrack = this.stream.getAudioTracks()[0];
      if (audioTrack) {
        if (this.boundTrackEndedHandler) {
          audioTrack.removeEventListener('ended', this.boundTrackEndedHandler);
        }
        if (this.boundTrackMuteHandler) {
          audioTrack.removeEventListener('mute', this.boundTrackMuteHandler);
        }
        if (this.boundTrackUnmuteHandler) {
          audioTrack.removeEventListener('unmute', this.boundTrackUnmuteHandler);
        }
      }
      this.stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      this.stream = null;
    }
    this.boundTrackEndedHandler = null;
    this.boundTrackMuteHandler = null;
    this.boundTrackUnmuteHandler = null;

    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {}
      this.silentGainNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }

    if (this.analyserNode) {
      try {
        this.analyserNode.disconnect();
      } catch {}
      this.analyserNode = null;
    }

    if (this.audioContext) {
      try {
        if (this.audioContext.state !== 'closed') {
          this.audioContext.close().catch(() => {});
        }
      } catch {}
      this.audioContext = null;
    }

    this.actualSampleRate = null;
    this.callbacks.onSampleRateChange?.(null);
  }
}
