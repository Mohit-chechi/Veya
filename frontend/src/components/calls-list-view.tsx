'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  FileText,
  History,
  PhoneCall,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import { CallsApiError, listCalls, type CallRecordDto, type CallStatus } from '@/api/calls';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  formatCallStatusLabel,
  formatDateTime,
  formatDurationMs,
  formatEndReasonLabel,
  formatPersonaLabel,
} from '@/lib/formatters';

function getCallBadgeVariant(
  status: CallRecordDto['status']
): 'success' | 'warning' | 'destructive' | 'secondary' {
  switch (status) {
    case 'completed':
      return 'success';
    case 'interrupted':
    case 'active':
      return 'warning';
    case 'failed':
      return 'destructive';
  }
}

function getSummaryPreview(call: CallRecordDto): { text: string; muted: boolean } {
  if (call.summaryState === 'complete' && call.summary) {
    return { text: call.summary, muted: false };
  }
  switch (call.summaryState) {
    case 'pending':
      return { text: 'Post-call summary is generating…', muted: true };
    case 'unavailable':
      return { text: 'No transcript captured to summarize.', muted: true };
    case 'failed':
      return { text: 'Post-call summary generation failed.', muted: true };
    default:
      return { text: 'Summary unavailable.', muted: true };
  }
}

function mergeCallsById(existing: CallRecordDto[], incoming: CallRecordDto[]): CallRecordDto[] {
  const seen = new Set(existing.map((c) => c.callId));
  const appended = incoming.filter((c) => !seen.has(c.callId));
  return [...existing, ...appended];
}

