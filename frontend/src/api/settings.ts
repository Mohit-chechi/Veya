import { CallsApiError } from './calls';
import { getApiBaseUrl } from './health';

export type LanguageMode =
  | 'hinglish_unless_requested'
  | 'strict_hindi_hinglish'
  | 'adaptive_mirror';

export interface AssistantSettingsDto {
  ownerName: string;
  ownerAvailability: string;
  callbackNote: string;
  activePersonaId: string;
  languageMode: LanguageMode;
  updatedAt: string | null;
}

export interface PersonaPresetOption {
  id: string;
  displayName: string;
}

export interface SettingsResponseData {
  settings: AssistantSettingsDto;
  presets: PersonaPresetOption[];
}

export interface UpdateSettingsPayload {
  ownerName: string;
  ownerAvailability: string;
  callbackNote: string;
  activePersonaId: string;
  languageMode?: LanguageMode;
}

export const DEFAULT_SETTINGS_SNAPSHOT: SettingsResponseData = {
  settings: {
    ownerName: '',
    ownerAvailability: '',
    callbackNote: '',
    activePersonaId: 'callsathi-hinglish-female-v1',
    languageMode: 'hinglish_unless_requested',
    updatedAt: null,
  },
  presets: [
    { id: 'callsathi-hinglish-female-v1', displayName: 'Everyday Hinglish' },
    { id: 'callsathi-hindi-classic-v1', displayName: 'Hindi Classic' },
  ],
};

async function requestSettings(
  method: 'GET' | 'PUT',
  body?: UpdateSettingsPayload,
  signal?: AbortSignal
): Promise<SettingsResponseData> {
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => {
    timeoutController.abort(new Error('Settings request timed out after 10 seconds.'));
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
    const response = await fetch(`${baseUrl}/api/settings`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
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
          : `Settings request failed with HTTP ${response.status}.`;
      throw new CallsApiError(response.status, code, message);
    }

    const envelope = json as { success?: unknown; data?: unknown };
    if (envelope?.success !== true || !envelope.data) {
      throw new CallsApiError(
        response.status,
        'INVALID_CONTRACT',
        'Backend response did not match the expected settings JSON contract.'
      );
    }

    return envelope.data as SettingsResponseData;
  } catch (err: unknown) {
    if (err instanceof CallsApiError) {
      throw err;
    }
    if (signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    if (timeoutController.signal.aborted) {
      throw new CallsApiError(0, 'TIMEOUT', 'Timed out waiting for CallSathi settings.');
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
      err instanceof Error ? err.message : 'Failed to load settings.'
    );
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onCallerAbort);
    }
  }
}

export async function getSettings(signal?: AbortSignal): Promise<SettingsResponseData> {
  return requestSettings('GET', undefined, signal);
}

export async function updateSettings(
  payload: UpdateSettingsPayload,
  signal?: AbortSignal
): Promise<SettingsResponseData> {
  return requestSettings('PUT', payload, signal);
}
