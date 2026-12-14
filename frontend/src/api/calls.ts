import { getApiBaseUrl } from './health';

export type CallStatus = 'active' | 'completed' | 'interrupted' | 'failed';

export type CallEndReason =
  | 'user_end'
  | 'assistant_end'
  | 'browser_disconnect'
  | 'provider_error'
  | 'server_shutdown';

export type AudioTrackState = 'recording' | 'ready' | 'unavailable' | 'failed';

export type TranscriptState = 'available' | 'partial' | 'unavailable';

export type SummaryState = 'pending' | 'complete' | 'unavailable' | 'failed';

export type TranscriptSpeaker = 'caller' | 'assistant';

export interface AudioTrackMetadataDto {
  state: AudioTrackState;
  fileId: string | null;
  sampleRate: 16000 | 24000;
  byteCount: number;
  durationMs: number;
}

export interface CallRecordDto {
  callId: string;
  sessionId: string;
  startedAt: string;
  endedAt: string | null;
  durationMs: number;
  status: CallStatus;
  endReason: CallEndReason | null;
  personaId: string;
  model: string;
  callerAudio: AudioTrackMetadataDto;
  assistantAudio: AudioTrackMetadataDto;
  transcriptState: TranscriptState;
  summaryState: SummaryState;
  summary: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TranscriptEntryDto {
  callId: string;
  speaker: TranscriptSpeaker;
  text: string;
  arrivalOrder: number;
  timestampMs: number;
}

export interface PaginatedCallsData {
  calls: CallRecordDto[];
  nextCursor: string | null;
}

export interface CallTranscriptData {
  callId: string;
  transcriptState: TranscriptState;
  entries: TranscriptEntryDto[];
}

export class CallsApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'CallsApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function fetchJsonEnvelope<T>(
  path: string,
  options: { method?: 'GET' | 'DELETE'; signal?: AbortSignal } = {}
): Promise<T> {
  const signal = options.signal;
  const method = options.method ?? 'GET';
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => {
    timeoutController.abort(new Error('Request timed out after 10 seconds.'));
  }, 10000);

  const onCallerAbort = () => timeoutController.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      throw new DOMException('Request aborted', 'AbortError');
    }
    signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const baseUrl = getApiBaseUrl();

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: timeoutController.signal,
    });

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new CallsApiError(
        response.status,
        'INVALID_RESPONSE',
        `Backend returned HTTP ${response.status} with non-JSON body.`
      );
    }

    if (!response.ok) {
      const errBody = (json as { error?: { code?: unknown; message?: unknown } })?.error;
      const code = typeof errBody?.code === 'string' ? errBody.code : `HTTP_${response.status}`;
      const message =
        typeof errBody?.message === 'string'
          ? errBody.message
          : `Request failed with HTTP ${response.status}.`;
      throw new CallsApiError(response.status, code, message);
    }

    const envelope = json as { success?: unknown; data?: unknown };
    if (envelope?.success !== true || envelope.data === undefined) {
      throw new CallsApiError(
        response.status,
        'INVALID_CONTRACT',
        'Backend response did not match the expected JSON contract.'
      );
    }

    return envelope.data as T;
  } catch (err: unknown) {
    if (err instanceof CallsApiError) {
      throw err;
    }
    if (signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    if (timeoutController.signal.aborted) {
      throw new CallsApiError(0, 'TIMEOUT', 'Timed out waiting for the CallSathi backend.');
    }
    if (err instanceof TypeError) {
      throw new CallsApiError(
        0,
        'NETWORK_ERROR',
        `Cannot reach backend at ${baseUrl}. Ensure the Express server is running.`
      );
    }
    throw new CallsApiError(
      0,
      'UNKNOWN',
      err instanceof Error ? err.message : 'Failed to communicate with backend.'
    );
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onCallerAbort);
    }
  }
}

export async function listCalls(
  options: { limit?: number; cursor?: string; signal?: AbortSignal } = {}
): Promise<PaginatedCallsData> {
  const params = new URLSearchParams();
  if (options.limit !== undefined) {
    params.set('limit', String(options.limit));
  }
  if (options.cursor) {
    params.set('cursor', options.cursor);
  }
  const query = params.toString();
  return fetchJsonEnvelope<PaginatedCallsData>(
    `/api/calls${query ? `?${query}` : ''}`,
    { signal: options.signal }
  );
}

export async function getCallDetail(
  callId: string,
  signal?: AbortSignal
): Promise<CallRecordDto> {
  const data = await fetchJsonEnvelope<{ call: CallRecordDto }>(
    `/api/calls/${encodeURIComponent(callId)}`,
    { signal }
  );
  return data.call;
}

export async function getCallTranscript(
  callId: string,
  signal?: AbortSignal
): Promise<CallTranscriptData> {
  return fetchJsonEnvelope<CallTranscriptData>(
    `/api/calls/${encodeURIComponent(callId)}/transcript`,
    { signal }
  );
}

export async function deleteCall(
  callId: string,
  signal?: AbortSignal
): Promise<{ deleted: boolean; callId: string }> {
  return fetchJsonEnvelope<{ deleted: boolean; callId: string }>(
    `/api/calls/${encodeURIComponent(callId)}`,
    { method: 'DELETE', signal }
  );
}

export function getCallerAudioUrl(callId: string): string {
  return `${getApiBaseUrl()}/api/calls/${encodeURIComponent(callId)}/audio/caller`;
}

export function getAssistantAudioUrl(callId: string): string {
  return `${getApiBaseUrl()}/api/calls/${encodeURIComponent(callId)}/audio/assistant`;
}
