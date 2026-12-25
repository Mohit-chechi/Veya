import { Type, type FunctionDeclaration, type Schema } from '@google/genai';
import { z } from 'zod';
import { hash } from './auth';
import { ClinicService } from './clinic-service';
import { Actor, BookingDraft, ClinicError, ClinicRequest, RequestCategory, Slot } from './types';
import { clinicDate, dateLabel, validDate } from './time';
import { immediateHelpWords, isExplicitBookingConfirmation, infer, requestedBookingTime } from './intake-helpers';

export type ConversationMode = 'appointment' | 'request';
export interface RequestIntake {
    version: number;
    patientId: string;
    appointmentId: string;
    category: RequestCategory;
    summary: string;
    desiredResolution: string;
    amount?: number;
}
const requestFields = z.object({
    patientId: z.string().max(100).optional(), appointmentId: z.string().max(100).optional(),
    category: z.enum(['scheduling', 'billing', 'records', 'clinical', 'complaint']).optional(),
    summary: z.string().trim().max(1500).optional(), desiredResolution: z.string().trim().max(700).optional(),
    amount: z.number().min(0).max(1000000).nullable().optional(),
}).strict();
const bookingFields = z.object({
    doctorId: z.string().max(100).optional(), date: z.string().max(10).optional(),
    visitType: z.enum(['consultation', 'follow_up']).optional(), concern: z.string().max(700).optional(),
    bodyAreas: z.array(z.string().max(60)).max(8).optional(), intakeApproved: z.boolean().optional(),
    patientAge: z.number().int().min(0).max(120).nullable().optional(),
    skipAge: z.boolean().optional(), skipNote: z.boolean().optional(),
}).strict();
const object = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: Type.OBJECT, properties, required });
const string = { type: Type.STRING };
const boolean = { type: Type.BOOLEAN };

const commonTools: FunctionDeclaration[] = [
    { name: 'clinic_context', description: 'Read current booking, approved clinic facts, fees, doctors and authorized patient profiles. In request mode also read authorized visits. Use for clinic questions; never invent facts.' },
    { name: 'select_patient', description: 'Choose an authorized saved patient by name, or create a profile for an explicitly named patient. Never assume the account holder is the patient. A single-word name is valid. Guests can give a name but must verify before saving.', parameters: object({ name: string, age: { type: Type.INTEGER }, create: boolean }, ['name']) },
    { name: 'open_sign_in', description: 'Open contact verification for a guest. Never ask for a password or verification code in the conversation.' },
    { name: 'confirm_action', description: 'Save only AFTER an audible server review and a separate explicit yes/confirm from the patient. This tool enforces confirmation; never claim success before its saved result.' },
];
export const APPOINTMENT_CONVERSATION_TOOLS: FunctionDeclaration[] = [...commonTools,
    { name: 'update_booking', description: 'Save every explicitly supplied booking detail together, in any order. Optional age and note can be skipped. Never infer consent to share a note; intakeApproved requires explicit permission. Does NOT book.', parameters: object({ doctorId: string, date: string, visitType: { type: Type.STRING, enum: ['consultation', 'follow_up'] }, concern: string, bodyAreas: { type: Type.ARRAY, items: string }, patientAge: { type: Type.INTEGER }, skipAge: boolean, skipNote: boolean, intakeApproved: boolean }) },
    { name: 'find_appointments', description: 'Check REAL availability. Resolve dates to YYYY-MM-DD in clinic time. Select only when requested. Exact unavailable times are NOT replaced automatically. Offer at most 3 alternatives. option selects a previously offered numbered option; earliest can search future days.', parameters: object({ date: string, time: string, preference: { type: Type.STRING, enum: ['exact', 'before', 'after', 'around', 'morning', 'afternoon', 'evening', 'earliest'] }, select: boolean, option: { type: Type.INTEGER } }) },
    { name: 'review_booking', description: 'Prepare a server-validated review after a patient, doctor and real time have been selected. Read patient, doctor, full date, time and fee then ask one short confirmation question. No extra questionnaire. Optional details do not block review.' },
];
export const REQUEST_CONVERSATION_TOOLS: FunctionDeclaration[] = [...commonTools,
    { name: 'update_request', description: 'Capture the patient’s issue in their own words, without minimizing dissatisfaction. Choose ONE responsible category: complaint for staff/service/privacy dissatisfaction; scheduling for delay/booking; billing for charges/refunds; records for copies; clinical for private medical callbacks. Outcome, amount and visit link are optional. Do not combine clinical and billing issues into one ticket. Does NOT submit.', parameters: object({ patientId: string, appointmentId: string, category: { type: Type.STRING, enum: ['scheduling', 'billing', 'records', 'clinical', 'complaint'] }, summary: string, desiredResolution: string, amount: { type: Type.NUMBER } }) },
    { name: 'review_request', description: 'Read back the patient’s issue and selected team, then ask permission to submit. A patient profile and short issue summary are required; all other questions can be skipped. Never promise a refund or claim the issue is resolved.' },
    { name: 'request_status', description: 'Look up a ticket belonging to the verified patient using its reference. Report actual public status and next action only.', parameters: object({ reference: string }, ['reference']) },
];

