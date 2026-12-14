import { IncomingMessage, Server } from 'node:http';
import { ClinicVoiceBridge } from '../clinic/voice-bridge';
import { Duplex } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket, RawData } from 'ws';
import { logger } from '../../utils/logger';
import { env } from '../../config/env';
import { categorizeAiError } from '../../utils/error-safety';
import {
  DEFAULT_OWNER_SETTINGS,
  OwnerReceptionistSettings,
  getActivePersona,
  getPersonaById,
} from '../../config/assistant-persona';
import { settingsRepository } from '../settings/settings-repository';
import {
  END_CALL_TOOL_NAME,
  openGeminiLiveSession,
  LiveSessionHandle,
  OpenLiveSessionOptions,
} from '../ai/gemini-live.service';
import {
  AudioTrackMetadata,
  CallEndReason,
  CallRecord,
  CallStatus,
  ConversationFinalizedMessage,
  SummaryState,
  TranscriptEntry,
} from '../calls/call-types';
import { PcmTrackRecorder } from '../calls/pcm-track-recorder';
import { TranscriptCollector } from '../calls/transcript-collector';
import { CallStore, callRepository } from '../calls/call-repository';
import { CallSummaryResult, generateCallSummary } from '../calls/call-summary.service';

export interface SessionReadyMessage {
  type: 'session.ready';
  protocolVersion: 1;
  sessionId: string;
}

export interface SessionPongMessage {
  type: 'session.pong';
  requestId: string;
}

export interface SessionPingMessage {
  type: 'session.ping';
  requestId: string;
}

export interface AudioFormatSpec {
  sampleRate: 16000;
  channels: 1;
  bitDepth: 16;
  encoding: 'pcm_s16le';
  byteOrder?: 'little-endian';
  samplesPerChunk: 320;
}

export interface AudioStartMessage {
  type: 'audio.start';
  mode?: 'conversation';
  format?: AudioFormatSpec;
  sampleRate?: number;
  channels?: number;
  bitDepth?: number;
  encoding?: string;
  byteOrder?: string;
  samplesPerChunk?: number;
}

export interface AudioReadyMessage {
  type: 'audio.ready';
  streamId: string;
  callId?: string;
  format: Required<AudioFormatSpec>;
}

export interface AudioStopMessage {
  type: 'audio.stop';
  streamId: string;
}

export interface AudioStoppedMessage {
  type: 'audio.stopped';
  streamId: string;
  chunksReceived: number;
  sampleFrames: number;
  pcmBytes: number;
  durationMs: number;
}

export type ServerToClientMessage =
  | SessionReadyMessage
  | SessionPongMessage
  | AudioReadyMessage
  | AudioStoppedMessage
  | ConversationFinalizedMessage
  | { type: 'conversation.ending'; streamId: string; callId: string; reason: string }
  | { type: 'conversation.end_requested'; streamId: string; callId: string; reason: string }
  | { type: 'audio.interrupted'; streamId: string };

export type ClientToServerMessage =
  | SessionPingMessage
  | AudioStartMessage
  | AudioStopMessage;

export type ConversationSessionHandle = Pick<LiveSessionHandle, 'sendAudio' | 'close'> &
  Partial<Pick<LiveSessionHandle, 'sendToolResponse'>> & {
    model?: string;
    persona?: { id: string; displayName: string };
  };

export interface SessionGatewayOptions {
  /** Allowed frontend origin for CORS/Origin validation (default: env.FRONTEND_ORIGIN). */
  allowedOrigin?: string;
  clinicBridge?: ClinicVoiceBridge;
  /** Whether the WebSocket endpoint is enabled (default: env.NODE_ENV === 'development'). */
  enabled?: boolean;
  /** Maximum allowed incoming payload in bytes (default: 8192 = 8 KiB). */
  maxPayloadBytes?: number;
  /** Maximum control messages allowed per connection in the rate-limit window (default: 30). */
  rateLimitMaxMessages?: number;
  /** Rate-limit window in milliseconds for control messages (default: 10000 = 10s). */
  rateLimitWindowMs?: number;
  /** Maximum audio frames allowed per connection in the audio rate-limit window (default: 100). */
  audioRateLimitMaxFrames?: number;
  /** Audio rate-limit window in milliseconds (default: 1000 = 1s). */
  audioRateLimitWindowMs?: number;
  /** Heartbeat check interval in milliseconds (default: 30000 = 30s). */
  heartbeatIntervalMs?: number;
  openConversation?: (options: OpenLiveSessionOptions) => Promise<ConversationSessionHandle>;
  /** Store used for persisting V3 call records, transcripts, and GridFS WAVs. */
  callStore?: CallStore;
  /** Post-call summary generator. */
  summarizeCall?: (params: { entries: TranscriptEntry[]; personaName: string }) => Promise<CallSummaryResult>;
  /** Optional base directory for temporary call PCM/WAV files. */
  recordingsTempDir?: string;
  /** Optional hook to inject a write error during recording for testing. */
  simulateRecordingWriteFailureAfterBytes?: number;
  /** Settling wait before emitting conversation.end_requested after end_call tool response (default: 1200ms). */
  endCallGoodbyeWaitMs?: number;
  /** Optional settings loader supplying configured persona and owner details for each live call. */
  loadSettings?: () => Promise<OwnerReceptionistSettings>;
}

interface ConversationState {
  callId: string;
  startedAt: Date;
  personaId: string;
  personaName: string;
  model: string;
  controller: AbortController;
  session?: ConversationSessionHandle;
  readySent: boolean;
  initialDbError: string | null;
  callerRecorder: PcmTrackRecorder;
  assistantRecorder: PcmTrackRecorder;
  transcriptCollector: TranscriptCollector;
  finalizationPromise: Promise<ConversationFinalizedMessage> | null;
  endCallState: 'idle' | 'awaiting_goodbye' | 'end_dispatched';
  endCallReason: string | null;
  stopForwardingAudio: boolean;
  toolCallPending: boolean;
  endCallTimer: NodeJS.Timeout | null;
  endCallCeilingTimer: NodeJS.Timeout | null;
}

interface ActiveAudioStream {
  streamId: string;
  chunksReceived: number;
  sampleFrames: number;
  pcmBytes: number;
  terminalPartialReceived: boolean;
  conversation?: ConversationState;
}

