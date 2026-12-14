/**
 * CallSathi Browser WebSocket Connection Service (Milestone V2 Checkpoint 2.3).
 *
 * Handles:
 * - Connecting to /ws/session on the backend via native WebSocket.
 * - Strict handshake validation: requires session.ready message before transitioning to 'connected'.
 * - 5-second connection & readiness timeout.
 * - Attempt token sequencing to prevent duplicate connections and cancel pending attempts.
 * - Application-level ping/pong test with 3-second timeout measuring round-trip time.
 * - Safe lifecycle management, bounded disconnect, and unmount / pagehide teardown.
 *
 * Exchanges JSON control messages and binary PCM for audio streams.
 */

import { getApiBaseUrl } from '../api/health.ts';

export type SessionSocketState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'disconnecting'
  | 'error';

export interface SessionReadyEvent {
  protocolVersion: number;
  sessionId: string;
}

export interface AudioFormatSpec {
  sampleRate: 16000;
  channels: 1;
  bitDepth: 16;
  encoding: 'pcm_s16le';
  byteOrder: 'little-endian';
  samplesPerChunk: 320;
}

export interface AudioReadyEvent {
  streamId: string;
  callId?: string;
  format: AudioFormatSpec;
}

export interface AudioStoppedSummary {
  streamId: string;
  chunksReceived: number;
  sampleFrames: number;
  pcmBytes: number;
  durationMs: number;
}

export interface ConversationFinalizedEvent {
  callId: string;
  streamId: string;
  status: 'completed' | 'interrupted' | 'failed';
  endReason: 'user_end' | 'assistant_end' | 'browser_disconnect' | 'provider_error' | 'server_shutdown';
  saved: boolean;
  callRecordSaved: boolean;
  transcriptSaved: boolean;
  callerAudioState: string;
  assistantAudioState: string;
  summaryState: string;
  error: string | null;
}

export interface ConversationEndEvent {
  callId: string;
  streamId: string;
  reason: string;
}

export interface SessionSocketCallbacks {
  onStateChange: (state: SessionSocketState) => void;
  onSessionReady?: (ready: SessionReadyEvent) => void;
  onError: (error: string | null) => void;
  onRoundTripMeasured?: (rttMs: number) => void;
  onAudioStreamClosed?: (reason: string) => void;
  onReplyAudio?: (pcm: ArrayBuffer) => void;
  onReplyInterrupted?: () => void;
  onConversationEnding?: (event: ConversationEndEvent) => void;
  onConversationEndRequested?: (event: ConversationEndEvent) => void;
  onConversationFinalized?: (event: ConversationFinalizedEvent) => void;
}

/**
 * Derives the WebSocket URL from the HTTP base URL.
 * http:// becomes ws://, https:// becomes wss://, path is /ws/session.
 */
