'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PcmConversionManager } from '@/services/pcm-conversion';
import { PcmPlayback } from '@/services/pcm-playback';
import { getApiBaseUrl } from '@/api/health';
import { Draft } from '@/api/clinic';
export interface ClinicVoiceEvent {
    type: string;
    message?: string;
    code?: string;
    text?: string;
    draft?: Draft;
    requestDraft?: { version: number; patientId: string; appointmentId: string; category: string; summary: string; desiredResolution: string; amount?: number };
    request?: import('@/api/clinic').ClinicRequest;
    token?: string;
    submissionKey?: string;
    action?: string;
    streamId?: string;
    phrase?: string;
    appointment?: import('@/api/clinic').Appointment;
    slots?: import('@/api/clinic').Slot[];
    step?: 'patient' | 'visit' | 'time' | 'review';
    review?: boolean;
    signIn?: boolean;
    immediateHelp?: boolean;
    speechId?: string;
    reviewToken?: string;
    audible?: boolean;
    ending?: boolean;
    failed?: boolean;
}
/** Optional audio lifetime: the booking draft belongs to the booking controller, never this hook. */
export function useClinicVoice(onEvent: (e: ClinicVoiceEvent) => void, recover: () => void) {
    const [state, setState] = useState('idle');
    const [error, setError] = useState('');
    const [muted, setMuted] = useState(false);
    const [hasReplay, setHasReplay] = useState(false);
    const lastAssistantPcm = useRef<ArrayBuffer[]>([]);
    const lastAssistantBytes = useRef(0);
    const levelListeners = useRef<Set<(level: number) => void>>(new Set());
    const lastLevelAt = useRef(0);
    const emitLevel = useCallback((value: number) => {
        for (const listener of levelListeners.current) {
            try {
                listener(value);
            }
            catch { }
        }
    }, []);
    const subscribeLevel = useCallback((listener: (level: number) => void) => {
        levelListeners.current.add(listener);
        return () => {
            levelListeners.current.delete(listener);
        };
    }, []);
    const owned = useRef<{
        socket: WebSocket;
        capture: PcmConversionManager;
        playback: PcmPlayback;
        streamId: string;
        timer?: number;
        silentTimer?: number;
        muted: boolean;
        playing: boolean;
        speech?: { id: string; reviewToken?: string; ending: boolean; done: boolean; receivedAudio: boolean };
    } | null>(null);
    const event = useRef(onEvent);
    const recovery = useRef(recover);
    useEffect(() => { event.current = onEvent; recovery.current = recover; }, [onEvent, recover]);
    const clearReplay = useCallback(() => { lastAssistantPcm.current = []; lastAssistantBytes.current = 0; setHasReplay(false); }, []);
    const cleanup = useCallback(() => { const o = owned.current; owned.current = null; clearReplay(); if (!o)
        return; if (o.timer)
        window.clearTimeout(o.timer); if (o.silentTimer)
        window.clearTimeout(o.silentTimer); o.capture.destroy(); o.playback.destroy(); o.socket.close(); emitLevel(0); setState('idle'); setMuted(false); }, [clearReplay, emitLevel]);
    const stop = useCallback(() => { const o = owned.current; if (o?.socket.readyState === WebSocket.OPEN && o.streamId)
        o.socket.send(JSON.stringify({ type: 'audio.stop', streamId: o.streamId })); cleanup(); recovery.current(); }, [cleanup]);
    const finishSpeech = useCallback((o: NonNullable<typeof owned.current>) => {
        const speech = o.speech;
        if (owned.current !== o || o.playing || !speech?.done) return;
        o.speech = undefined;
        if (speech.reviewToken && speech.receivedAudio && o.socket.readyState === WebSocket.OPEN) {
            o.socket.send(JSON.stringify({ type: 'clinic.arm_confirmation', token: speech.reviewToken, speechId: speech.id }));
        }
        if (speech.ending) stop();
    }, [stop]);
    const start = useCallback((draft: Draft, guided = false, options: { conversational?: boolean; conversationMode?: 'appointment' | 'request'; requestDraft?: Record<string, unknown> } = {}) => {
        if (owned.current)
            return;
        setError('');
        setState('connecting');
        let playback: PcmPlayback;
        try {
            playback = new PcmPlayback({ onPlaybackChange: playing => {
                const current = owned.current;
                if (current?.playback !== playback) return;
                current.playing = playing;
                setState(playing ? 'speaking' : current.muted ? 'muted' : 'listening');
                if (!playing) finishSpeech(current);
            } });
        }
        catch {
            setError('Audio playback is unavailable. Continue by typing or clicking.');
            setState('idle');
            return;
        }
        const url = new URL(getApiBaseUrl());
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        url.pathname = '/ws/clinic';
        const socket = new WebSocket(url);
        socket.binaryType = 'arraybuffer';
        const fail = (message: string) => { if (owned.current?.socket !== socket) return; setError(message); cleanup(); recovery.current(); };
        const capture = new PcmConversionManager({ onStateChange: s => { if (s === 'active' && owned.current?.socket === socket && !owned.current.playing)
                setState('listening'); }, onStatisticsChange: () => { }, onError: e => { if (e)
                fail(e.message); }, onChunk: chunk => { const o = owned.current; if (!o || o.socket !== socket || o.muted || o.speech?.reviewToken || o.speech?.ending || socket.readyState !== WebSocket.OPEN || !o.streamId)
                return; if (socket.bufferedAmount > 65536) {
                fail('Voice connection is slow. Your booking draft is kept.');
                return;
            } socket.send(chunk.byteOffset === 0 && chunk.byteLength === chunk.buffer.byteLength ? (chunk.buffer as ArrayBuffer) : new Uint8Array(chunk).buffer); if (levelListeners.current.size > 0) {
                const now = performance.now();
                if (now - lastLevelAt.current >= 40) {
                    lastLevelAt.current = now;
                    const samples = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
                    let peak = 0;
                    for (let i = 0; i + 1 < samples.byteLength; i += 2)
                        peak = Math.max(peak, Math.abs(samples.getInt16(i, true)));
                    emitLevel(Math.min(1, Math.pow(peak / 6500, 0.72)));
                }
            } } });
        owned.current = { socket, capture, playback, streamId: '', muted: false, playing: false };
        owned.current.timer = window.setTimeout(() => fail('Voice did not connect. Continue by typing or retry.'), 25000);
        void playback.resume().catch(() => fail('Speaker permission unavailable. Continue by typing.'));
        socket.onmessage = ev => {
            if (owned.current?.socket !== socket)
                return;
            if (ev.data instanceof ArrayBuffer) {
                try {
                    if (guided && !options.conversational && !owned.current.speech) return;
                    if (owned.current.speech) owned.current.speech.receivedAudio = true;
                    if (owned.current.silentTimer) { window.clearTimeout(owned.current.silentTimer); owned.current.silentTimer = undefined; }
                    if (levelListeners.current.size > 0 && ev.data.byteLength >= 2) {
                        const now = performance.now();
                        if (now - lastLevelAt.current >= 36) {
                            lastLevelAt.current = now;
                            const samples = new DataView(ev.data);
                            let peak = 0;
                            for (let i = 0; i + 1 < samples.byteLength; i += 4)
                                peak = Math.max(peak, Math.abs(samples.getInt16(i, true)));
                            emitLevel(Math.min(1, Math.pow(peak / 8000, 0.7)));
                        }
                    }
                    // Bounded ephemeral in-memory replay buffer (4 MiB max), cleared on speech start/interrupt/end/unmount.
                    if (lastAssistantBytes.current + ev.data.byteLength <= 4 * 1024 * 1024) {
                        lastAssistantPcm.current.push(ev.data.slice(0));
                        lastAssistantBytes.current += ev.data.byteLength;
                    }
                    playback.enqueue(ev.data);
                }
                catch (err) {
                    fail(err instanceof Error ? err.message : 'Voice playback failed. Continue by typing.');
                }
                return;
            }
            let msg: ClinicVoiceEvent & {
                protocolVersion?: number;
            };
            try {
                msg = JSON.parse(String(ev.data));
            }
            catch {
                fail('Voice response was invalid. Your form is kept.');
                return;
            }
            if (msg.type === 'session.ready') {
                socket.send(JSON.stringify({ type: 'audio.start', mode: 'clinic', guided, ...options, draftId: draft.id, consent: true, format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', byteOrder: 'little-endian', samplesPerChunk: 320 } }));
            }
            else if (msg.type === 'audio.ready') {
                if (owned.current.timer)
                    window.clearTimeout(owned.current.timer);
                owned.current.streamId = msg.streamId!;
                setState('requesting');
                void capture.start().catch(e => fail(e instanceof Error ? e.message : 'Microphone unavailable.'));
                owned.current.silentTimer = window.setTimeout(() => { if (owned.current) {
                    setError('If voice is silent, retry or continue by typing. Your choices are kept.');
                } }, 20000);
            }
            else if (msg.type === 'clinic.speech_start' && msg.speechId) {
                const o = owned.current;
                o.speech = undefined;
                playback.clear();
                clearReplay();
                o.speech = { id: msg.speechId, reviewToken: msg.reviewToken, ending: Boolean(msg.ending), done: false, receivedAudio: false };
                setState('thinking');
                setError('');
            }
            else if (msg.type === 'clinic.speech_done') {
                const o = owned.current;
                if (!o.speech || o.speech.id !== msg.speechId) return;
                if (msg.audible) {
                    o.speech.done = true;
                    if (lastAssistantPcm.current.length > 0) setHasReplay(true);
                    finishSpeech(o);
                } else {
                    o.speech = undefined;
                    playback.clear();
                    clearReplay();
                    if (msg.ending) stop();
                    else if (msg.failed) setError('Gemini audio did not play. Read the reply on screen or retry voice.');
                }
            }
            else if (msg.type === 'audio.interrupted') {
                owned.current.speech = undefined;
                playback.clear();
                clearReplay();
                setState(owned.current.muted ? 'muted' : 'listening');
            }
            else if (msg.type === 'clinic.error')
                fail(msg.message || 'Voice unavailable. Continue by typing.');
            else if (msg.type === 'clinic.ended') {
                cleanup();
                recovery.current();
            }
            else if (msg.type === 'clinic.syncing') { playback.clear(); setState('connecting'); }
            else if (msg.type === 'clinic.synced')
                setState(owned.current.muted ? 'muted' : 'listening');
            else {
                if (msg.type === 'clinic.heard') { setError(''); if (!owned.current.playing) setState('listening'); }
                if (msg.type === 'clinic.working') setState('thinking');
                if (msg.type === 'clinic.turn_complete' && !owned.current.playing) {
                    if (lastAssistantPcm.current.length > 0) setHasReplay(true);
                    setState(owned.current.muted ? 'muted' : 'listening');
                }
                if (owned.current.silentTimer && ['clinic.heard', 'clinic.assistant'].includes(msg.type)) {
                    window.clearTimeout(owned.current.silentTimer);
                    owned.current.silentTimer = undefined;
                }
                event.current(msg);
            }
        };
        socket.onerror = () => fail('Voice connection failed. Continue by typing; your choices are kept.');
        socket.onclose = () => { if (owned.current?.socket === socket)
            fail('Voice disconnected. Retry voice or continue by typing.'); };
    }, [cleanup, clearReplay, emitLevel, finishSpeech, stop]);
    const repeatLast = useCallback(() => {
        const o = owned.current;
        if (!o || !lastAssistantPcm.current.length) return;
        o.playback.clear();
        for (const chunk of lastAssistantPcm.current) {
            o.playback.enqueue(chunk.slice(0));
        }
    }, []);
    const mute = useCallback(() => { const o = owned.current; if (!o)
        return; o.muted = !o.muted; if (o.muted) emitLevel(0); setMuted(o.muted); setState(o.muted ? 'muted' : 'listening'); }, [emitLevel]);
    const sendControl = useCallback((type: string, extra: Record<string, unknown> = {}) => { const o = owned.current; if (o?.socket.readyState === WebSocket.OPEN)
        o.socket.send(JSON.stringify({ type, ...extra })); }, []);
    const sync = useCallback((requestDraft?: Record<string, unknown>) => { const o = owned.current; if (o) { o.speech = undefined; o.playback.clear(); } sendControl('clinic.sync', requestDraft ? { requestDraft } : {}); }, [sendControl]);
    const reviewSpoken = useCallback((token: string) => sendControl('clinic.review', { token }), [sendControl]);
    const disarm = useCallback(() => { const o = owned.current; if (o) { o.speech = undefined; o.playback.clear(); } sendControl('clinic.disarm'); }, [sendControl]);
    const sendText = useCallback((text: string) => {
        const o = owned.current;
        if (!o?.streamId || o.socket.readyState !== WebSocket.OPEN) return false;
        o.socket.send(JSON.stringify({ type: 'clinic.text', text }));
        return true;
    }, []);
    useEffect(() => { const onHide = () => cleanup(); window.addEventListener('pagehide', onHide); return () => { window.removeEventListener('pagehide', onHide); cleanup(); }; }, [cleanup]);
    return useMemo(() => ({ state, error, muted, hasReplay, repeatLast, subscribeLevel, start, stop, mute, sendText, sync, reviewSpoken, disarm }), [state, error, muted, hasReplay, repeatLast, subscribeLevel, start, stop, mute, sendText, sync, reviewSpoken, disarm]);
}
