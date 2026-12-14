/**
 * CallSathi Raw Audio Worklet Service (V2C4A).
 *
 * Captures raw microphone audio samples as Float32Array blocks via AudioWorklet:
 * - Batched into 2048-frame mono blocks at the AudioContext's native sample rate.
 * - Silent GainNode(0.0) destination path preserves Web Audio clocking without speaker output.
 * - Zero repeated allocations in audio thread: buffers are transferred and recycled via MessagePort.
 * - Overrun detection: notifies user cleanly if buffer pool is exhausted under backpressure.
 * - Idempotent resource teardown, race-condition safety, and unmount cleanup.
 * - Audio stays completely local; does not resample, quantize, record, or stream over network.
 */

import {
  buildAudioTrackConstraints,
  verifyAudioInputPresent,
  type AudioProcessingSettings,
} from './audio-constraints.ts';

export type RawCaptureState =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'stopping'
  | 'error';

export type RawCaptureErrorCode =
  | 'PERMISSION_DENIED'
  | 'DEVICE_NOT_FOUND'
  | 'DEVICE_BUSY'
  | 'CONSTRAINTS_UNSATISFIED'
  | 'INSECURE_CONTEXT'
  | 'NOT_SUPPORTED'
  | 'WORKLET_LOAD_FAILED'
  | 'AUDIO_CONTEXT_FAILED'
  | 'OVERRUN'
  | 'TRACK_DISCONNECTED'
  | 'UNKNOWN';

export interface RawCaptureErrorDetails {
  code: RawCaptureErrorCode;
  message: string;
  originalErrorName?: string;
}

export interface RawAudioStatistics {
  state: RawCaptureState;
  sampleRate: number | null;
  channels: 1;
  blockCount: number;
  sampleFrameCount: number;
  durationSeconds: number;
  rawRms: number;
  peakAmplitude: number;
  lastUpdateTime: string | null;
  observation: string;
}

export interface RawAudioBlockInfo {
  seq: number;
  sampleCount: number;
  sampleRate: number;
  rms: number;
  peak: number;
}

export interface RawAudioCallbacks {
  onStateChange: (state: RawCaptureState) => void;
  onStatisticsChange: (stats: RawAudioStatistics) => void;
  onError: (error: RawCaptureErrorDetails | null) => void;
  onBlockReceived?: (info: RawAudioBlockInfo) => void;
}

export function mapRawMediaError(error: unknown): RawCaptureErrorDetails {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return {
          code: 'PERMISSION_DENIED',
          message:
            'Microphone access was denied or dismissed. Please allow microphone permissions in your browser settings and retry.',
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
            'The requested audio constraints could not be satisfied by any available input device.',
          originalErrorName: error.name,
        };
      case 'SecurityError':
        return {
          code: 'INSECURE_CONTEXT',
          message:
            'Microphone capture requires a secure context (HTTPS or localhost).',
          originalErrorName: error.name,
        };
      default:
        return {
          code: 'UNKNOWN',
          message: `Microphone access failed: ${error.message || error.name}`,
          originalErrorName: error.name,
        };
    }
  }

  if (error instanceof Error) {
    return {
      code: 'UNKNOWN',
      message: error.message || 'An unexpected error occurred during audio setup.',
      originalErrorName: error.name,
    };
  }

  return {
    code: 'UNKNOWN',
    message: String(error) || 'An unknown error occurred.',
  };
}

export class RawAudioWorkletManager {
  private state: RawCaptureState = 'idle';
  private attemptSeq: number = 0;
  private isPendingPermission: boolean = false;
  private callbacks: RawAudioCallbacks;

  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentGainNode: GainNode | null = null;

  private actualSampleRate: number | null = null;
  private blockCount: number = 0;
  private sampleFrameCount: number = 0;
  private lastRms: number = 0;
  private lastPeak: number = 0;
  private lastUpdateTime: string | null = null;
  private lastEmitTime: number = 0;

  constructor(callbacks: RawAudioCallbacks) {
    this.callbacks = callbacks;
  }

  public getState(): RawCaptureState {
    return this.state;
  }

  public getSampleRate(): number | null {
    return this.actualSampleRate;
  }

  private setState(newState: RawCaptureState): void {
    if (this.state === newState) return;
    this.state = newState;
    this.callbacks.onStateChange(newState);
  }

