'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  FileText,
  MessageSquareText,
  RefreshCw,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CallsApiError,
  deleteCall,
  getAssistantAudioUrl,
  getCallDetail,
  getCallTranscript,
  getCallerAudioUrl,
  type AudioTrackMetadataDto,
  type CallRecordDto,
  type TranscriptEntryDto,
  type TranscriptState,
} from '@/api/calls';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  formatBytes,
  formatCallStatusLabel,
  formatClockDuration,
  formatDurationMs,
  formatEndReasonLabel,
  formatFullDateTime,
  formatPersonaLabel,
} from '@/lib/formatters';
import { cn } from '@/lib/utils';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getStatusVariant(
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

interface AudioTrackPlayerProps {
  title: string;
  subtitle: string;
  track: AudioTrackMetadataDto;
  srcUrl: string;
  testId: string;
}

const AudioTrackPlayer: React.FC<AudioTrackPlayerProps> = ({
  title,
  subtitle,
  track,
  srcUrl,
  testId,
}) => {
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const isReady = track.state === 'ready' && Boolean(track.fileId);

  return (
    <div
      className="rounded-xl border border-border bg-background/70 p-4 space-y-2.5"
      data-testid={testId}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            {isReady ? (
              <Volume2 className="size-4 text-primary shrink-0" />
            ) : (
              <VolumeX className="size-4 text-muted-foreground shrink-0" />
            )}
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          </div>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>

        <Badge
          variant={
            track.state === 'ready'
              ? 'success'
              : track.state === 'failed'
                ? 'destructive'
                : 'secondary'
          }
        >
          {track.state === 'ready'
            ? 'Ready'
            : track.state === 'failed'
              ? 'Save failed'
              : track.state === 'recording'
                ? 'Finalizing'
                : 'Unavailable'}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-muted-foreground tabular-nums">
        <span>{track.sampleRate.toLocaleString()} Hz</span>
        <span>·</span>
        <span>{formatDurationMs(track.durationMs)}</span>
        <span>·</span>
        <span>{formatBytes(track.byteCount)}</span>
      </div>

      {isReady ? (
        <div className="space-y-1.5 pt-0.5">
          <audio
            controls
            preload="metadata"
            crossOrigin="anonymous"
            src={srcUrl}
            className="w-full h-10"
            onLoadStart={() => setPlaybackError(null)}
            onError={() =>
              setPlaybackError('Could not stream WAV audio from the backend.')
            }
          />
          {playbackError && (
            <p className="text-xs text-rose-700" role="alert">
              {playbackError}
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground italic">
          {track.state === 'failed'
            ? 'Recording write or GridFS upload failed.'
            : track.state === 'recording'
              ? 'Track is still finalizing on the server.'
              : 'No audio frames were saved for this track.'}
        </p>
      )}
    </div>
  );
};

export function CallDetailView({ callId }: { callId: string }) {
  const router = useRouter();
  const [call, setCall] = useState<CallRecordDto | null>(null);
  const [transcriptState, setTranscriptState] = useState<TranscriptState>('unavailable');
  const [entries, setEntries] = useState<TranscriptEntryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFoundMessage, setNotFoundMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const summaryPollCountRef = useRef(0);

  const loadCallData = useCallback(
    async (options: { background?: boolean; showSpinner?: boolean } = {}) => {
      if (!UUID_REGEX.test(callId)) {
        setLoading(false);
        setNotFoundMessage(`Invalid Call ID "${callId}". Expected a UUID.`);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (!options.background && options.showSpinner) {
        setLoading(true);
      }
      setErrorMessage(null);
      setNotFoundMessage(null);

      try {
        const [callRecord, transcriptData] = await Promise.all([
          getCallDetail(callId, controller.signal),
          getCallTranscript(callId, controller.signal),
        ]);
        if (abortRef.current !== controller) return;
        setCall(callRecord);
        setTranscriptState(transcriptData.transcriptState);
        setEntries(transcriptData.entries);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (abortRef.current !== controller) return;
        if (err instanceof CallsApiError && (err.statusCode === 404 || err.statusCode === 400)) {
          setNotFoundMessage(err.message);
        } else {
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to load conversation details.'
          );
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setLoading(false);
        }
      }
    },
    [callId]
  );

  useEffect(() => {
    summaryPollCountRef.current = 0;
    void loadCallData();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadCallData]);

  useEffect(() => {
    if (!call || call.summaryState !== 'pending') return;
    if (summaryPollCountRef.current >= 4) return;

    const timerId = window.setTimeout(() => {
      summaryPollCountRef.current += 1;
      void loadCallData({ background: true });
    }, 2000);

    return () => window.clearTimeout(timerId);
  }, [call, loadCallData]);

  const handleConfirmDelete = async () => {
    if (!call || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteCall(call.callId);
      router.push('/calls');
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete call record.');
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground hover:text-foreground">
          <Link href="/calls">
            <ArrowLeft className="size-4" />
            All calls
          </Link>
        </Button>

        {!loading && !notFoundMessage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadCallData({ showSpinner: true })}
              disabled={deleting}
            >
              <RefreshCw className="size-3.5" />
              Refresh
            </Button>
            {call && !confirmDelete && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmDelete(true);
                }}
                data-testid="btn-delete-call"
              >
                <Trash2 className="size-3.5" />
                Delete call
              </Button>
            )}
            {call && confirmDelete && (
              <div className="flex items-center gap-1.5" data-testid="delete-confirm-group">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  data-testid="btn-confirm-delete-call"
                >
                  {deleting ? 'Deleting…' : 'Confirm delete'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {deleteError && (
        <div
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
          role="alert"
        >
          <AlertCircle className="size-4 shrink-0 text-rose-700" />
          <span>{deleteError}</span>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[20rem_1fr]" data-testid="call-detail-loading">
          <Card>
            <CardContent className="p-5 space-y-4">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5 space-y-4">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-32 w-full" />
            </CardContent>
          </Card>
        </div>
      )}

      {!loading && notFoundMessage && (
        <Card data-testid="call-detail-not-found">
          <CardContent className="p-8 text-center space-y-3">
            <AlertCircle className="mx-auto size-6 text-muted-foreground" />
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-foreground">Call not found</h1>
              <p className="text-sm text-muted-foreground">{notFoundMessage}</p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/calls">Back to call history</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {!loading && !notFoundMessage && errorMessage && (
        <Card className="border-rose-200 bg-rose-50/60" data-testid="call-detail-error">
          <CardContent className="p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-rose-700" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-rose-950">Failed to load call record</p>
                <p className="text-sm text-rose-800">{errorMessage}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="bg-card"
              onClick={() => void loadCallData({ showSpinner: true })}
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {!loading && !notFoundMessage && !errorMessage && call && (
        <div className="space-y-5" data-testid="call-detail-content">
          {/* Top Call Overview Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                  {formatPersonaLabel(call.personaId)} call
                </h1>
                <Badge variant={getStatusVariant(call.status)}>
                  {formatCallStatusLabel(call.status)}
                </Badge>
                <Badge variant="outline" className="font-normal text-muted-foreground">
                  {formatEndReasonLabel(call.endReason)}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {formatFullDateTime(call.startedAt)}
              </p>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/70 px-3 py-1 font-mono text-xs font-semibold text-foreground tabular-nums">
              <Clock className="size-3.5 text-muted-foreground" />
              <span>{formatDurationMs(call.durationMs)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[21rem_1fr] lg:items-start">
            {/* Left Column: Audio Playback & Record Metadata */}
            <div className="space-y-5">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Recordings</CardTitle>
                  <CardDescription className="text-xs">
                    Separate caller and CallSathi WAV audio tracks.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <AudioTrackPlayer
                    title="Caller audio"
                    subtitle="Browser microphone (16 kHz)"
                    track={call.callerAudio}
                    srcUrl={getCallerAudioUrl(call.callId)}
                    testId="caller-audio-player"
                  />
                  <AudioTrackPlayer
                    title="CallSathi audio"
                    subtitle="AI reply track (24 kHz)"
                    track={call.assistantAudio}
                    srcUrl={getAssistantAudioUrl(call.callId)}
                    testId="assistant-audio-player"
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Call metadata</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="space-y-2.5 text-xs">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Outcome</dt>
                      <dd className="font-medium text-foreground text-right">
                        {formatEndReasonLabel(call.endReason)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Persona</dt>
                      <dd className="font-medium text-foreground text-right">
                        {formatPersonaLabel(call.personaId)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Model</dt>
                      <dd className="font-mono text-foreground text-right">{call.model}</dd>
                    </div>
                    <div className="space-y-0.5 pt-1 border-t border-border">
                      <dt className="text-muted-foreground">Call ID</dt>
                      <dd className="font-mono text-[11px] text-foreground break-all">{call.callId}</dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            </div>

            {/* Main Column: Summary & Transcript */}
            <div className="space-y-5">
              <Card data-testid="call-summary-section">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <FileText className="size-4 text-muted-foreground" />
                      <span>Summary</span>
                    </CardTitle>
                    <Badge
                      variant={
                        call.summaryState === 'complete'
                          ? 'success'
                          : call.summaryState === 'pending'
                            ? 'warning'
                            : call.summaryState === 'failed'
                              ? 'destructive'
                              : 'secondary'
                      }
                    >
                      {call.summaryState === 'complete'
                        ? 'Ready'
                        : call.summaryState === 'pending'
                          ? 'Generating'
                          : call.summaryState === 'failed'
                            ? 'Failed'
                            : 'Unavailable'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  {call.summaryState === 'complete' && call.summary ? (
                    <p className="text-sm leading-relaxed text-foreground">{call.summary}</p>
                  ) : (
                    <p className="text-sm italic text-muted-foreground">
                      {call.summaryState === 'pending'
                        ? 'Post-call summary is still generating…'
                        : call.summaryState === 'failed'
                          ? 'Post-call summary generation failed for this conversation.'
                          : 'No summary was generated because no usable transcript was captured.'}
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card data-testid="call-transcript-section">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-sm">
                        <MessageSquareText className="size-4 text-muted-foreground" />
                        <span>Transcript</span>
                      </CardTitle>
                      <CardDescription className="text-xs mt-0.5">
                        Ordered turns recorded by Gemini Live during the call.
                      </CardDescription>
                    </div>
                    <Badge
                      variant={
                        transcriptState === 'available'
                          ? 'success'
                          : transcriptState === 'partial'
                            ? 'warning'
                            : 'secondary'
                      }
                    >
                      {transcriptState === 'available'
                        ? 'Available'
                        : transcriptState === 'partial'
                          ? 'Partial'
                          : 'Unavailable'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {transcriptState === 'partial' && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Gemini Live provided transcription for only part of this conversation. Missing speech is not invented.
                    </p>
                  )}

                  {entries.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                      No transcript was captured for this call.
                    </div>
                  ) : (
                    <ol className="divide-y divide-border rounded-xl border border-border overflow-hidden">
                      {entries.map((entry) => {
                        const isCaller = entry.speaker === 'caller';
                        return (
                          <li
                            key={`${entry.arrivalOrder}-${entry.timestampMs}`}
                            className={cn(
                              'px-4 py-3 space-y-1',
                              isCaller ? 'bg-card' : 'bg-secondary/35'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span
                                className={cn(
                                  'font-semibold',
                                  isCaller ? 'text-foreground' : 'text-primary'
                                )}
                              >
                                {isCaller ? 'Caller' : 'CallSathi'}
                              </span>
                              <span className="font-mono text-muted-foreground tabular-nums">
                                +{formatClockDuration(entry.timestampMs)}
                              </span>
                            </div>
                            <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">
                              {entry.text}
                            </p>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
