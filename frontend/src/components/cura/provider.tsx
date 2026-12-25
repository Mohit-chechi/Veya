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
    <div className="offline-banner no-print" role="alert">
      <WifiOff size={15} aria-hidden="true" />
      <span>
        {offline
          ? 'You appear to be offline. Reconnect to load live clinic slots.'
          : 'Clinic service is temporarily unreachable. Some live slots may not load.'}
      </span>
      <button type="button" onClick={() => void runHealthCheck()}>
        Retry
      </button>
    </div>
  );
}

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <Link href="/" className={cn('cura-brand', small && 'brand-small')} aria-label="Veya home">
      <span className="brand-mark veya-mark" aria-hidden="true">
        <i />
        <i />
      </span>
      <span>
        veya<span className="brand-period">.</span>
      </span>
    </Link>
  );
}

const staffLinks = [
  { href: '/staff', name: 'Today', icon: HeartPulse, roles: ['reception', 'clinical', 'manager', 'billing', 'records'] },
  { href: '/staff/appointments', name: 'Calendar', icon: CalendarDays, roles: ['reception', 'clinical', 'manager'] },
  { href: '/staff/requests', name: 'Requests', icon: Inbox, roles: ['reception', 'billing', 'records', 'manager', 'clinical'] },
  { href: '/staff/clinical', name: 'Doctor’s Day', icon: Stethoscope, roles: ['clinical'] },
  { href: '/staff/patients', name: 'Patient history', icon: Users, roles: ['reception', 'clinical', 'manager', 'records'] },
  { href: '/staff/analytics', name: 'Analytics', icon: ChartNoAxesCombined, roles: ['manager'] },
  { href: '/staff/settings', name: 'Clinic settings', icon: Settings2, roles: ['manager'] },
];

