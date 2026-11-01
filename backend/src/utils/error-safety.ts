/**
 * Error classification and credential sanitization utilities for CallSathi AI diagnostics.
 */

export type AiErrorCategory =
  | 'Configuration error'
  | 'Connection failure'
  | 'Timeout'
  | 'Cancellation'
  | 'Provider rejection'
  | 'Response failure'
  | 'Closure failure';

export interface CategorizedAiError {
  category: AiErrorCategory;
  formatted: string;
  rawMessage: string;
}

/**
 * Strips secrets, API keys, bearer tokens, URL credentials, and full WebSocket URLs
 * from error messages or logs to prevent credential leakage.
 */
export function sanitizeMessage(msg: string): string {
  return msg
    // Redact query parameter credentials: ?key=..., &api_key=..., etc.
    .replace(/(?:key|access_token|token|api_key|secret|password)=[^&\s"'`]+/gi, (match) => {
      const prefix = match.split('=')[0];
      return `${prefix}=[REDACTED]`;
    })
    // Redact Authorization Bearer tokens
    .replace(/Bearer\s+[A-Za-z0-9_\-.~+/]+=*/gi, 'Bearer [REDACTED]')
    // Redact user:password credentials in URLs
    .replace(/:\/\/([^:\s@]+):([^@\s]+)@/g, '://[REDACTED_AUTH]@')
    // Redact full WebSocket URLs
    .replace(/wss?:\/\/[^\s"'`]+/gi, '[REDACTED_WEBSOCKET_URL]');
}

/**
 * Maps raw error events or exceptions into stable, predictable, readable error categories
 * without guessing from arbitrary unstructured strings.
 */
export function categorizeAiError(err: unknown): CategorizedAiError {
  if (!(err instanceof Error)) {
    return {
      category: 'Connection failure',
      formatted: 'Connection failure: unexpected non-Error object encountered.',
      rawMessage: String(err),
    };
  }

  const rawMessage = err.message;
  const sanitized = sanitizeMessage(rawMessage);
  const lower = rawMessage.toLowerCase();

  // 1. Cancellation
  if (
    lower.includes('aborted') ||
    lower.includes('cancelled') ||
    lower.includes('canceled') ||
    lower.includes('sigint')
  ) {
    return {
      category: 'Cancellation',
      formatted: `Cancellation: ${sanitized}`,
      rawMessage,
    };
  }

  // 2. Closure failure
  if (lower.includes('closure unconfirmed') || lower.includes('disconnect within')) {
    return {
      category: 'Closure failure',
      formatted: `Closure failure: ${sanitized}`,
      rawMessage,
    };
  }

  // 3. Timeout
  if (lower.includes('timed out') || lower.includes('timeout')) {
    return {
      category: 'Timeout',
      formatted: `Timeout: ${sanitized}`,
      rawMessage,
    };
  }

  // 4. Configuration error
  if (
    lower.includes('missing or blank required setting') ||
    lower.includes('gemini configuration error') ||
    lower.includes('missing or invalid gemini configuration')
  ) {
    return {
      category: 'Configuration error',
      formatted: `Configuration error: ${sanitized}`,
      rawMessage,
    };
  }

  // 5. Provider rejection (explicit rejection codes or pre-setup disconnects)
  if (
    lower.includes('closed before setup') ||
    lower.includes('setup acknowledgement (setupcomplete) was not confirmed') ||
    lower.includes('unsupported model') ||
    lower.includes('model unavailable') ||
    lower.includes('code 1007') ||
    lower.includes('code 1008') ||
    lower.includes('code 401') ||
    lower.includes('code 403') ||
    lower.includes('code 404') ||
    lower.includes('code 429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  ) {
    return {
      category: 'Provider rejection',
      formatted: `Provider rejection: ${sanitized}`,
      rawMessage,
    };
  }

  // 6. Response failure (greeting turn generation issues)
  if (
    lower.includes('no audio content') ||
    lower.includes('unexpectedly interrupted') ||
    lower.includes('buffer limit') ||
    lower.includes('format changed') ||
    lower.includes('alignment') ||
    lower.includes('header verification') ||
    lower.includes('post-save') ||
    lower.includes('did not signal turncomplete')
  ) {
    return {
      category: 'Response failure',
      formatted: `Response failure: ${sanitized}`,
      rawMessage,
    };
  }

  // 7. Connection failure (network drops, connection refused, unhandled socket errors)
  return {
    category: 'Connection failure',
    formatted: `Connection failure: ${sanitized}`,
    rawMessage,
  };
}