function compactClinic(clinic: Awaited<ReturnType<ClinicService['config']>>) {
    return {
        name: clinic.name,
        address: clinic.address,
        phone: clinic.phone,
        hoursLabel: clinic.hoursLabel,
        timezone: clinic.timezone,
        bookingWindowDays: clinic.bookingWindowDays,
        cancellationHours: clinic.cancellationHours,
        responseHours: clinic.responseHours,
        languages: clinic.languages,
        doctors: clinic.doctors
            .filter(d => d.active)
            .map(d => ({
                id: d.id,
                name: d.name,
                specialty: d.specialty,
                languages: d.languages,
                fees: d.fees,
                durations: d.durations,
                days: d.days,
                hours: d.hours,
            })),
        holidays: clinic.holidays.slice(0, 20),
        immediateHelp: clinic.immediateHelp,
    };
}

function compactDraft(draft: BookingDraft) {
    return {
        id: draft.id,
        version: draft.version,
        doctorId: draft.doctorId,
        visitType: draft.visitType,
        date: draft.date,
        slot: draft.slot,
        patientId: draft.patientId,
        patientName: draft.patientName,
        ...(draft.patientAge !== undefined ? { patientAge: draft.patientAge } : {}),
        ...(draft.ageSkipped ? { ageSkipped: true } : {}),
        ...(draft.concern ? { concern: draft.concern } : {}),
        ...(draft.bodyAreas.length ? { bodyAreas: draft.bodyAreas } : {}),
        intakeApproved: draft.intakeApproved,
        ...(draft.immediateHelpPaused ? { immediateHelpPaused: true } : {}),
        hasReview: Boolean(draft.review),
    };
}