export function getSessionWebSocketUrl(baseUrl: string = getApiBaseUrl()): string {
  const url = new URL(baseUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/ws/session';
  return url.toString();
}

export class SessionSocketManager {
  private state: SessionSocketState = 'disconnected';
  private ws: WebSocket | null = null;
  private attemptSeq = 0;
  private sessionId: string | null = null;
  private readinessTimer: number | null = null;
  private pingTimer: number | null = null;
  private disconnectTimer: number | null = null;
  private pendingPing: { requestId: string; startTime: number } | null = null;

  // Active audio stream & in-flight requests (V2C4C2 / V3)
  private activeStream: { streamId: string; callId?: string } | null = null;
  private pendingAudioStart: {
    resolve: (result: AudioReadyEvent) => void;
    reject: (err: Error) => void;
    timer: number;
  } | null = null;
  private pendingAudioStop: {
    streamId: string;
    resolve: (summary: AudioStoppedSummary) => void;
    reject: (err: Error) => void;
    timer: number;
  } | null = null;
  private pendingConversationFinalize: {
    streamId: string;
    resolve: (event: ConversationFinalizedEvent) => void;
    reject: (err: Error) => void;
    timer: number;
  } | null = null;

  private readonly callbacks: SessionSocketCallbacks;

  constructor(callbacks: SessionSocketCallbacks) {
    this.callbacks = callbacks;
  }

  public getState(): SessionSocketState {
    return this.state;
  }

  public getSessionId(): string | null {
    return this.sessionId;
  }

  public getActiveAudioStream(): { streamId: string; callId?: string } | null {
    return this.activeStream ? { ...this.activeStream } : null;
  }

  private setState(newState: SessionSocketState): void {
    if (this.state !== newState) {
      this.state = newState;
      this.callbacks.onStateChange(newState);
    }
  }

  /**
   * Initiates connection to /ws/session.
   * State transitions to 'connecting' and awaits 'session.ready' before 'connected'.
   */
  public async connect(): Promise<void> {
    if (this.state === 'connected' || this.state === 'connecting') {
      return;
    }

    const currentAttempt = ++this.attemptSeq;
    this.clearTimers();
    this.cleanupSocket();

    this.setState('connecting');
    this.callbacks.onError(null);

    let wsUrl: string;
    try {
      wsUrl = getSessionWebSocketUrl();
    } catch {
      this.setState('error');
      this.callbacks.onError('Invalid backend URL configured for WebSocket connection.');
      return;
    }

    // 5-second readiness timeout: covers TCP handshake + server session.ready
    this.readinessTimer = window.setTimeout(() => {
      if (this.attemptSeq === currentAttempt && this.state === 'connecting') {
        this.cleanupSocket();
        this.setState('error');
        this.callbacks.onError('Connection timed out waiting for backend readiness (5s).');
      }
    }, 5000);

    let socket: WebSocket;
    try {
      socket = new WebSocket(wsUrl);
    } catch (err: unknown) {
      if (this.attemptSeq === currentAttempt) {
        this.clearTimers();
        this.setState('error');
        this.callbacks.onError(
          err instanceof Error ? err.message : 'Failed to create WebSocket.'
        );
      }
      return;
    }

    this.ws = socket;
    socket.binaryType = 'arraybuffer';

    socket.onopen = () => {
      if (this.attemptSeq !== currentAttempt) {
        try {
          socket.close(1000, 'Superseded');
        } catch {}
        return;
      }
      // Note: We do NOT transition to 'connected' here.
      // We strictly wait for the backend to send session.ready.
    };

    socket.onmessage = (event: MessageEvent) => {
      if (this.attemptSeq !== currentAttempt) return;
      if (event.data instanceof ArrayBuffer) {
        if (this.activeStream) this.callbacks.onReplyAudio?.(event.data);
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(typeof event.data === 'string' ? event.data : '');
      } catch {
        return;
      }

      if (!parsed || typeof parsed !== 'object') return;
      const msg = parsed as Record<string, unknown>;

      if (msg.type === 'session.ready') {
        if (msg.protocolVersion === 1 && typeof msg.sessionId === 'string') {
          if (this.readinessTimer !== null) {
            window.clearTimeout(this.readinessTimer);
            this.readinessTimer = null;
          }
          this.sessionId = msg.sessionId;
          this.setState('connected');
          this.callbacks.onSessionReady?.({
            protocolVersion: msg.protocolVersion,
            sessionId: msg.sessionId,
          });
        }
      } else if (msg.type === 'session.pong') {
        if (
          this.pendingPing &&
          typeof msg.requestId === 'string' &&
          msg.requestId === this.pendingPing.requestId
        ) {
          const rtt = performance.now() - this.pendingPing.startTime;
          if (this.pingTimer !== null) {
            window.clearTimeout(this.pingTimer);
            this.pingTimer = null;
          }
          this.pendingPing = null;
          this.callbacks.onRoundTripMeasured?.(rtt);
        }
      } else if (msg.type === 'audio.ready') {
        if (this.pendingAudioStart && typeof msg.streamId === 'string' && msg.streamId.length > 0) {
          const fmt = msg.format as Record<string, unknown> | undefined;
          if (
            fmt &&
            fmt.sampleRate === 16000 &&
            fmt.channels === 1 &&
            fmt.bitDepth === 16 &&
            fmt.encoding === 'pcm_s16le' &&
            fmt.samplesPerChunk === 320
          ) {
            this.pendingAudioStart.resolve({
              streamId: msg.streamId,
              callId: typeof msg.callId === 'string' ? msg.callId : undefined,
              format: fmt as unknown as AudioFormatSpec,
            });
          } else {
            this.pendingAudioStart.reject(
              new Error('Backend audio.ready format mismatch.')
            );
          }
        }
      } else if (msg.type === 'audio.interrupted') {
        if (this.activeStream && msg.streamId === this.activeStream.streamId) {
          this.callbacks.onReplyInterrupted?.();
        }
      } else if (msg.type === 'audio.stopped') {
        if (
          this.pendingAudioStop &&
          typeof msg.streamId === 'string' &&
          msg.streamId === this.pendingAudioStop.streamId
        ) {
          this.pendingAudioStop.resolve({
            streamId: msg.streamId,
            chunksReceived: typeof msg.chunksReceived === 'number' ? msg.chunksReceived : 0,
            sampleFrames: typeof msg.sampleFrames === 'number' ? msg.sampleFrames : 0,
            pcmBytes: typeof msg.pcmBytes === 'number' ? msg.pcmBytes : 0,
            durationMs: typeof msg.durationMs === 'number' ? msg.durationMs : 0,
          });
        }
      } else if (msg.type === 'conversation.ending') {
        if (this.activeStream && msg.streamId === this.activeStream.streamId) {
          this.callbacks.onConversationEnding?.({
            streamId: typeof msg.streamId === 'string' ? msg.streamId : '',
            callId: typeof msg.callId === 'string' ? msg.callId : '',
            reason: typeof msg.reason === 'string' ? msg.reason : 'caller_confirmed_end',
          });
        }
      } else if (msg.type === 'conversation.end_requested') {
        if (this.activeStream && msg.streamId === this.activeStream.streamId) {
          this.callbacks.onConversationEndRequested?.({
            streamId: typeof msg.streamId === 'string' ? msg.streamId : '',
            callId: typeof msg.callId === 'string' ? msg.callId : '',
            reason: typeof msg.reason === 'string' ? msg.reason : 'caller_confirmed_end',
          });
        }
      } else if (msg.type === 'conversation.finalized') {
        const finalizedEvent: ConversationFinalizedEvent = {
          callId: typeof msg.callId === 'string' ? msg.callId : '',
          streamId: typeof msg.streamId === 'string' ? msg.streamId : '',
          status:
            msg.status === 'completed' || msg.status === 'interrupted' || msg.status === 'failed'
              ? msg.status
              : 'failed',
          endReason:
            msg.endReason === 'user_end' ||
            msg.endReason === 'assistant_end' ||
            msg.endReason === 'browser_disconnect' ||
            msg.endReason === 'provider_error' ||
            msg.endReason === 'server_shutdown'
              ? msg.endReason
              : 'provider_error',
          saved: msg.saved === true,
          callRecordSaved: msg.callRecordSaved === true,
          transcriptSaved: msg.transcriptSaved === true,
          callerAudioState: typeof msg.callerAudioState === 'string' ? msg.callerAudioState : 'unavailable',
          assistantAudioState: typeof msg.assistantAudioState === 'string' ? msg.assistantAudioState : 'unavailable',
          summaryState: typeof msg.summaryState === 'string' ? msg.summaryState : 'unavailable',
          error: typeof msg.error === 'string' ? msg.error : null,
        };
        this.callbacks.onConversationFinalized?.(finalizedEvent);
        if (
          this.pendingConversationFinalize &&
          finalizedEvent.streamId === this.pendingConversationFinalize.streamId
        ) {
          this.pendingConversationFinalize.resolve(finalizedEvent);
        }
      }
    };

    socket.onerror = () => {
      if (this.attemptSeq !== currentAttempt) return;
      if (this.state === 'connecting') {
        this.clearTimers();
        this.cleanupSocket();
        this.setState('error');
        this.callbacks.onError(
          'Unable to establish WebSocket connection to backend. Ensure the backend server is running and accessible.'
        );
      }
    };

    socket.onclose = (event: CloseEvent) => {
      if (this.attemptSeq !== currentAttempt) return;

      this.clearTimers();
      const hadActiveAudio = this.activeStream !== null;
      this.activeStream = null;
      this.cleanupSocket();

      if (hadActiveAudio) {
        this.callbacks.onAudioStreamClosed?.(
          event.reason ? `Connection closed by server (${event.code}): ${event.reason}` : `Connection closed (code ${event.code})`
        );
      }

      if (this.state === 'disconnecting') {
        this.setState('disconnected');
      } else if (this.state === 'connected') {
        if (event.code === 1000 || event.code === 1001) {
          this.setState('disconnected');
        } else {
          this.setState('error');
          this.callbacks.onError(
            event.reason
              ? `Connection closed by server (${event.code}): ${event.reason}`
              : `Connection closed unexpectedly (code ${event.code}).`
          );
        }
      } else if (this.state === 'connecting') {
        this.setState('error');
        this.callbacks.onError(
          event.reason
            ? `Connection rejected (${event.code}): ${event.reason}`
            : 'Connection closed before readiness acknowledgement.'
        );
      }
    };
  }

  /**
   * Sends an application-level ping message and measures round-trip time.
   * Throws if not connected or if another ping is already in progress.
   */
  public async sendPing(): Promise<number> {
    if (this.state !== 'connected' || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Cannot send ping: WebSocket is not connected.');
    }

    if (this.pendingPing) {
      throw new Error('A ping request is already in flight. Please wait.');
    }

    const requestId = `ping-${Math.random().toString(36).substring(2, 9)}`;
    const startTime = performance.now();

    return new Promise<number>((resolve, reject) => {
      this.pendingPing = { requestId, startTime };

      // 3-second ping response timeout
      this.pingTimer = window.setTimeout(() => {
        if (this.pendingPing?.requestId === requestId) {
          this.pendingPing = null;
          this.pingTimer = null;
          reject(new Error('Ping response timed out after 3 seconds.'));
        }
      }, 3000);

      const originalOnRoundTrip = this.callbacks.onRoundTripMeasured;
      this.callbacks.onRoundTripMeasured = (rtt) => {
        originalOnRoundTrip?.(rtt);
        resolve(rtt);
      };

      try {
        this.ws!.send(JSON.stringify({ type: 'session.ping', requestId }));
      } catch (err) {
        if (this.pingTimer !== null) {
          window.clearTimeout(this.pingTimer);
          this.pingTimer = null;
        }
        this.pendingPing = null;
        reject(err instanceof Error ? err : new Error('Failed to send ping.'));
      }
    });
  }

  /**
   * Starts an audio stream over the existing WebSocket connection.
   * Sends audio.start with the validated C1 format declaration and awaits audio.ready.
   * Enforces that only one active audio stream can run on this socket at a time.
   */
  public async startAudioStream(
    timeoutMs: number = 5000,
    mode?: 'conversation'
  ): Promise<AudioReadyEvent> {
    if (this.state !== 'connected' || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Cannot start audio stream: WebSocket is not connected.');
    }

    if (this.activeStream) {
      throw new Error('An audio stream is already active on this WebSocket connection.');
    }

    if (this.pendingAudioStart) {
      throw new Error('An audio stream start request is already in progress.');
    }

    return new Promise<AudioReadyEvent>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        if (this.pendingAudioStart) {
          this.pendingAudioStart = null;
          reject(new Error('Audio stream start timed out waiting for the backend.'));
        }
      }, timeoutMs);

      this.pendingAudioStart = {
        timer,
        resolve: (result) => {
          window.clearTimeout(timer);
          this.pendingAudioStart = null;
          this.activeStream = { streamId: result.streamId, callId: result.callId };
          resolve(result);
        },
        reject: (err) => {
          window.clearTimeout(timer);
          this.pendingAudioStart = null;
          reject(err);
        },
      };

      const startPayload = {
        type: 'audio.start',
        ...(mode ? { mode } : {}),
        format: {
          sampleRate: 16000,
          channels: 1,
          bitDepth: 16,
          encoding: 'pcm_s16le',
          byteOrder: 'little-endian',
          samplesPerChunk: 320,
        },
      };

      try {
        this.ws!.send(JSON.stringify(startPayload));
      } catch (err) {
        window.clearTimeout(timer);
        this.pendingAudioStart = null;
        reject(err instanceof Error ? err : new Error('Failed to send audio.start payload.'));
      }
    });
  }

  /**
   * Sends a single raw binary audio PCM frame over the WebSocket.
   * Throws if no active stream exists or if the socket is not OPEN.
   */
  public sendAudioFrame(chunk: Uint8Array): void {
    if (!this.activeStream) {
      throw new Error('Cannot send audio frame: no active audio stream.');
    }
    if (this.state !== 'connected' || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Cannot send audio frame: WebSocket is not open.');
    }
    if (this.ws.bufferedAmount > 64 * 1024) {
      throw new Error('The backend connection is too slow to send microphone audio in real time.');
    }
    (this.ws as any).send(chunk);
  }

  /**
   * Stops the active audio stream.
   * Sends audio.stop with the streamId and awaits audio.stopped with summary metrics.
   */
  public async stopAudioStream(
    streamId: string,
    timeoutMs: number = 5000
  ): Promise<AudioStoppedSummary> {
    if (!this.activeStream || this.activeStream.streamId !== streamId) {
      throw new Error('Cannot stop audio stream: streamId mismatch or no active audio stream.');
    }

    if (this.pendingAudioStop) {
      throw new Error('An audio stream stop request is already in progress.');
    }

    if (this.state !== 'connected' || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.activeStream = null;
      throw new Error('Cannot stop audio stream: WebSocket is not open.');
    }

    return new Promise<AudioStoppedSummary>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        if (this.pendingAudioStop) {
          this.pendingAudioStop = null;
          this.activeStream = null;
          reject(new Error('Audio stream stop timed out waiting for backend audio.stopped (5s).'));
        }
      }, timeoutMs);

      this.pendingAudioStop = {
        streamId,
        timer,
        resolve: (summary) => {
          window.clearTimeout(timer);
          this.pendingAudioStop = null;
          this.activeStream = null;
          resolve(summary);
        },
        reject: (err) => {
          window.clearTimeout(timer);
          this.pendingAudioStop = null;
          this.activeStream = null;
          reject(err);
        },
      };

      try {
        this.ws!.send(JSON.stringify({ type: 'audio.stop', streamId }));
      } catch (err) {
        window.clearTimeout(timer);
        this.pendingAudioStop = null;
        this.activeStream = null;
        reject(err instanceof Error ? err : new Error('Failed to send audio.stop payload.'));
      }
    });
  }

  /**
   * Stops an active conversation audio stream and waits for both audio.stopped
   * and the V3 conversation.finalized confirmation before resolving.
   */
  public async stopConversationStream(
    streamId: string,
    timeoutMs: number = 10000
  ): Promise<{ stopped: AudioStoppedSummary; finalized: ConversationFinalizedEvent }> {
    if (!this.activeStream || this.activeStream.streamId !== streamId) {
      throw new Error('Cannot stop conversation: streamId mismatch or no active audio stream.');
    }

    if (this.pendingAudioStop || this.pendingConversationFinalize) {
      throw new Error('A conversation stop request is already in progress.');
    }

    if (this.state !== 'connected' || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.activeStream = null;
      throw new Error('Cannot finalize conversation: WebSocket is not open.');
    }

    const rejectHandlers: {
      stop?: (err: Error) => void;
      finalize?: (err: Error) => void;
    } = {};

    const stoppedPromise = new Promise<AudioStoppedSummary>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        if (this.pendingAudioStop) {
          this.pendingAudioStop = null;
          reject(new Error('Timed out waiting for audio.stopped confirmation.'));
        }
      }, timeoutMs);

      const handleReject = (err: Error) => {
        window.clearTimeout(timer);
        this.pendingAudioStop = null;
        reject(err);
      };
      rejectHandlers.stop = handleReject;

      this.pendingAudioStop = {
        streamId,
        timer,
        resolve: (summary) => {
          window.clearTimeout(timer);
          this.pendingAudioStop = null;
          resolve(summary);
        },
        reject: handleReject,
      };
    });

    const finalizedPromise = new Promise<ConversationFinalizedEvent>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        if (this.pendingConversationFinalize) {
          this.pendingConversationFinalize = null;
          reject(new Error('Timed out waiting for conversation save confirmation.'));
        }
      }, timeoutMs);

      const handleReject = (err: Error) => {
        window.clearTimeout(timer);
        this.pendingConversationFinalize = null;
        reject(err);
      };
      rejectHandlers.finalize = handleReject;

      this.pendingConversationFinalize = {
        streamId,
        timer,
        resolve: (event) => {
          window.clearTimeout(timer);
          this.pendingConversationFinalize = null;
          resolve(event);
        },
        reject: handleReject,
      };
    });

    try {
      this.ws.send(JSON.stringify({ type: 'audio.stop', streamId }));
    } catch (err) {
      this.activeStream = null;
      const sendErr = err instanceof Error ? err : new Error('Failed to send audio.stop.');
      rejectHandlers.stop?.(sendErr);
      rejectHandlers.finalize?.(sendErr);
      throw sendErr;
    }

    try {
      const [stopped, finalized] = await Promise.all([stoppedPromise, finalizedPromise]);
      return { stopped, finalized };
    } finally {
      this.activeStream = null;
    }
  }

  /**
   * Disconnects the active WebSocket session gracefully.
   */
  public disconnect(): void {
    this.attemptSeq++;
    this.clearTimers();
    this.pendingPing = null;
    this.sessionId = null;
    this.activeStream = null;

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      this.setState('disconnecting');
      try {
        this.ws.close(1000, 'Client disconnected');
      } catch {}

      // Bounded settle timeout: if onclose does not fire within 500ms, settle state
      this.disconnectTimer = window.setTimeout(() => {
        this.cleanupSocket();
        this.setState('disconnected');
      }, 500);
    } else {
      this.cleanupSocket();
      this.setState('disconnected');
    }
  }

  /**
   * Complete cleanup on unmount or pagehide.
   */
  public destroy(): void {
    this.attemptSeq++;
    this.clearTimers();
    this.cleanupSocket();
    this.state = 'disconnected';
    this.sessionId = null;
    this.pendingPing = null;
    this.activeStream = null;
  }

  private clearTimers(): void {
    if (this.readinessTimer !== null) {
      window.clearTimeout(this.readinessTimer);
      this.readinessTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearTimeout(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.disconnectTimer !== null) {
      window.clearTimeout(this.disconnectTimer);
      this.disconnectTimer = null;
    }
    if (this.pendingAudioStart) {
      window.clearTimeout(this.pendingAudioStart.timer);
      this.pendingAudioStart.reject(new Error('Audio stream start cancelled.'));
      this.pendingAudioStart = null;
    }
    if (this.pendingAudioStop) {
      window.clearTimeout(this.pendingAudioStop.timer);
      this.pendingAudioStop.reject(new Error('Audio stream stop cancelled.'));
      this.pendingAudioStop = null;
    }
    if (this.pendingConversationFinalize) {
      window.clearTimeout(this.pendingConversationFinalize.timer);
      this.pendingConversationFinalize.reject(new Error('Conversation finalization cancelled.'));
      this.pendingConversationFinalize = null;
    }
  }

  private cleanupSocket(): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      try {
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close(1000, 'Teardown');
        }
      } catch {}
      this.ws = null;
    }
  }
}

