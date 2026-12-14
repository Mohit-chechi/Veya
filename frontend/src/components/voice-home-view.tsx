'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Clock, History } from 'lucide-react';
import { listCalls, type CallRecordDto } from '@/api/calls';
import { DEFAULT_SETTINGS_SNAPSHOT, getSettings, type SettingsResponseData } from '@/api/settings';
import { useBackendStatus } from '@/components/backend-status-provider';
import { LiveConversationStage } from '@/components/live-conversation-stage';
import { DiagnosticsWorkbench } from '@/components/diagnostics-workbench';
import { Badge } from '@/components/ui/badge';
import { useMicrophone } from '@/hooks/useMicrophone';
import { useRawAudioCapture } from '@/hooks/useRawAudioCapture';
import { usePcmConversion } from '@/hooks/usePcmConversion';
import { useSessionSocket } from '@/hooks/useSessionSocket';
import { usePcmStreaming } from '@/hooks/usePcmStreaming';
import { useVoiceConversation } from '@/hooks/useVoiceConversation';
import {
  formatCallStatusLabel,
  formatDateTime,
  formatDurationMs,
  formatEndReasonLabel,
} from '@/lib/formatters';

function getRecentBadgeVariant(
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

export function VoiceHomeView() {
  const { status } = useBackendStatus();

  const mic = useMicrophone();
  const rawCapture = useRawAudioCapture();
  const pcmConversion = usePcmConversion();
  const sessionSocket = useSessionSocket();
  const pcmStreaming = usePcmStreaming(sessionSocket.manager);
  const conversation = useVoiceConversation();

  const [recentCalls, setRecentCalls] = useState<CallRecordDto[]>([]);
  const [recentError, setRecentError] = useState<string | null>(null);
  const [recentLoaded, setRecentLoaded] = useState(false);
  const [settingsData, setSettingsData] = useState<SettingsResponseData>(DEFAULT_SETTINGS_SNAPSHOT);
  const abortRecentRef = useRef<AbortController | null>(null);

  const loadHomeData = useCallback(async () => {
    if (status !== 'online') return;
    abortRecentRef.current?.abort();
    const controller = new AbortController();
    abortRecentRef.current = controller;

    try {
      const [callsResult, settingsResult] = await Promise.allSettled([
        listCalls({ limit: 3, signal: controller.signal }),
        getSettings(controller.signal),
      ]);
      if (abortRecentRef.current !== controller) return;

      if (callsResult.status === 'fulfilled') {
        setRecentCalls(callsResult.value.calls);
        setRecentError(null);
      } else {
        const err = callsResult.reason;
        if ((err as { name?: string })?.name === 'AbortError') return;
        setRecentError(err instanceof Error ? err.message : 'Unable to load recent calls.');
      }

      if (settingsResult.status === 'fulfilled') {
        setSettingsData(settingsResult.value);
      }
      setRecentLoaded(true);
    } finally {
      if (abortRecentRef.current === controller) {
        abortRecentRef.current = null;
      }
    }
  }, [status]);

  useEffect(() => {
    void loadHomeData();
    return () => {
      abortRecentRef.current?.abort();
    };
  }, [loadHomeData, conversation.saveFeedback]);

  const activePreset = settingsData.presets.find(
    (p) => p.id === settingsData.settings.activePersonaId
  );
  const languageSummary =
    settingsData.settings.languageMode === 'strict_hindi_hinglish'
      ? 'Strict Hindi/Hinglish'
      : settingsData.settings.languageMode === 'adaptive_mirror'
        ? 'Adaptive English allowed'
        : 'Hinglish lock';
  const ownerSummary = settingsData.settings.ownerName
    ? `Answering for ${settingsData.settings.ownerName}${
        settingsData.settings.ownerAvailability
          ? ` · ${settingsData.settings.ownerAvailability}`
          : ''
      } · ${languageSummary}`
    : settingsData.settings.ownerAvailability
      ? `Availability: ${settingsData.settings.ownerAvailability} · ${languageSummary}`
      : `Owner profile: default receptionist mode · ${languageSummary}`;

  const conversationActive = conversation.state !== 'idle';
  const audioTestActive = [
    mic.state,
    rawCapture.state,
    pcmConversion.state,
    pcmStreaming.state,
  ].some((s) => s !== 'idle' && s !== 'error');

  return (
    <div className="space-y-6">
      <LiveConversationStage
        backendStatus={status}
        audioTestActive={audioTestActive}
        selectedDeviceId={mic.selectedDeviceId}
        availableDevices={mic.availableDevices}
        devicesHaveLabels={mic.devicesHaveLabels}
        audioSettings={mic.audioSettings}
        deviceNotice={mic.deviceNotice}
        isRefreshingDevices={mic.isRefreshingDevices}
        activePersonaName={activePreset?.displayName || 'Everyday Hinglish'}
        ownerSummary={ownerSummary}
        state={conversation.state}
        activity={conversation.activity}
        micCapturing={conversation.micCapturing}
        startedAtMs={conversation.startedAtMs}
        error={conversation.error}
        saveFeedback={conversation.saveFeedback}
        subscribeMicLevel={conversation.subscribeMicLevel}
        onSelectDevice={mic.selectDevice}
        onUpdateAudioSettings={mic.updateAudioSettings}
        onRefreshDevices={mic.refreshDevices}
        onUnlockDevices={mic.unlockDeviceLabels}
        onStart={conversation.start}
        onStop={conversation.stop}
      />

      {/* Compact Recent Calls Strip */}
      <section
        aria-labelledby="recent-calls-heading"
        className="rounded-2xl border border-border bg-card overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <History className="size-4 text-muted-foreground" />
            <h2 id="recent-calls-heading" className="text-sm font-semibold text-foreground">
              Recent saved calls
            </h2>
          </div>
          <Link
            href="/calls"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            All call history
            <ArrowRight className="size-3.5" />
          </Link>
        </div>

        {status === 'unavailable' ? (
          <div className="px-5 py-4 text-xs text-muted-foreground">
            Connect to the backend to load saved calls.
          </div>
        ) : recentError ? (
          <div className="px-5 py-4 text-xs text-rose-800">{recentError}</div>
        ) : recentLoaded && recentCalls.length === 0 ? (
          <div className="px-5 py-4 text-xs text-muted-foreground">
            No saved calls yet. Completed calls will appear here automatically.
          </div>
        ) : recentCalls.length > 0 ? (
          <div className="divide-y divide-border">
            {recentCalls.map((call) => (
              <Link
                key={call.callId}
                href={`/calls/${call.callId}`}
                className="flex flex-col gap-1.5 px-5 py-3.5 transition-colors hover:bg-secondary/40 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={getRecentBadgeVariant(call.status)} className="text-[11px]">
                      {formatCallStatusLabel(call.status)}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatEndReasonLabel(call.endReason)}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      · {formatDateTime(call.startedAt)}
                    </span>
                  </div>
                  <p className="truncate text-sm text-foreground">
                    {call.summaryState === 'complete' && call.summary
                      ? call.summary
                      : call.summaryState === 'pending'
                        ? 'Summary generating…'
                        : call.summaryState === 'failed'
                          ? 'Summary failed'
                          : 'No transcript captured'}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-mono text-foreground tabular-nums">
                    <Clock className="size-3" />
                    {formatDurationMs(call.durationMs)}
                  </span>
                  <ArrowRight className="size-3.5 text-primary" />
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="px-5 py-4 text-xs text-muted-foreground">Loading recent calls…</div>
        )}
      </section>

      <DiagnosticsWorkbench
        conversationActive={conversationActive}
        mic={mic}
        rawCapture={rawCapture}
        pcmConversion={pcmConversion}
        sessionSocket={sessionSocket}
        pcmStreaming={pcmStreaming}
      />
    </div>
  );
}
