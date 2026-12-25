'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  Download,
  HelpCircle,
  MapPin,
  MessageCircle,
  Printer,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import {
  api,
  Appointment,
  ClinicRequest,
  Patient,
  Slot,
  addDays,
  localDate,
  formatDate,
  formatTime,
  label,
} from '@/api/clinic';
import { cn } from '@/lib/utils';
import { useClinic, Empty, ErrorBox, PageLoading, Status } from './provider';

function statusBadgeClass(status: string) {
  if (['confirmed', 'completed', 'resolved', 'arrived'].includes(status)) {
    return status === 'completed'
      ? 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]'
      : 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]';
  }
  if (['waiting_clinic', 'waiting_patient', 'received', 'assigned', 'in_progress', 'contact_attempted'].includes(status)) {
    return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
  }
  if (['cancelled', 'no_show'].includes(status)) {
    return 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]';
  }
  return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
}

function downloadAppointmentIcs(a: Appointment, doctorName: string, clinicName: string, address: string) {
  const toIcsTime = (iso: string) =>
    new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Veya Clinic//Appointment//EN',
    'BEGIN:VEVENT',
    `UID:${a.id}@veya-clinic`,
    `DTSTAMP:${toIcsTime(new Date().toISOString())}`,
    `DTSTART:${toIcsTime(a.start)}`,
    `DTEND:${toIcsTime(a.end)}`,
    `SUMMARY:${doctorName} (${label(a.visitType)}) - ${clinicName}`,
    `LOCATION:${address.replace(/,/g, '\\,')}`,
    `DESCRIPTION:Appointment Reference: ${a.reference}\\nPatient: ${a.patientName}\\nFee: INR ${a.fee}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `veya-${a.reference.toLowerCase()}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const HERO_PINS = [
  { label: 'Head / face', className: 'top-6 left-1/2 -translate-x-1/2 lg:left-[48%]' },
  { label: 'Ear / nose / throat', className: 'top-16 right-2 lg:right-3' },
  { label: 'Shoulder / arm / hand', className: 'top-28 left-1 lg:left-2' },
  { label: 'Back / neck', className: 'top-40 right-2 lg:right-4' },
  { label: 'Knee / leg', className: 'bottom-16 left-2 lg:left-4', active: true },
];

export function PatientPortal({
  appointmentsOnly = false,
  requestsOnly = false,
}: {
  appointmentsOnly?: boolean;
  requestsOnly?: boolean;
}) {
  const { actor, clinic, loading, refresh } = useClinic();
  const [profiles, setProfiles] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [requests, setRequests] = useState<ClinicRequest[]>([]);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    if (actor?.kind !== 'patient') return;
    void Promise.all([
      api<Appointment[]>('/appointments'),
      api<ClinicRequest[]>('/requests'),
      api<Patient[]>('/patients'),
    ])
      .then(([a, r, p]) => {
        setAppointments(a);
        setRequests(r);
        setProfiles(p);
      })
      .catch(e => setError(e.message))
      .finally(() => setReady(true));
  }, [actor]);

  if (loading) return <PageLoading />;

  if (actor?.kind !== 'patient') {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-16 text-center">
        <div className="w-full rounded-[24px] border border-[#E2E8F0] bg-white p-8 shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
          <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#2563EB]">
            <ShieldCheck size={30} />
          </span>
          <h1 className="mt-5 font-display text-2xl font-bold text-[#0F172A]">
            Your clinic, in one private place.
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#475569]">
            Verify your email via OTP to view your authorized appointments, support requests, and clinic updates.
          </p>
          <Link
            href={`/verify?returnTo=${encodeURIComponent(
              requestsOnly ? '/my/requests' : appointmentsOnly ? '/my/appointments' : '/my'
            )}`}
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
          >
            Sign in with Email OTP <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    );
  }

  const next = appointments.find(a => a.start > new Date().toISOString() && a.status === 'confirmed');
  const nextDoctor = next ? clinic?.doctors.find(d => d.id === next.doctorId) : null;
  const activeRequests = requests.filter(r => !['resolved', 'completed'].includes(r.status));
  const latestActiveReq = activeRequests[0];
  const displayName = profiles[0]?.name?.split(' ')[0] || 'there';

  const filteredAppointments = appointments.filter(a => !filter || a.status === filter);

  return (
    <div className="space-y-6">
      {/* Top Greeting Bar (Reference B) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#64748B]">
            My clinic
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-[-0.02em] text-[#0F172A] sm:text-[1.75rem]">
            {requestsOnly
              ? 'Requests & Updates'
              : appointmentsOnly
                ? 'My Appointments'
                : `Welcome back, ${displayName}`}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/assistant"
            className="inline-flex h-10 items-center gap-2 rounded-full border border-[#BFDBFE] bg-white px-4 text-xs font-semibold text-[#1D4ED8] shadow-xs transition hover:bg-[#EFF6FF]"
          >
            <AudioLines size={15} /> Talk to Veya
          </Link>
          <Link
            href="/book"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1D4ED8]"
          >
            <CalendarPlus size={15} /> Book a visit
          </Link>
        </div>
      </div>

      {/* Compact section tabs on mobile or quick switching */}
      <div className="flex flex-wrap items-center gap-2 lg:hidden">
        {[
          { href: '/my', label: 'Overview', active: !appointmentsOnly && !requestsOnly },
          { href: '/my/appointments', label: 'Appointments', active: appointmentsOnly },
          { href: '/my/requests', label: 'Requests', active: requestsOnly },
        ].map(tab => (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
              tab.active
                ? 'bg-[#2563EB] text-white'
                : 'border border-[#E2E8F0] bg-white text-[#475569]'
            )}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {error && <ErrorBox message={error} />}

      {!ready ? (
        <PageLoading />
      ) : (
        <>
          {/* Centerpiece Reference B Mint/Ice-Blue Hero with Central SVG & 4 Flanking White Cards */}
          {!appointmentsOnly && !requestsOnly && (
            <section className="rounded-[26px] border border-[#DBEAFE] bg-[linear-gradient(135deg,#EFF6FF_0%,#EBFBF4_52%,#F4F8FF_100%)] p-5 shadow-[0_12px_36px_rgba(15,23,42,0.04)] sm:p-7">
              <div className="grid items-center gap-5 lg:grid-cols-[1fr_minmax(250px,310px)_1fr]">
                {/* Left Column Cards */}
                <div className="flex flex-col gap-4">
                  {/* Top-Left: NEXT VISIT (fixed single-line ref pill!) */}
                  <div className="rounded-[20px] border border-[#E2E8F0] bg-white p-5 shadow-[0_10px_28px_rgba(15,23,42,0.05)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                        <CalendarDays size={14} className="text-[#2563EB]" /> Next visit
                      </span>
                      {next && (
                        <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                          Confirmed
                        </span>
                      )}
                    </div>

                    {next ? (
                      <div className="mt-3">
                        <h2 className="font-display text-lg font-bold text-[#0F172A]">
                          {nextDoctor?.name || 'Assigned doctor'}
                        </h2>
                        <p className="text-xs text-[#64748B]">
                          {nextDoctor?.specialty} · {label(next.visitType)}
                        </p>
                        <p className="mt-3 text-sm font-semibold tabular-nums text-[#0F172A]">
                          {formatDate(next.date, true)} · {formatTime(next.start)} IST
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="whitespace-nowrap rounded-md bg-[#F1F5F9] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#475569]">
                            {next.reference}
                          </span>
                          <Link
                            href={`/my/appointments/${next.id}`}
                            className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#2563EB] hover:underline"
                          >
                            Manage appointment <ArrowRight size={13} />
                          </Link>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3">
                        <h2 className="font-display text-base font-bold text-[#0F172A]">No upcoming visit</h2>
                        <p className="mt-1 text-xs text-[#64748B]">
                          Book a live slot when you’re ready — manual form or voice.
                        </p>
                        <Link
                          href="/book"
                          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                        >
                          Book a visit <ArrowRight size={13} />
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* Bottom-Left: VERIFIED ACCESS */}
                  <div className="rounded-[20px] border border-[#E2E8F0] bg-white p-5 shadow-[0_10px_28px_rgba(15,23,42,0.05)]">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                      <ShieldCheck size={14} className="text-[#059669]" /> Verified access
                    </span>
                    <h3 className="mt-2.5 font-display text-base font-bold text-[#0F172A]">
                      Email OTP verified
                    </h3>
                    <p className="mt-0.5 break-all text-xs text-[#475569]">{actor.contact}</p>
                    <p className="mt-1 text-xs text-[#64748B]">
                      {profiles.length
                        ? `Profiles: ${profiles.map(p => p.name).join(' · ')}`
                        : 'Profile created on first booking'}
                    </p>
                    <div className="mt-3 flex items-center justify-between border-t border-[#F1F5F9] pt-2.5 text-[11px] text-[#64748B]">
                      <span>Clinical vitals &amp; records · Not recorded</span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api('/auth/sign-out', { method: 'POST', body: {} });
                            await refresh();
                          } catch {
                            setError('Could not sign out. Try again.');
                          }
                        }}
                        className="font-semibold text-[#2563EB] hover:underline"
                      >
                        Sign out
                      </button>
                    </div>
                  </div>
                </div>

                {/* Centerpiece Educational Inline SVG Body Outline */}
                <div className="relative flex flex-col items-center justify-center py-2">
                  <div className="relative w-full max-w-[270px]">
                    <svg
                      viewBox="0 0 240 360"
                      className="mx-auto h-auto w-[180px] sm:w-[205px]"
                      role="img"
                      aria-label="Minimalist educational human body outline linking to the clinic Body Guide"
                    >
                      <g fill="#D1FAE5" fillOpacity="0.45" stroke="#60A5FA" strokeWidth="1.6" strokeLinejoin="round">
                        <circle cx="120" cy="44" r="22" />
                        <rect x="109" y="66" width="22" height="16" rx="6" />
                        <path d="M88 82 C95 79 145 79 152 82 C163 87 169 102 173 142 L178 194 C179 201 168 202 166 195 L158 148 L153 124 L151 198 L146 336 C146 344 129 344 127 336 L122 220 L118 220 L113 336 C111 344 94 344 94 336 L89 198 L87 124 L82 148 L74 195 C72 202 61 201 62 194 L67 142 C71 102 77 87 88 82 Z" />
                      </g>
                      <line x1="120" y1="88" x2="120" y2="210" stroke="#93C5FD" strokeDasharray="3 3" strokeWidth="1.2" />
                      <circle cx="102" cy="252" r="5" fill="#2563EB" stroke="#FFFFFF" strokeWidth="2" />
                    </svg>

                    {HERO_PINS.map(pin => (
                      <Link
                        key={pin.label}
                        href="/body-guide"
                        className={cn(
                          'hidden whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-semibold shadow-xs transition hover:scale-105 lg:absolute lg:inline-flex',
                          pin.className,
                          pin.active
                            ? 'border-[#2563EB] bg-[#2563EB] text-white'
                            : 'border-[#E2E8F0] bg-white/95 text-[#334155]'
                        )}
                      >
                        {pin.label}
                      </Link>
                    ))}
                  </div>

                  <p className="mt-2 max-w-[230px] text-center text-[11px] leading-snug text-[#64748B]">
                    Educational care-area guide · Not a medical scan or diagnosis.{' '}
                    <Link href="/body-guide" className="font-semibold text-[#2563EB] hover:underline">
                      Open guide
                    </Link>
                  </p>
                </div>

                {/* Right Column Cards */}
                <div className="flex flex-col gap-4">
                  {/* Top-Right: OPEN REQUESTS (Amber semantic badge!) */}
                  <div className="rounded-[20px] border border-[#E2E8F0] bg-white p-5 shadow-[0_10px_28px_rgba(15,23,42,0.05)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                        <MessageCircle size={14} className="text-[#2563EB]" /> Open requests
                      </span>
                      {latestActiveReq && (
                        <span className="whitespace-nowrap rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309]">
                          Waiting for clinic
                        </span>
                      )}
                    </div>

                    <p className="mt-3 font-display text-lg font-bold tabular-nums text-[#0F172A]">
                      {activeRequests.length} open request{activeRequests.length === 1 ? '' : 's'}
                    </p>

                    {latestActiveReq ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                        <span>{label(latestActiveReq.category)}</span>
                        <span className="whitespace-nowrap rounded-md bg-[#F1F5F9] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#475569]">
                          {latestActiveReq.reference}
                        </span>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-[#64748B]">
                        Ask for scheduling help, a billing update, or a clinical callback.
                      </p>
                    )}

                    <Link
                      href="/my/requests"
                      className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                    >
                      View requests <ArrowRight size={13} />
                    </Link>
                  </div>

                  {/* Bottom-Right: QUICK ACTIONS */}
                  <div className="rounded-[20px] border border-[#E2E8F0] bg-white p-5 shadow-[0_10px_28px_rgba(15,23,42,0.05)]">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                      Quick actions
                    </span>
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      <Link
                        href="/book"
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF]"
                      >
                        <CalendarPlus size={14} className="text-[#2563EB]" /> Book visit
                      </Link>
                      <Link
                        href="/assistant"
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF]"
                      >
                        <AudioLines size={14} className="text-[#2563EB]" /> Talk to Veya
                      </Link>
                      <Link
                        href="/help"
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF]"
                      >
                        <HelpCircle size={14} className="text-[#2563EB]" /> Get help
                      </Link>
                      <Link
                        href="/my/appointments"
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF]"
                      >
                        <CalendarDays size={14} className="text-[#2563EB]" /> My visits
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Lower 2-Column Section (Visit Timeline + Requests & 112 Notice) */}
          <div className={cn('grid gap-6', !appointmentsOnly && !requestsOnly && 'lg:grid-cols-[1.25fr_0.75fr]')}>
            {!requestsOnly && (
              <section>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[#0F172A]">
                    {appointmentsOnly ? 'All Visits' : 'Your visit timeline'}
                  </h2>
                  <select
                    aria-label="Appointment status filter"
                    value={filter}
                    onChange={e => setFilter(e.target.value)}
                    className="h-9 rounded-full border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155]"
                  >
                    <option value="">All statuses</option>
                    {['confirmed', 'arrived', 'in_consultation', 'completed', 'cancelled', 'no_show'].map(s => (
                      <option key={s} value={s}>
                        {label(s)}
                      </option>
                    ))}
                  </select>
                </div>

                {filteredAppointments.length > 0 ? (
                  <div className="space-y-3">
                    {filteredAppointments.map(a => {
                      const doc = clinic?.doctors.find(d => d.id === a.doctorId);
                      return (
                        <Link
                          key={a.id}
                          href={`/my/appointments/${a.id}`}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_6px_20px_rgba(15,23,42,0.03)] transition hover:border-[#BFDBFE]"
                        >
                          <div className="flex min-w-0 items-center gap-3.5">
                            <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-[#EFF6FF] text-[#1D4ED8] tabular-nums">
                              <strong className="text-sm font-bold leading-none">{a.date.slice(8)}</strong>
                              <span className="mt-0.5 text-[10px] font-semibold uppercase">
                                {new Date(`${a.date}T12:00Z`).toLocaleString('en', { month: 'short' })}
                              </span>
                            </span>
                            <div className="min-w-0">
                              <h3 className="text-sm font-bold text-[#0F172A]">
                                {doc?.name || 'Clinic doctor'} · {doc?.specialty}
                              </h3>
                              <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                                {a.patientName} · {label(a.visitType)} · {formatTime(a.start)} IST
                              </p>
                              <span className="mt-1 inline-block whitespace-nowrap rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#475569]">
                                {a.reference}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span
                              className={cn(
                                'whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize',
                                statusBadgeClass(a.status)
                              )}
                            >
                              {label(a.status)}
                            </span>
                            <ArrowUpRight size={16} className="text-[#94A3B8]" />
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <Empty title="No visits in this view">
                    <p>Your confirmed clinic visits will appear here.</p>
                    <Link href="/book" className="text-link">
                      Book a visit <ArrowRight size={16} />
                    </Link>
                  </Empty>
                )}
              </section>
            )}

            {!appointmentsOnly && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-[#0F172A]">
                    {requestsOnly ? 'Your requests' : 'Requests & updates'}
                  </h2>
                  <Link href="/help" className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline">
                    New request <ArrowUpRight size={14} />
                  </Link>
                </div>

                {requests.length > 0 ? (
                  <div className="space-y-3">
                    {requests.map(r => (
                      <Link
                        key={r.id}
                        href={`/my/requests/${r.id}`}
                        className="block rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_6px_20px_rgba(15,23,42,0.03)] transition hover:border-[#BFDBFE]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <strong className="text-sm font-bold text-[#0F172A]">{label(r.category)}</strong>
                            <span className="whitespace-nowrap rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#475569]">
                              {r.reference}
                            </span>
                          </div>
                          <span
                            className={cn(
                              'whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize',
                              statusBadgeClass(r.status)
                            )}
                          >
                            {label(r.status)}
                          </span>
                        </div>
                        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#475569]">{r.summary}</p>
                        <p className="mt-2 text-[11px] font-medium text-[#64748B]">{r.nextAction}</p>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <Empty title="No requests yet">
                    <p>When you need help, send a reviewed request to the right clinic team.</p>
                  </Empty>
                )}

                {/* Calm Amber 112 Notice (Reference B) */}
                <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs leading-relaxed text-amber-900">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <p>
                    <strong>Immediate help comes first.</strong> An appointment or open request is not emergency care. For immediate help in India, call <strong>112</strong>.
                  </p>
                </div>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function AppointmentDetail({ id, staffView = false }: { id: string; staffView?: boolean }) {
  const { clinic, actor } = useClinic();
  const [a, setA] = useState<Appointment | null>(null);
  const [error, setError] = useState('');
  const [action, setAction] = useState('');
  const [date, setDate] = useState(addDays(localDate(), 1));
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slot, setSlot] = useState('');
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState('');
  const [success, setSuccess] = useState('');

  const load = () => api<Appointment>(`/appointments/${id}`).then(setA).catch(e => setError(e.message));
  useEffect(() => {
    void load();
  }, [id]);
  useEffect(() => {
    if (action !== 'reschedule' || !a) return;
    setSlot('');
    void api<Slot[]>(`/slots?doctorId=${a.doctorId}&date=${date}&visitType=${a.visitType}`)
      .then(setSlots)
      .catch(e => setError(e.message));
  }, [action, date, a?.doctorId]);

  async function change(kind: string, status?: string) {
    if (!a) return;
    setBusy(true);
    setError('');
    try {
      const next = await api<Appointment>(`/appointments/${id}/change`, {
        method: 'POST',
        body: {
          action: kind,
          key: key || crypto.randomUUID(),
          details: {
            version: a.version,
            confirmed: true,
            ...(kind === 'reschedule' ? { date, slot } : {}),
            ...(status ? { status } : {}),
          },
        },
      });
      setA(next);
      setAction('');
      setSuccess(
        kind === 'reschedule'
          ? 'Your new time is confirmed. The original was kept until this save succeeded.'
          : 'The clinic saved your update.'
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Change failed. Your original visit is unchanged.');
    } finally {
      setBusy(false);
    }
  }

  if (!a) {
    return (
      <div className={staffView ? '' : 'page-container'}>
        {error ? <ErrorBox message={error} retry={() => void load()} /> : <PageLoading />}
      </div>
    );
  }

  const doc = clinic?.doctors.find(d => d.id === a.doctorId);
  const shareText = `Veya Clinic Appointment\nRef: ${a.reference}\nDoctor: ${doc?.name || 'Clinic doctor'}\nDate: ${formatDate(a.date, true)} at ${formatTime(a.start)} IST\nAddress: ${clinic?.address || ''}`;

  return (
    <div className={staffView ? '' : 'space-y-4'}>
      <Link className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline no-print" href={staffView ? '/staff/appointments' : '/my/appointments'}>
        ← {staffView ? 'Calendar' : 'My appointments'}
      </Link>

      <div className="detail-heading">
        <div>
          <span className="inline-block rounded-md bg-[#F1F5F9] px-2 py-0.5 font-mono text-xs font-semibold text-[#475569]">
            {a.reference}
          </span>
          <h1 className="mt-2 font-display text-2xl font-bold text-[#0F172A]">Your clinic visit.</h1>
          <p className="text-sm text-[#475569]">
            {a.patientName} · {label(a.visitType)}
          </p>
        </div>
        <Status value={a.status} />
      </div>

      {error && <ErrorBox message={error} />}
      {success && (
        <div className="success-box" role="status">
          <CheckCircle2 size={20} />
          {success}
        </div>
      )}

      <div className="detail-grid">
        <div className="space-y-4">
          <div className="surface-card visit-detail-card rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <div className="review-doctor">
              <div className="mini-avatar" style={{ background: doc?.color || '#2563EB' }}>
                {doc?.initials}
              </div>
              <div>
                <h2>{doc?.name}</h2>
                <p>{doc?.specialty}</p>
              </div>
            </div>
            <h3>
              <CalendarDays size={19} />
              {formatDate(a.date)}
            </h3>
            <p className="tabular-nums">
              <Clock3 size={18} />
              {formatTime(a.start)} – {formatTime(a.end)} · IST
            </p>
            <p>
              <MapPin size={18} />
              {clinic?.address}
            </p>
            <div className="review-fee">
              <span>Published fee</span>
              <strong className="tabular-nums">₹{a.fee}</strong>
            </div>
            <p className="fine-print">
              Source: {label(a.source)} · {a.demo ? 'Fictional demo record' : 'Clinic record'}
            </p>
            {a.intakeApproved && (
              <div className="intake-note">
                <span className="eyebrow">Approved patient-reported intake</span>
                <p>{a.concern || 'No note shared.'}</p>
                <div>
                  {a.bodyAreas.map(t => (
                    <span className="body-tag" key={t}>
                      {t}
                    </span>
                  ))}
                </div>
                <small>Not a clinical diagnosis or doctor-authored note.</small>
              </div>
            )}
          </div>

          <section className="surface-card rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <h2>Visit timeline</h2>
            <ol className="timeline">
              {a.history.map((h, i) => (
                <li key={i}>
                  <span />
                  <div>
                    <strong>{label(h.action)}</strong>
                    <p className="tabular-nums">
                      {formatDate(h.at, true)} · {formatTime(h.at)}
                    </p>
                    {h.detail && <small>{h.detail}</small>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-4">
          <div className="surface-card rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <h2>{staffView ? 'Clinic actions' : 'Manage visit'}</h2>
            <p className="text-xs text-[#64748B]">
              Self-service changes are available until {clinic?.cancellationHours} hours before your visit.
            </p>
            {a.status === 'confirmed' && (
              <>
                <button
                  className="btn outline full"
                  onClick={() => {
                    setAction('reschedule');
                    setKey(crypto.randomUUID());
                  }}
                >
                  Reschedule appointment
                </button>
                <button
                  className="btn quiet full"
                  onClick={() => {
                    setAction('cancel');
                    setKey(crypto.randomUUID());
                  }}
                >
                  Cancel appointment
                </button>
              </>
            )}
            {staffView && actor?.role === 'reception' && a.status === 'confirmed' && (
              <button className="btn primary full" disabled={busy} onClick={() => void change('status', 'arrived')}>
                Mark arrived
              </button>
            )}
            {staffView && actor?.role === 'clinical' && ['arrived', 'in_consultation'].includes(a.status) && (
              <button
                className="btn primary full"
                disabled={busy}
                onClick={() => void change('status', a.status === 'arrived' ? 'in_consultation' : 'completed')}
              >
                {a.status === 'arrived' ? 'Start consultation' : 'Complete visit'}
              </button>
            )}

            <div className="mt-3 space-y-2 border-t border-[#F1F5F9] pt-3 no-print">
              <button
                className="btn outline full"
                type="button"
                onClick={() =>
                  downloadAppointmentIcs(a, doc?.name || 'Clinic doctor', clinic?.name || 'Veya Clinic', clinic?.address || '')
                }
              >
                <Download size={15} /> Add to calendar (.ics)
              </button>
              <a
                className="btn outline full"
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Share2 size={15} /> Share via WhatsApp
              </a>
              <button className="btn quiet full" type="button" onClick={() => window.print()}>
                <Printer size={15} /> Print receipt
              </button>
            </div>

            <Link className="text-link no-print mt-3" href={`/help?appointment=${a.id}`}>
              Get help with this visit <ArrowRight size={17} />
            </Link>
            <p className="fine-print tabular-nums">Reception: {clinic?.phone}</p>
          </div>

          {action && (
            <div className="surface-card change-review rounded-2xl border border-[#E2E8F0] bg-white p-6">
              <h2>{action === 'cancel' ? 'Cancel this visit?' : 'Choose a new time'}</h2>
              <p>
                <strong>Original:</strong> {formatDate(a.date, true)}, {formatTime(a.start)}
              </p>
              {action === 'reschedule' && (
                <>
                  <label htmlFor="reschedule-date">New date</label>
                  <input id="reschedule-date" type="date" value={date} onChange={e => setDate(e.target.value)} />
                  {slots.length ? (
                    <div className="slot-grid">
                      {slots.map(s => (
                        <button
                          key={s.start}
                          className={`slot-button ${slot === s.start ? 'selected' : ''}`}
                          onClick={() => {
                            setSlot(s.start);
                            setKey(crypto.randomUUID());
                          }}
                        >
                          {formatTime(s.start)}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p>No slots. Choose another date.</p>
                  )}
                  {slot && (
                    <p>
                      <strong>Proposed:</strong> {formatDate(date, true)}, {formatTime(slot)} · Same doctor
                    </p>
                  )}
                </>
              )}
              <div className="notice">
                {action === 'cancel'
                  ? `Cancellation cut-off: ${clinic?.cancellationHours} hours. Confirm only if you want to release this appointment.`
                  : 'Your original appointment stays confirmed until the replacement is saved. A failed change will not cancel it.'}
              </div>
              <button
                className="btn primary full"
                disabled={busy || (action === 'reschedule' && !slot)}
                onClick={() => void change(action)}
              >
                {busy ? 'Saving…' : action === 'cancel' ? 'Confirm cancellation' : 'Confirm new appointment time'}
              </button>
              <button className="btn quiet full" onClick={() => setAction('')}>
                Keep original visit
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
