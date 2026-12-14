'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  PhoneCall,
  RotateCcw,
  Save,
} from 'lucide-react';
import { CallsApiError } from '@/api/calls';
import {
  DEFAULT_SETTINGS_SNAPSHOT,
  getSettings,
  updateSettings,
  type LanguageMode,
  type PersonaPresetOption,
  type UpdateSettingsPayload,
} from '@/api/settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { MicrophoneSetupControls } from '@/components/microphone-setup-controls';
import { useMicrophone } from '@/hooks/useMicrophone';
import { cn } from '@/lib/utils';

const PRESET_DESCRIPTIONS: Record<string, string> = {
  'callsathi-hinglish-female-v1':
    'Natural everyday Hindi mixed with familiar English words, warm and concise feminine phrasing.',
  'callsathi-hindi-classic-v1':
    'Polite conversational Hindi-first receptionist baseline with clear Indian English switching.',
};

const LANGUAGE_MODES: ReadonlyArray<{
  value: LanguageMode;
  label: string;
  description: string;
}> = [
  {
    value: 'hinglish_unless_requested',
    label: 'Stay Hindi/Hinglish (switch only if requested)',
    description:
      'Keeps consistent Hindi/Hinglish even when callers ask short English questions like "what is 2+2". Switches only if the caller asks directly for English.',
  },
  {
    value: 'strict_hindi_hinglish',
    label: 'Strict Hindi/Hinglish lock',
    description:
      'Always responds in consistent Hindi/Hinglish across every turn, even if the caller speaks or requests English.',
  },
  {
    value: 'adaptive_mirror',
    label: 'Follow full English conversation',
    description:
      'Stays Hinglish on short English phrases, and adapts smoothly if the caller conducts the whole call in English.',
  },
];

