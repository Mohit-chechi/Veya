import { createGeminiClient } from '../ai/gemini-client';
import { logger } from '../../utils/logger';
import { sanitizeMessage } from '../../utils/error-safety';
import { SummaryState, TranscriptEntry } from './call-types';

export interface SummaryModelLike {
  generateContent: (params: {
    model: string;
    contents: string;
  }) => Promise<{ text?: string }>;
}

export interface GenerateCallSummaryOptions {
  entries: TranscriptEntry[];
  personaName: string;
  modelClient?: SummaryModelLike;
  summaryModel?: string;
  timeoutMs?: number;
}

export interface CallSummaryResult {
  state: Exclude<SummaryState, 'pending'>;
  summary: string | null;
}

const DEFAULT_SUMMARY_TIMEOUT_MS = 20000;

/**
 * Generates a concise post-call summary strictly from the saved transcript
 * without inventing dialogue or facts outside the transcript.
 */
export async function generateCallSummary(
  options: GenerateCallSummaryOptions
): Promise<CallSummaryResult> {
  if (!options.entries || options.entries.length === 0) {
    return { state: 'unavailable', summary: null };
  }

  let models: SummaryModelLike;
  let modelName: string;

  if (options.modelClient) {
    models = options.modelClient;
    modelName = options.summaryModel ?? 'test-summary-model';
  } else {
    const gemini = createGeminiClient();
    models = gemini.client.models as unknown as SummaryModelLike;
    modelName = options.summaryModel ?? gemini.summaryModel;
  }

  const transcriptLines = options.entries
    .slice(0, 200)
    .map((entry) => {
      const role = entry.speaker === 'caller' ? 'Caller' : `CallSathi (${options.personaName})`;
      return `[${Math.round(entry.timestampMs / 1000)}s] ${role}: ${entry.text}`;
    })
    .join('\n');

  const prompt = [
    'Summarize this phone conversation between a caller and CallSathi (an AI receptionist) in 2 to 3 concise sentences in plain English.',
    'Explicitly include any message, request, or follow-up the caller asked to pass on.',
    'Stick strictly to facts stated in the transcript. Do not invent names, times, or promises not present below.',
    '',
    'Transcript:',
    transcriptLines,
  ].join('\n');

  const timeoutMs = options.timeoutMs ?? DEFAULT_SUMMARY_TIMEOUT_MS;
  let timer: NodeJS.Timeout | null = null;

  try {
    const response = await Promise.race([
      models.generateContent({
        model: modelName,
        contents: prompt,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Summary generation timed out after ${timeoutMs}ms`)),
          timeoutMs
        );
      }),
    ]);

    const text = typeof response?.text === 'string' ? response.text.trim() : '';
    if (!text) {
      return { state: 'failed', summary: null };
    }

    return {
      state: 'complete',
      summary: text.slice(0, 1000),
    };
  } catch (err) {
    logger.warn(
      { model: modelName, err: sanitizeMessage(err instanceof Error ? err.message : String(err)) },
      'Post-call summary generation failed'
    );
    return { state: 'failed', summary: null };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