  private emitStatistics(observationOverride?: string): void {
    let observation = observationOverride;
    if (!observation) {
      if (this.state === 'idle') {
        observation = 'Idle (waiting to start)';
      } else if (this.state === 'requesting') {
        observation = 'Requesting browser microphone permission...';
      } else if (this.state === 'stopping') {
        observation = 'Stopping AudioWorklet and releasing audio resources...';
      } else if (this.state === 'error') {
        observation = 'Raw audio capture error occurred.';
      } else if (this.state === 'active') {
        if (this.blockCount === 0) {
          observation = 'Worklet active, awaiting initial audio block...';
        } else if (this.lastRms === 0 && this.lastPeak === 0) {
          observation = 'Receiving Float32 blocks: digital silence detected (0.000000).';
        } else {
          observation = 'Capturing raw Float32 audio blocks via AudioWorklet.';
        }
      } else {
        observation = 'Unknown state.';
      }
    }

    const durationSeconds =
      this.actualSampleRate && this.actualSampleRate > 0
        ? this.sampleFrameCount / this.actualSampleRate
        : 0;

    const stats: RawAudioStatistics = {
      state: this.state,
      sampleRate: this.actualSampleRate,
      channels: 1,
      blockCount: this.blockCount,
      sampleFrameCount: this.sampleFrameCount,
      durationSeconds,
      rawRms: this.lastRms,
      peakAmplitude: this.lastPeak,
      lastUpdateTime: this.lastUpdateTime,
      observation,
    };

    this.callbacks.onStatisticsChange(stats);
  }

  private teardownResources(): void {
    if (this.workletNode) {
      try {
        this.workletNode.port.postMessage({ type: 'stop' });
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {}
      this.workletNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }

    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {}
      this.silentGainNode = null;
    }

    if (this.stream) {
      try {
        this.stream.getTracks().forEach((track) => {
          track.onended = null;
          track.stop();
        });
      } catch {}
      this.stream = null;
    }

    if (this.audioContext) {
      try {
        if (this.audioContext.state !== 'closed') {
          this.audioContext.close().catch(() => {});
        }
      } catch {}
      this.audioContext = null;
    }
  }

  public async start(
    targetDeviceId?: string,
    audioSettings?: Partial<AudioProcessingSettings>
  ): Promise<void> {
    if (this.state === 'active' || this.isPendingPermission) {
      return;
    }

    // 1. API check
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.setState('error');
      this.callbacks.onError({
        code: 'NOT_SUPPORTED',
        message:
          'Microphone capture is not supported in this browser environment.',
      });
      return;
    }

