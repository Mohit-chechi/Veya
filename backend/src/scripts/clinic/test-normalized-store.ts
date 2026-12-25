import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ClinicService } from '../../services/clinic/clinic-service';
import { CLINIC_ID, DEFAULT_CLINIC } from '../../services/clinic/defaults';
import {
    NormalizedClinicStore,
    clinicDatabase,
    closeClinicDatabase,
    initialLedger,
} from '../../services/clinic/store';
import { getSharedMongoClient } from '../../services/db/mongo-client';
import { addDays, clinicDate, localInstant } from '../../services/clinic/time';
import { Actor } from '../../services/clinic/types';

async function main() {
    const origDb = process.env.CURAAI_DB_NAME;
    const testDbName = `veya_norm_test_${Date.now()}`;
    process.env.CURAAI_DB_NAME = testDbName;

    try {
        // 1. Single shared MongoClient per URI
        const uri = process.env.CURAAI_MONGODB_URI?.trim() || process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017';
        const c1 = await getSharedMongoClient(uri);
        const c2 = await getSharedMongoClient(uri);
        assert.strictEqual(c1, c2, 'CallSathi and Veya must share one MongoClient per URI');
        console.log('✓ Shared MongoClient returns identical pooled instance per URI');

        // 2. Seed a legacy single-doc `calendar` ledger and verify safe idempotent migration
        const db = await clinicDatabase();
        let day = addDays(clinicDate(), 2);
        while (new Date(`${day}T12:00:00Z`).getUTCDay() === 0) day = addDays(day, 1);
        const nowIso = new Date().toISOString();

        const legacy = initialLedger();
        legacy.version = 7;
        legacy.config = structuredClone(DEFAULT_CLINIC);
        legacy.patients.push({
            id: 'legacy-p1',
            clinicId: CLINIC_ID,
            name: 'Legacy Patient',
            contact: 'legacy@example.com',
            grantActorIds: ['patient-legacy'],
            createdBy: 'migration-test',
            createdAt: nowIso,
            demo: true,
        });
        legacy.appointments.push({
            id: 'legacy-a1',
            reference: 'CA-LEG00001',
            clinicId: CLINIC_ID,
            patientId: 'legacy-p1',
            patientName: 'Legacy Patient',
            contact: 'legacy@example.com',
            doctorId: 'dr-meera',
            visitType: 'consultation',
            date: day,
            start: localInstant(day, '10:00'),
            end: localInstant(day, '10:30'),
            fee: 700,
            source: 'manual_web',
            status: 'confirmed',
            concern: 'Migrated intake',
            bodyAreas: ['General / multiple areas'],
            intakeApproved: true,
            createdAt: nowIso,
            updatedAt: nowIso,
            version: 0,
            history: [{ at: nowIso, action: 'confirmed', actorId: 'migration-test' }],
            demo: true,
        });
        legacy.requests.push({
            id: 'legacy-r1',
            reference: 'CR-LEG00001',
            clinicId: CLINIC_ID,
            patientId: 'legacy-p1',
            patientName: 'Legacy Patient',
            category: 'billing',
            summary: 'Migrated request',
            desiredResolution: 'Copy receipt',
            replyChannel: 'Portal',
            status: 'received',
            createdAt: nowIso,
            updatedAt: nowIso,
            nextAction: 'Billing review',
            messages: [],
            history: [{ at: nowIso, actorId: 'migration-test', action: 'received' }],
            version: 0,
            demo: true,
        });
        await db.collection('calendar').insertOne(legacy as never);

        const store = new NormalizedClinicStore();
        const migrated = await store.read();
        assert.equal(migrated.version, 7);
        assert.equal(migrated.patients.length, 1);
        assert.equal(migrated.appointments.length, 1);
        assert.equal(migrated.requests.length, 1);
        assert.equal(await db.collection('calendar').countDocuments({ _id: CLINIC_ID as never }), 1, 'Legacy backup doc must be preserved');
        assert.equal(await db.collection('slot_locks').countDocuments({ appointmentId: 'legacy-a1' }), 2, '30-min appointment must hold 2x 15-min buckets');
        console.log('✓ Legacy calendar migrated into normalized collections with backup preserved & 2x 15-min slot locks');

        // 3. TTL indexes exist on drafts, operation_receipts, audit_events
        const draftIndexes = await db.collection('drafts').indexes();
        const receiptIndexes = await db.collection('operation_receipts').indexes();
        const eventIndexes = await db.collection('audit_events').indexes();
        assert.ok(draftIndexes.some(i => i.name === 'idx_drafts_ttl' && i.expireAfterSeconds === 0));
        assert.ok(receiptIndexes.some(i => i.name === 'idx_receipts_ttl' && i.expireAfterSeconds === 0));
        assert.ok(eventIndexes.some(i => i.name === 'idx_events_ttl' && i.expireAfterSeconds === 0));
        console.log('✓ TTL indexes verified on drafts, operation_receipts, and audit_events');

        // 4. Append-only audit event does NOT increment clinic_config.version
        const service = new ClinicService(store);
        const manager: Actor = { id: 'mgr', clinicId: CLINIC_ID, kind: 'staff', role: 'manager' };
        const beforeVersion = (await db.collection<{ _id: string; version: number }>('clinic_config').findOne({ _id: CLINIC_ID }))!.version;
        await service.recordView(manager, 'legacy-p1');
        const afterVersion = (await db.collection<{ _id: string; version: number }>('clinic_config').findOne({ _id: CLINIC_ID }))!.version;
        assert.equal(afterVersion, beforeVersion, 'appendAuditEvent must not bump clinic_config.version');
        assert.equal(await db.collection('audit_events').countDocuments({ type: 'record_viewed' }), 1);
        console.log('✓ Append-only audit event writes without bumping clinic_config.version');

        // 5. Partial-overlap booking blocked across 15-min buckets & cancel releases locks
        const desk: Actor = { id: 'desk', clinicId: CLINIC_ID, kind: 'staff', role: 'reception' };
        const cancelRes = await service.changeAppointment(desk, 'legacy-a1', 'cancel', randomUUID(), { version: 0, confirmed: true });
        assert.equal(cancelRes.status, 'cancelled');
        assert.equal(await db.collection('slot_locks').countDocuments({ appointmentId: 'legacy-a1' }), 0, 'Cancel must release all slot_locks');

        // Book two overlapping 30-min visits concurrently: 10:00-10:30 vs 10:15-10:45
        const p2 = await service.createPatient(desk, 'Race A');
        const p3 = await service.createPatient(desk, 'Race B');
        const prep = async (pid: string, time: string) => {
            let d = await service.createDraft(desk, 'dr-meera', true);
            d = await service.patchDraft(desk, d.id, d.version, { date: day, patientId: pid });
            d = await service.patchDraft(desk, d.id, d.version, { slot: localInstant(day, time) });
            return service.review(desk, d.id);
        };
        const dA = await prep(p2.id, '10:00');
        const dB = await prep(p3.id, '10:15');
        const race = await Promise.allSettled([
            service.confirm(desk, dA.id, dA.review!.token, randomUUID(), true),
            service.confirm(desk, dB.id, dB.review!.token, randomUUID(), true),
        ]);
        assert.equal(race.filter(r => r.status === 'fulfilled').length, 1, 'Exactly one overlapping booking must win');
        assert.equal(await db.collection('slot_locks').countDocuments({ doctorId: 'dr-meera' }), 2, 'Zero leaked slot locks after race');
        console.log('✓ Cancel releases locks and concurrent overlapping 30-min bookings produce 1 winner with zero leaks');

        // 6. Clean normalized DB drop
        await db.dropDatabase();
        console.log('\nAll TD-11 normalized MongoDB store tests PASSED.');
    } finally {
        await closeClinicDatabase();
        if (origDb === undefined) delete process.env.CURAAI_DB_NAME;
        else process.env.CURAAI_DB_NAME = origDb;
    }
}

main().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
