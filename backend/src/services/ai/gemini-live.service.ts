import {
  FunctionDeclaration,
  LiveSendRealtimeInputParameters,
  LiveSendToolResponseParameters,
  LiveServerMessage,
  Modality,
  Type,
} from '@google/genai';
import { createGeminiClient } from './gemini-client';
import {
  AssistantPersona,
  OwnerReceptionistSettings,
  buildConversationSystemInstruction,
  getActivePersona,
} from '../../config/assistant-persona';

export const END_CALL_TOOL_NAME = 'end_call';

export const END_CALL_FUNCTION_DECLARATION: FunctionDeclaration = {
  name: END_CALL_TOOL_NAME,
  description:
    'Ends the active phone call cleanly ONLY AFTER you asked the caller if they have anything else or if you can end the call ("Aur kuch batana hai, ya main call end kar doon?") and the caller confirmed, OR the caller directly asked to hang up / cut the call.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description:
          'Reason for ending the call: "caller_confirmed_end" or "caller_requested_hangup".',
      },
    },
    required: ['reason'],
  },
};

export interface LiveSessionHandle {
  /** The configured model used for this live session. */
  model: string;
  /** The active assistant persona configuration. */
  persona: AssistantPersona;
  /** The configured prebuilt voice name, or undefined if using provider default. */
  voice?: string;
  /** Sends a text turn to the model with turnComplete set to true. */
  sendTextTurn: (text: string) => void;
  /** Sends a chunk of 16 kHz mono signed 16-bit little-endian PCM. */
  sendAudio: (pcm: Buffer) => void;
  /** Sends tool call execution responses back to Gemini Live. */
  sendToolResponse: (params: LiveSendToolResponseParameters) => void;
  /** Closes the live session and awaits remote closure confirmation (bounded by timeout). */
  close: () => Promise<void>;
  /** Returns whether the session has already been closed. */
  isClosed: () => boolean;
}

export interface SessionLike {
  setupComplete?: unknown;
  sendClientContent: (params: { turns?: unknown[]; turnComplete?: boolean }) => void;
  sendRealtimeInput?: (params: LiveSendRealtimeInputParameters) => void;
  sendToolResponse?: (params: LiveSendToolResponseParameters) => void;
  close: () => void;
}

export interface LiveClientLike {
  live: {
    connect: (params: {
      model: string;
      config?: unknown;
      callbacks: {
        onopen?: (() => void) | null;
        onmessage: (e: LiveServerMessage) => void;
        onerror?: ((e: { message?: string; error?: unknown }) => void) | null;
        onclose?: ((e: { code?: number; reason?: string }) => void) | null;
      };
    }) => Promise<SessionLike>;
  };
}

export interface OpenLiveSessionOptions {
  /** Optional prebuilt voice name override (e.g. 'Puck', 'Kore', 'Aoede'). */
  voice?: string;
  /** Optional persona override. Defaults to the active persona from src/config/assistant-persona. */
  persona?: AssistantPersona;
  /** Timeout in milliseconds for connection and setup confirmation. Default: 20000ms. */
  timeoutMs?: number;
  /** Timeout in milliseconds for waiting for remote closure confirmation. Default: 5000ms. */
  closeTimeoutMs?: number;
  /** Optional callback reporting lifecycle phase transitions. */
  onPhaseChange?: (phase: 'connecting' | 'session_ready' | 'session_closed') => void;
  /** Optional callback invoked for every incoming LiveServerMessage from Gemini. */
  onMessage?: (msg: LiveServerMessage) => void;
  /** Optional callback invoked on unexpected errors or message processing failures. */
  onError?: (err: Error) => void;
  /** Optional AbortSignal allowing external caller to cancel an in-progress connection or active session. */
  signal?: AbortSignal;
  /** Optional client injection seam for offline testing without real credentials. */
  client?: LiveClientLike;
  /** Optional model override for offline testing. */
  model?: string;
  /** Enables input and output audio transcription on the Live session config. */
  enableTranscription?: boolean;
  /** Registers the end_call tool and confirmed call-ending instructions on the Live session. */
  enableEndCallTool?: boolean;
  /** Configured owner details grounded into the receptionist system instruction. */
  ownerSettings?: Partial<OwnerReceptionistSettings> | null;
  /** Clinic instruction overrides the legacy owner prompt without altering its presets. */
  systemInstruction?: string;
  functionDeclarations?: FunctionDeclaration[];
}

/**
 * Establishes a Gemini Live session over WebSocket and returns a handle
 * for sending text turns, receiving messages, and cleanly closing.
 *
 * This function initiates a live session using the configured Gemini client and model,
 * configures audio output modality, and registers a polite AI receptionist system instruction.
 *
 * It distinguishes socket opening from session setup confirmation: the returned promise
 * resolves ONLY when the provider confirms session setup (setupComplete), or rejects
 * immediately if the connection fails or closes early.
 *
 * @param options - Configuration options for timeouts, lifecycle, message, error callbacks, and cancellation.
 * @returns {Promise<LiveSessionHandle>} Handle to interact with and close the active session.
 */
