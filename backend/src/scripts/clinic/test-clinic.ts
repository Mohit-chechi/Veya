import assert from 'node:assert/strict';
import { ClinicService, slotsFor } from '../../services/clinic/clinic-service';
import { MemoryLedgerStore, NormalizedClinicStore, clinicDatabase, closeClinicDatabase } from '../../services/clinic/store';
import { Actor, Appointment, ClinicError } from '../../services/clinic/types';
import { addDays, clinicDate } from '../../services/clinic/time';
import { CLINIC_ID } from '../../services/clinic/defaults';
import 'dotenv/config';
async function suite(mongo: boolean) {
    const store = mongo ? new NormalizedClinicStore() : new MemoryLedgerStore();
    const service = new ClinicService(store);
    const alice: Actor = { id: 'alice', clinicId: CLINIC_ID, kind: 'patient', contact: 'alice@example.com' };
    const bob: Actor = { ...alice, id: 'bob', contact: 'bob@example.com' };
    const desk: Actor = { id: 'desk', clinicId: CLINIC_ID, kind: 'staff', role: 'reception' };
    const manager: Actor = { ...desk, id: 'manager', role: 'manager' };
    const alicePatient = await service.createPatient(alice, 'Asha Demo');
    const bobPatient = await service.createPatient(bob, 'Rohan Demo');
    let date = addDays(clinicDate(), 2);
    while (!slotsFor(await store.read(), 'dr-meera', date, 'consultation').length)
        date = addDays(date, 1);
    const available = await service.availability('dr-meera', date, 'consultation');
    const prepare = async (actor: Actor, patientId: string, start: string, reception = false) => { let d = await service.createDraft(actor, 'dr-meera', reception); d = await service.patchDraft(actor, d.id, d.version, { date, patientId }); d = await service.patchDraft(actor, d.id, d.version, { slot: start }); return service.review(actor, d.id); };
    const da = await prepare(alice, alicePatient.id, available[0].start);
    const db = await prepare(bob, bobPatient.id, available[0].start);
    const results = await Promise.allSettled([service.confirm(alice, da.id, da.review!.token, 'same-slot-alice', true), service.confirm(bob, db.id, db.review!.token, 'same-slot-bob', true)]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    console.log('✓ Concurrent manual bookings: one winner');
    const winner = results[0].status === 'fulfilled' ? alice : bob;
    const d = winner === alice ? da : db;
    const a = (results.find(r => r.status === 'fulfilled') as PromiseFulfilledResult<Appointment>).value;
    const retry = await service.confirm(winner, d.id, d.review!.token, winner === alice ? 'same-slot-alice' : 'same-slot-bob', true);
    assert.equal(retry.id, a.id);
    assert.equal((await store.read()).appointments.length, 1);
    console.log('✓ Lost response retry returns same saved reference');
    await assert.rejects(service.appointment(winner === alice ? bob : alice, a.id), (e: ClinicError) => e.status === 404);
    await assert.rejects(service.appointment({ ...winner, clinicId: 'other-clinic' }, a.id));
    console.log('✓ Patient and clinic ownership enforced');
    const receptionPatient = await service.createPatient(desk, 'Walk-in Demo', 'shared@example.com');
    const ds = await prepare(desk, receptionPatient.id, available[2].start, true);
    const reception = await service.confirm(desk, ds.id, ds.review!.token, 'desk-booking', true);
    assert.equal(reception.source, 'reception');
    const arrived = await service.changeAppointment(desk, reception.id, 'status', 'mark-arrived', { version: reception.version, confirmed: true, status: 'arrived' });
    assert.equal(arrived.status, 'arrived');
    console.log('✓ Reception booking and arrival share calendar');
    await assert.rejects(service.changeAppointment(winner, a.id, 'reschedule', 'bad-reschedule', { version: a.version, confirmed: true, slot: reception.start, date }));
    assert.equal((await service.appointment(winner, a.id)).start, a.start);
    console.log('✓ Failed reschedule preserves original');
    const editDraft = await prepare(winner, winner === alice ? alicePatient.id : bobPatient.id, available[4].start);
    const edited = await service.patchDraft(winner, editDraft.id, editDraft.version, { concern: 'Corrected note' });
    assert.equal(edited.review, undefined);
    await assert.rejects(service.confirm(winner, edited.id, editDraft.review!.token, 'changed-review', true));
    await assert.rejects(service.patchDraft(winner, edited.id, editDraft.version, { concern: 'Delayed AI' }, 'assistant'));
    console.log('✓ Changed review and stale AI are rejected');
    const config = structuredClone(await service.config());
    config.holidays.push(date);
    await assert.rejects(service.updateConfig(manager, config));
    console.log('✓ Schedule edits cannot displace existing visits');
    const cancel = await service.changeAppointment(winner, a.id, 'cancel', 'cancel-retry', { version: a.version, confirmed: true });
    const cancelAgain = await service.changeAppointment(winner, a.id, 'cancel', 'cancel-retry', { version: a.version, confirmed: true });
    assert.equal(cancel.version, cancelAgain.version);
    console.log('✓ Cancellation retry is idempotent');
    const patient = winner === alice ? alicePatient : bobPatient;
    const ticket = { patientId: patient.id, appointmentId: a.id, category: 'billing' as const, summary: 'Fictional duplicate invoice concern', desiredResolution: 'Please check invoice', replyChannel: 'Portal', confirmed: true };
    const r = await service.createRequest(winner, 'ticket-key', ticket);
    assert.equal((await service.createRequest(winner, 'ticket-key', ticket)).id, r.id);
    const billing: Actor = { ...desk, id: 'billing', role: 'billing' };
    await assert.rejects(service.request(desk, r.id));
    const update = await service.updateRequest(billing, r.id, 'billing-update', { version: r.version, text: 'Private processing note', private: true, assign: true });
    assert.equal((await service.request(winner, r.id)).messages.length, 0);
    const resolved = await service.updateRequest(billing, r.id, 'billing-resolve', { version: update.version, text: 'Invoice checked; resolved in this demo.', status: 'resolved' });
    assert.equal(resolved.status, 'resolved');
    const reopened = await service.updateRequest(winner, r.id, 'patient-reopen', { version: resolved.version, reopen: true, text: 'Issue remains in the demo.' });
    assert.equal(reopened.status, 'received');
    console.log('✓ Tickets, role isolation, private notes and reopening');
    const analytics = await service.analytics(manager, { from: date, to: date });
    assert.equal(analytics.counts.appointments, (await service.appointments(manager, { from: date, to: date })).length);
    console.log('✓ Analytics count equals filtered records');
}
async function main() { await suite(false); if (process.argv.includes('--mongo')) {
    const original = process.env.CURAAI_DB_NAME;
    process.env.CURAAI_DB_NAME = `curaai_test_${Date.now()}`;
    try {
        await suite(true);
        await (await clinicDatabase()).dropDatabase();
    }
    finally {
        await closeClinicDatabase();
        process.env.CURAAI_DB_NAME = original;
    }
} console.log('CuraAI workflow verification passed.'); }
main().catch(e => { console.error(e); process.exitCode = 1; });