interface ManagedWebSocket extends WebSocket {
  sessionId: string;
  isAlive: boolean;
  messageTimestamps: number[];
  audioFrameTimestamps: number[];
  activeAudioStream: ActiveAudioStream | null;
  finalizingStreamId?: string;
}

/**
 * CallSathi Browser Session Gateway.
 *
 * Manages WebSocket connections on /ws/session:
 * - Validates path and strict Origin header before upgrading.
 * - Restricts endpoint to development mode by default (Origin checking is not user authentication).
 * - Enforces 8 KiB max payload.
 * - Accepts and validates streaming 16 kHz mono PCM16 binary audio frames during active audio streams.
 * - Relays audio and interruption events during opt-in Gemini Live conversations.
 * - Rejects binary messages received outside an active audio stream.
 * - Versioned JSON control protocol: session.ready, session.ping/pong, audio.start/ready, audio.stop/stopped.
 * - Per-connection sliding-window rate limiting (separate control-message and audio-frame limits).
 * - Server-side heartbeat to detect dead sockets.
 * - Bounded graceful shutdown with client termination fallback.
 */
export class SessionGateway {
  private readonly options: {
    allowedOrigin: string;
    enabled: boolean;
    maxPayloadBytes: number;
    rateLimitMaxMessages: number;
    rateLimitWindowMs: number;
    audioRateLimitMaxFrames: number;
    audioRateLimitWindowMs: number;
    heartbeatIntervalMs: number;
    openConversation: (options: OpenLiveSessionOptions) => Promise<ConversationSessionHandle>;
    callStore: CallStore;
    summarizeCall: (params: { entries: TranscriptEntry[]; personaName: string }) => Promise<CallSummaryResult>;
    recordingsTempDir?: string;
    simulateRecordingWriteFailureAfterBytes?: number;
    endCallGoodbyeWaitMs: number;
    loadSettings: () => Promise<OwnerReceptionistSettings>;
  };
  private readonly wss: WebSocketServer;
  private readonly clinicBridge: ClinicVoiceBridge;
  private readonly clients = new Set<ManagedWebSocket>();
  private readonly pendingFinalizations = new Set<Promise<unknown>>();
  private readonly pendingSummaryTasks = new Set<Promise<void>>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private isAcceptingUpgrades = true;
  private attachedServer: Server | null = null;
  private boundUpgradeHandler: ((req: IncomingMessage, socket: Duplex, head: Buffer) => void) | null = null;

  constructor(options: SessionGatewayOptions = {}) {
    this.clinicBridge = options.clinicBridge ?? new ClinicVoiceBridge();
    this.options = {
      allowedOrigin: options.allowedOrigin ?? env.FRONTEND_ORIGIN,
      enabled: options.enabled ?? env.NODE_ENV === 'development',
      maxPayloadBytes: options.maxPayloadBytes ?? 8192,
      rateLimitMaxMessages: options.rateLimitMaxMessages ?? 30,
      rateLimitWindowMs: options.rateLimitWindowMs ?? 10000,
      audioRateLimitMaxFrames: options.audioRateLimitMaxFrames ?? 100,
      audioRateLimitWindowMs: options.audioRateLimitWindowMs ?? 1000,
      heartbeatIntervalMs: options.heartbeatIntervalMs ?? 30000,
      openConversation: options.openConversation ?? openGeminiLiveSession,
      callStore: options.callStore ?? callRepository,
      summarizeCall:
        options.summarizeCall ??
        (({ entries, personaName }) => generateCallSummary({ entries, personaName })),
      recordingsTempDir: options.recordingsTempDir,
      simulateRecordingWriteFailureAfterBytes: options.simulateRecordingWriteFailureAfterBytes,
      endCallGoodbyeWaitMs: options.endCallGoodbyeWaitMs ?? 1200,
      loadSettings:
        options.loadSettings ??
        (options.callStore
          ? async () => DEFAULT_OWNER_SETTINGS
          : () => settingsRepository.getSettings()),
    };

    this.wss = new WebSocketServer({
      noServer: true,
      perMessageDeflate: false,
      maxPayload: this.options.maxPayloadBytes,
    });

    this.setupWssEvents();
    this.startHeartbeat();
  }

