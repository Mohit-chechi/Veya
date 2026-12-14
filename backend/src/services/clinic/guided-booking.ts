import { infer, preferredBookingSlots, requestedBookingTime } from './assistant';
import { ClinicService } from './clinic-service';
import { clinicDate, dateLabel } from './time';
import { Actor, BookingDraft, ClinicConfig, ClinicError, Slot } from './types';

export type GuidedStep = 'patient' | 'visit' | 'time' | 'review';
export interface GuidedReply {
    draft: BookingDraft;
    step: GuidedStep;
    message: string;
    slots?: Slot[];
    signIn?: boolean;
    review?: boolean;
    immediateHelp?: boolean;
}

export const immediateHelpWords = /can't breathe|cannot breathe|chest pain|unconscious|severe bleeding|saans nahi|सांस नहीं|साँस नहीं/i;
const earliestWords = /\bearliest\b|\bnext available\b|\b(first|soonest) (?:available|slot)\b|\bas soon as possible\b|sabse\s*(?:jaldi|pehle)|सबसे\s*(?:जल्दी|पहले)/i;
const noMore = /^(?:no(?: thanks| more| other (?:issues?|concerns?)| just this|,? nothing else)?|nothing else|only this|just this|nahi(?: bas (?:yahi|itna))?|nahin|bas(?: (?:yahi|itna))?|नहीं(?: बस यही)?|बस यही|haan(?: bas (?:yahi|itna))|yes(?:,? just this)?)\s*[.!?।]*$/i;

function normal(text: string) { return text.normalize('NFKC').trim().replace(/[.!?।,]+$/u, '').replace(/\s+/g, ' ').toLowerCase(); }

export function isGuidedConfirmation(text: string) {
    const value = normal(text);
    // Only an unqualified affirmative after review; corrections, conditions and negations never save.
    return /^(?:yes(?:[, ]+(?:please(?:[, ]+)?|go ahead(?:[, ]+)?))?(?:[, ]+(?:confirm(?: (?:it|the booking|the appointment))?|book (?:it|the appointment)))?(?: please)?|confirm(?: (?:the )?(?:booking|appointment)| it)?(?: please)?|(?:please )?book (?:it|the appointment)|go ahead(?: and (?:confirm|book)(?: it)?)?|haan(?:[, ]+(?:ji|confirm (?:karo|kar do)|book kar do))?|han(?: ji| confirm karo)?|haa(?:n)? confirm kar do|हाँ(?: जी| कन्फर्म करो| बुक कर दो| कन्फर्म कर दो)?|हां(?: जी| कन्फर्म करो| बुक कर दो)?)$/iu.test(value);
}

function spokenTime(time: string) {
    const [hour, minute] = time.split(':').map(Number);
    return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
}

