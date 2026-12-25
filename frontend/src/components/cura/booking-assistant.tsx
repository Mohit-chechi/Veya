'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Check,
  Copy,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  PhoneOff,
  ShieldCheck,
  MessageSquare,
} from 'lucide-react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { VoiceOrb } from '@/components/ui/voice-orb';
import type { Draft } from '@/api/clinic';

export type ConversationLine = { who: 'patient' | 'assistant'; text: string };

export function CopyBookingChat({ lines }: { lines: ConversationLine[] }) {
  const [copied, setCopied] = useState(false);
  const [manualText, setManualText] = useState('');
  const manual = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (manualText) {
      manual.current?.focus();
      manual.current?.select();
    }
  }, [manualText]);

  async function copyChat() {
    const transcript = lines
      .map(line => `${line.who === 'patient' ? 'You' : 'Veya'}: ${line.text}`)
      .join('\n\n');
    if (!transcript) return;
    setCopied(false);
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(transcript);
        setManualText('');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
        return;
      }
    } catch {
      /* Clipboard permissions can require a manual copy. */
    }
    setManualText(transcript);
    manual.current?.focus();
    manual.current?.select();
  }

  return (
    <div className="veya-copy-chat">
      <button
        type="button"
        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[#2F2D29] px-2.5 text-[11px] font-medium text-[#C8C5BE] transition hover:bg-white/10 hover:text-white disabled:opacity-40"
        onClick={() => void copyChat()}
        disabled={!lines.length}
      >
        {copied ? <Check size={12} /> : <Copy size={12} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
      {manualText && (
        <div className="veya-copy-fallback">
          <p role="status">Copy the selected chat text below.</p>
          <textarea ref={manual} aria-label="Chat text to copy" rows={5} readOnly value={manualText} />
          <button type="button" className="btn outline small" onClick={() => setManualText('')}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}

export interface BookingConfirmSummary {
  patientName: string;
  doctorName: string;
  visitLabel: string;
  dateLabel: string;
  timeLabel: string;
  fee: number;
  noteShared: boolean;
  version: number;
  busy: boolean;
  onApprove: () => void;
  onEdit: () => void;
}

export function BookingAssistant({
  lines,
  state,
  muted,
  error,
  typed,
  onType,
  onSend,
  onVoice,
  onMute,
  mode = 'appointment',
  subscribeLevel,
  busy = false,
  hasReplay = false,
  onRepeat,
  confirmSummary,
}: {
  lines: ConversationLine[];
  state: string;
  muted: boolean;
  error: string;
  typed: string;
  onType: (value: string) => void;
  onSend: () => void;
  onVoice: () => void;
  onMute: () => void;
  draft?: Draft;
  doctorName?: string;
  mode?: 'appointment' | 'request';
  busy?: boolean;
  subscribeLevel?: (listener: (level: number) => void) => () => void;
  hasReplay?: boolean;
  onRepeat?: () => void;
  confirmSummary?: BookingConfirmSummary;
}) {
  const history = useRef<HTMLDivElement>(null);
  const approveRef = useRef<HTMLButtonElement>(null);
  const [language, setLanguage] = useState<'Hinglish' | 'English'>('Hinglish');

  useEffect(() => {
    if (history.current) {
      history.current.scrollTop = history.current.scrollHeight;
    }
  }, [lines]);

  // Rule 4 (5-rule booking safety): move keyboard focus directly to Approve when review dialog opens.
  const confirmActive = Boolean(confirmSummary);
  const confirmVersion = confirmSummary?.version;
  useEffect(() => {
    if (confirmActive) {
      approveRef.current?.focus();
    }
  }, [confirmActive, confirmVersion]);

  const active = state !== 'idle';
  const status = muted
    ? 'Microphone paused'
    : state === 'speaking'
    ? 'Veya bol rahi hai'
    : state === 'thinking' || busy
    ? mode === 'appointment'
      ? 'Check kar rahi hoon…'
      : 'Preparing your request…'
    : ['connecting', 'requesting'].includes(state)
    ? 'Connecting…'
    : active
    ? 'Sun rahi hoon…'
    : 'Ready to talk';

  const examples =
    mode === 'appointment'
      ? ['Tomorrow after 5 pm', 'Which doctor fits best?']
      : ['Billing question', 'Service feedback'];

  return (
    <section
      className="assistant-panel veya-voice-panel conversation-studio"
      aria-label={mode === 'appointment' ? 'Veya appointment assistant' : 'Veya service support assistant'}
      data-state={muted ? 'muted' : state}
    >
      {/* 1. Compact header row: mode switcher + live status dot */}
      <div className="conversation-header">
        <nav className="conversation-modes" aria-label="Assistant conversations">
          <Link href="/assistant" aria-current={mode === 'appointment' ? 'page' : undefined}>
            <CalendarDays size={14} /> Appointment
          </Link>
          <Link href="/help" aria-current={mode === 'request' ? 'page' : undefined}>
            <MessageSquare size={14} /> Support
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full border border-white/15 bg-white/5 p-0.5 text-[11px]" role="group" aria-label="Preferred language">
            {(['Hinglish', 'English'] as const).map(lang => (
              <button
                key={lang}
                type="button"
                aria-pressed={language === lang}
                onClick={() => {
                  setLanguage(lang);
                  if (active) {
                    onType(lang === 'English' ? 'Please speak in English.' : 'Please speak in everyday Hinglish.');
                  }
                }}
                className={`rounded-full px-2 py-0.5 font-medium transition ${
                  language === lang ? 'bg-[#2563EB] text-white' : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
          <span className="veya-voice-state">
            <i aria-hidden="true" />
            {confirmSummary ? 'Confirming' : active ? (muted ? 'Muted' : 'Live') : 'Ready'}
          </span>
        </div>
      </div>

      {/* 2. Fixed centerpiece: reactive Voice Orb + single status + primary control */}
      <div className="conversation-stage">
        <VoiceOrb
          variant={mode === 'request' ? 'iris' : 'amber'}
          size={156}
          state={state}
          muted={muted}
          ambient
          subscribeLevel={subscribeLevel}
        />
        <h2 role="status" aria-live="polite" className="conversation-stage-status">
          {status}
        </h2>
        <div className="voice-controls">
          <button
            className={`btn ${active ? 'outline' : 'primary'}`}
            type="button"
            onClick={onVoice}
            disabled={['connecting', 'requesting'].includes(state)}
          >
            {active ? <PhoneOff size={15} /> : <Mic size={15} />}
            {active ? 'End call' : error ? 'Retry voice' : 'Start talking'}
          </button>
          {active && (
            <button
              className="btn outline"
              type="button"
              onClick={onMute}
              aria-pressed={muted}
              aria-label={muted ? 'Resume mic' : 'Pause mic'}
            >
              {muted ? <MicOff size={15} /> : <Mic size={15} />}
              {muted ? 'Unmute' : 'Mute'}
            </button>
          )}
          {active && hasReplay && onRepeat && (
            <button
              className="btn outline"
              type="button"
              onClick={onRepeat}
              aria-label="Repeat Veya's last reply"
            >
              <RotateCcw size={15} />
              Repeat
            </button>
          )}
        </div>

        {/* Inline 5-Rule Authoritative Confirmation Gate */}
        <AnimatePresence>
          {confirmSummary && (
            <motion.div
              role="dialog"
              aria-modal="false"
              aria-live="polite"
              aria-label="Confirm appointment details"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.16 }}
              className="mt-4 w-full rounded-2xl border border-[#60A5FA]/50 bg-[#111B2E] p-4 text-left text-xs text-[#E2E8F0] shadow-lg"
            >
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#93C5FD]">
                Server review · Draft v{confirmSummary.version}
              </p>
              <dl className="mt-2 space-y-1 tabular-nums">
                <div className="flex justify-between gap-2"><dt className="text-[#94A3B8]">Patient</dt><dd className="font-semibold text-white">{confirmSummary.patientName}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-[#94A3B8]">Doctor</dt><dd className="font-semibold text-white">{confirmSummary.doctorName}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-[#94A3B8]">Visit</dt><dd>{confirmSummary.visitLabel}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-[#94A3B8]">When</dt><dd>{confirmSummary.dateLabel} · {confirmSummary.timeLabel} IST</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-[#94A3B8]">Fee</dt><dd className="font-bold text-white">₹{confirmSummary.fee}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-[#94A3B8]">Note shared</dt><dd>{confirmSummary.noteShared ? 'Yes (approved)' : 'No'}</dd></div>
              </dl>
              <p className="mt-2 text-[11px] text-[#94A3B8]">
                Click Approve or say “yes, confirm” / “haan, confirm karo”. Bare “haan” never books.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  ref={approveRef}
                  type="button"
                  disabled={confirmSummary.busy}
                  onClick={confirmSummary.onApprove}
                  className="inline-flex h-9 flex-1 items-center justify-center rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {confirmSummary.busy ? 'Saving…' : 'Approve & Confirm'}
                </button>
                <button
                  type="button"
                  onClick={confirmSummary.onEdit}
                  className="inline-flex h-9 items-center justify-center rounded-full border border-white/20 px-4 text-xs font-semibold text-white hover:bg-white/10"
                >
                  Edit
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 3. Fixed-height scrollable transcript — NEVER pushes orb or input bar */}
      <div className="conversation-feed">
        <div className="veya-chat-toolbar">
          <span>Transcript</span>
          <CopyBookingChat lines={lines} />
        </div>

        <div
          className="veya-transcript"
          ref={history}
          aria-label="Current conversation"
          aria-busy={busy}
        >
          <AnimatePresence initial={false}>
            {lines.map((line, index) => (
              <motion.div
                key={`${index}-${line.who}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                className={`veya-turn ${line.who}`}
              >
                <b>{line.who === 'assistant' ? 'Veya' : 'You'}</b>
                <p>{line.text}</p>
              </motion.div>
            ))}
          </AnimatePresence>

          {/* Suggestions live INSIDE the fixed scroll feed so nothing jumps when talking starts */}
          {!active && lines.length <= 1 && (
            <div className="conversation-examples">
              {examples.map(example => (
                <button type="button" key={example} onClick={() => onType(example)}>
                  {example}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. Pinned bottom input + error + bilingual privacy notice */}
      <div className="conversation-footer">
        {error && (
          <div className="voice-error" role="alert">
            {error}{' '}
            {mode === 'appointment' && (
              <Link
                href="/book?from=voice_error"
                style={{ color: 'var(--forest-mint)', textDecoration: 'underline', marginLeft: 4 }}
              >
                Switch to manual booking
              </Link>
            )}
          </div>
        )}

        <form
          className="assistant-type"
          onSubmit={event => {
            event.preventDefault();
            onSend();
          }}
        >
          <input
            aria-label="Type to Veya"
            placeholder="Or type here…"
            value={typed}
            onChange={event => onType(event.target.value)}
          />
          <button type="submit" aria-label="Send typed message" disabled={!typed.trim() || busy}>
            <Send size={16} />
          </button>
        </form>

        <p className="conversation-privacy">
          <ShieldCheck size={12} aria-hidden="true" />
          Hum aapki awaaz save nahi karte · Live voice via Google Gemini
        </p>
      </div>
    </section>
  );
}
