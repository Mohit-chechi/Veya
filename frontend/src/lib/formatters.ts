import type { CallEndReason, CallStatus } from '@/api/calls';

export function formatDurationMs(durationMs: number): string {
  const safeMs = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0 && totalSeconds < 10) {
    return `${(safeMs / 1000).toFixed(1)}s`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatClockDuration(durationMs: number): string {
  const safeMs = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatBytes(byteCount: number): string {
  if (!Number.isFinite(byteCount) || byteCount <= 0) return '0 B';
  if (byteCount < 1024) return `${byteCount} B`;
  if (byteCount < 1024 * 1024) return `${(byteCount / 1024).toFixed(1)} KB`;
  return `${(byteCount / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatFullDateTime(iso: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatPersonaLabel(personaId: string): string {
  switch (personaId) {
    case 'callsathi-hinglish-female-v1':
      return 'Everyday Hinglish';
    case 'callsathi-hindi-classic-v1':
      return 'Hindi Classic';
    default:
      return personaId || 'CallSathi';
  }
}

export function formatCallStatusLabel(status: CallStatus): string {
  switch (status) {
    case 'completed':
      return 'Completed';
    case 'interrupted':
      return 'Interrupted';
    case 'failed':
      return 'Failed';
    case 'active':
      return 'In progress';
  }
}

export function formatEndReasonLabel(reason: CallEndReason | null): string {
  switch (reason) {
    case 'user_end':
      return 'Ended by caller';
    case 'assistant_end':
      return 'Ended by CallSathi';
    case 'browser_disconnect':
      return 'Connection closed';
    case 'provider_error':
      return 'AI session error';
    case 'server_shutdown':
      return 'Backend restarted';
    case null:
      return 'Active';
  }
}
