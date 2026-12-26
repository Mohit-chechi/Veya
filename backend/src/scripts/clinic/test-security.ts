import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { WebSocket } from 'ws';
import { ClinicService } from '../../services/clinic/clinic-service';
import { MemoryLedgerStore } from '../../services/clinic/store';
import { ClinicAuth, MemoryAuthStore, hash } from '../../services/clinic/auth';
import { MemoryStaffAccountStore, hashPassword, listAllStaffSummaries, sanitizeStaffAccount } from '../../services/clinic/staff-accounts';
import { ClinicVoiceBridge } from '../../services/clinic/voice-bridge';
import { CLINIC_ID } from '../../services/clinic/defaults';
import { addDays, clinicDate } from '../../services/clinic/time';
import { type LiveSessionHandle, type OpenLiveSessionOptions } from '../../services/ai/gemini-live.service';

class Socket extends EventEmitter {
    readyState: number = WebSocket.OPEN;
    bufferedAmount = 0;
    messages: unknown[] = [];
    close() {
        this.readyState = WebSocket.CLOSED;
    }
    send(value: unknown) {
        this.messages.push(typeof value === 'string' ? JSON.parse(value) : value);
    }
}

/**
 * Mandatory V1 Security & Safety Regression Suite (VEYA_BUILD_SPEC.md Section 4):
 * 1. reception and manager cannot access clinical intake (concern, bodyAreas, intakeApproved).
 * 2. Patients cannot access another patient's profiles, appointments, drafts, or requests.
 * 3. Patients cannot read private staff messages (private: true).
 * 4. Expired or stale (draft.version mismatch) booking confirmation tokens fail cleanly.
 * 5. Duplicate/replayed confirmation calls never create duplicate appointments (and payload mismatch rejects 409).
 * 6. Clinic voice/booking flows never persist raw audio or transcripts.
 */
