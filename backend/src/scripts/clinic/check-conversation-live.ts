import 'dotenv/config';
import { EventEmitter } from 'node:events';
import { WebSocket } from 'ws';
import { ClinicVoiceBridge } from '../../services/clinic/voice-bridge';
import { ClinicAuth, MemoryAuthStore, hash } from '../../services/clinic/auth';
import { ClinicService } from '../../services/clinic/clinic-service';
import { MemoryLedgerStore } from '../../services/clinic/store';
import { CLINIC_ID } from '../../services/clinic/defaults';

/** Real Gemini, synthetic patient, ephemeral memory. No real identity or booking is sent/saved. */
class SmokeSocket extends EventEmitter {
    readyState: number = WebSocket.OPEN;
    bufferedAmount = 0;
    audioBytes = 0;
    events: Array<Record<string, unknown>> = [];
    close() { this.readyState = WebSocket.CLOSED; }
    send(value: unknown) {
        if (Buffer.isBuffer(value)) { this.audioBytes += value.length; return; }
        const event = JSON.parse(String(value));
        this.events.push(event);
        this.emit('event', event);
    }
}
async function main() {
    const service = new ClinicService(new MemoryLedgerStore());
    const actor = { id: 'synthetic-live-smoke', kind: 'patient' as const, clinicId: CLINIC_ID, contact: 'fictional@example.com' };
    await service.createPatient(actor, 'Fictional Voice Patient');
    const draft = await service.createDraft(actor);
    const store = new MemoryAuthStore();
    await store.saveSession({ _id: hash('synthetic-live-session'), actor, expiresAt: new Date(Date.now() + 180000) });
    const bridge = new ClinicVoiceBridge(service, new ClinicAuth(store, true));
    const socket = new SmokeSocket();
    const ws = socket as unknown as WebSocket;
    await bridge.connect(ws, { headers: { cookie: 'cura_session=synthetic-live-session' } } as never);
    try {
        await bridge.message(ws, Buffer.from(JSON.stringify({ type: 'audio.start', conversational: true, consent: true, draftId: draft.id, format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 } })), false);
        await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(async () => { const current = await service.draft(actor, draft.id); console.log(JSON.stringify({ audioBytes: socket.audioBytes, reviewPrepared: Boolean(current.review), events: socket.events.map(event => ({ type: event.type, action: event.action, message: event.message, text: event.text })) }, null, 2)); reject(new Error('Real Gemini conversational smoke timed out.')); }, 60000);
            let sent = false;
            const listen = async (event: Record<string, unknown>) => {
                if (event.type === 'clinic.error') { clearTimeout(timer); reject(new Error(String(event.message))); }
                if (event.type !== 'clinic.turn_complete') return;
                if (!sent) {
                    sent = true;
                    await bridge.message(ws, Buffer.from(JSON.stringify({ type: 'clinic.text', text: 'For Fictional Voice Patient, age 30. Choose Dr. Meera Shah and the earliest available appointment. Skip the note, and read back the booking. Do not confirm or book it yet.' })), false);
                } else {
                    const current = await service.draft(actor, draft.id);
                    if (current.patientId && current.slot && current.review && socket.audioBytes > 0 && socket.events.some(event => event.type === 'clinic.assistant')) { clearTimeout(timer); socket.off('event', listen); resolve(); }
                }
            };
            socket.on('event', listen);
        });
        const current = await service.draft(actor, draft.id);
        const replies = socket.events.filter(event => event.type === 'clinic.assistant').map(event => String(event.text));
        console.log(JSON.stringify({ provider: 'real Gemini Live', audioBytes: socket.audioBytes, patientSelected: Boolean(current.patientId), doctor: current.doctorId, age: current.patientAge, realSlotSelected: Boolean(current.slot), reviewPrepared: Boolean(current.review), appointmentSaved: Boolean(current.appointmentId), sampleReply: replies.at(-1), retention: 'synthetic memory only; no raw audio/transcript persisted' }, null, 2));
    } finally { await bridge.close(ws); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
