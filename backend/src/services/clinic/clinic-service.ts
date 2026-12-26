import { randomUUID } from 'node:crypto';
import { Actor, Appointment, AppointmentStatus, BookingDraft, ClinicConfig, ClinicError, ClinicLedger, ClinicRequest, Patient, RequestCategory, RequestStatus, Role, Slot, VisitType } from './types';
import { LedgerStore, ledgerStore, mutateLedger } from './store';
import { CLINIC_ID, DEFAULT_CLINIC } from './defaults';
import { addDays, clinicDate, localInstant, localTime, validDate } from './time';
import { hash } from './auth';
const now = () => new Date().toISOString();
const activeStatuses: AppointmentStatus[] = ['confirmed', 'arrived', 'in_consultation', 'completed', 'no_show'];
export function staff(actor: Actor, roles: Role[]) { if (actor.clinicId !== CLINIC_ID || actor.kind !== 'staff' || !actor.role || !roles.includes(actor.role))
    throw new ClinicError(403, 'FORBIDDEN', 'Your clinic role cannot perform this action.'); }
function scoped(actor: Actor) { if (actor.clinicId !== CLINIC_ID)
    throw new ClinicError(404, 'NOT_FOUND', 'Record not found.'); }
function patientAccess(l: ClinicLedger, actor: Actor, id: string): Patient { scoped(actor); const p = l.patients.find(p => p.id === id && p.clinicId === actor.clinicId); if (!p || (actor.kind !== 'staff' && !p.grantActorIds.includes(actor.id)))
    throw new ClinicError(404, 'NOT_FOUND', 'Patient record not found.'); return p; }
function appointmentAccess(l: ClinicLedger, actor: Actor, id: string): Appointment { const a = l.appointments.find(a => a.id === id && a.clinicId === actor.clinicId); if (!a)
    throw new ClinicError(404, 'NOT_FOUND', 'Appointment not found.'); patientAccess(l, actor, a.patientId); if (actor.kind === 'staff') {
    staff(actor, ['reception', 'clinical', 'manager']);
    if (actor.role === 'clinical' && actor.doctorId !== a.doctorId)
        throw new ClinicError(404, 'NOT_FOUND', 'Appointment not found.');
} return a; }
export function appointmentView(a: Appointment, actor: Actor) {
    if (actor.kind === 'staff' && actor.role !== 'clinical') {
        return {
            ...a,
            ...(actor.role !== 'reception' ? { contact: '' } : {}),
            concern: '',
            bodyAreas: [],
            intakeApproved: false,
        };
    }
    if (actor.kind === 'staff' && actor.role === 'clinical') {
        return {
            ...a,
            contact: '',
            concern: a.intakeApproved ? a.concern : '',
            bodyAreas: a.intakeApproved ? a.bodyAreas : [],
        };
    }
    return { ...a, concern: a.intakeApproved ? a.concern : '', bodyAreas: a.intakeApproved ? a.bodyAreas : [] };
}
export function slotsFor(l: ClinicLedger, doctorId: string, date: string, type: VisitType, excludeId?: string): Slot[] {
    const doctor = l.config.doctors.find(d => d.id === doctorId && d.active);
    if (!doctor || !validDate(date))
        throw new ClinicError(400, 'INVALID_SELECTION', 'Choose a doctor and valid date.');
    if (date < clinicDate() || date > addDays(clinicDate(), l.config.bookingWindowDays) || l.config.holidays.includes(date) || !doctor.days.includes(new Date(`${date}T12:00:00Z`).getUTCDay()))
        return [];
    const duration = doctor.durations[type] * 60000;
    const slots: Slot[] = [];
    for (const hours of doctor.hours) {
        const start = Date.parse(localInstant(date, hours.start));
        const stop = Date.parse(localInstant(date, hours.end));
        for (let time = start; time + duration <= stop; time += 15 * 60000) {
            const end = time + duration;
            if (time <= Date.now())
                continue;
            if (l.appointments.some(a => a.id !== excludeId && a.doctorId === doctorId && activeStatuses.includes(a.status) && Date.parse(a.start) < end && Date.parse(a.end) > time))
                continue;
            slots.push({ start: new Date(time).toISOString(), end: new Date(end).toISOString(), time: localTime(new Date(time).toISOString()), date, doctorId, fee: doctor.fees[type] });
        }
    }
    return slots;
}
function event(l: ClinicLedger, actor: Actor, type: string, details: Partial<ClinicLedger['events'][number]> = {}) { l.events.push({ ...details, id: randomUUID(), at: now(), actorId: actor.id, type }); }
function draftAccess(l: ClinicLedger, actor: Actor, id: string) { scoped(actor); const d = l.drafts.find(d => d.id === id && d.ownerId === actor.id && d.clinicId === actor.clinicId); if (!d)
    throw new ClinicError(404, 'NOT_FOUND', 'Booking draft not found.'); if (d.expiresAt < now() && !d.appointmentId)
    throw new ClinicError(410, 'DRAFT_EXPIRED', 'This draft expired. Start a new booking; existing confirmed visits are unchanged.'); return d; }
