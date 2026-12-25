'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  Eye,
  HeartPulse,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
} from 'lucide-react';
import { api, Appointment, Patient, formatDate, formatTime, label } from '@/api/clinic';
import { cn } from '@/lib/utils';
import { AREA_META, metaForTag, tagForSlug } from './body-areas';
import { Empty, ErrorBox, PageLoading, Status, useClinic } from './provider';

interface PatientConcern {
  id: string;
  patientId: string;
  regionTag: string;
  description: string;
  onsetDate?: string;
  patientReportedSeverity?: 'mild' | 'moderate' | 'severe';
  pattern?: 'occasional' | 'recurring' | 'constant';
  status: 'open' | 'resolved';
  sharedWithDoctorIds: string[];
  provenance: 'patient';
  createdAt: string;
  updatedAt: string;
}

interface HealthHistoryItem {
  id: string;
  kind: 'appointment' | 'request' | 'concern' | 'audit';
  title: string;
  summary: string;
  eventDate: string;
  entryDate: string;
  source: 'patient' | 'clinic' | 'system';
  href?: string;
  status?: string;
  regionTag?: string;
}

interface DoctorLink {
  doctorId: string;
  name: string;
  initials: string;
  specialty: string;
  visitCount: number;
  lastVisitDate?: string;
  nextVisitDate?: string;
  sharedConcernsCount: number;
}

interface ProfilePrefs {
  actorId: string;
  preferredLanguage: 'en' | 'hi-Latn' | 'hi';
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  inAppReminders: boolean;
  updatedAt: string;
}

interface PrivacySummary {
  voiceRetention: { rawAudioStored: boolean; transcriptsStored: boolean };
  profiles: Patient[];
  doctors: { id: string; name: string; specialty: string }[];
  sharedConcerns: {
    id: string;
    regionTag: string;
    status: string;
    sharedWithDoctorIds: string[];
    updatedAt: string;
  }[];
  accessLog: { id: string; type: string; at: string; recordId?: string; reason?: string }[];
}

interface NotificationsPayload {
  inAppReminders: boolean;
  externalDeliveryConfigured: boolean;
  items: {
    id: string;
    kind: 'visit_reminder' | 'request_update';
    title: string;
    detail: string;
    at: string;
    href: string;
  }[];
}

function VerifyGate({ returnTo, title }: { returnTo: string; title: string }) {
  return (
    <div className="mx-auto max-w-xl rounded-[24px] border border-[#E2E8F0] bg-white p-8 text-center shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
      <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#2563EB]">
        <ShieldCheck size={24} />
      </span>
      <h1 className="mt-4 font-display text-2xl font-bold text-[#0F172A]">{title}</h1>
      <p className="mt-2 text-sm text-[#475569]">
        Verify your email with a one-time code to access your personal health companion records.
      </p>
      <Link
        href={`/verify?returnTo=${encodeURIComponent(returnTo)}`}
        className="mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
      >
        Verify with email OTP <ArrowRight size={15} />
      </Link>
    </div>
  );
}

