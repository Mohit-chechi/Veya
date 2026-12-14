'use client';

import { useEffect, useRef, useState } from 'react';
import { AudioLines, CalendarDays, Check, Copy, Mic, MicOff, Send, PhoneOff, ShieldCheck, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { type Draft, formatDate, formatTime } from '@/api/clinic';

export type ConversationLine = { who: 'patient' | 'assistant'; text: string };

export function CopyBookingChat({ lines }: { lines: ConversationLine[] }) {
    const [copied, setCopied] = useState(false);
    const [manualText, setManualText] = useState('');
    const manual = useRef<HTMLTextAreaElement>(null);
    useEffect(() => {
        if (manualText) { manual.current?.focus(); manual.current?.select(); }
    }, [manualText]);

    async function copyChat() {
        const transcript = lines.map(line => `${line.who === 'patient' ? 'You' : 'Veya'}: ${line.text}`).join('\n\n');
        if (!transcript) return;
        setCopied(false);
        try {
            if (navigator.clipboard) {
                await navigator.clipboard.writeText(transcript);
                setManualText('');
                setCopied(true);
                return;
            }
        } catch { /* Clipboard permissions can require a manual copy. */ }
        setManualText(transcript);
        manual.current?.focus();
        manual.current?.select();
    }

    return <div className="veya-copy-chat">
        <button type="button" className="btn outline small" onClick={() => void copyChat()} disabled={!lines.length}>{copied ? <Check size={15}/> : <Copy size={15}/>} Copy chat</button>
        {copied && <span role="status" className="veya-copy-status">Copied</span>}
        {manualText && <div className="veya-copy-fallback"><p role="status">Copy the selected chat text below.</p><textarea ref={manual} aria-label="Chat text to copy" rows={6} readOnly value={manualText}/><button type="button" className="btn outline small" onClick={() => setManualText('')}>Close</button></div>}
    </div>;
}

export function BookingAssistant({ lines, state, muted, error, typed, onType, onSend, onVoice, onMute, draft, doctorName, mode = 'appointment', subscribeLevel, busy = false }: {
    lines: ConversationLine[]; state: string; muted: boolean; error: string; typed: string;
    onType: (value: string) => void; onSend: () => void; onVoice: () => void; onMute: () => void;
    draft?: Draft; doctorName?: string; mode?: 'appointment' | 'request'; busy?: boolean;
    subscribeLevel?: (listener: (level: number) => void) => () => void;
}) {
    const history = useRef<HTMLDivElement>(null);
    const orb = useRef<HTMLDivElement>(null);
    useEffect(() => { if (history.current) history.current.scrollTop = history.current.scrollHeight; }, [lines]);
    useEffect(() => subscribeLevel?.(level => orb.current?.style.setProperty('--voice-level', String(level))), [subscribeLevel]);
    const active = state !== 'idle';
    const status = muted ? 'Microphone paused' : state === 'speaking' ? 'Veya is speaking' : state === 'thinking' || busy ? mode === 'appointment' ? 'Checking your appointment' : 'Preparing your request' : ['connecting', 'requesting'].includes(state) ? 'Connecting your voice' : active ? 'I’m listening' : 'Ready when you are';
    const examples = mode === 'appointment' ? ['Book tomorrow after 5', 'Which doctor should I choose?', 'Skip the note'] : ['I’m unhappy with the service', 'I have a billing question', 'Skip the visit reference'];
    return <section className="assistant-panel veya-voice-panel conversation-studio" aria-label={mode === 'appointment' ? 'Veya appointment assistant' : 'Veya service support assistant'} data-state={muted ? 'muted' : state}>
        <nav className="conversation-modes" aria-label="Assistant conversations"><Link href="/assistant" aria-current={mode === 'appointment' ? 'page' : undefined}><CalendarDays size={16}/> Appointment</Link><Link href="/help" aria-current={mode === 'request' ? 'page' : undefined}><MessageSquare size={16}/> Service & tickets</Link></nav>
        <div className="veya-voice-heading"><span><AudioLines size={19}/> Veya</span><span className="veya-voice-state"><i/>{active ? 'Voice connected' : 'Voice assistant'}</span></div>
        <div ref={orb} className="conversation-orb" aria-hidden="true"><div className="orb-halo"/><div className="orb-core"><i/><i/><i/></div><div className="orb-orbit"/></div>
        <div className="conversation-status"><h2 role="status">{status}</h2><p>{mode === 'appointment' ? 'Your visit. Your pace. Just tell me what works.' : 'Tell me what happened. I’ll help get it to the right team.'}</p></div>
        <div className="voice-controls"><button className={`btn ${active ? 'outline' : 'primary'}`} type="button" onClick={onVoice} disabled={['connecting', 'requesting'].includes(state)}>{active ? <PhoneOff size={17}/> : <Mic size={17}/>} {active ? 'End conversation' : error ? 'Retry voice' : 'Start talking'}</button>{active && <button className="btn outline" type="button" onClick={onMute} aria-pressed={muted}>{muted ? <MicOff size={17}/> : <Mic size={17}/>} {muted ? 'Resume mic' : 'Pause mic'}</button>}</div>
        {draft && <div className="conversation-memory" aria-label="Details collected"><span className={draft.patientId ? 'complete' : ''}>{draft.patientId && <Check size={12}/>} {draft.patientName || 'Patient'}</span><span className={draft.provenance.doctorId ? 'complete' : ''}>{draft.provenance.doctorId && <Check size={12}/>} {draft.provenance.doctorId ? doctorName : 'Doctor'}</span><span className={draft.slot ? 'complete' : ''}>{draft.slot && <Check size={12}/>} {draft.slot ? `${formatDate(draft.date, true)} · ${formatTime(draft.slot)}` : 'Date & time'}</span></div>}
        {!active && lines.length < 3 && <div className="conversation-examples">{examples.map(example => <button type="button" key={example} onClick={() => onType(example)}>{example}</button>)}</div>}
        <div className="veya-chat-toolbar"><span>Live conversation</span><CopyBookingChat lines={lines}/></div>
        <div className="veya-transcript" ref={history} aria-label="Current conversation" aria-busy={busy}>
            {lines.map((line, index) => <div key={index} className={`veya-turn ${line.who}`}><b>{line.who === 'assistant' ? 'Veya' : 'You'}</b><p>{line.text}</p></div>)}
        </div>
        {error && <p className="voice-error" role="alert">{error}</p>}
        <form className="assistant-type" onSubmit={event => { event.preventDefault(); onSend(); }}><input aria-label="Type to Veya" placeholder="Or type anything here…" value={typed} onChange={event => onType(event.target.value)}/><button aria-label="Send typed message" disabled={!typed.trim() || busy}><Send size={17}/></button></form>
{!active && mode === 'appointment' && <p className="conversation-privacy">Voice uses the conversational AI. Typed-only mode uses basic booking intake.</p>}
        <p className="conversation-privacy"><ShieldCheck size={14}/> Audio isn’t saved. Optional questions can be skipped.</p>
    </section>;
}
