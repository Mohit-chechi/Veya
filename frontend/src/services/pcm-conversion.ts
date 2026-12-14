/**
 * CallSathi PCM Audio Conversion Service (V2C4B).
 *
 * Coordinates AudioWorklet capture and streaming PCM conversion:
 * - Uses existing audio-capture-processor worklet module to receive Float32 blocks.
 * - Streams blocks through PcmAudioConverter (resampling + 16-bit LE quantization).
 * - Enforces memory isolation: worklet input buffers recycled immediately in try...finally.
 * - Emitted 20 ms PCM chunks (320 samples / 640 bytes) are counted and discarded.
 * - Audio is never transmitted, recorded, or saved.
 * - Idempotent resource teardown on Stop, unmount, or pagehide.
 */

import {
  buildAudioTrackConstraints,
  verifyAudioInputPresent,
  type AudioProcessingSettings,
} from './audio-constraints.ts';
import {
  createPcmConverter,
  type PcmAudioConverter,
  TARGET_PCM_METADATA,
} from './pcm-converter.ts';

export type PcmConversionState =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'stopping'
  | 'error';

export type PcmConversionErrorCode =
  | 'PERMISSION_DENIED'
  | 'DEVICE_NOT_FOUND'
  | 'DEVICE_BUSY'
  | 'CONSTRAINTS_UNSATISFIED'
  | 'INSECURE_CONTEXT'
  | 'NOT_SUPPORTED'
  | 'WORKLET_LOAD_FAILED'
  | 'AUDIO_CONTEXT_FAILED'
  | 'OVERRUN'
  | 'CONVERSION_FAILED'
  | 'TRACK_DISCONNECTED'
  | 'UNKNOWN';

export interface PcmConversionErrorDetails {
  code: PcmConversionErrorCode;
  message: string;
  originalErrorName?: string;
}

export interface PcmConversionStatistics {
  state: PcmConversionState;
  inputSampleRate: number | null;
  targetFormat: string;
  inputSampleFrames: number;
  outputSampleFrames: number;
  chunksProduced: number;
  bytesProduced: number;
  durationSeconds: number;
  lastChunkTime: string | null;
  observation: string;
}

export interface PcmConversionCallbacks {
  onStateChange: (state: PcmConversionState) => void;
  onStatisticsChange: (stats: PcmConversionStatistics) => void;
  onError: (error: PcmConversionErrorDetails | null) => void;
  /**
   * Optional chunk consumer callback. When provided, each generated PCM chunk
   * is passed to this callback synchronously upon production (both from push()
   * and from finish() on Stop). The caller must NOT store or retain chunks.
   */
  onChunk?: (chunk: Uint8Array) => void;
}

