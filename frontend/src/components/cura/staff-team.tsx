'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  api,
  formatDate,
  formatTime,
  label,
  type Role,
  type StaffAccountSummary,
  type StaffDirectoryResponse,
} from '@/api/clinic';
import { Empty, ErrorBox, PageLoading, useClinic } from './provider';

const ROLES: Role[] = ['reception', 'clinical', 'billing', 'records', 'manager'];

function roleBadgeStyle(role: Role) {
  if (role === 'manager') return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
  if (role === 'clinical') return 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]';
  if (role === 'billing') return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
  return 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]';
}

function sourceLabel(source: StaffAccountSummary['source']) {
  if (source === 'managed') return 'Managed DB';
  if (source === 'env') return 'Server env';
  return 'Demo';
}

export function StaffTeamPage() {
  const { actor, clinic } = useClinic();
  const [data, setData] = useState<StaffDirectoryResponse | null>(null);
  const [tab, setTab] = useState<'directory' | 'doctors'>('directory');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'role' | 'status'>('role');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Profile drawer state
  const [selectedId, setSelectedId] = useState('');
  const [profile, setProfile] = useState<{
    account: StaffAccountSummary;
    workloadToday?: StaffDirectoryResponse['doctors'][number];
    recentActivity: { id: string; type: string; at: string; recordId?: string; reason?: string }[];
  } | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);

  // Add / Edit / Status dialogs
  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StaffAccountSummary | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<StaffAccountSummary | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [roleInput, setRoleInput] = useState<Role>('reception');
  const [doctorInput, setDoctorInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  const load = useCallback(async () => {
    if (actor?.role !== 'manager') return;
    setBusy(true);
    try {
      const res = await api<StaffDirectoryResponse>('/staff');
      setData(res);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load staff directory.');
    } finally {
      setBusy(false);
    }
  }, [actor]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedId) {
      setProfile(null);
      return;
    }
    setProfileBusy(true);
    void api<NonNullable<typeof profile>>(`/staff/${encodeURIComponent(selectedId)}`)
      .then(setProfile)
      .catch(e => setError(e instanceof Error ? e.message : 'Could not load staff profile.'))
      .finally(() => setProfileBusy(false));
  }, [selectedId]);

  const filtered = useMemo(() => {
    const list = (data?.accounts ?? []).filter(acc => {
      if (roleFilter && acc.role !== roleFilter) return false;
      if (statusFilter && acc.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!`${acc.name} ${acc.email} ${acc.role}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'status') return a.status.localeCompare(b.status) || a.name.localeCompare(b.name);
      return a.role.localeCompare(b.role) || a.name.localeCompare(b.name);
    });
  }, [data, search, roleFilter, statusFilter, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [search, roleFilter, statusFilter, sortBy]);

  if (actor?.role !== 'manager') {
    return (
      <ErrorBox message="Staff directory and account management are restricted to clinic managers." />
    );
  }

  const activeDoctors = clinic?.doctors.filter(d => d.active) ?? [];
  const pageSize = 10;
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);

  function openAdd() {
    setFormError('');
    setNameInput('');
    setEmailInput('');
    setRoleInput('reception');
    setDoctorInput(activeDoctors[0]?.id || '');
    setPasswordInput('');
    setAddOpen(true);
  }

  function openEdit(acc: StaffAccountSummary) {
    setFormError('');
    setNameInput(acc.name);
    setEmailInput(acc.email);
    setRoleInput(acc.role);
    setDoctorInput(acc.doctorId || activeDoctors[0]?.id || '');
    setPasswordInput('');
    setEditTarget(acc);
  }

  async function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    setFormBusy(true);
    setFormError('');
    try {
      await api<StaffAccountSummary>('/staff', {
        method: 'POST',
        body: {
          name: nameInput.trim(),
          email: emailInput.trim(),
          role: roleInput,
          ...(roleInput === 'clinical' ? { doctorId: doctorInput } : {}),
          password: passwordInput,
        },
      });
      setAddOpen(false);
      setNotice(`Staff account created for ${emailInput.trim()}. Password was hashed server-side and is never shown again.`);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create staff account.');
    } finally {
      setFormBusy(false);
    }
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setFormBusy(true);
    setFormError('');
    try {
      await api<StaffAccountSummary>(`/staff/${encodeURIComponent(editTarget.id)}`, {
        method: 'PATCH',
        body: {
          name: nameInput.trim(),
          role: roleInput,
          doctorId: roleInput === 'clinical' ? doctorInput : null,
          ...(passwordInput ? { password: passwordInput } : {}),
        },
      });
      const updatedId = editTarget.id;
      setEditTarget(null);
      setNotice(`Updated staff profile for ${nameInput.trim()}.`);
      await load();
      if (selectedId === updatedId) {
        const refreshed = await api<NonNullable<typeof profile>>(`/staff/${encodeURIComponent(updatedId)}`);
        setProfile(refreshed);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not update staff account.');
    } finally {
      setFormBusy(false);
    }
  }

  async function toggleStatus(target: StaffAccountSummary) {
    const nextStatus = target.status === 'active' ? 'inactive' : 'active';
    setFormBusy(true);
    setError('');
    try {
      await api<StaffAccountSummary>(`/staff/${encodeURIComponent(target.id)}/status`, {
        method: 'POST',
        body: { status: nextStatus },
      });
      setConfirmToggle(null);
      setNotice(`${target.name} is now ${nextStatus}.`);
      await load();
      if (selectedId === target.id) {
        const refreshed = await api<NonNullable<typeof profile>>(`/staff/${encodeURIComponent(target.id)}`);
        setProfile(refreshed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change account status.');
      setConfirmToggle(null);
    } finally {
      setFormBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
            Manager workspace · RBAC &amp; availability
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-[-0.02em] text-[#0F172A]">
            Staff &amp; team directory
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Live accounts, role permissions, doctor duty status, and audit trail.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/staff/settings" className="btn outline small">
            Manage doctors &amp; hours
          </Link>
          <button type="button" className="btn primary small" onClick={openAdd}>
            <Plus size={15} /> Add staff account
          </button>
        </div>
      </div>

      {notice && (
        <div className="success-box" role="status">
          <CheckCircle2 size={17} />
          <span>{notice}</span>
          <button type="button" className="ml-auto text-xs underline" onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}
      {error && <ErrorBox message={error} retry={() => void load()} />}

      {/* Stats Overview */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Total staff accounts</span>
            <Users size={15} className="text-[#2563EB]" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#0F172A]">{data?.stats.total ?? '—'}</p>
          <span className="mt-1 inline-flex rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#475569]">
            {data?.stats.managed ?? 0} managed in DB
          </span>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Active accounts</span>
            <UserCheck size={15} className="text-[#059669]" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#0F172A]">{data?.stats.active ?? '—'}</p>
          <span className="mt-1 inline-flex rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#059669]">
            Allowed to sign in
          </span>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Inactive accounts</span>
            <UserMinus size={15} className="text-[#B45309]" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#0F172A]">{data?.stats.inactive ?? '—'}</p>
          <span className="mt-1 inline-flex rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
            Sign-in blocked
          </span>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Doctors on duty today</span>
            <Stethoscope size={15} className="text-[#2563EB]" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#0F172A]">
            {data ? `${data.stats.doctorsWorkingToday} / ${data.stats.doctorsActive}` : '—'}
          </p>
          <span className="mt-1 inline-flex rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8]">
            IST schedule
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#E2E8F0] bg-white p-1 w-fit" role="tablist" aria-label="Staff workspace sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'directory'}
          onClick={() => setTab('directory')}
          className={
            tab === 'directory'
              ? 'rounded-full bg-[#0F172A] px-3.5 py-1.5 text-xs font-semibold text-white'
              : 'rounded-full px-3.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A]'
          }
        >
          Team directory ({data?.accounts.length ?? 0})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'doctors'}
          onClick={() => setTab('doctors')}
          className={
            tab === 'doctors'
              ? 'rounded-full bg-[#0F172A] px-3.5 py-1.5 text-xs font-semibold text-white'
              : 'rounded-full px-3.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A]'
          }
        >
          Doctors &amp; workload ({data?.doctors.length ?? 0})
        </button>
      </div>

      {busy && !data ? (
        <PageLoading />
      ) : tab === 'doctors' ? (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {(data?.doctors ?? []).map(d => (
            <div key={d.doctorId} className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                    style={{ background: d.color || '#2563EB' }}
                  >
                    {d.initials}
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-[#0F172A]">{d.name}</h2>
                    <p className="text-xs text-[#64748B]">{d.specialty}</p>
                  </div>
                </div>
                <span
                  className={
                    d.workingToday
                      ? 'rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]'
                      : 'rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-semibold text-[#475569]'
                  }
                >
                  {d.workingToday ? 'On duty' : d.active ? 'Day off' : 'Inactive'}
                </span>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-[#475569]">
                <Clock3 size={13} className="text-[#64748B]" /> {d.hoursLabel}
              </p>
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center tabular-nums">
                <div>
                  <p className="text-sm font-bold text-[#0F172A]">{d.totalVisits}</p>
                  <p className="text-[10px] text-[#64748B]">Today</p>
                </div>
                <div>
                  <p className="text-sm font-bold text-[#059669]">{d.arrived}</p>
                  <p className="text-[10px] text-[#64748B]">Waiting</p>
                </div>
                <div>
                  <p className="text-sm font-bold text-[#1D4ED8]">{d.completed}</p>
                  <p className="text-[10px] text-[#64748B]">Done</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <Link
                  href={`/staff/appointments?doctorId=${encodeURIComponent(d.doctorId)}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  Open schedule <ArrowRight size={13} />
                </Link>
                <Link href="/staff/settings" className="text-xs font-medium text-[#64748B] hover:text-[#0F172A]">
                  Edit hours
                </Link>
              </div>
            </div>
          ))}
        </section>
      ) : (
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2.5">
            <div className="search-input !w-auto min-w-[200px] flex-1">
              <Search size={16} />
              <input
                aria-label="Search staff"
                placeholder="Search name, email, or role…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="!w-full !mt-0"
              />
            </div>
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value)}
              className="!mt-0 !w-auto h-10 shrink-0 rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155]"
            >
              <option value="">All roles</option>
              {ROLES.map(r => (
                <option key={r} value={r}>
                  {label(r)}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="!mt-0 !w-auto h-10 shrink-0 rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155]"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <select
              aria-label="Sort staff"
              value={sortBy}
              onChange={e => setSortBy(e.target.value as 'name' | 'role' | 'status')}
              className="!mt-0 !w-auto h-10 shrink-0 rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155]"
            >
              <option value="role">Sort: Role</option>
              <option value="name">Sort: Name</option>
              <option value="status">Sort: Status</option>
            </select>
          </div>

          {pageRows.length ? (
            <div className="overflow-x-auto">
              <table className="records-table min-w-[680px]">
                <thead>
                  <tr>
                    <th>Staff member</th>
                    <th>Role</th>
                    <th>Assignment</th>
                    <th>Source</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map(acc => {
                    const isSelf = acc.id === data?.currentActorId;
                    return (
                      <tr key={acc.id}>
                        <td>
                          <strong className="text-[#0F172A]">
                            {acc.name} {isSelf && <span className="text-[11px] font-normal text-[#64748B]">(You)</span>}
                          </strong>
                          <small className="font-mono text-[11px]">{acc.email}</small>
                        </td>
                        <td>
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${roleBadgeStyle(acc.role)}`}>
                            {label(acc.role)}
                          </span>
                        </td>
                        <td>
                          {acc.workloadToday ? (
                            <div className="text-xs">
                              <strong className="text-[#0F172A]">{acc.workloadToday.name}</strong>
                              <small className="block tabular-nums text-[#64748B]">
                                {acc.workloadToday.totalVisits} {acc.workloadToday.totalVisits === 1 ? 'visit' : 'visits'} today · {acc.workloadToday.hoursLabel}
                              </small>
                            </div>
                          ) : (
                            <span className="text-xs text-[#64748B]">Clinic-wide role queue</span>
                          )}
                        </td>
                        <td>
                          <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#475569]">
                            {sourceLabel(acc.source)}
                          </span>
                        </td>
                        <td>
                          <span
                            className={
                              acc.status === 'active'
                                ? 'inline-flex rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]'
                                : 'inline-flex rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-0.5 text-[11px] font-semibold text-[#B91C1C]'
                            }
                          >
                            {label(acc.status)}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn quiet small mr-1"
                            onClick={() => setSelectedId(acc.id)}
                          >
                            Profile
                          </button>
                          {acc.source === 'managed' && (
                            <>
                              <button
                                type="button"
                                className="btn outline small mr-1"
                                onClick={() => openEdit(acc)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn quiet small"
                                disabled={isSelf && acc.status === 'active'}
                                onClick={() => setConfirmToggle(acc)}
                              >
                                {acc.status === 'active' ? 'Deactivate' : 'Activate'}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No matching staff accounts">
              <p>Try clearing filters or add a new managed staff account.</p>
            </Empty>
          )}

          {filtered.length > pageSize && (
            <div className="pagination mt-3">
              <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span>
                Page {page} · {filtered.length} accounts
              </span>
              <button type="button" disabled={page * pageSize >= filtered.length} onClick={() => setPage(page + 1)}>
                Next
              </button>
            </div>
          )}

          <p className="mt-4 flex items-start gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#475569]">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#2563EB]" />
            <span>
              Passwords are hashed with <code>scryptSync</code> on the server and never returned in API responses. Demo and server-env accounts are shown read-only; add managed database accounts here for full edit and deactivation control.
            </span>
          </p>
        </section>
      )}

      {/* Profile Drawer */}
      {selectedId && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/40"
          role="dialog"
          aria-modal="true"
          aria-label="Staff profile"
          onClick={() => setSelectedId('')}
        >
          <div
            className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-6 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
              <h2 className="font-display text-lg font-bold text-[#0F172A]">Staff profile</h2>
              <button
                type="button"
                aria-label="Close staff profile"
                className="icon-button"
                onClick={() => setSelectedId('')}
              >
                <X size={18} />
              </button>
            </div>
            {profileBusy || !profile ? (
              <div className="py-10">
                <PageLoading />
              </div>
            ) : (
              <div className="mt-4 space-y-5">
                <div>
                  <h3 className="text-base font-bold text-[#0F172A]">{profile.account.name}</h3>
                  <p className="font-mono text-xs text-[#64748B]">{profile.account.email}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${roleBadgeStyle(profile.account.role)}`}>
                      {label(profile.account.role)}
                    </span>
                    <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-medium text-[#475569]">
                      {sourceLabel(profile.account.source)}
                    </span>
                    <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                      {label(profile.account.status)}
                    </span>
                  </div>
                </div>

                {profile.workloadToday && (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <p className="text-xs font-semibold text-[#0F172A]">Assigned doctor today</p>
                    <p className="mt-0.5 text-xs text-[#475569]">
                      {profile.workloadToday.name} · {profile.workloadToday.hoursLabel}
                    </p>
                    <p className="mt-2 text-xs tabular-nums text-[#475569]">
                      {profile.workloadToday.totalVisits} visits · {profile.workloadToday.arrived} arrived · {profile.workloadToday.completed} completed
                    </p>
                  </div>
                )}

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                    Server-enforced permissions
                  </h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#334155]">
                    {profile.account.permissions.map(p => (
                      <li key={p} className="flex items-start gap-2">
                        <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-[#2563EB]" />
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                    Recent audit activity
                  </h4>
                  {profile.recentActivity.length ? (
                    <ol className="mt-2 space-y-2">
                      {profile.recentActivity.slice(0, 10).map(ev => (
                        <li key={ev.id} className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs">
                          <strong className="text-[#0F172A]">{label(ev.type)}</strong>
                          <span className="ml-2 text-[#64748B] tabular-nums">
                            {formatDate(ev.at, true)} · {formatTime(ev.at)}
                          </span>
                          {ev.reason && <p className="mt-0.5 text-[#475569]">{ev.reason}</p>}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-2 text-xs text-[#64748B]">No recent audit events recorded for this account yet.</p>
                  )}
                </div>

                {profile.account.source === 'managed' ? (
                  <div className="flex flex-wrap gap-2 border-t border-[#E2E8F0] pt-4">
                    <button type="button" className="btn outline small" onClick={() => openEdit(profile.account)}>
                      Edit role / details
                    </button>
                    <button
                      type="button"
                      className="btn quiet small"
                      disabled={profile.account.id === data?.currentActorId && profile.account.status === 'active'}
                      onClick={() => setConfirmToggle(profile.account)}
                    >
                      {profile.account.status === 'active' ? 'Deactivate account' : 'Activate account'}
                    </button>
                  </div>
                ) : (
                  <p className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
                    This {sourceLabel(profile.account.source).toLowerCase()} account is read-only in the UI. Create a managed account with a strong password for production provisioning.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Staff Modal */}
      {(addOpen || editTarget) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={addOpen ? 'Add staff account' : 'Edit staff account'}
          onClick={() => {
            setAddOpen(false);
            setEditTarget(null);
          }}
        >
          <form
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl"
            onClick={e => e.stopPropagation()}
            onSubmit={addOpen ? submitAdd : submitEdit}
          >
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0F172A]">
                <UserPlus size={18} className="text-[#2563EB]" />
                {addOpen ? 'Add staff account' : 'Edit staff account'}
              </h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Close modal"
                onClick={() => {
                  setAddOpen(false);
                  setEditTarget(null);
                }}
              >
                <X size={18} />
              </button>
            </div>
            <div>
              <label htmlFor="staff-form-name">Full name</label>
              <input id="staff-form-name" required minLength={2} maxLength={80} value={nameInput} onChange={e => setNameInput(e.target.value)} />
            </div>
            {addOpen && (
              <div>
                <label htmlFor="staff-form-email">Work email</label>
                <input id="staff-form-email" type="email" required maxLength={100} value={emailInput} onChange={e => setEmailInput(e.target.value)} />
              </div>
            )}
            <div>
              <label htmlFor="staff-form-role">Clinic role</label>
              <select id="staff-form-role" value={roleInput} onChange={e => setRoleInput(e.target.value as Role)}>
                {ROLES.map(r => (
                  <option key={r} value={r}>
                    {label(r)}
                  </option>
                ))}
              </select>
            </div>
            {roleInput === 'clinical' && (
              <div>
                <label htmlFor="staff-form-doctor">Linked doctor profile</label>
                <select id="staff-form-doctor" required value={doctorInput} onChange={e => setDoctorInput(e.target.value)}>
                  {activeDoctors.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name} · {d.specialty}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="staff-form-pw">{addOpen ? 'Initial password (min 10 chars)' : 'Reset password (optional)'}</label>
              <input
                id="staff-form-pw"
                type="password"
                minLength={10}
                maxLength={200}
                required={addOpen}
                value={passwordInput}
                onChange={e => setPasswordInput(e.target.value)}
                autoComplete="new-password"
              />
            </div>
            {formError && <ErrorBox message={formError} />}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className="btn outline small"
                onClick={() => {
                  setAddOpen(false);
                  setEditTarget(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" className="btn primary small" disabled={formBusy}>
                {formBusy ? 'Saving…' : addOpen ? 'Create account' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Deactivate / Activate Dialog */}
      {confirmToggle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm staff status change"
          onClick={() => setConfirmToggle(null)}
        >
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">
              {confirmToggle.status === 'active' ? 'Deactivate staff account?' : 'Reactivate staff account?'}
            </h2>
            <p className="text-sm text-[#475569]">
              {confirmToggle.status === 'active'
                ? `${confirmToggle.name} (${confirmToggle.email}) will immediately be blocked from signing in. Historical records remain intact.`
                : `${confirmToggle.name} (${confirmToggle.email}) will regain sign-in access under the ${label(confirmToggle.role)} role.`}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn outline small" onClick={() => setConfirmToggle(null)}>
                Cancel
              </button>
              <button type="button" className="btn primary small" disabled={formBusy} onClick={() => void toggleStatus(confirmToggle)}>
                {formBusy ? 'Updating…' : confirmToggle.status === 'active' ? 'Confirm deactivate' : 'Confirm activate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