export async function conversationInstruction(service: ClinicService, actor: Actor, draftId: string, mode: ConversationMode) {
    const clinic = await service.config();
    const draft = await service.draft(actor, draftId);
    return `You are Veya, a warm, capable clinic assistant, not a questionnaire or a script reader. This is ${mode === 'appointment' ? 'APPOINTMENT BOOKING ONLY' : 'SERVICE ISSUES AND TICKETS ONLY'}. Be conversational and attentive: answer the actual question first, remember what the patient already said, accept corrections, and ask at most ONE short question only if needed. Usually speak 1–2 short sentences; never recite a checklist or tool names. Match the patient's Hindi, Hinglish or English, and switch immediately when asked. Do not repeatedly say “noted”, “updated your choices”, or “anything else”. No fake thinking or invented progress. You can be interrupted.
${mode === 'appointment' ? `Collect patient name, preferred listed doctor or specialty, date and time in ANY order. Save all details supplied in one utterance, not just the current step. New consultation is the default unless they say follow-up; don't force a visit-type question. Age and doctor note are optional: ask age once at most if convenient, accept “skip”, and never block a ready booking. If they already gave a date or time, look it up immediately. Explain listed doctor specialties as scheduling options, not a diagnosis, and let the patient choose. Remember numbered time options; “the second one”, “earliest”, “after five”, and corrections should work by voice. Only select a genuine available time. If no match, give two or three real alternatives and one question. Once patient, chosen doctor and time are ready, call review_booking without requiring clicks. Read the server review accurately, including fee, then ask “Shall I confirm it?” Await a separate explicit confirmation and call confirm_action. Say confirmed ONLY if it returns saved. Never interpret an acknowledgement like “okay” as booking consent. Note-sharing requires explicit patient permission.` : `Listen to dissatisfaction with empathy, without defending the clinic or asking them to repeat their story. Acknowledge the specific issue briefly, capture a faithful summary with update_request, and choose the right team. Ask one useful clarification only when the issue is genuinely unclear. Ask what would help resolve it once at most; “skip” is fine. Never require a booking reference, amount, or desired outcome. If the patient gives an authorized visit reference, link it; don't guess a visit. Separate clinical callbacks from billing or service complaints. Read back the issue and team using review_request, then get a separate explicit confirmation with confirm_action before submitting. A received ticket is NOT a resolved issue, a refund or a guaranteed callback. Use request_status for progress questions. Do not book an appointment in this mode; offer the separate appointment screen.`}
Tools are the only authority for facts, actions and state. Call clinic_context for FAQs, body-area tags, or fresh details. Never manufacture IDs, doctors, availability, references, policies, refunds or success. If a tool fails, explain briefly and offer the next useful action. Manual edits and server revisions win. Account verification may require browser interaction; never ask the patient to read out passwords or codes. Stay within clinic scheduling/support: no diagnosis, treatment, medicine suggestions, report interpretation or reassurance that waiting is safe. Possible emergency: stop routine work and say ${clinic.immediateHelp}. For clinical questions offer a private clinical callback rather than refusing all help. Use select_patient to select a collected guest name after verification. Never discard collected guest details. Guest choices can be collected but saving requires verified identity. Raw audio and full conversation are not stored. Clinic date: ${clinicDate()}, timezone Asia/Kolkata. Clinic summary: ${JSON.stringify(compactClinic(clinic))}. Initial draft: ${JSON.stringify(compactDraft(draft))}. This is an AI assistant, not a clinician.`;
}

