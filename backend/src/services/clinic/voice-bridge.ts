import { IncomingMessage } from 'node:http';
import { randomUUID } from 'node:crypto';
import { WebSocket, RawData } from 'ws';
import { z } from 'zod';
import { type LiveServerMessage } from '@google/genai';
import { getActivePersona } from '../../config/assistant-persona';
import { ClinicAuth, clinicAuth } from './auth';
import { ClinicService, clinicService } from './clinic-service';
import { Actor, ClinicError } from './types';
import { immediateHelpWords } from './intake-helpers';
import { logger } from '../../utils/logger';
import { OpenLiveSessionOptions, LiveSessionHandle, openGeminiLiveSession } from '../ai/gemini-live.service';
import {
    APPOINTMENT_CONVERSATION_TOOLS,
    REQUEST_CONVERSATION_TOOLS,
    ClinicConversation,
    conversationInstruction,
    type ConversationMode,
} from './conversation';

interface VoiceSocket extends WebSocket {
    clinicVoice?: ClinicConnection;
}

interface ClinicConnection {
    actor: Actor;
    request: IncomingMessage;
    draftId: string;
    revision: number;
    session?: LiveSessionHandle;
    controller: AbortController;
    streamId: string;
    chunks: number;
    bytes: number;
    partial: boolean;
    closed: boolean;
    ready: boolean;
    heard: string;
    lastHeard: string;
    said: string;
    generation: number;
    controlTimes: number[];
    audioTimes: number[];
    timer?: NodeJS.Timeout;
    idleTimer?: NodeJS.Timeout;
    pending: Promise<void>;
    conversationMode: ConversationMode;
    conversation?: ClinicConversation;
    naturalSpeech?: {
        id: string;
        token: string;
        requested: boolean;
        audio: boolean;
        done: boolean;
        cancelled: boolean;
        ending?: boolean;
        timer?: NodeJS.Timeout;
    };
    toolHeard?: string;
    emergencyDetected?: boolean;
    inputRevision?: number;
}

/** Clinic voice bridge: conversational mode only. Owns no recorders, transcript collectors, call stores or summaries. */
export class ClinicVoiceBridge {
    constructor(
        public service: ClinicService = clinicService,
        public auth: ClinicAuth = clinicAuth,
        public open: (o: OpenLiveSessionOptions) => Promise<LiveSessionHandle> = openGeminiLiveSession,
        public idleTimeoutMs: number = 90_000
    ) {}

    async connect(ws: VoiceSocket, req: IncomingMessage) {
        const actor = await this.auth.resolve(req as Parameters<ClinicAuth['resolve']>[0]);
        if (!actor) {
            ws.close(1008, 'Clinic session required');
            return;
        }
        ws.clinicVoice = {
            actor,
            request: req,
            draftId: '',
            revision: 0,
            controller: new AbortController(),
            streamId: '',
            chunks: 0,
            bytes: 0,
            partial: false,
            closed: false,
            ready: false,
            heard: '',
            lastHeard: '',
            said: '',
            generation: 0,
            controlTimes: [],
            audioTimes: [],
            pending: Promise.resolve(),
            conversationMode: 'appointment',
        };
        this.send(ws, { type: 'session.ready', protocolVersion: 1, sessionId: randomUUID(), clinic: true });
    }

