'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CalendarDays,
  ArrowUpRight,
  Menu,
  X,
  Stethoscope,
  Inbox,
  Users,
  ChartNoAxesCombined,
  Settings2,
  LogOut,
  ArrowRight,
  HeartPulse,
  Clock3,
  MapPin,
  Phone,
  UserRound,
  WifiOff,
  PanelLeftClose,
  PanelLeftOpen,
  Mail,
  Home,
  AudioLines,
  ShieldCheck,
  MessageSquare,
  Bell,
  History,
  UserCog,
} from 'lucide-react';
import { api, Actor, Clinic } from '@/api/clinic';
import { AppShell } from '@/components/app-shell';
import { useBackendStatus } from '@/components/backend-status-provider';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';

interface Context {
  clinic: Clinic | null;
  actor: Actor | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  demoAuth: boolean;
}

const CuraContext = createContext<Context>({
  clinic: null,
  actor: null,
  loading: true,
  error: '',
  refresh: async () => {},
  demoAuth: false,
});

export const useClinic = () => useContext(CuraContext);

export function CuraProvider({ children }: { children: React.ReactNode }) {
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [actor, setActor] = useState<Actor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [demoAuth, setDemoAuth] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const c = await api<Clinic>('/config');
      setClinic(c);
      const s = await api<{ actor: Actor; demoAuth: boolean }>('/session');
      setClinic(c);
      setActor(s.actor);
      setDemoAuth(s.demoAuth);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Clinic unavailable');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <CuraContext.Provider value={{ clinic, actor, loading, error, refresh, demoAuth }}>
      {children}
    </CuraContext.Provider>
  );
}

function OfflineBanner() {
  const { status, runHealthCheck } = useBackendStatus();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  if (!offline && status !== 'unavailable') return null;

  return (
    <div
      className="no-print flex items-center justify-center gap-2.5 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
      role="alert"
    >
      <WifiOff size={14} aria-hidden="true" />
      <span>
        {offline
          ? 'You appear to be offline. Reconnect to load live clinic slots.'
          : 'Clinic service is temporarily unreachable. Some live slots may not load.'}
      </span>
      <button
        type="button"
        onClick={() => void runHealthCheck()}
        className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
      >
        Retry
      </button>
    </div>
  );
}

export function Brand({
  inverted = false,
  iconOnly = false,
}: {
  inverted?: boolean;
  iconOnly?: boolean;
}) {
  const chevronColor = inverted ? '#60A5FA' : '#2563EB';
  const accentColor = inverted ? '#FFFFFF' : '#2563EB';

  return (
    <Link
      href="/"
      className={cn(
        'inline-flex shrink-0 items-center gap-2 font-display text-[1.32rem] font-bold leading-none tracking-[-0.035em]',
        inverted ? 'text-white' : 'text-[#0F172A]'
      )}
      aria-label="Veya home"
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className={cn(iconOnly ? 'h-7 w-7' : 'h-7.5 w-7.5', 'shrink-0')}
        aria-hidden="true"
      >
        <path
          d="M10 13L32 51L54 13"
          stroke={chevronColor}
          strokeWidth="7.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M25.24 19.97A9.4 9.4 0 0 1 38.76 19.97"
          stroke={accentColor}
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <circle cx="32" cy="26.5" r="3.2" fill={accentColor} />
      </svg>
      {!iconOnly && <span>veya</span>}
    </Link>
  );
}

const staffLinks = [
  { href: '/staff', name: 'Today', icon: HeartPulse, roles: ['reception', 'clinical', 'manager', 'billing', 'records'] },
  { href: '/staff/appointments', name: 'Calendar', icon: CalendarDays, roles: ['reception', 'clinical', 'manager'] },
  { href: '/staff/requests', name: 'Requests', icon: Inbox, roles: ['reception', 'billing', 'records', 'manager', 'clinical'] },
  { href: '/staff/clinical', name: 'Doctor’s Day', icon: Stethoscope, roles: ['clinical'] },
  { href: '/staff/patients', name: 'Patient history', icon: Users, roles: ['reception', 'clinical', 'manager', 'records'] },
  { href: '/staff/team', name: 'Staff & team', icon: UserCog, roles: ['manager'] },
  { href: '/staff/analytics', name: 'Analytics', icon: ChartNoAxesCombined, roles: ['manager'] },
  { href: '/staff/settings', name: 'Clinic settings', icon: Settings2, roles: ['manager'] },
];

