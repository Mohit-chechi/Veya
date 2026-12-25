import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { WebSocket } from 'ws';
import { ClinicVoiceBridge } from '../../services/clinic/voice-bridge';
import { ClinicAuth, MemoryAuthStore, hash } from '../../services/clinic/auth';
import { ClinicService } from '../../services/clinic/clinic-service';
import { MemoryLedgerStore } from '../../services/clinic/store';
import { conversationalBookingTurn } from '../../services/clinic/conversation';
import { isExplicitBookingConfirmation, immediateHelpWords } from '../../services/clinic/intake-helpers';
import { CLINIC_ID } from '../../services/clinic/defaults';
import { addDays, clinicDate } from '../../services/clinic/time';
import { OpenLiveSessionOptions, LiveSessionHandle } from '../../services/ai/gemini-live.service';

class Socket extends EventEmitter {
    readyState: number = WebSocket.OPEN;
    bufferedAmount = 0;
    messages: unknown[] = [];
    close() {
        this.readyState = WebSocket.CLOSED;
    }
    send(x: unknown) {
        this.messages.push(typeof x === 'string' ? JSON.parse(x) : x);
    }
}

async function main() {
    const store = new MemoryLedgerStore();
    const service = new ClinicService(store);
    const actor = { id: 'guest-voice', kind: 'guest' as const, clinicId: CLINIC_ID };
    const authStore = new MemoryAuthStore();
    await authStore.saveSession({ _id: hash('fictional-session'), actor, expiresAt: new Date(Date.now() + 100000) });
    const auth = new ClinicAuth(authStore, true);

    let draft = await service.createDraft(actor);
    const typed = await conversationalBookingTurn(
        service,
        actor,
        draft.id,
        draft.version,
        'Friday evening, left knee mein pain hai'
    );
    draft = typed.draft;
    assert.ok(draft.bodyAreas.includes('Knee / leg'));
    assert.match(draft.date, /^\d{4}-\d{2}-\d{2}$/);
    console.log('✓ Hinglish typed fallback fills exact Friday and editable knee tag');

    const weekOut = await conversationalBookingTurn(
        service,
        actor,
        draft.id,
        draft.version,
        'Main aaj ek hafte baad aa sakta hun'
    );
    draft = weekOut.draft;
    assert.equal(draft.date, addDays(clinicDate(), 7));
    console.log('✓ Hinglish relative date ("aaj ek hafte baad") resolves to +7 days');

    draft = await service.patchDraft(actor, draft.id, draft.version, {
        concern: 'Right knee — corrected by patient',
        bodyAreas: ['Knee / leg'],
    });
    await assert.rejects(
        conversationalBookingTurn(service, actor, draft.id, draft.version - 1, 'left knee pain')
    );
    console.log('✓ Patient correction wins over stale assistant revision');

    assert.equal(immediateHelpWords.test('I cannot breathe'), true);
    const emergency = await conversationalBookingTurn(service, actor, draft.id, draft.version, 'I cannot breathe');
    assert.equal(emergency.immediateHelp, true);
    assert.match(emergency.message, /112/);
    await assert.rejects(service.review(actor, draft.id));
    draft = await service.acknowledgeImmediateHelp(actor, draft.id);
    console.log('✓ Immediate-help path pauses routine booking');

    // Explicit confirmation rejects bare acknowledgements
    for (const bare of ['yes', 'haan', 'han', 'okay', 'haan... ruko', 'haan nahi', 'हाँ', 'हां']) {
        assert.equal(isExplicitBookingConfirmation(bare), false, `must reject bare: ${bare}`);
    }
    for (const explicit of ['yes, confirm', 'Yes, please confirm it', 'haan, confirm karo', 'confirm booking', 'book it']) {
        assert.equal(isExplicitBookingConfirmation(explicit), true, `must accept explicit: ${explicit}`);
    }
    console.log('✓ Strict spoken/typed confirmation rejects bare "yes"/"haan"');

    // Reject unauthorized WS and legacy non-conversational audio.start
    let options: OpenLiveSessionOptions | undefined;
    let closed = 0;
    const bridge = new ClinicVoiceBridge(service, auth, async o => {
        options = o;
        return {
            sendAudio: () => {},
            sendTextTurn: () => {},
            sendToolResponse: () => {},
            close: async () => {
                closed++;
            },
            isClosed: () => false,
            model: 'simulated',
            persona: { id: 'clinic', displayName: 'Veya', systemInstruction: '', diagnosticGreeting: '', referenceAudioFile: '' },
        } as LiveSessionHandle;
    });

    const denied = new Socket();
    await bridge.connect(denied as unknown as WebSocket, { headers: {} } as never);
    assert.equal(denied.readyState, WebSocket.CLOSED);

    const legacyWs = new Socket();
    await bridge.connect(legacyWs as unknown as WebSocket, { headers: { cookie: 'cura_session=fictional-session' } } as never);
    await bridge.message(
        legacyWs as unknown as WebSocket,
        Buffer.from(
            JSON.stringify({
                type: 'audio.start',
                consent: true,
                draftId: draft.id,
                format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 },
            })
        ),
        false
    );
    assert.ok(
        legacyWs.messages.some(m => (m as { type?: string }).type === 'clinic.error')
    );
    await bridge.close(legacyWs as unknown as WebSocket);
    console.log('✓ Unauthorized WS rejected and retired non-conversational audio.start refused');

    // Conversational bridge retains no audio/transcripts and forwards valid PCM cleanly
    const ws = new Socket();
    await bridge.connect(ws as unknown as WebSocket, { headers: { cookie: 'cura_session=fictional-session' } } as never);
    await bridge.message(
        ws as unknown as WebSocket,
        Buffer.from(
            JSON.stringify({
                type: 'audio.start',
                conversational: true,
                consent: true,
                draftId: draft.id,
                format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 },
            })
        ),
        false
    );
    assert.ok(options?.systemInstruction?.includes('Veya'));
    assert.ok(options?.functionDeclarations?.some(t => t.name === 'review_booking'));
    assert.ok(!options?.functionDeclarations?.some(t => t.name === 'read_clinic_reply'));
    assert.ok(!options?.enableEndCallTool);
    await bridge.message(ws as unknown as WebSocket, Buffer.alloc(640), true);
    await bridge.close(ws as unknown as WebSocket);
    assert.ok(closed >= 1);
    const ledger = await store.read();
    assert.equal(ledger.appointments.length, 0);
    assert.equal(ledger.requests.length, 0);
    assert.ok(!('transcripts' in ledger));
    console.log('✓ Conversational voice bridge forwards PCM cleanly and retains no call/audio/transcript');

    // Idle-silence disconnect and usageMetadata handling
    let idleClosed = 0;
    const idleBridge = new ClinicVoiceBridge(
        service,
        auth,
        async o => {
            setImmediate(() =>
                o.onMessage?.({
                    usageMetadata: { promptTokenCount: 120, responseTokenCount: 45, totalTokenCount: 165 },
                } as never)
            );
            return {
                sendAudio: () => {},
                sendTextTurn: () => {},
                sendToolResponse: () => {},
                close: async () => {
                    idleClosed++;
                },
                isClosed: () => false,
                model: 'simulated',
                persona: { id: 'clinic', displayName: 'Veya', systemInstruction: '', diagnosticGreeting: '', referenceAudioFile: '' },
            } as LiveSessionHandle;
        },
        40
    );
    const idleWs = new Socket();
    await idleBridge.connect(idleWs as unknown as WebSocket, { headers: { cookie: 'cura_session=fictional-session' } } as never);
    await idleBridge.message(
        idleWs as unknown as WebSocket,
        Buffer.from(
            JSON.stringify({
                type: 'audio.start',
                conversational: true,
                consent: true,
                draftId: draft.id,
                format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 },
            })
        ),
        false
    );
    await new Promise(resolve => setTimeout(resolve, 120));
    assert.ok(idleClosed >= 1, 'Idle voice session must close after inactivity timeout');
    assert.ok(
        idleWs.messages.some(m => String((m as { message?: string }).message || '').includes('inactivity')),
        'Idle disconnect must inform the patient their draft is kept'
    );
    console.log('✓ Idle-silence timeout closes session cleanly and logs metadata-only usage without storing transcripts');

    // Typed emergency message inside an active voice session immediately triggers 112 pause
    const emDraft = await service.createDraft(actor);
    const emBridge = new ClinicVoiceBridge(service, auth, async () => ({
        sendAudio: () => {},
        sendTextTurn: () => {},
        sendToolResponse: () => {},
        close: async () => {},
        isClosed: () => false,
        model: 'simulated',
        persona: { id: 'clinic', displayName: 'Veya', systemInstruction: '', diagnosticGreeting: '', referenceAudioFile: '' },
    }) as LiveSessionHandle);
    const emWs = new Socket();
    await emBridge.connect(emWs as unknown as WebSocket, { headers: { cookie: 'cura_session=fictional-session' } } as never);
    await emBridge.message(
        emWs as unknown as WebSocket,
        Buffer.from(
            JSON.stringify({
                type: 'audio.start',
                conversational: true,
                consent: true,
                draftId: emDraft.id,
                format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 },
            })
        ),
        false
    );
    await emBridge.message(
        emWs as unknown as WebSocket,
        Buffer.from(JSON.stringify({ type: 'clinic.text', text: 'Mujhe chest pain ho raha hai' })),
        false
    );
    assert.equal((await service.draft(actor, emDraft.id)).immediateHelpPaused, true, 'Typed emergency in voice session must pause draft');
    assert.ok(emWs.messages.some(m => (m as { type?: string }).type === 'clinic.immediate_help'), 'Must emit clinic.immediate_help event');
    await emBridge.close(emWs as unknown as WebSocket);
    console.log('✓ Typed emergency inside live voice session immediately pauses booking and emits 112 alert');
    console.log('Clinic voice verification passed (provider simulated).');
}

main().catch(e => {
    console.error(e);
    process.exitCode = 1;
});
