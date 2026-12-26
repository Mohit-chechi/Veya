'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Inbox, MessageCircle, PhoneCall, Send, ShieldCheck, Search, Stethoscope, Check } from 'lucide-react';
import { api, Appointment, ClinicRequest, Draft, Patient, addDays, formatDate, formatTime, localDate, label } from '@/api/clinic';
import { useClinic, ErrorBox, PageLoading, Empty, Status } from './provider';
import { ReceptionGrant } from './reception-grant';
import { BookingDialog } from './booking-dialog';
import { BookingAssistant, type ConversationLine } from './booking-assistant';
import { useClinicVoice } from './use-clinic-voice';
export function HelpPage({ appointmentId }: {
    appointmentId?: string;
}) {
    const { actor, clinic } = useClinic();
    const [appointments, setAppointments] = useState<Appointment[]>([]);
    const [patients, setPatients] = useState<Patient[]>([]);
    const [visit, setVisit] = useState(appointmentId || '');
    const [patient, setPatient] = useState('');
    const [category, setCategory] = useState('complaint');
    const [summary, setSummary] = useState('');
    const [resolution, setResolution] = useState('');
    const [amount, setAmount] = useState('');
    const [review, setReview] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState<ClinicRequest | null>(null);
    const [receiptOpen, setReceiptOpen] = useState(true);
    const [voiceDraft, setVoiceDraft] = useState<Draft | null>(null);
    const [typed, setTyped] = useState('');
    const [chat, setChat] = useState<ConversationLine[]>([{ who: 'assistant', text: 'Hi, I’m listening. What happened, and what would you like help with?' }]);
    const [voiceReview, setVoiceReview] = useState('');
    const intakeRef = useRef<Record<string, unknown>>({});
    const key = useRef('');
    const stopVoiceRef = useRef<(() => void) | null>(null);
    const append = (who: ConversationLine['who'], text: string, streaming = false) => {
        if (!text.trim()) return;
        setChat(lines => { const last = lines.at(-1); if (last?.who === who && last.text === text) return lines; return streaming && last?.who === who && text.startsWith(last.text) ? [...lines.slice(0, -1), { who, text }] : [...lines, { who, text }]; });
    };
    const live = useClinicVoice(event => {
        if (event.type === 'clinic.heard') append('patient', event.text || '', true);
        if (event.type === 'clinic.assistant') append('assistant', event.text || '', true);
        if (event.type === 'clinic.request_draft' && event.requestDraft) {
            const d = event.requestDraft;
            setPatient(d.patientId); setVisit(d.appointmentId); setCategory(d.category); setSummary(d.summary); setResolution(d.desiredResolution); setAmount(d.amount === undefined ? '' : String(d.amount)); setReview(false); setVoiceReview('');
            intakeRef.current = { patientId: d.patientId, appointmentId: d.appointmentId, category: d.category, summary: d.summary, desiredResolution: d.desiredResolution, ...(d.amount !== undefined ? { amount: d.amount } : { amount: null }) };
        }
        if (event.type === 'clinic.request_review_ready') { key.current = event.submissionKey || crypto.randomUUID(); setVoiceReview(event.message || 'Review ready. Tell Veya whether to submit.'); setReview(true); }
        if (event.type === 'clinic.request_confirmed' && event.request) setSaved(event.request);
        if (event.type === 'clinic.immediate_help') { setError(event.message || clinic?.immediateHelp || 'Call 112 for immediate help.'); stopVoiceRef.current?.(); }
    }, () => {});
    const { state: voiceState, sync: syncVoice, stop: stopVoice, disarm: disarmVoice } = live;
    const voiceActive = voiceState !== 'idle';
    useEffect(() => { stopVoiceRef.current = stopVoice; }, [stopVoice]);
    // Manual edits invalidate spoken consent immediately; debounce sending their content.
    useEffect(() => {
        const fields = { patientId: patient, appointmentId: visit, category, summary, desiredResolution: resolution, ...(category === 'billing' && amount ? { amount: Number(amount) } : { amount: null }) };
        if (JSON.stringify(intakeRef.current) === JSON.stringify(fields)) return;
        if (!voiceActive) { intakeRef.current = fields; return; }
        disarmVoice();
        const timer = window.setTimeout(() => { intakeRef.current = fields; syncVoice(fields); setVoiceReview(''); }, 450);
        return () => window.clearTimeout(timer);
    }, [patient, visit, category, summary, resolution, amount, syncVoice, disarmVoice, voiceActive]);
    async function toggleVoice() {
        if (live.state !== 'idle') { live.stop(); return; }
        if (actor?.kind !== 'patient') return;
        try {
            const draft = voiceDraft || await api<Draft>('/assistant/request-session', { method: 'POST', body: {} });
            setVoiceDraft(draft);
            live.start(draft, false, { conversational: true, conversationMode: 'request', requestDraft: intakeRef.current });
        } catch (e) { setError(e instanceof Error ? e.message : 'Could not start support voice.'); }
    }
    useEffect(() => { if (actor?.kind !== 'patient')
        return; void Promise.all([api<Appointment[]>('/appointments'), api<Patient[]>('/patients')]).then(([a, p]) => { setAppointments(a); setPatients(p); if (appointmentId)
        setPatient(a.find(x => x.id === appointmentId)?.patientId || '');
    else if (p.length === 1)
        setPatient(p[0].id); }).catch(e => setError(e.message)); }, [actor, appointmentId]);
    async function submit() { setBusy(true); setError(''); try {
        const r = await api<ClinicRequest>('/requests', { method: 'POST', body: { key: key.current, data: { patientId: patient, ...(visit ? { appointmentId: visit } : {}), category, summary, desiredResolution: resolution, replyChannel: 'My clinic portal', ...(category === 'billing' && amount ? { amount: Number(amount) } : {}), confirmed: true } } });
        setSaved(r);
        live.stop();
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Request not received. Retry keeps the same submission key.');
    }
    finally {
        setBusy(false);
    } }
    if (saved) {
        const receipt = <div className="confirmation-card veya-receipt"><span className="confirmed-icon"><Check size={32}/></span><span className="eyebrow">Received by the clinic</span><h1>We’ve got your request.</h1><p>{saved.nextAction}. Track the public updates in My clinic.</p><div className="confirmation-reference">{saved.reference}</div><p className="fine-print">Configured response target: within {clinic?.responseHours} clinic operating hours. This is not a guarantee of clinical contact or emergency care.</p><Link className="btn primary full" href={`/my/requests/${saved.id}`}>Track my request <ArrowRight size={17}/></Link><Link className="btn outline full" href="/my">My profile</Link><button className="btn quiet full" onClick={() => { live.stop(); setVoiceDraft(null); setVoiceReview(''); setChat([{ who: 'assistant', text: 'What would you like help with?' }]); setSaved(null); setSummary(''); setResolution(''); setAmount(''); setReview(false); setReceiptOpen(true); }}>Start another request</button></div>;
        return <div className="confirmation-page">{receiptOpen ? <BookingDialog title="Request received" onClose={() => setReceiptOpen(false)}>{receipt}</BookingDialog> : receipt}</div>;
    }
    return <div className="page-container"><div className="page-title"><span className="eyebrow">Patient support</span><h1>Let’s get it to the right people.</h1><p className="lead">A booking question, a billing issue, or a private clinical callback. Each request has a clear owner and a trackable reference.</p></div><div className="help-grid ticket-voice-layout">{actor?.kind === 'patient' && <BookingAssistant mode="request" lines={chat} state={live.state} muted={live.muted} error={live.error} typed={typed} subscribeLevel={live.subscribeLevel} onType={setTyped} onSend={() => { const text = typed.trim(); if (!text) return; if (live.sendText(text)) { append('patient', text); setTyped(''); } else setError('Start the support conversation to chat with Veya, or use the editable request form.'); }} onVoice={() => void toggleVoice()} onMute={live.mute}/>}<div className="surface-card">{actor?.kind !== 'patient' ? <div className="access-card"><ShieldCheck size={29}/><h2>Your details stay private.</h2><p>Verify your contact to select a visit and send an identifiable request.</p><Link className="btn primary" href={`/verify?returnTo=${encodeURIComponent(`/help${visit ? `?appointment=${visit}` : ''}`)}`}>Verify & continue <ArrowRight size={17}/></Link></div> : <><label htmlFor="help-visit">Which visit is this about?</label><select id="help-visit" value={visit} onChange={e => { setVisit(e.target.value); setPatient(appointments.find(a => a.id === e.target.value)?.patientId || patient); setReview(false); }}><option value="">I don’t have a reference / not linked to a visit</option>{appointments.map(a => <option key={a.id} value={a.id}>{a.reference} · {a.patientName} · {formatDate(a.date, true)}</option>)}</select>{!visit && <><label htmlFor="help-patient">Patient</label><select id="help-patient" value={patient} onChange={e => { if (e.target.value !== patient) { setSummary(''); setResolution(''); setAmount(''); setVisit(''); } setPatient(e.target.value); setReview(false); }}><option value="">Choose your authorized patient profile</option>{patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>{!patients.length && <p className="fine-print">Create your patient profile while booking, or ask reception for an authorized link to your existing visit.</p>}</>}<label htmlFor="help-category">What would you like help with?</label><select id="help-category" value={category} onChange={e => { setCategory(e.target.value); setReview(false); }}><option value="scheduling">Booking, delay or scheduling</option><option value="billing">Invoice, charge or refund request</option><option value="records">Report, receipt or document copy</option><option value="clinical">Medicine, results or symptoms — clinical callback</option><option value="complaint">Accessibility, staff behavior or privacy concern</option></select><div className="request-owner"><Inbox size={18}/>{category === 'clinical' ? 'Private to authorized clinical staff' : category === 'billing' ? 'Owned by billing / clinic manager' : category === 'records' ? 'Authorized records team' : category === 'complaint' ? 'Restricted to the clinic manager' : 'Owned by reception'}</div><label htmlFor="help-summary">What happened, or what is your question?</label><textarea id="help-summary" value={summary} onChange={e => { setSummary(e.target.value); setReview(false); }} rows={5} maxLength={1500} placeholder="In your own words. This is shared only with the responsible team."/><p className="fine-print">Prefer speaking? Use the Veya support voice panel alongside this form — single Gemini Live pipeline, no raw audio saved.</p><label htmlFor="help-resolution">What would help resolve it?</label><textarea id="help-resolution" value={resolution} onChange={e => { setResolution(e.target.value); setReview(false); }} rows={2} maxLength={700} placeholder="Optional: the outcome you are looking for"/>{category === 'billing' && <><label htmlFor="help-amount">Amount concerned (₹, optional)</label><input id="help-amount" type="number" min="0" value={amount} onChange={e => { setAmount(e.target.value); setReview(false); }}/><p className="fine-print">This records a request, not a verified payment or refund.</p></>}{review && <div className="request-review"><h3>What you’re sending</h3><p><strong>{label(category)}</strong> · {visit ? appointments.find(a => a.id === visit)?.reference : 'No linked visit'}</p><p>{summary}</p><p>{resolution || 'No desired outcome added'}</p><small>Reply channel: My clinic portal. Separate clinical and billing concerns need separately confirmed requests.</small></div>}{voiceReview && <p className="ticket-review-note" role="status">{voiceReview} Say “yes, submit” after Veya finishes the review.</p>}{error && <ErrorBox message={error}/>}<button className="btn primary full" disabled={busy || !patient || summary.trim().length < 5} onClick={() => { if (review)
        void submit();
    else {
        key.current = crypto.randomUUID();
        setReview(true);
    } }}>{busy ? 'Submitting…' : review ? 'Confirm & submit request' : 'Review my request'}<ArrowRight size={17}/></button>{(!patient || summary.trim().length < 5) && <p className="button-explanation">Select an authorized patient and add a short summary.</p>}</>}</div><aside><div className="surface-card"><PhoneCall size={27}/><h2>A question for your clinician?</h2><p>Veya does not interpret reports, choose medication, diagnose or recommend treatment. A clinical callback sends your question to an authorized team member.</p><p className="fine-print">{clinic?.hoursLabel ? `The clinic is open ${clinic.hoursLabel}.` : <>See the <Link href="/clinic" className="font-medium text-[#2563EB] underline underline-offset-2 hover:text-[#1D4ED8]">Clinic page</Link> for opening hours.</>} Outside these hours, leave a tracked request or contact reception when it reopens.</p><p><strong>Reception</strong><br />{clinic?.phone || process.env.NEXT_PUBLIC_CLINIC_PHONE || '+91 80 5550 0123'}</p></div><div className="notice"><strong>Immediate help comes first.</strong><p>{clinic?.immediateHelp}</p><strong>India emergency number: 112</strong></div><div className="surface-card"><MessageCircle size={24}/><h3>Voice or the form — your choice.</h3><p>Use the separate support conversation to describe dissatisfaction, ask ticket questions, and submit by voice after review. Appointment booking stays in its own conversation.</p><Link className="text-link" href="/assistant">Talk while booking <ArrowRight size={16}/></Link></div></aside></div></div>;
}
export function RequestDetail({ id, staffView = false }: {
    id: string;
    staffView?: boolean;
}) {
    const { actor } = useClinic();
    const [r, setR] = useState<ClinicRequest | null>(null);
    const [text, setText] = useState('');
    const [privateNote, setPrivate] = useState(false);
    const [status, setStatus] = useState('');
    const [nextAction, setNextAction] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const retry = useRef<{
        key: string;
        data: unknown;
    } | null>(null);
    const load = () => api<ClinicRequest>(`/requests/${id}`).then(x => { setR(x); setNextAction(x.nextAction); }).catch(e => setError(e.message));
    useEffect(() => { void load(); }, [id]);
    async function update(extra: Record<string, unknown> = {}) { if (!r)
        return; setBusy(true); setError(''); const data = { version: r.version, ...(text ? { text } : {}), ...(staffView ? { private: privateNote, ...(status ? { status } : {}), ...(nextAction !== r.nextAction ? { nextAction } : {}) } : {}), ...extra }; const canonical = JSON.stringify(data); if (!retry.current || JSON.stringify(retry.current.data) !== canonical)
        retry.current = { key: crypto.randomUUID(), data }; try {
        const result = await api<ClinicRequest>(`/requests/${id}/update`, { method: 'POST', body: retry.current });
        setR(result);
        setText('');
        setStatus('');
        retry.current = null;
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Update failed');
    }
    finally {
        setBusy(false);
    } }
    if (!r)
        return <div className={staffView ? '' : 'page-container'}>{error ? <ErrorBox message={error} retry={() => void load()}/> : <PageLoading />}</div>;
    return <div className={staffView ? '' : 'page-container detail-container'}><Link className="text-link" href={staffView ? '/staff/requests' : '/my/requests'}>← {staffView ? 'Requests inbox' : 'My requests'}</Link><div className="detail-heading"><div><span className="eyebrow">{r.reference} · {label(r.category)}</span><h1>{r.category === 'clinical' ? 'Clinical callback' : 'Your clinic request'}</h1><p>{r.patientName} · Received {formatDate(r.createdAt, true)}</p></div><Status value={r.status}/></div>{error && <ErrorBox message={error}/>}<div className="detail-grid"><section className="surface-card"><h2>Patient-reviewed summary</h2><p>{r.summary}</p><div className="request-summary-details"><strong>Desired resolution</strong><p>{r.desiredResolution || 'Not specified'}</p><strong>Next action</strong><p>{r.nextAction}</p><strong>Reply channel</strong><p>{r.replyChannel}</p>{r.amount !== undefined && <p>Patient-reported amount: ₹{r.amount} · not a verified payment.</p>}{r.appointmentId && <Link className="text-link" href={`${staffView ? '/staff' : '/my'}/appointments/${r.appointmentId}`}>Linked visit <ArrowUpRight size={16}/></Link>}</div><h2>Updates & replies</h2>{r.messages.length ? <div className="message-thread">{r.messages.map(m => <div className={`thread-message ${m.private ? 'private' : ''}`} key={m.id}><div><strong>{m.author}</strong><span>{formatDate(m.at, true)} · {formatTime(m.at)}</span></div>{m.private && <span className="private-label">Private staff note · not visible to patient</span>}<p>{m.text}</p></div>)}</div> : <Empty title="No updates yet"><p>The responsible team will add a public update here.</p></Empty>}<h3>{staffView ? 'Add an update or record an outcome' : 'Reply to your clinic'}</h3><label htmlFor="request-reply">{staffView ? 'Update text' : 'Your reply'}</label><textarea id="request-reply" rows={3} value={text} onChange={e => setText(e.target.value)} maxLength={1500}/>{staffView && <><label className="check-label"><input type="checkbox" checked={privateNote} onChange={e => setPrivate(e.target.checked)}/>Private staff note (not a public patient update)</label><label htmlFor="next-action">Next action</label><input id="next-action" value={nextAction} onChange={e => setNextAction(e.target.value)}/><label htmlFor="request-status">Status after this update</label><select id="request-status" value={status} onChange={e => setStatus(e.target.value)}><option value="">Keep current status</option>{(r.category === 'clinical' ? ['assigned', 'contact_attempted', 'waiting_clinic', 'completed'] : ['assigned', 'in_progress', 'waiting_patient', 'waiting_clinic', 'resolved']).map(s => <option key={s} value={s}>{label(s)}</option>)}</select><p className="fine-print">Resolving or completing requires an actual recorded outcome. A failed callback stays open as Contact attempted or Waiting for clinic.</p></>}<button className="btn primary full" disabled={busy || !text.trim() && !status && nextAction === r.nextAction} onClick={() => void update()}>{busy ? 'Saving…' : staffView ? 'Save update' : 'Send reply'}<Send size={16}/></button></section><aside><div className="surface-card"><h2>{staffView ? 'Responsibility' : 'What happens next'}</h2><p>{r.nextAction}</p><p className="fine-print">{r.ownerId ? 'A clinic team member has accepted responsibility.' : 'Waiting for an authorized team member to accept responsibility.'}</p>{staffView && <button className="btn outline full" disabled={busy} onClick={() => void update({ assign: true })}>{r.ownerId === actor?.id ? 'Reconfirm my ownership' : 'Assign to me'}</button>}{!staffView && ['resolved', 'completed'].includes(r.status) && <><p>Still unresolved? Reopen this same request rather than submitting a duplicate.</p><button className="btn outline full" disabled={busy} onClick={() => void update({ reopen: true })}>Request reopening</button></>}</div><div className="surface-card"><h2>Request timeline</h2><ol className="timeline">{r.history.map((h, i) => <li key={i}><span /><div><strong>{label(h.action)}</strong><p>{formatDate(h.at, true)} · {formatTime(h.at)}</p></div></li>)}</ol></div></aside></div></div>;
}
export function StaffRequests({ initialCategory = '', initialStatus = '', initialOwner = '' }: {
    initialCategory?: string;
    initialStatus?: string;
    initialOwner?: string;
}) { const { actor } = useClinic(); const [rows, setRows] = useState<ClinicRequest[]>([]); const [category, setCategory] = useState(initialCategory); const [status, setStatus] = useState(initialStatus); const [owner, setOwner] = useState(initialOwner); const [search, setSearch] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(true); useEffect(() => { const incoming = new URLSearchParams(window.location.search); const q = new URLSearchParams(); for (const k of ['from', 'to', 'open', 'responded', 'resolved', 'age'])
    if (incoming.get(k))
        q.set(k, incoming.get(k)!); if (category)
    q.set('category', category); if (status)
    q.set('status', status); if (owner)
    q.set('owner', owner); if (search)
    q.set('search', search); setBusy(true); void api<ClinicRequest[]>(`/requests?${q}`).then(setRows).catch(e => setError(e.message)).finally(() => setBusy(false)); }, [category, status, owner, search]); const allowed = actor?.role === 'clinical' ? ['clinical'] : actor?.role === 'reception' ? ['scheduling'] : actor?.role === 'billing' ? ['billing'] : actor?.role === 'records' ? ['records'] : ['scheduling', 'billing', 'complaint']; return <><div className="staff-page-heading"><div><span className="eyebrow">A CLEAR OWNER. A VISIBLE NEXT STEP.</span><h1>Requests inbox</h1><p>Only the categories permitted to your role. Clinical and billing work remain separate.</p></div><Inbox size={28}/></div><div className="records-filters"><div className="search-input"><Search size={16}/><input aria-label="Search requests" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search reference or patient…"/></div><select aria-label="Request category" className="h-10 whitespace-nowrap" value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{allowed.map(c => <option key={c} value={c}>{label(c)}</option>)}</select><select aria-label="Request status" className="h-10 whitespace-nowrap" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{['received', 'assigned', 'in_progress', 'waiting_patient', 'waiting_clinic', 'contact_attempted', 'resolved', 'completed'].map(s => <option key={s} value={s}>{label(s)}</option>)}</select><select aria-label="Request owner" className="h-10 whitespace-nowrap" value={owner} onChange={e => setOwner(e.target.value)}><option value="">All owners</option><option value="unassigned">Unassigned</option><option value={actor?.id}>Assigned to me</option></select><span>{rows.length} {rows.length === 1 ? 'record' : 'records'}</span></div>{error && <ErrorBox message={error}/>}<div className="staff-card">{busy ? <PageLoading /> : rows.length ? <div className="table-scroll"><table className="records-table"><thead><tr><th>Request / patient</th><th>Category</th><th>Status</th><th>Owner / age</th><th>Next action</th><th /></tr></thead><tbody>{rows.map(r => <tr key={r.id}><td><strong>{r.reference}</strong><small>{r.patientName}</small></td><td>{label(r.category)}</td><td><Status value={r.status}/></td><td>{r.ownerId ? 'Assigned' : 'Needs owner'}<small>{Math.max(0, Math.floor((Date.now() - Date.parse(r.createdAt)) / 3600000))} hours open</small></td><td>{r.nextAction}</td><td><Link className="icon-button" aria-label={`Open ${r.reference}`} href={`/staff/requests/${r.id}`}><ArrowRight size={17}/></Link></td></tr>)}</tbody></table></div> : <Empty title="No matching requests"><p>Submitted patient requests appear in the responsible team’s queue.</p></Empty>}</div></>; }
export function DoctorDay() {
  const { actor, clinic } = useClinic();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [requests, setRequests] = useState<ClinicRequest[]>([]);
  const [date, setDate] = useState(localDate());
  const [selectedId, setSelectedId] = useState('');
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (actor?.role !== 'clinical') return;
    void Promise.all([
      api<Appointment[]>(`/appointments?date=${date}`),
      api<ClinicRequest[]>('/requests?category=clinical'),
    ])
      .then(([a, r]) => {
        setAppointments(a);
        setRequests(r);
        setSelectedId(prev => (a.some(item => item.id === prev) ? prev : a[0]?.id || ''));
        setError('');
      })
      .catch(e => setError(e.message));
  }, [actor, date]);

  async function transition(a: Appointment, nextStatus: 'in_consultation' | 'completed') {
    setBusyId(a.id);
    setError('');
    try {
      const updated = await api<Appointment>(`/appointments/${a.id}/change`, {
        method: 'POST',
        body: {
          action: 'status',
          key: crypto.randomUUID(),
          details: { version: a.version, confirmed: true, status: nextStatus },
        },
      });
      setAppointments(prev => prev.map(item => (item.id === updated.id ? updated : item)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update visit status.');
    } finally {
      setBusyId('');
    }
  }

  if (actor?.role !== 'clinical') {
    return <ErrorBox message="Doctor’s Day is available to assigned clinical staff only." />;
  }

  const doctorName = clinic?.doctors.find(d => d.id === actor.doctorId)?.name || 'Clinical workspace';
  const activeVisit = appointments.find(a => a.id === selectedId) || appointments[0] || null;
  const openCallbacks = requests.filter(r => r.status !== 'completed');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
            {doctorName} · Clinical workspace
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-[-0.02em] text-[#0F172A]">
            Your day, thoughtfully prepared.
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Assigned visits, patient-approved intake notes, and private callbacks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn outline small" onClick={() => setDate(addDays(date, -1))}>
            Prev
          </button>
          <input
            aria-label="Doctor day date"
            type="date"
            className="doctor-date"
            value={date}
            onChange={e => setDate(e.target.value)}
          />
          <button type="button" className="btn outline small" onClick={() => setDate(addDays(date, 1))}>
            Next
          </button>
          {date !== localDate() && (
            <button type="button" className="btn quiet small" onClick={() => setDate(localDate())}>
              Today
            </button>
          )}
        </div>
      </div>

      {error && <ErrorBox message={error} />}

      {/* Two-pane master-detail workspace */}
      <div className="grid gap-5 xl:grid-cols-[0.85fr_1.15fr]">
        <div className="space-y-4">
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0F172A]">Assigned queue ({appointments.length})</h2>
              <Stethoscope size={17} className="text-[#2563EB]" />
            </div>
            <div className="space-y-2">
              {appointments.map(a => {
                const isSelected = activeVisit?.id === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedId(a.id)}
                    aria-pressed={isSelected}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                        : 'border-[#E2E8F0] bg-white hover:border-[#BFDBFE]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold tabular-nums text-[#0F172A]">{formatTime(a.start)}</span>
                      <Status value={a.status} />
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#0F172A]">{a.patientName}</p>
                    <p className="text-xs text-[#64748B]">
                      {label(a.visitType)} · {a.reference}
                    </p>
                  </button>
                );
              })}
              {!appointments.length && (
                <Empty title="No assigned visits on this date">
                  <p>New bookings for your doctor appear here.</p>
                </Empty>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0F172A]">Clinical callbacks ({openCallbacks.length})</h2>
              <PhoneCall size={16} className="text-[#2563EB]" />
            </div>
            {openCallbacks.map(r => (
              <Link className="queue-item" key={r.id} href={`/staff/requests/${r.id}`}>
                <span className="queue-icon">
                  <PhoneCall size={16} />
                </span>
                <div>
                  <strong>{r.patientName}</strong>
                  <p>{r.summary}</p>
                  <span>
                    {r.reference} · {label(r.status)}
                  </span>
                </div>
                <ArrowRight size={15} />
              </Link>
            ))}
            {!openCallbacks.length && (
              <Empty title="No callbacks waiting">
                <p>Only authorized clinical requests appear here.</p>
              </Empty>
            )}
          </section>
        </div>

        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
          {activeVisit ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
                <div>
                  <p className="font-mono text-xs text-[#64748B]">{activeVisit.reference}</p>
                  <h2 className="mt-1 font-display text-xl font-bold text-[#0F172A]">{activeVisit.patientName}</h2>
                  <p className="mt-0.5 text-sm text-[#475569]">
                    {formatDate(activeVisit.date, true)} · {formatTime(activeVisit.start)} IST · {label(activeVisit.visitType)}
                  </p>
                </div>
                <Status value={activeVisit.status} />
              </div>

              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#475569]">
                  Patient-approved intake (non-diagnostic)
                </p>
                <p className="mt-2 text-sm text-[#0F172A]">
                  {activeVisit.intakeApproved
                    ? activeVisit.concern || 'Patient approved intake sharing but left no written note.'
                    : 'No intake note was approved for sharing on this visit.'}
                </p>
                {activeVisit.intakeApproved && activeVisit.bodyAreas.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {activeVisit.bodyAreas.map(tag => (
                      <span className="body-tag" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {activeVisit.status === 'arrived' && (
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busyId === activeVisit.id}
                    onClick={() => void transition(activeVisit, 'in_consultation')}
                  >
                    {busyId === activeVisit.id ? 'Updating…' : 'Start consultation'}
                  </button>
                )}
                {activeVisit.status === 'in_consultation' && (
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busyId === activeVisit.id}
                    onClick={() => void transition(activeVisit, 'completed')}
                  >
                    {busyId === activeVisit.id ? 'Updating…' : 'Complete visit'}
                  </button>
                )}
                <Link className="btn outline" href={`/staff/appointments/${activeVisit.id}`}>
                  Open full visit record <ArrowRight size={15} />
                </Link>
                <Link className="btn quiet" href={`/staff/patients/${activeVisit.patientId}`}>
                  Patient timeline <ArrowRight size={15} />
                </Link>
              </div>

              <p className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#64748B]">
                V1 clinical workspace shows approved pre-visit intake and visit status only. Diagnosis, prescription, and medical-record authoring are deferred to V3 pending clinical governance.
              </p>
            </div>
          ) : (
            <Empty title="Select a visit">
              <p>Choose an assigned appointment on the left to inspect its approved intake and update status.</p>
            </Empty>
          )}
        </section>
      </div>
    </div>
  );
}
export function PatientHistory({ id }: {
    id: string;
}) { const { actor } = useClinic(); const [record, setRecord] = useState<{
    patient: Patient;
    appointments: Appointment[];
    requests: ClinicRequest[];
} | null>(null); const [error, setError] = useState(''); useEffect(() => { void api<typeof record>(`/patients/${id}`).then(setRecord).catch(e => setError(e.message)); }, [id]); if (!record)
    return error ? <ErrorBox message={error}/> : <PageLoading />; return <><div className="staff-page-heading"><div><span className="eyebrow">SCOPED PATIENT HISTORY · ACCESS AUDITED</span><h1>{record.patient.name}</h1><p>{record.patient.contact || 'Contact details restricted by role'} · {id.slice(0, 12)}</p></div><Link href="/staff/patients" className="text-link">← Patients</Link></div><div className="today-grid"><section className="staff-card"><div className="staff-card-header"><h2>Visit timeline</h2></div>{record.appointments.map(a => <Link className="queue-item" key={a.id} href={`/staff/appointments/${a.id}`}><div><strong>{formatDate(a.date, true)} · {formatTime(a.start)}</strong><p>{label(a.visitType)} · {a.reference}</p><Status value={a.status}/>{a.intakeApproved && <p>Patient-reported: {a.concern}</p>}</div><ArrowRight size={17}/></Link>)}{!record.appointments.length && <Empty title="No permitted visits"/>}</section><section className="staff-card"><div className="staff-card-header"><h2>Permitted requests</h2></div>{record.requests.map(r => <Link className="queue-item" key={r.id} href={`/staff/requests/${r.id}`}><div><strong>{r.reference} · {label(r.category)}</strong><p>{r.nextAction}</p><Status value={r.status}/></div><ArrowRight size={17}/></Link>)}{!record.requests.length && <Empty title="No permitted requests"/>}</section></div>{actor?.role === 'reception' && <ReceptionGrant patientId={id}/>}</>; }
