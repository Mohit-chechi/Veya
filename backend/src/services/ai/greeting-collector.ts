import { LiveServerMessage } from '@google/genai';
import { LiveSessionHandle } from './gemini-live.service';

export interface GreetingCollectorOptions {
  /** Whether save mode is enabled (retaining chunks for WAV encoding). Default: false. */
  isSaveMode?: boolean;
  /** Maximum audio buffer safeguard limit in bytes. Default: 10 MiB (10,485,760 bytes). */
  maxRetainedBytes?: number;
}

export interface GreetingTurnMetrics {
  audioChunksReceived: number;
  decodedAudioBytes: number;
  reportedAudioFormat: string;
  firstAudioLatencyMs: number | null;
  responseDurationMs: number | null;
  turnCompleted: boolean;
  retainedAudioChunks: Buffer[];
  retainedAudioBytes: number;
}

export interface GreetingCollector {
  onMessage: (msg: LiveServerMessage) => void;
  onError: (err: Error) => void;
  awaitGreetingTurn: (
    sessionHandle: LiveSessionHandle,
    turnOptions?: {
      timeoutMs?: number;
      text?: string;
    }
  ) => Promise<GreetingTurnMetrics>;
}

const DEFAULT_MAX_RETAINED_BYTES = 10 * 1024 * 1024; // 10 MiB safeguard limit

/**
 * Creates an event collector for Gemini Live spoken greeting turns.
 *
 * Implements wire-level audio chunk collection, base64 decoding, format consistency
 * enforcement, buffer limit protection, turn completion tracking, and turn timeouts.
 */
export function createGreetingCollector(
  options: GreetingCollectorOptions = {}
): GreetingCollector {
  const isSaveMode = options.isSaveMode ?? false;
  const maxRetainedBytes = options.maxRetainedBytes ?? DEFAULT_MAX_RETAINED_BYTES;

  let audioChunksReceived = 0;
  let decodedAudioBytes = 0;
  let reportedAudioFormat = 'unknown';

  const retainedAudioChunks: Buffer[] = [];
  let retainedAudioBytes = 0;
  let expectedMimeType: string | null = null;

  let instructionSubmittedTime: number | null = null;
  let firstAudioLatencyMs: number | null = null;
  let responseDurationMs: number | null = null;

  let turnCompleted = false;
  let wasInterrupted = false;

  let resolveTurnComplete: (() => void) | null = null;
  let rejectTurn: ((err: Error) => void) | null = null;

  const turnCompletePromise = new Promise<void>((resolve, reject) => {
    resolveTurnComplete = resolve;
    rejectTurn = reject;
  });

  const onMessage = (msg: LiveServerMessage): void => {
    if (msg.serverContent) {
      if (msg.serverContent.interrupted) {
        wasInterrupted = true;
        rejectTurn?.(new Error('Model response was unexpectedly interrupted.'));
        return;
      }

      if (msg.serverContent.modelTurn?.parts) {
        for (const part of msg.serverContent.modelTurn.parts) {
          if (part.inlineData?.data) {
            const mime = part.inlineData.mimeType || '';
            if (mime.startsWith('audio/') || !mime || mime.includes('pcm')) {
              const chunkBuffer = Buffer.from(part.inlineData.data, 'base64');
              if (chunkBuffer.length > 0) {
                if (firstAudioLatencyMs === null && instructionSubmittedTime !== null) {
                  firstAudioLatencyMs = Math.round(performance.now() - instructionSubmittedTime);
                }
                audioChunksReceived++;
                decodedAudioBytes += chunkBuffer.length;
                if (reportedAudioFormat === 'unknown' && part.inlineData.mimeType) {
                  reportedAudioFormat = part.inlineData.mimeType;
                }

                if (isSaveMode) {
                  // Verify audio format does not mutate mid-turn
                  if (expectedMimeType === null && part.inlineData.mimeType) {
                    expectedMimeType = part.inlineData.mimeType;
                  } else if (
                    expectedMimeType !== null &&
                    part.inlineData.mimeType &&
                    part.inlineData.mimeType !== expectedMimeType
                  ) {
                    rejectTurn?.(
                      new Error(
                        `Audio format changed mid-turn: expected "${expectedMimeType}", received "${part.inlineData.mimeType}".`
                      )
                    );
                    return;
                  }

                  // Enforce buffer safeguard limit
                  if (retainedAudioBytes + chunkBuffer.length > maxRetainedBytes) {
                    rejectTurn?.(
                      new Error(
                        `Retained audio exceeded maximum buffer limit of 10 MiB (${
                          retainedAudioBytes + chunkBuffer.length
                        } bytes).`
                      )
                    );
                    return;
                  }

                  retainedAudioChunks.push(chunkBuffer);
                  retainedAudioBytes += chunkBuffer.length;
                }
              }
            }
          }
        }
      }

      if (msg.serverContent.turnComplete) {
        turnCompleted = true;
        if (instructionSubmittedTime !== null && responseDurationMs === null) {
          responseDurationMs = Math.round(performance.now() - instructionSubmittedTime);
        }
        resolveTurnComplete?.();
      }
    }
  };

  const onError = (err: Error): void => {
    if (!turnCompleted) {
      rejectTurn?.(err);
    }
  };

  const awaitGreetingTurn = async (
    sessionHandle: LiveSessionHandle,
    turnOptions: {
      timeoutMs?: number;
      text?: string;
    } = {}
  ): Promise<GreetingTurnMetrics> => {
    const timeoutMs = turnOptions.timeoutMs ?? 20000;
    const greetingText = turnOptions.text ?? sessionHandle.persona.diagnosticGreeting;

    let responseTimer: NodeJS.Timeout | null = null;
    const responseTimeoutPromise = new Promise<never>((_, reject) => {
      responseTimer = setTimeout(() => {
        reject(new Error(`Response turn timed out after ${timeoutMs / 1000} seconds.`));
      }, timeoutMs);
    });

    try {
      instructionSubmittedTime = performance.now();
      sessionHandle.sendTextTurn(greetingText);

      await Promise.race([turnCompletePromise, responseTimeoutPromise]);

      if (wasInterrupted) {
        throw new Error('Greeting response was unexpectedly interrupted by the server.');
      }

      if (!turnCompleted) {
        throw new Error('Response turn did not signal turnComplete.');
      }

      if (audioChunksReceived === 0 || decodedAudioBytes === 0) {
        throw new Error('Turn completed but no audio content was received from Gemini.');
      }

      return {
        audioChunksReceived,
        decodedAudioBytes,
        reportedAudioFormat,
        firstAudioLatencyMs,
        responseDurationMs,
        turnCompleted,
        retainedAudioChunks,
        retainedAudioBytes,
      };
    } finally {
      if (responseTimer) {
        clearTimeout(responseTimer);
        responseTimer = null;
      }
    }
  };

  return {
    onMessage,
    onError,
    awaitGreetingTurn,
  };
}

