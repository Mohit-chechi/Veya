'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Check,
  Copy,
  Mic,
  MicOff,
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
}) {
  const history = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (history.current) {
      history.current.scrollTop = history.current.scrollHeight;
    }
  }, [lines]);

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
        <span className="veya-voice-state">
          <i aria-hidden="true" />
          {active ? (muted ? 'Muted' : 'Live') : 'Ready'}
        </span>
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
        </div>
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
