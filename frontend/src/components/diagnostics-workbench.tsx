'use client';

import React, { useState } from 'react';
import {
  Activity,
  ChevronDown,
  Lock,
  Mic,
  Radio,
  Server,
  ShieldAlert,
  Waves,
  Wifi,
  Wrench,
} from 'lucide-react';
import { getApiBaseUrl } from '@/api/health';
import { useBackendStatus } from '@/components/backend-status-provider';
import { InputMeter } from '@/components/input-meter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { TARGET_PCM_METADATA } from '@/services/pcm-converter';
import type { UseMicrophoneResult } from '@/hooks/useMicrophone';
import type { UseRawAudioCaptureResult } from '@/hooks/useRawAudioCapture';
import type { UsePcmConversionResult } from '@/hooks/usePcmConversion';
import type { UseSessionSocketResult } from '@/hooks/useSessionSocket';
import type { UsePcmStreamingResult } from '@/hooks/usePcmStreaming';
import type { AudioDiagnostics, AudioInputDeviceInfo, MicrophoneState } from '@/services/microphone';
import type { RawCaptureState } from '@/services/raw-audio-worklet';
import type { PcmConversionState } from '@/services/pcm-conversion';
import type { PcmStreamingState } from '@/services/pcm-streaming';
import type { SessionSocketState } from '@/services/session-socket';
import { cn } from '@/lib/utils';

function getSocketStatusLabel(state: SessionSocketState): string {
  switch (state) {
    case 'disconnected':
      return 'Disconnected';
    case 'connecting':
      return 'Connecting';
    case 'connected':
      return 'Connected';
    case 'disconnecting':
      return 'Disconnecting';
    case 'error':
      return 'Error';
  }
}

function getMicStatusLabel(state: MicrophoneState): string {
  switch (state) {
    case 'idle':
      return 'Idle';
    case 'requesting':
      return 'Requesting permission';
    case 'active':
      return 'Active';
    case 'stopping':
      return 'Stopping';
    case 'error':
      return 'Error';
  }
}

function getRawStatusLabel(state: RawCaptureState): string {
  switch (state) {
    case 'idle':
      return 'Idle';
    case 'requesting':
      return 'Requesting permission';
    case 'active':
      return 'Active';
    case 'stopping':
      return 'Stopping';
    case 'error':
      return 'Error';
  }
}

function getPcmStatusLabel(state: PcmConversionState): string {
  switch (state) {
    case 'idle':
      return 'Idle';
    case 'requesting':
      return 'Requesting permission';
    case 'active':
      return 'Active';
    case 'stopping':
      return 'Stopping';
    case 'error':
      return 'Error';
  }
}

function getStreamStatusLabel(state: PcmStreamingState): string {
  switch (state) {
    case 'idle':
      return 'Idle';
    case 'starting':
      return 'Starting';
    case 'requesting':
      return 'Requesting permission';
    case 'active':
      return 'Streaming';
    case 'stopping':
      return 'Stopping';
    case 'error':
      return 'Error';
  }
}

function statusBadgeVariant(state: string): 'secondary' | 'success' | 'warning' | 'destructive' {
  if (state === 'active' || state === 'connected' || state === 'online') return 'success';
  if (state === 'error' || state === 'unavailable') return 'destructive';
  if (
    state === 'requesting' ||
    state === 'connecting' ||
    state === 'starting' ||
    state === 'stopping' ||
    state === 'disconnecting' ||
    state === 'checking'
  ) {
    return 'warning';
  }
  return 'secondary';
}

const MetricRow: React.FC<{
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
  title?: string;
}> = ({ label, value, valueClassName, title }) => (
  <div className="diag-item flex items-center justify-between gap-3 px-3 py-2">
    <dt className="diag-key text-xs text-muted-foreground shrink-0">{label}</dt>
    <dd
      className={cn(
        'diag-val font-mono text-xs font-medium text-foreground text-right tabular-nums truncate',
        valueClassName
      )}
      title={title}
    >
      {value}
    </dd>
  </div>
);

