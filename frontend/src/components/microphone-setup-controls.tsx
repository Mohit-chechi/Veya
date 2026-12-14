'use client';

import React, { useState } from 'react';
import { Mic, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AudioProcessingSettings } from '@/services/audio-constraints';
import type { AudioInputDeviceInfo } from '@/services/microphone';
import { cn } from '@/lib/utils';

interface MicrophoneSetupControlsProps {
  selectedDeviceId: string | null;
  availableDevices: AudioInputDeviceInfo[];
  devicesHaveLabels: boolean;
  audioSettings: AudioProcessingSettings;
  deviceNotice: string | null;
  isRefreshingDevices: boolean;
  disabled?: boolean;
  /** 'compact' keeps Audio settings toggles behind a toggle button (Call stage); 'expanded' shows toggles inline (Settings page). */
  layout?: 'compact' | 'expanded';
  onSelectDevice: (deviceId: string) => Promise<void>;
  onUpdateAudioSettings: (patch: Partial<AudioProcessingSettings>) => void;
  onRefreshDevices: () => Promise<void>;
  onUnlockDevices: () => Promise<void>;
}

const PROCESSING_OPTIONS: ReadonlyArray<{
  key: keyof AudioProcessingSettings;
  label: string;
}> = [
  { key: 'echoCancellation', label: 'Echo cancellation' },
  { key: 'noiseSuppression', label: 'Noise suppression' },
  { key: 'autoGainControl', label: 'Auto gain control' },
];

export const MicrophoneSetupControls: React.FC<MicrophoneSetupControlsProps> = ({
  selectedDeviceId,
  availableDevices,
  devicesHaveLabels,
  audioSettings,
  deviceNotice,
  isRefreshingDevices,
  disabled = false,
  layout = 'compact',
  onSelectDevice,
  onUpdateAudioSettings,
  onRefreshDevices,
  onUnlockDevices,
}) => {
  const [showToggles, setShowToggles] = useState(layout === 'expanded');
  const togglesVisible = layout === 'expanded' || showToggles;

  return (
    <div
      className={cn(
        'space-y-3',
        layout === 'compact' && 'rounded-xl border border-border bg-secondary/25 px-4 py-3'
      )}
      data-testid="precall-mic-config"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-1.5 sm:flex-row sm:items-center min-w-0">
          <label
            htmlFor="call-mic-select"
            className="text-xs font-medium text-foreground shrink-0 flex items-center gap-1.5"
          >
            <Mic className="size-3.5 text-muted-foreground" />
            <span>Microphone</span>
          </label>

          <div className="flex flex-1 items-center gap-1.5 min-w-0">
            <select
              id="call-mic-select"
              data-testid="call-mic-select"
              value={selectedDeviceId || ''}
              onChange={(e) => void onSelectDevice(e.target.value)}
              disabled={disabled}
              className="h-8 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <option value="">
                {availableDevices.length > 0
                  ? 'System default (present microphone)'
                  : 'Default system microphone'}
              </option>
              {availableDevices.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label}
                </option>
              ))}
            </select>

            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-8 shrink-0 bg-card"
              onClick={() => void onRefreshDevices()}
              disabled={disabled || isRefreshingDevices}
              aria-label="Refresh connected microphones"
              title="Refresh connected microphones"
            >
              <RefreshCw className={cn('size-3.5', isRefreshingDevices && 'animate-spin')} />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!devicesHaveLabels && availableDevices.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs bg-card"
              onClick={() => void onUnlockDevices()}
              disabled={disabled}
              data-testid="btn-unlock-mic-labels"
            >
              Detect mic names
            </Button>
          )}

          {layout === 'compact' && (
            <Button
              type="button"
              variant={showToggles ? 'secondary' : 'outline'}
              size="sm"
              className="h-8 px-2.5 text-xs bg-card"
              onClick={() => setShowToggles((prev) => !prev)}
              aria-expanded={showToggles}
              data-testid="btn-audio-settings-toggle"
            >
              <SlidersHorizontal className="size-3.5" />
              Audio settings
            </Button>
          )}
        </div>
      </div>

      {deviceNotice && (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
          {deviceNotice}
        </p>
      )}

      {togglesVisible && (
        <div
          className={cn(
            'grid grid-cols-1 gap-2 text-xs sm:grid-cols-3',
            layout === 'compact' && 'border-t border-border/70 pt-2.5'
          )}
          data-testid="precall-audio-settings-panel"
        >
          {PROCESSING_OPTIONS.map((opt) => (
            <label
              key={opt.key}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 cursor-pointer"
            >
              <span className="font-medium text-foreground">{opt.label}</span>
              <input
                type="checkbox"
                checked={audioSettings[opt.key]}
                disabled={disabled}
                onChange={(e) => onUpdateAudioSettings({ [opt.key]: e.target.checked })}
                className="size-4 accent-primary"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
};
