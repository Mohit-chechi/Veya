'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, AudioLines, CalendarDays, Check, CheckCircle2, Clock3, ShieldCheck, MapPin, ChevronDown } from 'lucide-react';
import { api, Appointment, Draft, Patient, Slot, VisitType, formatDate, formatTime, addDays, label, ApiError } from '@/api/clinic';
import { useClinic, ErrorBox, PageLoading } from './provider';
import { useClinicVoice, type ClinicVoiceEvent } from './use-clinic-voice';
import { BookingAssistant, CopyBookingChat, type ConversationLine } from './booking-assistant';
import { BookingDialog } from './booking-dialog';
import { VerifyPage } from './auth-pages';
const stepIndex = { patient: 0, visit: 1, time: 2, review: 3 } as const;
const firstMessage = 'Hi, I’m Veya. Tell me who the visit is for, or the doctor and time you have in mind.';
export function BookingPage({ doctorId, initialDate, voice = false, reception = false, voiceFallback = false }: {
    doctorId?: string;
    initialDate?: string;
    voice?: boolean;
    reception?: boolean;
    voiceFallback?: boolean;
}) {
    const { clinic, actor, loading, error: clinicError, refresh } = useClinic();
    const [draft, setDraft] = useState<Draft | null>(null);
    const [slots, setSlots] = useState<Slot[]>([]);
    const [patients, setPatients] = useState<Patient[]>([]);
    const [busy, setBusy] = useState(false);
    const [slotLoading, setSlotLoading] = useState(false);
    const [slotRefresh, setSlotRefresh] = useState(0);
    const [error, setError] = useState('');
    const [name, setName] = useState('');
    const [contact, setContact] = useState('');
    const [note, setNote] = useState('');
    const noteDirty = useRef(false);
    const [ageInput, setAgeInput] = useState('');
    const ageTimer = useRef<number | null>(null);
    const ageDirty = useRef(false);
    const [reviewing, setReviewing] = useState(false);
    const [saved, setSaved] = useState<Appointment | null>(null);
    const assistant = voice && !reception;
    const bookingPath = assistant ? '/assistant' : '/book';
    const [step, setStep] = useState(0);
    const [verifyOpen, setVerifyOpen] = useState(false);
    const [receiptOpen, setReceiptOpen] = useState(true);
    const [matching, setMatching] = useState<Slot[] | null>(null);
    const [showAll, setShowAll] = useState(false);
    const [typedBusy, setTypedBusy] = useState(false);
    const [typed, setTyped] = useState('');
    const [chat, setChat] = useState<ConversationLine[]>([{ who: 'assistant', text: firstMessage }]);
    const restartVoice = useRef(false);
    const say = useCallback((who: ConversationLine['who'], text: string, streaming = false) => {
        if (!text.trim()) return;
        setChat(lines => {
            const last = lines.at(-1);
            if (last?.who === who && last.text === text) return lines;
            const next = { who, text };
            return streaming && last?.who === who && text.startsWith(last.text) ? [...lines.slice(0, -1), next] : [...lines, next];
        });
    }, []);
    const [immediateHelp, setImmediateHelp] = useState(false);
    const liveSyncRef = useRef<(() => void) | null>(null);
    const draftRef = useRef<Draft | null>(null);
    const pending = useRef(Promise.resolve());
    const confirmKey = useRef('');
    const slotsSeq = useRef(0);
    const initialized = useRef(false);
    const loadPatients = useCallback(async () => { if (!actor || actor.kind === 'guest')
        return; setPatients(await api<Patient[]>('/patients')); }, [actor]);
    const accept = useCallback((d: Draft) => { draftRef.current = d; setDraft(d); if (d.immediateHelpPaused) setImmediateHelp(true); if (!noteDirty.current)
        setNote(d.concern); if (!ageDirty.current)
        setAgeInput(d.patientAge === undefined ? '' : String(d.patientAge)); }, []);
    useEffect(() => () => { if (ageTimer.current) window.clearTimeout(ageTimer.current); }, []);
    useEffect(() => { if (loading || !actor || initialized.current)
        return; if (reception && actor.kind !== 'staff')
        return; initialized.current = true; void (async () => { try {
        let d = await api<Draft | null>('/drafts/current');
        if (!d || d.appointmentId || reception !== ['reception', 'walk_in'].includes(d.source) || (doctorId && doctorId !== d.doctorId))
            d = await api<Draft>('/drafts', { method: 'POST', body: { doctorId, reception } });
        if (initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) && d.date !== initialDate && !d.slot)
            d = await api<Draft>(`/drafts/${d.id}`, { method: 'PATCH', body: { version: d.version, patch: { date: initialDate } } });
        accept(d);
        await loadPatients();
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Could not start booking');
    } })(); }, [loading, actor, reception, doctorId, initialDate, accept, loadPatients]);
    useEffect(() => { void loadPatients().catch(() => { }); }, [loadPatients, draft?.patientId]);
    useEffect(() => { if (!draft)
        return; const seq = ++slotsSeq.current; setSlotLoading(true); void api<Slot[]>(`/slots?doctorId=${draft.doctorId}&date=${draft.date}&visitType=${draft.visitType}`).then(s => { if (seq === slotsSeq.current)
        { setSlots(s); if (!s.length) void api('/events', { method: 'POST', body: { type: 'no_availability', recordId: draft.id, reason: 'no_slot' } }).catch(() => {}); } }).catch(e => { if (seq === slotsSeq.current)
        setError(e.message); }).finally(() => { if (seq === slotsSeq.current)
        setSlotLoading(false); }); }, [draft?.doctorId, draft?.date, draft?.visitType, slotRefresh]);
    const patch = useCallback((values: Partial<Omit<Draft, 'patientAge'>> & { patientAge?: number | null }) => { if (values.doctorId || values.date || values.visitType) { setMatching(null); setShowAll(false); } setReviewing(false); setError(''); pending.current = pending.current.catch(() => { }).then(async () => { const current = draftRef.current; if (!current)
        return; try {
        const updated = await api<Draft>(`/drafts/${current.id}`, { method: 'PATCH', body: { version: current.version, patch: values } });
        accept(updated);
        if (values.slot && updated.slot !== values.slot) setError('That time is no longer available. Choose another slot.');
        liveSyncRef.current?.();
    }
    catch (e) {
        if (e instanceof ApiError && e.code === 'DRAFT_CHANGED') {
            const latest = await api<Draft>(`/drafts/${current.id}`);
            const updated = await api<Draft>(`/drafts/${current.id}`, { method: 'PATCH', body: { version: latest.version, patch: values } });
            accept(updated);
            if (values.slot && updated.slot !== values.slot) setError('That time is no longer available. Choose another slot.');
            liveSyncRef.current?.();
        }
        else
            setError(e instanceof Error ? e.message : 'Could not save edit');
    } }); return pending.current; }, [accept]);
    const recover = useCallback(() => { const d = draftRef.current; if (d) void api<Draft>(`/drafts/${d.id}`).then(async latest => { if (draftRef.current?.id !== latest.id || draftRef.current.version > latest.version) return; accept(latest); if (latest.appointmentId) setSaved(await api<Appointment>(`/appointments/${latest.appointmentId}`)); }).catch(() => {}); }, [accept]);
    function presentGuided(event: ClinicVoiceEvent) {
        if (!event.draft || event.draft.id !== draftRef.current?.id || event.draft.version < draftRef.current.version) return;
        accept(event.draft);
        if (event.step) setStep(stepIndex[event.step]);
        setReviewing(Boolean(event.review && event.draft.review));
        if (event.review) confirmKey.current = crypto.randomUUID();
        setMatching(event.slots ?? null);
        setShowAll(false);
        setImmediateHelp(Boolean(event.immediateHelp || event.draft.immediateHelpPaused));
        if (event.message) say('assistant', event.message);
        if (event.signIn) openVerification();
    }
    const live = useClinicVoice(event => {
        switch (event.type) {
            case 'clinic.heard':
                say('patient', event.text || '', true);
                break;
            case 'clinic.assistant':
                say('assistant', event.text || '', true);
                break;
            case 'clinic.draft':
                if (event.draft && event.draft.id === draftRef.current?.id && event.draft.version >= draftRef.current.version) {
                    accept(event.draft); setReviewing(false);
                    setStep(event.draft.slot ? stepIndex.review : event.draft.provenance.doctorId ? stepIndex.time : event.draft.patientId ? stepIndex.visit : stepIndex.patient);
                }
                break;
            case 'clinic.slots':
                setMatching(event.slots || []); setShowAll(false); setStep(stepIndex.time);
                break;
            case 'clinic.review_ready':
                if (event.draft) { accept(event.draft); setReviewing(true); setStep(stepIndex.review); confirmKey.current = crypto.randomUUID(); }
                break;
            case 'clinic.sign_in':
                openVerification();
                break;
            case 'clinic.immediate_help':
                setImmediateHelp(true); setReviewing(false);
                break;
            case 'clinic.guided':
                presentGuided(event);
                break;
            case 'clinic.guided_error': {
                const message = event.message || 'Could not update the booking. Please try again.';
                setReviewing(false);
                if (event.code === 'SLOT_UNAVAILABLE') { setStep(stepIndex.time); setMatching(null); setSlotRefresh(value => value + 1); }
                setError(message);
                say('assistant', message);
                recover();
                break;
            }
            case 'clinic.confirmed': {
                if (!event.appointment) break;
                setSaved(event.appointment);
                const message = 'Appointment confirmed. Your reference is ' + event.appointment.reference + '. You can find it in My Profile.';
                say('assistant', message);
                break;
            }
        }
    }, recover);
    useEffect(() => { liveSyncRef.current = live.state !== 'idle' ? live.sync : null; }, [live.state, live.sync]);
    async function typedTurn() {
        const text = typed.trim();
        if (!draftRef.current || !text || typedBusy) return;
        if (live.sendText(text)) { setTyped(''); say('patient', text); return; }
        setTypedBusy(true); setTyped(''); setReviewing(false); say('patient', text);
        try {
            await pending.current;
            const before = draftRef.current!;
            const result = await api<Omit<ClinicVoiceEvent, 'type'>>('/assistant/conversation-turn', { method: 'POST', body: { draftId: before.id, version: before.version, text } });
            if (result.appointment) setSaved(result.appointment);
            presentGuided({ type: 'clinic.guided', ...result });
        } catch (e) {
            setTyped(value => value || text);
            say('assistant', e instanceof Error ? e.message : 'Use the form to continue.');
        } finally { setTypedBusy(false); }
    }
    function openVerification() { restartVoice.current = live.state !== 'idle'; if (restartVoice.current) live.stop(); setVerifyOpen(true); }
    async function resumeAfterVerification() {
        setVerifyOpen(false);
        try { const current = await api<Draft | null>('/drafts/current'); if (current) { accept(current); setStep(stepIndex.patient); if (restartVoice.current) live.start(current, false, { conversational: true }); } }
        catch (e) { setError(e instanceof Error ? e.message : 'Could not reopen the draft.'); }
        finally { restartVoice.current = false; }
    }
    async function addPatient() { setBusy(true); setError(''); try {
        const p = await api<Patient>('/patients', { method: 'POST', body: { name, ...(reception ? { contact } : {}) } });
        await loadPatients();
        await patch({ patientId: p.id });
        if (assistant) setStep(draftRef.current?.slot ? stepIndex.review : stepIndex.visit);
        setName('');
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Could not add patient');
    }
    finally {
        setBusy(false);
    } }
    async function review() { setBusy(true); setError(''); try {
        await pending.current;
        if (note !== draftRef.current?.concern) {
            await patch({ concern: note });
            noteDirty.current = false;
        }
        const d = draftRef.current!;
        const r = await api<Draft>(`/drafts/${d.id}/review`, { method: 'POST', body: {} });
        accept(r);
        confirmKey.current = crypto.randomUUID();
        setReviewing(true);
        if (assistant) { setStep(stepIndex.review); if (live.state !== 'idle' && r.review) live.reviewSpoken(r.review.token); }
    }
    catch (e) {
        if (e instanceof ApiError && e.code === 'NEEDS_VERIFICATION')
            openVerification();
        else {
            setError(e instanceof Error ? e.message : 'Review unavailable');
            const d = draftRef.current;
            if (d)
                accept(await api<Draft>(`/drafts/${d.id}`));
        }
    }
    finally {
        setBusy(false);
    } }
    async function confirm() { if (!draftRef.current?.review || immediateHelp)
        return; setBusy(true); setError(''); try {
        const d = draftRef.current;
        const a = await api<Appointment>(`/drafts/${d.id}/confirm`, { method: 'POST', body: { token: d.review!.token, key: confirmKey.current, confirmed: true } });
        setSaved(a);
        live.stop();
        say('assistant', `Your appointment is confirmed. Reference ${a.reference}.`);
    }
    catch (e) {
        recover();
        setError(e instanceof Error ? e.message : 'Confirmation could not be received. Retry uses the same booking key.');
    }
    finally {
        setBusy(false);
    } }
    if (loading) return <PageLoading variant="split" />;
    if (!clinic) return <div className="page-container"><ErrorBox message={clinicError || 'Clinic unavailable'} retry={() => void refresh()} showSupport /></div>;
    if (reception && actor?.kind !== 'staff') return <ErrorBox message="Sign in as reception to use desk booking."/>;
    if (!draft) return error ? <div className="page-container"><ErrorBox message={error} showSupport /></div> : <PageLoading variant="split" />;

    const doctor = clinic.doctors.find(item => item.id === draft.doctorId);
    const currentSlots = matching && !showAll ? matching.filter(option => slots.some(slot => slot.start === option.start)) : slots;
    const canReview = Boolean(draft.slot && draft.patientId && !immediateHelp && !busy);
    const signedInAccount = actor?.kind === 'patient' ? `Signed in as ${actor.contact || 'a verified account'}` : '';
    const stepNames = ['Patient', 'Visit & doctor', 'Date & time', 'Review'];
    const reviewActive = reviewing && Boolean(draft.review);
    const continueStep = step === stepIndex.patient ? Boolean(draft.patientId || actor?.kind === 'guest') : step === stepIndex.visit ? Boolean(draft.provenance.doctorId || doctorId) : Boolean(draft.slot);
    function goToStep(index: number) { live.disarm(); setReviewing(false); setStep(index); }

    async function findNextDay() {
        if (!draft || !clinic) return;
        setBusy(true); setError('');
        try {
            for (let index = 1; index <= clinic.bookingWindowDays; index++) {
                if (draftRef.current?.version !== draft.version) return;
                const date = addDays(draft.date, index);
                const available = await api<Slot[]>(`/slots?doctorId=${draft.doctorId}&date=${date}&visitType=${draft.visitType}`);
                if (available.length && draftRef.current?.version === draft.version) { await patch({ date }); return; }
            }
            if (draftRef.current?.version === draft.version) setError('No later slots are available. Please contact reception.');
        } catch (e) { setError(e instanceof Error ? e.message : 'Could not check later dates.'); }
        finally { setBusy(false); }
    }

    if (saved) {
        const savedDoctor = clinic.doctors.find(item => item.id === saved.doctorId);
        const receipt = <div className="confirmation-card veya-receipt"><CheckCircle2 size={34}/><h1>Appointment confirmed.</h1><div className="confirmation-reference">{saved.reference}</div><div className="confirmed-details"><h3>{saved.patientName}</h3><p>{savedDoctor?.name} · {label(saved.visitType)}</p><strong>{formatDate(saved.date)} · {formatTime(saved.start)}</strong><p><MapPin size={16}/>{clinic.address}</p><p>Consultation fee · ₹{saved.fee}</p></div><Link className="btn primary full" href={reception ? '/staff/appointments' : `/my/appointments/${saved.id}`}>{reception ? 'View in calendar' : 'View appointment'} <ArrowRight size={17}/></Link>{!reception && <><Link className="btn outline full" href="/my">Open my profile</Link><Link className="text-link" href={`/help?appointment=${encodeURIComponent(saved.id)}`}>Raise a request for this visit <ArrowRight size={16}/></Link></>}{assistant && <CopyBookingChat lines={chat}/>}<button className="btn quiet full" onClick={async () => { try { const next = await api<Draft>('/drafts', { method: 'POST', body: { doctorId: saved.doctorId, reception } }); accept(next); setSaved(null); setReceiptOpen(true); setReviewing(false); setStep(0); setMatching(null); setShowAll(false); setChat([{ who: 'assistant', text: firstMessage }]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not start another booking.'); } }}>Start another booking</button>{error && <ErrorBox message={error}/>}</div>;
        return <div className="confirmation-page">{receiptOpen ? <BookingDialog title="Appointment confirmed" onClose={() => setReceiptOpen(false)}>{receipt}</BookingDialog> : receipt}</div>;
    }

    const reviewButton = <button className="btn primary full" onClick={() => void (reviewActive ? confirm() : review())} disabled={!canReview}>{busy ? 'Saving…' : reviewActive ? 'Confirm appointment' : 'Review appointment'} <ArrowRight size={17}/></button>;
    const intakeFields = <><label htmlFor="concern">Note for your doctor <span className="optional">Optional</span></label><textarea id="concern" value={note} maxLength={700} onChange={event => { noteDirty.current = true; setNote(event.target.value); }} onBlur={() => { if (note !== draftRef.current?.concern) void patch({ concern: note }).finally(() => { noteDirty.current = false; }); else noteDirty.current = false; }} placeholder="In your own words" rows={3}/>
                    <div className="tag-editor"><span>Patient-reported area</span><div>{draft.bodyAreas.map(tag => <button type="button" className="body-tag" key={tag} onClick={() => void patch({ bodyAreas: draft.bodyAreas.filter(item => item !== tag) })}>{tag} ×</button>)}</div><select aria-label="Add or edit body-area tag" value="" onChange={event => { if (event.target.value && !draft.bodyAreas.includes(event.target.value)) void patch({ bodyAreas: [...draft.bodyAreas, event.target.value] }); }}><option value="">Add a body area</option>{clinic.bodyAreas.map(tag => <option key={tag}>{tag}</option>)}</select></div>
                    <label className="check-label"><input type="checkbox" checked={draft.intakeApproved} onChange={event => void patch({ intakeApproved: event.target.checked })}/>Share this note and its tags with the clinical team.</label></>;
    return <div className={reception ? 'veya-booking reception-booking' : `page-container booking-container veya-booking ${assistant ? 'guided-booking' : 'manual-booking'}`}>
        <div className="booking-heading"><div><Link href={reception ? '/staff/appointments' : '/'} className="text-link"><ArrowLeft size={15}/>{reception ? 'Calendar' : 'Home'}</Link><h1>{reception ? 'New reception booking' : assistant ? 'Book with Veya.' : 'Book an appointment.'}</h1><p>{assistant ? "Speak or type. Follow your appointment as it takes shape." : "Choose a doctor, a date and a time."}</p>{assistant && <p className="veya-account-state" role="status">{signedInAccount || 'Guest · not signed in'}</p>}</div>{!reception && <Link className="btn outline" href={assistant ? '/book' : '/assistant'}>{assistant ? <CalendarDays size={17}/> : <AudioLines size={17}/>} {assistant ? 'Use manual form' : 'Use voice booking'}</Link>}</div>
        {voiceFallback && !assistant && <div className="veya-voice-error-banner" role="status"><AudioLines size={17} aria-hidden="true" /> Awaaz kaam nahi kar rahi — yahan type karein. All live clinic slots remain available below.</div>}
        {error && <ErrorBox message={error}/>}
        {immediateHelp && <div className="immediate-help" role="alert"><h3>Immediate help comes first</h3><p>{clinic.immediateHelp}</p><strong>India emergency number: 112</strong><button className="btn outline" onClick={async () => { try { accept(await api<Draft>(`/drafts/${draft.id}/acknowledge-help`, { method: 'POST', body: { acknowledged: true } })); setImmediateHelp(false); liveSyncRef.current?.(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not resume booking.'); } }}>I understand — return to booking</button></div>}
        <div className="booking-grid">
            {assistant && <BookingAssistant lines={chat} state={live.state} muted={live.muted} error={live.error} typed={typed} draft={draft} doctorName={doctor?.name} subscribeLevel={live.subscribeLevel} hasReplay={live.hasReplay} onRepeat={live.repeatLast} busy={typedBusy} confirmSummary={reviewActive && draft.review && doctor && draft.slot ? { patientName: draft.patientName, doctorName: doctor.name, visitLabel: label(draft.visitType), dateLabel: formatDate(draft.date, true), timeLabel: formatTime(draft.slot), fee: doctor.fees[draft.visitType], noteShared: Boolean(draft.intakeApproved && draft.concern), version: draft.version, busy, onApprove: () => void confirm(), onEdit: () => goToStep(stepIndex.time) } : undefined} onType={setTyped} onSend={() => void typedTurn()} onVoice={() => { if (live.state === 'idle') live.start(draft, false, { conversational: true }); else live.stop(); }} onMute={live.mute}/>}
            <div className="booking-fields" data-active-step={assistant ? step : 'all'}>
                {assistant && <nav className="veya-stepper" aria-label="Booking steps">{stepNames.map((heading, index) => <button type="button" key={heading} aria-current={index === step ? 'step' : undefined} onClick={() => goToStep(index)}><span>{index + 1}</span>{heading}</button>)}</nav>}
                <section className="booking-step" hidden={assistant && step !== stepIndex.visit}><span className="step-number">{assistant ? 2 : 1}</span><div className="step-content"><div className="step-title"><h2>Visit and doctor</h2></div>
                    <div className="visit-type-grid">{(['consultation', 'follow_up'] as VisitType[]).map(type => { const selected = draft.visitType === type && (!assistant || Boolean(draft.provenance.visitType)); return <button type="button" key={type} className={`choice-card ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={() => void patch({ visitType: type })}><span>{label(type)}</span><small>{type === 'consultation' ? 'First visit or new concern' : 'Related to an earlier visit'}</small>{selected && <Check size={16}/>}</button>; })}</div>
                    <label htmlFor="doctor">Doctor</label><select id="doctor" value={assistant && !draft.provenance.doctorId && !doctorId ? "" : draft.doctorId} onChange={event => { if (event.target.value) void patch({ doctorId: event.target.value }); }}>{assistant && <option value="">Choose a doctor</option>}{clinic.doctors.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.name} · {item.specialty}</option>)}</select>
                    <p className="field-note">{doctor?.durations[draft.visitType]} min · ₹{doctor?.fees[draft.visitType]} · In person</p>{doctor && <Link className="text-link" href={`/doctors/${doctor.id}`} target="_blank" rel="noopener noreferrer">View doctor profile <ArrowRight size={15}/></Link>}
                    {assistant && intakeFields}
                    {reception && <><label htmlFor="source">Booking source</label><select id="source" value={draft.source} onChange={event => void patch({ source: event.target.value })}><option value="reception">Reception — future appointment</option><option value="walk_in">Walk-in — registered on arrival today</option></select></>}
                </div></section>
                <section className="booking-step" hidden={assistant && step !== stepIndex.time}><span className="step-number">{assistant ? 3 : 2}</span><div className="step-content"><div className="step-title"><h2>Choose a time</h2><span>Clinic time · IST</span></div>
                    <label htmlFor="date">Appointment date</label><input id="date" type="date" value={draft.date} onChange={event => { if (event.target.value) void patch({ date: event.target.value }); }}/>
                    <div className="date-pills">{Array.from({ length: 5 }, (_, index) => addDays(draft.date, index)).map(date => <button type="button" key={date} aria-pressed={draft.date === date} className={draft.date === date ? 'selected' : ''} onClick={() => void patch({ date })}>{formatDate(date, true)}</button>)}</div>
                    <p className="exact-date">{formatDate(draft.date)}</p>
                    {slotLoading ? <p className="field-note" role="status">Checking the shared calendar…</p> : !slots.length ? <div className="no-slots"><Clock3 size={23}/><h3>No availability on this day</h3><button className="btn outline" disabled={busy} onClick={() => void findNextDay()}>Find next available day <ArrowRight size={16}/></button></div> : <>
                        <div className="veya-slot-heading"><span>{matching && !showAll ? 'Matching times' : 'Available times'} · {currentSlots.length}</span>{matching && <button className="text-link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show matching times' : 'Show all times'}</button>}</div>
                        {currentSlots.length ? <div className="slot-grid">{currentSlots.map(slot => <button type="button" key={slot.start} aria-pressed={slot.start === draft.slot} className={`slot-button ${slot.start === draft.slot ? 'selected' : ''}`} onClick={() => void patch({ slot: slot.start }).then(() => { if (assistant && draftRef.current?.slot === slot.start) setStep(stepIndex.review); })}>{formatTime(slot.start)}{slot.start === draft.slot && <Check size={14}/>}</button>)}</div> : <p role="status">No available times match that preference. Show all times or choose another date.</p>}
                    </>}
                </div></section>
                <section className="booking-step" hidden={assistant && step !== stepIndex.patient}><span className="step-number">{assistant ? 1 : 3}</span><div className="step-content"><div className="step-title"><h2>Patient details</h2></div>{!assistant && signedInAccount && <p className="field-note">{signedInAccount}</p>}
                    {actor?.kind === 'guest' ? <div className="verification-callout"><ShieldCheck size={21}/><div><h3>Sign in to save your visit</h3><p>Your choices stay here while you verify your email.</p><button type="button" className="btn outline" onClick={openVerification}>Verify my contact <ArrowRight size={16}/></button></div></div> : <><label htmlFor="patient">Patient</label><select id="patient" value={draft.patientId} onChange={event => { const id = event.target.value; if (id) void patch({ patientId: id }).then(() => { if (assistant && draftRef.current?.patientId === id) setStep(draftRef.current.slot ? stepIndex.review : stepIndex.visit); }); }}><option value="">Choose a patient</option>{patients.map(patient => <option key={patient.id} value={patient.id}>{patient.name}</option>)}</select><details className="add-patient" open={!patients.length || undefined}><summary>Add a new patient <ChevronDown size={15}/></summary><label htmlFor="patient-name">Full name</label><input id="patient-name" value={name} onChange={event => setName(event.target.value)} />{reception && <><label htmlFor="patient-contact">Patient contact</label><input id="patient-contact" value={contact} onChange={event => setContact(event.target.value)}/></>}<button className="btn outline" disabled={busy || name.trim().length < 2} onClick={() => void addPatient()}>Add & select patient</button></details></>}
                    {draft.patientId && <><label htmlFor="patient-age">Patient age <span className="optional">Optional · you can skip</span></label><input id="patient-age" type="number" min="0" max="120" value={ageInput} onChange={event => { const raw = event.target.value; ageDirty.current = true; setAgeInput(raw); if (ageTimer.current) window.clearTimeout(ageTimer.current); ageTimer.current = window.setTimeout(() => { if (raw === '') void patch({ patientAge: null, ageSkipped: true }).finally(() => { ageDirty.current = false; }); else { const num = Number(raw); if (Number.isInteger(num) && num >= 0 && num <= 120) void patch({ patientAge: num, ageSkipped: false }).finally(() => { ageDirty.current = false; }); else ageDirty.current = false; } }, 450); }} onBlur={() => { if (!ageDirty.current) return; if (ageTimer.current) { window.clearTimeout(ageTimer.current); ageTimer.current = null; } const raw = ageInput.trim(); if (raw === '') void patch({ patientAge: null, ageSkipped: true }).finally(() => { ageDirty.current = false; }); else { const num = Number(raw); if (Number.isInteger(num) && num >= 0 && num <= 120) void patch({ patientAge: num, ageSkipped: false }).finally(() => { ageDirty.current = false; }); else ageDirty.current = false; } }}/></>}{!assistant && intakeFields}
                </div></section>
                {assistant && step === stepIndex.review && <section className="booking-step"><span className="step-number">4</span><div className="step-content"><div className="step-title"><h2>Review your appointment</h2></div>{draft.slot && draft.patientId ? <><p>{draft.patientName} · {doctor?.name}</p><p>{formatDate(draft.date)} · {formatTime(draft.slot)} IST · ₹{doctor?.fees[draft.visitType]}</p>{reviewActive ? <p className="field-note">Check these details. Confirm on screen or say “yes, confirm” after the voice review.</p> : <p className="field-note">Ask Veya to review or use Review appointment.</p>}{reviewButton}</> : <p className="field-note">Choose a patient and an available time before reviewing.</p>}</div></section>}
                {assistant && <div className="veya-step-actions"><button type="button" className="btn outline" disabled={!step} onClick={() => goToStep(step - 1)}><ArrowLeft size={17}/> Back</button>{step < stepIndex.review && <button type="button" className="btn primary" disabled={!continueStep} onClick={() => goToStep(step + 1)}>Continue <ArrowRight size={17}/></button>}</div>}
            </div>
            <aside className="booking-side"><div className="review-card"><div className="review-card-heading"><CalendarDays size={19}/><h2>Your appointment</h2></div><dl><div><dt>Doctor</dt><dd>{assistant && !draft.provenance.doctorId ? 'Not chosen yet' : doctor?.name}</dd></div><div><dt>Visit</dt><dd>{label(draft.visitType)}</dd></div><div><dt>Date</dt><dd>{formatDate(draft.date, true)}</dd></div><div><dt>Time</dt><dd>{draft.slot ? formatTime(draft.slot) : 'Choose a time'}</dd></div><div><dt>Patient</dt><dd>{draft.patientName || 'Not selected'}{draft.patientAge !== undefined ? ` · age ${draft.patientAge}` : ''}</dd></div></dl><div className="review-fee"><span>Published fee</span><strong>₹{doctor?.fees[draft.visitType]}</strong></div>
                {draft.bodyAreas.length > 0 && <p className="field-note">Intake · {draft.bodyAreas.join(' · ')}</p>}
                {reviewActive && <div className="final-review"><h3>Is everything correct?</h3><p>{draft.patientName} · {doctor?.name}</p><p>{formatDate(draft.date)} · {formatTime(draft.slot)} IST</p><p>{clinic.address}</p>{draft.intakeApproved && <p>Sharing: {draft.concern || 'No note'}</p>}<button className="text-link" onClick={() => goToStep(stepIndex.time)}>Edit my choices</button>{live.state !== 'idle' && <button className="btn outline full" onClick={() => live.reviewSpoken(draft.review!.token)}>Read back & confirm by voice</button>}</div>}
                {actor?.kind === 'guest' && draft.slot && !(assistant && step === stepIndex.patient) ? <button className="btn primary full" onClick={openVerification}>Sign in & continue <ArrowRight size={17}/></button> : reviewButton}
                <Link className="text-link veya-review-help" href="/help">Raise a request <ArrowRight size={15}/></Link>
            </div></aside>
        </div>
        {!reception && !assistant && <div className="mobile-booking-action"><div><strong>{draft.slot ? formatTime(draft.slot) : 'Choose a time'}</strong><span>{doctor?.name} · {formatDate(draft.date, true)}</span></div>{actor?.kind === 'guest' ? <button className="btn primary" disabled={!draft.slot || immediateHelp} onClick={openVerification}>Sign in</button> : <button className="btn primary" disabled={!canReview} onClick={() => void (reviewActive ? confirm() : review())}>{reviewActive ? 'Confirm' : 'Review'}</button>}</div>}
        {verifyOpen && <BookingDialog title="Sign in to Veya" onClose={() => setVerifyOpen(false)}><VerifyPage returnTo={bookingPath} onVerified={() => void resumeAfterVerification()}/></BookingDialog>}
    </div>;
}