export function guidedReviewReply(draft: BookingDraft, config: ClinicConfig, prefix = ''): GuidedReply {
    const doctor = config.doctors.find(item => item.id === draft.doctorId);
    const time = new Intl.DateTimeFormat('en-IN', { timeZone: config.timezone, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(draft.slot));
    return { draft, step: 'review', review: true, message: `${prefix}${draft.patientName}, ${draft.visitType === 'follow_up' ? 'follow-up' : 'new consultation'} with ${doctor?.name}, ${dateLabel(draft.date)} at ${time}, clinic time. Fee: ${doctor?.fees[draft.visitType]} rupees. ${draft.intakeApproved ? 'Your approved note will be shared. ' : ''}Kya main booking confirm kar doon? Say “yes, confirm” or ask to change a detail.` };
}

export function guidedStep(draft: BookingDraft, actor: Actor): GuidedStep {
    if (draft.review && draft.slot && draft.patientId) return 'review';
    if (!draft.patientId && actor.kind !== 'guest') return 'patient';
    if (!draft.provenance.visitType || draft.guidedConcern !== 'done' || !draft.provenance.doctorId) return 'visit';
    if (draft.slot && !draft.patientId) return 'patient';
    return draft.slot ? 'review' : 'time';
}

function specialtyOption(config: ClinicConfig, draft: BookingDraft) {
    const eyes = draft.bodyAreas.includes('Eyes');
    const joint = draft.bodyAreas.some(area => ['Knee / leg', 'Shoulder / arm / hand', 'Back / neck'].includes(area));
    const pattern = eyes ? /ophthalm|eye specialist|optometr/i : joint ? /orthop/i : /family medicine|general practice|primary care/i;
    return config.doctors.find(doctor => doctor.active && pattern.test(doctor.specialty));
}

const fullNamePrompt = 'Patient ka full name bataiye, ya screen par saved profile choose kijiye.';

function patientPrompt(actor: Actor, profiles: { name: string }[], needsName?: boolean) {
    if (actor.kind === 'guest') return 'You’re browsing as a guest. Say “sign in” to choose a patient, or “continue as guest” to look at appointments.';
    if (!profiles.length) return 'Patient ka full name bataiye.';
    if (needsName || profiles.length !== 1) return fullNamePrompt;
    return `Kya yeh visit ${profiles[0].name} ke liye hai? Say yes or tell me the patient’s full name.`;
}

function patientNameFromSpeech(speech: string) {
    const text = speech.normalize('NFKC').trim().replace(/[.!?।]+$/u, '');
    const named = text.match(/^(?:the\s+)?(?:(?:patient(?:['’]s)?|my|his|her|their)\s+(?:full\s+)?name\s*(?:is\s+|:\s*)|add\s+(?:a new\s+|a\s+|new\s+)?patient\s+(?:named\s+)?|change\s+(?:the\s+)?patient\s+to\s+)(.+)$/iu)?.[1]
        ?? text.match(/^(?:(?:मेरा|उनका|मरीज़ का|मरीज का|पेशेंट का)\s+(?:पूरा\s+)?नाम\s+(?:है\s+)?|(?:mera|unka|patient ka)\s+(?:(?:poora|pura|full)\s+)?naam\s+(?:hai\s+)?)(.+)$/iu)?.[1];
    const forPatient = text.match(/(?:^|\s)(?:(?:it|this|that)(?:['’]s| is)|(?:the |this |my )?(?:visit|booking|appointment) is|book(?: it| this)?)\s+for\s+(.+)$/iu)?.[1]
        ?? text.match(/^for\s+(.+)$/iu)?.[1]
        ?? text.match(/^(?:यह|ये|वह|वो)\s+(.+?)\s+के\s+लिए(?:\s+(?:है|हैं))?$/u)?.[1]
        ?? text.match(/^(?:yeh?\s+)?(.+?)\s+ke\s+liye(?:\s+hai)?$/iu)?.[1];
    const name = (named ?? forPatient ?? text).replace(/(?:\s+(?:right now|for now|today|please|hai|है|हैं))+$/iu, '').replace(/[,;!?।]+$/u, '').trim();
    return { name, named: named !== undefined, forPatient: forPatient !== undefined };
}

function isPossibleName(name: string) {
    const words = name.split(/\s+/u);
    return name.length >= 2 && name.length <= 80 && words.length <= 6 && /^[\p{L}\p{M} .'’-]+$/u.test(name)
        && words.every(word => /\p{L}/u.test(word))
        && !/^(?:no\b|not\b|yes\b|yeah\b|okay\b|haan\b|nahi\b|nahin\b|book\b|new\b|follow.up\b|first\b|next\b|earliest\b|tomorrow\b|today\b|confirm\b|sign in\b|i\b|my\b|for\b|it\b|this\b|that\b|there\b|change\b|wait\b|please\b|tell\b|nope\b|thanks\b|thank you\b|doctor\b|हाँ|हां|नहीं|बस|ठीक|कल|आज)/iu.test(name)
        && !/^(?:can|could|would|should|what|where|when|why|how|you|your|speak|someone|somebody|another|different|mera|meri|kisi|koi)\b|^(?:किसी|कोई|मेरे|मेरी|क्या|कौन|कुछ|मैं)/iu.test(name)
        && !/\b(?:appointment|consultation|earliest|slot|wednesday|friday|pain|symptoms|fever)\b/iu.test(name);
}

export async function guidedWelcome(service: ClinicService, actor: Actor, draft: BookingDraft): Promise<GuidedReply> {
    if (draft.immediateHelpPaused) return { draft, step: guidedStep(draft, actor), immediateHelp: true, message: (await service.config()).immediateHelp };
    if (!draft.patientId) return { draft, step: 'patient', message: patientPrompt(actor, actor.kind === 'patient' ? await service.patients(actor) : [], draft.guidedPatientNeedsName) };
    const step = guidedStep(draft, actor);
    const message = !draft.provenance.visitType ? `${draft.patientName} ke liye new consultation hai ya follow-up?`
        : draft.guidedConcern !== 'done' ? 'Doctor se kis concern ke baare mein baat karni hai?'
        : !draft.provenance.doctorId ? 'Koi preferred doctor hai, ya aapko choose karne mein madad chahiye?'
        : draft.slot ? 'Aapka time selected hai. Say “review my appointment” to hear the details.'
        : 'Aapko kisi particular date par visit chahiye, ya earliest available slot?';
    return { draft, step: step === 'review' ? 'time' : step, message };
}

export async function guidedBookingTurn(service: ClinicService, actor: Actor, id: string, version: number, speech: string): Promise<GuidedReply> {
    let draft = await service.draft(actor, id);
    if (draft.version !== version) throw new ClinicError(409, 'DRAFT_CHANGED', 'Your newer edit is kept. Repeat your request if you still want to change it.');
    const text = normal(speech);
    const reply = (step: GuidedStep, message: string, extra: Partial<GuidedReply> = {}): GuidedReply => ({ draft, step, message, ...extra });
    const config = await service.config();
    const update = async (changes: Partial<BookingDraft>) => {
        draft = await service.patchDraft(actor, id, draft.version, { ...changes, source: 'ai_web' }, 'assistant');
    };
    const review = async (prefix = '') => {
        if (!draft.patientId || actor.kind === 'guest') return reply('patient', 'Your time is selected. Sign in and choose the patient to review the visit.', { signIn: actor.kind === 'guest' });
        draft = await service.review(actor, id, draft.version);
        return guidedReviewReply(draft, config, prefix);
    };
    if (draft.appointmentId) return reply('review', 'This appointment is already saved. Open My Profile to manage it.');
    if (immediateHelpWords.test(text)) draft = await service.pauseForImmediateHelp(actor, id);
    if (draft.immediateHelpPaused) return reply(guidedStep(draft, actor), config.immediateHelp, { immediateHelp: true });
    if (/\b(sign ?in|log ?in|verify (?:me|my (?:contact|email)))\b|साइन इन/i.test(text) && actor.kind === 'guest') return reply('patient', 'Please verify your email in the sign-in window. Your choices will be kept.', { signIn: true });
    if (/^(?:go back|back|change (?:date|time|slot)|no(?:,? change (?:the )?(?:time|date))?|wapas|वापस|नहीं)$/i.test(text) && draft.slot && draft.patientId) return reply('time', 'What date or time would you like instead?');
    if (/\b(?:which medicine|should i take|what treatment|diagnose|interpret my report)\b/i.test(text)) return reply(guidedStep(draft, actor), 'The clinical team can answer that. You can request a callback or book a consultation.');

    const patientRequest = patientNameFromSpeech(speech);
    if (actor.kind === 'patient' && (!draft.patientId || patientRequest.named)) {
        const profiles = await service.patients(actor);
        const { name } = patientRequest;
        const matches = profiles.filter(profile => normal(profile.name) === normal(name));
        const saysSelf = /^(?:me|myself|for me|yes,? (?:it['’]s |it is )?for me|(?:haan,? )?mere liye(?: hai)?|(?:हाँ,? |हां,? )?मेरे लिए(?: है)?)$/iu.test(text);
        const agrees = /^(?:yes|yes that is me|haan|han|हाँ|हां)$/iu.test(text) && !draft.guidedPatientNeedsName;
        const soleProfile = profiles.length === 1 && (saysSelf || agrees) ? profiles[0] : undefined;
        const chosen = matches.length === 1 ? matches[0] : soleProfile;
        const possibleName = isPossibleName(name);
        const newName = possibleName && /\s/u.test(name) && !matches.length;
        if (!chosen && !newName) {
            if (!draft.guidedPatientNeedsName) await update({ patientId: '', guidedPatientNeedsName: true });
            if (matches.length > 1) return reply('patient', 'Is naam se ek se zyada profiles hain. Screen par sahi patient choose kijiye.');
            if (possibleName && (patientRequest.forPatient || patientRequest.named || !/\s/u.test(name))) return reply('patient', name + ' ke liye, unka full name bataiye.');
            if (/^(?:no|nope|nahi|nahin|नहीं)$/iu.test(text)) return reply('patient', 'Theek hai, kisi aur patient ke liye. ' + fullNamePrompt);
            return reply('patient', patientPrompt(actor, profiles, true));
        }
        draft = await service.selectGuidedPatient(actor, id, draft.version, chosen?.name || name, newName);
        if (draft.slot && draft.guidedConcern === 'done') return review();
        const next = await guidedWelcome(service, actor, draft);
        return { ...next, message: !draft.provenance.visitType ? next.message : draft.patientName + ' select ho gaye hain. ' + next.message };
    }
    if (actor.kind === 'guest' && /\bcontinue as guest\b|guest mode|guest ke taur/i.test(text)) return reply('visit', 'Theek hai. New consultation hai ya follow-up?');

    const interpreted = infer(speech, draft, config).patch;
    if (!draft.provenance.visitType) {
        if (!interpreted.visitType && (/^(?:new|first|consultation|naya|नई|पहला)$/i.test(text) || /\bnew (?:appointment|visit)\b|पहली (?:मुलाकात|कंसल्टेशन)/iu.test(text))) interpreted.visitType = 'consultation';
        if (!interpreted.visitType) return reply('visit', 'Yeh new consultation hai ya follow-up?');
        await update({ visitType: interpreted.visitType, ...(interpreted.doctorId ? { doctorId: interpreted.doctorId } : {}) });
        return reply('visit', 'Doctor se kis concern ke baare mein baat karni hai?');
    }
    if (interpreted.visitType && interpreted.visitType !== draft.visitType) await update({ visitType: interpreted.visitType });
    if (draft.guidedConcern !== 'done') {
        if (((draft.concern || draft.guidedConcern === 'more') && noMore.test(text)) || /^(?:skip|skip the note|no note|no concern to add)$/i.test(text)) {
            await update({ guidedConcern: 'done' });
        } else {
            const eye = /\b(?:eye|eyes|vision|aankh(?:en)?)\b|आँख|आंख|नज़र/i.test(text);
            const areas = [...new Set([...draft.bodyAreas, ...(interpreted.bodyAreas || []), ...(eye ? ['Eyes'] : [])])].filter(area => config.bodyAreas.includes(area));
            const concern = interpreted.concern || speech.trim();
            if (earliestWords.test(text) || requestedBookingTime(text) || interpreted.date || interpreted.doctorId) return reply('visit', 'First tell me what you want to discuss, or say “skip the note.”');
            await update({ concern: [draft.concern, concern].filter(Boolean).join('. ').slice(0, 700), bodyAreas: areas, guidedConcern: 'more' });
            return reply('visit', areas.includes('Eyes') ? 'Eyes note kar liya. Koi specific eye concern ya kuch aur doctor ko batana hai? Say “nothing else” to continue.' : 'Concern note kar liya. Doctor ke liye kuch aur add karna hai? Say “nothing else” to continue.');
        }
    }
    const suggested = specialtyOption(config, draft);
    if (interpreted.doctorId) await update({ doctorId: interpreted.doctorId });
    if (!draft.provenance.doctorId) {
        if (suggested && !noMore.test(text) && /^(?:use that doctor|that doctor|choose that doctor|go ahead|haan unke saath|हाँ उन्हीं के साथ|yes,? use that doctor)$/i.test(text)) await update({ doctorId: suggested.id });
        else return reply('visit', suggested ? `${suggested.name} (${suggested.specialty}) is a clinic option. Say their name to choose them, or choose another doctor on screen.` : 'This clinic doesn’t list a matching specialist. You can contact reception or explicitly pick a listed doctor if that’s what you want.');
    }
    if (/\b(?:review|read back|review my appointment)\b|रिव्यू/i.test(text) && draft.slot) return review();
    const date = interpreted.date || draft.date;
    const target = requestedBookingTime(text);
    if (earliestWords.test(text)) {
        const earliest = await service.earliestAvailability(draft.doctorId, interpreted.date || clinicDate(), draft.visitType);
        if (!earliest) return reply('time', 'No slots are available for this doctor within the booking window. Try another doctor or call reception.', { slots: [] });
        await update({ date: earliest.date, slot: earliest.start });
        if (!draft.slot) return reply('time', 'Someone just took that slot. Ask for the earliest time again or choose a different slot.');
        return review('I selected the earliest available time. ');
    }
    if (!target && !interpreted.date && !/morning|evening|afternoon|shaam|subah|शाम|सुबह/i.test(text)) return reply('time', 'Which date or time works for you? You can also say “earliest available.”');
    if (interpreted.date && interpreted.date !== draft.date) await update({ date });
    const available = await service.availability(draft.doctorId, draft.date, draft.visitType);
    const matches = preferredBookingSlots(available, text);
    const exact = target?.mode === 'exact' ? available.find(slot => slot.time === target.time) : undefined;
    if (exact) {
        await update({ slot: exact.start });
        if (draft.slot === exact.start) return review('I selected that time. ');
    } else if (target?.mode === 'exact' && draft.slot) await update({ slot: '' });
    const list = matches.slice(0, 3).map(slot => spokenTime(slot.time)).join(', ');
    const message = target?.mode === 'around' ? 'Do you want that exact time, just before it, or just after it?'
        : target?.mode === 'exact' ? `That exact time isn’t available.${list ? ` The closest times are ${list}.` : ' Try another date.'}`
        : list ? `For ${dateLabel(draft.date)}, available options include ${list}. Which time should I select?` : 'No matching times for that day. Try another date or ask for the earliest available slot.';
    return reply('time', message, { slots: matches });
}
