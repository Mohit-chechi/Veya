'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  CalendarDays,
  Search,
  X,
  Clock3,
  Inbox,
  Users,
  Check,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  api,
  Appointment,
  ClinicRequest,
  Clinic,
  Patient,
  addDays,
  localDate,
  formatDate,
  formatTime,
  label,
} from '@/api/clinic';
import { useClinic, Empty, ErrorBox, PageLoading, Status } from './provider';
import { AppointmentDetail } from './patient-pages';

export function StaffToday() {
  const { actor, clinic } = useClinic();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [requests, setRequests] = useState<ClinicRequest[]>([]);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [statusTab, setStatusTab] = useState<'all' | 'confirmed' | 'arrived' | 'in_consultation' | 'completed'>('all');

  const loadToday = useCallback(async () => {
    if (!actor?.role) return;
    try {
      const [a, r] = await Promise.all([
        ['reception', 'clinical', 'manager'].includes(actor.role)
          ? api<Appointment[]>(`/appointments?date=${localDate()}`)
          : Promise.resolve([]),
        api<ClinicRequest[]>('/requests'),
      ]);
      setAppointments(a);
      setRequests(r);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load today’s workspace');
    }
  }, [actor]);

  useEffect(() => {
    void loadToday();
  }, [loadToday]);

  async function markArrived(a: Appointment) {
    setBusyId(a.id);
    setError('');
    try {
      const updated = await api<Appointment>(`/appointments/${a.id}/change`, {
        method: 'POST',
        body: {
          action: 'status',
          key: crypto.randomUUID(),
          details: { version: a.version, confirmed: true, status: 'arrived' },
        },
      });
      setAppointments(prev => prev.map(item => (item.id === updated.id ? updated : item)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not mark patient arrived.');
    } finally {
      setBusyId('');
    }
  }

  const canSeeCalendar = ['reception', 'clinical', 'manager'].includes(actor?.role || '');
  const isNonClinical = ['reception', 'manager'].includes(actor?.role || '');
  const countByStatus = (s: string) => appointments.filter(a => a.status === s).length;
  const openRequests = requests.filter(r => !['resolved', 'completed'].includes(r.status));
  const unassignedCount = openRequests.filter(r => !r.ownerId).length;
  const waitingClinicCount = requests.filter(r => r.status === 'waiting_clinic').length;
  const filteredToday = statusTab === 'all' ? appointments : appointments.filter(a => a.status === statusTab);

  const pipeline = [
    { key: 'confirmed', label: 'Confirmed', count: countByStatus('confirmed') },
    { key: 'arrived', label: 'Arrived / Waiting', count: countByStatus('arrived') },
    { key: 'in_consultation', label: 'In consultation', count: countByStatus('in_consultation') },
    { key: 'completed', label: 'Completed', count: countByStatus('completed') },
  ];

  return (
    <div className="space-y-5">
      {/* Reference C Operational Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
            {formatDate(localDate())}
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-[-0.02em] text-[#0F172A]">
            Today at {clinic?.name || 'the clinic'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isNonClinical && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3 py-1.5 text-[11px] font-medium text-[#475569]">
              <ShieldCheck size={13} className="text-[#2563EB]" />
              Clinical intake hidden from {actor?.role}
            </span>
          )}
          {actor?.role === 'reception' && (
            <Link
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
              href="/staff/appointments/new"
            >
              <Plus size={15} /> New booking
            </Link>
          )}
        </div>
      </div>

      {error && <ErrorBox message={error} retry={() => void loadToday()} />}

      {/* 4 Reference C KPI Cards (neutral white, restrained Royal Blue + semantic status pills) */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {canSeeCalendar && (
          <Link
            href={`/staff/appointments?date=${localDate()}`}
            className="group rounded-2xl border border-[#E2E8F0] bg-white p-4 transition hover:border-[#BFDBFE]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays size={14} className="text-[#2563EB]" /> Visits today
              </span>
              <ArrowUpRight size={14} className="text-[#94A3B8] group-hover:text-[#2563EB]" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-[#0F172A]">{appointments.length}</p>
            <span className="mt-1.5 inline-flex rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8]">
              Live IST schedule
            </span>
          </Link>
        )}

        {canSeeCalendar && (
          <button
            type="button"
            onClick={() => setStatusTab('arrived')}
            className="group rounded-2xl border border-[#E2E8F0] bg-white p-4 text-left transition hover:border-[#BFDBFE]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <Users size={14} className="text-[#059669]" /> Waiting (arrived)
              </span>
              <ArrowUpRight size={14} className="text-[#94A3B8] group-hover:text-[#2563EB]" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-[#0F172A]">{countByStatus('arrived')}</p>
            <span className="mt-1.5 inline-flex rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#059669]">
              Checked in
            </span>
          </button>
        )}

        <Link
          href="/staff/requests?owner=unassigned&open=true"
          className="group rounded-2xl border border-[#E2E8F0] bg-white p-4 transition hover:border-[#BFDBFE]"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <Inbox size={14} className="text-[#2563EB]" /> Unassigned requests
            </span>
            <ArrowUpRight size={14} className="text-[#94A3B8] group-hover:text-[#2563EB]" />
          </div>
          <p className="mt-2.5 text-2xl font-bold tabular-nums text-[#0F172A]">{unassignedCount}</p>
          <span className="mt-1.5 inline-flex rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-semibold text-[#475569]">
            Role-scoped queue
          </span>
        </Link>

        <Link
          href="/staff/requests?status=waiting_clinic"
          className="group rounded-2xl border border-[#E2E8F0] bg-white p-4 transition hover:border-[#BFDBFE]"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <Clock3 size={14} className="text-[#B45309]" /> Waiting for clinic
            </span>
            <ArrowUpRight size={14} className="text-[#94A3B8] group-hover:text-[#2563EB]" />
          </div>
          <p className="mt-2.5 text-2xl font-bold tabular-nums text-[#0F172A]">{waitingClinicCount}</p>
          <span className="mt-1.5 inline-flex rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
            Needs response
          </span>
        </Link>
      </div>

      {/* Reference C Horizontal Lifecycle Pipeline Tracker */}
      {canSeeCalendar && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white px-5 py-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {pipeline.map((step, i) => (
              <div key={step.key} className="relative flex items-center gap-3">
                <span
                  className={
                    step.count > 0
                      ? 'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-xs font-bold tabular-nums text-white'
                      : 'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#CBD5E1] bg-[#F8FAFC] text-xs font-semibold tabular-nums text-[#64748B]'
                  }
                >
                  {step.count}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#0F172A]">{step.label}</p>
                  <p className="text-[11px] text-[#64748B]">Step {i + 1} of 4</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Queue + Next Actions Grid */}
      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.6fr]">
        {canSeeCalendar && (
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] p-1" role="tablist" aria-label="Filter today's visits">
                {(['all', 'confirmed', 'arrived', 'in_consultation', 'completed'] as const).map(tab => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={statusTab === tab}
                    onClick={() => setStatusTab(tab)}
                    className={
                      statusTab === tab
                        ? 'rounded-full bg-[#0F172A] px-3 py-1 text-xs font-semibold text-white'
                        : 'rounded-full px-3 py-1 text-xs font-medium text-[#475569] hover:text-[#0F172A]'
                    }
                  >
                    {tab === 'all' ? `All (${appointments.length})` : label(tab)}
                  </button>
                ))}
              </div>
              <Link className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline" href="/staff/appointments">
                Full calendar <ArrowRight size={14} />
              </Link>
            </div>
            {filteredToday.length ? (
              <AppointmentTable
                rows={filteredToday}
                onOpen={() => {}}
                links
                onArrive={actor?.role === 'reception' ? markArrived : undefined}
                busyId={busyId}
              />
            ) : (
              <Empty title="No visits in this queue">
                <p>Visits matching the selected status will appear here.</p>
              </Empty>
            )}
          </section>
        )}

        <section className={`rounded-2xl border border-[#E2E8F0] bg-white p-5 ${!canSeeCalendar ? 'xl:col-span-2' : ''}`}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A]">Next actions</h2>
            <span className="text-[11px] font-medium text-[#64748B]">Role-scoped queue</span>
          </div>
          {openRequests.slice(0, 6).map(r => (
            <Link className="queue-item" key={r.id} href={`/staff/requests/${r.id}`}>
              <span className="queue-icon">
                <Inbox size={16} />
              </span>
              <div>
                <strong>{label(r.category)}</strong>
                <p>{r.nextAction}</p>
                <span>
                  {r.reference} · {label(r.status)}
                </span>
              </div>
              <ArrowRight size={15} />
            </Link>
          ))}
          {!openRequests.length && (
            <Empty title="Nothing waiting here">
              <p>New requests assigned to your role will appear here.</p>
            </Empty>
          )}
        </section>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#475569]">
        <Check size={15} className="shrink-0 text-[#2563EB]" aria-hidden="true" />
        <span>
          Web, voice-assisted, reception, and walk-in visits share this calendar. Unconfirmed drafts never count as bookings.
        </span>
      </div>
    </div>
  );
}

export function AppointmentTable({
  rows,
  onOpen,
  links = false,
  onArrive,
  busyId = '',
}: {
  rows: Appointment[];
  onOpen: (id: string) => void;
  links?: boolean;
  onArrive?: (a: Appointment) => void;
  busyId?: string;
}) {
  const { clinic } = useClinic();

  return (
    <div className="table-scroll">
      <table className="records-table">
        <thead>
          <tr>
            <th>Time / reference</th>
            <th>Patient</th>
            <th>Doctor / visit</th>
            <th>Source</th>
            <th>Status</th>
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(a => (
            <tr key={a.id}>
              <td>
                <strong>{formatTime(a.start)}</strong>
                <small>{a.reference}</small>
              </td>
              <td>
                <strong>{a.patientName}</strong>
                <small>{formatDate(a.date, true)}</small>
              </td>
              <td>
                {clinic?.doctors.find(d => d.id === a.doctorId)?.name}
                <small>{label(a.visitType)}</small>
              </td>
              <td>
                <span className="source-label">{label(a.source)}</span>
              </td>
              <td>
                <Status value={a.status} />
              </td>
              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                {onArrive && a.status === 'confirmed' && (
                  <button
                    type="button"
                    className="btn outline small"
                    style={{ marginRight: 6 }}
                    disabled={busyId === a.id}
                    onClick={() => onArrive(a)}
                  >
                    {busyId === a.id ? 'Saving…' : 'Mark arrived'}
                  </button>
                )}
                {links ? (
                  <Link aria-label={`Open ${a.reference}`} href={`/staff/appointments/${a.id}`} className="icon-button">
                    <ArrowRight size={17} />
                  </Link>
                ) : (
                  <button aria-label={`Open ${a.reference}`} className="icon-button" onClick={() => onOpen(a.id)}>
                    <ArrowRight size={17} />
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StaffCalendar({ initialDate }: { initialDate?: string }) {
  const { actor, clinic } = useClinic();
  const [date, setDate] = useState(initialDate || localDate());
  const [view, setView] = useState<'day' | 'week' | 'list'>(
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'list' ? 'list' : 'day'
  );
  const [doctor, setDoctor] = useState(
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('doctorId') || '' : ''
  );
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('status') || '' : ''
  );
  const [rows, setRows] = useState<Appointment[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [selected, setSelected] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const incoming = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
      const q = new URLSearchParams({
        from: incoming.get('from') || date,
        to: incoming.get('to') || (view === 'week' ? addDays(date, 6) : date),
      });
      for (const k of ['source', 'visitType', 'knownAttendance', 'unknownAttendance']) {
        if (incoming.get(k)) q.set(k, incoming.get(k)!);
      }
      if (doctor) q.set('doctorId', doctor);
      if (search) q.set('search', search);
      if (status) q.set('status', status);
      setRows(await api<Appointment[]>(`/appointments?${q}`));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Calendar unavailable');
    } finally {
      setBusy(false);
    }
  }, [date, view, doctor, search, status]);

  useEffect(() => {
    void load();
    setPage(1);
  }, [load]);

  const days = view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(date, i)) : [date];
  const doctors =
    clinic?.doctors
      .filter(d => !doctor || d.id === doctor)
      .filter(d => actor?.role !== 'clinical' || d.id === actor.doctorId) || [];

  return (
    <>
      <div className="staff-page-heading">
        <div>
          <span className="eyebrow">One shared calendar</span>
          <h1>Appointments</h1>
          <p>Every visit, every booking path. Clinic time · IST.</p>
        </div>
        {actor?.role === 'reception' && (
          <Link className="btn primary" href="/staff/appointments/new">
            <Plus size={17} /> New booking / walk-in
          </Link>
        )}
      </div>

      <div className="calendar-toolbar">
        <div className="date-control">
          <button
            type="button"
            className="icon-button"
            aria-label="Previous date"
            onClick={() => setDate(addDays(date, view === 'week' ? -7 : -1))}
          >
            <ChevronLeft size={19} />
          </button>
          <input aria-label="Calendar date" type="date" value={date} onChange={e => setDate(e.target.value)} />
          <button
            type="button"
            className="icon-button"
            aria-label="Next date"
            onClick={() => setDate(addDays(date, view === 'week' ? 7 : 1))}
          >
            <ChevronRight size={19} />
          </button>
          <button type="button" className="btn quiet small" onClick={() => setDate(localDate())}>
            Today
          </button>
        </div>

        <div className="mode-switch">
          {(['day', 'week', 'list'] as const).map(v => (
            <button type="button" key={v} className={view === v ? 'selected' : ''} onClick={() => setView(v)}>
              {label(v)}
            </button>
          ))}
        </div>

        <select aria-label="Filter doctor" value={doctor} onChange={e => setDoctor(e.target.value)}>
          <option value="">All permitted doctors</option>
          {doctors.map(d => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      <div className="records-filters">
        <div className="search-input">
          <Search size={16} />
          <input
            aria-label="Search appointments"
            placeholder="Search patient or reference…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select aria-label="Filter appointment status" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {['confirmed', 'arrived', 'in_consultation', 'completed', 'cancelled', 'no_show'].map(s => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </select>
        <span>{rows.length} matching records</span>
        <button type="button" className="btn quiet small" onClick={() => void load()}>
          Refresh
        </button>
      </div>

      {error && <ErrorBox message={error} retry={() => void load()} />}

      {busy ? (
        <PageLoading />
      ) : view === 'list' ? (
        <div className="staff-card">
          <AppointmentTable rows={rows.slice((page - 1) * 20, page * 20)} onOpen={setSelected} />
          <div className="pagination">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span>
              Page {page} · {rows.length} records
            </span>
            <button type="button" disabled={page * 20 >= rows.length} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </div>
        </div>
      ) : (
        <div className="calendar-scroll">
          <div
            className={`calendar-board ${view}`}
            style={{ '--columns': view === 'week' ? 7 : doctors.length } as React.CSSProperties}
          >
            <div className="calendar-corner">IST</div>
            {(view === 'week' ? days : doctors).map((d, i) => (
              <div className="calendar-column-heading" key={typeof d === 'string' ? d : d.id}>
                <strong>{typeof d === 'string' ? formatDate(d, true) : d.name}</strong>
                <span>
                  {typeof d === 'string'
                    ? rows.filter(a => a.date === d).length
                    : rows.filter(a => a.doctorId === d.id).length}{' '}
                  visits · {i === 0 ? 'Shared calendar' : 'In person'}
                </span>
              </div>
            ))}
            <div className="calendar-times">
              {Array.from({ length: 12 }, (_, i) => (
                <span key={i}>{`${i + 8}:00`}</span>
              ))}
            </div>
            {(view === 'week' ? days : doctors).map(column => (
              <div className="calendar-column" key={typeof column === 'string' ? column : column.id}>
                {Array.from({ length: 12 }, (_, i) => (
                  <div className="hour-line" key={i} />
                ))}
                {rows
                  .filter(a => (typeof column === 'string' ? a.date === column : a.doctorId === column.id))
                  .map(a => {
                    const mins =
                      Number(
                        new Intl.DateTimeFormat('en-GB', {
                          timeZone: 'Asia/Kolkata',
                          hour: '2-digit',
                          hour12: false,
                        }).format(new Date(a.start))
                      ) *
                        60 +
                      Number(
                        new Intl.DateTimeFormat('en-GB', {
                          timeZone: 'Asia/Kolkata',
                          minute: '2-digit',
                        }).format(new Date(a.start))
                      );
                    const top = ((mins - 480) / 60) * 68;
                    return (
                      <button
                        type="button"
                        key={a.id}
                        className={`calendar-event ${a.status}`}
                        style={{
                          top,
                          height: Math.max(32, ((Date.parse(a.end) - Date.parse(a.start)) / 3600000) * 68 - 2),
                          borderLeftColor: clinic?.doctors.find(d => d.id === a.doctorId)?.color,
                        }}
                        onClick={() => setSelected(a.id)}
                      >
                        <strong>{a.patientName}</strong>
                        <span>
                          {formatTime(a.start)} · {label(a.status)}
                        </span>
                        <small>{label(a.visitType)}</small>
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="calendar-legend">
        {['confirmed', 'arrived', 'in_consultation', 'completed', 'cancelled'].map(s => (
          <Status value={s} key={s} />
        ))}
        <span>Click a visit to review its record.</span>
      </div>

      <AnimatePresence>
        {selected && (
          <motion.div
            className="drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setSelected('');
              void load();
            }}
          >
            <motion.section
              role="dialog"
              aria-modal="true"
              aria-label="Appointment details"
              className="detail-drawer"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              onClick={e => e.stopPropagation()}
            >
              <div className="drawer-top">
                <Link href={`/staff/appointments/${selected}`} className="text-link">
                  Full record <ArrowRight size={16} />
                </Link>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Close appointment details"
                  onClick={() => {
                    setSelected('');
                    void load();
                  }}
                >
                  <X size={20} />
                </button>
              </div>
              <AppointmentDetail id={selected} staffView />
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export function StaffPatients() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    void api<Patient[]>(`/patients?search=${encodeURIComponent(search)}`)
      .then(setPatients)
      .catch(e => setError(e.message));
  }, [search]);

  return (
    <>
      <div className="staff-page-heading">
        <div>
          <span className="eyebrow">Permitted records only</span>
          <h1>Patient history</h1>
          <p>Search clinic profiles and open a scoped visit timeline.</p>
        </div>
        <Users size={26} aria-hidden="true" />
      </div>

      <div className="records-filters">
        <div className="search-input">
          <Search size={17} />
          <input
            aria-label="Search patients"
            placeholder="Search name…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </div>

      {error && <ErrorBox message={error} />}

      <section className="staff-card">
        <div className="table-scroll">
          <table className="records-table">
            <thead>
              <tr>
                <th>Patient</th>
                <th>Profile ID</th>
                <th>History</th>
              </tr>
            </thead>
            <tbody>
              {patients.map(p => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.name}</strong>
                    {p.contact && <small>{p.contact}</small>}
                  </td>
                  <td className="tabular-nums">{p.id.slice(0, 12)}</td>
                  <td>
                    <Link className="text-link" href={`/staff/patients/${p.id}`}>
                      Open timeline <ArrowRight size={15} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!patients.length && (
          <Empty title="No matching patients">
            <p>Reception-created or verified patient profiles will appear here.</p>
          </Empty>
        )}
      </section>
    </>
  );
}

export function StaffSettings() {
  const { clinic, refresh } = useClinic();
  const [form, setForm] = useState<Clinic | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (clinic) setForm(structuredClone(clinic));
  }, [clinic]);

  if (!form) return <PageLoading />;

  return (
    <>
      <div className="staff-page-heading">
        <div>
          <span className="eyebrow">Clinic source of truth</span>
          <h1>Clinic settings</h1>
          <p>Published details, doctors, and the rules behind every booking.</p>
        </div>
        <SlidersHorizontal size={26} aria-hidden="true" />
      </div>

      <form
        className="settings-form"
        onSubmit={e => {
          e.preventDefault();
          setBusy(true);
          setError('');
          setSaved(false);
          void api<Clinic>('/config', { method: 'PUT', body: form })
            .then(async () => {
              await refresh();
              setSaved(true);
            })
            .catch(e => setError(e.message))
            .finally(() => setBusy(false));
        }}
      >
        <div className="staff-card settings-section">
          <h2>Clinic details</h2>
          <div className="form-grid">
            {(['name', 'tagline', 'address', 'phone', 'email', 'hoursLabel'] as const).map(k => (
              <div key={k}>
                <label htmlFor={k}>{label(k)}</label>
                <input id={k} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} />
              </div>
            ))}
          </div>
        </div>

        <div className="staff-card settings-section">
          <h2>Doctors, hours &amp; fees</h2>
          <p>Changes that conflict with confirmed visits are rejected atomically. No booking is silently removed.</p>
          {form.doctors.map((d, index) => (
            <details key={d.id} className="doctor-settings" open>
              <summary>
                {d.name} · {d.specialty}
              </summary>
              <div className="form-grid">
                {(['name', 'specialty'] as const).map(k => (
                  <div key={k}>
                    <label>
                      {label(k)}
                      <input
                        value={d[k]}
                        onChange={e =>
                          setForm({
                            ...form,
                            doctors: form.doctors.map((x, i) => (i === index ? { ...x, [k]: e.target.value } : x)),
                          })
                        }
                      />
                    </label>
                  </div>
                ))}
                {(['consultation', 'follow_up'] as const).map(t => (
                  <div key={t}>
                    <label>
                      {label(t)} fee (₹)
                      <input
                        type="number"
                        min="0"
                        value={d.fees[t]}
                        onChange={e =>
                          setForm({
                            ...form,
                            doctors: form.doctors.map((x, i) =>
                              i === index ? { ...x, fees: { ...x.fees, [t]: Number(e.target.value) } } : x
                            ),
                          })
                        }
                      />
                    </label>
                    <label>
                      Duration (minutes)
                      <input
                        type="number"
                        min="15"
                        step="15"
                        max="120"
                        value={d.durations[t]}
                        onChange={e =>
                          setForm({
                            ...form,
                            doctors: form.doctors.map((x, i) =>
                              i === index ? { ...x, durations: { ...x.durations, [t]: Number(e.target.value) } } : x
                            ),
                          })
                        }
                      />
                    </label>
                  </div>
                ))}
              </div>
              <div className="day-checkboxes">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, dayIndex) => (
                  <label key={day}>
                    <input
                      type="checkbox"
                      checked={d.days.includes(dayIndex)}
                      onChange={e =>
                        setForm({
                          ...form,
                          doctors: form.doctors.map((x, i) =>
                            i === index
                              ? {
                                  ...x,
                                  days: e.target.checked
                                    ? [...x.days, dayIndex]
                                    : x.days.filter(y => y !== dayIndex),
                                }
                              : x
                          ),
                        })
                      }
                    />
                    {day}
                  </label>
                ))}
              </div>
              <div className="hours-grid">
                {d.hours.map((h, hIndex) => (
                  <div key={hIndex}>
                    <label>
                      Opens
                      <input
                        type="time"
                        value={h.start}
                        onChange={e =>
                          setForm({
                            ...form,
                            doctors: form.doctors.map((x, i) =>
                              i === index
                                ? {
                                    ...x,
                                    hours: x.hours.map((y, j) => (j === hIndex ? { ...y, start: e.target.value } : y)),
                                  }
                                : x
                            ),
                          })
                        }
                      />
                    </label>
                    <label>
                      Closes
                      <input
                        type="time"
                        value={h.end}
                        onChange={e =>
                          setForm({
                            ...form,
                            doctors: form.doctors.map((x, i) =>
                              i === index
                                ? {
                                    ...x,
                                    hours: x.hours.map((y, j) => (j === hIndex ? { ...y, end: e.target.value } : y)),
                                  }
                                : x
                            ),
                          })
                        }
                      />
                    </label>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </div>

        <div className="staff-card settings-section">
          <h2>Booking &amp; help rules</h2>
          <div className="form-grid">
            {(['bookingWindowDays', 'cancellationHours', 'responseHours'] as const).map(k => (
              <div key={k}>
                <label>
                  {label(k)}
                  <input
                    type="number"
                    value={form[k]}
                    onChange={e => setForm({ ...form, [k]: Number(e.target.value) })}
                  />
                </label>
              </div>
            ))}
          </div>
          <label>
            Closed dates (comma-separated YYYY-MM-DD)
            <input
              value={form.holidays.join(', ')}
              onChange={e =>
                setForm({
                  ...form,
                  holidays: e.target.value
                    .split(',')
                    .map(x => x.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
          <label>
            Clinic-approved immediate-help message
            <textarea
              value={form.immediateHelp}
              onChange={e => setForm({ ...form, immediateHelp: e.target.value })}
            />
          </label>
          <p className="notice">
            Raw audio retention: off. Full transcript retention: off. Clinical intake is shared only after patient approval. Staff account provisioning is server configuration, not a public role picker.
          </p>
        </div>

        {error && <ErrorBox message={error} />}
        {saved && (
          <div className="success-box" role="status">
            <Check size={18} /> Clinic settings saved.
          </div>
        )}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save clinic settings'}
        </button>
      </form>
    </>
  );
}
