/**
 * CallSathi PCM Audio Streaming Service (Milestone V2 Checkpoint 4C2).
 *
 * Coordinates browser-to-backend streaming of 16 kHz mono signed 16-bit
 * little-endian PCM chunks over the existing /ws/session WebSocket connection:
 *
 * Architecture & Lifecycle:
 * 1. Protocol Sequence:
 *    - On Start, sends JSON audio.start declaring exact format:
 *      { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', byteOrder: 'little-endian', samplesPerChunk: 320 }.
 *    - Strictly awaits valid JSON audio.ready carrying a non-empty streamId and matching format
 *      BEFORE requesting browser microphone permission or acquiring hardware tracks.
 *    - Captures Float32 blocks via AudioWorklet and converts to 16 kHz PCM chunks via PcmAudioConverter.
 *    - Streams each generated chunk immediately over the existing WebSocket as a binary frame.
 *    - Chunks are never stored or retained in memory after transmission (zero accumulation).
 *    - On Stop, flushes the final converter tail chunk (if any), transmits it as binary,
 *      then sends JSON audio.stop { streamId } and awaits JSON audio.stopped carrying server summary.
 * 2. Resource & Mutual Exclusion Safety:
 *    - Requires an established session.ready WebSocket connection before starting.
 *    - Enforces mutual exclusion: cannot start if mic test, raw capture test, or local PCM conversion test is active.
 *    - Reuses the existing AudioWorklet and polyphase FIR resampler without duplicating DSP code.
 *    - Preserves client transmitted counts and server confirmed counts upon Stop for developer review.
 *    - Aborts immediately if the WebSocket connection drops or errors mid-stream.
 */

import { type AudioProcessingSettings } from './audio-constraints.ts';
import {
  SessionSocketManager,
  type AudioStoppedSummary,
  type ConversationFinalizedEvent,
} from './session-socket.ts';
import {
  PcmConversionManager,
  type PcmConversionStatistics,
} from './pcm-conversion.ts';
import { TARGET_PCM_METADATA } from './pcm-converter.ts';

export type PcmStreamingState =
  | 'idle'
  | 'starting'
  | 'requesting'
  | 'active'
  | 'stopping'
  | 'error';

export interface PcmStreamingStatistics {
  state: PcmStreamingState;
  streamId: string | null;
  inputSampleRate: number | null;
  targetFormat: string;
  // Client transmitted metrics
  inputSampleFrames: number;
  outputSampleFrames: number;
  chunksSent: number;
  bytesSent: number;
  durationSeconds: number;
  lastChunkTime: string | null;
  // Server confirmed summary (from audio.stopped)
  serverSummary: AudioStoppedSummary | null;
  observation: string;
}

export interface PcmStreamingCallbacks {
  onStateChange: (state: PcmStreamingState) => void;
  onStatisticsChange: (stats: PcmStreamingStatistics) => void;
  onError: (error: string | null) => void;
}

export class PcmStreamingManager {
  private state: PcmStreamingState = 'idle';
  private attemptSeq: number = 0;
  private activeStreamId: string | null = null;
  private activeMode: 'conversation' | undefined = undefined;
  private captureStoppedForFinalize: boolean = false;
  private lastFinalized: ConversationFinalizedEvent | null = null;
  private readonly sessionSocket: SessionSocketManager;
  private readonly callbacks: PcmStreamingCallbacks;
  private readonly pcmManager: PcmConversionManager;

  // Transmitted metrics
  private chunksSent: number = 0;
  private bytesSent: number = 0;
  private sampleFramesSent: number = 0;
  private durationSeconds: number = 0;
  private lastChunkTime: string | null = null;
  private lastEmitTime: number = 0;

  // Preserved metrics after normal Stop
  private lastServerSummary: AudioStoppedSummary | null = null;
  private lastPcmStats: PcmConversionStatistics | null = null;
  private readonly inputLevelListeners = new Set<(levelPercent: number) => void>();