    private send(ws: WebSocket, value: unknown) {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(value));
    }

    private touchIdle(ws: VoiceSocket, c: ClinicConnection) {
        if (c.closed || this.idleTimeoutMs <= 0) return;
        if (c.idleTimer) clearTimeout(c.idleTimer);
        c.idleTimer = setTimeout(() => {
            if (c.closed) return;
            this.send(ws, {
                type: 'clinic.error',
                message: 'Voice paused after inactivity. Your booking choices are kept.',
            });
            void this.service.recordEvent(c.actor, 'voice_failed', c.draftId, 'idle_timeout').catch(() => {});
            void this.close(ws);
        }, this.idleTimeoutMs);
    }

    private async validActor(c: ClinicConnection) {
        const actor = await this.auth.resolve(c.request as Parameters<ClinicAuth['resolve']>[0]);
        if (!actor || actor.id !== c.actor.id || actor.kind !== c.actor.kind) {
            throw new ClinicError(
                401,
                'SESSION_CHANGED',
                'Identity changed. Retry voice with the verified account; your draft is kept.'
            );
        }
        return actor;
    }

    private async openProvider(ws: VoiceSocket, c: ClinicConnection) {
        await this.validActor(c);
        const draft = await this.service.draft(c.actor, c.draftId);
        c.revision = draft.version;
        c.heard = '';
        c.lastHeard = '';
        c.said = '';
        c.ready = false;
        const epoch = c.generation;
        const persona = getActivePersona();
        const session = await this.open({
            signal: c.controller.signal,
            persona,
            systemInstruction: await conversationInstruction(this.service, c.actor, c.draftId, c.conversationMode),
            functionDeclarations:
                c.conversationMode === 'request' ? REQUEST_CONVERSATION_TOOLS : APPOINTMENT_CONVERSATION_TOOLS,
            enableTranscription: true,
            onMessage: provider => {
                if (c.closed || c.generation !== epoch || !c.session) return;
                this.handleConversationMessage(ws, c, provider);
            },
            onError: () => {
                if (epoch !== c.generation || c.closed) return;
                this.send(ws, {
                    type: 'clinic.error',
                    message: 'Voice stopped. Your booking choices are kept. Continue by typing or retry voice.',
                });
                void this.service.recordEvent(c.actor, 'voice_failed', c.draftId, 'technical').catch(() => {});
                void this.close(ws);
            },
        });
        if (c.closed || c.generation !== epoch) {
            await session.close();
            return;
        }
        c.session = session;
        c.ready = true;
        session.sendTextTurn(
            c.conversationMode === 'request'
                ? 'Greet briefly and ask what happened. Read any existing request intake with clinic_context first; do not ask them to repeat it.'
                : 'Greet briefly. Read current details with clinic_context, then ask only for the next missing required choice. Let the patient give multiple details together.'
        );
    }

    private beginNaturalSpeech(ws: VoiceSocket, c: ClinicConnection, token: string, ending = false) {
        clearTimeout(c.naturalSpeech?.timer);
        const speech: NonNullable<ClinicConnection['naturalSpeech']> = {
            id: randomUUID(),
            token,
            requested: true,
            audio: false,
            done: false,
            cancelled: false,
            ending,
        };
        c.naturalSpeech = speech;
        this.send(ws, { type: 'clinic.speech_start', speechId: speech.id, reviewToken: token || undefined, ending });
        speech.timer = setTimeout(() => {
            if (c.closed || c.naturalSpeech !== speech || speech.done) return;
            speech.cancelled = true;
            c.conversation?.invalidate();
            this.send(ws, { type: 'clinic.speech_done', speechId: speech.id, audible: false, failed: true, ending });
        }, 30000);
    }

    private handleConversationMessage(ws: VoiceSocket, c: ClinicConnection, provider: LiveServerMessage) {
        const epoch = c.generation;
        const usage = provider.usageMetadata;
        if (usage) {
            logger.info(
                {
                    event: 'clinic_voice_usage',
                    mode: c.conversationMode,
                    promptTokens: usage.promptTokenCount ?? 0,
                    responseTokens: usage.responseTokenCount ?? 0,
                    totalTokens: usage.totalTokenCount ?? 0,
                },
                'Clinic voice token usage (metadata only)'
            );
        }
        const content = provider.serverContent;
        if (content?.inputTranscription?.text) {
            this.touchIdle(ws, c);
            if (!c.heard) c.inputRevision = c.revision;
            c.heard = (c.heard + content.inputTranscription.text).slice(-1500);
            c.lastHeard = c.heard;
            this.send(ws, { type: 'clinic.heard', text: c.heard });
            if (!c.emergencyDetected && immediateHelpWords.test(c.heard)) {
                c.emergencyDetected = true;
                c.conversation?.invalidate();
                clearTimeout(c.naturalSpeech?.timer);
                c.naturalSpeech = undefined;
                this.send(ws, { type: 'audio.interrupted', streamId: c.streamId });
                const emergency = this.service.pauseForImmediateHelp(c.actor, c.draftId).then(async draft => {
                    c.revision = draft.version;
                    this.send(ws, { type: 'clinic.draft', draft });
                    this.send(ws, {
                        type: 'clinic.immediate_help',
                        message: (await this.service.config()).immediateHelp,
                    });
                });
                c.pending = c.pending.catch(() => {}).then(() => emergency);
            }
        }
        if (content?.inputTranscription?.finished && c.heard.trim()) {
            c.toolHeard = c.heard.trim();
            c.heard = '';
        }
        const calls = provider.toolCall?.functionCalls;
        if (calls?.length) {
            this.touchIdle(ws, c);
            const expectedRevision = c.inputRevision ?? c.revision;
            const expectedRequestRevision = c.conversation?.request.version;
            const confirmationReady = c.conversation?.readyForConfirmation();
            const heard = c.toolHeard || c.heard || c.lastHeard;
            c.pending = c.pending
                .catch(() => {})
                .then(async () => {
                    let revision = expectedRevision;
                    let requestRevision = expectedRequestRevision;
                    const responses = [];
                    for (const call of calls) {
                        let result: Record<string, unknown>;
                        try {
                            if (c.closed || epoch !== c.generation) return;
                            if (call.name === 'confirm_action' && !confirmationReady)
                                throw new ClinicError(
                                    409,
                                    'REVIEW_NOT_HEARD',
                                    'Finish the current review before giving a new explicit confirmation. Nothing was saved.'
                                );
                            await this.validActor(c);
                            this.send(ws, { type: 'clinic.working', action: call.name });
                            result = await c.conversation!.execute(
                                call.name || '',
                                call.args || {},
                                heard,
                                revision,
                                requestRevision
                            );
                            requestRevision = c.conversation!.request.version;
                            const current = await this.service.draft(c.actor, c.draftId);
                            revision = current.version;
                            c.revision = revision;
                            c.inputRevision = revision;
                        } catch (e) {
                            result = {
                                status: 'failed',
                                message:
                                    e instanceof ClinicError
                                        ? e.message
                                        : e instanceof z.ZodError
                                          ? 'That detail was not valid. Ask the patient to clarify it.'
                                          : 'The action could not be completed. Nothing was confirmed.',
                            };
                        }
                        responses.push({ id: call.id, name: call.name, response: result });
                    }
                    if (!c.closed && epoch === c.generation)
                        c.session?.sendToolResponse({ functionResponses: responses });
                })
                .catch(() =>
                    this.send(ws, {
                        type: 'clinic.error',
                        message: 'Voice could not complete the action. Your saved choices are kept.',
                    })
                );
        }
        if (!content) return;
        if (content.interrupted) {
            c.said = '';
            if (c.naturalSpeech) {
                clearTimeout(c.naturalSpeech.timer);
                c.naturalSpeech.cancelled = true;
            }
            c.conversation?.invalidate();
            this.send(ws, { type: 'audio.interrupted', streamId: c.streamId });
        }
        if (content.outputTranscription?.text) {
            this.touchIdle(ws, c);
            c.said = (c.said + content.outputTranscription.text).slice(-2500);
            this.send(ws, { type: 'clinic.assistant', text: c.said });
        }
        if (!c.emergencyDetected && this.forwardAudio(ws, content) && c.naturalSpeech && !c.naturalSpeech.cancelled) {
            c.naturalSpeech.audio = true;
        }
        if (content.turnComplete) {
            this.touchIdle(ws, c);
            const speech = c.naturalSpeech;
            if (speech?.requested && !speech.done && !speech.cancelled) {
                clearTimeout(speech.timer);
                speech.done = true;
                this.send(ws, {
                    type: 'clinic.speech_done',
                    speechId: speech.id,
                    audible: speech.audio,
                    failed: !speech.audio,
                    ending: speech.ending,
                });
            }
            c.heard = '';
            c.said = '';
            c.toolHeard = '';
            c.lastHeard = '';
            c.inputRevision = undefined;
            this.send(ws, { type: 'clinic.turn_complete' });
        }
    }

    private forwardAudio(ws: VoiceSocket, content: NonNullable<LiveServerMessage['serverContent']>) {
        let sent = false;
        for (const part of content.modelTurn?.parts || []) {
            if (part.thought || !part.inlineData?.data || !part.inlineData.mimeType?.startsWith('audio/pcm')) continue;
            const pcm = Buffer.from(part.inlineData.data, 'base64');
            const rate = /(?:^|[; ])rate=(\d+)/.exec(part.inlineData.mimeType)?.[1];
            if (!pcm.length || pcm.length % 2 || (rate !== undefined && rate !== '24000') || ws.bufferedAmount > 1048576) {
                ws.close(1008, 'Voice playback unavailable');
                return false;
            }
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(pcm);
                sent = true;
            }
        }
        return sent;
    }

    async message(ws: VoiceSocket, data: RawData, binary: boolean) {
        const c = ws.clinicVoice;
        if (!c || c.closed) return;
        if (binary) {
            const frame = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
            const at = Date.now();
            c.audioTimes = c.audioTimes.filter(t => at - t < 1000);
            if (!c.streamId || !frame.length || frame.length > 640 || frame.length % 2 || c.partial || c.audioTimes.length >= 100) {
                ws.close(1008, 'Invalid clinic audio frame');
                return;
            }
            c.audioTimes.push(at);
            c.partial = frame.length < 640;
            c.chunks++;
            c.bytes += frame.length;
            if (c.ready) {
                try {
                    c.session?.sendAudio(frame);
                } catch {
                    this.send(ws, { type: 'clinic.error', message: 'Voice failed. Your form is kept.' });
                    void this.close(ws);
                }
            }
            return;
        }
        try {
            const at = Date.now();
            c.controlTimes = c.controlTimes.filter(t => at - t < 10000);
            if (c.controlTimes.length >= 40 || data.toString().length > 8192)
                throw new ClinicError(429, 'RATE_LIMIT', 'Too many voice controls.');
            c.controlTimes.push(at);
            const msg = JSON.parse(data.toString()) as Record<string, unknown>;
            if (msg.type === 'session.ping') {
                this.send(ws, { type: 'session.pong', requestId: String(msg.requestId).slice(0, 64) });
                return;
            }
            await this.validActor(c);
            if (msg.type === 'audio.start') {
                if (c.session || c.streamId)
                    throw new ClinicError(409, 'ALREADY_ACTIVE', 'Voice is already active.');
                const f = msg.format as Record<string, unknown>;
                if (
                    !f ||
                    f.sampleRate !== 16000 ||
                    f.channels !== 1 ||
                    f.bitDepth !== 16 ||
                    f.encoding !== 'pcm_s16le' ||
                    f.samplesPerChunk !== 320 ||
                    msg.consent !== true
                ) {
                    throw new ClinicError(400, 'VOICE_CONSENT_REQUIRED', 'Choose Start voice after reviewing privacy.');
                }
                if (msg.conversational !== true) {
                    throw new ClinicError(
                        400,
                        'CONVERSATIONAL_MODE_REQUIRED',
                        'Legacy voice modes were retired. Refresh the page to use conversational booking.'
                    );
                }
                c.draftId = z.string().min(1).max(100).parse(msg.draftId);
                c.conversationMode = msg.conversationMode === 'request' ? 'request' : 'appointment';
                c.conversation = new ClinicConversation(
                    this.service,
                    c.actor,
                    c.draftId,
                    c.conversationMode,
                    event => {
                        if (c.closed) return;
                        if (event.draft) c.revision = (event.draft as { version: number }).version;
                        this.send(ws, event);
                        if (event.type === 'clinic.confirmed' || event.type === 'clinic.request_confirmed')
                            this.beginNaturalSpeech(ws, c, '', true);
                        if (event.type === 'clinic.review_ready' || event.type === 'clinic.request_review_ready')
                            this.beginNaturalSpeech(ws, c, String(event.token));
                    }
                );
                if (c.conversationMode === 'request') await c.conversation.seedRequest(msg.requestDraft);
                c.streamId = randomUUID();
                await this.openProvider(ws, c);
                if (c.closed) return;
                await this.service.recordEvent(c.actor, 'voice_started', c.draftId);
                this.send(ws, { type: 'audio.ready', streamId: c.streamId, format: f });
                this.touchIdle(ws, c);
                c.timer = setTimeout(() => {
                    this.send(ws, { type: 'clinic.error', message: 'Voice ended after ten minutes. Your draft is kept.' });
                    void this.close(ws);
                }, 600000);
                return;
            }
            if (msg.type === 'clinic.sync' && c.session) {
                this.touchIdle(ws, c);
                c.conversation?.invalidate();
                clearTimeout(c.naturalSpeech?.timer);
                c.naturalSpeech = undefined;
                const latest = await this.service.draft(c.actor, c.draftId);
                c.revision = latest.version;
                c.emergencyDetected = latest.immediateHelpPaused;
                c.inputRevision = undefined;
                if (c.conversationMode === 'request' && msg.requestDraft)
                    await c.conversation?.seedRequest(msg.requestDraft);
                c.session.sendTextTurn(
                    'The patient edited the visible details. Call clinic_context to read them. Preserve their edits and continue without repeating answered questions.'
                );
                return;
            }
            if (msg.type === 'clinic.text' && c.session) {
                this.touchIdle(ws, c);
                const text = z.string().trim().min(1).max(1000).parse(msg.text);
                if (!c.emergencyDetected && immediateHelpWords.test(text)) {
                    c.emergencyDetected = true;
                    c.conversation?.invalidate();
                    clearTimeout(c.naturalSpeech?.timer);
                    c.naturalSpeech = undefined;
                    this.send(ws, { type: 'audio.interrupted', streamId: c.streamId });
                    const paused = await this.service.pauseForImmediateHelp(c.actor, c.draftId);
                    c.revision = paused.version;
                    this.send(ws, { type: 'clinic.draft', draft: paused });
                    this.send(ws, {
                        type: 'clinic.immediate_help',
                        message: (await this.service.config()).immediateHelp,
                    });
                    return;
                }
                c.toolHeard = text;
                c.lastHeard = text;
                c.inputRevision = c.revision;
                c.session.sendTextTurn(text);
                return;
            }
            if (msg.type === 'clinic.review') {
                this.touchIdle(ws, c);
                const draft = await this.service.draft(c.actor, c.draftId);
                if (c.actor.kind !== 'patient' || !draft.review || draft.review.token !== msg.token || draft.review.version !== draft.version)
                    throw new ClinicError(409, 'REVIEW_REQUIRED', 'Verify identity and review the current details first.');
                c.toolHeard = 'Review my appointment';
                c.inputRevision = c.revision;
                c.session?.sendTextTurn(
                    'Review my current appointment using review_booking, read the details and ask for confirmation.'
                );
                return;
            }
            if (msg.type === 'clinic.arm_confirmation') {
                this.touchIdle(ws, c);
                const speech = c.naturalSpeech;
                if (speech && !speech.cancelled && speech.done && speech.audio && msg.token === speech.token && msg.speechId === speech.id) {
                    c.heard = '';
                    c.lastHeard = '';
                    c.toolHeard = '';
                    c.inputRevision = undefined;
                    c.conversation?.arm(speech.token);
                }
                return;
            }
            if (msg.type === 'clinic.disarm') {
                c.conversation?.invalidate();
                clearTimeout(c.naturalSpeech?.timer);
                c.naturalSpeech = undefined;
                return;
            }
            if (msg.type === 'audio.stop') {
                if (msg.streamId !== c.streamId)
                    throw new ClinicError(400, 'WRONG_STREAM', 'Voice stream changed.');
                const summary = {
                    type: 'audio.stopped',
                    streamId: c.streamId,
                    chunksReceived: c.chunks,
                    pcmBytes: c.bytes,
                    sampleFrames: c.bytes / 2,
                    durationMs: c.bytes / 32,
                };
                await this.close(ws);
                this.send(ws, summary);
                this.send(ws, { type: 'clinic.ended', draftId: c.draftId, retention: 'none' });
                return;
            }
            throw new ClinicError(400, 'INVALID_CONTROL', 'Invalid clinic voice control.');
        } catch (e) {
            this.send(ws, {
                type: 'clinic.error',
                message:
                    e instanceof ClinicError
                        ? e.message
                        : 'Voice unavailable. Continue by typing; your choices are kept.',
            });
            if (!c.session) await this.close(ws);
        }
    }

    async close(ws: VoiceSocket) {
        const c = ws.clinicVoice;
        if (!c || c.closed) return;
        c.closed = true;
        c.generation++;
        c.heard = '';
        c.lastHeard = '';
        c.said = '';
        clearTimeout(c.naturalSpeech?.timer);
        c.naturalSpeech = undefined;
        c.conversation?.invalidate();
        if (c.timer) clearTimeout(c.timer);
        if (c.idleTimer) clearTimeout(c.idleTimer);
        c.controller.abort();
        try {
            await c.session?.close();
        } catch {}
        c.session = undefined;
    }
}
