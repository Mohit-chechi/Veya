import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { clinicDatabase, closeClinicDatabase, ledgerStore, mutateLedger } from '../../services/clinic/store';
import { DEFAULT_CLINIC } from '../../services/clinic/defaults';
import { addDays, clinicDate, localInstant } from '../../services/clinic/time';
import { hash } from '../../services/clinic/auth';
import { CLINIC_ID } from '../../services/clinic/defaults';

/**
 * Idempotent demo clinic seed + legacy "CuraAI" -> "Veya" branding refresh.
 * Fails closed if config.demo === false so real clinic data is never overwritten.
 */
async function main() {
    const db = await clinicDatabase();
    console.log(`Connected to clinic DB: ${db.databaseName}`);

    const summary = await mutateLedger(ledgerStore, ledger => {
        if (!ledger.config.demo) {
            throw new Error('Refusing to seed a non-demo clinic database (config.demo is false).');
        }

        let brandingUpdated = false;
        if (ledger.config.name.includes('CuraAI')) {
            ledger.config.name = DEFAULT_CLINIC.name;
            brandingUpdated = true;
        }
        if (ledger.config.immediateHelp.includes('CuraAI')) {
            ledger.config.immediateHelp = DEFAULT_CLINIC.immediateHelp;
            brandingUpdated = true;
        }

        // Idempotently append missing demo doctors without altering existing IDs or schedules.
        let doctorsAdded = 0;
        for (const doc of DEFAULT_CLINIC.doctors) {
            if (!ledger.config.doctors.some(existing => existing.id === doc.id)) {
                ledger.config.doctors.push({ ...doc, demo: true });
                doctorsAdded++;
            }
        }

        const today = clinicDate();
        let nextWorkDay = addDays(today, 1);
        while (new Date(`${nextWorkDay}T12:00:00Z`).getUTCDay() === 0) {
            nextWorkDay = addDays(nextWorkDay, 1);
        }
        const nowIso = new Date().toISOString();

        const demoEmail = 'patient.demo@example.com';
        const demoActorId = `patient-${hash(`${CLINIC_ID}:${demoEmail}`).slice(0, 24)}`;
        let demoPatient = ledger.patients.find(p => p.id === 'demo-patient-aarav');
        let patientsAdded = 0;
        if (!demoPatient) {
            demoPatient = {
                id: 'demo-patient-aarav',
                clinicId: CLINIC_ID,
                name: 'Aarav Patel (Demo)',
                contact: demoEmail,
                grantActorIds: [demoActorId],
                createdBy: 'seed-demo',
                createdAt: nowIso,
                demo: true,
            };
            ledger.patients.push(demoPatient);
            patientsAdded++;
        }

        let appointmentsAdded = 0;
        const seedVisits = [
            {
                ref: 'CA-DEMO0001',
                doctorId: 'dr-meera',
                visitType: 'consultation' as const,
                date: today,
                start: localInstant(today, '10:30'),
                end: localInstant(today, '11:00'),
                fee: 700,
                status: 'confirmed' as const,
                source: 'manual_web' as const,
                concern: 'Routine check-in (demo intake)',
                bodyAreas: ['General / multiple areas'],
                intakeApproved: true,
            },
            {
                ref: 'CA-DEMO0002',
                doctorId: 'dr-arjun',
                visitType: 'follow_up' as const,
                date: nextWorkDay,
                start: localInstant(nextWorkDay, '17:00'),
                end: localInstant(nextWorkDay, '17:15'),
                fee: 600,
                status: 'confirmed' as const,
                source: 'ai_web' as const,
                concern: 'Left knee follow-up (demo intake)',
                bodyAreas: ['Knee / leg'],
                intakeApproved: true,
            },
        ];

        for (const v of seedVisits) {
            if (ledger.appointments.some(a => a.reference === v.ref)) continue;
            const overlaps = ledger.appointments.some(
                a =>
                    a.doctorId === v.doctorId &&
                    ['confirmed', 'arrived', 'in_consultation', 'completed', 'no_show'].includes(a.status) &&
                    Date.parse(a.start) < Date.parse(v.end) &&
                    Date.parse(a.end) > Date.parse(v.start)
            );
            if (overlaps) continue;
            ledger.appointments.push({
                id: randomUUID(),
                reference: v.ref,
                clinicId: CLINIC_ID,
                patientId: demoPatient.id,
                patientName: demoPatient.name,
                contact: demoPatient.contact,
                doctorId: v.doctorId,
                visitType: v.visitType,
                date: v.date,
                start: v.start,
                end: v.end,
                fee: v.fee,
                source: v.source,
                status: v.status,
                concern: v.concern,
                bodyAreas: v.bodyAreas,
                intakeApproved: v.intakeApproved,
                createdAt: nowIso,
                updatedAt: nowIso,
                version: 0,
                history: [{ at: nowIso, action: 'confirmed', actorId: 'seed-demo' }],
                demo: true,
            });
            appointmentsAdded++;
        }

        let requestsAdded = 0;
        if (!ledger.requests.some(r => r.reference === 'CR-DEMO0001')) {
            ledger.requests.push({
                id: randomUUID(),
                reference: 'CR-DEMO0001',
                clinicId: CLINIC_ID,
                patientId: demoPatient.id,
                patientName: demoPatient.name,
                category: 'billing',
                summary: 'Demo billing request: copy of invoice receipt.',
                desiredResolution: 'Share copy via portal.',
                replyChannel: 'My clinic portal',
                amount: 700,
                status: 'waiting_clinic',
                createdAt: nowIso,
                updatedAt: nowIso,
                nextAction: 'Billing team to review',
                messages: [],
                history: [{ at: nowIso, actorId: 'seed-demo', action: 'received' }],
                version: 0,
                demo: true,
            });
            requestsAdded++;
        }

        if (!ledger.requests.some(r => r.reference === 'CR-DEMO0002')) {
            ledger.requests.push({
                id: randomUUID(),
                reference: 'CR-DEMO0002',
                clinicId: CLINIC_ID,
                patientId: demoPatient.id,
                patientName: demoPatient.name,
                category: 'scheduling',
                summary: 'Demo scheduling request: parking accessibility note for visit.',
                desiredResolution: 'Confirm reception directions.',
                replyChannel: 'My clinic portal',
                status: 'received',
                createdAt: nowIso,
                updatedAt: nowIso,
                nextAction: 'Reception to review',
                messages: [],
                history: [{ at: nowIso, actorId: 'seed-demo', action: 'received' }],
                version: 0,
                demo: true,
            });
            requestsAdded++;
        }

        return { brandingUpdated, doctorsAdded, patientsAdded, appointmentsAdded, requestsAdded };
    });

    console.log('Seed complete:', summary);
}

main()
    .catch(err => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => closeClinicDatabase());