  constructor(sessionSocket: SessionSocketManager, callbacks: PcmStreamingCallbacks) {
    this.sessionSocket = sessionSocket;
    this.callbacks = callbacks;

    // Instantiate PcmConversionManager configured with an onChunk consumer
    this.pcmManager = new PcmConversionManager({
      onStateChange: (pcmState) => {
        if (this.state === 'requesting' && pcmState === 'active') {
          this.setState('active');
          this.emitStatistics('Microphone active. Streaming 16 kHz PCM chunks to /ws/session...');
        }
      },
      onStatisticsChange: (stats) => {
        this.lastPcmStats = stats;
        const now = performance.now();
        if (this.chunksSent <= 2 || now - this.lastEmitTime >= 200) {
          this.lastEmitTime = now;
          this.emitStatistics();
        }
      },
      onError: (err) => {
        if (err && (this.state === 'requesting' || this.state === 'active')) {
          this.handleCaptureError(err.message);
        }
      },
      onChunk: (chunk: Uint8Array) => {
        this.handlePcmChunk(chunk);
      },
    });
  }

  public getState(): PcmStreamingState {
    return this.state;
  }

  public getActiveStreamId(): string | null {
    return this.activeStreamId;
  }

  /**
   * Subscribes to lightweight per-chunk caller voice levels (0-100) without triggering React state churn.
   */
  public subscribeInputLevel(listener: (levelPercent: number) => void): () => void {
    this.inputLevelListeners.add(listener);
    return () => {
      this.inputLevelListeners.delete(listener);
    };
  }

  private emitInputLevel(levelPercent: number): void {
    for (const listener of this.inputLevelListeners) {
      try {
        listener(levelPercent);
      } catch {}
    }
  }

  private computeChunkLevelPercent(chunk: Uint8Array): number {
    if (chunk.byteLength < 2) return 0;
    const view = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    let peak = 0;
    for (let i = 0; i + 1 < chunk.byteLength; i += 2) {
      const sample = Math.abs(view.getInt16(i, true));
      if (sample > peak) peak = sample;
    }
    const normalized = peak / 32768;
    return Math.min(100, Math.round(Math.pow(normalized, 0.55) * 100));
  }

  private setState(newState: PcmStreamingState): void {
    if (this.state !== newState) {
      this.state = newState;
      this.callbacks.onStateChange(newState);
    }
  }

  private handlePcmChunk(chunk: Uint8Array): void {
    if (this.state !== 'active' && this.state !== 'stopping') return;
    if (!this.activeStreamId) return;

    try {
      this.sessionSocket.sendAudioFrame(chunk);
      this.chunksSent++;
      this.bytesSent += chunk.byteLength;
      this.sampleFramesSent += chunk.byteLength / 2;
      this.durationSeconds = this.sampleFramesSent / 16000;
      this.lastChunkTime = new Date().toLocaleTimeString();
      if (this.inputLevelListeners.size > 0 && !this.captureStoppedForFinalize) {
        this.emitInputLevel(this.computeChunkLevelPercent(chunk));
      }
    } catch (err) {
      this.handleCaptureError(
        err instanceof Error ? err.message : 'Failed to transmit audio frame over WebSocket.'
      );
    }
  }

  private handleCaptureError(message: string): void {
    const streamId = this.activeStreamId;
    this.activeStreamId = null;

    if (streamId) {
      this.sessionSocket.stopAudioStream(streamId).catch(() => {});
    }

    this.pcmManager.stop();
    this.setState('error');
    this.callbacks.onError(message);
    this.emitStatistics(`Audio capture error: ${message}`);
  }

  /**
   * Called by external listeners if the WebSocket closes or errors while streaming.
   */
  public handleSocketDisconnect(reason: string): void {
    if (this.state !== 'idle') {
      this.attemptSeq++;
      this.activeStreamId = null;
      this.pcmManager.destroy();
      this.setState('error');
      this.callbacks.onError(`WebSocket connection closed during audio streaming: ${reason}`);
      this.emitStatistics('WebSocket disconnected during audio streaming.');
    }
  }