export function CallsListView() {
  const [calls, setCalls] = useState<CallRecordDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | CallStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const abortRef = useRef<AbortController | null>(null);

  const fetchInitialCalls = useCallback(async (showSpinner = true) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (showSpinner) {
      setLoading(true);
    }
    setErrorMessage(null);

    try {
      const data = await listCalls({ limit: 20, signal: controller.signal });
      if (abortRef.current !== controller) return;
      setCalls(data.calls);
      setNextCursor(data.nextCursor);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (abortRef.current !== controller) return;
      if (err instanceof CallsApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to load saved calls.');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  }, []);

  const fetchMoreCalls = useCallback(async () => {
    if (!nextCursor || loadingMore || loading) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingMore(true);

    try {
      const data = await listCalls({
        limit: 20,
        cursor: nextCursor,
        signal: controller.signal,
      });
      if (abortRef.current !== controller) return;
      setCalls((prev) => mergeCallsById(prev, data.calls));
      setNextCursor(data.nextCursor);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (abortRef.current !== controller) return;
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load additional calls.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoadingMore(false);
    }
  }, [loading, loadingMore, nextCursor]);

  useEffect(() => {
    void fetchInitialCalls(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchInitialCalls]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Call history</h1>
          <p className="text-sm text-muted-foreground">
            Scan recent conversations, outcomes, summaries, and saved caller/assistant recordings.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchInitialCalls(true)}
            disabled={loading}
            aria-label="Refresh saved calls list"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button asChild size="sm">
            <Link href="/">
              <PhoneCall className="size-3.5" />
              New call
            </Link>
          </Button>
        </div>
      </div>

      {loading && (
        <div className="rounded-2xl border border-border bg-card divide-y divide-border" data-testid="calls-loading">
          {[0, 1, 2].map((i) => (
            <div key={i} className="p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-24" />
              </div>
              <Skeleton className="h-4 w-full max-w-xl" />
              <Skeleton className="h-3.5 w-44" />
            </div>
          ))}
        </div>
      )}

      {!loading && errorMessage && (
        <Card className="border-rose-200 bg-rose-50/60" data-testid="calls-error">
          <CardContent className="p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-rose-700" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-rose-950">Could not load call history</p>
                <p className="text-sm text-rose-800">{errorMessage}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="bg-card shrink-0"
              onClick={() => void fetchInitialCalls(true)}
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {!loading && !errorMessage && calls.length === 0 && (
        <Card data-testid="calls-empty">
          <CardContent className="flex flex-col items-center gap-4 px-6 py-12 text-center">
            <span className="flex size-11 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
              <History className="size-5" />
            </span>
            <div className="max-w-sm space-y-1.5">
              <p className="text-base font-semibold text-foreground">No saved calls yet</p>
              <p className="text-sm text-muted-foreground">
                Finished calls appear here with their outcome, transcript, summary, and WAV audio.
              </p>
            </div>
            <Button asChild size="sm">
              <Link href="/">
                <PhoneCall className="size-3.5" />
                Start a conversation
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {!loading && !errorMessage && calls.length > 0 && (() => {
        const normalizedQuery = searchQuery.trim().toLowerCase();
        const filteredCalls = calls.filter((call) => {
          if (statusFilter !== 'all' && call.status !== statusFilter) return false;
          if (!normalizedQuery) return true;
          const haystack = [
            call.summary || '',
            formatPersonaLabel(call.personaId),
            formatEndReasonLabel(call.endReason),
            call.callId,
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(normalizedQuery);
        });

        return (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter calls by status">
              {(['all', 'completed', 'interrupted', 'failed'] as const).map((statusKey) => (
                <Button
                  key={statusKey}
                  type="button"
                  size="sm"
                  variant={statusFilter === statusKey ? 'default' : 'outline'}
                  className="h-8 px-3 text-xs capitalize"
                  onClick={() => setStatusFilter(statusKey)}
                >
                  {statusKey}
                </Button>
              ))}
            </div>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter summary or persona…"
              aria-label="Filter loaded calls by summary or persona"
              className="h-8 w-full rounded-lg border border-border bg-card px-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-64"
            />
          </div>

          {filteredCalls.length === 0 ? (
            <Card data-testid="calls-filter-empty">
              <CardContent className="flex flex-col items-center gap-3 px-6 py-8 text-center">
                <p className="text-sm font-medium text-foreground">No calls match your current filter</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setStatusFilter('all');
                    setSearchQuery('');
                  }}
                >
                  Clear filters
                </Button>
              </CardContent>
            </Card>
          ) : (
          <div
            className="overflow-hidden rounded-2xl border border-border bg-card divide-y divide-border"
            data-testid="calls-list"
          >
            {filteredCalls.map((call) => {
              const summaryInfo = getSummaryPreview(call);
              const callerReady = call.callerAudio.state === 'ready';
              const assistantReady = call.assistantAudio.state === 'ready';

              return (
                <Link
                  key={call.callId}
                  href={`/calls/${call.callId}`}
                  className="grid grid-cols-1 gap-3 px-5 py-4 transition-colors hover:bg-secondary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:grid-cols-[11.5rem_1fr_auto] md:items-center md:gap-5 group"
                >
                  {/* Column 1: Time & Status */}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={getCallBadgeVariant(call.status)}>
                        {formatCallStatusLabel(call.status)}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {formatDateTime(call.startedAt)}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {formatEndReasonLabel(call.endReason)}
                    </div>
                  </div>

                  {/* Column 2: Summary & Persona */}
                  <div className="min-w-0 space-y-1">
                    <p
                      className={
                        summaryInfo.muted
                          ? 'text-sm italic text-muted-foreground'
                          : 'text-sm text-foreground leading-snug line-clamp-2'
                      }
                    >
                      {summaryInfo.text}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span>{formatPersonaLabel(call.personaId)}</span>
                      <span className="font-mono text-[11px] opacity-80">
                        #{call.callId.slice(0, 8)}
                      </span>
                    </div>
                  </div>

                  {/* Column 3: Duration & Saved Media */}
                  <div className="flex flex-wrap items-center justify-between gap-3 md:flex-col md:items-end md:gap-1.5 shrink-0">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground tabular-nums">
                      <Clock className="size-3.5 text-muted-foreground" />
                      {formatDurationMs(call.durationMs)}
                    </span>

                    <div className="flex items-center gap-2.5 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <FileText className="size-3" />
                        {call.transcriptState === 'available'
                          ? 'Transcript'
                          : call.transcriptState === 'partial'
                            ? 'Partial'
                            : 'No text'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Volume2 className="size-3" />
                        {callerReady || assistantReady ? 'Audio' : 'No audio'}
                      </span>
                      <ArrowRight className="size-3.5 text-primary transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
          )}

          {nextCursor && (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => void fetchMoreCalls()}
                disabled={loadingMore}
              >
                {loadingMore ? 'Loading more…' : 'Load older calls'}
              </Button>
            </div>
          )}
        </div>
        );
      })()}
    </div>
  );
}