async function main() {
    const store = new MemoryLedgerStore();
    const service = new ClinicService(store);

    const alice = { id: 'patient-alice', clinicId: CLINIC_ID, kind: 'patient' as const, contact: 'alice@example.com' };
    const bob = { id: 'patient-bob', clinicId: CLINIC_ID, kind: 'patient' as const, contact: 'alice@example.com' }; // same contact string MUST NOT grant access!
    const reception = { id: 'staff-rec', clinicId: CLINIC_ID, kind: 'staff' as const, role: 'reception' as const };
    const manager = { id: 'staff-mgr', clinicId: CLINIC_ID, kind: 'staff' as const, role: 'manager' as const };
    const clinicalMeera = { id: 'staff-doc', clinicId: CLINIC_ID, kind: 'staff' as const, role: 'clinical' as const, doctorId: 'dr-meera' };

    const aliceProfile = await service.createPatient(alice, 'Alice Rao');
    const firstSlot = await service.earliestAvailability('dr-meera', addDays(clinicDate(), 1), 'consultation');
    assert.ok(firstSlot, 'Expected an open working day slot for test');
    const date = firstSlot.date;
    const slots = await service.availability('dr-meera', date, 'consultation');
    assert.ok(slots.length >= 2, 'Expected available slots for test');

    let draft = await service.createDraft(alice, 'dr-meera');
    draft = await service.patchDraft(alice, draft.id, draft.version, {
        patientId: aliceProfile.id,
        date,
        slot: slots[0].start,
        concern: 'Private clinical intake text',
        bodyAreas: ['Knee / leg'],
        intakeApproved: true,
    });
    const reviewed = await service.review(alice, draft.id);
    const token = reviewed.review!.token;

    // 4. Stale / expired confirmation tokens fail without booking
    const mutated = await service.patchDraft(alice, draft.id, reviewed.version, { concern: 'Edited after review' });
    assert.equal(mutated.review, undefined, 'Draft mutation must immediately invalidate review token');
    await assert.rejects(
        service.confirm(alice, draft.id, token, 'stale-key-1234', true),
        /Review the current details/i
    );
    assert.equal((await store.read()).appointments.length, 0);

    const reReviewed = await service.review(alice, draft.id);
    // Simulate expired token directly in store
    const ledgerSnapshot = await store.read();
    const targetDraft = ledgerSnapshot.drafts.find(d => d.id === draft.id)!;
    targetDraft.review!.expiresAt = new Date(Date.now() - 1000).toISOString();
    assert.equal(await store.compareAndSet(ledgerSnapshot.version, { ...ledgerSnapshot, version: ledgerSnapshot.version + 1 }), true);
    await assert.rejects(
        service.confirm(alice, draft.id, reReviewed.review!.token, 'expired-key-1234', true),
        /Review the current details/i
    );
    assert.equal((await store.read()).appointments.length, 0);
    console.log('✓ Test 4: Stale and expired confirmation tokens fail without booking');

    // 5. Duplicate / idempotent confirmation replay never creates duplicate appointments
    const freshReview = await service.review(alice, draft.id);
    const idempotencyKey = 'confirm-idemp-key-001';
    const firstConfirm = await service.confirm(alice, draft.id, freshReview.review!.token, idempotencyKey, true);
    const replayConfirm = await service.confirm(alice, draft.id, freshReview.review!.token, idempotencyKey, true);
    assert.equal(firstConfirm.id, replayConfirm.id);
    assert.equal((await store.read()).appointments.length, 1);
    await assert.rejects(
        service.confirm(alice, draft.id, 'different-token', idempotencyKey, true),
        /belongs to different details/i
    );
    console.log('✓ Test 5: Duplicate confirmation replays safely; mismatched key payload rejects 409');

    // 1. reception and manager CANNOT see clinical intake
    const recList = await service.appointments(reception);
    const recDetail = await service.appointment(reception, firstConfirm.id);
    const mgrList = await service.appointments(manager);
    const mgrDetail = await service.appointment(manager, firstConfirm.id);
    const docDetail = await service.appointment(clinicalMeera, firstConfirm.id);
    for (const view of [recList[0], recDetail, mgrList[0], mgrDetail]) {
        assert.equal(view.concern, '', 'Non-clinical role must not see concern');
        assert.deepEqual(view.bodyAreas, [], 'Non-clinical role must not see bodyAreas');
        assert.equal(view.intakeApproved, false, 'Non-clinical role must not see intakeApproved=true');
    }
    assert.equal(mgrList[0].contact, '', 'Manager must not see patient contact email on appointments');
    assert.equal(mgrDetail.contact, '', 'Manager detail must not see patient contact email');
    assert.equal(docDetail.contact, '', 'Clinical role must not see patient contact email on appointments');
    assert.equal(recDetail.contact, 'alice@example.com', 'Reception must keep contact email for clinic coordination');
    assert.equal(docDetail.concern, 'Edited after review', 'Assigned doctor must see approved intake');
    const mgrHistory = await service.patientHistory(manager, aliceProfile.id);
    assert.equal(mgrHistory.appointments[0].concern, '', 'Manager patientHistory must redact concern');
    console.log('✓ Test 1: reception and manager cannot access clinical intake');

    // 2. Patients CANNOT access another patient's profiles, appointments, drafts, or requests (even with matching contact string!)
    assert.equal((await service.patients(bob)).length, 0);
    assert.equal((await service.appointments(bob)).length, 0);
    await assert.rejects(service.appointment(bob, firstConfirm.id));
    await assert.rejects(service.draft(bob, draft.id));
    await assert.rejects(service.patientHistory(bob, aliceProfile.id));

    const reqRecord = await service.createRequest(alice, 'req-key-alice-001', {
        patientId: aliceProfile.id,
        appointmentId: firstConfirm.id,
        category: 'scheduling',
        summary: 'Need help adjusting pickup time',
        desiredResolution: 'Confirm arrival note',
        replyChannel: 'My clinic portal',
        confirmed: true,
    });
    await assert.rejects(service.request(bob, reqRecord.id));
    console.log('✓ Test 2: Cross-patient isolation enforced (matching contact confers zero access)');

    // 3. Patients CANNOT read private staff messages
    await service.updateRequest(reception, reqRecord.id, 'rec-private-note-001', {
        version: 0,
        text: 'INTERNAL ONLY: sensitive staff note',
        private: true,
    });
    await service.updateRequest(reception, reqRecord.id, 'rec-public-reply-001', {
        version: 1,
        text: 'Public reply visible to patient',
        private: false,
    });
    const aliceReqView = await service.request(alice, reqRecord.id);
    assert.equal(aliceReqView.messages.length, 1);
    assert.equal(aliceReqView.messages[0].text, 'Public reply visible to patient');
    assert.ok(!aliceReqView.messages.some(m => m.private));
    console.log('✓ Test 3: Private staff notes never leak to patient threads');

    // 6. Clinic voice/booking flows never persist raw audio or transcripts
    const authStore = new MemoryAuthStore();
    await authStore.saveSession({ _id: hash('sec-voice-token'), actor: alice, expiresAt: new Date(Date.now() + 60000) });
    const auth = new ClinicAuth(authStore, true);
    let providerOpts: OpenLiveSessionOptions | undefined;
    const bridge = new ClinicVoiceBridge(service, auth, async opts => {
        providerOpts = opts;
        return {
            sendAudio: () => {},
            sendTextTurn: () => {},
            sendToolResponse: () => {},
            close: async () => {},
            isClosed: () => false,
            model: 'simulated',
            persona: { id: 'test', displayName: 'Veya', systemInstruction: '', diagnosticGreeting: '', referenceAudioFile: '' },
        } as LiveSessionHandle;
    });
    const ws = new Socket();
    const voiceDraft = await service.createDraft(alice, 'dr-meera');
    await bridge.connect(ws as unknown as WebSocket, { headers: { cookie: 'cura_session=sec-voice-token' } } as never);
    await bridge.message(
        ws as unknown as WebSocket,
        Buffer.from(
            JSON.stringify({
                type: 'audio.start',
                conversational: true,
                consent: true,
                draftId: voiceDraft.id,
                format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 },
            })
        ),
        false
    );
    providerOpts?.onMessage?.({ serverContent: { inputTranscription: { text: 'Sensitive spoken symptom', finished: true } } } as never);
    await bridge.message(ws as unknown as WebSocket, Buffer.alloc(640), true);
    await bridge.close(ws as unknown as WebSocket);
    const finalLedger = JSON.stringify(await store.read());
    assert.ok(!finalLedger.includes('Sensitive spoken symptom'), 'Spoken transcript leaked into ledger');
    for (const forbidden of ['transcripts', 'call_audio', 'call_transcript_entries', 'calls']) {
        assert.ok(!(forbidden in (await store.read())), `Forbidden persistence key found: ${forbidden}`);
    }
    console.log('✓ Test 6: Clinic voice/booking flows persist zero raw audio or transcripts');

    // 7. Assigning an in-progress request preserves status (does not reset back to 'assigned')
    const moved = await service.updateRequest(reception, reqRecord.id, 'rec-inprog-001', {
        version: 2,
        status: 'in_progress',
        text: 'Checking pickup note with desk',
    });
    assert.equal(moved.status, 'in_progress');
    const reassigned = await service.updateRequest(manager, reqRecord.id, 'mgr-assign-001', {
        version: moved.version,
        assign: true,
    });
    assert.equal(reassigned.status, 'in_progress', 'Assigning an in_progress request must preserve its status');
    console.log('✓ Test 7: Request reassignment preserves active status');

    // 8. Clinical staff cannot reschedule an appointment to another doctor
    await assert.rejects(
        service.changeAppointment(clinicalMeera, firstConfirm.id, 'reschedule', 'doc-cross-resched-001', {
            version: firstConfirm.version,
            confirmed: true,
            doctorId: 'dr-arjun',
            date,
            slot: slots[1].start,
        }),
        /own schedule/i
    );
    console.log('✓ Test 8: Clinical cross-doctor reschedule blocked');

    // 9. Managed staff account auth blocks inactive accounts and never leaks hashes
    const staffStore = new MemoryStaffAccountStore();
    const creds = hashPassword('StrongPass!1234');
    await staffStore.save({
        _id: 'staff-test-1',
        id: 'staff-test-1',
        clinicId: CLINIC_ID,
        email: 'desk@veya.local',
        name: 'Front Desk',
        role: 'reception',
        status: 'inactive',
        salt: creds.salt,
        passwordHash: creds.passwordHash,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        createdBy: manager.id,
    });
    const managedSummaries = await listAllStaffSummaries(staffStore, false);
    assert.equal(managedSummaries.length, 1);
    assert.ok(!('passwordHash' in managedSummaries[0]) && !('salt' in managedSummaries[0]), 'Staff projection must strip passwordHash and salt');
    const sanitized = sanitizeStaffAccount((await staffStore.findById(CLINIC_ID, 'staff-test-1'))!);
    assert.ok(!('passwordHash' in sanitized));
    const managedAuth = new ClinicAuth(new MemoryAuthStore(), false, staffStore);
    const fakeRes = { cookie: () => {}, clearCookie: () => {} } as never;
    await assert.rejects(
        managedAuth.signIn({ headers: {} } as never, fakeRes, 'desk@veya.local', 'StrongPass!1234'),
        /deactivated/i
    );
    console.log('✓ Test 9: Inactive managed staff account blocked & hashes never exposed');

    // 10. Overview endpoint aggregates real scoped data without leaking clinical intake
    const mgrOverview = await service.overview(manager, date);
    assert.equal(mgrOverview.counts.visitsToday, 1);
    assert.equal(mgrOverview.counts.totalOpenBacklog, 1);
    assert.ok(mgrOverview.doctorWorkload.length >= 1);
    assert.ok(mgrOverview.arrivingSoon.every(a => a.concern === '' && a.contact === ''));
    console.log('✓ Test 10: Role-scoped overview aggregates real data & redacts intake/contact');

    console.log('\nAll 10 security, privacy, and backend regression tests PASSED.');
}

main().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
