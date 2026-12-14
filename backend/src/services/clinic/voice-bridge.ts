import { IncomingMessage } from 'node:http';
import { randomUUID } from 'node:crypto';
import { WebSocket, RawData } from 'ws';
import { z } from 'zod';
import { Behavior, Type, type LiveServerMessage } from '@google/genai';
import { getActivePersona } from '../../config/assistant-persona';
import { ClinicAuth, clinicAuth } from './auth';
import { ClinicService, clinicService } from './clinic-service';
import { Actor, ClinicError } from './types';
import { CLINIC_TOOLS, clinicInstruction, infer, preferredBookingSlots, requestedBookingTime } from './assistant';
import { OpenLiveSessionOptions, LiveSessionHandle, openGeminiLiveSession } from '../ai/gemini-live.service';
import { guidedBookingTurn, guidedReviewReply, guidedWelcome, isGuidedConfirmation, immediateHelpWords, type GuidedReply } from './guided-booking';
import { APPOINTMENT_CONVERSATION_TOOLS, REQUEST_CONVERSATION_TOOLS, ClinicConversation, conversationInstruction, type ConversationMode } from './conversation';
const proposedFields = z.object({
    doctorId: z.string().max(100).optional(), date: z.string().max(10).optional(),
    visitType: z.enum(['consultation', 'follow_up']).optional(),
    concern: z.string().max(700).optional(), bodyAreas: z.array(z.string().max(60)).max(8).optional(),
}).strict();
const SPEAK_REPLY = 'read_clinic_reply';
const guidedSpeechTool = {
    name: SPEAK_REPLY,
    behavior: Behavior.BLOCKING,
    description: 'On a VEYA_REPLY control message, call this with its reply ID before speaking. Speak the returned booking reply faithfully.',
    parameters: { type: Type.OBJECT, properties: { replyId: { type: Type.STRING } }, required: ['replyId'] },
};
interface GuidedSpeech {
    id: string;
    message: string;
    ending: boolean;
    reviewToken?: string;
    callId?: string;
    requestedAt: number;
    firstAudioMs?: number;
    timer?: NodeJS.Timeout;
}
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
    pending: Promise<void>;
    syncing: boolean; syncRequested: boolean;
    conversational?: boolean;
    conversationMode?: ConversationMode;
    conversation?: ClinicConversation;
    naturalSpeech?: { id: string; token: string; requested: boolean; audio: boolean; done: boolean; cancelled: boolean; ending?: boolean; timer?: NodeJS.Timeout };
    toolHeard?: string;
    emergencyDetected?: boolean;
    guided?: boolean;
    guidedEnded?: boolean;
    speech?: GuidedSpeech;
    inputRevision?: number;
    confirmation?: {
        token: string;
        phrase: string;
        expires: number;
        revision: number;
        armed: boolean;
        key: string;
        speechId?: string;
        audioComplete?: boolean;
    };
}
/** Clinic state owns no recorders, transcript collectors, personal call stores or summaries. */
export class ClinicVoiceBridge {
    constructor(public service: ClinicService = clinicService, public auth: ClinicAuth = clinicAuth, public open: (o: OpenLiveSessionOptions) => Promise<LiveSessionHandle> = openGeminiLiveSession) { }
    async connect(ws: VoiceSocket, req: IncomingMessage) {
        const actor = await this.auth.resolve(req as Parameters<ClinicAuth['resolve']>[0]);
        if (!actor) {
            ws.close(1008, 'Clinic session required');
            return;
        }
        ws.clinicVoice = {
            actor, request: req, draftId: '', revision: 0, controller: new AbortController(), streamId: '',
            chunks: 0, bytes: 0, partial: false, closed: false, ready: false, heard: '', lastHeard: '', said: '', generation: 0,
            controlTimes: [], audioTimes: [], pending: Promise.resolve(), syncing: false, syncRequested: false,
        };
        this.send(ws, { type: 'session.ready', protocolVersion: 1, sessionId: randomUUID(), clinic: true });
    }
    private send(ws: WebSocket, value: unknown) {
        if (ws.readyState === WebSocket.OPEN)
            ws.send(JSON.stringify(value));
    }
    private async validActor(c: ClinicConnection) {
        const actor = await this.auth.resolve(c.request as Parameters<ClinicAuth['resolve']>[0]);
        if (!actor || actor.id !== c.actor.id || actor.kind !== c.actor.kind) {
            throw new ClinicError(401, 'SESSION_CHANGED', 'Identity changed. Retry voice with the verified account; your draft is kept.');
        }
        return actor;
    }
    private async openProvider(ws: VoiceSocket, c: ClinicConnection) {
        await this.validActor(c);
        const draft = await this.service.draft(c.actor, c.draftId);
        c.revision = draft.version;
        c.heard = ''; c.lastHeard = ''; c.said = '';
        c.ready = false;
        const epoch = c.generation;
        const persona = getActivePersona();
        // Reuse the saved voice style, without personal receptionist or owner context.
        const voiceStyle = persona.systemInstruction.split('\n\n')[0].replace(/CallSathi, (?:an AI call receptionist answering on behalf of the owner|a polite AI call receptionist answering on behalf of the owner)/, 'Veya, the clinic AI booking assistant');
        const session = await this.open({
            signal: c.controller.signal,
            ...(c.guided || c.conversational ? { persona } : {}),
            systemInstruction: c.conversational ? await conversationInstruction(this.service, c.actor, c.draftId, c.conversationMode!) : c.guided ? `${voiceStyle}\nThe server handles all booking and clinic information. Never answer or make claims directly from microphone input. Transcribe it faithfully. When the next text turn is VEYA_REPLY followed by an ID, immediately call ${SPEAK_REPLY} with that ID. If the tool returns a reply, say it in natural everyday Hinglish (or English if explicitly requested). Preserve names, dates, times, fees, instructions and whether a visit was confirmed exactly. Keep any request for confirmation intact. Do not add facts, diagnoses, treatment advice or status claims. If the tool says to wait, do not speak.` : await clinicInstruction(this.service, c.actor, c.draftId),
            functionDeclarations: c.conversational ? c.conversationMode === 'request' ? REQUEST_CONVERSATION_TOOLS : APPOINTMENT_CONVERSATION_TOOLS : c.guided ? [guidedSpeechTool] : CLINIC_TOOLS,
            enableTranscription: true,
            onMessage: provider => {
                if (c.closed || c.generation !== epoch || !c.session)
                    return;
                if (c.conversational) {
                    this.handleConversationMessage(ws, c, provider);
                    return;
                }
                if (c.guided) {
                    this.handleGuidedProviderMessage(ws, c, provider);
                    return;
                }
                if (provider.toolCall?.functionCalls) {
                    const calls = provider.toolCall.functionCalls;
                    // Capture the generation/revision here, not when a delayed queue begins executing.
                    const expectedRevision = c.revision;
                    c.pending = c.pending.catch(() => { }).then(async () => {
                        let revision = expectedRevision;
                        const responses = [];
                        for (const fc of calls) {
                            let result: unknown;
                            try {
                                if (c.closed || epoch !== c.generation || c.confirmation)
                                    throw new ClinicError(409, 'STALE_SUGGESTION', 'Reviewing or a newer patient edit takes precedence.');
                                await this.validActor(c);
                                const current = await this.service.draft(c.actor, c.draftId);
                                if (current.version !== revision)
                                    throw new ClinicError(409, 'STALE_SUGGESTION', 'A newer patient edit takes precedence. Read the current screen.');
                                if (fc.name === 'clinic_info')
                                    result = { status: 'available', clinic: await this.service.config() };
                                else if (fc.name === 'check_slots') {
                                    const heard = c.heard || c.lastHeard;
                                    const available = await this.service.availability(current.doctorId, current.date, current.visitType);
                                    const slots = preferredBookingSlots(available, heard);
                                    const target = requestedBookingTime(heard);
                                    const exact = target?.mode === 'exact' ? available.find(slot => slot.time === target.time) : undefined;
                                    if (!c.closed && epoch === c.generation) this.send(ws, { type: 'clinic.slots', slots });
                                    if (exact && !c.closed && epoch === c.generation) {
                                        const updated = await this.service.patchDraft(c.actor, c.draftId, revision, { source: 'ai_web', slot: exact.start }, 'assistant');
                                        revision = updated.version;
                                        c.revision = revision;
                                        this.send(ws, { type: 'clinic.draft', draft: updated });
                                        result = { status: updated.slot === exact.start ? 'selected_in_draft' : 'unavailable', slots, slot: updated.slot };
                                    } else {
                                        result = { status: target?.mode === 'exact' ? 'unavailable' : 'available', slots };
                                    }
                                }
                                else if (fc.name === 'update_booking_draft') {
                                    const proposal = proposedFields.parse(fc.args);
                                    const interpreted = infer(c.heard || c.lastHeard, current, await this.service.config()).patch;
                                    if (interpreted.date)
                                        proposal.date = interpreted.date;
                                    const updated = await this.service.patchDraft(c.actor, c.draftId, revision, { ...proposal, source: 'ai_web' }, 'assistant');
                                    revision = updated.version;
                                    c.revision = revision;
                                    this.send(ws, { type: 'clinic.draft', draft: updated });
                                    result = { status: 'proposed', draft: updated, instruction: 'Editable proposal, not booked. Patient reviews and confirms after verification.' };
                                }
                                else if (fc.name === 'open_sign_in') {
                                    if (c.actor.kind === 'guest' && current.slot && !current.immediateHelpPaused) {
                                        this.send(ws, { type: 'clinic.sign_in' });
                                        result = { status: 'needs_verification' };
                                    } else { result = { status: 'use_visible_review' }; }
                                }
                                else if (fc.name === 'handoff') {
                                    await this.service.recordEvent(c.actor, 'ai_handoff', c.draftId, 'clinical');
                                    this.send(ws, { type: 'clinic.handoff', message: 'The clinical team needs to answer this. Request a clinical callback. Call 112 for immediate help.' });
                                    result = { status: 'requested', instruction: 'Offer clinical callback, not medical advice.' };
                                }
                                else
                                    result = { status: 'failed', message: 'Action is not permitted.' };
                            }
                            catch (e) {
                                result = { status: 'needs_confirmation', message: e instanceof ClinicError ? e.message : 'Cannot apply this proposal. Continue with the current screen.' };
                            }
                            responses.push({ id: fc.id, name: fc.name, response: result as Record<string, unknown> });
                        }
                        if (!c.closed && c.generation === epoch)
                            c.session?.sendToolResponse({ functionResponses: responses });
                    });
                }
                const content = provider.serverContent;
                if (!content)
                    return;
                if (content.inputTranscription?.text) {
                    c.heard = (c.heard + content.inputTranscription.text).slice(-1500);
                    c.lastHeard = c.heard;
                    this.send(ws, { type: 'clinic.heard', text: c.heard });
                    if (/can't breathe|cannot breathe|chest pain|unconscious|severe bleeding|saans nahi|सांस नहीं/i.test(c.heard)) {
                        c.confirmation = undefined;
                        void this.service.pauseForImmediateHelp(c.actor, c.draftId).then(d => { c.revision = d.version; this.send(ws, { type: 'clinic.draft', draft: d }); }).catch(() => {});
                        this.send(ws, { type: 'clinic.immediate_help', message: 'Pause routine booking. Call 112 in India or seek immediate emergency help. Veya cannot assess whether it is safe to wait.' });
                    }
                }
                if (content.outputTranscription?.text && !c.confirmation) {
                    c.said = (c.said + content.outputTranscription.text).slice(-1500);
                    this.send(ws, { type: 'clinic.assistant', text: c.said });
                }
                if (content.interrupted) {
                    c.said = '';
                    this.send(ws, { type: 'audio.interrupted', streamId: c.streamId });
                    if (c.confirmation)
                        c.confirmation.armed = false;
                }
                if (!c.confirmation)
                    this.forwardAudio(ws, content);
                if (content.turnComplete) {
                    const heard = c.heard;
                    c.heard = '';
                    c.said = '';
                    if (c.confirmation?.armed && heard)
                        void this.spokenConfirm(ws, c, heard);
                    this.send(ws, { type: 'clinic.turn_complete' });
                }
            },
            onError: () => {
                if (epoch !== c.generation || c.closed)
                    return;
                this.send(ws, { type: 'clinic.error', message: 'Voice stopped. Your booking choices are kept. Continue by typing or retry voice.' });
                void this.service.recordEvent(c.actor, 'voice_failed', c.draftId, 'technical').catch(() => { });
                void this.close(ws);
            },
        });
        if (c.closed || c.generation !== epoch) {
            await session.close();
            return;
        }
        c.session = session;
        c.ready = true;
        if (c.conversational) session.sendTextTurn(c.conversationMode === 'request' ? 'Greet briefly and ask what happened. Read any existing request intake with clinic_context first; do not ask them to repeat it.' : 'Greet briefly. Read current details with clinic_context, then ask only for the next missing required choice. Let the patient give multiple details together.');
        else if (!c.confirmation && !c.guided)
            session.sendTextTurn('Read the current draft choices. Acknowledge patient clicks and edits; ask one short next-step question.');
    }
    private beginNaturalSpeech(ws: VoiceSocket, c: ClinicConnection, token: string, ending = false) {
        clearTimeout(c.naturalSpeech?.timer);
        const speech: NonNullable<ClinicConnection['naturalSpeech']> = { id: randomUUID(), token, requested: true, audio: false, done: false, cancelled: false, ending };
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
        const content = provider.serverContent;
        if (content?.inputTranscription?.text) {
            if (!c.heard) c.inputRevision = c.revision;
            c.heard = (c.heard + content.inputTranscription.text).slice(-1500);
            c.lastHeard = c.heard;
            this.send(ws, { type: 'clinic.heard', text: c.heard });
            if (!c.emergencyDetected && immediateHelpWords.test(c.heard)) {
                c.emergencyDetected = true;
                c.conversation?.invalidate();
                c.naturalSpeech = undefined;
                this.send(ws, { type: 'audio.interrupted', streamId: c.streamId });
                const emergency = this.service.pauseForImmediateHelp(c.actor, c.draftId).then(async draft => {
                    c.revision = draft.version;
                    this.send(ws, { type: 'clinic.draft', draft });
                    this.send(ws, { type: 'clinic.immediate_help', message: (await this.service.config()).immediateHelp });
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
            const expectedRevision = c.inputRevision ?? c.revision;
            const expectedRequestRevision = c.conversation?.request.version;
            const confirmationReady = c.conversation?.readyForConfirmation();
            const heard = c.toolHeard || c.heard || c.lastHeard;
            c.pending = c.pending.catch(() => {}).then(async () => {
                let revision = expectedRevision;
                let requestRevision = expectedRequestRevision;
                const responses = [];
                for (const call of calls) {
                    let result: Record<string, unknown>;
                    try {
                        if (c.closed || epoch !== c.generation) return;
                        if (call.name === 'confirm_action' && !confirmationReady) throw new ClinicError(409, 'REVIEW_NOT_HEARD', 'Finish the current review before giving a new explicit confirmation. Nothing was saved.');
                        await this.validActor(c);
                        this.send(ws, { type: 'clinic.working', action: call.name });
                        result = await c.conversation!.execute(call.name || '', call.args || {}, heard, revision, requestRevision);
                        requestRevision = c.conversation!.request.version;
                        const current = await this.service.draft(c.actor, c.draftId);
                        revision = current.version;
                        c.revision = revision;
                        c.inputRevision = revision;
                    } catch (e) {
                        result = { status: 'failed', message: e instanceof ClinicError ? e.message : e instanceof z.ZodError ? 'That detail was not valid. Ask the patient to clarify it.' : 'The action could not be completed. Nothing was confirmed.' };
                    }
                    responses.push({ id: call.id, name: call.name, response: result });
                }
                if (!c.closed && epoch === c.generation) c.session?.sendToolResponse({ functionResponses: responses });
            }).catch(() => this.send(ws, { type: 'clinic.error', message: 'Voice could not complete the action. Your saved choices are kept.' }));
        }
        if (!content) return;
        if (content.interrupted) {
            c.said = '';
            if (c.naturalSpeech) { clearTimeout(c.naturalSpeech.timer); c.naturalSpeech.cancelled = true; }
            c.conversation?.invalidate();
            this.send(ws, { type: 'audio.interrupted', streamId: c.streamId });
        }
        if (content.outputTranscription?.text) {
            c.said = (c.said + content.outputTranscription.text).slice(-2500);
            this.send(ws, { type: 'clinic.assistant', text: c.said });
        }
        if (!c.emergencyDetected && this.forwardAudio(ws, content) && c.naturalSpeech && !c.naturalSpeech.cancelled) c.naturalSpeech.audio = true;
        if (content.turnComplete) {
            const speech = c.naturalSpeech;
            if (speech?.requested && !speech.done && !speech.cancelled) {
                clearTimeout(speech.timer);
                speech.done = true;
                this.send(ws, { type: 'clinic.speech_done', speechId: speech.id, audible: speech.audio, failed: !speech.audio, ending: speech.ending });
            }
            c.heard = ''; c.said = ''; c.toolHeard = ''; c.lastHeard = ''; c.inputRevision = undefined;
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
            if (ws.readyState === WebSocket.OPEN) { ws.send(pcm); sent = true; }
        }
        return sent;
    }

    private stopGuidedSpeech(ws: VoiceSocket, c: ClinicConnection, audible: boolean, failed = false) {
        const speech = c.speech;
        if (!speech) return;
        c.speech = undefined;
        clearTimeout(speech.timer);
        if (c.confirmation?.speechId === speech.id) {
            if (audible) c.confirmation.audioComplete = true;
            else c.confirmation = undefined;
        }
        this.send(ws, { type: 'clinic.speech_done', speechId: speech.id, audible, failed, ending: speech.ending, firstAudioMs: speech.firstAudioMs });
    }

    private speakGuided(ws: VoiceSocket, c: ClinicConnection, message: string, reviewToken?: string, ending = false) {
        this.stopGuidedSpeech(ws, c, false);
        const speech: GuidedSpeech = { id: randomUUID(), message, ending, reviewToken, requestedAt: Date.now() };
        c.speech = speech;
        if (reviewToken && c.confirmation?.token === reviewToken) c.confirmation.speechId = speech.id;
        this.send(ws, { type: 'clinic.speech_start', speechId: speech.id, reviewToken, ending });
        speech.timer = setTimeout(() => { if (c.speech === speech) this.stopGuidedSpeech(ws, c, false, true); }, 18000);
        try { c.session?.sendTextTurn(`VEYA_REPLY ${speech.id}`); }
        catch { this.stopGuidedSpeech(ws, c, false, true); }
    }

    private handleGuidedProviderMessage(ws: VoiceSocket, c: ClinicConnection, provider: LiveServerMessage) {
        const speech = c.speech;
        const cancelled = speech?.callId && provider.toolCallCancellation?.ids?.includes(speech.callId);
        if (cancelled) this.stopGuidedSpeech(ws, c, false);
        const calls = provider.toolCall?.functionCalls;
        if (calls?.length) {
            const functionResponses = calls.map(call => {
                const authorized = speech && c.speech === speech && !speech.callId && call.id && call.name === SPEAK_REPLY && call.args?.replyId === speech.id;
                if (authorized) speech.callId = call.id;
                return { id: call.id, name: call.name, response: authorized ? { reply: speech.message } : { status: 'wait_for_clinic_reply' } };
            });
            try { c.session?.sendToolResponse({ functionResponses }); }
            catch { this.stopGuidedSpeech(ws, c, false, true); }
        }
        const content = provider.serverContent;
        if (!content) return;
        if (content.interrupted && c.speech?.callId) this.stopGuidedSpeech(ws, c, false);
        const active = c.speech;
        if (active?.callId && this.forwardAudio(ws, content)) active.firstAudioMs ??= Date.now() - active.requestedAt;
        if (content.turnComplete && active?.callId) this.stopGuidedSpeech(ws, c, active.firstAudioMs !== undefined, active.firstAudioMs === undefined);

        if (c.guidedEnded) return;
        if (content.inputTranscription?.text) {
            if (!c.heard) c.inputRevision = c.revision;
            c.heard = (c.heard + content.inputTranscription.text).slice(-1000);
            this.send(ws, { type: 'clinic.heard', text: c.heard });
        }
        if ((content.inputTranscription?.finished || content.turnComplete) && c.heard.trim()) {
            this.queueGuided(ws, c, c.heard.trim(), c.inputRevision ?? c.revision);
            c.heard = '';
            c.inputRevision = undefined;
        }
        if (content.turnComplete) this.send(ws, { type: 'clinic.turn_complete' });
    }

    private sendGuided(ws: VoiceSocket, c: ClinicConnection, reply: GuidedReply) {
        c.revision = reply.draft.version;
        const review = reply.review && reply.draft.review;
        if (review) c.confirmation = { token: review.token, phrase: '', revision: review.version, expires: Date.now() + 120000, armed: false, key: `spoken-${review.token}` };
        this.send(ws, { type: 'clinic.guided', ...reply });
        if (!reply.signIn) this.speakGuided(ws, c, reply.message, review ? review.token : undefined);
    }
    private queueGuided(ws: VoiceSocket, c: ClinicConnection, text: string, revision: number) {
        const epoch = c.generation;
        c.pending = c.pending.catch(() => {}).then(async () => {
            if (c.closed || c.guidedEnded || epoch !== c.generation) return;
            await this.validActor(c);
            if (c.confirmation && isGuidedConfirmation(text)) {
                if (c.confirmation.armed && c.confirmation.revision === revision && c.confirmation.expires >= Date.now()) {
                    await this.spokenConfirm(ws, c, text);
                    return;
                }
                if (c.confirmation.expires >= Date.now()) return;
                text = 'review my appointment';
            }
            if (c.confirmation && /^(?:okay|ok|theek hai|ठीक है)[.!।]*$/i.test(text.trim())) {
                if (!c.confirmation.armed) return;
                const draft = await this.service.draft(c.actor, c.draftId);
                if (draft.review?.token === c.confirmation.token && draft.version === revision) {
                    this.sendGuided(ws, c, { draft, step: 'review', review: true, message: 'Say “yes, confirm” to book, or tell me what you want to change.' });
                    return;
                }
            }
            c.confirmation = undefined;
            const reply = await guidedBookingTurn(this.service, c.actor, c.draftId, revision, text);
            if (!c.closed && epoch === c.generation) this.sendGuided(ws, c, reply);
        }).catch(e => {
            if (!c.closed && epoch === c.generation) {
                const message = e instanceof ClinicError ? e.message : 'I couldn’t update the booking. Please try again.';
                this.send(ws, { type: 'clinic.guided_error', code: e instanceof ClinicError ? e.code : undefined, message });
                this.speakGuided(ws, c, message);
            }
        });
    }
    private async spokenConfirm(ws: VoiceSocket, c: ClinicConnection, heard: string) {
        const challenge = c.confirmation;
        if (!challenge || !challenge.armed || challenge.expires < Date.now())
            return;
        const normalized = heard.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
        if (c.guided ? !isGuidedConfirmation(heard) : normalized !== challenge.phrase.toLowerCase())
            return;
        challenge.armed = false;
        try {
            await this.validActor(c);
            const draft = await this.service.draft(c.actor, c.draftId);
            if (draft.version !== challenge.revision)
                throw new ClinicError(409, 'REVIEW_CHANGED', 'Your review changed. Review again before confirming.');
            const saved = await this.service.confirm(c.actor, c.draftId, challenge.token, challenge.key, true);
            if (c.guided) c.guidedEnded = true;
            this.send(ws, { type: 'clinic.confirmed', appointment: saved });
            if (c.guided) this.speakGuided(ws, c, `Your appointment is confirmed. Your reference is ${saved.reference}. You can find it in My Profile.`, undefined, true);
        }
        catch (e) {
            c.confirmation = undefined;
            this.send(ws, { type: c.guided ? 'clinic.guided_error' : 'clinic.error', code: e instanceof ClinicError ? e.code : undefined, message: e instanceof ClinicError ? e.message : 'Confirmation not received. Check the saved booking before retrying.' });
        }
    }
    async message(ws: VoiceSocket, data: RawData, binary: boolean) {
        const c = ws.clinicVoice;
        if (!c || c.closed)
            return;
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
            if (c.ready && !c.guidedEnded && !(c.guided && c.confirmation && !c.confirmation.armed)) {
                try {
                    c.session?.sendAudio(frame);
                }
                catch {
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
                if (!f || f.sampleRate !== 16000 || f.channels !== 1 || f.bitDepth !== 16 || f.encoding !== 'pcm_s16le' || f.samplesPerChunk !== 320 || msg.consent !== true)
                    throw new ClinicError(400, 'VOICE_CONSENT_REQUIRED', 'Choose Start voice after reviewing privacy.');
                c.draftId = z.string().min(1).max(100).parse(msg.draftId);
                c.conversational = msg.conversational === true;
                c.conversationMode = msg.conversationMode === 'request' ? 'request' : 'appointment';
                c.guided = !c.conversational && msg.guided === true;
                if (c.conversational) {
                    c.conversation = new ClinicConversation(this.service, c.actor, c.draftId, c.conversationMode, event => {
                        if (c.closed) return;
                        if (event.draft) c.revision = (event.draft as { version: number }).version;
                        this.send(ws, event);
                        if (event.type === 'clinic.confirmed' || event.type === 'clinic.request_confirmed') this.beginNaturalSpeech(ws, c, '', true);
                        if (event.type === 'clinic.review_ready' || event.type === 'clinic.request_review_ready') this.beginNaturalSpeech(ws, c, String(event.token));
                    });
                    if (c.conversationMode === 'request') await c.conversation.seedRequest(msg.requestDraft);
                }
                c.streamId = randomUUID();
                await this.openProvider(ws, c);
                if (c.closed)
                    return;
                await this.service.recordEvent(c.actor, 'voice_started', c.draftId);
                this.send(ws, { type: 'audio.ready', streamId: c.streamId, format: f });
                if (c.guided) this.sendGuided(ws, c, await guidedWelcome(this.service, c.actor, await this.service.draft(c.actor, c.draftId)));
                c.timer = setTimeout(() => { this.send(ws, { type: 'clinic.error', message: 'Voice ended after ten minutes. Your draft is kept.' }); void this.close(ws); }, 600000);
                return;
            }
            if (msg.type === 'clinic.sync' && c.session) {
                c.confirmation = undefined;
                if (c.conversational) {
                    c.conversation?.invalidate();
                    clearTimeout(c.naturalSpeech?.timer);
                    c.naturalSpeech = undefined;
                    const latest = await this.service.draft(c.actor, c.draftId);
                    c.revision = latest.version;
                    c.emergencyDetected = latest.immediateHelpPaused;
                    c.inputRevision = undefined;
                    if (c.conversationMode === 'request' && msg.requestDraft) await c.conversation?.seedRequest(msg.requestDraft);
                    c.session.sendTextTurn('The patient edited the visible details. Call clinic_context to read them. Preserve their edits and continue without repeating answered questions.');
                    return;
                }
                if (c.guided) {
                    this.stopGuidedSpeech(ws, c, false);
                    c.revision = (await this.service.draft(c.actor, c.draftId)).version;
                    return;
                }
                if (c.syncing) { c.syncRequested = true; return; }
                c.syncing = true;
                c.generation++;
                c.ready = false;
                this.send(ws, { type: 'clinic.syncing', message: 'Reading your latest choices…' });
                await c.session.close().catch(() => { });
                c.session = undefined;
                await this.openProvider(ws, c);
                c.syncing = false;
                if (c.syncRequested) { c.syncRequested = false; await this.message(ws, Buffer.from(JSON.stringify({ type: 'clinic.sync' })), false); return; }
                this.send(ws, { type: 'clinic.synced', revision: c.revision });
                return;
            }
            if (msg.type === 'clinic.text' && c.session) {
                if (c.conversational) {
                    const text = z.string().trim().min(1).max(1000).parse(msg.text);
                    c.toolHeard = text; c.lastHeard = text; c.inputRevision = c.revision;
                    c.session.sendTextTurn(text);
                    return;
                }
                if (c.guided) {
                    this.queueGuided(ws, c, z.string().trim().min(1).max(1000).parse(msg.text), c.revision);
                    return;
                }
                c.confirmation = undefined;
                c.lastHeard = z.string().trim().min(1).max(1000).parse(msg.text);
                c.session.sendTextTurn(c.lastHeard);
                return;
            }
            if (msg.type === 'clinic.review') {
                const draft = await this.service.draft(c.actor, c.draftId);
                if (c.actor.kind !== 'patient' || !draft.review || draft.review.token !== msg.token || draft.review.version !== draft.version)
                    throw new ClinicError(409, 'REVIEW_REQUIRED', 'Verify identity and review the current details first.');
                if (c.conversational) {
                    c.toolHeard = 'Review my appointment'; c.inputRevision = c.revision;
                    c.session?.sendTextTurn('Review my current appointment using review_booking, read the details and ask for confirmation.');
                    return;
                }
                if (c.guided) {
                    this.sendGuided(ws, c, guidedReviewReply(draft, await this.service.config()));
                    return;
                }
                const phrase = `Confirm booking ${Math.floor(100 + Math.random() * 900)}`;
                c.confirmation = { token: draft.review.token, phrase, revision: draft.version, expires: Date.now() + 60000, armed: false, key: `spoken-${draft.review.token}` };
                this.send(ws, { type: 'clinic.confirmation_challenge', phrase });
                return;
            }
            if (msg.type === 'clinic.arm_confirmation' && c.conversational) {
                const speech = c.naturalSpeech;
                if (speech && !speech.cancelled && speech.done && speech.audio && msg.token === speech.token && msg.speechId === speech.id) {
                    c.heard = ''; c.lastHeard = ''; c.toolHeard = ''; c.inputRevision = undefined;
                    c.conversation?.arm(speech.token);
                }
                return;
            }
            if (msg.type === 'clinic.arm_confirmation' && c.confirmation) {
                if (c.guided && (msg.token !== c.confirmation.token || msg.speechId !== c.confirmation.speechId || !c.confirmation.audioComplete)) return;
                c.heard = '';
                c.inputRevision = undefined;
                c.confirmation.armed = true;
                return;
            }
            if (msg.type === 'clinic.disarm' && c.conversational) {
                c.conversation?.invalidate(); clearTimeout(c.naturalSpeech?.timer); c.naturalSpeech = undefined;
                return;
            }
            if (msg.type === 'clinic.disarm' && c.guided) {
                c.confirmation = undefined;
                this.stopGuidedSpeech(ws, c, false);
                return;
            }
            if (msg.type === 'audio.stop') {
                if (msg.streamId !== c.streamId)
                    throw new ClinicError(400, 'WRONG_STREAM', 'Voice stream changed.');
                const summary = { type: 'audio.stopped', streamId: c.streamId, chunksReceived: c.chunks, pcmBytes: c.bytes, sampleFrames: c.bytes / 2, durationMs: c.bytes / 32 };
                await this.close(ws);
                this.send(ws, summary);
                this.send(ws, { type: 'clinic.ended', draftId: c.draftId, retention: 'none' });
                return;
            }
            throw new ClinicError(400, 'INVALID_CONTROL', 'Invalid clinic voice control.');
        }
        catch (e) {
            this.send(ws, { type: 'clinic.error', message: e instanceof ClinicError ? e.message : 'Voice unavailable. Continue by typing; your choices are kept.' });
            if (!c.session)
                await this.close(ws);
        }
    }
    async close(ws: VoiceSocket) {
        const c = ws.clinicVoice;
        if (!c || c.closed)
            return;
        c.closed = true;
        c.generation++;
        c.heard = '';
        c.lastHeard = '';
        c.said = '';
        c.confirmation = undefined;
        clearTimeout(c.naturalSpeech?.timer);
        c.naturalSpeech = undefined;
        c.conversation?.invalidate();
        clearTimeout(c.speech?.timer);
        c.speech = undefined;
        if (c.timer)
            clearTimeout(c.timer);
        c.controller.abort();
        try {
            await c.session?.close();
        }
        catch { }
        c.session = undefined;
    }
}