const publicNavLinks = [
  { href: '/', label: 'Home' },
  { href: '/services', label: 'Services' },
  { href: '/body-guide', label: 'Body Guide' },
  { href: '/doctors', label: 'Doctors' },
  { href: '/clinic', label: 'Clinic' },
  { href: '/help', label: 'Help' },
];

export function CuraShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { clinic, actor, loading } = useClinic();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const isStaff = path.startsWith('/staff');
  const isPatient = path.startsWith('/my');
  const legacy = path.startsWith('/dev') || path.startsWith('/calls') || path === '/settings';

  useEffect(() => {
    setOpen(false);
  }, [path]);

  if (legacy) {
    return (
      <div className="legacy-area">
        <AppShell>{children}</AppShell>
      </div>
    );
  }

  /* Staff Operational Shell (neutral surface + restrained Royal Blue #2563EB) */
  if (isStaff && path !== '/staff/sign-in') {
    const allowed = actor?.role ? staffLinks.filter(l => l.roles.includes(actor.role!)) : [];
    const activeLabel = staffLinks.find(l => (l.href === '/staff' ? path === l.href : path.startsWith(l.href)))?.name || 'Workspace';

    const renderStaffNav = (onNavigate?: () => void) => (
      <nav aria-label="Staff navigation" className="mt-3 flex flex-col gap-1 px-2">
        {allowed.map(({ href, name, icon: Icon }) => {
          const active = href === '/staff' ? path === href : path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              title={collapsed && !onNavigate ? name : undefined}
              className={cn(
                'flex items-center gap-2.5 rounded-full px-3 py-2 text-sm font-medium transition',
                collapsed && !onNavigate && 'justify-center px-0',
                active
                  ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
              )}
            >
              <Icon size={17} className="shrink-0" aria-hidden="true" />
              {(!collapsed || Boolean(onNavigate)) && <span>{name}</span>}
            </Link>
          );
        })}
      </nav>
    );

    const signOutStaff = async () => {
      await api('/auth/sign-out', { method: 'POST', body: {} });
      router.push('/staff/sign-in');
    };

    return (
      <div data-surface="staff" className={cn('staff-shell !flex !w-full min-w-0', collapsed && 'sidebar-collapsed')}>
        <aside className={cn('staff-sidebar no-print !hidden lg:!flex !bg-white !text-[#0F172A] !border-r !border-[#E2E8F0]', collapsed ? 'lg:!w-[72px]' : 'lg:!w-[236px]')}>
          <div className={cn('staff-sidebar-head !border-b !border-[#E2E8F0]', collapsed && 'justify-center px-2')}>
            <Brand iconOnly={collapsed} />
            {!collapsed && (
              <button
                type="button"
                className="staff-collapse-btn !text-[#475569] hover:!bg-[#F1F5F9] hover:!text-[#0F172A]"
                onClick={() => setCollapsed(v => !v)}
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose size={17} />
              </button>
            )}
          </div>
          {collapsed && (
            <div className="mt-2 flex justify-center">
              <button
                type="button"
                className="staff-collapse-btn !text-[#475569] hover:!bg-[#F1F5F9] hover:!text-[#0F172A]"
                onClick={() => setCollapsed(false)}
                aria-label="Expand sidebar"
              >
                <PanelLeftOpen size={17} />
              </button>
            </div>
          )}
          {!collapsed && (
            <div className="mx-3 mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs">
              <strong className="block font-semibold text-[#0F172A]">{clinic?.name || 'Veya Clinic'}</strong>
              <span className="mt-0.5 block text-[11px] text-[#64748B]">
                {actor?.role ? `${actor.role[0].toUpperCase()}${actor.role.slice(1)} workspace` : 'Staff workspace'}
              </span>
            </div>
          )}
          {renderStaffNav()}
          <div className={cn('staff-sidebar-foot !border-t !border-[#E2E8F0] !mt-auto !pb-12', collapsed && 'flex flex-col items-center px-0')}>
            {!collapsed && (
              <Link href="/" className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#2563EB]">
                Patient site <ArrowUpRight size={13} />
              </Link>
            )}
            <button
              type="button"
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]',
                collapsed && 'justify-center px-0'
              )}
              onClick={() => void signOutStaff()}
              aria-label="Sign out"
            >
              <LogOut size={15} className="shrink-0" />
              {!collapsed && <span>Sign out</span>}
            </button>
          </div>
        </aside>

        {/* Mobile / tablet off-canvas drawer */}
        {open && (
          <div
            className="no-print fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Staff navigation menu"
          >
            <div className="fixed inset-0 bg-[#0F172A]/40" onClick={() => setOpen(false)} aria-hidden="true" />
            <div className="relative z-10 flex h-full w-[264px] max-w-[82vw] flex-col border-r border-[#E2E8F0] bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3.5">
                <Brand />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close staff menu"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#475569] hover:bg-[#F1F5F9]"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="mx-3 mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs">
                <strong className="block font-semibold text-[#0F172A]">{clinic?.name || 'Veya Clinic'}</strong>
                <span className="mt-0.5 block text-[11px] text-[#64748B]">
                  {actor?.role ? `${actor.role[0].toUpperCase()}${actor.role.slice(1)} workspace` : 'Staff workspace'}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto">{renderStaffNav(() => setOpen(false))}</div>
              <div className="border-t border-[#E2E8F0] p-4 pb-16">
                <Link href="/" className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#2563EB]">
                  Patient site <ArrowUpRight size={13} />
                </Link>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                  onClick={() => void signOutStaff()}
                >
                  <LogOut size={15} />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <div className={cn('staff-main !ml-0 flex-1 min-w-0 overflow-x-clip !bg-[#F4F6F8]', collapsed ? 'lg:!ml-[72px]' : 'lg:!ml-[236px]')}>
          <OfflineBanner />
          <header className="staff-topbar no-print !bg-white !border-b !border-[#E2E8F0]">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAFC] lg:hidden"
                aria-label="Open staff menu"
                aria-expanded={open}
                onClick={() => setOpen(true)}
              >
                <Menu size={18} />
              </button>
              <div className="min-w-0">
                <span className="block truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                  {clinic?.name || 'Veya Clinic'}
                </span>
                <h2 className="truncate text-base font-semibold text-[#0F172A]">{activeLabel}</h2>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {clinic?.demo && (
                <span className="rounded-full bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8]">
                  Demo mode
                </span>
              )}
              {actor?.role === 'reception' && path !== '/staff' && path !== '/staff/appointments' && (
                <Link
                  href="/staff/appointments/new"
                  className="hidden h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white transition hover:bg-[#1D4ED8] sm:inline-flex"
                >
                  <CalendarDays size={14} /> New booking
                </Link>
              )}
            </div>
          </header>
          <main className="staff-content min-w-0 w-full max-w-full overflow-x-hidden">{children}</main>
        </div>
      </div>
    );
  }

  /* Patient Portal Shell — Reference B (mint, ice blue & white, Royal Blue #2563EB accents) */
  if (isPatient) {
    const patientMainLinks = [
      { href: '/my', label: 'Overview', icon: Home },
      { href: '/my/appointments', label: 'Appointments', icon: CalendarDays },
      { href: '/my/requests', label: 'Requests', icon: MessageSquare },
      { href: '/my/body-map', label: 'Body Map', icon: HeartPulse },
      { href: '/my/health-history', label: 'Health History', icon: History },
      { href: '/my/doctors', label: 'My Doctors', icon: Stethoscope },
    ];
    const patientCareLinks = [
      { href: '/my/notifications', label: 'Alerts', icon: Bell },
      { href: '/my/profile', label: 'Profile', icon: UserRound },
      { href: '/my/privacy', label: 'Privacy', icon: ShieldCheck },
      { href: '/book', label: 'Book a visit', icon: CalendarDays },
      { href: '/assistant', label: 'Talk to Veya', icon: AudioLines },
    ];
    const verifiedPatient = actor?.kind === 'patient';

    return (
      <div
        data-surface="patient"
        className="flex min-h-screen bg-[radial-gradient(circle_at_top_left,#EFF6FF_0%,#F2FAF7_50%,#F4F8FF_100%)] text-[#0F172A]"
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-[#2563EB] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
        >
          Skip to content
        </a>

        {/* Left Reference B Sidebar (desktop) */}
        <aside className="no-print sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col overflow-y-auto border-r border-[#E2E8F0] bg-white/95 backdrop-blur lg:flex">
          <div className="px-5 pt-5 pb-4">
            <Brand />
            <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
              <strong className="block text-xs font-bold text-[#0F172A]">
                {clinic?.name || 'Veya Clinic'}
              </strong>
              {clinic?.demo && (
                <span className="mt-1 inline-flex rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-semibold text-[#1D4ED8]">
                  Demo preview
                </span>
              )}
            </div>
          </div>

          <nav aria-label="Patient portal navigation" className="flex-1 space-y-5 px-3 py-2">
            <div>
              <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                Main
              </p>
              <div className="mt-1.5 space-y-1">
                {patientMainLinks.map(({ href, label: linkLabel, icon: Icon }) => {
                  const active = href === '/my' ? path === '/my' : path.startsWith(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      className={cn(
                        'flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition',
                        active
                          ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                          : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                      )}
                    >
                      <Icon size={16} aria-hidden="true" />
                      <span>{linkLabel}</span>
                    </Link>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                Care
              </p>
              <div className="mt-1.5 space-y-1">
                {patientCareLinks.map(({ href, label: linkLabel, icon: Icon }) => {
                  const active = path.startsWith(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      className={cn(
                        'flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition',
                        active
                          ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                          : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                      )}
                    >
                      <Icon size={16} aria-hidden="true" />
                      <span>{linkLabel}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </nav>

          <div className="mt-auto border-t border-[#E2E8F0] p-4 pb-12">
            {verifiedPatient ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EFF6FF] text-xs font-bold text-[#1D4ED8]">
                    {actor.contact?.slice(0, 2).toUpperCase() || 'VP'}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#0F172A]">
                      {actor.contact}
                    </p>
                    <p className="flex items-center gap-1 text-[10px] font-medium text-[#059669]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
                      Email OTP verified
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Sign out"
                  onClick={async () => {
                    await api('/auth/sign-out', { method: 'POST', body: {} });
                    router.push('/');
                  }}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                >
                  <LogOut size={15} />
                </button>
              </div>
            ) : (
              <Link
                href="/verify?returnTo=%2Fmy"
                className="inline-flex h-9 w-full items-center justify-center rounded-full bg-[#2563EB] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Sign in with OTP
              </Link>
            )}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <OfflineBanner />
          {/* Mobile Patient Header */}
          <header className="no-print flex h-14 items-center justify-between border-b border-[#E2E8F0] bg-white/95 px-4 lg:hidden">
            <Brand />
            <div className="flex items-center gap-2">
              <Link
                href="/book"
                className="inline-flex h-8 items-center rounded-full bg-[#2563EB] px-3 text-xs font-semibold text-white"
              >
                Book
              </Link>
              <Link
                href="/"
                className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#475569]"
              >
                Home
              </Link>
            </div>
          </header>
          <main id="main-content" className="mx-auto w-full max-w-[1160px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {children}
          </main>
        </div>
      </div>
    );
  }

  /* Public (Reference A) Shell */
  const surface = isPatient ? 'patient' : 'public';
  const specialties = clinic
    ? [...new Set(clinic.doctors.filter(d => d.active).map(d => d.specialty))]
    : [];
  const verifiedPatient = actor?.kind === 'patient';

  return (
    <div
      data-surface={surface}
      className={cn(
        'flex min-h-screen flex-col',
        isPatient
          ? 'bg-[radial-gradient(circle_at_top_left,#EFF6FF_0%,#F2FAF7_50%,#F4F8FF_100%)]'
          : 'bg-[#F8FAFC]'
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-[#2563EB] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to content
      </a>
      <OfflineBanner />

      {/* Public & Patient Top Header (Reference A crisp white rounded shell) */}
      <header className="no-print sticky top-0 z-40 border-b border-[#E2E8F0]/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Brand />
            {clinic?.demo && !loading && (
              <span className="hidden rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D4ED8] sm:inline-flex">
                Demo preview
              </span>
            )}
          </div>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
            {publicNavLinks.map(item => {
              const active = item.href === '/' ? path === '/' : path.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'rounded-full px-3.5 py-2 text-sm font-medium transition',
                    active
                      ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden items-center gap-2.5 lg:flex">
            <Link
              href={verifiedPatient ? '/my' : '/verify'}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 text-sm font-medium text-[#0F172A] transition hover:bg-[#F8FAFC]"
            >
              <UserRound size={15} className="text-[#475569]" />
              {verifiedPatient ? 'My Clinic' : 'Sign in'}
            </Link>
            <Link
              href="/book"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-[#1D4ED8]"
            >
              Book Appointment
              <ArrowRight size={15} />
            </Link>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <Link
              href="/book"
              className="inline-flex h-9 items-center rounded-full bg-[#2563EB] px-3.5 text-xs font-semibold text-white"
            >
              Book
            </Link>
            <button
              type="button"
              onClick={() => setOpen(v => !v)}
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-[#0F172A]"
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Mobile Menu Drawer */}
        {open && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-[#E2E8F0] bg-white px-4 py-4 shadow-sm lg:hidden"
          >
            <div className="flex flex-col gap-1">
              {publicNavLinks.map(item => {
                const active = item.href === '/' ? path === '/' : path.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'rounded-xl px-3.5 py-2.5 text-sm font-medium',
                      active ? 'bg-[#EFF6FF] text-[#1D4ED8]' : 'text-[#334155] hover:bg-[#F8FAFC]'
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
              <Link
                href="/assistant"
                className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#334155] hover:bg-[#F8FAFC]"
              >
                Voice Booking (Talk to Veya)
              </Link>
              <Link
                href={verifiedPatient ? '/my' : '/verify'}
                className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#334155] hover:bg-[#F8FAFC]"
              >
                {verifiedPatient ? 'My Clinic' : 'Patient Sign in (Email OTP)'}
              </Link>
              <Link
                href="/staff/sign-in"
                className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#64748B] hover:bg-[#F8FAFC]"
              >
                Staff Workspace
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      {/* Public Footer — Reference A Deep Navy Slate (#0B1220) */}
      <footer className="no-print mt-16 bg-[#0B1220] text-[#CBD5E1]">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.3fr_0.8fr_0.8fr_1fr_1.15fr]">
            <div>
              <Brand inverted />
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#94A3B8]">
                {clinic?.tagline || 'Patient-centric clinic appointments, voice booking, and tracked post-visit support.'}
              </p>
              <p className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium text-[#BAE6FD]">
                {clinic?.demo ? 'Demo clinic configuration' : 'Clinic-configured portal'}
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-white">Quick links</h3>
              <ul className="mt-4 space-y-2.5 text-sm text-[#94A3B8]">
                <li><Link href="/" className="hover:text-white">Home</Link></li>
                <li><Link href="/services" className="hover:text-white">Services</Link></li>
                <li><Link href="/body-guide" className="hover:text-white">Body Guide</Link></li>
                <li><Link href="/doctors" className="hover:text-white">Doctors</Link></li>
                <li><Link href="/book" className="hover:text-white">Book Appointment</Link></li>
                <li><Link href="/my" className="hover:text-white">Patient Portal</Link></li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-white">Departments</h3>
              <ul className="mt-4 space-y-2.5 text-sm text-[#94A3B8]">
                {specialties.length > 0 ? (
                  specialties.map(s => (
                    <li key={s}>
                      <Link href={`/doctors?specialty=${encodeURIComponent(s)}`} className="hover:text-white">
                        {s}
                      </Link>
                    </li>
                  ))
                ) : (
                  <li className="text-[#64748B]">Configured by clinic</li>
                )}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-white">Contact</h3>
              <ul className="mt-4 space-y-3 text-sm text-[#94A3B8]">
                <li className="flex items-start gap-2">
                  <MapPin size={15} className="mt-0.5 shrink-0 text-[#60A5FA]" />
                  <span>{clinic?.address || 'Bengaluru, Karnataka'}</span>
                </li>
                <li className="flex items-center gap-2 tabular-nums">
                  <Phone size={15} className="shrink-0 text-[#60A5FA]" />
                  <span>{clinic?.phone || process.env.NEXT_PUBLIC_CLINIC_PHONE || '+91 80 5550 0123'}</span>
                </li>
                {clinic?.email && (
                  <li className="flex items-center gap-2">
                    <Mail size={15} className="shrink-0 text-[#60A5FA]" />
                    <span>{clinic.email}</span>
                  </li>
                )}
              </ul>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111B2E] p-5">
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-white">
                <Clock3 size={14} className="text-[#60A5FA]" /> Opening hours
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#CBD5E1]">
                {clinic?.hoursLabel || 'See Clinic page for opening hours.'}
              </p>
              <p className="mt-4 border-t border-white/10 pt-3 text-xs leading-relaxed text-amber-300">
                Emergency in India: Call <strong>112</strong>. Appointments and requests are not emergency care.
              </p>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-[#64748B] sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} {clinic?.name || 'Veya Clinic'}. All clinic data is configured from the server.</p>
            <div className="flex flex-wrap items-center gap-5">
              <Link href="/privacy" className="hover:text-white">Privacy &amp; voice choices</Link>
              <Link href="/help" className="hover:text-white">Support requests</Link>
              <Link href="/staff/sign-in" className="inline-flex items-center gap-1 hover:text-white">
                Staff workspace <ArrowUpRight size={13} />
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function PageLoading({ variant = 'cards' }: { variant?: 'cards' | 'split' }) {
  if (variant === 'split') {
    return (
      <div className="page-container" role="status" aria-label="Loading">
        <Skeleton className="mb-3 h-8 w-64 rounded-lg" />
        <Skeleton className="mb-8 h-4 w-96 max-w-full rounded-lg" />
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <Skeleton className="h-[460px] w-full rounded-2xl" />
          <div className="space-y-4">
            <Skeleton className="h-52 w-full rounded-2xl" />
            <Skeleton className="h-44 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="page-container" role="status" aria-label="Loading">
      <Skeleton className="mb-3 h-8 w-56 rounded-lg" />
      <Skeleton className="mb-8 h-4 w-80 max-w-full rounded-lg" />
      <div className="grid gap-4 md:grid-cols-3">
        {[1, 2, 3].map(item => (
          <Skeleton key={item} className="h-44 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export function ErrorBox({
  message,
  retry,
  showSupport = false,
}: {
  message: string;
  retry?: () => void;
  showSupport?: boolean;
}) {
  return (
    <div className="error-box" role="alert">
      <strong>Something went wrong</strong>
      <p>{message}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {retry && (
          <button type="button" className="btn outline small" onClick={retry}>
            Retry
          </button>
        )}
        {showSupport && (
          <>
            <Link href="/help" className="text-xs font-semibold text-[#1D4ED8] underline underline-offset-2 hover:text-[#1E40AF]">
              Raise a request
            </Link>
            <span className="tabular-nums text-xs text-slate-600">
              Reception: {process.env.NEXT_PUBLIC_CLINIC_PHONE || '+91 80 5550 0123'}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="empty-state">
      <CalendarDays size={28} aria-hidden="true" />
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Status({ value }: { value: string }) {
  return <span className={cn('record-status', value)}>{value.replaceAll('_', ' ')}</span>;
}