function clearPatientIntake(draft: BookingDraft) {
    delete draft.patientAge;
    delete draft.ageSkipped;
    draft.concern = '';
    draft.bodyAreas = [];
    draft.intakeApproved = false;
    delete draft.guidedConcern;
}
const material = (d: BookingDraft) => ({ doctorId: d.doctorId, visitType: d.visitType, date: d.date, slot: d.slot, patientId: d.patientId, patientName: d.patientName, patientAge: d.patientAge, concern: d.concern, bodyAreas: d.bodyAreas, intakeApproved: d.intakeApproved, source: d.source });
function replay<T>(l: ClinicLedger, actor: Actor, kind: string, key: string, fingerprint: string): T | undefined { const receipt = l.receipts.find(r => r.actorId === actor.id && r.key === key && r.kind === kind); if (!receipt)
    return; if (receipt.hash !== fingerprint)
    throw new ClinicError(409, 'KEY_REUSED', 'This retry key belongs to different details. Review the current action again.'); return structuredClone((receipt as typeof receipt & {
    result: T;
}).result); }
function receipt(l: ClinicLedger, actor: Actor, kind: string, key: string, fingerprint: string, result: unknown, resultId: string) { l.receipts.push({ key, actorId: actor.id, hash: fingerprint, kind, at: now(), resultId, ...{ result: structuredClone(result) } }); }
const REQUEST_CATEGORY_ROLES: Record<RequestCategory, Role[]> = {
    scheduling: ['reception', 'manager'],
    billing: ['billing', 'manager'],
    records: ['records'],
    complaint: ['manager'],
    clinical: ['clinical'],
};
function canAccessRequest(l: ClinicLedger, actor: Actor, r: ClinicRequest): boolean {
    if (actor.clinicId !== CLINIC_ID || r.clinicId !== actor.clinicId || actor.kind === 'guest')
        return false;
    if (actor.kind === 'staff') {
        if (!actor.role || !REQUEST_CATEGORY_ROLES[r.category].includes(actor.role))
            return false;
        if (r.category === 'clinical' && r.appointmentId && !l.appointments.some(a => a.id === r.appointmentId && a.doctorId === actor.doctorId))
            return false;
        return true;
    }
    return l.patients.some(p => p.id === r.patientId && p.clinicId === actor.clinicId && p.grantActorIds.includes(actor.id));
}
export class ClinicService {
    constructor(public store: LedgerStore = ledgerStore) { }
    async config() {
        return (await this.store.read()).config;
    }
    async availability(doctorId: string, date: string, type: VisitType) { return slotsFor(await this.store.read(), doctorId, date, type); }
    async earliestAvailability(doctorId: string, from: string, type: VisitType) {
        const ledger = await this.store.read();
        const today = clinicDate();
        const end = addDays(today, ledger.config.bookingWindowDays);
        for (let date = from > today ? from : today; date <= end; date = addDays(date, 1)) {
            const first = slotsFor(ledger, doctorId, date, type).sort((a, b) => a.start.localeCompare(b.start))[0];
            if (first) return first;
        }
    }
    async patients(actor: Actor, search = '') {
        if (actor.kind === 'guest')
            throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify your identity to open patient records.');
        const l = await this.store.read();
        scoped(actor);
        if (actor.kind === 'staff')
            staff(actor, ['reception', 'clinical', 'manager', 'records']);
        const nowIso = now();
        const assigned = new Set(l.appointments.filter(a => a.doctorId === actor.doctorId).map(a => a.patientId));
        return l.patients
            .filter(p => (actor.kind === 'staff' ? actor.role !== 'clinical' || assigned.has(p.id) : p.grantActorIds.includes(actor.id)))
            .filter(p => `${p.name} ${p.id} ${actor.kind === 'staff' && actor.role === 'reception' ? p.contact : ''}`.toLowerCase().includes(search.toLowerCase()))
            .map(p => {
                const scopedVisits = actor.role === 'records'
                    ? []
                    : l.appointments.filter(
                        a => a.patientId === p.id && (actor.kind !== 'staff' || actor.role !== 'clinical' || a.doctorId === actor.doctorId)
                    );
                const pastVisits = scopedVisits
                    .filter(a => a.start < nowIso && a.status !== 'cancelled')
                    .sort((a, b) => b.start.localeCompare(a.start));
                const futureVisits = scopedVisits
                    .filter(a => a.start >= nowIso && a.status === 'confirmed')
                    .sort((a, b) => a.start.localeCompare(b.start));
                const openRequestsCount = l.requests.filter(
                    r => r.patientId === p.id && canAccessRequest(l, actor, r) && !['resolved', 'completed'].includes(r.status)
                ).length;
                return {
                    id: p.id,
                    name: p.name,
                    ...(actor.kind === 'staff' && actor.role === 'reception' ? { contact: p.contact } : {}),
                    createdAt: p.createdAt,
                    visitCount: scopedVisits.length,
                    ...(pastVisits[0] ? { lastVisitDate: pastVisits[0].start } : {}),
                    ...(futureVisits[0] ? { nextVisitDate: futureVisits[0].start } : {}),
                    openRequestsCount,
                };
            });
    }
    async createPatient(actor: Actor, name: string, contact?: string) { scoped(actor); if (actor.kind === 'guest')
        throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify your contact before adding a patient.'); if (actor.kind === 'staff')
        staff(actor, ['reception']); return mutateLedger(this.store, l => { const p: Patient = { id: randomUUID(), clinicId: actor.clinicId, name, contact: actor.kind === 'patient' ? actor.contact || '' : contact || '', grantActorIds: actor.kind === 'patient' ? [actor.id] : [], createdBy: actor.id, createdAt: now(), demo: l.config.demo }; l.patients.push(p); return p; }); }
    async adoptDrafts(previousOwner: string, actor: Actor) { await mutateLedger(this.store, l => { for (const d of l.drafts.filter(d => d.ownerId === previousOwner && d.clinicId === actor.clinicId)) {
        d.ownerId = actor.id;
        d.review = undefined;
        d.version++;
    } }); }
    async createDraft(actor: Actor, doctorId?: string, reception = false, purpose: 'appointment' | 'request' = 'appointment') { scoped(actor); if (reception)
        staff(actor, ['reception']); return mutateLedger(this.store, l => { l.drafts = l.drafts.filter(d => d.expiresAt > now() || d.appointmentId); const d: BookingDraft = { id: randomUUID(), clinicId: actor.clinicId, ownerId: actor.id, purpose, version: 0, doctorId: doctorId || l.config.doctors.find(d => d.active)!.id, visitType: 'consultation', date: clinicDate(), slot: '', patientId: '', patientName: '', concern: '', bodyAreas: [], intakeApproved: false, source: reception ? 'reception' : 'manual_web', provenance: doctorId ? { doctorId: 'patient' } : {}, expiresAt: new Date(Date.now() + 3600000).toISOString() }; l.drafts.push(d); event(l, actor, purpose === 'request' ? 'request_intake_started' : 'booking_started', { recordId: d.id, source: d.source, doctorId: d.doctorId }); return d; }); }
    async draft(actor: Actor, id: string) { return draftAccess(await this.store.read(), actor, id); }
    async selectGuidedPatient(actor: Actor, id: string, version: number, name: string, create: boolean) {
        if (actor.kind !== 'patient') throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Sign in to choose a patient.');
        return mutateLedger(this.store, ledger => {
            const draft = draftAccess(ledger, actor, id);
            if (draft.version !== version || draft.appointmentId) throw new ClinicError(409, 'DRAFT_CHANGED', 'Your latest choice is kept.');
            const key = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
            const matches = ledger.patients.filter(patient => patient.clinicId === actor.clinicId && patient.grantActorIds.includes(actor.id) && key(patient.name) === key(name));
            if (matches.length > 1 || (!matches.length && !create)) throw new ClinicError(409, 'PATIENT_CHOICE_REQUIRED', 'Choose the patient on screen.');
            const patient = matches[0] ?? { id: randomUUID(), clinicId: actor.clinicId, name, contact: actor.contact || '', grantActorIds: [actor.id], createdBy: actor.id, createdAt: now(), demo: ledger.config.demo };
            if (!matches.length) ledger.patients.push(patient);
            if (draft.patientId && draft.patientId !== patient.id) clearPatientIntake(draft);
            draft.patientId = patient.id;
            draft.patientName = patient.name;
            delete draft.guidedPatientNeedsName;
            draft.provenance.patientId = 'assistant';
            draft.source = 'ai_web';
            draft.review = undefined;
            draft.version++;
            return draft;
        });
    }
    async latestDraft(actor: Actor) { scoped(actor); const l = await this.store.read(); return l.drafts.filter(d => d.ownerId === actor.id && d.expiresAt > now() && d.purpose !== 'request').at(-1) ?? null; }
    async patchDraft(actor: Actor, id: string, version: number, patch: Partial<Omit<BookingDraft, 'patientAge'>> & { patientAge?: number | null }, origin: 'patient' | 'assistant' = 'patient') {
        return mutateLedger(this.store, l => {
            const d = draftAccess(l, actor, id);
            if (d.appointmentId)
                throw new ClinicError(409, 'ALREADY_CONFIRMED', 'This visit is already confirmed. Manage the saved appointment.');
            if (d.version !== version)
                throw new ClinicError(409, 'DRAFT_CHANGED', 'Your latest edit is kept. Refresh the current draft before applying this change.');
            const previous = { doctorId: d.doctorId, date: d.date, visitType: d.visitType, patientId: d.patientId };
            for (const [key, value] of Object.entries(patch)) {
                if (!['doctorId', 'visitType', 'date', 'slot', 'patientId', 'patientName', 'concern', 'bodyAreas', 'intakeApproved', 'source', 'guidedConcern', 'guidedPatientNeedsName', 'patientAge', 'ageSkipped'].includes(key) || (key.startsWith('guided') && origin !== 'assistant'))
                    continue;
                if (key === 'source') {
                    if (actor.kind === 'staff') {
                        if (value !== 'reception' && value !== 'walk_in')
                            throw new ClinicError(400, 'INVALID_SOURCE', 'Choose reception or walk-in.');
                        staff(actor, ['reception']);
                    }
                    else if (value !== 'ai_web')
                        continue;
                }
                if (key === 'patientAge' && value === null) {
                    delete d.patientAge;
                } else {
                    (d as unknown as Record<string, unknown>)[key] = value;
                }
                d.provenance[key] = origin;
            }
            if (d.patientAge !== undefined && (!Number.isInteger(d.patientAge) || d.patientAge < 0 || d.patientAge > 120))
                throw new ClinicError(400, 'INVALID_AGE', 'Age must be between 0 and 120, or skipped.');
            if (previous.patientId && previous.patientId !== d.patientId) clearPatientIntake(d);
            if (d.patientId) {
                const p = patientAccess(l, actor, d.patientId);
                d.patientName = p.name;
                delete d.guidedPatientNeedsName;
            } else if (patch.patientId === '') {
                d.patientName = '';
                if (previous.patientId && d.guidedPatientNeedsName) clearPatientIntake(d);
            }
            if (!l.config.doctors.some(doc => doc.id === d.doctorId && doc.active) || !validDate(d.date))
                throw new ClinicError(400, 'INVALID_SELECTION', 'Choose an active doctor and valid date.');
            if (d.bodyAreas.some(t => !l.config.bodyAreas.includes(t)))
                throw new ClinicError(400, 'INVALID_TAG', 'Choose a clinic body-area tag, or remove it.');
            if (patch.slot === undefined && (previous.doctorId !== d.doctorId || previous.date !== d.date || previous.visitType !== d.visitType))
                d.slot = '';
            if (d.slot && !slotsFor(l, d.doctorId, d.date, d.visitType).some(s => s.start === d.slot))
                d.slot = '';
            d.review = undefined;
            d.version++;
            d.expiresAt = new Date(Date.now() + 3600000).toISOString();
            return d;
        });
    }
    async pauseForImmediateHelp(actor: Actor, id: string) { return mutateLedger(this.store, l => { const d = draftAccess(l, actor, id); d.immediateHelpPaused = true; d.review = undefined; d.version++; event(l, actor, 'ai_handoff', { recordId: id, reason: 'immediate_help', doctorId: d.doctorId }); return d; }); }
    async acknowledgeImmediateHelp(actor: Actor, id: string) { return mutateLedger(this.store, l => { const d = draftAccess(l, actor, id); d.immediateHelpPaused = false; d.review = undefined; d.version++; return d; }); }
    async review(actor: Actor, id: string, expectedVersion?: number) { if (actor.kind === 'guest')
        throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify your contact before reviewing this booking.'); return mutateLedger(this.store, l => { const d = draftAccess(l, actor, id); if (d.immediateHelpPaused) throw new ClinicError(409, 'IMMEDIATE_HELP', 'Immediate help comes first. Read the clinic message and acknowledge before routine booking.'); if (d.appointmentId)
        return d; if (expectedVersion !== undefined && d.version !== expectedVersion) throw new ClinicError(409, 'DRAFT_CHANGED', 'Your choices changed. Review the current appointment.'); patientAccess(l, actor, d.patientId); if (!d.slot || !slotsFor(l, d.doctorId, d.date, d.visitType).some(s => s.start === d.slot))
        throw new ClinicError(409, 'SLOT_UNAVAILABLE', 'That slot is no longer available. Choose a refreshed slot.'); d.review = { token: randomUUID(), version: d.version, actorId: actor.id, hash: hash(JSON.stringify(material(d))), expiresAt: new Date(Date.now() + 600000).toISOString() }; event(l, actor, 'booking_reviewed', { recordId: d.id, doctorId: d.doctorId, source: d.source }); return d; }); }
    async confirm(actor: Actor, id: string, token: string, key: string, confirmed: boolean) {
        if (actor.kind === 'guest')
            throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify your contact before confirming.');
        if (actor.kind === 'staff') staff(actor, ['reception']);
        const fingerprint = hash(JSON.stringify({ id, token, confirmed }));
        return mutateLedger(this.store, l => {
            const d = draftAccess(l, actor, id);
            patientAccess(l, actor, d.patientId);
            const cached = replay<Appointment>(l, actor, 'confirm', key, fingerprint);
            if (cached)
                return cached;
            if (d.appointmentId) {
                if (!confirmed) throw new ClinicError(409, 'NEEDS_CONFIRMATION', 'Confirm the reviewed action.');
                const existing = appointmentAccess(l, actor, d.appointmentId);
                if (d.review?.token !== token)
                    throw new ClinicError(409, 'REVIEW_CHANGED', 'Open the saved appointment.');
                return existing;
            }
            if (d.immediateHelpPaused) throw new ClinicError(409, 'IMMEDIATE_HELP', 'Routine booking is paused. Call 112 if you need immediate help.');
            if (!confirmed || !d.review || d.review.token !== token || d.review.version !== d.version || d.review.actorId !== actor.id || d.review.expiresAt < now() || d.review.hash !== hash(JSON.stringify(material(d))))
                throw new ClinicError(409, 'NEEDS_CONFIRMATION', 'Review the current details and explicitly confirm them.');
            const slot = slotsFor(l, d.doctorId, d.date, d.visitType).find(s => s.start === d.slot);
            if (!slot)
                throw new ClinicError(409, 'SLOT_UNAVAILABLE', 'Another patient took this slot. Nothing was booked; choose a new slot.');
            if (d.source === 'walk_in' && d.date !== clinicDate())
                throw new ClinicError(400, 'INVALID_WALK_IN', 'Walk-ins must be registered for today.');
            const p = patientAccess(l, actor, d.patientId);
            const a: Appointment = { id: randomUUID(), reference: `CA-${randomUUID().slice(0, 8).toUpperCase()}`, clinicId: actor.clinicId, patientId: p.id, patientName: p.name, patientAge: d.patientAge, contact: p.contact, doctorId: d.doctorId, visitType: d.visitType, date: d.date, start: slot.start, end: slot.end, fee: slot.fee, concern: d.intakeApproved ? d.concern : '', bodyAreas: d.intakeApproved ? d.bodyAreas : [], intakeApproved: d.intakeApproved, source: d.source, status: 'confirmed', createdAt: now(), updatedAt: now(), version: 0, history: [{ at: now(), action: 'confirmed', actorId: actor.id }], demo: l.config.demo };
            l.appointments.push(a);
            d.appointmentId = a.id;
            receipt(l, actor, 'confirm', key, fingerprint, a, a.id);
            event(l, actor, 'booking_confirmed', { recordId: a.id, source: a.source, doctorId: a.doctorId });
            return a;
        });
    }
    async appointments(actor: Actor, filter: Record<string, string> = {}) { if (actor.kind === 'guest')
        throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify identity to open private appointments.'); const l = await this.store.read(); scoped(actor); if (actor.kind === 'staff')
        staff(actor, ['reception', 'clinical', 'manager']); const granted = new Set(l.patients.filter(p => p.grantActorIds.includes(actor.id)).map(p => p.id)); let rows = l.appointments.filter(a => actor.kind === 'staff' ? actor.role !== 'clinical' || actor.doctorId === a.doctorId : granted.has(a.patientId)); rows = rows.filter(a => (!filter.date || a.date === filter.date) && (!filter.from || a.date >= filter.from) && (!filter.to || a.date <= filter.to) && (!filter.doctorId || a.doctorId === filter.doctorId) && (!filter.status || a.status === filter.status) && (!filter.source || a.source === filter.source) && (!filter.visitType || a.visitType === filter.visitType) && (!filter.patientId || a.patientId === filter.patientId) && (!filter.unknownAttendance || !['completed', 'no_show', 'cancelled'].includes(a.status)) && (!filter.knownAttendance || ['completed', 'no_show'].includes(a.status) && a.end < now()) && (!filter.search || `${a.patientName} ${a.reference}`.toLowerCase().includes(filter.search.toLowerCase()))); rows.sort((a, b) => a.start.localeCompare(b.start)); return rows.map(a => appointmentView(a, actor)); }
    async appointment(actor: Actor, id: string) { return appointmentView(appointmentAccess(await this.store.read(), actor, id), actor); }
    async changeAppointment(actor: Actor, id: string, action: 'cancel' | 'reschedule' | 'status', key: string, details: {
        version: number;
        confirmed: boolean;
        doctorId?: string;
        date?: string;
        slot?: string;
        status?: AppointmentStatus;
    }) {
        const fingerprint = hash(JSON.stringify({ id, action, details }));
        return mutateLedger(this.store, l => {
            const a = appointmentAccess(l, actor, id);
            const cached = replay<Appointment>(l, actor, action, key, fingerprint);
            if (cached)
                return cached;
            if (!details.confirmed)
                throw new ClinicError(409, 'NEEDS_CONFIRMATION', 'Confirm this change after reviewing it.');
            if (a.version !== details.version)
                throw new ClinicError(409, 'APPOINTMENT_CHANGED', 'The appointment changed. Refresh before making another change.');
            if (action === 'status') {
                staff(actor, ['reception', 'clinical']);
                const next = details.status!;
                const transitions: Record<AppointmentStatus, AppointmentStatus[]> = { confirmed: ['arrived', 'no_show'], arrived: ['in_consultation'], in_consultation: ['completed'], completed: [], cancelled: [], no_show: [] };
                if (!transitions[a.status].includes(next))
                    throw new ClinicError(409, 'INVALID_STATUS', 'That status change is not available.');
                if (['in_consultation', 'completed'].includes(next))
                    staff(actor, ['clinical']);
                if (next === 'no_show' && Date.parse(a.end) > Date.now())
                    throw new ClinicError(409, 'TOO_EARLY', 'A future visit cannot be marked no-show.');
                a.status = next;
            }
            else {
                if (!['confirmed'].includes(a.status))
                    throw new ClinicError(409, 'CHANGE_UNAVAILABLE', 'Contact reception to change this visit.');
                if (Date.parse(a.start) - Date.now() < l.config.cancellationHours * 3600000)
                    throw new ClinicError(409, 'CUTOFF_PASSED', 'The change cut-off has passed. Contact reception; your booking is unchanged.');
                if (action === 'cancel')
                    a.status = 'cancelled';
                else {
                    const targetDoctor = details.doctorId || a.doctorId;
                    if (actor.kind === 'staff' && actor.role === 'clinical' && targetDoctor !== actor.doctorId)
                        throw new ClinicError(403, 'FORBIDDEN', 'Clinical staff can reschedule only within their own schedule.');
                    const targetDate = details.date || a.date;
                    const slot = slotsFor(l, targetDoctor, targetDate, a.visitType, a.id).find(s => s.start === details.slot);
                    if (!slot)
                        throw new ClinicError(409, 'SLOT_UNAVAILABLE', 'The proposed slot is unavailable. Your original appointment is unchanged.');
                    a.history.push({ at: now(), actorId: actor.id, action: 'previous_slot', detail: `${a.start} · ${a.doctorId}` });
                    Object.assign(a, { doctorId: targetDoctor, date: targetDate, start: slot.start, end: slot.end, fee: slot.fee });
                }
            }
            a.version++;
            a.updatedAt = now();
            a.history.push({ at: now(), actorId: actor.id, action: action === 'status' ? a.status : action });
            receipt(l, actor, action, key, fingerprint, a, a.id);
            event(l, actor, action === 'status' ? a.status : action, { recordId: a.id, doctorId: a.doctorId, source: a.source });
            return a;
        });
    }
    async updateConfig(actor: Actor, config: ClinicConfig) { staff(actor, ['manager']); return mutateLedger(this.store, l => { if (config.id !== l.config.id || config.timezone !== 'Asia/Kolkata')
        throw new ClinicError(400, 'INVALID_CLINIC', 'Clinic scope and timezone cannot be changed.'); for (const a of l.appointments.filter(a => ['confirmed', 'arrived', 'in_consultation'].includes(a.status) && a.end > now())) {
        const d = config.doctors.find(d => d.id === a.doctorId && d.active);
        if (!d || config.holidays.includes(a.date) || !d.days.includes(new Date(`${a.date}T12:00Z`).getUTCDay()) || !d.hours.some(h => localTime(a.start) >= h.start && localTime(a.end) <= h.end))
            throw new ClinicError(409, 'EXISTING_BOOKINGS', 'These hours or closures conflict with confirmed appointments. Resolve those visits first; settings were not changed.');
    } l.config = config; for (const d of l.drafts)
        d.review = undefined; event(l, actor, 'settings_changed'); return config; }); }
    async recordEvent(actor: Actor, type: string, recordId?: string, reason?: string) { return mutateLedger(this.store, l => { scoped(actor); if (recordId && !l.drafts.some(d => d.id === recordId && d.ownerId === actor.id) && !l.appointments.some(a => a.id === recordId && l.patients.some(p => p.id === a.patientId && p.grantActorIds.includes(actor.id))))
        throw new ClinicError(404, 'NOT_FOUND', 'Record not found.'); const draft = l.drafts.find(d => d.id === recordId); const visit = l.appointments.find(a => a.id === recordId); event(l, actor, type, { recordId, reason, doctorId: draft?.doctorId || visit?.doctorId, source: draft?.source || visit?.source }); }); }
    private requestAccess(l: ClinicLedger, actor: Actor, id: string) { scoped(actor); const r = l.requests.find(r => r.id === id && r.clinicId === actor.clinicId); if (!r)
        throw new ClinicError(404, 'NOT_FOUND', 'Request not found.'); if (actor.kind === 'guest')
        throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify identity to access requests.'); if (!canAccessRequest(l, actor, r))
        throw new ClinicError(404, 'NOT_FOUND', 'Request not found.'); return r; }
    async createRequest(actor: Actor, key: string, data: {
        patientId: string;
        appointmentId?: string;
        category: RequestCategory;
        summary: string;
        desiredResolution: string;
        replyChannel: string;
        amount?: number;
        confirmed: boolean;
    }) {
        if (actor.kind !== 'patient')
            throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify your identity to submit a request.');
        const fingerprint = hash(JSON.stringify(data));
        return mutateLedger(this.store, l => {
            const p = patientAccess(l, actor, data.patientId);
            const cached = replay<ClinicRequest>(l, actor, 'request', key, fingerprint);
            if (cached)
                return cached;
            if (!data.confirmed)
                throw new ClinicError(409, 'NEEDS_CONFIRMATION', 'Review and confirm your request.');
            if (data.appointmentId) {
                const a = appointmentAccess(l, actor, data.appointmentId);
                if (a.patientId !== p.id)
                    throw new ClinicError(400, 'WRONG_PATIENT', 'Select a visit for this patient.');
            }
            const r: ClinicRequest = { id: randomUUID(), reference: `CR-${randomUUID().slice(0, 8).toUpperCase()}`, clinicId: actor.clinicId, patientId: p.id, patientName: p.name, appointmentId: data.appointmentId, category: data.category, summary: data.summary, desiredResolution: data.desiredResolution, replyChannel: data.replyChannel, amount: data.category === 'billing' ? data.amount : undefined, status: 'received', createdAt: now(), updatedAt: now(), nextAction: data.category === 'clinical' ? 'Clinical team to review and contact you' : `${data.category === 'billing' ? 'Billing team' : data.category === 'records' ? 'Records team' : data.category === 'complaint' ? 'Clinic manager' : 'Reception'} to review`, messages: [], history: [{ at: now(), actorId: actor.id, action: 'received' }], version: 0, demo: l.config.demo };
            l.requests.push(r);
            receipt(l, actor, 'request', key, fingerprint, r, r.id);
            event(l, actor, 'request_received', { recordId: r.id, category: r.category });
            return r;
        });
    }
    async requests(actor: Actor, filter: Record<string, string> = {}) { if (actor.kind === 'guest')
        throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify identity to open private requests.'); const l = await this.store.read(); const rows = l.requests.filter(r => canAccessRequest(l, actor, r)).filter(r => (!filter.category || r.category === filter.category) && (!filter.status || r.status === filter.status) && (!filter.patientId || r.patientId === filter.patientId) && (!filter.owner || (filter.owner === 'unassigned' ? !r.ownerId : r.ownerId === filter.owner)) && (!filter.from || clinicDate(new Date(r.createdAt)) >= filter.from) && (!filter.to || clinicDate(new Date(r.createdAt)) <= filter.to) && (!filter.open || !['resolved', 'completed'].includes(r.status)) && (!filter.responded || !!r.firstHumanResponseAt) && (!filter.resolved || !!r.resolvedAt) && (!filter.age || (filter.age === 'under_24_hours' ? Date.now()-Date.parse(r.createdAt) < 86400000 : filter.age === '24_to_72_hours' ? Date.now()-Date.parse(r.createdAt) >= 86400000 && Date.now()-Date.parse(r.createdAt) < 259200000 : Date.now()-Date.parse(r.createdAt) >= 259200000)) && (!filter.search || `${r.reference} ${r.patientName} ${r.summary}`.toLowerCase().includes(filter.search.toLowerCase()))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); return rows.map(r => this.requestView(r, actor)); }
    private requestView(r: ClinicRequest, actor: Actor) { return { ...r, messages: r.messages.filter(m => actor.kind === 'staff' || !m.private) }; }
    async request(actor: Actor, id: string) { return this.requestView(this.requestAccess(await this.store.read(), actor, id), actor); }
    async updateRequest(actor: Actor, id: string, key: string, data: {
        version: number;
        text?: string;
        private?: boolean;
        status?: RequestStatus;
        assign?: boolean;
        nextAction?: string;
        reopen?: boolean;
    }) {
        const fingerprint = hash(JSON.stringify({ id, data }));
        return mutateLedger(this.store, l => {
            const r = this.requestAccess(l, actor, id);
            const cached = replay<ClinicRequest>(l, actor, 'request_update', key, fingerprint);
            if (cached)
                return this.requestView(cached, actor);
            if (data.version !== r.version)
                throw new ClinicError(409, 'REQUEST_CHANGED', 'The request changed. Refresh before sending your update.');
            if (actor.kind !== 'staff' && (data.private || data.assign || data.status || data.nextAction))
                throw new ClinicError(403, 'FORBIDDEN', 'Only the responsible clinic team can change this field.');
            if (data.reopen) {
                if (!['resolved', 'completed'].includes(r.status))
                    throw new ClinicError(409, 'NOT_RESOLVED', 'This request is already open.');
                r.status = 'received';
                r.resolvedAt = undefined;
                event(l, actor, 'request_reopened', { recordId: id, category: r.category });
            }
            if (data.assign) {
                if (['resolved', 'completed'].includes(r.status))
                    throw new ClinicError(409, 'ALREADY_CLOSED', 'Reopen this request before reassigning it.');
                r.ownerId = actor.id;
                if (r.status === 'received')
                    r.status = 'assigned';
            }
            if (data.status) {
                const clinical: RequestStatus[] = ['assigned', 'contact_attempted', 'waiting_clinic', 'completed'];
                const support: RequestStatus[] = ['assigned', 'in_progress', 'waiting_patient', 'waiting_clinic', 'resolved'];
                if (!(r.category === 'clinical' ? clinical : support).includes(data.status))
                    throw new ClinicError(400, 'INVALID_STATUS', 'That status is not available for this queue.');
                if (['resolved', 'completed'].includes(data.status) && !data.text?.trim())
                    throw new ClinicError(400, 'OUTCOME_REQUIRED', 'Record the resolution or callback outcome before closing.');
                r.status = data.status;
                if (['resolved', 'completed'].includes(r.status)) {
                    r.resolvedAt = now();
                    event(l, actor, 'request_resolved', { recordId: id, category: r.category });
                }
            }
            if (data.text) {
                r.messages.push({ id: randomUUID(), at: now(), actorId: actor.id, author: actor.kind === 'staff' ? `${actor.role} team` : 'Patient', text: data.text, private: data.private === true });
                if (actor.kind === 'staff' && !data.private && !r.firstHumanResponseAt) {
                    r.firstHumanResponseAt = now();
                    event(l, actor, 'human_response', { recordId: id, category: r.category });
                }
            }
            if (data.nextAction)
                r.nextAction = data.nextAction;
            r.updatedAt = now();
            r.version++;
            r.history.push({ at: now(), action: data.reopen ? 'reopened' : r.status, actorId: actor.id });
            receipt(l, actor, 'request_update', key, fingerprint, r, id);
            return this.requestView(r, actor);
        });
    }
    // Single ledger read with zero write/CAS mutation on GET. Append-only view audit lands with V2 collection split.
    async patientHistory(actor: Actor, id: string) {
        if (actor.kind === 'guest')
            throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify identity to open patient records.');
        const l = await this.store.read();
        if (actor.kind === 'staff')
            staff(actor, ['reception', 'clinical', 'manager', 'records']);
        const p = patientAccess(l, actor, id);
        if (actor.kind === 'staff' && actor.role === 'clinical' && !l.appointments.some(a => a.patientId === id && a.doctorId === actor.doctorId))
            throw new ClinicError(404, 'NOT_FOUND', 'Patient not found.');
        const appointments = actor.role === 'records'
            ? []
            : l.appointments
                .filter(a => a.patientId === id && (actor.kind !== 'staff' || actor.role !== 'clinical' || a.doctorId === actor.doctorId))
                .sort((a, b) => a.start.localeCompare(b.start))
                .map(a => appointmentView(a, actor));
        const requests = l.requests
            .filter(r => r.patientId === id && canAccessRequest(l, actor, r))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map(r => this.requestView(r, actor));
        return {
            patient: { id: p.id, name: p.name, ...(actor.kind === 'staff' && actor.role === 'reception' ? { contact: p.contact } : {}) },
            appointments,
            requests,
        };
    }
    async recordView(actor: Actor, id: string, onlyAppendOnly = false) {
        const entry = { id: randomUUID(), at: now(), actorId: actor.id, type: 'record_viewed', recordId: id };
        if (this.store.appendAuditEvent) {
            await this.store.appendAuditEvent(entry);
            return;
        }
        if (onlyAppendOnly) return;
        return mutateLedger(this.store, l => { l.events.push(entry); });
    }
    async overview(actor: Actor, targetDate?: string) {
        if (actor.kind !== 'staff' || !actor.role)
            throw new ClinicError(403, 'FORBIDDEN', 'Staff access required.');
        const l = await this.store.read();
        const date = targetDate && validDate(targetDate) ? targetDate : clinicDate();
        const nowMs = Date.now();
        const sixtyMinMs = nowMs + 60 * 60 * 1000;
        const canSeeCalendar = ['reception', 'clinical', 'manager'].includes(actor.role);
        const dayAppointments = canSeeCalendar
            ? l.appointments
                  .filter(a => a.date === date && (actor.role !== 'clinical' || a.doctorId === actor.doctorId))
                  .sort((a, b) => a.start.localeCompare(b.start))
            : [];
        const allOpenRequests = l.requests.filter(
            r => canAccessRequest(l, actor, r) && !['resolved', 'completed'].includes(r.status)
        );
        const arrivingSoon = dayAppointments
            .filter(a => {
                const startMs = Date.parse(a.start);
                return a.status === 'confirmed' && startMs >= nowMs && startMs <= sixtyMinMs;
            })
            .map(a => appointmentView(a, actor));
        const overdueConfirmed = dayAppointments
            .filter(a => a.status === 'confirmed' && Date.parse(a.end) < nowMs)
            .map(a => appointmentView(a, actor));
        const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
        const isHoliday = l.config.holidays.includes(date);
        const doctorWorkload = canSeeCalendar
            ? l.config.doctors
                  .filter(d => actor.role !== 'clinical' || d.id === actor.doctorId)
                  .map(d => {
                      const docVisits = dayAppointments.filter(a => a.doctorId === d.id);
                      const workingToday = d.active && !isHoliday && d.days.includes(dow);
                      return {
                          doctorId: d.id,
                          name: d.name,
                          initials: d.initials,
                          specialty: d.specialty,
                          color: d.color,
                          active: d.active,
                          workingToday,
                          hoursLabel: workingToday ? d.hours.map(h => `${h.start}–${h.end}`).join(', ') : isHoliday ? 'Clinic holiday' : d.active ? 'Day off' : 'Inactive',
                          totalVisits: docVisits.length,
                          confirmed: docVisits.filter(a => a.status === 'confirmed').length,
                          arrived: docVisits.filter(a => a.status === 'arrived').length,
                          inConsultation: docVisits.filter(a => a.status === 'in_consultation').length,
                          completed: docVisits.filter(a => a.status === 'completed').length,
                      };
                  })
            : [];
        const sevenDayTrend = ['manager', 'reception'].includes(actor.role)
            ? Array.from({ length: 7 }, (_, i) => {
                  const d = addDays(date, i - 6);
                  const visits = l.appointments.filter(a => a.date === d && a.status !== 'cancelled').length;
                  const reqs = l.requests.filter(
                      r => canAccessRequest(l, actor, r) && clinicDate(new Date(r.createdAt)) === d
                  ).length;
                  return { date: d, appointments: visits, requests: reqs };
              })
            : [];
        const recentActivity =
            actor.role === 'manager'
                ? [...l.events]
                      .filter(e => !e.category || ['scheduling', 'billing', 'complaint'].includes(e.category))
                      .sort((a, b) => b.at.localeCompare(a.at))
                      .slice(0, 12)
                      .map(({ actorId: _actor, ...rest }) => rest)
                : allOpenRequests
                      .slice()
                      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                      .slice(0, 8)
                      .map(r => ({
                          id: r.id,
                          type: r.status,
                          at: r.updatedAt,
                          recordId: r.reference,
                          category: r.category,
                          reason: r.nextAction,
                      }));
        return {
            date,
            refreshedAt: now(),
            demo: l.config.demo,
            role: actor.role,
            counts: {
                visitsToday: dayAppointments.length,
                confirmed: dayAppointments.filter(a => a.status === 'confirmed').length,
                arrived: dayAppointments.filter(a => a.status === 'arrived').length,
                inConsultation: dayAppointments.filter(a => a.status === 'in_consultation').length,
                completed: dayAppointments.filter(a => a.status === 'completed').length,
                cancelled: dayAppointments.filter(a => a.status === 'cancelled').length,
                noShow: dayAppointments.filter(a => a.status === 'no_show').length,
                arrivingNext60m: arrivingSoon.length,
                overdueConfirmed: overdueConfirmed.length,
                openRequests: allOpenRequests.length,
                unassignedRequests: allOpenRequests.filter(r => !r.ownerId).length,
                waitingClinic: allOpenRequests.filter(r => r.status === 'waiting_clinic').length,
                totalOpenBacklog: allOpenRequests.length,
                overdueBacklog72h: allOpenRequests.filter(r => nowMs - Date.parse(r.createdAt) >= 72 * 3600000).length,
            },
            arrivingSoon,
            overdueConfirmed,
            doctorWorkload,
            sevenDayTrend,
            recentActivity,
        };
    }
    async analytics(actor: Actor, filter: Record<string, string> = {}) {
        staff(actor, ['manager']);
        const l = await this.store.read();
        const from = filter.from || addDays(clinicDate(), -29);
        const to = filter.to || clinicDate();
        const appointments = l.appointments.filter(a => a.date >= from && a.date <= to && (!filter.doctorId || a.doctorId === filter.doctorId) && (!filter.source || a.source === filter.source) && (!filter.visitType || a.visitType === filter.visitType));
        const outcome = appointments.filter(a => ['completed', 'no_show'].includes(a.status) && a.end < now());
        const requests = l.requests.filter(r => ['scheduling', 'billing', 'complaint'].includes(r.category)).filter(r => clinicDate(new Date(r.createdAt)) >= from && clinicDate(new Date(r.createdAt)) <= to && (!filter.category || r.category === filter.category));
        const totalOpenBacklog = l.requests.filter(r => ['scheduling', 'billing', 'complaint'].includes(r.category) && !['resolved', 'completed'].includes(r.status)).length;
        const permittedEvents = l.events.filter(e => !e.category || ['scheduling', 'billing', 'complaint'].includes(e.category));
        const events = permittedEvents.filter(e => clinicDate(new Date(e.at)) >= from && clinicDate(new Date(e.at)) <= to && (!filter.doctorId || e.doctorId === filter.doctorId));
        const groups = <T>(rows: T[], field: (r: T) => string) => [...new Set(rows.map(field))].map(key => ({ key, count: rows.filter(r => field(r) === key).length }));
        const avg = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
        const backlogAge = groups(requests.filter(r => !['resolved', 'completed'].includes(r.status)), r => { const hours = (Date.now() - Date.parse(r.createdAt)) / 3600000; return hours < 24 ? 'under_24_hours' : hours < 72 ? '24_to_72_hours' : 'over_72_hours'; });
        const supportStatus = groups(requests, r => r.status);
        const demandHours = groups(events.filter(e => e.type === 'booking_started'), e => `${new Date(clinicDate(new Date(e.at))+'T12:00Z').getUTCDay()}-${localTime(e.at).slice(0,2)}`);
        return { backlogAge, supportStatus, demandHours, from, to, refreshedAt: now(), demo: l.config.demo, basis: { appointments: 'scheduled clinic date', demand: 'event date', support: 'created date', resolution: 'resolution event date' }, counts: { appointments: appointments.length, attended: outcome.filter(a => a.status === 'completed').length, noShows: outcome.filter(a => a.status === 'no_show').length, attendanceDenominator: outcome.length, unknownAttendance: appointments.filter(a => !['completed', 'no_show', 'cancelled'].includes(a.status)).length, backlog: requests.filter(r => !['resolved', 'completed'].includes(r.status)).length, totalOpenBacklog, requests: requests.length }, sources: groups(appointments, a => a.source), attendance: groups(appointments, a => a.status), demand: groups(events.filter(e => e.type === 'booking_started'), e => clinicDate(new Date(e.at))), assistant: groups(events.filter(e => ['voice_started', 'manual_switch', 'voice_failed', 'ai_handoff', 'no_availability'].includes(e.type)), e => e.type), support: groups(requests, r => r.category), firstResponseHours: avg(requests.filter(r => r.firstHumanResponseAt).map(r => (Date.parse(r.firstHumanResponseAt!) - Date.parse(r.createdAt)) / 3600000)), responseCount: requests.filter(r => r.firstHumanResponseAt).length, resolutionHours: avg(requests.filter(r => r.resolvedAt).map(r => (Date.parse(r.resolvedAt!) - Date.parse(r.createdAt)) / 3600000)), resolutionCount: requests.filter(r => r.resolvedAt).length, resolutionEvents: events.filter(e => e.type === 'request_resolved').length, reopens: events.filter(e => e.type === 'request_reopened').length };
    }
    async eventRecords(actor: Actor, filter: Record<string, string>) { staff(actor, ['manager']); const l = await this.store.read(); return l.events.filter(e => !e.category || ['scheduling', 'billing', 'complaint'].includes(e.category)).filter(e => (!filter.type || e.type === filter.type) && (!filter.from || clinicDate(new Date(e.at)) >= filter.from) && (!filter.to || clinicDate(new Date(e.at)) <= filter.to) && (!filter.doctorId || e.doctorId === filter.doctorId) && (!filter.hour || localTime(e.at).slice(0,2) === filter.hour) && (!filter.weekday || new Date(clinicDate(new Date(e.at))+'T12:00Z').getUTCDay() === Number(filter.weekday))).map(({ actorId: _actor, ...e }) => e); }
}
export const clinicService = new ClinicService();