export function CuraShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { clinic, actor, loading } = useClinic();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const isStaff = path.startsWith('/staff');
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

  if (isStaff && path !== '/staff/sign-in') {
    return (
      <div className={cn('staff-frame', collapsed && 'is-collapsed')}>
        <aside className={cn('staff-sidebar', open && 'is-open', collapsed && 'is-collapsed')}>
          <div className={cn('flex items-center gap-2', collapsed ? 'justify-center mb-5' : 'justify-between')}>
            {!collapsed && <Brand small />}
            <button
              type="button"
              onClick={() => setCollapsed(prev => !prev)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden h-8 w-8 shrink-0 place-items-center rounded-md text-slate-400 transition hover:bg-white/10 hover:text-white lg:grid"
            >
              {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          </div>
          {!collapsed && <div className="workspace-label">CLINIC WORKSPACE</div>}
          <nav aria-label="Staff navigation">
            {staffLinks
              .filter(l => l.roles.includes(actor?.role || ''))
              .map(l => (
                <Link
                  key={l.href}
                  href={l.href}
                  title={collapsed ? l.name : undefined}
                  aria-label={collapsed ? l.name : undefined}
                  className={cn(
                    'staff-nav',
                    (path === l.href || (l.href !== '/staff' && path.startsWith(l.href))) && 'active',
                    collapsed && 'justify-center px-0'
                  )}
                >
                  <l.icon size={18} className="shrink-0" />
                  {!collapsed && l.name}
                  {!collapsed && l.href === '/staff/requests' && <span className="nav-dot" aria-hidden="true" />}
                </Link>
              ))}
          </nav>
          <div className={cn('sidebar-bottom', collapsed && 'flex-col gap-2')}>
            <div className="mini-avatar" title={actor?.role || 'Staff'}>
              {actor?.role?.slice(0, 1).toUpperCase() || '?'}
            </div>
            {!collapsed && (
              <div>
                <strong>
                  {actor?.role ? `${actor.role[0].toUpperCase()}${actor.role.slice(1)} team` : 'Staff access'}
                </strong>
                <span>Veya Clinic</span>
              </div>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => {
                void api('/auth/sign-out', { method: 'POST', body: {} }).then(() =>
                  router.push('/staff/sign-in')
                );
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </aside>
        <div className="staff-main">
          <OfflineBanner />
          <header className="staff-topbar">
            <button
              type="button"
              aria-label="Open staff navigation"
              className="icon-button mobile-menu"
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
            <span>
              <span className="online-dot" aria-hidden="true" />
              One clinic. One shared calendar.
            </span>
            <div className="topbar-right">
              {clinic?.demo && <span className="demo-tag">Fictional demo</span>}
              <Link href="/">
                Patient website <ArrowUpRight size={14} />
              </Link>
            </div>
          </header>
          {loading ? (
            <PageLoading />
          ) : actor?.kind !== 'staff' ? (
            <div className="page-container">
              <div className="access-card surface-card">
                <Stethoscope size={32} />
                <h1>Welcome to your workspace</h1>
                <p>Sign in with your clinic account to see permitted appointments and requests.</p>
                <Link className="btn primary" href="/staff/sign-in">
                  Staff sign in <ArrowRight size={16} />
                </Link>
              </div>
            </div>
          ) : (
            <main className="staff-content">{children}</main>
          )}
        </div>
      </div>
    );
  }

  const signedIn = actor?.kind === 'patient';
  const profileLink = signedIn ? '/my' : '/verify?returnTo=%2Fmy';
  const page = (href: string) => (path === href || path.startsWith(href + '/') ? ('page' as const) : undefined);

  return (
    <div className="patient-frame">
      <a className="veya-skip" href="#main-content">
        Skip to content
      </a>
      <OfflineBanner />
      <header className="patient-header veya-navbar">
        <div className="patient-header-inner">
          <Brand />
          <nav className={cn('patient-nav', open && 'is-open')} aria-label="Patient navigation">
            <Link href="/doctors" aria-current={page('/doctors')}>
              Care team
            </Link>
            <Link href="/book" aria-current={page('/book')}>
              Book manually
            </Link>
            <Link href="/help" aria-current={page('/help')}>
              Raise a request
            </Link>
            <Link href="/my/requests" aria-current={page('/my/requests')}>
              Track requests
            </Link>
          </nav>
          <div className="header-actions">
            <Link href={profileLink} className="veya-account" aria-label={signedIn ? 'My profile' : 'Sign in'}>
              <UserRound size={17} />
              <span>{signedIn ? 'My profile' : 'Sign in'}</span>
            </Link>
            <Link href="/assistant" className="btn primary header-book">
              <span>Talk to Veya</span>
            </Link>
            <button
              type="button"
              className="icon-button mobile-menu"
              aria-expanded={open}
              aria-label={open ? 'Close navigation' : 'Open navigation'}
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
      </header>
      <main className="patient-content" id="main-content">
        {children}
      </main>
      <footer className="clinic-footer veya-footer">
        <div>
          <Brand />
          <p>Clinic appointments and support</p>
          {clinic?.demo && <span className="demo-tag">Fictional clinic demo</span>}
        </div>
        <div>
          <strong>Clinic information</strong>
          {clinic ? (
            <>
              <p>
                <MapPin size={15} />
                {clinic.address}
              </p>
              <p>
                <Clock3 size={15} />
                {clinic.hoursLabel}
              </p>
              <p>
                <Phone size={15} />
                {clinic.phone}
              </p>
            </>
          ) : (
            <>
              <p>
                <Phone size={15} />
                <span className="tabular-nums">
                  {process.env.NEXT_PUBLIC_CLINIC_PHONE || '+91 80 4000 1234'}
                </span>
              </p>
              <p>
                <Clock3 size={15} />
                <Link href="/clinic" className="underline underline-offset-2 hover:text-[#0B0B0C]">
                  View clinic hours &amp; location
                </Link>
              </p>
            </>
          )}
        </div>
        <div className="footer-links">
          <Link href="/my">My profile</Link>
          <Link href="/privacy">Privacy &amp; voice choices</Link>
          <Link href="/help">Raise a request</Link>
          <Link href="/staff/sign-in">
            Staff workspace <ArrowUpRight size={14} />
          </Link>
        </div>
        <div className="footer-bottom">
          © {new Date().getFullYear()} Veya Clinic · For immediate emergency help in India, call 112.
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
          <Skeleton key={item} className="h-44 w-full rounded-xl" />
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
            <Link href="/help" className="text-xs font-semibold text-[#0B0B0C] underline underline-offset-2 hover:text-[#3F3E3B]">
              Raise a request
            </Link>
            <span className="tabular-nums text-xs text-slate-600">
              Reception: {process.env.NEXT_PUBLIC_CLINIC_PHONE || '+91 80 4000 1234'}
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
