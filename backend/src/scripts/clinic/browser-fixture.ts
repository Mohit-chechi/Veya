import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { createClinicRouter } from '../../routes/clinic/clinic.routes';
import { ClinicAuth, MemoryAuthStore } from '../../services/clinic/auth';
import { ClinicService } from '../../services/clinic/clinic-service';
import { MemoryLedgerStore } from '../../services/clinic/store';
import { ClinicVoiceBridge } from '../../services/clinic/voice-bridge';
import { SessionGateway } from '../../services/session/session-gateway';
import { OpenLiveSessionOptions, LiveSessionHandle } from '../../services/ai/gemini-live.service';
import { env } from '../../config/env';

/** Browser fixture uses actual services and transport; only Gemini and contact delivery are simulated. */
const store = new MemoryLedgerStore();
const service = new ClinicService(store);
const auth = new ClinicAuth(new MemoryAuthStore(), true);
const fakeProvider = async (options: OpenLiveSessionOptions): Promise<LiveSessionHandle> => {
    let closed = false;
    const requestMode = options.functionDeclarations?.some(tool => tool.name === 'update_request');
    let sequence = 0;
    const callTool = (name: string, args: Record<string, unknown>, heard = '') => {
        if (closed) return;
        if (heard) options.onMessage?.({ serverContent: { inputTranscription: { text: heard, finished: true } } } as never);
        options.onMessage?.({ toolCall: { functionCalls: [{ id: `natural-${++sequence}`, name, args }] } } as never);
    };
    const say = (text: string) => {
        if (closed) return;
        options.onMessage?.({
            serverContent: {
                outputTranscription: { text },
                modelTurn: {
                    parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: Buffer.alloc(4800).toString('base64') } }],
                },
                turnComplete: true,
            },
        } as never);
    };
    return {
        model: 'explicitly-simulated-gemini',
        persona: {
            id: 'veya-test',
            displayName: 'Veya',
            systemInstruction: '',
            diagnosticGreeting: '',
            referenceAudioFile: '',
        },
        isClosed: () => closed,
        sendTextTurn: text => {
            setTimeout(() => {
                if (closed) return;
                if (/Greet briefly|edited the visible|Read my current/i.test(text)) callTool('clinic_context', {});
                else if (/^(?:yes[, ]+confirm|yes[, ]+submit|haan[, ]+confirm karo|confirm booking|submit request)$/i.test(text.trim()))
                    callTool('confirm_action', {}, text);
                else if (/review/i.test(text)) callTool(requestMode ? 'review_request' : 'review_booking', {}, text);
                else if (/patient name is|my name is/i.test(text))
                    callTool(
                        'select_patient',
                        { name: text.replace(/^.*?(?:patient name is|my name is)\s*/i, '').trim(), create: true },
                        text
                    );
                else if (/dr\. meera/i.test(text)) callTool('update_booking', { doctorId: 'dr-meera' }, text);
                else if (/earliest/i.test(text)) callTool('find_appointments', { preference: 'earliest', select: true }, text);
                else if (requestMode)
                    callTool('update_request', { category: /bill|charge|refund/i.test(text) ? 'billing' : 'complaint', summary: text }, text);
                else callTool('update_booking', { concern: text }, text);
            }, 30);
        },
        sendAudio: () => {},
        sendToolResponse: result => {
            setTimeout(() => {
                const responses = result.functionResponses;
                const response = (Array.isArray(responses) ? responses[0] : responses)?.response;
                if (response?.status === 'selected_not_booked') callTool('review_booking', {});
                else if (response?.status === 'captured_not_submitted') callTool('review_request', {});
                else if (typeof response?.message === 'string') say(response.message);
                else if (response?.status === 'saved')
                    say(
                        requestMode
                            ? 'Your request was received. Track its reference in My requests.'
                            : 'Your appointment is confirmed. Find its reference in My Profile.'
                    );
                else
                    say(
                        requestMode
                            ? 'Simulated support assistant. Tell me what happened; your real request form remains editable.'
                            : 'Simulated appointment assistant. Tell me the patient, doctor and time you want.'
                    );
            }, 20);
        },
        close: async () => {
            closed = true;
        },
    };
};

const app = express();
app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }));
app.use(express.json());
app.get('/api/health', (_req, res) =>
    res.json({
        success: true,
        data: { status: 'ok', service: 'veya-test-fixture', timestamp: new Date().toISOString(), uptimeSeconds: 1 },
    })
);
app.use('/api/clinic', createClinicRouter(service, auth));
const server = createServer(app);
const gateway = new SessionGateway({
    enabled: true,
    allowedOrigin: env.FRONTEND_ORIGIN,
    clinicBridge: new ClinicVoiceBridge(service, auth, fakeProvider),
});
gateway.attachToServer(server);
server.listen(Number(process.env.CURAAI_TEST_PORT || 4010), '127.0.0.1', () =>
    console.log('Veya simulated-provider browser fixture ready')
);
process.on('SIGTERM', async () => {
    await gateway.close();
    server.close();
});
