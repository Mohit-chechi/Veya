'use client';
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CalendarDays, ArrowUpRight, Menu, X, Stethoscope, Inbox, Users, ChartNoAxesCombined, Settings2, LogOut, ArrowRight, HeartPulse, Clock3, MapPin, Phone, UserRound, AudioLines } from 'lucide-react';
import { api, Actor, Clinic } from '@/api/clinic';
import { AppShell } from '@/components/app-shell';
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
const CuraContext = createContext<Context>({ clinic: null, actor: null, loading: true, error: '', refresh: async () => { }, demoAuth: false });
export const useClinic = () => useContext(CuraContext);
export function CuraProvider({ children }: {
    children: React.ReactNode;
}) {
    const [clinic, setClinic] = useState<Clinic | null>(null);
    const [actor, setActor] = useState<Actor | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [demoAuth, setDemoAuth] = useState(false);
    const refresh = useCallback(async () => { try {
        const c = await api<Clinic>('/config'); setClinic(c); const s = await api<{
                actor: Actor;
                demoAuth: boolean;
            }>('/session');
        setClinic(c);
        setActor(s.actor);
        setDemoAuth(s.demoAuth);
        setError('');
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Clinic unavailable');
    }
    finally {
        setLoading(false);
    } }, []);
    useEffect(() => { void refresh(); }, [refresh]);
    return <CuraContext.Provider value={{ clinic, actor, loading, error, refresh, demoAuth }}>{children}</CuraContext.Provider>;
}
export function Brand({ small = false }: { small?: boolean }) {
    return <Link href="/" className={cn('cura-brand', small && 'brand-small')} aria-label="Veya home"><span className="brand-mark veya-mark" aria-hidden="true"><i /><i /></span><span>veya<span className="brand-period">.</span></span></Link>;
}
const staffLinks = [{ href: '/staff', name: 'Today', icon: HeartPulse, roles: ['reception', 'clinical', 'manager', 'billing', 'records'] }, { href: '/staff/appointments', name: 'Calendar', icon: CalendarDays, roles: ['reception', 'clinical', 'manager'] }, { href: '/staff/requests', name: 'Requests', icon: Inbox, roles: ['reception', 'billing', 'records', 'manager', 'clinical'] }, { href: '/staff/clinical', name: "Doctor’s Day", icon: Stethoscope, roles: ['clinical'] }, { href: '/staff/patients', name: 'Patient history', icon: Users, roles: ['reception', 'clinical', 'manager', 'records'] }, { href: '/staff/analytics', name: 'Analytics', icon: ChartNoAxesCombined, roles: ['manager'] }, { href: '/staff/settings', name: 'Clinic settings', icon: Settings2, roles: ['manager'] }];
export function CuraShell({ children }: {
    children: React.ReactNode;
}) {
    const path = usePathname();
    const router = useRouter();
    const { clinic, actor, loading } = useClinic();
    const [open, setOpen] = useState(false);
    const isStaff = path.startsWith('/staff');
    const legacy = path.startsWith('/dev') || path.startsWith('/calls') || path === '/settings';
    useEffect(() => { setOpen(false); }, [path]);
    if (legacy)
        return <div className="legacy-area"><AppShell>{children}</AppShell></div>;
    if (isStaff && path !== '/staff/sign-in')
        return <div className="staff-frame"><aside className={cn('staff-sidebar', open && 'is-open')}><Brand small/><div className="workspace-label">CLINIC WORKSPACE</div><nav aria-label="Staff navigation">{staffLinks.filter(l => l.roles.includes(actor?.role || '')).map(l => <Link key={l.href} href={l.href} className={cn('staff-nav', (path === l.href || l.href !== '/staff' && path.startsWith(l.href)) && 'active')}><l.icon size={18}/>{l.name}{l.href === '/staff/requests' && <span className="nav-dot"/>}</Link>)}</nav><div className="sidebar-bottom"><div className="mini-avatar">{actor?.role?.slice(0, 1).toUpperCase() || '?'}</div><div><strong>{actor?.role ? `${actor.role[0].toUpperCase()}${actor.role.slice(1)} team` : 'Staff access'}</strong><span>{'Veya'}</span></div><button className="icon-button" aria-label="Sign out" onClick={() => { void api('/auth/sign-out', { method: 'POST', body: {} }).then(() => router.push('/staff/sign-in')); }}><LogOut size={17}/></button></div></aside><div className="staff-main"><header className="staff-topbar"><button aria-label="Open staff navigation" className="icon-button mobile-menu" onClick={() => setOpen(!open)}><Menu size={20}/></button><span><span className="online-dot"/>One clinic. One shared calendar.</span><div className="topbar-right">{clinic?.demo && <span className="demo-tag">Fictional demo</span>}<Link href="/">Patient website <ArrowUpRight size={14}/></Link></div></header>{loading ? <PageLoading /> : actor?.kind !== 'staff' ? <div className="access-card"><Stethoscope size={32}/><h1>Welcome to your workspace</h1><p>Sign in with your clinic account to see permitted appointments and requests.</p><Link className="btn primary" href="/staff/sign-in">Staff sign in <ArrowRight size={17}/></Link></div> : <main className="staff-content">{children}</main>}</div></div>;
    const signedIn = actor?.kind === 'patient';
    const profileLink = signedIn ? '/my' : '/verify?returnTo=%2Fmy';
    const page = (href: string) => path === href || path.startsWith(href + '/') ? 'page' as const : undefined;
    return <div className={cn('patient-frame', path === '/' && 'veya-home-frame', path === '/assistant' && 'veya-assistant-frame')}>
        <a className="veya-skip" href="#main-content">Skip to content</a>
        <header className="patient-header veya-navbar"><div className="patient-header-inner">
            <Brand />
            <nav className={cn('patient-nav', open && 'is-open')} aria-label="Patient navigation">
                <Link href="/doctors" aria-current={page('/doctors')}>Care team</Link>
                <Link href="/book" aria-current={page('/book')}>Book manually</Link>
                <Link href="/help" aria-current={page('/help')}>Raise a request</Link>
                <Link href="/my/requests" aria-current={page('/my/requests')}>Track requests</Link>
            </nav>
            <div className="header-actions">
                <Link href={profileLink} className="veya-account" aria-label={signedIn ? 'My profile' : 'Sign in'}><UserRound size={17}/><span>{signedIn ? 'My profile' : 'Sign in'}</span></Link>
                <Link href="/assistant" className="btn primary header-book"><AudioLines size={17}/><span>Book with voice</span></Link>
                <button className="icon-button mobile-menu" aria-expanded={open} aria-label={open ? 'Close navigation' : 'Open navigation'} onClick={() => setOpen(!open)}>{open ? <X size={22}/> : <Menu size={22}/>}</button>
            </div>
        </div></header>
        <main className="patient-content" id="main-content">{children}</main>
        <footer className="clinic-footer veya-footer">
            <div><Brand/><p>Clinic appointments and support</p>{clinic?.demo && <span className="demo-tag">Fictional clinic demo</span>}</div>
            <div><strong>Clinic information</strong>{clinic && <><p><MapPin size={15}/>{clinic.address}</p><p><Clock3 size={15}/>{clinic.hoursLabel}</p><p><Phone size={15}/>{clinic.phone}</p></>}</div>
            <div className="footer-links"><Link href="/my">My profile</Link><Link href="/privacy">Privacy & voice choices</Link><Link href="/help">Raise a request</Link><Link href="/staff/sign-in">Staff workspace <ArrowUpRight size={14}/></Link></div>
            <div className="footer-bottom">© {new Date().getFullYear()} Veya · For immediate help in India, call 112.</div>
        </footer>
    </div>;
}

export function PageLoading() {
    return <div className="page-container" role="status" aria-label="Loading"><Skeleton className="mb-4 h-8 w-56"/><Skeleton className="mb-8 h-4 w-80"/><div className="grid gap-4 md:grid-cols-3">{[1, 2, 3].map(item => <Skeleton key={item} className="h-56 w-full"/>)}</div></div>;
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
    return <div className="error-box" role="alert"><strong>Something went wrong</strong><p>{message}</p>{retry && <button className="btn outline" onClick={retry}>Retry</button>}</div>;
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
    return <div className="empty-state"><CalendarDays size={28}/><h3>{title}</h3>{children}</div>;
}

export function Status({ value }: { value: string }) {
    return <span className={cn('record-status', value)}>{value.replaceAll('_', ' ')}</span>;
}
