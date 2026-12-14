'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  X,
} from 'lucide-react';
import { MicrophoneSetupControls } from '@/components/microphone-setup-controls';
import type { HealthStatus } from '@/api/health';
import type { AudioProcessingSettings } from '@/services/audio-constraints';
import type { AudioInputDeviceInfo } from '@/services/microphone';
import type {
  ConversationActivity,
  ConversationSaveFeedback,
  ConversationState,
} from '@/hooks/useVoiceConversation';
import { formatClockDuration } from '@/lib/formatters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface LiveConversationStageProps {
  backendStatus: HealthStatus;
  audioTestActive: boolean;
  selectedDeviceId: string | null;
  availableDevices: AudioInputDeviceInfo[];
  devicesHaveLabels: boolean;
  audioSettings: AudioProcessingSettings;
  deviceNotice: string | null;
  isRefreshingDevices: boolean;
  activePersonaName?: string;
  ownerSummary?: string;
  state: ConversationState;
  activity: ConversationActivity;
  micCapturing: boolean;
  startedAtMs: number | null;
  error: string | null;
  saveFeedback: ConversationSaveFeedback | null;
  subscribeMicLevel?: (listener: (levelPercent: number) => void) => () => void;
  onSelectDevice: (deviceId: string) => Promise<void>;
  onUpdateAudioSettings: (patch: Partial<AudioProcessingSettings>) => void;
  onRefreshDevices: () => Promise<void>;
  onUnlockDevices: () => Promise<void>;
  onStart: (deviceId?: string, settings?: Partial<AudioProcessingSettings>) => void;
  onStop: () => Promise<void>;
}

const ActiveCallTimer: React.FC<{ startedAtMs: number }> = ({ startedAtMs }) => {
  const [elapsedMs, setElapsedMs] = useState(() => Math.max(0, Date.now() - startedAtMs));

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - startedAtMs));
    }, 500);
    return () => window.clearInterval(intervalId);
  }, [startedAtMs]);

  return <span>{formatClockDuration(elapsedMs)}</span>;
};

function getCallPhaseDisplay(
  activity: ConversationActivity,
  backendStatus: HealthStatus,
  audioTestActive: boolean
): {
  label: string;
  badgeVariant: 'secondary' | 'default' | 'success' | 'warning';
  instruction: string;
  barColor: string;
} {
  switch (activity) {
    case 'idle':
      return {
        label: 'Ready for call',
        badgeVariant: 'secondary',
        barColor: 'bg-border',
        instruction:
          backendStatus !== 'online'
            ? 'Backend is unavailable. Start the backend server to place a call.'
            : audioTestActive
              ? 'Stop the active diagnostic audio test before starting a call.'
              : 'Press Start conversation to speak with CallSathi as a caller.',
      };
    case 'connecting':
      return {
        label: 'Connecting',
        badgeVariant: 'warning',
        barColor: 'bg-amber-500',
        instruction: 'Opening session with CallSathi and Gemini Live…',
      };
    case 'requesting':
      return {
        label: 'Awaiting mic',
        badgeVariant: 'warning',
        barColor: 'bg-amber-500',
        instruction: 'Waiting for browser microphone permission…',
      };
    case 'listening':
      return {
        label: 'Listening',
        badgeVariant: 'success',
        barColor: 'bg-emerald-600',
        instruction: 'Speak naturally in Hindi or Hinglish, then pause to hear CallSathi reply.',
      };
    case 'speaking':
      return {
        label: 'CallSathi speaking',
        badgeVariant: 'default',
        barColor: 'bg-primary',
        instruction: 'CallSathi is answering — start speaking anytime to interrupt.',
      };
    case 'interrupted':
      return {
        label: 'Interrupted',
        badgeVariant: 'warning',
        barColor: 'bg-amber-500',
        instruction: 'Playback cleared — CallSathi is listening to you.',
      };
    case 'ending':
      return {
        label: 'Ending call',
        badgeVariant: 'warning',
        barColor: 'bg-amber-600',
        instruction: 'Finishing CallSathi’s goodbye before saving the call…',
      };
    case 'stopping':
      return {
        label: 'Saving call',
        badgeVariant: 'warning',
        barColor: 'bg-amber-600',
        instruction: 'Finalizing transcript, audio tracks, and MongoDB call record…',
      };
  }
}

function getMicStateDisplay(
  state: ConversationState,
  micCapturing: boolean,
  audioTestActive: boolean,
  error: string | null
): {
  label: string;
  detail: string;
  active: boolean;
} {
  if (error && state === 'idle') {
    return { label: 'Stopped', detail: 'Capture released after error', active: false };
  }
  if (audioTestActive && state === 'idle') {
    return { label: 'In diagnostic use', detail: 'Pause audio test first', active: false };
  }
  if (state === 'requesting') {
    return { label: 'Requesting access', detail: 'Allow mic prompt', active: false };
  }
  if (micCapturing && state === 'active') {
    return { label: 'Live (16 kHz PCM)', detail: 'Streaming to backend', active: true };
  }
  if (state === 'ending' || state === 'stopping') {
    return { label: 'Stopped', detail: 'Microphone released', active: false };
  }
  return { label: 'Paused', detail: 'Inactive until call starts', active: false };
}

