import { Router } from 'express';
import { z } from 'zod';
import { ClinicAuth, clinicAuth, hash } from './auth';
import { ClinicService, clinicService } from './clinic-service';
import { Actor, BookingDraft, ClinicError } from './types';
import { addDays, clinicDate } from './time';
import { OpenLiveSessionOptions, LiveSessionHandle } from '../ai/gemini-live.service';
import { Type, FunctionDeclaration } from '@google/genai';
export function requestedBookingTime(text: string) {
    const normalized = text.toLowerCase().replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x966));
    const match = normalized.match(/\b(0?[1-9]|1[0-2])(?:[:.]([0-5]\d))?\s*([ap])\.?m\.?\b/);
    const regional = normalized.match(/(?:subah|su[bv]ah|morning|सुबह|dopahar|afternoon|दोपहर|shaam|evening|शाम)\s*(?:ke\s*)?(0?[1-9]|1[0-2])(?::([0-5]\d))?\s*(?:baje|बजे)/u);
    const noon = /\b(noon|midday)\b/i.test(text);
    if (!match && !regional && !noon) return null;
    const period = match ? match[3] === 'p' : Boolean(regional && /dopahar|afternoon|दोपहर|shaam|evening|शाम/u.test(regional[0]));
    const hour = match || regional ? Number((match || regional)![1]) % 12 + (period ? 12 : 0) : 12;
    const time = `${String(hour).padStart(2, '0')}:${match?.[2] || regional?.[2] || '00'}`;
    const mode = /\b(before|pehle)\b/i.test(text) ? 'before' : /\b(after|baad)\b/i.test(text) ? 'after' : /\b(around|about|near|aas.?paas|lagbhag)\b/i.test(text) ? 'around' : 'exact';
    return { time, mode };
}