export function mapPcmMediaError(error: unknown): PcmConversionErrorDetails {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return {
          code: 'PERMISSION_DENIED',
          message:
            'Microphone access was denied or dismissed. Please allow microphone permissions in browser settings and retry.',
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
            'Microphone is unavailable or in use by another application. Please close other software and retry.',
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

interface AttemptResources {
  attemptId: number;
  stream: MediaStream | null;
  audioContext: AudioContext | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  workletNode: AudioWorkletNode | null;
  silentGainNode: GainNode | null;
  converter: PcmAudioConverter | null;
}

export class PcmConversionManager {
  private state: PcmConversionState = 'idle';
  private attemptSeq: number = 0;
  private pendingPermissionAttempt: number | null = null;
  private pendingAttempt: AttemptResources | null = null;
  private callbacks: PcmConversionCallbacks;

  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentGainNode: GainNode | null = null;
  private converter: PcmAudioConverter | null = null;

  private actualSampleRate: number | null = null;
  private lastChunkTime: string | null = null;
  private lastEmitTime: number = 0;
  private lastSessionStats: ReturnType<PcmAudioConverter['getStats']> | null = null;

  constructor(callbacks: PcmConversionCallbacks) {
    this.callbacks = callbacks;
  }

  public getState(): PcmConversionState {
    return this.state;
  }

  private setState(newState: PcmConversionState): void {
    if (this.state === newState) return;
    this.state = newState;
    this.callbacks.onStateChange(newState);
  }

  private emitStatistics(observationOverride?: string): void {
    const activeStats = this.converter?.getStats();
    // Preserve completed session metrics in idle state until a new session begins
    const stats = activeStats || (this.state === 'idle' ? this.lastSessionStats : null);

    let observation = observationOverride;
    if (!observation) {
      if (this.state === 'idle') {
        observation = this.lastSessionStats
          ? 'Idle (conversion stopped; session metrics preserved)'
          : 'Idle (waiting to start)';
      } else if (this.state === 'requesting') {
        observation = 'Requesting browser microphone permission...';
      } else if (this.state === 'stopping') {
        observation = 'Flushing final PCM tail and releasing audio resources...';
      } else if (this.state === 'error') {
        observation = 'Audio conversion error occurred.';
      } else if (this.state === 'active') {
        if (!stats || stats.chunksProduced === 0) {
          observation = 'Pipeline active, awaiting initial audio samples...';
        } else {
          observation = `Converting Float32 blocks to 16000 Hz 16-bit PCM chunks (320 samples/chunk).`;
        }
      } else {
        observation = 'Unknown state.';
      }
    }

    const payload: PcmConversionStatistics = {
      state: this.state,
      inputSampleRate: this.actualSampleRate,
      targetFormat: `${TARGET_PCM_METADATA.sampleRate} Hz, 16-bit mono PCM (LE)`,
      inputSampleFrames: stats ? stats.inputFramesTotal : 0,
      outputSampleFrames: stats ? stats.outputFramesTotal : 0,
      chunksProduced: stats ? stats.chunksProduced : 0,
      bytesProduced: stats ? stats.bytesProduced : 0,
      durationSeconds: stats ? stats.durationSeconds : 0,
      lastChunkTime: this.lastChunkTime,
      observation,
    };

    this.callbacks.onStatisticsChange(payload);
  }

  private cleanupAttemptResources(res: AttemptResources): void {
    if (res.workletNode) {
      try {
        res.workletNode.port.postMessage({ type: 'stop' });
        res.workletNode.port.onmessage = null;
        res.workletNode.disconnect();
      } catch {}
      res.workletNode = null;
    }

    if (res.sourceNode) {
      try {
        res.sourceNode.disconnect();
      } catch {}
      res.sourceNode = null;
    }

    if (res.silentGainNode) {
      try {
        res.silentGainNode.disconnect();
      } catch {}
      res.silentGainNode = null;
    }

    if (res.stream) {
      try {
        res.stream.getTracks().forEach((track) => {
          track.onended = null;
          track.stop();
        });
      } catch {}
      res.stream = null;
    }

    if (res.audioContext) {
      try {
        if (res.audioContext.state !== 'closed') {
          res.audioContext.close().catch(() => {});
        }
      } catch {}
      res.audioContext = null;
    }

    if (res.converter) {
      res.converter.dispose();
      res.converter = null;
    }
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

    if (this.converter) {
      this.converter.dispose();
      this.converter = null;
    }
  }

  private abortWithError(
    errorDetails: PcmConversionErrorDetails,
    observationMessage: string
  ): void {
    this.attemptSeq++;
    this.pendingPermissionAttempt = null;
    if (this.pendingAttempt) {
      this.cleanupAttemptResources(this.pendingAttempt);
      this.pendingAttempt = null;
    }
    // Discard pending tail without flushing
    this.teardownResources();
    this.lastSessionStats = null;
    this.setState('error');
    this.callbacks.onError(errorDetails);
    this.emitStatistics(observationMessage);
  }

  public async start(
    targetDeviceId?: string,
    audioSettings?: Partial<AudioProcessingSettings>
  ): Promise<void> {
    if (this.state === 'active' || this.pendingPermissionAttempt !== null) {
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
        message: 'Microphone capture is not supported in this browser.',
      });
      return;
    }

    // 2. Secure context check
    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === '[::1]');
    if (typeof window !== 'undefined' && !window.isSecureContext && !isLocalhost) {
      this.setState('error');
      this.callbacks.onError({
        code: 'INSECURE_CONTEXT',
        message: 'Microphone access is blocked in non-secure contexts.',
      });
      return;
    }

    const currentAttempt = ++this.attemptSeq;
    this.pendingPermissionAttempt = currentAttempt;
    this.lastSessionStats = null; // Clear prior session metrics on new attempt
    this.setState('requesting');
    this.callbacks.onError(null);
    this.lastChunkTime = null;
    this.emitStatistics('Requesting browser microphone permission...');

    const localRes: AttemptResources = {
      attemptId: currentAttempt,
      stream: null,
      audioContext: null,
      sourceNode: null,
      workletNode: null,
      silentGainNode: null,
      converter: null,
    };
    this.pendingAttempt = localRes;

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
      localRes.stream = stream;
    } catch (err: unknown) {
      this.cleanupAttemptResources(localRes);
      if (this.pendingAttempt === localRes) {
        this.pendingAttempt = null;
      }
      if (currentAttempt !== this.attemptSeq) return;
      this.setState('error');
      this.callbacks.onError(mapPcmMediaError(err));
      this.emitStatistics('Microphone permission request failed.');
      return;
    } finally {
      if (this.pendingPermissionAttempt === currentAttempt) {
        this.pendingPermissionAttempt = null;
      }
    }

    if (currentAttempt !== this.attemptSeq) {
      this.cleanupAttemptResources(localRes);
      if (this.pendingAttempt === localRes) {
        this.pendingAttempt = null;
      }
      return;
    }

    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) {
      this.cleanupAttemptResources(localRes);
      if (this.pendingAttempt === localRes) {
        this.pendingAttempt = null;
      }
      this.setState('error');
      this.callbacks.onError({
        code: 'DEVICE_NOT_FOUND',
        message: 'No active audio track received from microphone stream.',
      });
      return;
    }

    audioTrack.onended = () => {
      if (currentAttempt === this.attemptSeq && this.state === 'active') {
        this.abortWithError(
          {
            code: 'TRACK_DISCONNECTED',
            message: 'Microphone was disconnected or stopped by external event.',
          },
          'Microphone disconnected.'
        );
      }
    };

    // 3. AudioContext & Worklet setup
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      if (!AudioContextClass) {
        throw new Error('Web Audio API (AudioContext) is not supported in this browser.');
      }

      const audioContext = new AudioContextClass();
      localRes.audioContext = audioContext;

      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }

      if (currentAttempt !== this.attemptSeq) {
        this.cleanupAttemptResources(localRes);
        if (this.pendingAttempt === localRes) {
          this.pendingAttempt = null;
        }
        return;
      }

      localRes.converter = createPcmConverter(audioContext.sampleRate);

      // Load worklet module
      const basePath =
        (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_BASE_PATH) || '';
      const workletUrl = `${basePath.replace(/\/+$/, '')}/worklets/audio-capture-processor.js`;
      try {
        await audioContext.audioWorklet.addModule(workletUrl);
      } catch (err: unknown) {
        this.cleanupAttemptResources(localRes);
        if (this.pendingAttempt === localRes) {
          this.pendingAttempt = null;
        }
        if (currentAttempt !== this.attemptSeq) return;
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
        this.cleanupAttemptResources(localRes);
        if (this.pendingAttempt === localRes) {
          this.pendingAttempt = null;
        }
        return;
      }

      const workletNode = new AudioWorkletNode(
        audioContext,
        'audio-capture-processor',
        {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
          processorOptions: {
            poolSize: 24,
          },
        }
      );
      localRes.workletNode = workletNode;

      const silentGain = audioContext.createGain();
      silentGain.gain.setValueAtTime(0.0, audioContext.currentTime);
      localRes.silentGainNode = silentGain;

      const sourceNode = audioContext.createMediaStreamSource(stream);
      localRes.sourceNode = sourceNode;

      sourceNode.connect(workletNode);
      workletNode.connect(silentGain);
      silentGain.connect(audioContext.destination);

      // Commit local resources to active state
      this.stream = localRes.stream;
      this.audioContext = localRes.audioContext;
      this.sourceNode = localRes.sourceNode;
      this.workletNode = localRes.workletNode;
      this.silentGainNode = localRes.silentGainNode;
      this.converter = localRes.converter;
      this.actualSampleRate = audioContext.sampleRate;
      this.pendingAttempt = null;

      // Worklet message handling
      workletNode.port.onmessage = (event: MessageEvent) => {
        const data = event.data;
        if (!data || typeof data !== 'object') return;
        if (data.attemptId !== currentAttempt) return;

        if (data.type === 'overrun') {
          this.abortWithError(
            {
              code: 'OVERRUN',
              message:
                data.message ||
                'AudioWorklet buffer pool exhausted: main-thread processing fell behind.',
            },
            'AudioWorklet overrun: buffer pool exhausted.'
          );
          return;
        }

        if (data.type === 'block') {
          const buffer = data.buffer as ArrayBuffer;
          const floats = new Float32Array(buffer);
          let chunks: Uint8Array[] = [];
          let pushSucceeded = false;

          try {
            if (this.converter && this.state === 'active') {
              chunks = this.converter.push(floats);
              pushSucceeded = true;
            }
          } catch (convErr: unknown) {
            this.abortWithError(
              {
                code: 'CONVERSION_FAILED',
                message: `PCM conversion failed: ${
                  convErr instanceof Error ? convErr.message : String(convErr)
                }`,
                originalErrorName: convErr instanceof Error ? convErr.name : undefined,
              },
              'PCM conversion failed.'
            );
          } finally {
            // Return buffer immediately after push() so downstream chunk sending / UI work never stalls the worklet
            try {
              workletNode.port.postMessage(
                { type: 'return_buffer', buffer },
                [buffer]
              );
            } catch {}
          }

          if (pushSucceeded && this.state === 'active' && chunks.length > 0) {
            this.lastChunkTime = new Date().toLocaleTimeString();
            if (this.callbacks.onChunk) {
              try {
                for (let i = 0; i < chunks.length; i++) {
                  if (this.state !== 'active') break;
                  this.callbacks.onChunk(chunks[i]);
                }
              } catch (chunkErr: unknown) {
                this.abortWithError(
                  {
                    code: 'CONVERSION_FAILED',
                    message: `PCM chunk consumer failed: ${
                      chunkErr instanceof Error ? chunkErr.message : String(chunkErr)
                    }`,
                    originalErrorName: chunkErr instanceof Error ? chunkErr.name : undefined,
                  },
                  'PCM chunk handling failed.'
                );
                return;
              }
            }
          }

          // Throttle UI emissions to ~4-5 Hz (every 200ms) or first chunks
          const now = performance.now();
          if (
            this.converter &&
            this.state === 'active' &&
            (this.converter.getStats().chunksProduced <= 2 ||
              now - this.lastEmitTime >= 200)
          ) {
            this.lastEmitTime = now;
            this.emitStatistics();
          }
        }
      };

      workletNode.port.postMessage({
        type: 'init',
        attemptId: currentAttempt,
      });

      this.setState('active');
      this.emitStatistics('Converting Float32 blocks to 16000 Hz 16-bit PCM chunks (320 samples/chunk).');
    } catch (err: unknown) {
      this.cleanupAttemptResources(localRes);
      if (this.pendingAttempt === localRes) {
        this.pendingAttempt = null;
      }
      if (currentAttempt !== this.attemptSeq) return;
      this.setState('error');
      this.callbacks.onError({
        code: 'AUDIO_CONTEXT_FAILED',
        message: `Audio initialization failed: ${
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
    this.pendingPermissionAttempt = null;
    if (this.pendingAttempt) {
      this.cleanupAttemptResources(this.pendingAttempt);
      this.pendingAttempt = null;
    }

    this.setState('stopping');

    // Normal Stop flushes final tail chunk from converter
    if (this.converter) {
      try {
        const finalChunks = this.converter.finish();
        if (finalChunks.length > 0) {
          this.lastChunkTime = new Date().toLocaleTimeString();
          if (this.callbacks.onChunk) {
            for (let i = 0; i < finalChunks.length; i++) {
              this.callbacks.onChunk(finalChunks[i]);
            }
          }
        }
      } catch {}
      // Capture completed session stats before releasing converter
      this.lastSessionStats = { ...this.converter.getStats() };
    }

    this.teardownResources();
    this.setState('idle');
    this.emitStatistics();
  }

  public destroy(): void {
    this.attemptSeq++;
    this.pendingPermissionAttempt = null;
    if (this.pendingAttempt) {
      this.cleanupAttemptResources(this.pendingAttempt);
      this.pendingAttempt = null;
    }
    // Discard tail on unmount / pagehide teardown
    this.teardownResources();
    this.lastSessionStats = null;
    this.setState('idle');
  }
}