  private emitStatistics(observationOverride?: string): void {
    let observation = observationOverride;
    if (!observation) {
      if (this.state === 'idle') {
        observation = this.lastServerSummary
          ? `Idle (streaming stopped; server confirmed ${this.lastServerSummary.chunksReceived} chunks / ${this.lastServerSummary.pcmBytes} B)`
          : 'Idle (waiting to start)';
      } else if (this.state === 'starting') {
        observation = 'Requesting audio stream start from backend (/ws/session)...';
      } else if (this.state === 'requesting') {
        observation = 'Stream ready on server. Requesting microphone permission...';
      } else if (this.state === 'active') {
        observation = `Streaming 16 kHz PCM chunks (320 samples/chunk) to /ws/session (${this.chunksSent} sent).`;
      } else if (this.state === 'stopping') {
        observation = 'Flushing final PCM tail and requesting server confirmation...';
      } else if (this.state === 'error') {
        observation = 'Audio streaming error occurred.';
      } else {
        observation = 'Unknown state.';
      }
    }

    const payload: PcmStreamingStatistics = {
      state: this.state,
      streamId: this.activeStreamId || this.lastServerSummary?.streamId || null,
      inputSampleRate: this.lastPcmStats?.inputSampleRate || null,
      targetFormat: `${TARGET_PCM_METADATA.sampleRate} Hz, 16-bit mono PCM (LE)`,
      inputSampleFrames: this.lastPcmStats?.inputSampleFrames || 0,
      outputSampleFrames: this.lastPcmStats?.outputSampleFrames || this.sampleFramesSent,
      chunksSent: this.chunksSent,
      bytesSent: this.bytesSent,
      durationSeconds: this.durationSeconds,
      lastChunkTime: this.lastChunkTime,
      serverSummary: this.lastServerSummary,
      observation,
    };

    this.callbacks.onStatisticsChange(payload);
  }

  /**
   * Starts the PCM audio streaming session.
   * 1. Validates that the WebSocket connection test is currently connected.
   * 2. Sends audio.start to backend and awaits audio.ready acknowledgement.
   * 3. Upon receiving audio.ready with streamId, requests browser microphone permission
   *    and begins streaming converted PCM chunks.
   */
  public async start(
    targetDeviceId?: string,
    mode?: 'conversation',
    audioSettings?: Partial<AudioProcessingSettings>
  ): Promise<void> {
    if (
      this.state === 'active' ||
      this.state === 'starting' ||
      this.state === 'requesting' ||
      this.state === 'stopping'
    ) {
      return;
    }

    // Guard: WebSocket must already be connected
    if (this.sessionSocket.getState() !== 'connected') {
      this.setState('error');
      const err = 'WebSocket connection test must be connected before starting PCM audio streaming.';
      this.callbacks.onError(err);
      this.emitStatistics(err);
      return;
    }

    const currentAttempt = ++this.attemptSeq;
    this.callbacks.onError(null);
    this.chunksSent = 0;
    this.bytesSent = 0;
    this.sampleFramesSent = 0;
    this.durationSeconds = 0;
    this.lastChunkTime = null;
    this.lastServerSummary = null;
    this.lastFinalized = null;
    this.lastPcmStats = null;
    this.activeMode = mode;
    this.captureStoppedForFinalize = false;

    this.setState('starting');
    this.emitStatistics('Initiating audio stream handshake with backend (/ws/session)...');

    // Step 1: Handshake with backend first
    let streamId: string;
    try {
      const res = await this.sessionSocket.startAudioStream(mode === 'conversation' ? 25000 : 5000, mode);
      streamId = res.streamId;
    } catch (err: unknown) {
      if (currentAttempt !== this.attemptSeq) return;
      this.setState('error');
      const msg = err instanceof Error ? err.message : 'Audio stream handshake failed.';
      this.callbacks.onError(msg);
      this.emitStatistics(`Handshake failed: ${msg}`);
      return;
    }

    if (currentAttempt !== this.attemptSeq) {
      // Abort stream on backend if cancelled during handshake
      this.sessionSocket.stopAudioStream(streamId).catch(() => {});
      return;
    }
    this.activeStreamId = streamId;

    // Step 2: Request microphone permission and set up AudioWorklet pipeline
    this.setState('requesting');
    this.emitStatistics(
      `audio.ready acknowledged (streamId: ${streamId.slice(0, 8)}...). Requesting microphone permission...`
    );

    try {
      await this.pcmManager.start(targetDeviceId, audioSettings);
    } catch (err: unknown) {
      try {
        await this.sessionSocket.stopAudioStream(streamId);
      } catch {}
      this.activeStreamId = null;
      if (currentAttempt !== this.attemptSeq) return;
      this.setState('error');
      const msg = err instanceof Error ? err.message : 'Microphone setup failed.';
      this.callbacks.onError(msg);
      this.emitStatistics(`Microphone setup failed: ${msg}`);
      return;
    }
  }

