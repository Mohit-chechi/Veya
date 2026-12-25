import 'dotenv/config';
import assert from 'node:assert/strict';
import { CLINIC_ID } from '../../services/clinic/defaults';
import { ClinicService } from '../../services/clinic/clinic-service';
import { MemoryLedgerStore } from '../../services/clinic/store';
import { CompanionService, MemoryCompanionStore, MongoCompanionStore } from '../../services/clinic/companion';
import { clinicDatabase, closeClinicDatabase } from '../../services/clinic/store';
import { Actor, ClinicError } from '../../services/clinic/types';

async function runSuite(name: string, companionStore: MemoryCompanionStore | MongoCompanionStore) {
    const clinic = new ClinicService(new MemoryLedgerStore());
    const companion = new CompanionService(clinic, companionStore);

    const alice: Actor = { id: 'patient-alice', clinicId: CLINIC_ID, kind: 'patient', contact: 'alice@example.com' };
    const bob: Actor = { id: 'patient-bob', clinicId: CLINIC_ID, kind: 'patient', contact: 'bob@example.com' };
    const guest: Actor = { id: 'guest-1', clinicId: CLINIC_ID, kind: 'guest' };
    const reception: Actor = { id: 'r1', clinicId: CLINIC_ID, kind: 'staff', role: 'reception' };
    const manager: Actor = { id: 'm1', clinicId: CLINIC_ID, kind: 'staff', role: 'manager' };
    const billing: Actor = { id: 'b1', clinicId: CLINIC_ID, kind: 'staff', role: 'billing' };
    const records: Actor = { id: 'rec1', clinicId: CLINIC_ID, kind: 'staff', role: 'records' };
    const drMeera: Actor = { id: 'c1', clinicId: CLINIC_ID, kind: 'staff', role: 'clinical', doctorId: 'dr-meera' };
    const drArjun: Actor = { id: 'c2', clinicId: CLINIC_ID, kind: 'staff', role: 'clinical', doctorId: 'dr-arjun' };

    const alicePatient = await clinic.createPatient(alice, 'Alice V2');
    const bobPatient = await clinic.createPatient(bob, 'Bob V2');

    // 1. Invalid region rejected
    await assert.rejects(
        companion.createConcern(alice, {
            patientId: alicePatient.id,
            regionTag: 'Liver (fabricated)',
            description: 'Should be rejected',
        }),
        (e: ClinicError) => e.code === 'INVALID_REGION'
    );

    // 2. Patient creates private concern (shared with nobody)
    const c = await companion.createConcern(alice, {
        patientId: alicePatient.id,
        regionTag: 'Knee / leg',
        description: 'Occasional left knee stiffness after stairs.',
        patientReportedSeverity: 'mild',
        pattern: 'recurring',
    });
    assert.equal(c.provenance, 'patient');
    assert.deepEqual(c.sharedWithDoctorIds, []);

    // 3. RBAC isolation: reception, manager, billing, records, guest CANNOT read concerns
    for (const denied of [reception, manager, billing, records, guest]) {
        await assert.rejects(
            companion.listConcerns(denied),
            (e: ClinicError) => e.status === 401 || e.status === 403
        );
    }

    // 4. Cross-patient isolation: Bob sees zero of Alice's concerns and cannot edit/delete
    assert.equal((await companion.listConcerns(bob)).length, 0);
    await assert.rejects(companion.updateConcern(bob, c.id, { status: 'resolved' }), (e: ClinicError) => e.status === 404);
    await assert.rejects(companion.deleteConcern(bob, c.id), (e: ClinicError) => e.status === 404);

    // 5. Clinician sharing boundary: neither doctor sees unshared concern
    assert.equal((await companion.listConcerns(drMeera)).length, 0);
    assert.equal((await companion.listConcerns(drArjun)).length, 0);

    // Share explicitly with dr-meera ONLY
    await companion.updateConcern(alice, c.id, { sharedWithDoctorIds: ['dr-meera'] });
    assert.equal((await companion.listConcerns(drMeera)).length, 1);
    assert.equal((await companion.listConcerns(drArjun)).length, 0);

    // Unshare revokes immediately
    await companion.updateConcern(alice, c.id, { sharedWithDoctorIds: [] });
    assert.equal((await companion.listConcerns(drMeera)).length, 0);

    // 6. Health history, profile, privacy & notifications use real data only
    const history = await companion.healthHistory(alice);
    assert.ok(history.some(h => h.kind === 'concern' && h.source === 'patient'));
    assert.equal((await companion.healthHistory(bob)).some(h => h.id === `concern-${c.id}`), false);

    const savedProfile = await companion.saveProfile(alice, {
        preferredLanguage: 'hi-Latn',
        emergencyContactName: 'Demo Contact',
        inAppReminders: false,
    });
    assert.equal(savedProfile.preferredLanguage, 'hi-Latn');
    const notifs = await companion.notifications(alice);
    assert.equal(notifs.inAppReminders, false);
    assert.equal(notifs.items.length, 0);

    const privacy = await companion.privacySummary(alice);
    assert.equal(privacy.voiceRetention.rawAudioStored, false);
    assert.equal(privacy.voiceRetention.transcriptsStored, false);
    assert.equal(privacy.sharedConcerns.length, 1);

    // 7. Bob cannot create a concern on Alice's patientId
    await assert.rejects(
        companion.createConcern(bob, {
            patientId: alicePatient.id,
            regionTag: 'Chest',
            description: 'Attempted cross-patient write',
        }),
        (e: ClinicError) => e.status === 404
    );

    // Clean delete
    await companion.deleteConcern(alice, c.id);
    assert.equal((await companion.listConcerns(alice)).length, 0);
    assert.equal(bobPatient.clinicId, CLINIC_ID);
    console.log(`✓ [${name}] V2 companion RBAC, sharing toggle, cross-patient isolation, region check, and honest privacy passed`);
}

async function main() {
    await runSuite('memory', new MemoryCompanionStore());

    if (process.argv.includes('--mongo')) {
        const origDb = process.env.CURAAI_DB_NAME;
        process.env.CURAAI_DB_NAME = `veya_companion_test_${Date.now()}`;
        try {
            const db = await clinicDatabase();
            await runSuite('mongo', new MongoCompanionStore());
            await db.dropDatabase();
        } finally {
            await closeClinicDatabase();
            if (origDb === undefined) delete process.env.CURAAI_DB_NAME;
            else process.env.CURAAI_DB_NAME = origDb;
        }
    }
    console.log('\nAll V2 patient health companion tests PASSED.');
}

main().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