export const LiveConversationStage: React.FC<LiveConversationStageProps> = ({
  backendStatus,
  audioTestActive,
  selectedDeviceId,
  availableDevices,
  devicesHaveLabels,
  audioSettings,
  deviceNotice,
  isRefreshingDevices,
  activePersonaName = 'Everyday Hinglish',
  ownerSummary,
  state,
  activity,
  micCapturing,
  startedAtMs,
  error,
  saveFeedback,
  subscribeMicLevel,
  onSelectDevice,
  onUpdateAudioSettings,
  onRefreshDevices,
  onUnlockDevices,
  onStart,
  onStop,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const micBarRef = useRef<HTMLDivElement | null>(null);
  const conversationActive = state !== 'idle';
  const isEndOverrideable = state === 'active' || state === 'ending';
  const startDisabled =
    state === 'stopping' || (!conversationActive && (backendStatus !== 'online' || audioTestActive));

  const selectedDeviceObj = selectedDeviceId
    ? availableDevices.find((d) => d.deviceId === selectedDeviceId) || null
    : null;
  const activeMicSummary = selectedDeviceObj
    ? selectedDeviceObj.label
    : availableDevices.length > 0
      ? `System default (${availableDevices[0].label})`
      : 'Default system microphone';
  const processingFlags = [
    audioSettings.echoCancellation ? 'Echo cancel' : null,
    audioSettings.noiseSuppression ? 'Noise supp' : null,
    audioSettings.autoGainControl ? 'Auto gain' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  useEffect(() => {
    const bar = micBarRef.current;
    if (!micCapturing || !subscribeMicLevel) {
      if (bar) {
        bar.style.transform = 'scaleX(0)';
      }
      return;
    }

    return subscribeMicLevel((levelPercent) => {
      const target = micBarRef.current;
      if (!target) return;
      const ratio = Math.max(0.03, Math.min(1, levelPercent / 100));
      target.style.transform = `scaleX(${ratio.toFixed(3)})`;
    });
  }, [micCapturing, subscribeMicLevel]);

  const phase = getCallPhaseDisplay(activity, backendStatus, audioTestActive);
  const micDisplay = getMicStateDisplay(state, micCapturing, audioTestActive, error);

  return (
    <section
      aria-labelledby="assistant-persona-title"
      className="persona-card overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(22,21,19,0.04)]"
    >
      {/* Purposeful hairline activity indicator bar along top */}
      <motion.div
        className={cn('h-1 w-full transition-colors duration-200', phase.barColor)}
        animate={
          !shouldReduceMotion && (activity === 'listening' || activity === 'speaking')
            ? { opacity: [0.75, 1, 0.75] }
            : { opacity: 1 }
        }
        transition={{ duration: 1.6, repeat: activity === 'listening' || activity === 'speaking' ? Infinity : 0 }}
      />

      <div className="p-5 sm:p-7 space-y-6">
        {/* Assistant Identity & Purpose */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <h1
                id="assistant-persona-title"
                className="persona-name text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
              >
                CallSathi Receptionist
              </h1>
              <Badge variant="outline" className="persona-style font-normal text-muted-foreground">
                {activePersonaName}
              </Badge>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Answers calls on behalf of the owner, learns who is calling, notes the message and optional callback
              details in Hindi or Hinglish, and asks confirmation before ending the call.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-muted-foreground">
              <span>{ownerSummary || 'Owner profile: default receptionist mode'}</span>
              <Link href="/settings" className="font-medium text-primary hover:underline">
                Configure
              </Link>
            </div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activity}
              initial={shouldReduceMotion ? false : { opacity: 0, y: -3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: 3 }}
              transition={{ duration: 0.16 }}
              className="shrink-0"
            >
              <Badge variant={phase.badgeVariant} className="text-xs px-3 py-1">
                {phase.label}
              </Badge>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Restrained Call Telemetry Strip: Status, Microphone State, Duration */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-background/70 px-4 py-3 space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Assistant role
            </span>
            <p className="text-sm font-medium text-foreground">
              On-topic call &amp; message desk
            </p>
            <p className="text-xs text-muted-foreground">
              Steers off-topic questions back to the owner’s call
            </p>
          </div>

          <div
            className="rounded-xl border border-border bg-background/70 px-4 py-3 space-y-1"
            data-testid="conversation-mic-status"
          >
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Microphone state
            </span>
            <div className="flex items-center gap-2">
              {micDisplay.active ? (
                <Mic className="size-4 text-emerald-700 shrink-0" />
              ) : (
                <MicOff className="size-4 text-muted-foreground shrink-0" />
              )}
              <span
                className={cn(
                  'text-sm font-medium',
                  micDisplay.active ? 'text-emerald-900' : 'text-foreground'
                )}
              >
                {micDisplay.label}
              </span>
            </div>
            <div
              className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-border/80"
              aria-hidden="true"
            >
              <div
                ref={micBarRef}
                data-testid="live-mic-level-bar"
                className="h-full w-full origin-left bg-emerald-600 transition-transform duration-75 will-change-transform"
                style={{ transform: 'scaleX(0)' }}
              />
            </div>
            <p className="text-xs text-muted-foreground truncate" title={activeMicSummary}>
              {micCapturing
                ? activeMicSummary
                : processingFlags
                  ? `${activeMicSummary} · ${processingFlags}`
                  : activeMicSummary}
            </p>
          </div>

          <div
            className="rounded-xl border border-border bg-background/70 px-4 py-3 space-y-1"
            data-testid="conversation-duration"
          >
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Call duration
            </span>
            <div className="flex items-center gap-2 font-mono text-base font-semibold text-foreground tabular-nums">
              <Clock className="size-4 text-muted-foreground shrink-0" />
              {startedAtMs ? <ActiveCallTimer key={startedAtMs} startedAtMs={startedAtMs} /> : <span>00:00</span>}
            </div>
            <p className="text-xs text-muted-foreground">
              {conversationActive ? 'Live session elapsed time' : 'Ready when call connects'}
            </p>
          </div>
        </div>

        {/* Pre-Call Microphone & Audio Settings Bar */}
        <MicrophoneSetupControls
          selectedDeviceId={selectedDeviceId}
          availableDevices={availableDevices}
          devicesHaveLabels={devicesHaveLabels}
          audioSettings={audioSettings}
          deviceNotice={deviceNotice}
          isRefreshingDevices={isRefreshingDevices}
          disabled={conversationActive || audioTestActive}
          layout="compact"
          onSelectDevice={onSelectDevice}
          onUpdateAudioSettings={onUpdateAudioSettings}
          onRefreshDevices={onRefreshDevices}
          onUnlockDevices={onUnlockDevices}
        />

        {/* Prominent Call Control Band */}
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-secondary/45 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Call status
            </p>
            <p
              id="conversation-status"
              className="disabled-explanation text-sm font-medium text-foreground leading-relaxed"
              role="status"
            >
              {phase.instruction}
            </p>
          </div>

          <div className="action-row shrink-0">
            <Button
              type="button"
              size="lg"
              variant={isEndOverrideable ? 'destructive' : conversationActive ? 'outline' : 'default'}
              className="btn-conversation w-full sm:w-auto sm:min-w-[12.5rem]"
              disabled={startDisabled}
              onClick={
                conversationActive
                  ? () => {
                      void onStop();
                    }
                  : () => onStart(selectedDeviceId || undefined, audioSettings)
              }
              aria-describedby="conversation-status"
            >
              {state === 'stopping' ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving…
                </>
              ) : isEndOverrideable ? (
                <>
                  <PhoneOff className="size-4" />
                  End conversation
                </>
              ) : conversationActive ? (
                <>
                  <X className="size-4" />
                  Cancel
                </>
              ) : (
                <>
                  <Phone className="size-4" />
                  Start conversation
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Save Outcome Feedback */}
        <AnimatePresence>
          {saveFeedback && (
            <motion.div
              key={`save-${saveFeedback.callId || 'none'}-${saveFeedback.saved}`}
              data-testid="conversation-save-feedback"
              data-saved={saveFeedback.saved ? 'true' : 'false'}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className={cn(
                'conversation-save-feedback flex flex-col gap-3 rounded-xl border px-4 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between',
                saveFeedback.saved
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'conversation-save-error border-rose-200 bg-rose-50 text-rose-950'
              )}
              role={saveFeedback.saved ? 'status' : 'alert'}
            >
              <div className="flex items-start gap-2.5">
                {saveFeedback.saved ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-700" />
                ) : (
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-700" />
                )}
                <div className="space-y-0.5">
                  <p className="font-medium">{saveFeedback.message}</p>
                  {saveFeedback.callId && (
                    <p className="font-mono text-xs opacity-75">
                      Call ID: {saveFeedback.callId}
                    </p>
                  )}
                </div>
              </div>

              {saveFeedback.callId && (
                <Button asChild size="sm" variant="outline" className="bg-card shrink-0">
                  <Link href={`/calls/${saveFeedback.callId}`}>
                    Open call record
                    <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Conversation Errors */}
        {error && (
          <div
            data-testid="conversation-error"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-950"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-700" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </section>
  );
};