  /**
   * Stops the PCM audio streaming session gracefully:
   * 1. Stops the PCM manager, which flushes the final tail chunk and sends it over WebSocket.
   * 2. Sends audio.stop to the backend and awaits audio.stopped confirmation.
   * 3. Preserves both client transmitted metrics and server confirmed metrics in idle state.
   */
  public async stop(): Promise<void> {
    if (this.state === 'idle' || this.state === 'stopping') {
      return;
    }

    this.attemptSeq++;
    const streamId = this.activeStreamId;
    const mode = this.activeMode;
    this.activeStreamId = null;
    this.activeMode = undefined;

    this.setState('stopping');
    this.emitStatistics('Flushing final PCM tail and requesting server confirmation...');

    // Stop PCM converter and hardware tracks; flushes tail chunk via onChunk callback
    this.pcmManager.stop();

    let summary: AudioStoppedSummary | null = null;
    if (streamId) {
      try {
        if (mode === 'conversation') {
          const result = await this.sessionSocket.stopConversationStream(streamId, 10000);
          summary = result.stopped;
          this.lastFinalized = result.finalized;
        } else {
          summary = await this.sessionSocket.stopAudioStream(streamId, 5000);
        }
        this.lastServerSummary = summary;
      } catch (err: unknown) {
        // Fallback if stop timed out
        this.callbacks.onError(
          err instanceof Error ? err.message : 'Failed to receive server audio confirmation.'
        );
      }
    }

    this.setState('idle');
    this.emitStatistics(
      summary
        ? `Streaming stopped. Server confirmed ${summary.chunksReceived} chunks (${summary.pcmBytes} B, ${summary.durationMs.toFixed(1)} ms).`
        : 'Streaming stopped.'
    );
  }

  /**
   * Stops local microphone capture and flushes any final tail PCM frames
   * while leaving the active WebSocket stream open for finalization.
   */
  public stopMicrophoneCapture(): void {
    if (this.captureStoppedForFinalize) return;
    if (this.state === 'idle' || this.state === 'stopping') return;
    this.captureStoppedForFinalize = true;
    this.emitInputLevel(0);
    this.pcmManager.stop();
  }

  /**
   * Stops a conversation stream and returns the server's ConversationFinalizedEvent,
   * throwing if finalization confirmation fails or times out.
   */
  public async stopConversation(): Promise<ConversationFinalizedEvent | null> {
    if (this.state === 'idle' || this.state === 'stopping') {
      return this.lastFinalized;
    }

    this.attemptSeq++;
    const streamId = this.activeStreamId;
    this.activeStreamId = null;
    this.activeMode = undefined;

    this.setState('stopping');
    if (!this.captureStoppedForFinalize) {
      this.captureStoppedForFinalize = true;
      this.pcmManager.stop();
    }

    try {
      if (!streamId) {
        return null;
      }
      const { stopped, finalized } = await this.sessionSocket.stopConversationStream(streamId, 10000);
      this.lastServerSummary = stopped;
      this.lastFinalized = finalized;
      return finalized;
    } finally {
      this.setState('idle');
    }
  }

  /**
   * Complete cleanup on unmount or pagehide.
   */
  public destroy(): void {
    this.attemptSeq++;
    const streamId = this.activeStreamId;
    this.activeStreamId = null;

    if (streamId) {
      this.sessionSocket.stopAudioStream(streamId).catch(() => {});
    }

    this.pcmManager.destroy();
    this.emitInputLevel(0);
    this.state = 'idle';
    this.lastServerSummary = null;
    this.lastPcmStats = null;
  }
}

