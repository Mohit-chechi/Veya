'use client';

import React, { useEffect, useRef } from 'react';

interface InputMeterProps {
  subscribeLevel: (listener: (level: number) => void) => () => void;
  sampleRate: number | null;
}

/**
 * Isolated microphone meter bar driven directly through refs so 22 Hz audio metering
 * animates smoothly via GPU transforms without causing React rerenders.
 */
export const InputMeter: React.FC<InputMeterProps> = React.memo(
  ({ subscribeLevel, sampleRate }) => {
    const trackRef = useRef<HTMLDivElement | null>(null);
    const fillRef = useRef<HTMLDivElement | null>(null);
    const valueRef = useRef<HTMLSpanElement | null>(null);

    useEffect(() => {
      return subscribeLevel((level) => {
        const clamped = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
        const pct = Math.round(clamped * 100);

        if (fillRef.current) {
          fillRef.current.style.transform = `scaleX(${clamped})`;
        }
        if (valueRef.current) {
          valueRef.current.textContent = `${pct}%`;
        }
        if (trackRef.current) {
          trackRef.current.setAttribute('aria-valuenow', String(pct));
        }
      });
    }, [subscribeLevel]);

    return (
      <div className="meter-wrapper space-y-2 rounded-xl border border-border bg-secondary/40 p-3.5">
        <div className="meter-label-row flex items-center justify-between gap-2 text-sm">
          <span className="meter-label text-muted-foreground font-medium">Relative input level</span>
          <span
            ref={valueRef}
            className="meter-value min-w-[3.5rem] text-right font-mono text-sm font-semibold text-foreground tabular-nums"
            aria-live="off"
          >
            0%
          </span>
        </div>

        <div
          ref={trackRef}
          className="meter-track relative h-2.5 w-full overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-valuenow={0}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Relative microphone input level"
        >
          <div
            ref={fillRef}
            className="meter-fill h-full w-full origin-left rounded-full bg-primary will-change-transform"
            style={{ transform: 'scaleX(0)' }}
          />
        </div>

        <p className="meter-disclaimer text-xs leading-relaxed text-muted-foreground">
          Relative input level indicator (not calibrated decibels, speech detection, or speech recognition).
          {sampleRate && (
            <span className="sample-rate-tag font-mono text-foreground/80">
              {' '}
              · AudioContext: {sampleRate} Hz
            </span>
          )}
        </p>
      </div>
    );
  }
);
InputMeter.displayName = 'InputMeter';