  /**
   * Attaches the gateway's upgrade listener to an HTTP server.
   */
  public attachToServer(server: Server): void {
    if (this.attachedServer) {
      throw new Error('SessionGateway is already attached to an HTTP server');
    }
    this.attachedServer = server;
    this.boundUpgradeHandler = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      this.handleUpgrade(req, socket, head);
    };
    server.on('upgrade', this.boundUpgradeHandler);
  }

  /**
   * Detaches the upgrade handler from the attached HTTP server.
   */
  public detachFromServer(): void {
    if (this.attachedServer && this.boundUpgradeHandler) {
      this.attachedServer.removeListener('upgrade', this.boundUpgradeHandler);
      this.attachedServer = null;
      this.boundUpgradeHandler = null;
    }
  }

  /**
   * Handles incoming HTTP upgrade requests for /ws/session.
   */
  public handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    if (!this.isAcceptingUpgrades) {
      this.rejectUpgrade(socket, 503, 'Service Unavailable');
      return;
    }

    let pathname = '';
    try {
      const parsed = new URL(req.url || '', 'http://localhost');
      pathname = parsed.pathname;
    } catch {
      this.rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    if (pathname === '/ws/session' && !this.options.enabled || pathname === '/ws/clinic' && process.env.CURAAI_VOICE_ENABLED === 'false') {
      this.rejectUpgrade(socket, 404, 'Not Found');
      return;
    }

    if (pathname !== '/ws/session' && pathname !== '/ws/clinic') {
      logger.warn({ pathname }, 'WebSocket upgrade rejected: unknown path');
      this.rejectUpgrade(socket, 404, 'Not Found');
      return;
    }

    // Origin header validation: Express CORS middleware does not protect WebSocket upgrades.
    // Allow only exact configured FRONTEND_ORIGIN. Reject missing or mismatched Origin headers.
    const originHeader = req.headers.origin;
    if (!originHeader || originHeader !== this.options.allowedOrigin) {
      logger.warn(
        {
          origin: originHeader || 'missing',
          expectedOrigin: this.options.allowedOrigin,
        },
        'WebSocket upgrade rejected: invalid or missing Origin header'
      );
      this.rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.wss.emit('connection', ws, req);
    });
  }

  private rejectUpgrade(socket: Duplex, statusCode: number, statusText: string): void {
    try {
      socket.write(
        `HTTP/1.1 ${statusCode} ${statusText}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n`
      );
    } catch {}
    try {
      socket.destroy();
    } catch {}
  }

  private setupWssEvents(): void {
    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      if (new URL(req.url || '', 'http://localhost').pathname === '/ws/clinic') {
        this.clients.add(ws as ManagedWebSocket);
        (ws as ManagedWebSocket).isAlive = true;
        ws.on('pong', () => { (ws as ManagedWebSocket).isAlive = true; });
        ws.on('message', (data, binary) => { void this.clinicBridge.message(ws, data, binary); });
        ws.on('close', () => { this.clients.delete(ws as ManagedWebSocket); void this.clinicBridge.close(ws); });
        ws.on('error', () => { this.clients.delete(ws as ManagedWebSocket); void this.clinicBridge.close(ws); });
        void this.clinicBridge.connect(ws, req).catch(() => ws.close(1008, 'Clinic session unavailable'));
        return;
      }
      const sessionId = randomUUID();
      const managedWs = ws as ManagedWebSocket;
      managedWs.sessionId = sessionId;
      managedWs.isAlive = true;
      managedWs.messageTimestamps = [];
      managedWs.audioFrameTimestamps = [];
      managedWs.activeAudioStream = null;

      this.clients.add(managedWs);

      logger.info(
        {
          sessionId,
          remoteAddress: req.socket.remoteAddress,
        },
        'WebSocket session connected'
      );

      // Heartbeat reply
      managedWs.on('pong', () => {
        managedWs.isAlive = true;
      });

      // Send immediate readiness confirmation
      const readyPayload: SessionReadyMessage = {
        type: 'session.ready',
        protocolVersion: 1,
        sessionId,
      };

      try {
        managedWs.send(JSON.stringify(readyPayload));
      } catch (err) {
        logger.error({ sessionId, err }, 'Failed to send session.ready payload');
        managedWs.terminate();
        this.clients.delete(managedWs);
        return;
      }

      // Handle incoming messages
      managedWs.on('message', (data: RawData, isBinary: boolean) => {
        this.handleClientMessage(managedWs, data, isBinary);
      });

      // Handle disconnection
      managedWs.on('close', (code: number, reasonBuffer: Buffer) => {
        const reason = reasonBuffer.toString('utf8');
        this.handleSocketTeardown(managedWs, 'browser_disconnect');
        managedWs.audioFrameTimestamps = [];
        this.clients.delete(managedWs);
        logger.info(
          {
            sessionId,
            code,
            reason: reason || undefined,
          },
          'WebSocket session closed'
        );
      });

      // Handle errors
      managedWs.on('error', (err: Error) => {
        this.handleSocketTeardown(managedWs, 'browser_disconnect');
        managedWs.audioFrameTimestamps = [];
        this.clients.delete(managedWs);
        logger.warn(
          {
            sessionId,
            err: err.message,
          },
          'WebSocket session error encountered'
        );
      });
    });
  }

  private trackBackgroundTask<T>(promise: Promise<T>, set: Set<Promise<unknown>>): Promise<T> {
    const tracked = promise as Promise<unknown>;
    set.add(tracked);
    void tracked.finally(() => set.delete(tracked));
    return promise;
  }

  private clearConversationTimers(conv: ConversationState): void {
    if (conv.endCallTimer) {
      clearTimeout(conv.endCallTimer);
      conv.endCallTimer = null;
    }
    if (conv.endCallCeilingTimer) {
      clearTimeout(conv.endCallCeilingTimer);
      conv.endCallCeilingTimer = null;
    }
  }

  private handleSocketTeardown(ws: ManagedWebSocket, endReason: CallEndReason): void {
    const stream = ws.activeAudioStream;
    if (!stream) return;

    if (stream.conversation) {
      this.clearConversationTimers(stream.conversation);
      if (stream.conversation.readySent) {
        void this.trackBackgroundTask(
          this.finalizeConversation(ws, stream, endReason),
          this.pendingFinalizations
        );
      } else {
        ws.activeAudioStream = null;
        stream.conversation.controller.abort();
        void stream.conversation.callerRecorder.cleanupTempFiles();
        void stream.conversation.assistantRecorder.cleanupTempFiles();
      }
    } else {
      ws.activeAudioStream = null;
    }
  }

  private async finalizeConversation(
    ws: ManagedWebSocket,
    stream: ActiveAudioStream,
    endReason: CallEndReason
  ): Promise<ConversationFinalizedMessage> {
    const conv = stream.conversation!;
    if (conv.finalizationPromise) {
      return conv.finalizationPromise;
    }

    if (ws.activeAudioStream === stream) {
      ws.activeAudioStream = null;
    }
    this.clearConversationTimers(conv);

    conv.finalizationPromise = (async (): Promise<ConversationFinalizedMessage> => {
      const endedAt = new Date();
      const durationMs = Math.max(0, endedAt.getTime() - conv.startedAt.getTime());
      const status: Exclude<CallStatus, 'active'> =
        endReason === 'user_end' || endReason === 'assistant_end'
          ? 'completed'
          : endReason === 'provider_error'
            ? 'failed'
            : 'interrupted';

      // 1. Close Gemini session cleanly
      if (conv.session) {
        try {
          await conv.session.close();
        } catch {
          logger.warn({ sessionId: ws.sessionId, callId: conv.callId }, 'Gemini Live closure was not confirmed');
        }
      } else {
        conv.controller.abort();
      }

      // 2. Finalize both audio tracks (build WAV headers + upload to GridFS + remove temp files)
      const uploadWav = (
        wavFilePath: string,
        filename: string,
        metadata: Record<string, unknown>
      ) => this.options.callStore.uploadWavToGridFs(wavFilePath, filename, metadata);

      const [callerRes, assistantRes] = await Promise.all([
        conv.callerRecorder.finalize(uploadWav),
        conv.assistantRecorder.finalize(uploadWav),
      ]);

      // 3. Finalize transcripts and save entries
      const { entries, transcriptState } = conv.transcriptCollector.finalize();
      let transcriptSaved = true;
      const errors: string[] = [];
      if (conv.initialDbError) {
        errors.push(conv.initialDbError);
      }
      if (callerRes.errorMessage) {
        errors.push(`Caller audio: ${callerRes.errorMessage}`);
      }
      if (assistantRes.errorMessage) {
        errors.push(`Assistant audio: ${assistantRes.errorMessage}`);
      }

      if (entries.length > 0) {
        try {
          await this.options.callStore.saveTranscriptEntries(conv.callId, entries);
        } catch (err) {
          transcriptSaved = false;
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`Transcript save failed: ${msg}`);
          logger.warn({ sessionId: ws.sessionId, callId: conv.callId, err: msg }, 'Failed to save transcript entries');
        }
      }

      const effectiveTranscriptState =
        transcriptSaved ? transcriptState : 'unavailable';
      const summaryState: SummaryState =
        effectiveTranscriptState === 'unavailable' ? 'unavailable' : 'pending';

      const finalRecord: CallRecord = {
        callId: conv.callId,
        sessionId: ws.sessionId,
        startedAt: conv.startedAt,
        endedAt,
        durationMs,
        status,
        endReason,
        personaId: conv.personaId,
        model: conv.model,
        callerAudio: callerRes.metadata,
        assistantAudio: assistantRes.metadata,
        transcriptState: effectiveTranscriptState,
        summaryState,
        summary: null,
        createdAt: conv.startedAt,
        updatedAt: endedAt,
      };

      let callRecordSaved = true;
      try {
        await this.options.callStore.finalizeCallRecord(finalRecord);
      } catch (err) {
        callRecordSaved = false;
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Call record save failed: ${msg}`);
        logger.warn({ sessionId: ws.sessionId, callId: conv.callId, err: msg }, 'Failed to save final call record');
      }

      const saved =
        callRecordSaved &&
        transcriptSaved &&
        callerRes.metadata.state !== 'failed' &&
        assistantRes.metadata.state !== 'failed';

      // 4. Kick off asynchronous post-call summary generation after session closes
      if (callRecordSaved && transcriptSaved && summaryState === 'pending') {
        void this.trackBackgroundTask(
          this.runPostCallSummary(conv.callId, conv.personaName, entries),
          this.pendingSummaryTasks
        );
      }

      return {
        type: 'conversation.finalized',
        callId: conv.callId,
        streamId: stream.streamId,
        status,
        endReason,
        saved,
        callRecordSaved,
        transcriptSaved,
        callerAudioState: callerRes.metadata.state,
        assistantAudioState: assistantRes.metadata.state,
        summaryState,
        error: errors.length > 0 ? errors.join('; ').slice(0, 300) : null,
      };
    })();

    return this.trackBackgroundTask(conv.finalizationPromise, this.pendingFinalizations);
  }

  private async runPostCallSummary(
    callId: string,
    personaName: string,
    entries: TranscriptEntry[]
  ): Promise<void> {
    try {
      const result = await this.options.summarizeCall({ entries, personaName });
      await this.options.callStore.updateCallSummary(callId, result.state, result.summary);
    } catch (err) {
      logger.warn(
        { callId, err: err instanceof Error ? err.message : String(err) },
        'Post-call summary update failed'
      );
      try {
        await this.options.callStore.updateCallSummary(callId, 'failed', null);
      } catch {}
    }
  }

  private async failConversation(
    ws: ManagedWebSocket,
    stream: ActiveAudioStream,
    error: unknown
  ): Promise<void> {
    const conv = stream.conversation;
    if (!conv) return;
    this.clearConversationTimers(conv);

    const { category } = categorizeAiError(error);
    logger.warn({ sessionId: ws.sessionId, streamId: stream.streamId, category }, 'Gemini Live conversation failed');

    if (conv.readySent) {
      const finalized = await this.finalizeConversation(ws, stream, 'provider_error');
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(finalized));
        } catch {}
      }
    } else {
      if (ws.activeAudioStream === stream) {
        ws.activeAudioStream = null;
      }
      conv.controller.abort();
      await conv.callerRecorder.cleanupTempFiles();
      await conv.assistantRecorder.cleanupTempFiles();
    }

    if (ws.readyState === WebSocket.OPEN) {
      ws.close(
        1011,
        category === 'Configuration error'
          ? 'Set GEMINI_API_KEY and GEMINI_LIVE_MODEL in the backend environment.'
          : `Gemini Live conversation ended (${category.toLowerCase()}).`
      );
    }
  }

  private async openConversation(
    ws: ManagedWebSocket,
    stream: ActiveAudioStream,
    conversation: ConversationState,
    ready: AudioReadyMessage
  ): Promise<void> {
    const dispatchEndRequested = () => {
      this.clearConversationTimers(conversation);
      if (
        conversation.endCallState !== 'awaiting_goodbye' ||
        ws.activeAudioStream !== stream ||
        ws.readyState !== WebSocket.OPEN ||
        conversation.finalizationPromise
      ) {
        return;
      }
      conversation.endCallState = 'end_dispatched';
      try {
        ws.send(
          JSON.stringify({
            type: 'conversation.end_requested',
            streamId: stream.streamId,
            callId: conversation.callId,
            reason: conversation.endCallReason || 'caller_confirmed_end',
          })
        );
      } catch (sendErr) {
        logger.warn(
          { sessionId: ws.sessionId, callId: conversation.callId, err: sendErr instanceof Error ? sendErr.message : String(sendErr) },
          'Failed to send conversation.end_requested event'
        );
      }
    };

    try {
      let loadedSettings: OwnerReceptionistSettings = DEFAULT_OWNER_SETTINGS;
      try {
        loadedSettings = await this.options.loadSettings();
      } catch (settingsErr) {
        logger.warn(
          {
            sessionId: ws.sessionId,
            callId: conversation.callId,
            err: settingsErr instanceof Error ? settingsErr.message : String(settingsErr),
          },
          'Failed to load owner receptionist settings; falling back to default persona'
        );
      }

      const selectedPersona = getPersonaById(loadedSettings.activePersonaId) ?? getActivePersona();
      conversation.personaId = selectedPersona.id;
      conversation.personaName = selectedPersona.displayName;

      const session = await this.options.openConversation({
        signal: conversation.controller.signal,
        persona: selectedPersona,
        ownerSettings: loadedSettings,
        enableTranscription: true,
        enableEndCallTool: true,
        onError: (error) => {
          void this.failConversation(ws, stream, error);
        },
        onMessage: (msg) => {
          if (
            !conversation.session ||
            ws.activeAudioStream !== stream ||
            ws.readyState !== WebSocket.OPEN ||
            conversation.finalizationPromise
          ) {
            return;
          }

          // Handle Gemini Live tool calls (e.g. confirmed end_call) only on the active call
          if (msg.toolCall?.functionCalls && msg.toolCall.functionCalls.length > 0) {
            const functionResponses: Array<{
              id?: string;
              name?: string;
              response: Record<string, unknown>;
            }> = [];
            let triggeredEndThisMessage = false;

            for (const fc of msg.toolCall.functionCalls) {
              if (fc.name === END_CALL_TOOL_NAME) {
                const rawReason =
                  fc.args &&
                  typeof fc.args === 'object' &&
                  typeof (fc.args as Record<string, unknown>).reason === 'string'
                    ? ((fc.args as Record<string, unknown>).reason as string).trim().slice(0, 64)
                    : '';
                const reason =
                  rawReason === 'caller_requested_hangup'
                    ? 'caller_requested_hangup'
                    : 'caller_confirmed_end';

                if (conversation.endCallState === 'idle' && conversation.readySent) {
                  conversation.endCallState = 'awaiting_goodbye';
                  conversation.endCallReason = reason;
                  conversation.stopForwardingAudio = true;
                  triggeredEndThisMessage = true;

                  logger.info(
                    { sessionId: ws.sessionId, callId: conversation.callId, reason },
                    'Assistant triggered end_call after caller confirmation'
                  );

                  try {
                    ws.send(
                      JSON.stringify({
                        type: 'conversation.ending',
                        streamId: stream.streamId,
                        callId: conversation.callId,
                        reason,
                      })
                    );
                  } catch {}

                  functionResponses.push({
                    ...(fc.id ? { id: fc.id } : {}),
                    name: fc.name,
                    response: {
                      status: 'ending_call',
                      accepted: true,
                      instruction:
                        'Call ending is confirmed. Speak only a brief polite goodbye if not already spoken.',
                    },
                  });
                } else {
                  // Duplicate end_call or pre-ready call: acknowledge safely without resetting state
                  functionResponses.push({
                    ...(fc.id ? { id: fc.id } : {}),
                    name: fc.name,
                    response: {
                      status:
                        conversation.endCallState !== 'idle'
                          ? 'already_ending'
                          : 'call_not_ready',
                      accepted: false,
                    },
                  });
                }
              } else {
                functionResponses.push({
                  ...(fc.id ? { id: fc.id } : {}),
                  name: fc.name,
                  response: { error: 'Unsupported function for CallSathi receptionist.' },
                });
              }
            }

            if (functionResponses.length > 0 && typeof conversation.session.sendToolResponse === 'function') {
              conversation.toolCallPending = true;
              try {
                conversation.session.sendToolResponse({ functionResponses });
              } catch (toolErr) {
                logger.warn(
                  {
                    sessionId: ws.sessionId,
                    callId: conversation.callId,
                    err: toolErr instanceof Error ? toolErr.message : String(toolErr),
                  },
                  'Failed to send tool response to Gemini Live'
                );
              } finally {
                conversation.toolCallPending = false;
              }
            }

            if (triggeredEndThisMessage && conversation.endCallState === 'awaiting_goodbye') {
              this.clearConversationTimers(conversation);
              conversation.endCallTimer = setTimeout(
                dispatchEndRequested,
                this.options.endCallGoodbyeWaitMs
              );
              conversation.endCallCeilingTimer = setTimeout(
                dispatchEndRequested,
                Math.max(this.options.endCallGoodbyeWaitMs * 3, 4000)
              );
            }
          }

          const serverContent = msg.serverContent;
          if (!serverContent) return;

          // Capture transcription outside audio forwarding path (never early-return past this)
          try {
            conversation.transcriptCollector.processServerContent(serverContent);
          } catch (transErr) {
            logger.warn(
              { sessionId: ws.sessionId, callId: conversation.callId, err: transErr instanceof Error ? transErr.message : String(transErr) },
              'Failed processing transcription event'
            );
          }

          if (serverContent.interrupted) {
            ws.send(JSON.stringify({ type: 'audio.interrupted', streamId: stream.streamId }));
          }

          let emittedAudioThisTurn = false;
          for (const part of serverContent.modelTurn?.parts ?? []) {
            const audio = part.inlineData;
            if (part.thought || !audio?.data || !/^audio\/pcm(?:\s*;|$)/i.test(audio.mimeType ?? '')) continue;
            const rate = /;\s*rate\s*=\s*(\d+)/i.exec(audio.mimeType ?? '')?.[1];
            const pcm = Buffer.from(audio.data, 'base64');
            if ((rate && rate !== '24000') || pcm.length === 0 || pcm.length % 2 !== 0) {
              throw new Error('Gemini Live audio format changed or PCM alignment was invalid.');
            }
            if (ws.bufferedAmount + pcm.length > 1024 * 1024) {
              throw new Error('Gemini Live output buffer limit exceeded.');
            }
            ws.send(pcm);
            conversation.assistantRecorder.enqueue(pcm);
            emittedAudioThisTurn = true;
          }

          if (conversation.endCallState === 'awaiting_goodbye') {
            if (serverContent.turnComplete || serverContent.generationComplete) {
              if (conversation.endCallTimer) {
                clearTimeout(conversation.endCallTimer);
              }
              conversation.endCallTimer = setTimeout(
                dispatchEndRequested,
                Math.min(120, this.options.endCallGoodbyeWaitMs)
              );
            } else if (emittedAudioThisTurn) {
              if (conversation.endCallTimer) {
                clearTimeout(conversation.endCallTimer);
              }
              conversation.endCallTimer = setTimeout(
                dispatchEndRequested,
                this.options.endCallGoodbyeWaitMs
              );
            }
          }
        },
      });

      if (ws.activeAudioStream !== stream || ws.readyState !== WebSocket.OPEN) {
        await session.close();
        await conversation.callerRecorder.cleanupTempFiles();
        await conversation.assistantRecorder.cleanupTempFiles();
        return;
      }

      if (session.model) {
        conversation.model = session.model;
      }
      if (session.persona) {
        conversation.personaId = session.persona.id;
        conversation.personaName = session.persona.displayName;
      }
      conversation.session = session;

      const initialRecord: CallRecord = {
        callId: conversation.callId,
        sessionId: ws.sessionId,
        startedAt: conversation.startedAt,
        endedAt: null,
        durationMs: 0,
        status: 'active',
        endReason: null,
        personaId: conversation.personaId,
        model: conversation.model,
        callerAudio: {
          state: 'recording',
          fileId: null,
          sampleRate: 16000,
          byteCount: 0,
          durationMs: 0,
        },
        assistantAudio: {
          state: 'recording',
          fileId: null,
          sampleRate: 24000,
          byteCount: 0,
          durationMs: 0,
        },
        transcriptState: 'unavailable',
        summaryState: 'pending',
        summary: null,
        createdAt: conversation.startedAt,
        updatedAt: conversation.startedAt,
      };

      try {
        await this.options.callStore.createActiveCall(initialRecord);
      } catch (dbErr) {
        conversation.initialDbError =
          dbErr instanceof Error ? `Initial DB save failed: ${dbErr.message}` : 'Initial DB save failed';
        logger.warn(
          { sessionId: ws.sessionId, callId: conversation.callId, err: conversation.initialDbError },
          'Initial MongoDB call record creation failed; continuing live call'
        );
      }

      if (ws.activeAudioStream !== stream || ws.readyState !== WebSocket.OPEN) {
        await this.finalizeConversation(ws, stream, 'browser_disconnect');
        return;
      }

      conversation.readySent = true;
      ws.send(JSON.stringify(ready));
    } catch (error) {
      await this.failConversation(ws, stream, error);
    }
  }

  private handleAudioFrame(ws: ManagedWebSocket, data: RawData): void {
    const { sessionId } = ws;

    // Reject binary audio if no stream has been accepted
    if (!ws.activeAudioStream) {
      logger.warn(
        { sessionId },
        'WebSocket received binary audio with no active audio stream. Closing connection.'
      );
      ws.close(1003, 'Binary messages are not supported outside active audio stream');
      return;
    }

    // Audio-frame rate limiting check (separate from JSON control message limiter)
    const now = Date.now();
    ws.audioFrameTimestamps = ws.audioFrameTimestamps.filter(
      (t) => now - t <= this.options.audioRateLimitWindowMs
    );
    if (ws.audioFrameTimestamps.length >= this.options.audioRateLimitMaxFrames) {
      logger.warn(
        { sessionId, streamId: ws.activeAudioStream.streamId },
        'WebSocket audio frame rate limit exceeded. Closing connection.'
      );
      ws.close(1008, 'Audio frame rate limit exceeded');
      return;
    }
    ws.audioFrameTimestamps.push(now);

    const stream = ws.activeAudioStream;
    if (stream.conversation && !stream.conversation.session) {
      ws.close(1008, 'Wait for audio.ready before sending audio');
      return;
    }

    // Terminal partial frame rule: once a partial chunk has been received, reject further audio frames
    if (stream.terminalPartialReceived) {
      logger.warn(
        { sessionId, streamId: stream.streamId },
        'Audio frame received after terminal partial chunk. Closing connection.'
      );
      ws.close(1008, 'Audio frame received after terminal partial chunk');
      return;
    }

    // Measure frame length synchronously without retaining buffer
    let len = 0;
    if (Buffer.isBuffer(data)) {
      len = data.length;
    } else if (Array.isArray(data)) {
      for (const chunk of data) {
        len += chunk.length;
      }
    } else if (data instanceof ArrayBuffer) {
      len = data.byteLength;
    } else {
      len = Buffer.byteLength(data as any);
    }

    // Explicit frame validation rules
    if (len === 0) {
      logger.warn({ sessionId, streamId: stream.streamId }, 'Empty audio frame received.');
      ws.close(1008, 'Empty audio frame received');
      return;
    }

    if (len % 2 !== 0) {
      logger.warn(
        { sessionId, streamId: stream.streamId, len },
        'Audio frame has odd byte length.'
      );
      ws.close(1008, 'Audio frame has odd byte length');
      return;
    }

    if (len > 640) {
      logger.warn(
        { sessionId, streamId: stream.streamId, len },
        'Audio frame exceeds 640 bytes.'
      );
      ws.close(1008, 'Audio frame exceeds 640 bytes');
      return;
    }

    if (stream.conversation?.session) {
      if (!stream.conversation.toolCallPending && !stream.conversation.stopForwardingAudio) {
        try {
          const pcm = Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data, len) : Buffer.from(data);
          stream.conversation.session.sendAudio(pcm);
          stream.conversation.callerRecorder.enqueue(pcm);
        } catch (error) {
          void this.failConversation(ws, stream, error);
          return;
        }
      }
    }

    // Count frames without retaining microphone audio.
    if (len === 640) {
      stream.chunksReceived++;
      stream.sampleFrames += 320;
      stream.pcmBytes += 640;
    } else {
      // Terminal partial chunk (even length 2–638 bytes)
      stream.terminalPartialReceived = true;
      stream.chunksReceived++;
      const samples = len / 2;
      stream.sampleFrames += samples;
      stream.pcmBytes += len;
    }
  }

  private handleClientMessage(ws: ManagedWebSocket, data: RawData, isBinary: boolean): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    const { sessionId } = ws;

    // 1. Binary audio payload handling
    if (isBinary) {
      this.handleAudioFrame(ws, data);
      return;
    }

    // 2. Control message rate limiting check (e.g. max 30 control messages in 10s)
    const now = Date.now();
    ws.messageTimestamps = ws.messageTimestamps.filter(
      (t) => now - t <= this.options.rateLimitWindowMs
    );
    if (ws.messageTimestamps.length >= this.options.rateLimitMaxMessages) {
      logger.warn({ sessionId }, 'WebSocket rate limit exceeded. Closing connection.');
      ws.close(1008, 'Rate limit exceeded');
      return;
    }
    ws.messageTimestamps.push(now);

    // 3. String decoding & length check
    let rawText: string;
    if (typeof data === 'string') {
      rawText = data;
    } else if (Buffer.isBuffer(data)) {
      rawText = data.toString('utf8');
    } else if (Array.isArray(data)) {
      rawText = Buffer.concat(data).toString('utf8');
    } else {
      rawText = Buffer.from(data).toString('utf8');
    }

    if (rawText.length > this.options.maxPayloadBytes) {
      logger.warn({ sessionId }, 'WebSocket payload exceeded max size limit.');
      ws.close(1009, 'Message exceeds size limit');
      return;
    }

    // 4. Safe JSON parsing
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      logger.warn({ sessionId }, 'WebSocket received malformed JSON.');
      ws.close(1002, 'Invalid JSON message');
      return;
    }

    // 5. Message shape validation
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      logger.warn({ sessionId }, 'WebSocket message is not an object.');
      ws.close(1008, 'Message must be a JSON object');
      return;
    }

    const msg = parsed as Record<string, unknown>;
    if (typeof msg.type !== 'string') {
      logger.warn({ sessionId }, 'WebSocket message missing type field.');
      ws.close(1008, 'Missing message type');
      return;
    }

    // 6. Message type dispatch
    switch (msg.type) {
      case 'session.ping': {
        if (typeof msg.requestId !== 'string') {
          logger.warn({ sessionId }, 'session.ping missing requestId string.');
          ws.close(1008, 'requestId must be a string');
          return;
        }

        const trimmedReqId = msg.requestId.trim();
        if (trimmedReqId.length === 0 || trimmedReqId.length > 64) {
          logger.warn({ sessionId }, 'session.ping requestId length invalid.');
          ws.close(1008, 'requestId must be 1 to 64 characters');
          return;
        }

        // Reply with matching session.pong
        const pongMessage: SessionPongMessage = {
          type: 'session.pong',
          requestId: trimmedReqId,
        };

        try {
          ws.send(JSON.stringify(pongMessage));
        } catch (err) {
          logger.error({ sessionId, err }, 'Failed to send session.pong');
        }
        break;
      }

      case 'audio.start': {
        if (ws.activeAudioStream) {
          logger.warn({ sessionId }, 'Duplicate audio.start: audio stream already active.');
          ws.close(1008, 'Audio stream already active');
          return;
        }
        if (msg.mode !== undefined && msg.mode !== 'conversation') {
          ws.close(1008, 'Unsupported audio stream mode');
          return;
        }

        // Extract format declaration from format object or top-level fields
        const formatObj =
          typeof msg.format === 'object' && msg.format !== null && !Array.isArray(msg.format)
            ? (msg.format as Record<string, unknown>)
            : msg;

        const sampleRate = formatObj.sampleRate;
        const channels = formatObj.channels;
        const bitDepth = formatObj.bitDepth;
        const encoding = formatObj.encoding;
        const byteOrder = formatObj.byteOrder;
        const samplesPerChunk = formatObj.samplesPerChunk;

        const isValidFormat =
          sampleRate === 16000 &&
          channels === 1 &&
          bitDepth === 16 &&
          encoding === 'pcm_s16le' &&
          samplesPerChunk === 320 &&
          (byteOrder === undefined || byteOrder === 'little-endian');

        if (!isValidFormat) {
          logger.warn(
            {
              sessionId,
              sampleRate: typeof sampleRate === 'number' ? sampleRate : undefined,
              channels: typeof channels === 'number' ? channels : undefined,
              bitDepth: typeof bitDepth === 'number' ? bitDepth : undefined,
              encoding: typeof encoding === 'string' ? encoding.slice(0, 32) : undefined,
              samplesPerChunk: typeof samplesPerChunk === 'number' ? samplesPerChunk : undefined,
            },
            'Invalid audio.start request: unsupported audio format.'
          );
          ws.close(1008, 'Unsupported audio format');
          return;
        }

        const streamId = randomUUID();
        // Reset only per-stream counters; rolling audioFrameTimestamps are preserved per-connection
        const stream: ActiveAudioStream = {
          streamId,
          chunksReceived: 0,
          sampleFrames: 0,
          pcmBytes: 0,
          terminalPartialReceived: false,
        };
        ws.activeAudioStream = stream;

        const readyMsg: AudioReadyMessage = {
          type: 'audio.ready',
          streamId,
          format: {
            sampleRate: 16000,
            channels: 1,
            bitDepth: 16,
            encoding: 'pcm_s16le',
            byteOrder: 'little-endian',
            samplesPerChunk: 320,
          },
        };

        if (msg.mode === 'conversation') {
          const callId = randomUUID();
          const startedAt = new Date();
          const persona = getActivePersona();
          const conversation: ConversationState = {
            callId,
            startedAt,
            personaId: persona.id,
            personaName: persona.displayName,
            model: process.env.GEMINI_LIVE_MODEL?.trim() || 'gemini-3.8-live',
            controller: new AbortController(),
            readySent: false,
            initialDbError: null,
            callerRecorder: new PcmTrackRecorder({
              callId,
              track: 'caller',
              sampleRate: 16000,
              baseTempDir: this.options.recordingsTempDir,
              simulateWriteFailureAfterBytes:
                this.options.simulateRecordingWriteFailureAfterBytes,
            }),
            assistantRecorder: new PcmTrackRecorder({
              callId,
              track: 'assistant',
              sampleRate: 24000,
              baseTempDir: this.options.recordingsTempDir,
            }),
            transcriptCollector: new TranscriptCollector(callId, startedAt.getTime()),
            finalizationPromise: null,
            endCallState: 'idle',
            endCallReason: null,
            stopForwardingAudio: false,
            toolCallPending: false,
            endCallTimer: null,
            endCallCeilingTimer: null,
          };
          readyMsg.callId = callId;
          stream.conversation = conversation;
          void this.openConversation(ws, stream, conversation, readyMsg);
          break;
        }

        try {
          ws.send(JSON.stringify(readyMsg));
        } catch (err) {
          logger.error({ sessionId, err }, 'Failed to send audio.ready payload');
        }
        break;
      }

      case 'audio.stop': {
        if (!ws.activeAudioStream) {
          if (ws.finalizingStreamId && typeof msg.streamId === 'string' && msg.streamId === ws.finalizingStreamId) {
            return;
          }
          logger.warn({ sessionId }, 'audio.stop received with no active audio stream.');
          ws.close(1008, 'No active audio stream to stop');
          return;
        }

        if (typeof msg.streamId !== 'string' || msg.streamId !== ws.activeAudioStream.streamId) {
          logger.warn(
            {
              sessionId,
              expectedStreamId: ws.activeAudioStream.streamId,
              receivedStreamId: typeof msg.streamId === 'string' ? msg.streamId.slice(0, 64) : undefined,
            },
            'audio.stop streamId mismatch.'
          );
          ws.close(1008, 'streamId mismatch');
          return;
        }

        const stream = ws.activeAudioStream;
        const durationMs = stream.sampleFrames / 16;
        const stoppedMsg: AudioStoppedMessage = {
          type: 'audio.stopped',
          streamId: stream.streamId,
          chunksReceived: stream.chunksReceived,
          sampleFrames: stream.sampleFrames,
          pcmBytes: stream.pcmBytes,
          durationMs,
        };

        if (stream.conversation) {
          ws.finalizingStreamId = stream.streamId;
          const endReason: CallEndReason =
            stream.conversation.endCallState !== 'idle' ? 'assistant_end' : 'user_end';
          void (async () => {
            try {
              const finalized = await this.finalizeConversation(ws, stream, endReason);
              if (ws.readyState === WebSocket.OPEN) {
                try {
                  ws.send(JSON.stringify(stoppedMsg));
                  ws.send(JSON.stringify(finalized));
                } catch (err) {
                  logger.error({ sessionId, err }, 'Failed to send audio.stopped/conversation.finalized payload');
                }
              }
            } finally {
              if (ws.finalizingStreamId === stream.streamId) {
                ws.finalizingStreamId = undefined;
              }
            }
          })();
          break;
        }

        // Non-conversation PCM Streaming Test path: synchronous reset and audio.stopped only
        ws.activeAudioStream = null;
        try {
          ws.send(JSON.stringify(stoppedMsg));
        } catch (err) {
          logger.error({ sessionId, err }, 'Failed to send audio.stopped payload');
        }
        break;
      }

      default:
        logger.warn(
          {
            sessionId,
            type: typeof msg.type === 'string' ? msg.type.slice(0, 64) : undefined,
          },
          'WebSocket received unsupported message type.'
        );
        ws.close(1008, 'Unsupported message type');
        break;
    }
  }

  private startHeartbeat(): void {
    if (this.options.heartbeatIntervalMs <= 0) return;

    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          logger.warn(
            { sessionId: client.sessionId },
            'Terminating unresponsive WebSocket session (heartbeat failure)'
          );
          client.terminate();
          this.clients.delete(client);
          continue;
        }
        client.isAlive = false;
        try {
          client.ping();
        } catch {}
      }
    }, this.options.heartbeatIntervalMs);

    this.heartbeatTimer.unref();
  }

  /**
   * Closes all active WebSocket connections and shuts down the gateway gracefully.
   */
  public async close(gracePeriodMs = 1500): Promise<void> {
    this.isAcceptingUpgrades = false;
    this.detachFromServer();

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    const clientList = Array.from(this.clients);

    // Finalize any active conversations explicitly as server_shutdown before closing sockets
    const shutdownFinalizations: Promise<unknown>[] = [];
    for (const client of clientList) {
      const stream = client.activeAudioStream;
      if (stream?.conversation) {
        if (stream.conversation.readySent) {
          shutdownFinalizations.push(
            this.finalizeConversation(client, stream, 'server_shutdown')
          );
        } else {
          client.activeAudioStream = null;
          stream.conversation.controller.abort();
          shutdownFinalizations.push(
            stream.conversation.callerRecorder.cleanupTempFiles(),
            stream.conversation.assistantRecorder.cleanupTempFiles()
          );
        }
      }
    }

    if (shutdownFinalizations.length > 0 || this.pendingFinalizations.size > 0) {
      await Promise.race([
        Promise.allSettled([...shutdownFinalizations, ...this.pendingFinalizations]),
        new Promise<void>((resolve) => {
          const t = setTimeout(resolve, Math.max(gracePeriodMs, 3000));
          t.unref();
        }),
      ]);
    }

    if (clientList.length === 0) {
      await new Promise<void>((resolve) => this.wss.close(() => resolve()));
      return;
    }

    logger.info(
      { activeConnections: clientList.length },
      'Closing active WebSocket sessions for shutdown...'
    );

    for (const client of clientList) {
      try {
        client.close(1001, 'Server shutting down');
      } catch {}
    }

    // Wait bounded grace period for clients to acknowledge closure
    await new Promise<void>((resolve) => {
      let resolved = false;
      const finish = () => {
        if (!resolved) {
          resolved = true;
          for (const client of this.clients) {
            try {
              client.terminate();
            } catch {}
          }
          this.clients.clear();
          resolve();
        }
      };

      const timer = setTimeout(finish, gracePeriodMs);
      timer.unref();

      const checkAllClosed = () => {
        if (this.clients.size === 0) {
          clearTimeout(timer);
          finish();
        }
      };

      for (const client of clientList) {
        client.once('close', checkAllClosed);
      }
    });

    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
    logger.info('WebSocket session gateway closed cleanly');
  }

  /**
   * Awaits any in-flight call finalizations and post-call summary tasks.
   * Useful for deterministic test assertions and clean shutdown hooks.
   */
  public async awaitPendingBackgroundTasks(): Promise<void> {
    while (this.pendingFinalizations.size > 0 || this.pendingSummaryTasks.size > 0) {
      await Promise.allSettled([
        ...this.pendingFinalizations,
        ...this.pendingSummaryTasks,
      ]);
    }
  }

  /**
   * Returns current count of active connections.
   */
  public getConnectionCount(): number {
    return this.clients.size;
  }
}

/** Default singleton instance used by server.ts */
export const sessionGateway = new SessionGateway();