function requestSubmission(intake: RequestIntake) {
    return { patientId: intake.patientId, appointmentId: intake.appointmentId || undefined, category: intake.category, summary: intake.summary, desiredResolution: intake.desiredResolution, replyChannel: 'My clinic portal', amount: intake.category === 'billing' ? intake.amount : undefined, confirmed: true };
}
const requestKey = (intake: RequestIntake) => `voice-ticket-${hash(JSON.stringify(requestSubmission(intake)))}`;
type Emit = (event: Record<string, unknown>) => void;
/** Per-connection, ephemeral ticket intake. Only explicitly confirmed records reach the ledger. */
export class ClinicConversation {
    request: RequestIntake = { version: 0, patientId: '', appointmentId: '', category: 'complaint', summary: '', desiredResolution: '' };
    private offered: Slot[] = [];
    private review?: { token: string; version: number; expires: number; armed: boolean; request?: RequestIntake };
    private savedRequest?: ClinicRequest;
    constructor(private service: ClinicService, private actor: Actor, public draftId: string, public mode: ConversationMode, private emit: Emit) { }
    invalidate() { this.review = undefined; this.offered = []; if (this.mode === 'request') this.request = { ...this.request, version: this.request.version + 1 }; }
    readyForConfirmation() { return Boolean(this.review?.armed && this.review.expires >= Date.now()); }
    arm(token: string) { if (this.review?.token === token && this.review.expires >= Date.now()) this.review.armed = true; }
    private async draft() { return this.service.draft(this.actor, this.draftId); }
    private async update(values: Partial<BookingDraft>, expectedVersion: number) {
        const draft = await this.service.patchDraft(this.actor, this.draftId, expectedVersion, { ...values, source: 'ai_web' }, 'assistant');
        this.review = undefined;
        this.emit({ type: 'clinic.draft', draft });
        return draft;
    }
    async seedRequest(input: unknown) { if (input) await this.updateRequest(requestFields.parse(input)); }
    private async updateRequest(input: z.infer<typeof requestFields>) {
        if (this.savedRequest) throw new ClinicError(409, 'ALREADY_SUBMITTED', 'This ticket is already received. Track its updates in My requests.');
        const revision = this.request.version;
        const fields = { ...input };
        const changingPatient = Boolean(fields.patientId && this.request.patientId && fields.patientId !== this.request.patientId);
        const previous = changingPatient ? { ...this.request, appointmentId: '', summary: '', desiredResolution: '', amount: undefined } : this.request;
        let patientId = fields.patientId ?? previous.patientId;
        const appointmentId = fields.appointmentId ?? previous.appointmentId;
        if (appointmentId) {
            const appointment = await this.service.appointment(this.actor, appointmentId);
            if (fields.patientId && fields.patientId !== appointment.patientId) throw new ClinicError(400, 'WRONG_PATIENT', 'That visit belongs to a different patient.');
            patientId = appointment.patientId;
        }
        if (patientId && !(await this.service.patients(this.actor)).some(patient => patient.id === patientId)) throw new ClinicError(404, 'NOT_FOUND', 'Choose a patient profile you can access.');
        if (this.request.version !== revision) throw new ClinicError(409, 'REQUEST_CHANGED', 'Your newer issue edit is kept. Read the current intake.');
        const category = fields.category ?? previous.category;
        this.request = { ...previous, ...fields, patientId, appointmentId, category, amount: category === 'billing' ? fields.amount === null ? undefined : fields.amount ?? previous.amount : undefined, version: this.request.version + 1 };
        this.review = undefined;
        this.emit({ type: 'clinic.request_draft', requestDraft: this.request });
        return this.request;
    }
    async execute(name: string, args: unknown, heard: string, expectedVersion: number, expectedRequestVersion?: number): Promise<Record<string, unknown>> {
        if (this.mode === 'request' && expectedRequestVersion !== undefined && expectedRequestVersion !== this.request.version) throw new ClinicError(409, 'REQUEST_CHANGED', 'Your newer issue edit is kept. Read the current request before acting.');
        const draft = await this.draft();
        if (draft.immediateHelpPaused || immediateHelpWords.test(heard)) {
            const paused = draft.immediateHelpPaused ? draft : await this.service.pauseForImmediateHelp(this.actor, this.draftId);
            this.invalidate();
            this.emit({ type: 'clinic.draft', draft: paused });
            const message = (await this.service.config()).immediateHelp;
            this.emit({ type: 'clinic.immediate_help', message });
            return { status: 'immediate_help', message };
        }
        const allowed = this.mode === 'appointment' ? APPOINTMENT_CONVERSATION_TOOLS : REQUEST_CONVERSATION_TOOLS;
        if (!allowed.some(tool => tool.name === name)) throw new ClinicError(400, 'WRONG_FLOW', 'Appointments and support tickets use separate conversations.');
        if (name === 'clinic_context') {
            const clinic = await this.service.config();
            return {
                status: 'available',
                clinic: { ...compactClinic(clinic), bodyAreas: clinic.bodyAreas, faqs: clinic.faqs },
                draft: compactDraft(draft),
                patients: this.actor.kind === 'patient' ? await this.service.patients(this.actor) : [],
                ...(this.mode === 'request'
                    ? {
                          request: this.request,
                          appointments: this.actor.kind === 'patient' ? await this.service.appointments(this.actor) : [],
                      }
                    : {}),
            };
        }
        if (draft.version !== expectedVersion) throw new ClinicError(409, 'DRAFT_CHANGED', 'A newer edit is kept. Read the current details before changing them.');
        if (name === 'open_sign_in') { if (this.actor.kind === 'guest') this.emit({ type: 'clinic.sign_in' }); return { status: this.actor.kind === 'guest' ? 'needs_verification' : 'verified' }; }
        if (name === 'select_patient') {
            const fields = z.object({ name: z.string().trim().min(2).max(80).regex(/^[\p{L}\p{M} .'’-]+$/u), age: z.number().int().min(0).max(120).optional(), create: z.boolean().optional() }).strict().parse(args);
            if (this.actor.kind === 'guest') { await this.update({ patientName: fields.name, ...(fields.age !== undefined ? { patientAge: fields.age } : {}) }, expectedVersion); return { status: 'name_collected', instruction: 'Name kept; verify identity before creating/selecting a patient or saving.' }; }
            this.offered = [];
            const profiles = await this.service.patients(this.actor);
            const normal = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
            const matches = profiles.filter(patient => normal(patient.name) === normal(fields.name));
            if (matches.length > 1) return { status: 'ambiguous_patient', message: 'More than one authorized profile has that name. Ask reception to disambiguate; do not guess.' };
            if (!matches.length && !fields.create) return { status: 'patient_not_found', message: 'No saved profile with that name. Ask permission to create this patient profile.' };
            const selected = await this.service.selectGuidedPatient(this.actor, this.draftId, draft.version, fields.name, Boolean(fields.create));
            this.review = undefined;
            this.emit({ type: 'clinic.draft', draft: selected });
            const updated = fields.age !== undefined ? await this.update({ patientAge: fields.age, ageSkipped: false }, selected.version) : selected;
            if (this.mode === 'request') await this.updateRequest({ patientId: updated.patientId, appointmentId: '' });
            return { status: 'selected', draft: updated };
        }
        if (name === 'update_booking') {
            this.offered = [];
            const fields = bookingFields.parse(args);
            const { skipAge, skipNote, patientAge, ...values } = fields;
            return { status: 'updated_not_booked', draft: await this.update({ ...values, ...(patientAge !== undefined ? { patientAge: patientAge ?? undefined, ageSkipped: patientAge === null } : {}), ...(skipAge ? { patientAge: undefined, ageSkipped: true } : {}), ...(skipNote ? { concern: '', bodyAreas: [], intakeApproved: false, guidedConcern: 'done' as const } : {}) }, expectedVersion) };
        }
        if (name === 'find_appointments') {
            const fields = z.object({ date: z.string().refine(validDate).optional(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), preference: z.enum(['exact', 'before', 'after', 'around', 'morning', 'afternoon', 'evening', 'earliest']).optional(), select: z.boolean().optional(), option: z.number().int().min(1).max(3).optional() }).strict().parse(args);
            if (!draft.provenance.doctorId) return { status: 'doctor_required', message: 'Ask the patient to choose a listed doctor first.' };
            if (fields.option) {
                const slot = this.offered[fields.option - 1];
                if (!slot || slot.doctorId !== draft.doctorId || slot.date !== draft.date) return { status: 'options_changed', message: 'Check fresh times before selecting that option.' };
                const current = await this.update({ slot: slot.start }, expectedVersion);
                return { status: current.slot === slot.start ? 'selected_not_booked' : 'unavailable', draft: current };
            }
            const date = fields.date ?? draft.date;
            const current = date !== draft.date ? await this.update({ date }, expectedVersion) : draft;
            let slots: Slot[];
            if (fields.preference === 'earliest') {
                const earliest = await this.service.earliestAvailability(current.doctorId, date, current.visitType);
                slots = earliest ? [earliest] : [];
            } else {
                slots = await this.service.availability(current.doctorId, date, current.visitType);
                const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
                if (fields.time) {
                    if (fields.preference === 'before') slots = slots.filter(slot => slot.time < fields.time!).reverse();
                    else if (fields.preference === 'after') slots = slots.filter(slot => slot.time > fields.time!);
                    else slots = [...slots].sort((a, b) => Math.abs(minutes(a.time) - minutes(fields.time!)) - Math.abs(minutes(b.time) - minutes(fields.time!)));
                } else if (fields.preference === 'morning') slots = slots.filter(slot => slot.time < '12:00');
                else if (fields.preference === 'afternoon') slots = slots.filter(slot => slot.time >= '12:00' && slot.time < '17:00');
                else if (fields.preference === 'evening') slots = slots.filter(slot => slot.time >= '17:00');
            }
            this.offered = slots.slice(0, 3);
            this.emit({ type: 'clinic.slots', slots: this.offered });
            const exactRequest = Boolean(fields.time && (!fields.preference || fields.preference === 'exact'));
            const chosen = exactRequest ? slots.find(slot => slot.time === fields.time) : this.offered[0];
            if (fields.select && chosen) {
                const updated = await this.update({ date: chosen.date, slot: chosen.start }, current.version);
                return { status: updated.slot === chosen.start ? 'selected_not_booked' : 'unavailable', draft: updated, slots: this.offered };
            }
            // An unsuccessful explicit correction must not leave the old time ready to book.
            if (fields.select && !chosen && current.slot) await this.update({ slot: '' }, current.version);
            return { status: exactRequest && !chosen ? 'exact_time_unavailable' : slots.length ? 'available_not_selected' : 'no_availability', slots: this.offered, instruction: 'Offer numbered real alternatives; never substitute an unavailable exact time without permission.' };
        }
        if (name === 'update_request') return { status: 'captured_not_submitted', request: await this.updateRequest(requestFields.parse(args)) };
        if (name === 'request_status') {
            const { reference } = z.object({ reference: z.string().trim().min(1).max(100) }).strict().parse(args);
            const request = (await this.service.requests(this.actor)).find(item => item.reference.toLowerCase() === reference.toLowerCase());
            if (!request) return { status: 'not_found', message: 'No ticket with that reference is accessible in this account.' };
            return { status: request.status, reference: request.reference, nextAction: request.nextAction, messages: request.messages };
        }
        if (name === 'review_booking') {
            if (this.actor.kind === 'guest') { this.emit({ type: 'clinic.sign_in' }); return { status: 'needs_verification' }; }
            if (!draft.patientId || !draft.provenance.doctorId || !draft.slot) return { status: 'missing_required_details', patientRequired: !draft.patientId, doctorRequired: !draft.provenance.doctorId, timeRequired: !draft.slot };
            const reviewed = await this.service.review(this.actor, this.draftId, draft.version);
            this.review = { token: reviewed.review!.token, version: reviewed.version, expires: Date.now() + 120000, armed: false };
            const clinic = await this.service.config();
            const doctor = clinic.doctors.find(item => item.id === reviewed.doctorId)!;
            const time = new Intl.DateTimeFormat('en-IN', { timeZone: clinic.timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(reviewed.slot));
            const message = `${reviewed.patientName}, ${doctor.name}, ${dateLabel(reviewed.date)} at ${time} IST. Fee ${doctor.fees[reviewed.visitType]} rupees. Shall I confirm this appointment?`;
            this.emit({ type: 'clinic.review_ready', draft: reviewed, token: this.review.token, message });
            return { status: 'review_not_confirmed', message, draft: reviewed, instruction: 'Read these details accurately and ask one confirmation question. Await a new explicit reply.' };
        }
        if (name === 'review_request') {
            if (this.actor.kind !== 'patient') { this.emit({ type: 'clinic.sign_in' }); return { status: 'needs_verification' }; }
            if (!this.request.patientId || this.request.summary.trim().length < 5) return { status: 'missing_required_details', patientRequired: !this.request.patientId, summaryRequired: this.request.summary.trim().length < 5 };
            const patient = (await this.service.patients(this.actor)).find(item => item.id === this.request.patientId);
            if (!patient) throw new ClinicError(404, 'NOT_FOUND', 'Choose an authorized patient profile.');
            const team = { complaint: 'clinic manager', billing: 'billing team', records: 'records team', clinical: 'clinical team', scheduling: 'reception' }[this.request.category];
            this.review = { token: `ticket-${hash(JSON.stringify(this.request))}`, version: draft.version, expires: Date.now() + 120000, armed: false, request: structuredClone(this.request) };
            const message = `For ${patient.name}: ${this.request.summary}${this.request.desiredResolution ? ` Requested outcome: ${this.request.desiredResolution}.` : ''} This goes to the ${team}. Shall I submit this request?`;
            this.emit({ type: 'clinic.request_review_ready', requestDraft: this.request, token: this.review.token, submissionKey: requestKey(this.request), message });
            return { status: 'review_not_submitted', message, instruction: 'Read the issue and team faithfully. Wait for a separate explicit confirmation; no guarantees of resolution.' };
        }
        if (name === 'confirm_action') {
            const review = this.review;
            const explicit = this.mode === 'appointment' ? isExplicitBookingConfirmation(heard) : isRequestConfirmation(heard);
            if (!review || !review.armed || review.expires < Date.now() || review.version !== draft.version || !explicit) return { status: 'not_confirmed', instruction: 'An audible current review and a separate explicit yes/confirm are required. Nothing was saved.' };
            review.armed = false;
            if (this.mode === 'appointment') {
                const appointment = await this.service.confirm(this.actor, this.draftId, review.token, `voice-${review.token}`, true);
                this.emit({ type: 'clinic.confirmed', appointment });
                return { status: 'saved', appointment, instruction: 'Tell them the appointment is confirmed and its reference, briefly.' };
            }
            if (!review.request || review.request.version !== this.request.version) throw new ClinicError(409, 'REVIEW_CHANGED', 'Review the current issue again.');
            const request = await this.service.createRequest(this.actor, requestKey(review.request), requestSubmission(review.request));
            this.savedRequest = request;
            this.review = undefined;
            this.emit({ type: 'clinic.request_confirmed', request });
            return { status: 'saved', request, instruction: 'Say received, give the reference and actual next action. Do not say resolved or promise a refund.' };
        }
        throw new ClinicError(400, 'UNKNOWN_TOOL', 'This action is unavailable.');
    }
}
export function isRequestConfirmation(text: string) {
    const value = text.normalize('NFKC').trim().replace(/[.!?।,]+$/u, '').replace(/\s+/g, ' ').toLowerCase();
    return /^(?:(?:yes|haan|han|हाँ|हां)[, ]+(?:please[, ]+)?(?:submit(?: it| the request| the ticket)?|confirm(?: the)? (?:request|ticket)|bhej do|submit karo|भेज दो|सबमिट करो)|submit(?: it| the (?:request|ticket))|confirm(?: the)? (?:request|ticket))$/iu.test(value);
}

/** Disclosed offline typed fallback: accept details in any order rather than forcing a questionnaire. */
export async function conversationalBookingTurn(service: ClinicService, actor: Actor, id: string, version: number, text: string) {
    let draft = await service.draft(actor, id);
    if (draft.version !== version) throw new ClinicError(409, 'DRAFT_CHANGED', 'Your newer edit is kept. Please repeat the request.');
    const events: Record<string, unknown>[] = [];
    const conversation = new ClinicConversation(service, actor, id, 'appointment', event => events.push(event));
    const run = async (name: string, args: unknown) => { const result = await conversation.execute(name, args, text, draft.version); draft = await service.draft(actor, id); return result; };
    const finish = (message: string, extra: { immediateHelp?: boolean; slots?: Slot[]; review?: boolean; appointment?: import('./types').Appointment } = {}) => ({ draft, message, step: draft.review ? 'review' : !draft.patientId ? 'patient' : !draft.provenance.doctorId ? 'visit' : 'time', mode: 'typed_intake', ...extra });
    if (immediateHelpWords.test(text) || draft.immediateHelpPaused) { const result = await run('clinic_context', {}); return finish(String(result.message), { immediateHelp: true }); }
    if (draft.review && isExplicitBookingConfirmation(text)) {
        const appointment = await service.confirm(actor, id, draft.review.token, `typed-${draft.review.token}`, true);
        return finish(`Your appointment is confirmed. Reference ${appointment.reference}.`, { appointment });
    }
    const config = await service.config();
    const patch = infer(text, draft, config).patch;
    // Questions and scheduling instructions are never stored as a patient concern.
    if (/\?|\b(?:fee|cost|hours|address|where|what|when|how|book|appointment|skip|confirm|review)\b/i.test(text) && !patch.bodyAreas?.length) delete patch.concern;
    const name = text.match(/(?:patient(?:['’]s)? (?:full )?name is|my name is|(?:mera|patient ka) naam(?: hai)?)\s+([\p{L}\p{M} .'’-]+?)(?=,|;|\s+(?:age|aged|and|aur|is)\b|$)/iu)?.[1]?.trim();
    if (name) { delete patch.concern; await run('select_patient', { name, create: true }); }
    const age = text.match(/\b(?:age(?: is)?|aged|i am)\s+(\d{1,3})\b|\b(\d{1,3})\s*(?:years? old|saal)\b/i);
    const fields = { ...patch, ...(age ? { patientAge: Number(age[1] || age[2]) } : {}), ...(/skip (?:age|my age)|age.*(?:skip|private)/i.test(text) ? { skipAge: true } : {}), ...(/^(?:skip|skip (?:the )?note|no note|nothing else)$/i.test(text.trim()) ? { skipNote: true } : {}) };
    if (Object.keys(fields).length) await run('update_booking', fields);
    let slots: Slot[] | undefined;
    const time = requestedBookingTime(text);
    const option = text.match(/\b(?:first|second|third|option [123])\b/i)?.[0];
    if (option) return finish('Tell me the exact time from the available options so I can select it.');
    if (time || patch.date || /earliest|next available|morning|afternoon|evening/i.test(text)) {
        const result = await run('find_appointments', { ...(patch.date ? { date: patch.date } : {}), ...(time ? { time: time.time, preference: time.mode } : { preference: /earliest|next available/i.test(text) ? 'earliest' : /morning/i.test(text) ? 'morning' : /evening/i.test(text) ? 'evening' : 'afternoon' }), select: Boolean(time?.mode === 'exact' || /earliest|next available/i.test(text)) });
        slots = result.slots as Slot[] | undefined;
        if (result.status === 'exact_time_unavailable') return finish(`That exact time is unavailable. ${slots?.map(slot => slot.time).join(', ') || 'Try another date.'}`, { slots });
    }
    if (/\b(?:fee|cost|price)\b/i.test(text)) return finish(`The published ${draft.visitType === 'follow_up' ? 'follow-up' : 'consultation'} fee for ${config.doctors.find(doctor => doctor.id === draft.doctorId)?.name} is ₹${config.doctors.find(doctor => doctor.id === draft.doctorId)?.fees[draft.visitType]}.`);
    if (/\b(?:address|where|location)\b/i.test(text)) return finish(`The clinic is at ${config.address}.`);
    if (/\b(?:hours|open|close)\b/i.test(text)) return finish(config.hoursLabel);
    if (draft.patientId && draft.provenance.doctorId && draft.slot) { const result = await run('review_booking', {}); return finish(String(result.message), { review: true }); }
    return finish(!draft.patientId ? 'Who is the appointment for? You can tell me the patient’s name.' : !draft.provenance.doctorId ? 'Do you have a preferred doctor? I can explain the listed specialties.' : slots?.length ? `Available times include ${slots.map(slot => slot.time).join(', ')}. Which works for you?` : 'What date or time works for you? You can also ask for the earliest available.', { slots });
}