interface MicTracingDetailsProps {
  diagnostics: AudioDiagnostics;
  availableDevices: AudioInputDeviceInfo[];
  selectedDeviceId: string | null;
  onSelectDevice: (deviceId: string) => Promise<void>;
  onToggleSilentDestination: (enabled: boolean) => void;
  micState: MicrophoneState;
}

const MicTracingDetails: React.FC<MicTracingDetailsProps> = React.memo(
  ({
    diagnostics,
    availableDevices,
    selectedDeviceId,
    onSelectDevice,
    onToggleSilentDestination,
    micState,
  }) => {
    return (
      <details className="diagnostics-panel rounded-xl border border-border bg-secondary/25">
        <summary className="diagnostics-summary cursor-pointer select-none px-3.5 py-2.5 text-xs font-medium text-foreground/90 hover:text-foreground">
          Microphone Diagnostics (Developer Tracing)
        </summary>
        <div className="diagnostics-body space-y-3 border-t border-border px-3.5 py-3 text-xs">
          <div className="diag-observation-callout min-h-[3.75rem] rounded-lg border border-border bg-card px-3 py-2 text-xs leading-relaxed text-foreground/85">
            <strong>Observation:</strong> {diagnostics.observation}
          </div>

          <dl className="diag-grid divide-y divide-border/70 rounded-xl border border-border bg-card">
            <MetricRow
              label="AudioContext"
              value={diagnostics.audioContextState}
              valueClassName={`val-state-${diagnostics.audioContextState}`}
            />
            <MetricRow
              label="Sample rate"
              value={diagnostics.sampleRate ? `${diagnostics.sampleRate} Hz` : '—'}
            />
            <MetricRow
              label="Track label"
              value={diagnostics.trackLabel || 'Inactive'}
              title={diagnostics.trackLabel || 'None'}
            />
            <MetricRow
              label="Track flags"
              value={`${diagnostics.trackReadyState} · en:${String(diagnostics.trackEnabled)} · muted:${String(diagnostics.trackMuted)}`}
            />
            <MetricRow label="Raw RMS" value={diagnostics.rawRms.toFixed(6)} />
            <MetricRow label="Peak amplitude" value={diagnostics.peakAmplitude.toFixed(6)} />
            <MetricRow label="Update counter" value={`${diagnostics.updateCount} ticks`} />
            <MetricRow label="Last update" value={diagnostics.lastUpdateTime || 'Never'} />
            <MetricRow
              label="Destination clock"
              value={diagnostics.hasSilentDestinationNode ? 'Silent Gain(0.0) ON' : 'Isolated (OFF)'}
            />
          </dl>

          <div className="diag-controls space-y-2.5 pt-1">
            {availableDevices.length > 0 && (
              <div className="diag-control-item flex flex-col gap-1">
                <label htmlFor="diag-device-select" className="diag-control-label font-medium text-foreground">
                  Selected Input Device
                </label>
                <select
                  id="diag-device-select"
                  className="diag-select h-8 w-full rounded-lg border border-input bg-card px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={selectedDeviceId || ''}
                  onChange={(e) => void onSelectDevice(e.target.value)}
                  disabled={micState === 'stopping' || micState === 'requesting'}
                >
                  <option value="">System default microphone</option>
                  {availableDevices.map((dev) => (
                    <option key={dev.deviceId} value={dev.deviceId}>
                      {dev.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="diag-control-item flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs bg-card"
                onClick={() => onToggleSilentDestination(!diagnostics.hasSilentDestinationNode)}
                disabled={micState !== 'active'}
              >
                {diagnostics.hasSilentDestinationNode
                  ? 'Disconnect Silent Destination'
                  : 'Connect Silent Destination'}
              </Button>
            </div>
          </div>
        </div>
      </details>
    );
  }
);
MicTracingDetails.displayName = 'MicTracingDetails';

interface DiagnosticsWorkbenchProps {
  conversationActive: boolean;
  mic: UseMicrophoneResult;
  rawCapture: UseRawAudioCaptureResult;
  pcmConversion: UsePcmConversionResult;
  sessionSocket: UseSessionSocketResult;
  pcmStreaming: UsePcmStreamingResult;
}

export const DiagnosticsWorkbench: React.FC<DiagnosticsWorkbenchProps> = ({
  conversationActive,
  mic,
  rawCapture,
  pcmConversion,
  sessionSocket,
  pcmStreaming,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const { status, healthData, errorMessage, lastCheckedAt, runHealthCheck } = useBackendStatus();

  const selectedDeviceLabel = mic.selectedDeviceId
    ? mic.availableDevices.find((d) => d.deviceId === mic.selectedDeviceId)?.label ||
      'Selected device'
    : 'System default microphone';

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="w-full">
      <div className="flex flex-col gap-3">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            data-testid="diagnostics-toggle"
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card/75 px-5 py-3.5 text-left transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex size-8 items-center justify-center rounded-lg bg-secondary text-muted-foreground shrink-0">
                <Wrench className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Developer diagnostics</p>
                <p className="text-xs text-muted-foreground truncate">
                  HTTP health, /ws/session ping, AudioWorklet capture, 16 kHz PCM conversion &amp; streaming tools
                </p>
              </div>
            </div>
            <ChevronDown
              className={cn(
                'size-4 text-muted-foreground shrink-0 transition-transform duration-200',
                isOpen && 'rotate-180'
              )}
            />
          </button>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <div className="space-y-4 pt-1">
            {/* Concise Workbench Overview Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-foreground">Audio input for diagnostics:</span>
                <span className="rounded-md bg-secondary px-2 py-0.5 text-foreground font-medium">
                  {selectedDeviceLabel}
                </span>
              </div>
              <span className="font-mono text-[11px]">
                Target: {TARGET_PCM_METADATA.sampleRate} Hz · 1ch · 16-bit PCM
              </span>
            </div>

            {/* 2-Column Organized Engineering Grid */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
              {/* 1. Backend HTTP Status */}
              <Card className="status-card h-full">
                <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
                  <div className="min-w-0">
                    <CardTitle id="backend-status-title" className="section-title flex items-center gap-2 text-base">
                      <Server className="size-4 text-muted-foreground shrink-0" />
                      <span>Backend Status</span>
                    </CardTitle>
                    <CardDescription className="mt-1 text-xs">
                      <code className="font-mono text-foreground">{getApiBaseUrl()}</code>
                    </CardDescription>
                  </div>
                  <Badge variant={statusBadgeVariant(status)} className={`status-pill status-${status} shrink-0`} role="status">
                    <span className="status-text">
                      {status === 'checking' && 'Checking'}
                      {status === 'online' && 'Online'}
                      {status === 'unavailable' && 'Unavailable'}
                    </span>
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  {status === 'online' ? (
                    <>
                      <dl className="divide-y divide-border/70 rounded-xl border border-border bg-secondary/20">
                        <MetricRow label="Service" value={healthData?.service || 'ai-receptionist-backend'} />
                        <MetricRow label="Uptime" value={healthData ? `${healthData.uptimeSeconds}s` : '—'} />
                        <MetricRow label="Last checked" value={lastCheckedAt ? lastCheckedAt.toLocaleTimeString() : '—'} />
                      </dl>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        HTTP reachability on port 4000 confirmed (does not verify Gemini Live quota/credentials).
                      </p>
                    </>
                  ) : status === 'unavailable' ? (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-1 text-rose-900">
                      <p className="text-error font-medium">
                        {errorMessage || 'Unable to reach backend.'}
                      </p>
                      <p className="text-[11px] text-rose-800/80">
                        Run <code className="font-mono">cd backend &amp;&amp; npm run dev</code> and click Retry.
                      </p>
                    </div>
                  ) : (
                    <p className="text-muted-foreground py-2">Checking backend health endpoint…</p>
                  )}

                  <div className="flex items-center gap-2 pt-0.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => void runHealthCheck()}
                      disabled={status === 'checking'}
                      aria-label="Retry connection to backend server"
                    >
                      {status === 'checking' ? 'Checking...' : 'Retry'}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* 2. WebSocket Connection Test */}
              <Card className="status-card socket-card h-full">
                <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
                  <div className="min-w-0">
                    <CardTitle id="socket-test-title" className="section-title flex items-center gap-2 text-base">
                      <Wifi className="size-4 text-muted-foreground shrink-0" />
                      <span>Connection Test</span>
                    </CardTitle>
                    <CardDescription className="mt-1 text-xs">
                      WebSocket control channel (<code className="font-mono">/ws/session</code>)
                    </CardDescription>
                  </div>
                  <Badge
                    variant={statusBadgeVariant(sessionSocket.state)}
                    className={`status-pill socket-pill socket-status-${sessionSocket.state} shrink-0`}
                    role="status"
                  >
                    <span className="status-text">{getSocketStatusLabel(sessionSocket.state)}</span>
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="privacy-notice socket-notice flex items-center gap-2 rounded-lg border border-border bg-secondary/35 px-3 py-2 text-muted-foreground">
                    <Lock className="size-3.5 shrink-0" />
                    <p className="privacy-text">Checks transport &amp; ping only. No audio is sent.</p>
                  </div>

                  <dl className="divide-y divide-border/70 rounded-xl border border-border bg-secondary/20">
                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                      <dt className="text-muted-foreground">Round-trip time</dt>
                      <dd className="rtt-value font-mono font-semibold text-foreground tabular-nums" aria-live="polite">
                        {sessionSocket.roundTripTimeMs !== null ? `${sessionSocket.roundTripTimeMs} ms` : '—'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                      <dt className="text-muted-foreground">Session ID</dt>
                      <dd className="min-w-0 text-right">
                        {sessionSocket.state === 'connected' && sessionSocket.sessionId ? (
                          <code className="session-id-tag font-mono text-[11px] text-foreground break-all">
                            {sessionSocket.sessionId}
                          </code>
                        ) : (
                          <span className="font-mono text-muted-foreground">—</span>
                        )}
                      </dd>
                    </div>
                  </dl>

                  {sessionSocket.state === 'error' && sessionSocket.error && (
                    <p className="status-message text-error socket-error-message rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
                      {sessionSocket.error}
                    </p>
                  )}

                  <div className="status-actions flex flex-wrap items-center gap-2">
                    {sessionSocket.state === 'connected' ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          className="btn-socket-ping h-8 text-xs"
                          onClick={() => void sessionSocket.sendPing()}
                          disabled={sessionSocket.isPingPending}
                          aria-label="Send test ping to backend"
                        >
                          {sessionSocket.isPingPending ? 'Measuring...' : 'Send test ping'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="btn-socket-disconnect h-8 text-xs"
                          onClick={sessionSocket.disconnect}
                          aria-label="Disconnect WebSocket"
                        >
                          Disconnect
                        </Button>
                      </>
                    ) : sessionSocket.state === 'connecting' ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="btn-socket-cancel h-8 text-xs"
                        onClick={sessionSocket.disconnect}
                        aria-label="Cancel connection attempt"
                      >
                        Cancel connection
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="btn-socket-connect h-8 text-xs"
                        onClick={() => void sessionSocket.connect()}
                        disabled={sessionSocket.state === 'disconnecting'}
                        aria-label="Connect to backend WebSocket"
                      >
                        {sessionSocket.state === 'error' ? 'Retry connection' : 'Connect to backend'}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* 3. Microphone Test */}
              <Card className="status-card mic-card h-full">
                <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
                  <div className="min-w-0">
                    <CardTitle id="mic-test-title" className="section-title flex items-center gap-2 text-base">
                      <Mic className="size-4 text-muted-foreground shrink-0" />
                      <span>Microphone Test</span>
                    </CardTitle>
                    <CardDescription className="mt-1 text-xs">Local Web Audio level inspection</CardDescription>
                  </div>
                  <Badge
                    variant={statusBadgeVariant(mic.state)}
                    className={`status-pill mic-pill mic-status-${mic.state} shrink-0`}
                    role="status"
                  >
                    <span className="status-text">{getMicStatusLabel(mic.state)}</span>
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="privacy-notice flex items-center gap-2 rounded-lg border border-border bg-secondary/35 px-3 py-2 text-muted-foreground">
                    <Lock className="size-3.5 shrink-0" />
                    <p className="privacy-text">Audio stays local in this browser (never sent or saved).</p>
                  </div>

                  {rawCapture.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop raw audio capture before starting microphone test.
                    </p>
                  )}
                  {pcmConversion.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop PCM conversion before starting microphone test.
                    </p>
                  )}
                  {pcmStreaming.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop PCM streaming before starting microphone test.
                    </p>
                  )}

                  <InputMeter subscribeLevel={mic.subscribeLevel} sampleRate={mic.actualSampleRate} />

                  {mic.state === 'error' && mic.error && (
                    <div className="space-y-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                      <p className="mic-error-message font-medium">{mic.error.message}</p>
                      {mic.error.code === 'PERMISSION_DENIED' && (
                        <p className="text-rose-800/90">
                          Allow microphone access in your browser site settings and retry.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="status-actions flex flex-wrap items-center gap-2">
                    {mic.state === 'active' || mic.state === 'requesting' ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="btn-mic-stop h-8 text-xs"
                        onClick={mic.stop}
                        aria-label={mic.state === 'requesting' ? 'Cancel microphone request' : 'Stop microphone test'}
                      >
                        {mic.state === 'requesting' ? 'Cancel request' : 'Stop microphone'}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="btn-mic-start h-8 text-xs"
                        onClick={() => void mic.start()}
                        disabled={
                          conversationActive ||
                          mic.state === 'stopping' ||
                          rawCapture.state !== 'idle' ||
                          pcmConversion.state !== 'idle' ||
                          pcmStreaming.state !== 'idle'
                        }
                        aria-label="Start microphone test"
                      >
                        {mic.state === 'error' ? 'Retry microphone' : 'Start microphone'}
                      </Button>
                    )}
                  </div>

                  <MicTracingDetails
                    diagnostics={mic.diagnostics}
                    availableDevices={mic.availableDevices}
                    selectedDeviceId={mic.selectedDeviceId}
                    onSelectDevice={mic.selectDevice}
                    onToggleSilentDestination={mic.toggleSilentDestination}
                    micState={mic.state}
                  />
                </CardContent>
              </Card>

              {/* 4. Raw Audio Capture Test */}
              <Card className="status-card raw-card h-full">
                <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
                  <div className="min-w-0">
                    <CardTitle id="raw-test-title" className="section-title flex items-center gap-2 text-base">
                      <Activity className="size-4 text-muted-foreground shrink-0" />
                      <span>Raw Audio Capture</span>
                    </CardTitle>
                    <CardDescription className="mt-1 text-xs">Local AudioWorklet Float32 blocks</CardDescription>
                  </div>
                  <Badge
                    variant={statusBadgeVariant(rawCapture.state)}
                    className={`status-pill raw-pill raw-status-${rawCapture.state} shrink-0`}
                    role="status"
                  >
                    <span className="status-text">{getRawStatusLabel(rawCapture.state)}</span>
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="privacy-notice flex items-center gap-2 rounded-lg border border-border bg-secondary/35 px-3 py-2 text-muted-foreground">
                    <Lock className="size-3.5 shrink-0" />
                    <p className="privacy-text">Processed in AudioWorklet memory only; never recorded or sent.</p>
                  </div>

                  {mic.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop microphone test before starting raw capture.
                    </p>
                  )}
                  {pcmConversion.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop PCM conversion before starting raw capture.
                    </p>
                  )}
                  {pcmStreaming.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop PCM streaming before starting raw capture.
                    </p>
                  )}

                  <dl className="diag-grid raw-grid divide-y divide-border/70 rounded-xl border border-border bg-secondary/20">
                    <MetricRow
                      label="Input rate & channels"
                      value={`${rawCapture.statistics.sampleRate ? `${rawCapture.statistics.sampleRate} Hz` : '—'} · 1ch`}
                    />
                    <MetricRow label="Blocks captured" value={rawCapture.statistics.blockCount} valueClassName="raw-block-count" />
                    <MetricRow label="Sample frames" value={rawCapture.statistics.sampleFrameCount} valueClassName="raw-sample-frames" />
                    <MetricRow
                      label="Duration"
                      value={`${rawCapture.statistics.durationSeconds.toFixed(2)} s`}
                      valueClassName="raw-duration"
                    />
                    <MetricRow label="Raw RMS" value={rawCapture.statistics.rawRms.toFixed(6)} valueClassName="raw-rms" />
                    <MetricRow label="Peak amplitude" value={rawCapture.statistics.peakAmplitude.toFixed(6)} valueClassName="raw-peak" />
                    <MetricRow label="Last block" value={rawCapture.statistics.lastUpdateTime || '—'} />
                  </dl>

                  <div className="diag-observation-callout min-h-[3.25rem] rounded-lg border border-border bg-secondary/20 px-3 py-2 text-muted-foreground">
                    <p className="raw-observation">{rawCapture.statistics.observation}</p>
                  </div>

                  {rawCapture.state === 'error' && rawCapture.error && (
                    <p className="raw-error-message rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                      {rawCapture.error.message}
                    </p>
                  )}

                  <div className="status-actions flex flex-wrap items-center gap-2">
                    {rawCapture.state === 'active' || rawCapture.state === 'requesting' ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="btn-raw-stop h-8 text-xs"
                        onClick={rawCapture.stop}
                        aria-label={
                          rawCapture.state === 'requesting'
                            ? 'Cancel raw audio capture request'
                            : 'Stop raw audio capture'
                        }
                      >
                        {rawCapture.state === 'requesting' ? 'Cancel request' : 'Stop raw capture'}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="btn-raw-start h-8 text-xs"
                        onClick={() => void rawCapture.start(mic.selectedDeviceId || undefined, mic.audioSettings)}
                        disabled={
                          conversationActive ||
                          rawCapture.state === 'stopping' ||
                          mic.state !== 'idle' ||
                          pcmConversion.state !== 'idle' ||
                          pcmStreaming.state !== 'idle'
                        }
                        aria-label="Start raw audio capture"
                      >
                        {rawCapture.state === 'error' ? 'Retry raw capture' : 'Start raw capture'}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* 5. PCM Audio Conversion Test */}
              <Card className="status-card pcm-card h-full">
                <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
                  <div className="min-w-0">
                    <CardTitle id="pcm-test-title" className="section-title flex items-center gap-2 text-base">
                      <Waves className="size-4 text-muted-foreground shrink-0" />
                      <span>PCM Audio Conversion</span>
                    </CardTitle>
                    <CardDescription className="mt-1 text-xs">
                      Local resample to {TARGET_PCM_METADATA.sampleRate} Hz PCM16 LE
                    </CardDescription>
                  </div>
                  <Badge
                    variant={statusBadgeVariant(pcmConversion.state)}
                    className={`status-pill pcm-pill pcm-status-${pcmConversion.state} shrink-0`}
                    role="status"
                  >
                    <span className="status-text">{getPcmStatusLabel(pcmConversion.state)}</span>
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="privacy-notice flex items-center gap-2 rounded-lg border border-border bg-secondary/35 px-3 py-2 text-muted-foreground">
                    <Lock className="size-3.5 shrink-0" />
                    <p className="privacy-text">Converted locally and discarded; not recorded or sent to AI.</p>
                  </div>

                  {mic.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop microphone test before starting PCM conversion.
                    </p>
                  )}
                  {rawCapture.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop raw audio capture before starting PCM conversion.
                    </p>
                  )}
                  {pcmStreaming.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop PCM streaming before starting PCM conversion.
                    </p>
                  )}

                  <dl className="diag-grid divide-y divide-border/70 rounded-xl border border-border bg-secondary/20">
                    <MetricRow
                      label="Source rate"
                      value={
                        pcmConversion.statistics.inputSampleRate
                          ? `${pcmConversion.statistics.inputSampleRate} Hz`
                          : '—'
                      }
                    />
                    <MetricRow
                      label="Input frames"
                      value={pcmConversion.statistics.inputSampleFrames}
                      valueClassName="pcm-input-frames"
                    />
                    <MetricRow
                      label="PCM output frames"
                      value={pcmConversion.statistics.outputSampleFrames}
                      valueClassName="pcm-output-frames"
                    />
                    <MetricRow
                      label="Chunks (20 ms)"
                      value={pcmConversion.statistics.chunksProduced}
                      valueClassName="pcm-chunks-count"
                    />
                    <MetricRow
                      label="Bytes produced"
                      value={`${pcmConversion.statistics.bytesProduced} B`}
                      valueClassName="pcm-bytes-count"
                    />
                    <MetricRow
                      label="Output duration"
                      value={`${pcmConversion.statistics.durationSeconds.toFixed(2)} s`}
                      valueClassName="pcm-duration"
                    />
                    <MetricRow label="Last chunk" value={pcmConversion.statistics.lastChunkTime || '—'} />
                  </dl>

                  <div className="diag-observation-callout min-h-[3.25rem] rounded-lg border border-border bg-secondary/20 px-3 py-2 text-muted-foreground">
                    <p className="pcm-observation">{pcmConversion.statistics.observation}</p>
                  </div>

                  {pcmConversion.state === 'error' && pcmConversion.error && (
                    <p className="pcm-error-message rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                      {pcmConversion.error.message}
                    </p>
                  )}

                  <div className="status-actions flex flex-wrap items-center gap-2">
                    {pcmConversion.state === 'active' || pcmConversion.state === 'requesting' ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="btn-pcm-stop h-8 text-xs"
                        onClick={pcmConversion.stop}
                        aria-label={
                          pcmConversion.state === 'requesting'
                            ? 'Cancel PCM conversion request'
                            : 'Stop PCM conversion'
                        }
                      >
                        {pcmConversion.state === 'requesting' ? 'Cancel request' : 'Stop PCM conversion'}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="btn-pcm-start h-8 text-xs"
                        onClick={() => void pcmConversion.start(mic.selectedDeviceId || undefined, mic.audioSettings)}
                        disabled={
                          conversationActive ||
                          pcmConversion.state === 'stopping' ||
                          mic.state !== 'idle' ||
                          rawCapture.state !== 'idle' ||
                          pcmStreaming.state !== 'idle'
                        }
                        aria-label="Start PCM audio conversion"
                      >
                        {pcmConversion.state === 'error' ? 'Retry PCM conversion' : 'Start PCM conversion'}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* 6. PCM Streaming Test */}
              <Card className="status-card stream-card h-full">
                <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
                  <div className="min-w-0">
                    <CardTitle id="stream-test-title" className="section-title flex items-center gap-2 text-base">
                      <Radio className="size-4 text-muted-foreground shrink-0" />
                      <span>PCM Streaming Test</span>
                    </CardTitle>
                    <CardDescription className="mt-1 text-xs">
                      Count-only uplink test via <code className="font-mono">/ws/session</code>
                    </CardDescription>
                  </div>
                  <Badge
                    variant={statusBadgeVariant(pcmStreaming.state)}
                    className={`status-pill stream-pill stream-status-${pcmStreaming.state} shrink-0`}
                    role="status"
                  >
                    <span className="status-text">{getStreamStatusLabel(pcmStreaming.state)}</span>
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="privacy-notice stream-notice flex items-center gap-2 rounded-lg border border-border bg-secondary/35 px-3 py-2 text-muted-foreground">
                    <ShieldAlert className="size-3.5 shrink-0" />
                    <p className="privacy-text">Backend validates, counts, and discards frames; not sent to AI.</p>
                  </div>

                  {sessionSocket.state !== 'connected' && (
                    <p className="stream-prereq-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Connect the WebSocket above before starting PCM streaming.
                    </p>
                  )}
                  {mic.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop microphone test before starting PCM streaming.
                    </p>
                  )}
                  {rawCapture.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop raw audio capture before starting PCM streaming.
                    </p>
                  )}
                  {pcmConversion.state !== 'idle' && (
                    <p className="exclusion-notice rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                      Stop PCM conversion before starting PCM streaming.
                    </p>
                  )}

                  <dl className="diag-grid divide-y divide-border/70 rounded-xl border border-border bg-secondary/20">
                    <MetricRow
                      label="Stream ID"
                      value={
                        pcmStreaming.statistics.streamId
                          ? `${pcmStreaming.statistics.streamId.slice(0, 8)}...`
                          : '—'
                      }
                      valueClassName="stream-id"
                      title={pcmStreaming.statistics.streamId || 'None'}
                    />
                    <MetricRow
                      label="Client chunks sent"
                      value={pcmStreaming.statistics.chunksSent}
                      valueClassName="stream-chunks-sent"
                    />
                    <MetricRow
                      label="Client bytes sent"
                      value={`${pcmStreaming.statistics.bytesSent} B`}
                      valueClassName="stream-bytes-sent"
                    />
                    <MetricRow
                      label="Transmitted duration"
                      value={`${pcmStreaming.statistics.durationSeconds.toFixed(2)} s`}
                      valueClassName="stream-duration"
                    />
                    <MetricRow
                      label="Server confirmed chunks"
                      value={
                        pcmStreaming.statistics.serverSummary
                          ? pcmStreaming.statistics.serverSummary.chunksReceived
                          : '—'
                      }
                      valueClassName="stream-server-chunks"
                    />
                    <MetricRow
                      label="Server confirmed bytes"
                      value={
                        pcmStreaming.statistics.serverSummary
                          ? `${pcmStreaming.statistics.serverSummary.pcmBytes} B`
                          : '—'
                      }
                      valueClassName="stream-server-bytes"
                    />
                    <MetricRow
                      label="Server duration"
                      value={
                        pcmStreaming.statistics.serverSummary
                          ? `${pcmStreaming.statistics.serverSummary.durationMs.toFixed(1)} ms`
                          : '—'
                      }
                      valueClassName="stream-server-duration"
                    />
                    <MetricRow
                      label="Last chunk"
                      value={pcmStreaming.statistics.lastChunkTime || '—'}
                      valueClassName="stream-last-chunk"
                    />
                  </dl>

                  <div className="diag-observation-callout min-h-[3.25rem] rounded-lg border border-border bg-secondary/20 px-3 py-2 text-muted-foreground">
                    <p className="stream-observation">{pcmStreaming.statistics.observation}</p>
                  </div>

                  {pcmStreaming.state === 'error' && pcmStreaming.error && (
                    <p className="stream-error-message rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                      {pcmStreaming.error}
                    </p>
                  )}

                  <div className="status-actions flex flex-wrap items-center gap-2">
                    {pcmStreaming.state === 'active' ||
                    pcmStreaming.state === 'starting' ||
                    pcmStreaming.state === 'requesting' ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="btn-stream-stop h-8 text-xs"
                        onClick={() => void pcmStreaming.stop()}
                        aria-label={
                          pcmStreaming.state === 'active' ? 'Stop PCM streaming' : 'Cancel streaming'
                        }
                      >
                        {pcmStreaming.state === 'active' ? 'Stop PCM streaming' : 'Cancel streaming'}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="btn-stream-start h-8 text-xs"
                        onClick={() => void pcmStreaming.start(mic.selectedDeviceId || undefined, mic.audioSettings)}
                        disabled={
                          conversationActive ||
                          sessionSocket.state !== 'connected' ||
                          pcmStreaming.state === 'stopping' ||
                          mic.state !== 'idle' ||
                          rawCapture.state !== 'idle' ||
                          pcmConversion.state !== 'idle'
                        }
                        aria-label="Start PCM audio streaming"
                      >
                        {pcmStreaming.state === 'error' ? 'Retry PCM streaming' : 'Start PCM streaming'}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
};
