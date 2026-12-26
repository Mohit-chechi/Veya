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
  Copy,
  Download,
  Printer,
  ShieldCheck,
  SlidersHorizontal,
  RefreshCw,
  AlertTriangle,
  Activity,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  api,
  Appointment,
  ClinicRequest,
  Clinic,
  Patient,
  StaffOverview,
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
  const [date, setDate] = useState(localDate());
  const [doctorFilter, setDoctorFilter] = useState('');
  const [overview, setOverview] = useState<StaffOverview | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [requests, setRequests] = useState<ClinicRequest[]>([]);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [noShowTarget, setNoShowTarget] = useState<Appointment | null>(null);
  const [statusTab, setStatusTab] = useState<'all' | 'confirmed' | 'arrived' | 'in_consultation' | 'completed'>('all');

  const loadToday = useCallback(async () => {
    if (!actor?.role) return;
    try {
      const [ov, a, r] = await Promise.all([
        api<StaffOverview>(`/overview?date=${date}`),
        ['reception', 'clinical', 'manager'].includes(actor.role)
          ? api<Appointment[]>(`/appointments?date=${date}${doctorFilter ? `&doctorId=${encodeURIComponent(doctorFilter)}` : ''}`)
          : Promise.resolve([]),
        api<ClinicRequest[]>('/requests'),
      ]);
      setOverview(ov);
      setAppointments(a);
      setRequests(r);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load today’s workspace');
    }
  }, [actor, date, doctorFilter]);

  useEffect(() => {
    void loadToday();
  }, [loadToday]);

  async function changeVisitStatus(a: Appointment, nextStatus: 'arrived' | 'no_show') {
    setBusyId(a.id);
    setError('');
    try {
      await api<Appointment>(`/appointments/${a.id}/change`, {
        method: 'POST',
        body: {
          action: 'status',
          key: crypto.randomUUID(),
          details: { version: a.version, confirmed: true, status: nextStatus },
        },
      });
      setNoShowTarget(null);
      await loadToday();
    } catch (e) {
      setError(e instanceof Error ? e.message : `Could not update status to ${label(nextStatus)}.`);
    } finally {
      setBusyId('');
    }
  }

  const canSeeCalendar = ['reception', 'clinical', 'manager'].includes(actor?.role || '');
  const isNonClinical = ['reception', 'manager'].includes(actor?.role || '');
  const countByStatus = (s: string) => appointments.filter(a => a.status === s).length;
  const openRequests = requests.filter(r => !['resolved', 'completed'].includes(r.status));
  const unassignedCount = overview?.counts.unassignedRequests ?? openRequests.filter(r => !r.ownerId).length;
  const waitingClinicCount = overview?.counts.waitingClinic ?? requests.filter(r => r.status === 'waiting_clinic').length;
  const totalOpenBacklog = overview?.counts.totalOpenBacklog ?? openRequests.length;
  const filteredToday = statusTab === 'all' ? appointments : appointments.filter(a => a.status === statusTab);

  const pipeline = [
    { key: 'confirmed', label: 'Confirmed', count: countByStatus('confirmed') },
    { key: 'arrived', label: 'Arrived / Waiting', count: countByStatus('arrived') },
    { key: 'in_consultation', label: 'In consultation', count: countByStatus('in_consultation') },
    { key: 'completed', label: 'Completed', count: countByStatus('completed') },
  ];

  const isToday = date === localDate();
  const trendData = (overview?.sevenDayTrend ?? []).map(t => ({
    ...t,
    day: formatDate(t.date, true).split(',')[0] || t.date.slice(5),
  }));

  return (
    <div className="min-w-0 space-y-5">
      {/* Reference C Operational Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
            {formatDate(date)}{overview ? ` · Refreshed ${formatTime(overview.refreshedAt)}` : ''}
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-[-0.02em] text-[#0F172A]">
            {isToday ? `Today at ${clinic?.name || 'the clinic'}` : `Operations · ${formatDate(date, true)}`}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Dashboard date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="!mt-0 !w-auto h-9 rounded-full border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#0F172A]"
          />
          {!isToday && (
            <button type="button" className="btn quiet small" onClick={() => setDate(localDate())}>
              Today
            </button>
          )}
          <button type="button" className="btn outline small" onClick={() => void loadToday()}>
            <RefreshCw size={13} /> Refresh
          </button>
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

      {/* Real-time Action Alerts (only shown when real records trigger them) */}
      {overview && (overview.counts.arrivingNext60m > 0 || overview.counts.overdueConfirmed > 0 || overview.counts.overdueBacklog72h > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
          <AlertTriangle size={15} className="shrink-0" />
          <span className="font-semibold">Attention:</span>
          {overview.counts.arrivingNext60m > 0 && (
            <Link href={`/staff/appointments?date=${date}&status=confirmed`} className="rounded-full border border-[#FDE68A] bg-white px-2.5 py-0.5 font-semibold text-[#92400E] hover:bg-[#FEF3C7]">
              {overview.counts.arrivingNext60m} arriving next 60 min
            </Link>
          )}
          {overview.counts.overdueConfirmed > 0 && (
            <button type="button" onClick={() => setStatusTab('confirmed')} className="rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-0.5 font-semibold text-[#B91C1C]">
              {overview.counts.overdueConfirmed} past-slot confirmed (check in or no-show)
            </button>
          )}
          {overview.counts.overdueBacklog72h > 0 && (
            <Link href="/staff/requests?open=true&age=over_72_hours" className="rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-0.5 font-semibold text-[#B91C1C]">
              {overview.counts.overdueBacklog72h} open request{overview.counts.overdueBacklog72h === 1 ? '' : 's'} &gt;72h old
            </Link>
          )}
        </div>
      )}

      {/* 4 Reference C KPI Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {canSeeCalendar && (
          <Link
            href={`/staff/appointments?date=${date}`}
            className="group rounded-2xl border border-[#E2E8F0] bg-white p-4 transition hover:border-[#BFDBFE]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays size={14} className="text-[#2563EB]" /> Visits {isToday ? 'today' : 'selected'}
              </span>
              <ArrowUpRight size={14} className="text-[#94A3B8] group-hover:text-[#2563EB]" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-[#0F172A]">{appointments.length}</p>
            <span className="mt-1.5 inline-flex rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8]">
              {overview && overview.counts.arrivingNext60m > 0
                ? `${overview.counts.arrivingNext60m} arriving next 60m`
                : 'Live IST schedule'}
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
              Checked in · {countByStatus('in_consultation')} in room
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
            {totalOpenBacklog} total open backlog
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
        <div className="rounded-2xl border border-[#E2E8F0] bg-white px-4 py-4 sm:px-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {pipeline.map((step, i) => (
              <div key={step.key} className="flex min-w-0 items-center gap-3">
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
                  <p className="text-xs font-semibold text-[#0F172A]">{step.label}</p>
                  <p className="text-[11px] text-[#64748B]">Step {i + 1} of 4</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Queue + Next Actions Grid */}
      <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[1.4fr_0.6fr]">
        {canSeeCalendar && (
          <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-[#E2E8F0] bg-[#F8FAFC] p-1" role="tablist" aria-label="Filter today's visits">
                {(['all', 'confirmed', 'arrived', 'in_consultation', 'completed'] as const).map(tab => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={statusTab === tab}
                    onClick={() => setStatusTab(tab)}
                    className={
                      statusTab === tab
                        ? 'whitespace-nowrap rounded-full bg-[#0F172A] px-3 py-1 text-xs font-semibold text-white'
                        : 'whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium text-[#475569] hover:text-[#0F172A]'
                    }
                  >
                    {tab === 'all' ? `All (${appointments.length})` : label(tab)}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {actor?.role !== 'clinical' && (
                  <select
                    aria-label="Filter visits by doctor"
                    value={doctorFilter}
                    onChange={e => setDoctorFilter(e.target.value)}
                    className="!mt-0 !w-auto h-8 rounded-full border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#334155]"
                  >
                    <option value="">All doctors</option>
                    {clinic?.doctors.map(d => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                )}
                <Link className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#2563EB] hover:underline" href={`/staff/appointments?date=${date}`}>
                  Full calendar <ArrowRight size={14} />
                </Link>
              </div>
            </div>
            {filteredToday.length ? (
              <AppointmentTable
                rows={filteredToday}
                onOpen={() => {}}
                links
                onArrive={actor?.role === 'reception' ? a => void changeVisitStatus(a, 'arrived') : undefined}
                onNoShow={actor?.role === 'reception' ? a => setNoShowTarget(a) : undefined}
                busyId={busyId}
              />
            ) : (
              <Empty title="No visits in this queue">
                <p>Visits matching the selected date, doctor, and status will appear here.</p>
              </Empty>
            )}
          </section>
        )}

        <section className={`min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 ${!canSeeCalendar ? 'xl:col-span-2' : ''}`}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A]">Next actions</h2>
            <span className="text-[11px] font-medium text-[#64748B]">Role-scoped queue</span>
          </div>
          {openRequests.slice(0, 6).map(r => (
            <Link className="queue-item" key={r.id} href={`/staff/requests/${r.id}`}>
              <span className="queue-icon">
                <Inbox size={16} />
              </span>
              <div className="min-w-0">
                <strong>{label(r.category)}</strong>
                <p>{r.nextAction}</p>
                <span className="inline-flex flex-wrap items-center gap-x-1">
                  <span>{r.reference}</span>
                  <span>·</span>
                  <span className="whitespace-nowrap">{label(r.status)}</span>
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

      {/* Operational Insights Row: 7-day Real Trend + Doctor Workload + Recent Activity */}
      {overview && (
        <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-2">
          {trendData.length > 0 && (
            <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">7-day clinic volume</h2>
                  <p className="text-xs text-[#64748B]">Confirmed appointments &amp; requests · real ledger counts</p>
                </div>
                {actor?.role === 'manager' && (
                  <Link href="/staff/analytics" className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap">
                    Full analytics →
                  </Link>
                )}
              </div>
              <div style={{ width: '100%', height: 210, minWidth: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="day" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#CBD5E1',
                        borderRadius: 10,
                        fontSize: 12,
                        color: '#0F172A',
                      }}
                    />
                    <Bar dataKey="appointments" name="Appointments" fill="#2563EB" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="requests" name="Requests" fill="#93C5FD" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {overview.doctorWorkload.length > 0 && (
            <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">Doctor availability &amp; workload</h2>
                  <p className="text-xs text-[#64748B]">{formatDate(date, true)} · live IST shift schedule</p>
                </div>
                {actor?.role === 'manager' && (
                  <Link href="/staff/team" className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap">
                    Staff &amp; team →
                  </Link>
                )}
              </div>
              <div className="space-y-2.5">
                {overview.doctorWorkload.map(d => (
                  <Link
                    key={d.doctorId}
                    href={`/staff/appointments?date=${date}&doctorId=${encodeURIComponent(d.doctorId)}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF]/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white"
                        style={{ background: d.color || '#2563EB' }}
                      >
                        {d.initials}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#0F172A]">{d.name}</p>
                        <p className="truncate text-[11px] text-[#64748B]">{d.hoursLabel}</p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-xs font-bold text-[#0F172A]">{d.totalVisits} visit{d.totalVisits === 1 ? '' : 's'}</p>
                      <span
                        className={
                          d.workingToday
                            ? 'text-[10px] font-semibold text-[#059669]'
                            : 'text-[10px] font-medium text-[#64748B]'
                        }
                      >
                        {d.workingToday ? `${d.arrived} waiting` : d.active ? 'Day off' : 'Inactive'}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section className={`min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-5 ${trendData.length > 0 && overview.doctorWorkload.length > 0 ? 'lg:col-span-2' : ''}`}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#0F172A]">
                <Activity size={15} className="text-[#2563EB]" /> Recent activity
              </h2>
              <span className="text-[11px] text-[#64748B]">
                {actor?.role === 'manager' ? 'Permitted audit events' : 'Latest queue updates'}
              </span>
            </div>
            {overview.recentActivity.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {overview.recentActivity.slice(0, 8).map(ev => (
                  <div key={ev.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <strong className="block truncate text-[#0F172A]">{label(ev.type)}</strong>
                      <span className="block truncate text-[11px] text-[#64748B]">
                        {ev.category ? `${label(ev.category)} · ` : ''}{ev.reason ? ev.reason.replaceAll('_', ' ') : ev.recordId ? ev.recordId.slice(0, 14) : 'Clinic event'}
                      </span>
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-[#64748B]">
                      {formatTime(ev.at)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">No recent activity events recorded yet.</p>
            )}
          </section>
        </div>
      )}

      <div className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#475569]">
        <Check size={15} className="shrink-0 text-[#2563EB]" aria-hidden="true" />
        <span>
          Web, voice-assisted, reception, and walk-in visits share this calendar. Unconfirmed drafts never count as bookings.
        </span>
      </div>

      {/* Explicit Confirmation Modal for Terminal No-Show */}
      {noShowTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm mark no-show"
          onClick={() => setNoShowTarget(null)}
        >
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">Mark visit as no-show?</h2>
            <p className="text-sm text-[#475569]">
              <strong>{noShowTarget.patientName}</strong> ({noShowTarget.reference}, {formatTime(noShowTarget.start)}) will be marked terminal <strong>No-show</strong>. Only use this after the slot has ended.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn outline small" onClick={() => setNoShowTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn primary small"
                disabled={busyId === noShowTarget.id}
                onClick={() => void changeVisitStatus(noShowTarget, 'no_show')}
              >
                {busyId === noShowTarget.id ? 'Saving…' : 'Confirm no-show'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppointmentTable({
  rows,
  onOpen,
  links = false,
  onArrive,
  onNoShow,
  busyId = '',
}: {
  rows: Appointment[];
  onOpen: (id: string) => void;
  links?: boolean;
  onArrive?: (a: Appointment) => void;
  onNoShow?: (a: Appointment) => void;
  busyId?: string;
}) {
  const { clinic } = useClinic();
  const nowMs = Date.now();

  return (
    <>
      {/* Mobile stacked appointment cards (< 640px) — zero horizontal scrolling on phones */}
      <div className="space-y-2.5 sm:hidden">
        {rows.map(a => {
          const canMarkNoShow = Boolean(onNoShow && a.status === 'confirmed' && Date.parse(a.end) < nowMs);
          const docName = clinic?.doctors.find(d => d.id === a.doctorId)?.name;
          return (
            <div key={a.id} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0F172A]">{a.patientName}</p>
                  <p className="text-xs tabular-nums text-[#64748B]">
                    {formatTime(a.start)} · {formatDate(a.date, true)} · <span className="font-mono">{a.reference}</span>
                  </p>
                </div>
                <Status value={a.status} />
              </div>
              <p className="mt-2 text-xs text-[#475569]">
                {docName} · {label(a.visitType)} · {label(a.source)}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {onArrive && a.status === 'confirmed' && (
                  <button
                    type="button"
                    className="btn outline small"
                    disabled={busyId === a.id}
                    onClick={() => onArrive(a)}
                  >
                    {busyId === a.id ? 'Saving…' : 'Mark arrived'}
                  </button>
                )}
                {canMarkNoShow && (
                  <button
                    type="button"
                    className="btn quiet small"
                    disabled={busyId === a.id}
                    onClick={() => onNoShow?.(a)}
                  >
                    No-show
                  </button>
                )}
                {links ? (
                  <Link href={`/staff/appointments/${a.id}`} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB]">
                    Open <ArrowRight size={14} />
                  </Link>
                ) : (
                  <button type="button" onClick={() => onOpen(a.id)} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB]">
                    Open <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop / tablet table (>= 640px) */}
      <div className="table-scroll hidden w-full max-w-full overflow-x-auto sm:block">
        <table className="records-table min-w-[560px]">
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
            {rows.map(a => {
              const canMarkNoShow = Boolean(onNoShow && a.status === 'confirmed' && Date.parse(a.end) < nowMs);
              return (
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
                  {canMarkNoShow && (
                    <button
                      type="button"
                      className="btn quiet small"
                      style={{ marginRight: 6 }}
                      disabled={busyId === a.id}
                      onClick={() => onNoShow?.(a)}
                    >
                      No-show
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
              );
            })}
          </tbody>
        </table>
      </div>
    </>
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
  const [nowMinutes, setNowMinutes] = useState<number>(() => istMinutesNow());

  useEffect(() => {
    const id = window.setInterval(() => setNowMinutes(istMinutesNow()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  function exportCsv() {
    const escape = (value: unknown) => {
      const s = String(value ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
    };
    const header = ['Reference', 'Date', 'Start (IST)', 'End (IST)', 'Patient', 'Doctor', 'Visit type', 'Source', 'Status'];
    const lines = [
      header.join(','),
      ...rows.map(a =>
        [
          a.reference,
          a.date,
          formatTime(a.start),
          formatTime(a.end),
          a.patientName,
          clinic?.doctors.find(d => d.id === a.doctorId)?.name || a.doctorId,
          label(a.visitType),
          label(a.source),
          label(a.status),
        ]
          .map(escape)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `veya-appointments-${date}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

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
        <span>{rows.length} matching {rows.length === 1 ? 'record' : 'records'}</span>
        {view === 'list' && rows.length > 0 && (
          <button type="button" className="btn outline small" onClick={exportCsv}>
            <Download size={14} /> Export CSV
          </button>
        )}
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
            {(view === 'week' ? days : doctors).map(d => {
              const visitCount = typeof d === 'string'
                ? rows.filter(a => a.date === d).length
                : rows.filter(a => a.doctorId === d.id).length;
              return (
              <div className="calendar-column-heading" key={typeof d === 'string' ? d : d.id}>
                <strong>{typeof d === 'string' ? formatDate(d, true) : d.name}</strong>
                <span>
                  {visitCount} {visitCount === 1 ? 'visit' : 'visits'} · {typeof d === 'string' ? 'IST schedule' : 'In person'}
                </span>
              </div>
              );
            })}
            <div className="calendar-times">
              {Array.from({ length: 12 }, (_, i) => (
                <span key={i}>{`${i + 8}:00`}</span>
              ))}
            </div>
            {(view === 'week' ? days : doctors).map(column => {
              const colDoctor = typeof column === 'string' ? null : column;
              const colDate = typeof column === 'string' ? column : date;
              const isToday = colDate === localDate();
              const showNowLine = isToday && nowMinutes >= 480 && nowMinutes <= 1200;
              const nowTop = ((nowMinutes - 480) / 60) * 68;
              const dayOfWeek = new Date(`${colDate}T12:00:00Z`).getUTCDay();
              const docWorksToday = colDoctor ? colDoctor.days.includes(dayOfWeek) && !clinic?.holidays.includes(colDate) : true;
              const toMins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
              const closedRanges: Array<{ start: number; end: number }> = [];
              if (colDoctor) {
                if (!docWorksToday) {
                  closedRanges.push({ start: 480, end: 1200 });
                } else {
                  let cursor = 480;
                  for (const h of [...colDoctor.hours].sort((a, b) => a.start.localeCompare(b.start))) {
                    const hs = Math.max(480, toMins(h.start));
                    const he = Math.min(1200, toMins(h.end));
                    if (hs > cursor) closedRanges.push({ start: cursor, end: hs });
                    cursor = Math.max(cursor, he);
                  }
                  if (cursor < 1200) closedRanges.push({ start: cursor, end: 1200 });
                }
              }
              return (
              <div className="calendar-column" key={typeof column === 'string' ? column : column.id}>
                {Array.from({ length: 12 }, (_, i) => (
                  actor?.role === 'reception' ? (
                    <Link
                      key={i}
                      href={`/staff/appointments/new?date=${encodeURIComponent(colDate)}${colDoctor ? `&doctorId=${encodeURIComponent(colDoctor.id)}` : ''}`}
                      className="hour-line block hover:bg-[#EFF6FF]/60 transition-colors"
                      aria-label={`New booking on ${formatDate(colDate, true)}${colDoctor ? ` with ${colDoctor.name}` : ''}`}
                    />
                  ) : (
                    <div className="hour-line" key={i} />
                  )
                ))}
                {closedRanges.map((r, idx) => (
                  <div
                    key={`closed-${idx}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bg-[#F1F5F9]/80 border-y border-[#E2E8F0]"
                    style={{
                      top: ((r.start - 480) / 60) * 68,
                      height: ((r.end - r.start) / 60) * 68,
                      backgroundImage: 'repeating-linear-gradient(-45deg, transparent, transparent 6px, rgba(148,163,184,0.16) 6px, rgba(148,163,184,0.16) 7px)',
                    }}
                  />
                ))}
                {showNowLine && (
                  <div
                    aria-label="Current time IST"
                    className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
                    style={{ top: nowTop }}
                  >
                    <span className="h-2 w-2 -ml-1 rounded-full bg-[#2563EB]" />
                    <span className="h-[2px] flex-1 bg-[#2563EB]" />
                  </div>
                )}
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
                    const durationMs = Date.parse(a.end) - Date.parse(a.start);
                    const compact = durationMs <= 35 * 60_000;
                    const top = ((mins - 480) / 60) * 68;
                    return (
                      <button
                        type="button"
                        key={a.id}
                        className={`calendar-event ${a.status}${compact ? ' compact' : ''}`}
                        style={{
                          top,
                          height: Math.max(32, (durationMs / 3600000) * 68 - 2),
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
              );
            })}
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
  const { actor } = useClinic();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'visits' | 'recent'>('name');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    setBusy(true);
    void api<Patient[]>(`/patients?search=${encodeURIComponent(search)}`)
      .then(setPatients)
      .catch(e => setError(e.message))
      .finally(() => setBusy(false));
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [search, sortBy]);

  const sorted = [...patients].sort((a, b) => {
    if (sortBy === 'visits') return (b.visitCount ?? 0) - (a.visitCount ?? 0) || a.name.localeCompare(b.name);
    if (sortBy === 'recent') return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
    return a.name.localeCompare(b.name);
  });
  const pageSize = 15;
  const pageRows = sorted.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-4">
      <div className="staff-page-heading">
        <div>
          <span className="eyebrow">Permitted records only</span>
          <h1>Patient history</h1>
          <p>Search clinic profiles, visit counts, open requests, and scoped timelines.</p>
        </div>
        <Users size={26} aria-hidden="true" />
      </div>

      <div className="records-filters">
        <div className="search-input">
          <Search size={17} />
          <input
            aria-label="Search patients"
            placeholder={actor?.role === 'reception' ? 'Search name, email, or ID…' : 'Search name or ID…'}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select aria-label="Sort patients" value={sortBy} onChange={e => setSortBy(e.target.value as 'name' | 'visits' | 'recent')}>
          <option value="name">Sort: Name (A–Z)</option>
          <option value="visits">Sort: Most visits</option>
          <option value="recent">Sort: Newest profile</option>
        </select>
        <span>{sorted.length} {sorted.length === 1 ? 'patient' : 'patients'}</span>
      </div>

      {error && <ErrorBox message={error} />}

      <section className="staff-card">
        {busy ? (
          <PageLoading />
        ) : (
          <div className="table-scroll overflow-x-auto">
            <table className="records-table min-w-[620px]">
              <thead>
                <tr>
                  <th>Patient</th>
                  {actor?.role !== 'records' && <th>Visits</th>}
                  {actor?.role !== 'records' && <th>Next / last visit</th>}
                  <th>Open requests</th>
                  <th>History</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map(p => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.name}</strong>
                      <small>{p.contact || `ID ${p.id.slice(0, 12)}`}</small>
                    </td>
                    {actor?.role !== 'records' && (
                      <td className="tabular-nums">{p.visitCount ?? 0}</td>
                    )}
                    {actor?.role !== 'records' && (
                      <td className="tabular-nums text-xs">
                        {p.nextVisitDate ? (
                          <span className="font-medium text-[#1D4ED8]">Next: {formatDate(p.nextVisitDate, true)}</span>
                        ) : p.lastVisitDate ? (
                          <span className="text-[#475569]">Last: {formatDate(p.lastVisitDate, true)}</span>
                        ) : (
                          <span className="text-[#94A3B8]">No visits yet</span>
                        )}
                      </td>
                    )}
                    <td className="tabular-nums">
                      {(p.openRequestsCount ?? 0) > 0 ? (
                        <span className="rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
                          {p.openRequestsCount} open
                        </span>
                      ) : (
                        <span className="text-xs text-[#94A3B8]">0</span>
                      )}
                    </td>
                    <td>
                      <Link className="text-link whitespace-nowrap" href={`/staff/patients/${p.id}`}>
                        Open timeline <ArrowRight size={15} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!busy && !sorted.length && (
          <Empty title="No matching patients">
            <p>Reception-created or verified patient profiles will appear here.</p>
          </Empty>
        )}
        {sorted.length > pageSize && (
          <div className="pagination">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span>
              Page {page} · {sorted.length} patients
            </span>
            <button type="button" disabled={page * pageSize >= sorted.length} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

const CLINIC_FIELD_LABELS: Record<'name' | 'tagline' | 'address' | 'phone' | 'email' | 'hoursLabel', string> = {
  name: 'Clinic name',
  tagline: 'Tagline',
  address: 'Address',
  phone: 'Reception phone',
  email: 'Public email',
  hoursLabel: 'Operating hours summary',
};
const RULE_FIELD_LABELS: Record<'bookingWindowDays' | 'cancellationHours' | 'responseHours', string> = {
  bookingWindowDays: 'Advance booking window (days)',
  cancellationHours: 'Self-service change cutoff (hours)',
  responseHours: 'Target support response (hours)',
};

export function StaffSettings() {
  const { clinic, refresh } = useClinic();
  const [form, setForm] = useState<Clinic | null>(null);
  const [initialJson, setInitialJson] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [tab, setTab] = useState<'settings' | 'poster'>('settings');
  const [copiedUrl, setCopiedUrl] = useState('');
  const [newHoliday, setNewHoliday] = useState('');

  useEffect(() => {
    if (clinic) {
      const cloned = structuredClone(clinic);
      setForm(cloned);
      setInitialJson(JSON.stringify(cloned));
    }
  }, [clinic]);

  if (!form) return <PageLoading />;

  const dirty = initialJson !== '' && JSON.stringify(form) !== initialJson;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const bookingUrl = `${origin}/book`;
  const assistantUrl = `${origin}/assistant`;

  function copyLink(url: string) {
    void navigator.clipboard?.writeText(url).then(() => {
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(prev => (prev === url ? '' : prev)), 2000);
    });
  }

  function addDoctor() {
    if (!form) return;
    const slug = `dr-new-${Date.now().toString(36).slice(-4)}`;
    setForm({
      ...form,
      doctors: [
        ...form.doctors,
        {
          id: slug,
          name: 'New doctor',
          initials: 'ND',
          specialty: 'Family medicine',
          qualifications: 'MBBS',
          bio: 'Add a short clinic-approved introduction before publishing.',
          experience: 5,
          languages: ['English', 'Hindi'],
          color: '#2563EB',
          fees: { consultation: 700, follow_up: 450 },
          durations: { consultation: 30, follow_up: 15 },
          days: [1, 2, 3, 4, 5],
          hours: [{ start: '09:00', end: '13:00' }],
          active: true,
        },
      ],
    });
    setSaved(false);
  }

  return (
    <>
      <div className="staff-page-heading print:hidden">
        <div>
          <span className="eyebrow">Clinic source of truth</span>
          <h1>Clinic settings</h1>
          <p>Published details, doctors, and the rules behind every booking.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] p-1" role="tablist" aria-label="Settings sections">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'settings'}
              onClick={() => setTab('settings')}
              className={tab === 'settings' ? 'rounded-full bg-[#0F172A] px-3 py-1 text-xs font-semibold text-white' : 'rounded-full px-3 py-1 text-xs font-medium text-[#475569]'}
            >
              Configuration
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'poster'}
              onClick={() => setTab('poster')}
              className={tab === 'poster' ? 'rounded-full bg-[#0F172A] px-3 py-1 text-xs font-semibold text-white' : 'rounded-full px-3 py-1 text-xs font-medium text-[#475569]'}
            >
              Printable desk card
            </button>
          </div>
          <SlidersHorizontal size={22} aria-hidden="true" className="text-[#64748B]" />
        </div>
      </div>

      {tab === 'poster' ? (
        <section className="mx-auto max-w-2xl space-y-5 rounded-3xl border border-[#E2E8F0] bg-white p-8 print:border-0 print:shadow-none">
          <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] pb-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2563EB]">Veya Reception Desk Card</p>
              <h2 className="mt-1 font-display text-3xl font-bold text-[#0F172A]">{form.name}</h2>
              <p className="mt-1 text-sm text-[#475569]">{form.tagline}</p>
            </div>
            <button type="button" className="btn outline small print:hidden" onClick={() => window.print()}>
              <Printer size={15} /> Print A4 card
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { title: 'Book online (no voice)', url: bookingUrl, desc: 'Pick a listed doctor, date, and available IST slot directly.' },
              { title: 'Talk to Veya (voice / Hinglish)', url: assistantUrl, desc: 'Hands-free appointment booking. Raw audio is never saved.' },
            ].map(item => (
              <div key={item.url} className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#2563EB]">{item.title}</p>
                <p className="mt-1 text-xs text-[#475569]">{item.desc}</p>
                <p className="mt-3 break-all rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-xs text-[#0F172A]">
                  {item.url}
                </p>
                <button type="button" className="btn quiet small mt-2 print:hidden" onClick={() => copyLink(item.url)}>
                  <Copy size={13} /> {copiedUrl === item.url ? 'Copied link' : 'Copy URL'}
                </button>
              </div>
            ))}
          </div>

          <div className="grid gap-3 rounded-2xl border border-[#E2E8F0] p-4 text-sm text-[#334155] sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase text-[#64748B]">Hours</p>
              <p className="mt-1">{form.hoursLabel}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-[#64748B]">Reception</p>
              <p className="mt-1 font-medium text-[#0F172A]">{form.phone}</p>
              <p className="text-xs text-[#64748B]">{form.address}</p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#991B1B]">
            <strong className="font-semibold">Emergency notice:</strong> For urgent symptoms, severe pain, or breathing trouble, call <strong>112</strong> immediately rather than booking online.
          </div>

          <p className="text-[11px] text-[#64748B]">
            {form.demo ? 'Demo clinic configuration — replace contact details and attach a clinic-owned QR image before placing at a live reception desk.' : 'Attach a verified clinic QR code linking to the URLs above when printing for reception.'}
          </p>
        </section>
      ) : (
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
                <label htmlFor={k}>{CLINIC_FIELD_LABELS[k]}</label>
                <input id={k} value={form[k]} onChange={e => { setForm({ ...form, [k]: e.target.value }); setSaved(false); }} />
              </div>
            ))}
          </div>
        </div>

        <div className="staff-card settings-section">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2>Doctors, hours &amp; fees</h2>
              <p>Changes that conflict with confirmed visits are rejected atomically. No booking is silently removed.</p>
            </div>
            <button type="button" className="btn outline small" onClick={addDoctor}>
              <UserPlus size={14} /> Add doctor
            </button>
          </div>
          {form.doctors.map((d, index) => (
            <details key={d.id} className="doctor-settings" open={index === 0 || !d.active}>
              <summary className="flex items-center justify-between gap-2">
                <span>{d.name} · {d.specialty}</span>
                <span className={d.active ? 'rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#059669]' : 'rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-[#64748B]'}>
                  {d.active ? 'Active' : 'Inactive'}
                </span>
              </summary>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
                <label className="check-label !m-0">
                  <input
                    type="checkbox"
                    checked={d.active}
                    onChange={e =>
                      setForm({
                        ...form,
                        doctors: form.doctors.map((x, i) => (i === index ? { ...x, active: e.target.checked } : x)),
                      })
                    }
                  />
                  Available for booking (deactivating is rejected if future visits exist)
                </label>
                <span className="font-mono text-[11px] text-[#64748B]">ID: {d.id}</span>
              </div>
              <div className="form-grid">
                {(['name', 'specialty', 'qualifications'] as const).map(k => (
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
                <div>
                  <label>
                    Experience (years)
                    <input
                      type="number"
                      min="0"
                      max="80"
                      value={d.experience}
                      onChange={e =>
                        setForm({
                          ...form,
                          doctors: form.doctors.map((x, i) => (i === index ? { ...x, experience: Number(e.target.value) } : x)),
                        })
                      }
                    />
                  </label>
                </div>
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
                  {RULE_FIELD_LABELS[k]}
                  <input
                    type="number"
                    value={form[k]}
                    onChange={e => setForm({ ...form, [k]: Number(e.target.value) })}
                  />
                </label>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <label htmlFor="add-holiday-date">Closed dates / clinic holidays</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="add-holiday-date"
                type="date"
                value={newHoliday}
                onChange={e => setNewHoliday(e.target.value)}
                className="w-auto"
              />
              <button
                type="button"
                className="btn outline small"
                disabled={!newHoliday || form.holidays.includes(newHoliday)}
                onClick={() => {
                  if (!newHoliday) return;
                  setForm({ ...form, holidays: [...form.holidays, newHoliday].sort() });
                  setNewHoliday('');
                  setSaved(false);
                }}
              >
                <Plus size={14} /> Add closed date
              </button>
            </div>
            {form.holidays.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {form.holidays.map(h => (
                  <span key={h} className="inline-flex items-center gap-1.5 rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs text-[#0F172A]">
                    {h}
                    <button
                      type="button"
                      aria-label={`Remove holiday ${h}`}
                      onClick={() => setForm({ ...form, holidays: form.holidays.filter(x => x !== h) })}
                      className="text-[#64748B] hover:text-[#B91C1C]"
                    >
                      <Trash2 size={12} />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">No closed dates configured.</p>
            )}
          </div>
          <label>
            Clinic-approved immediate-help message
            <textarea
              value={form.immediateHelp}
              onChange={e => setForm({ ...form, immediateHelp: e.target.value })}
            />
          </label>
          <p className="notice">
            Raw audio retention: off. Full transcript retention: off. Clinical intake is shared only after patient approval. Manage staff accounts in{' '}
            <Link href="/staff/team" className="font-semibold text-[#2563EB] hover:underline">
              Staff &amp; team
            </Link>.
          </p>
        </div>

        {error && <ErrorBox message={error} />}
        {saved && (
          <div className="success-box" role="status">
            <Check size={18} /> Clinic settings saved.
          </div>
        )}
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
          <span className="text-xs font-medium text-[#475569]">
            {dirty ? 'Unsaved changes — save to update the live booking calendar.' : 'All settings match the live clinic configuration.'}
          </span>
          <button className="btn primary small" disabled={busy || !dirty}>
            {busy ? 'Saving…' : 'Save clinic settings'}
          </button>
        </div>
      </form>
      )}
    </>
  );
}

function istMinutesNow(): number {
  const now = new Date();
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(now));
  const m = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', minute: '2-digit' }).format(now));
  return h * 60 + m;
}