export async function openGeminiLiveSession(
  options: OpenLiveSessionOptions = {}
): Promise<LiveSessionHandle> {
  const timeoutMs = options.timeoutMs ?? 20000;
  const closeTimeoutMs = options.closeTimeoutMs ?? 5000;

  // Immediate check if cancellation signal is already triggered
  if (options.signal?.aborted) {
    throw new Error('Operation cancelled: connection attempt aborted before start.');
  }

  // Obtain client and model (from injection seam or standard factory)
  let client: LiveClientLike;
  let model: string;
  let envVoice: string | undefined;

  if (options.client) {
    client = options.client;
    model = options.model ?? 'test-model-live';
    envVoice = undefined;
  } else {
    const gemini = createGeminiClient();
    client = gemini.client as unknown as LiveClientLike;
    model = options.model ?? gemini.model;
    envVoice = gemini.voice;
  }

  const selectedVoice = options.voice ?? envVoice;
  const activePersona = options.persona ?? getActivePersona();

  options.onPhaseChange?.('connecting');

  let isSetupComplete = false;
  let isClosed = false;
  let isCancelled = false;
  let hasReportedUnexpectedClose = false;
  let activeSession: SessionLike | null = null;
  let closeExecutionPromise: Promise<void> | null = null;

  let earlyReject: ((err: Error) => void) | null = null;
  const earlyFailurePromise = new Promise<never>((_, reject) => {
    earlyReject = reject;
  });

  let resolveClose: (() => void) | null = null;
  const closePromise = new Promise<void>((resolve) => {
    resolveClose = resolve;
  });

  // Callbacks registered prior to connection initiation so early events cannot be missed
  const callbacks = {
    onopen: () => {
      // WebSocket transport is connected, but model setup confirmation is still pending.
    },
    onmessage: (msg: LiveServerMessage) => {
      if (isClosed) return;

      if (msg.setupComplete && !isSetupComplete) {
        isSetupComplete = true;
      }
      if (options.onMessage) {
        try {
          options.onMessage(msg);
        } catch (msgErr) {
          const error = msgErr instanceof Error ? msgErr : new Error(String(msgErr));
          // If message processing fails before setup completes, fail connection immediately
          if (!isSetupComplete && earlyReject) {
            earlyReject(error);
          }
          if (options.onError) {
            try {
              options.onError(error);
            } catch {}
          }
        }
      }
    },
    onerror: (errEvent: { message?: string; error?: unknown }) => {
      const errorDetail =
        errEvent.message ||
        (errEvent.error instanceof Error ? errEvent.error.message : 'Unknown WebSocket error');
      const error = new Error(`WebSocket error: ${errorDetail}`);
      if (!isSetupComplete && earlyReject) {
        earlyReject(error);
      }
      if (options.onError) {
        try {
          options.onError(error);
        } catch {}
      }
    },
    onclose: (closeEvent: { code?: number; reason?: string }) => {
      const code = closeEvent.code ?? 1000;
      const reason = closeEvent.reason ? `: ${closeEvent.reason}` : '';
      if (!isSetupComplete && earlyReject) {
        earlyReject(new Error(`Connection closed before setup completed (code ${code}${reason})`));
      }
      if (!isClosed && isSetupComplete && !hasReportedUnexpectedClose && options.onError) {
        hasReportedUnexpectedClose = true;
        try {
          options.onError(new Error(`Unexpected provider disconnect (code ${code}${reason})`));
        } catch {}
      }
      if (resolveClose) {
        resolveClose();
        resolveClose = null;
      }
    },
  };

  // Enforce connection/setup timeout
  let timeoutTimer: NodeJS.Timeout | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutTimer = setTimeout(() => {
      isCancelled = true;
      reject(new Error(`Gemini Live connection attempt timed out after ${timeoutMs / 1000} seconds`));
    }, timeoutMs);
  });

  // Handle AbortSignal during connection phase
  let abortListener: (() => void) | null = null;
  const abortPromise = new Promise<never>((_, reject) => {
    if (options.signal) {
      abortListener = () => {
        isCancelled = true;
        if (activeSession) {
          try {
            activeSession.close();
          } catch {}
        }
        reject(new Error('Operation cancelled: connection attempt aborted'));
      };
      options.signal.addEventListener('abort', abortListener, { once: true });
    }
  });

  try {
    const connectPromise = client.live.connect({
      model,
      config: {
        responseModalities: [Modality.AUDIO],
        ...(options.enableTranscription
          ? {
              inputAudioTranscription: {},
              outputAudioTranscription: {},
            }
          : {}),
        ...(selectedVoice
          ? {
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: selectedVoice,
                  },
                },
              },
            }
          : {}),
        ...((options.enableEndCallTool || options.functionDeclarations?.length)
          ? {
              tools: [{ functionDeclarations: options.functionDeclarations ?? [END_CALL_FUNCTION_DECLARATION] }],
            }
          : {}),
        systemInstruction: {
          parts: [
            {
              text: options.systemInstruction ?? buildConversationSystemInstruction(activePersona, {
                enableEndCallTool: options.enableEndCallTool,
                ownerSettings: options.ownerSettings,
              }),
            },
          ],
        },
      },
      callbacks,
    });

    // Ensure late connection completion is immediately cleaned up if timeout or cancellation occurred
    connectPromise
      .then((session) => {
        if (isCancelled || isClosed) {
          try {
            session.close();
          } catch {}
        }
      })
      .catch(() => {});

    // Race connection completion against early failure, timeout, and cancellation
    const session = await Promise.race([
      connectPromise,
      earlyFailurePromise,
      timeoutPromise,
      abortPromise,
    ]);

    if (timeoutTimer) {
      clearTimeout(timeoutTimer);
      timeoutTimer = null;
    }

    // Explicitly verify session readiness was confirmed by provider setup message
    if (!session.setupComplete && !isSetupComplete) {
      try {
        session.close();
      } catch {}
      throw new Error('Gemini Live session connected but setup acknowledgement (setupComplete) was not confirmed.');
    }

    activeSession = session;
    isSetupComplete = true;
    options.onPhaseChange?.('session_ready');

    const handle: LiveSessionHandle = {
      model,
      persona: activePersona,
      ...(selectedVoice ? { voice: selectedVoice } : {}),
      sendAudio(pcm: Buffer): void {
        if (isClosed || !activeSession?.sendRealtimeInput) {
          throw new Error('Cannot send audio: Gemini Live session is not ready for realtime input.');
        }
        activeSession.sendRealtimeInput({
          audio: { data: pcm.toString('base64'), mimeType: 'audio/pcm;rate=16000' },
        });
      },
      sendToolResponse(params: LiveSendToolResponseParameters): void {
        if (isClosed || !activeSession?.sendToolResponse) {
          throw new Error('Cannot send tool response: Gemini Live session is not ready.');
        }
        activeSession.sendToolResponse(params);
      },
      sendTextTurn(text: string): void {
        if (isClosed || !activeSession) {
          throw new Error('Cannot send text turn: session is closed or not ready.');
        }
        try {
          activeSession.sendClientContent({
            turns: [
              {
                role: 'user',
                parts: [{ text }],
              },
            ],
            turnComplete: true,
          });
        } catch (sendErr) {
          const err = sendErr instanceof Error ? sendErr : new Error(String(sendErr));
          throw new Error(`Failed to send text turn: ${err.message}`);
        }
      },
      async close(): Promise<void> {
        if (closeExecutionPromise) {
          return closeExecutionPromise;
        }

        closeExecutionPromise = (async () => {
          if (isClosed) return;
          isClosed = true;

          // Remove signal abort listener if still attached
          if (options.signal && abortListener) {
            options.signal.removeEventListener('abort', abortListener);
            abortListener = null;
          }

          if (activeSession) {
            try {
              activeSession.close();
            } catch {}
          }

          // Wait for remote closure confirmation bounded by closeTimeoutMs
          let closeTimer: NodeJS.Timeout | null = null;
          const closeTimeout = new Promise<'timeout'>((resolve) => {
            closeTimer = setTimeout(() => resolve('timeout'), closeTimeoutMs);
          });

          const outcome = await Promise.race([
            closePromise.then(() => 'confirmed' as const),
            closeTimeout,
          ]);

          if (closeTimer) {
            clearTimeout(closeTimer);
            closeTimer = null;
          }

          if (outcome === 'timeout') {
            throw new Error(
              `Session closure unconfirmed: provider did not acknowledge disconnect within ${
                closeTimeoutMs / 1000
              } seconds.`
            );
          }

          options.onPhaseChange?.('session_closed');
        })();

        return closeExecutionPromise;
      },
      isClosed(): boolean {
        return isClosed;
      },
    };

    // If abort signal fires while session is active, trigger handle.close()
    if (options.signal && abortListener) {
      options.signal.removeEventListener('abort', abortListener);
      abortListener = () => {
        if (!handle.isClosed()) {
          void handle.close().catch(() => {});
        }
      };
      options.signal.addEventListener('abort', abortListener, { once: true });
    }

    return handle;
  } catch (error) {
    if (timeoutTimer) {
      clearTimeout(timeoutTimer);
      timeoutTimer = null;
    }
    if (options.signal && abortListener) {
      options.signal.removeEventListener('abort', abortListener);
      abortListener = null;
    }
    isCancelled = true;
    if (activeSession) {
      try {
        activeSession.close();
      } catch {}
    }
    throw error;
  }
}