export function SettingsView() {
  const mic = useMicrophone();
  const [form, setForm] = useState<UpdateSettingsPayload>(DEFAULT_SETTINGS_SNAPSHOT.settings);
  const [presets, setPresets] = useState<PersonaPresetOption[]>(DEFAULT_SETTINGS_SNAPSHOT.presets);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadSettings = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setLoadError(null);

    try {
      const data = await getSettings(controller.signal);
      if (abortRef.current !== controller) return;
      setForm({
        ownerName: data.settings.ownerName,
        ownerAvailability: data.settings.ownerAvailability,
        callbackNote: data.settings.callbackNote,
        activePersonaId: data.settings.activePersonaId,
        languageMode: data.settings.languageMode,
      });
      setPresets(data.presets);
      setUpdatedAt(data.settings.updatedAt);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (abortRef.current !== controller) return;
      setLoadError(
        err instanceof CallsApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Unable to load assistant settings.'
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadSettings();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadSettings]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);

    try {
      const data = await updateSettings(form);
      setForm({
        ownerName: data.settings.ownerName,
        ownerAvailability: data.settings.ownerAvailability,
        callbackNote: data.settings.callbackNote,
        activePersonaId: data.settings.activePersonaId,
        languageMode: data.settings.languageMode,
      });
      setPresets(data.presets);
      setUpdatedAt(data.settings.updatedAt);
      setSaveMessage('Settings saved. New calls will immediately use this configuration.');
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setForm(DEFAULT_SETTINGS_SNAPSHOT.settings);
    setSaveMessage(null);
    setSaveError(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Assistant &amp; owner settings
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure the approved voice persona and grounded owner facts shared during calls.
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <Link href="/">
            <PhoneCall className="size-3.5" />
            Back to Call console
          </Link>
        </Button>
      </div>

      {loading && (
        <Card data-testid="settings-loading">
          <CardContent className="p-6 space-y-4">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-20 w-full" />
          </CardContent>
        </Card>
      )}

      {!loading && loadError && (
        <Card className="border-rose-200 bg-rose-50/60" data-testid="settings-load-error">
          <CardContent className="p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-rose-700" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-rose-950">Could not load settings</p>
                <p className="text-sm text-rose-800">{loadError}</p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void loadSettings()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {!loading && !loadError && (
        <form onSubmit={handleSave} className="space-y-5" data-testid="settings-form">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Receptionist persona</CardTitle>
              <CardDescription className="text-xs">
                Choose between CallSathi’s two owner-approved voice and speaking presets.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {presets.map((preset) => {
                const selected = form.activePersonaId === preset.id;
                return (
                  <label
                    key={preset.id}
                    className={cn(
                      'cursor-pointer rounded-xl border p-4 transition-colors',
                      selected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                        : 'border-border bg-background/60 hover:bg-secondary/40'
                    )}
                  >
                    <input
                      type="radio"
                      name="activePersonaId"
                      value={preset.id}
                      checked={selected}
                      onChange={() =>
                        setForm((prev) => ({ ...prev, activePersonaId: preset.id }))
                      }
                      className="sr-only"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {preset.displayName}
                      </span>
                      {selected && <Badge variant="success">Active</Badge>}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {PRESET_DESCRIPTIONS[preset.id] || 'Approved CallSathi persona preset.'}
                    </p>
                  </label>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Language &amp; tone consistency</CardTitle>
              <CardDescription className="text-xs">
                Prevent unwanted mid-call language flips when callers mix English phrases like &ldquo;what is 2+2&rdquo;.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-2.5">
              {LANGUAGE_MODES.map((mode) => {
                const selected = (form.languageMode ?? 'hinglish_unless_requested') === mode.value;
                return (
                  <label
                    key={mode.value}
                    className={cn(
                      'cursor-pointer rounded-xl border px-4 py-3 transition-colors',
                      selected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                        : 'border-border bg-background/60 hover:bg-secondary/40'
                    )}
                  >
                    <input
                      type="radio"
                      name="languageMode"
                      value={mode.value}
                      checked={selected}
                      onChange={() =>
                        setForm((prev) => ({ ...prev, languageMode: mode.value }))
                      }
                      className="sr-only"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">{mode.label}</span>
                      {selected && <Badge variant="success">Selected</Badge>}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {mode.description}
                    </p>
                  </label>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Configured owner information</CardTitle>
              <CardDescription className="text-xs">
                CallSathi only shares details written here. Empty fields are treated as unconfigured so
                nothing is invented on a call.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="ownerName" className="text-sm font-medium text-foreground">
                    Owner name <span className="text-xs font-normal text-muted-foreground">(optional)</span>
                  </label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {form.ownerName.length}/60
                  </span>
                </div>
                <input
                  id="ownerName"
                  name="ownerName"
                  type="text"
                  maxLength={60}
                  value={form.ownerName}
                  onChange={(e) => setForm((prev) => ({ ...prev, ownerName: e.target.value }))}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="ownerAvailability" className="text-sm font-medium text-foreground">
                    Availability status <span className="text-xs font-normal text-muted-foreground">(optional)</span>
                  </label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {form.ownerAvailability.length}/240
                  </span>
                </div>
                <textarea
                  id="ownerAvailability"
                  name="ownerAvailability"
                  rows={2}
                  maxLength={240}
                  value={form.ownerAvailability}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, ownerAvailability: e.target.value }))
                  }
                  placeholder="e.g. In meetings until 6:00 PM today"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="callbackNote" className="text-sm font-medium text-foreground">
                    Callback &amp; message guidance <span className="text-xs font-normal text-muted-foreground">(optional)</span>
                  </label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {form.callbackNote.length}/240
                  </span>
                </div>
                <textarea
                  id="callbackNote"
                  name="callbackNote"
                  rows={2}
                  maxLength={240}
                  value={form.callbackNote}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, callbackNote: e.target.value }))
                  }
                  placeholder="e.g. Ask callers to leave their phone number; owner checks messages every evening."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Browser microphone &amp; audio processing</CardTitle>
              <CardDescription className="text-xs">
                Select which connected microphone is used and configure noise/echo filtering on this device.
                Changes apply immediately before your next call.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <MicrophoneSetupControls
                selectedDeviceId={mic.selectedDeviceId}
                availableDevices={mic.availableDevices}
                devicesHaveLabels={mic.devicesHaveLabels}
                audioSettings={mic.audioSettings}
                deviceNotice={mic.deviceNotice}
                isRefreshingDevices={mic.isRefreshingDevices}
                layout="expanded"
                onSelectDevice={mic.selectDevice}
                onUpdateAudioSettings={mic.updateAudioSettings}
                onRefreshDevices={mic.refreshDevices}
                onUnlockDevices={mic.unlockDeviceLabels}
              />
            </CardContent>
          </Card>

          {saveMessage && (
            <div
              data-testid="settings-save-success"
              className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"
              role="status"
            >
              <CheckCircle2 className="size-4 shrink-0 text-emerald-700" />
              <span>{saveMessage}</span>
            </div>
          )}

          {saveError && (
            <div
              data-testid="settings-save-error"
              className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-950"
              role="alert"
            >
              <AlertCircle className="size-4 shrink-0 text-rose-700" />
              <span>{saveError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              {updatedAt
                ? `Last updated ${new Date(updatedAt).toLocaleString()}`
                : 'Using default configuration'}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetDefaults}
                disabled={saving}
              >
                <RotateCcw className="size-3.5" />
                Reset form
              </Button>
              <Button type="submit" size="sm" disabled={saving} data-testid="btn-save-settings">
                {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                {saving ? 'Saving…' : 'Save settings'}
              </Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
