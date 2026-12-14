import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { createClinicRouter } from '../../routes/clinic/clinic.routes';
import { ClinicAuth, MemoryAuthStore } from '../../services/clinic/auth';
import { ClinicService } from '../../services/clinic/clinic-service';
import { MemoryLedgerStore } from '../../services/clinic/store';
import { ClinicVoiceBridge } from '../../services/clinic/voice-bridge';
import { SessionGateway } from '../../services/session/session-gateway';
import { infer } from '../../services/clinic/assistant';
import { OpenLiveSessionOptions, LiveSessionHandle } from '../../services/ai/gemini-live.service';
import { env } from '../../config/env';
/** Browser fixture uses actual services and transport, only Gemini and contact delivery are simulated. */
const store = new MemoryLedgerStore();
const service = new ClinicService(store);
const auth = new ClinicAuth(new MemoryAuthStore(), true);
const fakeProvider = async (options: OpenLiveSessionOptions): Promise<LiveSessionHandle> => {
    let closed = false;
    let replied = false;
    const guided = options.functionDeclarations?.some(tool => tool.name === 'read_clinic_reply');
    const conversational = options.functionDeclarations?.some(tool => tool.name === 'confirm_action');
    const requestMode = options.functionDeclarations?.some(tool => tool.name === 'update_request');
    let sequence = 0;
    const callTool = (name: string, args: Record<string, unknown>, heard = '') => {
        if (closed) return;
        if (heard) options.onMessage?.({ serverContent: { inputTranscription: { text: heard, finished: true } } } as never);
        options.onMessage?.({ toolCall: { functionCalls: [{ id: `natural-${++sequence}`, name, args }] } } as never);
    };
    const say = (text: string) => { if (closed)
        return; options.onMessage?.({ serverContent: { outputTranscription: { text }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: Buffer.alloc(4800).toString('base64') } }] }, turnComplete: true } } as never); };
    return { model: 'explicitly-simulated-gemini', persona: { id: 'cura-test', displayName: 'CuraAI', systemInstruction: '', diagnosticGreeting: '', referenceAudioFile: '' }, isClosed: () => closed,
        sendTextTurn: text => { setTimeout(() => {
            if (closed) return;
            if (conversational) {
                if (/Greet briefly|edited the visible|Read my current/i.test(text)) callTool('clinic_context', {});
                else if (/^(?:yes(?:,? confirm)?|yes,? submit|confirm|submit it)$/i.test(text.trim())) callTool('confirm_action', {}, text);
                else if (/review/i.test(text)) callTool(requestMode ? 'review_request' : 'review_booking', {}, text);
                else if (/patient name is|my name is/i.test(text)) callTool('select_patient', { name: text.replace(/^.*?(?:patient name is|my name is)\s*/i, '').trim(), create: true }, text);
                else if (/dr\. meera/i.test(text)) callTool('update_booking', { doctorId: 'dr-meera' }, text);
                else if (/earliest/i.test(text)) callTool('find_appointments', { preference: 'earliest', select: true }, text);
                else if (requestMode) callTool('update_request', { category: /bill|charge|refund/i.test(text) ? 'billing' : 'complaint', summary: text }, text);
                else callTool('update_booking', { concern: text }, text);
                return;
            }
            const id = /^VEYA_REPLY (.+)$/.exec(text)?.[1];
            if (guided && id) options.onMessage?.({ toolCall: { functionCalls: [{ id: `simulated-${id}`, name: 'read_clinic_reply', args: { replyId: id } }] } } as never);
            else if (!guided) say('CuraAI provider simulation. Your form and live calendar work normally.');
        }, 30); },
        sendAudio: () => { if (closed || replied)
            return; if (conversational) return;
            replied = true; setTimeout(async () => { if (closed)
            return; if (guided) {
                options.onMessage?.({ serverContent: { inputTranscription: { text: 'New consultation', finished: true }, turnComplete: true } } as never);
                return;
            }
            const text = 'Friday evening, left knee mein pain hai'; options.onMessage?.({ serverContent: { inputTranscription: { text } } } as never); const l = await store.read(); const d = l.drafts.at(-1)!; const fields = infer(text, d, l.config).patch; options.onMessage?.({ toolCall: { functionCalls: [{ id: 'demo-draft', name: 'update_booking_draft', args: fields }] } } as never); }, 70); },
        sendToolResponse: result => { setTimeout(() => {
            const responses = result.functionResponses;
            const response = (Array.isArray(responses) ? responses[0] : responses)?.response;
            if (conversational) {
                if (response?.status === 'selected_not_booked') callTool('review_booking', {});
                else if (response?.status === 'captured_not_submitted') callTool('review_request', {});
                else if (typeof response?.message === 'string') say(response.message);
                else if (response?.status === 'saved') say(requestMode ? 'Your request was received. Track its reference in My requests.' : 'Your appointment is confirmed. Find its reference in My Profile.');
                else say(requestMode ? 'Simulated support assistant. Tell me what happened; your real request form remains editable.' : 'Simulated appointment assistant. Tell me the patient, doctor and time you want.');
                return;
            }
            const reply = response?.reply;
            if (guided && typeof reply === 'string') say(reply);
            else if (!guided) say('I suggested Knee / leg and the exact Friday. Tap a real slot, then edit your note and review.');
        }, 20); }, close: async () => { closed = true; },
    };
};
const app = express();
app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }));
app.use(express.json());
app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok', service: 'curaai-test-fixture', timestamp: new Date().toISOString(), uptimeSeconds: 1 } }));
app.use('/api/clinic', createClinicRouter(service, auth));
const server = createServer(app);
const gateway = new SessionGateway({ enabled: true, allowedOrigin: env.FRONTEND_ORIGIN, clinicBridge: new ClinicVoiceBridge(service, auth, fakeProvider) });
gateway.attachToServer(server);
server.listen(Number(process.env.CURAAI_TEST_PORT || 4010), '127.0.0.1', () => console.log('CuraAI simulated-provider browser fixture ready'));
process.on('SIGTERM', async () => { await gateway.close(); server.close(); });