function CompanionHeader({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 rounded-[24px] border border-[#DBEAFE]/80 bg-[linear-gradient(135deg,#EFF6FF_0%,#F2FAF7_55%,#FFFFFF_100%)] px-6 py-6 shadow-[0_8px_24px_rgba(15,23,42,0.03)]">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2563EB]">{eyebrow}</p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-[-0.02em] text-[#0F172A] sm:text-3xl">{title}</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-[#475569]">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

export function PatientBodyMap() {
  const { actor, clinic, loading } = useClinic();
  const [concerns, setConcerns] = useState<PatientConcern[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [view, setView] = useState<'front' | 'back'>('front');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [selectedTag, setSelectedTag] = useState('Knee / leg');
  const [patientId, setPatientId] = useState('');
  const [description, setDescription] = useState('');
  const [onsetDate, setOnsetDate] = useState('');
  const [severity, setSeverity] = useState<'mild' | 'moderate' | 'severe' | ''>('');
  const [pattern, setPattern] = useState<'occasional' | 'recurring' | 'constant' | ''>('');
  const [sharedWith, setSharedWith] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (actor?.kind !== 'patient') return;
    try {
      const [c, p] = await Promise.all([
        api<PatientConcern[]>('/companion/concerns'),
        api<Patient[]>('/patients'),
      ]);
      setConcerns(c);
      setPatients(p);
      setPatientId(prev => (p.some(x => x.id === prev) ? prev : p[0]?.id || ''));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load body map.');
    }
  }, [actor]);

  useEffect(() => {
    if (actor?.kind !== 'patient') return;
    let active = true;
    void Promise.all([
      api<PatientConcern[]>('/companion/concerns'),
      api<Patient[]>('/patients'),
    ])
      .then(([c, p]) => {
        if (!active) return;
        setConcerns(c);
        setPatients(p);
        setPatientId(prev => (p.some(x => x.id === prev) ? prev : p[0]?.id || ''));
        setError('');
      })
      .catch(e => {
        if (active) setError(e instanceof Error ? e.message : 'Could not load body map.');
      });
    return () => {
      active = false;
    };
  }, [actor]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of concerns) {
      if (c.status === 'open') map.set(c.regionTag, (map.get(c.regionTag) || 0) + 1);
    }
    return map;
  }, [concerns]);

  if (loading) return <PageLoading variant="split" />;
  if (actor?.kind !== 'patient') return <VerifyGate returnTo="/my/body-map" title="Your Personal Body Map" />;

  const allowedTags = clinic?.bodyAreas ?? AREA_META.map(a => a.tag);
  const areas = allowedTags
    .map(metaForTag)
    .filter(a => !search.trim() || a.tag.toLowerCase().includes(search.toLowerCase()) || a.note.toLowerCase().includes(search.toLowerCase()));
  const pins = AREA_META.filter(
    a => allowedTags.includes(a.tag) && typeof a.cx === 'number' && typeof a.cy === 'number' && (a.view === view || a.view === 'both')
  );
  const activeDoctors = clinic?.doctors.filter(d => d.active) || [];

  async function saveConcern(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api<PatientConcern>('/companion/concerns', {
        method: 'POST',
        body: {
          patientId,
          regionTag: selectedTag,
          description: description.trim(),
          ...(onsetDate ? { onsetDate } : {}),
          ...(severity ? { patientReportedSeverity: severity } : {}),
          ...(pattern ? { pattern } : {}),
          sharedWithDoctorIds: sharedWith,
        },
      });
      setDescription('');
      setOnsetDate('');
      setSeverity('');
      setPattern('');
      setSharedWith([]);
      setAdding(false);
      setNotice('Self-reported concern saved privately. Share with a doctor only when you choose.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save concern.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <CompanionHeader
        eyebrow="Patient-reported companion · Non-diagnostic"
        title="My Body Map"
        subtitle="Organize your own notes by body area and explicitly choose which listed doctors can read them. Not a medical diagnosis or scan."
        action={
          <button
            type="button"
            onClick={() => setAdding(v => !v)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-5 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
          >
            <Plus size={15} /> Add concern note
          </button>
        }
      />

      {error && <ErrorBox message={error} retry={() => void load()} />}
      {notice && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#065F46]" role="status">
          <Check size={15} /> {notice}
        </div>
      )}

      {adding && (
        <form onSubmit={e => void saveConcern(e)} className="rounded-[24px] border border-[#BFDBFE] bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
          <h2 className="font-display text-lg font-bold text-[#0F172A]">Log a patient-reported note</h2>
          <p className="mt-1 text-xs text-[#64748B]">Kept strictly in your own words. Never converted to a diagnosis or visible to reception/manager.</p>
          {patients.length === 0 ? (
            <p className="mt-4 text-sm text-[#475569]">
              You do not have a patient profile yet. <Link href="/book" className="font-semibold text-[#2563EB] underline">Start a booking</Link> to create one.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="c-patient">Patient profile</label>
                <select id="c-patient" value={patientId} onChange={e => setPatientId(e.target.value)} required>
                  {patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="c-region">Body area grouping</label>
                <select id="c-region" value={selectedTag} onChange={e => setSelectedTag(e.target.value)} required>
                  {allowedTags.map(tag => <option key={tag} value={tag}>{tag}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="c-desc">In your own words</label>
                <textarea id="c-desc" rows={3} minLength={3} maxLength={1000} required value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe what you noticed and want to mention at a visit…" />
              </div>
              <div>
                <label htmlFor="c-onset">Onset date (optional)</label>
                <input id="c-onset" type="date" value={onsetDate} onChange={e => setOnsetDate(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="c-sev">Severity (self-reported)</label>
                  <select id="c-sev" value={severity} onChange={e => setSeverity(e.target.value as typeof severity)}>
                    <option value="">Not specified</option>
                    <option value="mild">Mild</option>
                    <option value="moderate">Moderate</option>
                    <option value="severe">Severe</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="c-pat">Pattern</label>
                  <select id="c-pat" value={pattern} onChange={e => setPattern(e.target.value as typeof pattern)}>
                    <option value="">Not specified</option>
                    <option value="occasional">Occasional</option>
                    <option value="recurring">Recurring</option>
                    <option value="constant">Constant</option>
                  </select>
                </div>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-[#0F172A]">Optional: share with listed clinic doctors</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  {activeDoctors.map(d => {
                    const checked = sharedWith.includes(d.id);
                    return (
                      <label key={d.id} className="!m-0 inline-flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#334155]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={e => setSharedWith(prev => (e.target.checked ? [...prev, d.id] : prev.filter(x => x !== d.id)))}
                        />
                        {d.name}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <button type="submit" className="btn primary" disabled={busy || description.trim().length < 3}>
                  {busy ? 'Saving…' : 'Save concern note'}
                </button>
                <button type="button" className="btn outline" onClick={() => setAdding(false)}>Cancel</button>
              </div>
            </div>
          )}
        </form>
      )}

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        {/* Interactive Front/Back SVG */}
        <div className="rounded-[24px] border border-[#E2E8F0] bg-[linear-gradient(155deg,#EFF6FF_0%,#F2FAF7_60%,#FFFFFF_100%)] p-6 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F172A]">Area outline</h2>
              <p className="text-xs text-[#64748B]">Pins show your open self-reported notes</p>
            </div>
            <div className="inline-flex rounded-full border border-[#CBD5E1] bg-white p-1" role="tablist" aria-label="Body map view">
              {(['front', 'back'] as const).map(v => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-semibold capitalize transition',
                    view === v ? 'bg-[#2563EB] text-white' : 'text-[#475569]'
                  )}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div className="mx-auto mt-5 flex max-w-[280px] items-center justify-center">
            <svg viewBox="0 0 240 420" className="h-auto w-full max-w-[250px]" role="img" aria-label={`Interactive ${view} educational body map`}>
              <g fill="#E0F2FE" fillOpacity="0.65" stroke="#60A5FA" strokeWidth="1.8" strokeLinejoin="round">
                <circle cx="120" cy="52" r="26" />
                <rect x="108" y="78" width="24" height="18" rx="6" />
                <path d="M84 96 C92 92 148 92 156 96 C168 102 174 120 178 164 L184 222 C185 230 173 232 171 224 L162 172 L156 144 L154 228 L148 390 C148 398 130 398 128 390 L122 252 L118 252 L112 390 C110 398 92 398 92 390 L86 228 L84 144 L78 172 L69 224 C67 232 55 230 56 222 L62 164 C66 120 72 102 84 96 Z" />
              </g>
              {view === 'back' && <line x1="120" y1="96" x2="120" y2="210" stroke="#3B82F6" strokeDasharray="4 4" strokeWidth="1.5" />}
              {pins.map(pin => {
                const count = counts.get(pin.tag) || 0;
                const active = selectedTag === pin.tag;
                return (
                  <g
                    key={pin.tag}
                    transform={`translate(${pin.cx}, ${pin.cy})`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${pin.tag}: ${count} open notes`}
                    onClick={() => setSelectedTag(pin.tag)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedTag(pin.tag);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    <circle r={active ? 15 : 11} fill={count > 0 || active ? '#2563EB' : '#FFFFFF'} fillOpacity={count > 0 || active ? 0.2 : 0.85} />
                    <circle r={count > 0 ? 9 : 6} fill={count > 0 ? '#2563EB' : '#0EA5E9'} stroke="#FFFFFF" strokeWidth="2.2" />
                    {count > 0 && (
                      <text textAnchor="middle" dy="3.5" fontSize="9" fontWeight="700" fill="#FFFFFF">
                        {count}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
          <p className="mt-3 text-center text-[11px] text-[#64748B]">
            Neutral educational outline · {concerns.filter(c => c.status === 'open').length} open notes recorded
          </p>
        </div>

        {/* Accessible region directory */}
        <div className="rounded-[24px] border border-[#E2E8F0] bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              aria-label="Filter body map regions"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search regions (e.g., knee, back, general)…"
              className="h-10 w-full rounded-xl border border-[#CBD5E1] bg-white pl-9 pr-3 text-sm"
            />
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {areas.map(area => {
              const count = counts.get(area.tag) || 0;
              return (
                <Link
                  key={area.tag}
                  href={`/my/body-map/${encodeURIComponent(area.slug)}`}
                  className={cn(
                    'flex items-center justify-between gap-3 rounded-2xl border p-3.5 transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF]/40',
                    selectedTag === area.tag ? 'border-[#2563EB] bg-[#EFF6FF]/40' : 'border-[#E2E8F0] bg-[#F8FAFC]'
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0F172A]">{area.tag}</p>
                    <p className="text-[11px] text-[#64748B]">
                      {count > 0 ? `${count} open note${count === 1 ? '' : 's'}` : 'No open notes'}
                    </p>
                  </div>
                  <ArrowRight size={15} className="shrink-0 text-[#2563EB]" />
                </Link>
              );
            })}
          </div>
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>For urgent chest pain, breathing trouble, or emergencies in India, call <strong>112</strong> immediately.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PatientBodyRegion({ slug }: { slug: string }) {
  const { actor, clinic, loading } = useClinic();
  const [concerns, setConcerns] = useState<PatientConcern[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const meta = tagForSlug(slug, clinic?.bodyAreas);

  const load = useCallback(async () => {
    if (actor?.kind !== 'patient' || !meta) return;
    try {
      const [c, a] = await Promise.all([
        api<PatientConcern[]>(`/companion/concerns?regionTag=${encodeURIComponent(meta.tag)}`),
        api<Appointment[]>('/appointments'),
      ]);
      setConcerns(c);
      setAppointments(a.filter(visit => visit.bodyAreas.includes(meta.tag)));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load region details.');
    }
  }, [actor, meta]);

  useEffect(() => {
    if (actor?.kind !== 'patient' || !meta) return;
    let active = true;
    void Promise.all([
      api<PatientConcern[]>(`/companion/concerns?regionTag=${encodeURIComponent(meta.tag)}`),
      api<Appointment[]>('/appointments'),
    ])
      .then(([c, a]) => {
        if (!active) return;
        setConcerns(c);
        setAppointments(a.filter(visit => visit.bodyAreas.includes(meta.tag)));
        setError('');
      })
      .catch(e => {
        if (active) setError(e instanceof Error ? e.message : 'Could not load region details.');
      });
    return () => {
      active = false;
    };
  }, [actor, meta]);

  if (loading) return <PageLoading />;
  if (actor?.kind !== 'patient') return <VerifyGate returnTo={`/my/body-map/${slug}`} title="Region Notes" />;
  if (!meta) {
    return (
      <div className="space-y-4">
        <Link href="/my/body-map" className="text-link"><ArrowLeft size={15} /> Back to Body Map</Link>
        <ErrorBox message="Unknown body-area grouping." />
      </div>
    );
  }

  const activeDoctors = clinic?.doctors.filter(d => d.active) || [];

  async function patchConcern(id: string, body: Record<string, unknown>) {
    setBusyId(id);
    setError('');
    try {
      const updated = await api<PatientConcern>(`/companion/concerns/${id}`, { method: 'PATCH', body });
      setConcerns(prev => prev.map(item => (item.id === id ? updated : item)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed.');
    } finally {
      setBusyId('');
    }
  }

  async function removeConcern(id: string) {
    setBusyId(id);
    setError('');
    try {
      await api(`/companion/concerns/${id}`, { method: 'DELETE' });
      setConcerns(prev => prev.filter(item => item.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-5">
      <Link href="/my/body-map" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline">
        <ArrowLeft size={14} /> Back to My Body Map
      </Link>
      <CompanionHeader
        eyebrow="Patient-reported grouping"
        title={meta.tag}
        subtitle={meta.note}
        action={
          <Link href="/book" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-5 text-xs font-semibold text-white hover:bg-[#1D4ED8]">
            Book a visit <ArrowRight size={14} />
          </Link>
        }
      />

      {error && <ErrorBox message={error} retry={() => void load()} />}

      <section className="rounded-[24px] border border-[#E2E8F0] bg-white p-6">
        <h2 className="font-display text-lg font-bold text-[#0F172A]">Your self-reported notes ({concerns.length})</h2>
        {!concerns.length ? (
          <Empty title="No notes saved for this area">
            <p>Add a patient-reported note from My Body Map whenever you want to track topics before a visit.</p>
          </Empty>
        ) : (
          <div className="mt-4 space-y-4">
            {concerns.map(c => (
              <article key={c.id} className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#0F172A]">{c.description}</p>
                    <p className="mt-1 text-xs text-[#64748B]">
                      Source: patient-reported · Logged {formatDate(c.createdAt, true)}
                      {c.onsetDate ? ` · Onset ${formatDate(c.onsetDate, true)}` : ''}
                      {c.patientReportedSeverity ? ` · ${label(c.patientReportedSeverity)}` : ''}
                      {c.pattern ? ` · ${label(c.pattern)}` : ''}
                    </p>
                  </div>
                  <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', c.status === 'open' ? 'bg-[#EFF6FF] text-[#1D4ED8]' : 'bg-[#ECFDF5] text-[#059669]')}>
                    {c.status}
                  </span>
                </div>

                <div className="mt-4 border-t border-[#E2E8F0] pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B]">Share with clinic doctors</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {activeDoctors.map(d => {
                      const shared = c.sharedWithDoctorIds.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() =>
                            void patchConcern(c.id, {
                              sharedWithDoctorIds: shared
                                ? c.sharedWithDoctorIds.filter(x => x !== d.id)
                                : [...c.sharedWithDoctorIds, d.id],
                            })
                          }
                          className={cn(
                            'rounded-full border px-3 py-1 text-xs font-medium transition',
                            shared ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#CBD5E1] bg-white text-[#334155]'
                          )}
                        >
                          {shared ? `Shared · ${d.name}` : `Share with ${d.name}`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn outline small"
                    disabled={busyId === c.id}
                    onClick={() => void patchConcern(c.id, { status: c.status === 'open' ? 'resolved' : 'open' })}
                  >
                    {c.status === 'open' ? 'Mark resolved' : 'Reopen note'}
                  </button>
                  <button
                    type="button"
                    className="btn quiet small text-[#B91C1C]"
                    disabled={busyId === c.id}
                    onClick={() => void removeConcern(c.id)}
                  >
                    <Trash2 size={13} /> Delete note
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-[24px] border border-[#E2E8F0] bg-white p-6">
        <h2 className="font-display text-lg font-bold text-[#0F172A]">Linked clinic visits ({appointments.length})</h2>
        {!appointments.length ? (
          <Empty title="No clinic visits tagged with this area" />
        ) : (
          <div className="mt-4 space-y-2.5">
            {appointments.map(a => (
              <Link
                key={a.id}
                href={`/my/appointments/${a.id}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 hover:border-[#BFDBFE]"
              >
                <div>
                  <p className="font-mono text-xs text-[#64748B]">{a.reference}</p>
                  <p className="text-sm font-semibold text-[#0F172A]">{formatDate(a.date, true)} · {formatTime(a.start)} IST</p>
                </div>
                <Status value={a.status} />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function PatientHealthHistory() {
  const { actor, loading } = useClinic();
  const [items, setItems] = useState<HealthHistoryItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'appointment' | 'request' | 'concern' | 'audit'>('all');
  const [error, setError] = useState('');

  useEffect(() => {
    if (actor?.kind !== 'patient') return;
    void api<HealthHistoryItem[]>('/companion/health-history')
      .then(setItems)
      .catch(e => setError(e.message));
  }, [actor]);

  if (loading) return <PageLoading />;
  if (actor?.kind !== 'patient') return <VerifyGate returnTo="/my/health-history" title="Health History Timeline" />;

  const visible = filter === 'all' ? items : items.filter(i => i.kind === filter);

  return (
    <div className="space-y-5">
      <CompanionHeader
        eyebrow="Chronological record projection"
        title="Health History"
        subtitle="Built strictly from your real clinic appointments, requests, self-reported concern notes, and system access events."
      />
      {error && <ErrorBox message={error} />}

      <div className="flex flex-wrap gap-1.5 rounded-full border border-[#E2E8F0] bg-white p-1.5" role="tablist" aria-label="Filter timeline">
        {([
          ['all', 'All'],
          ['appointment', 'Visits'],
          ['request', 'Requests'],
          ['concern', 'My notes'],
          ['audit', 'Access log'],
        ] as const).map(([key, text]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
              filter === key ? 'bg-[#2563EB] text-white' : 'text-[#475569] hover:text-[#0F172A]'
            )}
          >
            {text}
          </button>
        ))}
      </div>

      <section className="rounded-[24px] border border-[#E2E8F0] bg-white p-6">
        {!visible.length ? (
          <Empty title="No timeline entries yet">
            <p>Appointments, support requests, and notes you add appear here automatically with clear provenance.</p>
          </Empty>
        ) : (
          <ol className="space-y-3">
            {visible.map(item => (
              <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#1D4ED8]">
                      {item.source} · {item.kind}
                    </span>
                    {item.regionTag && (
                      <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[10px] font-semibold text-[#059669]">
                        {item.regionTag}
                      </span>
                    )}
                    {item.status && <Status value={item.status} />}
                  </div>
                  <h2 className="mt-2 text-sm font-bold text-[#0F172A]">{item.title}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">{item.summary}</p>
                  <p className="mt-1.5 text-[11px] tabular-nums text-[#64748B]">
                    Event date: {formatDate(item.eventDate, true)} · Logged: {formatDate(item.entryDate, true)}
                  </p>
                </div>
                {item.href && (
                  <Link href={item.href} className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline">
                    Open <ArrowRight size={13} />
                  </Link>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export function PatientDoctors() {
  const { actor, loading } = useClinic();
  const [doctors, setDoctors] = useState<DoctorLink[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (actor?.kind !== 'patient') return;
    void api<DoctorLink[]>('/companion/doctors')
      .then(setDoctors)
      .catch(e => setError(e.message));
  }, [actor]);

  if (loading) return <PageLoading />;
  if (actor?.kind !== 'patient') return <VerifyGate returnTo="/my/doctors" title="My Doctors" />;

  return (
    <div className="space-y-5">
      <CompanionHeader
        eyebrow="Care team history"
        title="My Doctors"
        subtitle="Clinicians linked to your verified appointments. Private clinician contact details are never displayed."
      />
      {error && <ErrorBox message={error} />}
      {!doctors.length ? (
        <div className="rounded-[24px] border border-[#E2E8F0] bg-white p-8">
          <Empty title="No linked clinicians yet">
            <p>Once you book an appointment, your doctor appears here for easy follow-ups.</p>
            <Link href="/doctors" className="btn primary mt-3">Browse clinic doctors</Link>
          </Empty>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {doctors.map(d => (
            <div key={d.doctorId} className="rounded-[24px] border border-[#E2E8F0] bg-white p-6 shadow-[0_8px_24px_rgba(15,23,42,0.03)]">
              <div className="flex items-center gap-3.5">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFF6FF] font-display text-sm font-bold text-[#1D4ED8]">
                  {d.initials}
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0F172A]">{d.name}</h2>
                  <p className="text-xs font-medium text-[#2563EB]">{d.specialty}</p>
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-[#F8FAFC] p-3.5 text-xs">
                <div>
                  <dt className="text-[#64748B]">Visits recorded</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[#0F172A]">{d.visitCount}</dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Shared notes</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[#0F172A]">{d.sharedConcernsCount}</dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Next visit</dt>
                  <dd className="mt-0.5 font-medium text-[#0F172A]">{d.nextVisitDate ? formatDate(d.nextVisitDate, true) : 'None booked'}</dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Last completed</dt>
                  <dd className="mt-0.5 font-medium text-[#0F172A]">{d.lastVisitDate ? formatDate(d.lastVisitDate, true) : 'Not yet'}</dd>
                </div>
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={`/book?doctor=${encodeURIComponent(d.doctorId)}`} className="btn primary small">
                  Book again
                </Link>
                <Link href={`/doctors/${encodeURIComponent(d.doctorId)}`} className="btn outline small">
                  Doctor profile
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PatientProfilePage() {
  const { actor, loading } = useClinic();
  const [form, setForm] = useState<ProfilePrefs | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [lang, setLang] = useState<'en' | 'hi-Latn' | 'hi'>('en');
  const [reminders, setReminders] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (actor?.kind !== 'patient') return;
    void api<ProfilePrefs>('/companion/profile')
      .then(p => {
        setForm(p);
        setLang(p.preferredLanguage);
        setName(p.emergencyContactName || '');
        setPhone(p.emergencyContactPhone || '');
        setReminders(p.inAppReminders);
      })
      .catch(e => setError(e.message));
  }, [actor]);

  if (loading) return <PageLoading />;
  if (actor?.kind !== 'patient') return <VerifyGate returnTo="/my/profile" title="Account Preferences" />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const updated = await api<ProfilePrefs>('/companion/profile', {
        method: 'PATCH',
        body: {
          preferredLanguage: lang,
          emergencyContactName: name.trim() || null,
          emergencyContactPhone: phone.trim() || null,
          inAppReminders: reminders,
        },
      });
      setForm(updated);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <CompanionHeader
        eyebrow="Non-clinical preferences"
        title="My Profile"
        subtitle="Account preferences kept separate from your clinical visit history. We minimize collected fields to what supports booking."
      />
      {error && <ErrorBox message={error} />}
      <form onSubmit={e => void save(e)} className="max-w-2xl rounded-[24px] border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-center gap-2 text-xs text-[#64748B]">
          <UserRound size={15} className="text-[#2563EB]" />
          Verified contact: <strong className="text-[#0F172A]">{actor.contact}</strong>
        </div>
        <label htmlFor="pref-lang">Preferred language</label>
        <select id="pref-lang" value={lang} onChange={e => setLang(e.target.value as typeof lang)}>
          <option value="en">English</option>
          <option value="hi-Latn">Hinglish (Hindi in Latin script)</option>
          <option value="hi">Hindi</option>
        </select>
        <label htmlFor="em-name">Emergency contact name (optional)</label>
        <input id="em-name" maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="Leave blank if you prefer not to store" />
        <label htmlFor="em-phone">Emergency contact phone (optional)</label>
        <input id="em-phone" maxLength={30} value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91…" />
        <label className="check-label mt-5">
          <input type="checkbox" checked={reminders} onChange={e => setReminders(e.target.checked)} />
          Show in-app visit reminders and request updates on Alerts page.
        </label>
        {saved && (
          <p className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-[#059669]" role="status">
            <Check size={14} /> Preferences saved ({form ? formatDate(form.updatedAt, true) : ''}).
          </p>
        )}
        <button type="submit" className="btn primary mt-5" disabled={busy}>
          {busy ? 'Saving…' : 'Save preferences'}
        </button>
      </form>
    </div>
  );
}

export function PatientPrivacyPage() {
  const { actor, loading } = useClinic();
  const [data, setData] = useState<PrivacySummary | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    if (actor?.kind !== 'patient') return;
    try {
      setData(await api<PrivacySummary>('/companion/privacy'));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load privacy center.');
    }
  }, [actor]);

  useEffect(() => {
    if (actor?.kind !== 'patient') return;
    let active = true;
    void api<PrivacySummary>('/companion/privacy')
      .then(result => {
        if (!active) return;
        setData(result);
        setError('');
      })
      .catch(e => {
        if (active) setError(e instanceof Error ? e.message : 'Could not load privacy center.');
      });
    return () => {
      active = false;
    };
  }, [actor]);

  if (loading) return <PageLoading />;
  if (actor?.kind !== 'patient') return <VerifyGate returnTo="/my/privacy" title="Privacy & Sharing" />;

  async function toggleDoctor(concernId: string, current: string[], doctorId: string) {
    setBusyId(concernId);
    setError('');
    try {
      const next = current.includes(doctorId) ? current.filter(id => id !== doctorId) : [...current, doctorId];
      await api(`/companion/concerns/${concernId}`, { method: 'PATCH', body: { sharedWithDoctorIds: next } });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update sharing.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-5">
      <CompanionHeader
        eyebrow="Live server-backed controls"
        title="Privacy & Access"
        subtitle="Every control below reflects real server state — no placeholder toggles. Voice audio and transcripts are never stored."
      />
      {error && <ErrorBox message={error} retry={() => void load()} />}
      {!data ? (
        <PageLoading />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-[24px] border border-[#A7F3D0] bg-[#ECFDF5]/60 p-5">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#065F46]">
                <Lock size={14} /> Voice privacy
              </p>
              <p className="mt-2 text-sm text-[#0F172A]">
                Raw audio stored: <strong>{data.voiceRetention.rawAudioStored ? 'Yes' : 'No (off)'}</strong>
              </p>
              <p className="mt-1 text-sm text-[#0F172A]">
                Transcripts stored: <strong>{data.voiceRetention.transcriptsStored ? 'Yes' : 'No (off)'}</strong>
              </p>
            </div>
            <div className="rounded-[24px] border border-[#E2E8F0] bg-white p-5">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#475569]">
                <HeartPulse size={14} className="text-[#2563EB]" /> Caregiver grants
              </p>
              <p className="mt-2 text-sm text-[#475569]">
                {data.profiles.length} authorized profile{data.profiles.length === 1 ? '' : 's'} linked to your verified account.
              </p>
              <Link href="/help" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline">
                Request access review <ArrowRight size={13} />
              </Link>
            </div>
          </div>

          <section className="rounded-[24px] border border-[#E2E8F0] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#0F172A]">Doctor sharing for your concern notes</h2>
            {!data.sharedConcerns.length ? (
              <Empty title="No self-reported notes yet">
                <p>Add notes in <Link href="/my/body-map" className="font-semibold text-[#2563EB] underline">My Body Map</Link> to control sharing per doctor.</p>
              </Empty>
            ) : (
              <div className="mt-4 space-y-3">
                {data.sharedConcerns.map(c => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">{c.regionTag}</p>
                      <p className="text-[11px] text-[#64748B]">Updated {formatDate(c.updatedAt, true)} · {c.status}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {data.doctors.map(d => {
                        const shared = c.sharedWithDoctorIds.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => void toggleDoctor(c.id, c.sharedWithDoctorIds, d.id)}
                            className={cn(
                              'rounded-full border px-3 py-1 text-xs font-medium transition',
                              shared ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#CBD5E1] bg-white text-[#334155]'
                            )}
                          >
                            {shared ? `Shared · ${d.name}` : d.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-[24px] border border-[#E2E8F0] bg-white p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0F172A]">
              <Eye size={18} className="text-[#2563EB]" /> Access & activity log
            </h2>
            {!data.accessLog.length ? (
              <Empty title="No recorded access events yet" />
            ) : (
              <ul className="mt-4 divide-y divide-[#F1F5F9]">
                {data.accessLog.map(e => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <span className="font-medium text-[#0F172A]">{label(e.type)}</span>
                    <span className="tabular-nums text-[#64748B]">
                      {formatDate(e.at, true)} · {formatTime(e.at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export function PatientNotificationsPage() {
  const { actor, loading } = useClinic();
  const [data, setData] = useState<NotificationsPayload | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (actor?.kind !== 'patient') return;
    void api<NotificationsPayload>('/companion/notifications')
      .then(setData)
      .catch(e => setError(e.message));
  }, [actor]);

  if (loading) return <PageLoading />;
  if (actor?.kind !== 'patient') return <VerifyGate returnTo="/my/notifications" title="Alerts & Reminders" />;

  return (
    <div className="space-y-5">
      <CompanionHeader
        eyebrow="Derived from real clinic records"
        title="Alerts"
        subtitle="Upcoming confirmed visits within 7 days and open support request updates. Sensitive clinical text is never shown here."
        action={
          <Link href="/my/profile" className="btn outline small">
            Reminder settings
          </Link>
        }
      />
      {error && <ErrorBox message={error} />}
      {!data ? (
        <PageLoading />
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-xs text-[#475569]">
            External SMS/email reminder provider:{' '}
            <strong>{data.externalDeliveryConfigured ? 'Configured on server' : 'Not configured — in-app only'}</strong>.
          </div>
          {!data.inAppReminders ? (
            <div className="rounded-[24px] border border-[#E2E8F0] bg-white p-6">
              <Empty title="In-app reminders are turned off">
                <p>Enable reminders anytime inside <Link href="/my/profile" className="font-semibold text-[#2563EB] underline">My Profile</Link>.</p>
              </Empty>
            </div>
          ) : !data.items.length ? (
            <div className="rounded-[24px] border border-[#E2E8F0] bg-white p-6">
              <Empty title="All caught up">
                <p>Upcoming visits and open request updates will appear here automatically.</p>
              </Empty>
            </div>
          ) : (
            <div className="space-y-3">
              {data.items.map(item => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="flex items-start justify-between gap-4 rounded-[20px] border border-[#E2E8F0] bg-white p-5 transition hover:border-[#BFDBFE]"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
                      {item.kind === 'visit_reminder' ? <CalendarDays size={17} /> : <Bell size={17} />}
                    </span>
                    <div>
                      <h2 className="text-sm font-bold text-[#0F172A]">{item.title}</h2>
                      <p className="mt-0.5 text-xs text-[#475569]">{item.detail}</p>
                      <p className="mt-1 text-[11px] tabular-nums text-[#64748B]">
                        {formatDate(item.at, true)} · {formatTime(item.at)}
                      </p>
                    </div>
                  </div>
                  <ArrowRight size={15} className="mt-2 shrink-0 text-[#2563EB]" />
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