export function preferredBookingSlots<T extends { time: string }>(slots: T[], text: string): T[] {
    const request = requestedBookingTime(text);
    if (request?.mode === 'before') return slots.filter(slot => slot.time < request.time).slice(-4).reverse();
    if (request?.mode === 'after') return slots.filter(slot => slot.time > request.time).slice(0, 4);
    if (request) {
        const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
        return [...slots].sort((a, b) => Math.abs(minutes(a.time) - minutes(request.time)) - Math.abs(minutes(b.time) - minutes(request.time))).slice(0, 4);
    }
    if (/evening|shaam|शाम|after five/i.test(text)) return slots.filter(slot => slot.time >= '17:00');
    if (/morning|subah|सुबह/i.test(text)) return slots.filter(slot => slot.time < '12:00');
    return slots;
}
export const CLINIC_TOOLS: FunctionDeclaration[] = [{ name: 'clinic_info', description: 'Look up approved clinic information. Never invent missing facts.' }, { name: 'check_slots', description: 'Get genuine slots for the current draft. Call after the patient says a date or time preference. An exact time can be selected in the draft only if the live calendar contains it.' }, { name: 'update_booking_draft', description: 'Propose editable booking fields only. This does not book. Respect patient clicks and corrections.', parameters: { type: Type.OBJECT, properties: { doctorId: { type: Type.STRING }, date: { type: Type.STRING }, visitType: { type: Type.STRING }, concern: { type: Type.STRING }, bodyAreas: { type: Type.ARRAY, items: { type: Type.STRING } } } } }, { name: 'open_sign_in', description: 'Offer sign-in when a guest has a selected time and explicitly says they are ready to review the booking. This does not confirm the visit.' }, { name: 'handoff', description: 'Offer the appropriate clinic team for clinical questions or missing clinic information. No diagnosis or treatment.', parameters: { type: Type.OBJECT, properties: { reason: { type: Type.STRING } } } }];
export async function clinicInstruction(service: ClinicService, actor: Actor, draftId: string) { const c = await service.config(); const d = await service.draft(actor, draftId); return `You are Veya, the clinic AI assistant. Speak short natural Hindi/Hinglish by default; follow an explicit English preference. Ask one short question at a time. Start by asking first visit or follow-up. If a patient is unsure who to see, ask what they want to discuss and offer a relevant listed specialty as a scheduling option, briefly explaining its stated scope. Ask them to choose or contact reception. Keep clinical decisions with a clinician. Call update_booking_draft as soon as the patient gives or accepts an editable choice. For around-noon requests ask whether they mean exactly noon, before, or after. Call check_slots after an exact date or time preference. Present the actual calendar times, and distinguish a selected time from a confirmed booking. Stay on clinic work. You cannot diagnose, interpret reports, recommend medicines or treatment, or say it is safe to wait. Offer the clinical team. Possible emergency: pause routine booking and say ${c.immediateHelp}. Body areas are editable patient-reported intake, not diagnoses. Preserve side and location in concern. Approved clinic information: ${JSON.stringify({ name: c.name, address: c.address, hours: c.hoursLabel, phone: c.phone, faqs: c.faqs, doctors: c.doctors.map(x => ({ id: x.id, name: x.name, specialty: x.specialty, scope: x.bio, fees: x.fees })), bodyAreas: c.bodyAreas })}. Clinic date is ${clinicDate()} in Asia/Kolkata. Resolve relative dates explicitly. Current authoritative draft ${JSON.stringify(d)}. Use tools for facts, slots and proposed fields. Manual edits win. Never claim a booking is confirmed: only the server can save after identity verification and reviewed explicit confirmation. If the selected slot is ready and the guest asks to finalize, use open_sign_in. Ask the patient to use the visible review/confirm controls. No raw audio/full transcript retention. Do not repeat secrets or ask for passwords.`; }
export function infer(text: string, draft: BookingDraft, config: Awaited<ReturnType<ClinicService['config']>>) {
    const lower = text.toLowerCase();
    const patch: Partial<BookingDraft> = {};
    const explicit = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (explicit)
        patch.date = explicit[1];
    else if (/(?:day after tomorrow|\bparso\b|परसों)/.test(lower))
        patch.date = addDays(clinicDate(), 2);
    else if (/(?:tomorrow|\bkal\b|कल)/.test(lower))
        patch.date = addDays(clinicDate(), 1);
    else if (/(?:next week|\bin (?:a|1|one) week\b|\bafter (?:a|1|one) week\b|(?:\bek|1)\s*haft[ae]\s*(?:baad|ke baad|mein)?|agle\s*haft[ae]|एक\s*हफ्ते)/.test(lower))
        patch.date = addDays(clinicDate(), 7);
    else if (/(?:in (?:2|two) weeks|after (?:2|two) weeks|(?:\bdo|2)\s*haft[ae]\s*(?:baad|ke baad|mein)?|दो\s*हफ्ते)/.test(lower))
        patch.date = addDays(clinicDate(), 14);
    else {
        const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const target = names.findIndex(n => lower.includes(n));
        const hindi = /shukr|शुक्र|jumma/.test(lower) ? 5 : -1;
        const day = target >= 0 ? target : hindi;
        if (day >= 0) {
            const current = new Date(`${clinicDate()}T12:00Z`).getUTCDay();
            patch.date = addDays(clinicDate(), (day - current + 7) % 7 || 7);
        }
        else if (/(?:\btoday\b|\baaj\b|आज)/.test(lower) && !/(?:baad|after|haft|week)/.test(lower))
            patch.date = clinicDate();
    }
    const tags: string[] = [];
    if (/knee|leg|घुटन|pair|ghutn/.test(lower))
        tags.push('Knee / leg');
    if (/shoulder|arm|hand|kandh|कंध/.test(lower))
        tags.push('Shoulder / arm / hand');
    if (/back|neck|gardan|पीठ/.test(lower))
        tags.push('Back / neck');
    if (/head|sir\b|सिर/.test(lower))
        tags.push('Head / face');
    if (/weak|kamzor|कमजोर/.test(lower))
        tags.push('General / multiple areas');
    if (tags.length) {
        patch.bodyAreas = tags;
        patch.concern = text.replace(/^(?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+(?:morning|afternoon|evening))?\s*[,;]\s*/i, '');
    }
    else if (/pain|dard|दर्द|concern|correction|note|spelling|नाम|name/.test(lower) && !/doctor|dr\./.test(lower))
        patch.concern = text;
    if (/follow.?up|फॉलो[ -]?अप/.test(lower))
        patch.visitType = 'follow_up';
    else if (/first (visit|time)|new consultation|pehli baar|पहली बार/.test(lower))
        patch.visitType = 'consultation';
    for (const doctor of config.doctors)
        if (lower.includes(doctor.name.split(' ')[1].toLowerCase()))
            patch.doctorId = doctor.id;
    if (Object.keys(patch).length === 0 && !requestedBookingTime(text) && !/slot|time|fee|clinic|address|hours|book|appointment|doctor|availability|evening|morning|shaam|subah/.test(lower))
        patch.concern = text;
    return { patch, evening: /evening|shaam|शाम|after five/.test(lower), draft };
}
/** Deterministic typed intake fallback, explicitly disclosed. It proposes fields; shared service validates. */
export async function typedClinicTurn(service: ClinicService, actor: Actor, draftId: string, version: number, text: string) {
    const config = await service.config();
    const draft = await service.draft(actor, draftId);
    if (draft.version !== version)
        throw new ClinicError(409, 'DRAFT_CHANGED', 'Your newer edit is kept. Resend this message against the current screen.');
    if (/can't breathe|cannot breathe|chest pain|unconscious|severe bleeding|saans nahi|सांस नहीं/i.test(text)) {
        const paused = await service.pauseForImmediateHelp(actor, draftId);
        return { draft: paused, heard: text, message: config.immediateHelp, immediateHelp: true, mode: 'typed_intake' };
    }
    if (/medicin|diagnos|treatment|interpret|report result|दवा|दवाई/i.test(text))
        return { draft, heard: text, message: 'A clinical team member needs to answer that. Veya cannot diagnose, recommend medication or interpret reports. Use Get help to request a private clinical callback.', handoff: true, mode: 'typed_intake' };
    const { patch } = infer(text, draft, config);
    let updated = Object.keys(patch).length ? await service.patchDraft(actor, draftId, version, { ...patch, source: 'ai_web' }, 'assistant') : draft;
    const slots = await service.availability(updated.doctorId, updated.date, updated.visitType);
    const preferred = preferredBookingSlots(slots, text);
    const time = requestedBookingTime(text);
    const exact = time?.mode === 'exact' ? slots.find(slot => slot.time === time.time) : undefined;
    const jointConcern = patch.bodyAreas?.some(area => area === 'Knee / leg' || area === 'Shoulder / arm / hand');
    const specialtyOption = jointConcern && !patch.doctorId ? config.doctors.find(doctor => doctor.active && /ortho/i.test(doctor.specialty)) : undefined;
    if (exact) updated = await service.patchDraft(actor, draftId, updated.version, { source: 'ai_web', slot: exact.start }, 'assistant');
    const message = exact && updated.slot === exact.start ? 'I selected the requested time. Review your visit when you’re ready.'
        : time?.mode === 'exact' ? 'That exact time is unavailable. The nearest options are on your screen.'
        : time?.mode === 'around' ? 'Would you prefer the exact time, just before it, or just after it?'
        : /fee/i.test(text) ? `The published fee is ₹${config.doctors.find(d => d.id === updated.doctorId)?.fees[updated.visitType]}.`
        : specialtyOption ? `The clinic lists ${specialtyOption.name} for ${specialtyOption.specialty}. You can select this doctor for a consultation or ask reception to help you choose.`
        : Object.keys(patch).length || time ? (preferred.length ? 'I updated the choices you gave me. Choose an available time or tell me your preference.' : 'No matching slots. Choose another time or date.')
        : 'Tell me a doctor, a date or a time, or choose directly on the booking screen.';
    return { draft: updated, heard: text, message, slots: preferred, mode: 'typed_intake' };
}
export function createAssistantRouter(service = clinicService, auth = clinicAuth) { const r = Router(); r.post('/turn', async (req, res) => { try {
    const actor = await auth.resolve(req);
    if (!actor)
        throw new ClinicError(401, 'SESSION_REQUIRED', 'Open a booking before typing to Veya.');
    const input = z.object({ draftId: z.string().max(100), version: z.number().int().min(0), text: z.string().trim().min(1).max(1000) }).strict().parse(req.body);
    res.json({ success: true, data: await typedClinicTurn(service, actor, input.draftId, input.version, input.text) });
}
catch (e) {
    res.status(e instanceof ClinicError ? e.status : 400).json({ success: false, error: { code: e instanceof ClinicError ? e.code : 'INVALID_INPUT', message: e instanceof ClinicError ? e.message : 'Use a short typed message.' } });
} }); return r; }
export interface ClinicVoiceContext {
    actor: Actor;
    draftId: string;
    revision: number;
    generation: number;
    heard: string;
    closed: boolean;
    session?: Pick<LiveSessionHandle, 'sendAudio' | 'sendTextTurn' | 'sendToolResponse' | 'close'>;
    controller: AbortController;
    streamId?: string;
    chunks: number;
    bytes: number;
}
export async function authorizeClinicVoice(auth: ClinicAuth, req: {
    headers: Record<string, unknown>;
}) { return auth.resolve(req as Parameters<ClinicAuth['resolve']>[0]); }
