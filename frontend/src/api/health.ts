/**
 * Typed client for checking backend connectivity and health status.
 */

export interface BackendHealthData {
  status: string;
  service: string;
  timestamp: string;
  uptimeSeconds: number;
}

export interface BackendHealthResponse {
  success: boolean;
  data: BackendHealthData;
}

export type HealthStatus = 'checking' | 'online' | 'unavailable';

export interface HealthCheckOutcome {
  status: HealthStatus;
  data: BackendHealthData | null;
  errorMessage: string | null;
  checkedAt: Date;
}

const envBaseUrl =
  typeof process !== 'undefined'
    ? process.env.NEXT_PUBLIC_API_BASE_URL
    : undefined;

const LOCAL_OVERRIDE_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/;

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const isLocalHostPage =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const override = (window as { __CALLSATHI_TEST_API_URL__?: unknown })
      .__CALLSATHI_TEST_API_URL__;
    if (isLocalHostPage && typeof override === 'string' && LOCAL_OVERRIDE_PATTERN.test(override)) {
      return override;
    }
  }
  return envBaseUrl?.trim().replace(/\/+$/, '') || 'http://localhost:4000';
}

export const API_BASE_URL = getApiBaseUrl();

/**
 * Validates that an incoming response conforms to the exact backend health payload schema.
 */
export function isValidHealthPayload(payload: unknown): payload is BackendHealthResponse {
  if (!payload || typeof payload !== 'object') return false;

  const res = payload as Record<string, unknown>;
  if (res.success !== true) return false;
  if (!res.data || typeof res.data !== 'object') return false;

  const data = res.data as Record<string, unknown>;
  return (
    data.status === 'ok' &&
    typeof data.service === 'string' &&
    typeof data.timestamp === 'string' &&
    typeof data.uptimeSeconds === 'number'
  );
}

/**
 * Performs a single health check request against GET /api/health with a 5-second timeout.
 *
 * @param signal - Optional AbortSignal for cancellation when component unmounts or a new check starts.
 * @returns {Promise<HealthCheckOutcome>} Structured outcome with status, payload, or friendly error message.
 */
export async function checkBackendHealth(
  signal?: AbortSignal
): Promise<HealthCheckOutcome> {
  const apiBase = getApiBaseUrl();
  const targetUrl = `${apiBase}/api/health`;

  // Internal 5-second timeout controller combined with caller's signal
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => {
    timeoutController.abort(new Error('Connection timed out after 5 seconds'));
  }, 5000);

  // Link caller signal if provided
  const onCallerAbort = () => timeoutController.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      throw new Error('Health check cancelled');
    }
    signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: timeoutController.signal,
    });

    if (!res.ok) {
      return {
        status: 'unavailable',
        data: null,
        errorMessage: `Backend returned HTTP ${res.status} (${res.statusText || 'Error'})`,
        checkedAt: new Date(),
      };
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch {
      return {
        status: 'unavailable',
        data: null,
        errorMessage: 'Backend returned an unparseable (non-JSON) response.',
        checkedAt: new Date(),
      };
    }

    if (!isValidHealthPayload(json)) {
      return {
        status: 'unavailable',
        data: null,
        errorMessage: 'Backend response did not match expected health contract.',
        checkedAt: new Date(),
      };
    }

    return {
      status: 'online',
      data: json.data,
      errorMessage: null,
      checkedAt: new Date(),
    };
  } catch (err: unknown) {
    if (signal?.aborted) {
      throw new Error('Health check cancelled');
    }

    let message = 'Unable to connect to backend server.';
    if (timeoutController.signal.aborted) {
      message = 'Connection attempt timed out after 5 seconds.';
    } else if (err instanceof TypeError && err.message.toLowerCase().includes('failed to fetch')) {
      message = `Cannot reach backend at ${getApiBaseUrl()}. Ensure the backend server is running.`;
    } else if (err instanceof Error) {
      message = err.message;
    }

    return {
      status: 'unavailable',
      data: null,
      errorMessage: message,
      checkedAt: new Date(),
    };
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onCallerAbort);
    }
  }
}