    // 2. Check secure context (localhost, 127.0.0.1, or HTTPS)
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
          'Microphone access is blocked in non-secure contexts. Please access via http://localhost or HTTPS.',
      });
      return;
    }

    const currentAttempt = ++this.attemptSeq;
    this.isPendingPermission = true;
    this.setState('requesting');
    this.callbacks.onError(null);

    // Reset statistics
    this.blockCount = 0;
    this.sampleFrameCount = 0;
    this.lastRms = 0;
    this.lastPeak = 0;
    this.lastUpdateTime = null;
    this.emitStatistics('Requesting browser microphone permission...');

    const constraints: MediaStreamConstraints = {
      audio: buildAudioTrackConstraints({
        targetDeviceId,
        audioSettings,
        monoIdeal: true,
      }),
      video: false,
    };

    let stream: MediaStream | null = null;
    try {
      await verifyAudioInputPresent(targetDeviceId);
      stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err: unknown) {
      if (currentAttempt !== this.attemptSeq) {
        return;
      }
      this.setState('error');
      this.callbacks.onError(mapRawMediaError(err));
      this.emitStatistics('Microphone permission request failed.');
      return;
    } finally {
      this.isPendingPermission = false;
    }

    // Check if Stop was called while awaiting getUserMedia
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

    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) {
      stream.getTracks().forEach((t) => t.stop());
      this.setState('error');
      this.callbacks.onError({
        code: 'DEVICE_NOT_FOUND',
        message: 'No active audio track received from microphone stream.',
      });
      return;
    }

    audioTrack.onended = () => {
      if (currentAttempt === this.attemptSeq && this.state === 'active') {
        this.stop();
        this.setState('error');
        this.callbacks.onError({
          code: 'TRACK_DISCONNECTED',
          message: 'Microphone was disconnected or stopped by external event.',
        });
      }
    };

    // 3. AudioContext & AudioWorklet Setup
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      if (!AudioContextClass) {
        throw new Error(
          'Web Audio API (AudioContext) is not supported in this browser.'
        );
      }

      const audioContext = new AudioContextClass();
      this.audioContext = audioContext;
      this.actualSampleRate = audioContext.sampleRate;

      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }

      if (currentAttempt !== this.attemptSeq) {
        this.teardownResources();
        return;
      }

      // 4. Load AudioWorklet module
      const basePath =
        (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_BASE_PATH) || '';
      const workletUrl = `${basePath.replace(/\/+$/, '')}/worklets/audio-capture-processor.js`;
      try {
        await audioContext.audioWorklet.addModule(workletUrl);
      } catch (err: unknown) {
        if (currentAttempt !== this.attemptSeq) return;
        this.teardownResources();
        this.setState('error');
        this.callbacks.onError({
          code: 'WORKLET_LOAD_FAILED',
          message: `Failed to load AudioWorklet module from "${workletUrl}": ${
            err instanceof Error ? err.message : String(err)
          }`,
          originalErrorName: err instanceof Error ? err.name : undefined,
        });
        this.emitStatistics('Failed to load AudioWorklet processor.');
        return;
      }

      if (currentAttempt !== this.attemptSeq) {
        this.teardownResources();
        return;
      }

      // 5. Create AudioWorkletNode
      const workletNode = new AudioWorkletNode(
        audioContext,
        'audio-capture-processor',
        {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
        }
      );
      this.workletNode = workletNode;

      // 6. Connect Silent Processing Graph: source -> worklet -> silentGain(0.0) -> destination
      const silentGain = audioContext.createGain();
      silentGain.gain.setValueAtTime(0.0, audioContext.currentTime);
      this.silentGainNode = silentGain;

      const sourceNode = audioContext.createMediaStreamSource(stream);
      this.sourceNode = sourceNode;
      this.stream = stream;

      sourceNode.connect(workletNode);
      workletNode.connect(silentGain);
      silentGain.connect(audioContext.destination);

      // 7. Worklet Message Handling
      workletNode.port.onmessage = (event: MessageEvent) => {
        const data = event.data;
        if (!data || typeof data !== 'object') return;
        if (data.attemptId !== currentAttempt) return;

        if (data.type === 'overrun') {
          // Pool exhausted: main thread backpressure
          this.stop();
          this.setState('error');
          this.callbacks.onError({
            code: 'OVERRUN',
            message:
              data.message ||
              'AudioWorklet buffer pool exhausted: main-thread processing fell behind.',
          });
          this.emitStatistics('AudioWorklet overrun: buffer pool exhausted.');
          return;
        }

        if (data.type === 'block') {
          const buffer = data.buffer as ArrayBuffer;
          const sampleCount =
            typeof data.sampleCount === 'number' ? data.sampleCount : 2048;
          const sampleRate =
            typeof data.sampleRate === 'number'
              ? data.sampleRate
              : this.actualSampleRate || 48000;
          const seq = typeof data.seq === 'number' ? data.seq : 0;

          // Compute raw RMS and Peak
          const floats = new Float32Array(buffer);
          let sumSquares = 0;
          let peak = 0;
          for (let i = 0; i < floats.length; i++) {
            const val = floats[i];
            sumSquares += val * val;
            const absVal = Math.abs(val);
            if (absVal > peak) peak = absVal;
          }
          const rms = Math.sqrt(sumSquares / floats.length);

          this.blockCount++;
          this.sampleFrameCount += sampleCount;
          this.lastRms = rms;
          this.lastPeak = peak;
          this.lastUpdateTime = new Date().toLocaleTimeString();

          // Zero-allocation buffer recycling: return buffer ownership back to worklet pool
          workletNode.port.postMessage(
            { type: 'return_buffer', buffer },
            [buffer]
          );

          if (this.callbacks.onBlockReceived) {
            this.callbacks.onBlockReceived({
              seq,
              sampleCount,
              sampleRate,
              rms,
              peak,
            });
          }

          // Throttle UI emissions to ~4-5 Hz (every 200ms) or first block to prevent React thrashing
          const now = performance.now();
          if (this.blockCount === 1 || now - this.lastEmitTime >= 200) {
            this.lastEmitTime = now;
            this.emitStatistics();
          }
        }
      };

      // Initialize processor with attemptId
      workletNode.port.postMessage({
        type: 'init',
        attemptId: currentAttempt,
      });

      this.setState('active');
      this.emitStatistics('Worklet active, awaiting initial audio block...');
    } catch (err: unknown) {
      if (currentAttempt !== this.attemptSeq) {
        return;
      }
      this.teardownResources();
      this.setState('error');
      this.callbacks.onError({
        code: 'AUDIO_CONTEXT_FAILED',
        message: `Audio pipeline initialization failed: ${
          err instanceof Error ? err.message : String(err)
        }`,
        originalErrorName: err instanceof Error ? err.name : undefined,
      });
      this.emitStatistics('Audio initialization failed.');
    }
  }

  public stop(): void {
    if (this.state === 'idle' || this.state === 'stopping') {
      return;
    }

    this.attemptSeq++;
    this.isPendingPermission = false;
    this.setState('stopping');
    this.teardownResources();
    this.setState('idle');
    this.emitStatistics('Idle (capture stopped)');
  }

  public destroy(): void {
    this.stop();
  }
}

