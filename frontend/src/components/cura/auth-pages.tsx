'use client';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, ArrowLeft, ShieldCheck, Mail, CheckCircle2, Stethoscope } from 'lucide-react';
import { api, Actor, ApiError } from '@/api/clinic';
import { useClinic, ErrorBox } from './provider';
export function VerifyPage({ returnTo = '/book', onVerified }: {
    returnTo?: string;
    onVerified?: () => void;
}) {
    const router = useRouter();
    const { actor, refresh } = useClinic();
    const [contact, setContact] = useState('');
    const [challenge, setChallenge] = useState<{
        challengeId: string;
        demo: boolean;
        demoCode?: string;
    } | null>(null);
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const sentAt = useRef(0);
    const [countdown, setCountdown] = useState(0);
    const safeReturn = /^\/(assistant|book|my|help)(\/|\?|$)/.test(returnTo) ? returnTo : '/book';
    useEffect(() => { const t = window.setInterval(() => setCountdown(Math.max(0, 30 - Math.floor((Date.now() - sentAt.current) / 1000))), 1000); return () => window.clearInterval(t); }, []);
    async function send() { setBusy(true); setError(''); try {
        const c = await api<{
            challengeId: string;
            demo: boolean;
            demoCode?: string;
        }>('/auth/code', { method: 'POST', body: { contact } });
        setChallenge(c);
        sentAt.current = Date.now();
        setCountdown(30);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Could not send code');
    }
    finally {
        setBusy(false);
    } }
    async function verify() { setBusy(true); setError(''); try {
        await api('/auth/verify', { method: 'POST', body: { challengeId: challenge!.challengeId, code } });
        await refresh();
        if (onVerified) onVerified();
        else router.push(safeReturn);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Verification failed');
    }
    finally {
        setBusy(false);
    } }
    return <div className="verification-wrap"><div className="verification-card"><span className="verification-icon"><ShieldCheck size={29}/></span><span className="eyebrow">A SMALL STEP FOR YOUR PRIVACY</span><h1>{actor?.kind === 'patient' ? 'You’re verified.' : challenge ? 'Check your email.' : 'Let’s make sure it’s you.'}</h1><p>{actor?.kind === 'patient' ? 'Your clinic choices are ready where you left them.' : challenge ? `Enter the six-digit code for ${contact}. Your booking choices are kept.` : 'Browse freely. Verify your email before confirming a visit or opening private clinic records.'}</p>{actor?.kind === 'patient' ? <Link href={safeReturn} className="btn primary">Continue <ArrowRight size={17}/></Link> : <form onSubmit={e => { e.preventDefault(); void (challenge ? verify() : send()); }}>{challenge ? <><label htmlFor="code">Verification code</label><input id="code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" className="code-input" required minLength={6}/>{challenge.demo && <div className="demo-auth-box"><strong>Local demo delivery — no email was sent</strong><p>Use code <b>{challenge.demoCode}</b>. Real delivery must be configured before a clinic pilot.</p></div>}<button className="btn primary full" disabled={busy || code.length !== 6}>{busy ? 'Verifying…' : 'Verify & continue'} <ArrowRight size={17}/></button><div className="verify-secondary"><button type="button" onClick={() => { setChallenge(null); setCode(''); }}>Edit email</button><button type="button" disabled={busy || countdown > 0} onClick={() => void send()}>Resend{countdown > 0 ? ` in ${countdown}s` : ''}</button></div></> : <><label htmlFor="contact">Your email</label><div className="input-icon"><Mail size={18}/><input type="email" id="contact" autoComplete="email" placeholder="you@example.com" value={contact} onChange={e => setContact(e.target.value)} required/></div><button className="btn primary full" disabled={busy || !contact}>{busy ? 'Sending…' : 'Send verification code'} <ArrowRight size={17}/></button></>}</form>}{error && <ErrorBox message={error}/>}<p className="fine-print">A shared email does not give access to another person’s history. For existing reception bookings or caregiver access, reception will check your relationship.</p><Link className="text-link" href="/clinic">Need help? Contact reception</Link></div><Link className="text-link" href={safeReturn}><ArrowLeft size={16}/>Back to my choices</Link></div>;
}
export function StaffSignIn() { const router = useRouter(); const { refresh, demoAuth } = useClinic(); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); return <div className="verification-wrap"><form className="verification-card" onSubmit={e => { e.preventDefault(); setBusy(true); setError(''); void api<{
    actor: Actor;
}>('/auth/staff', { method: 'POST', body: { email, password } }).then(async () => { await refresh(); router.push('/staff'); }).catch(e => setError(e instanceof ApiError ? e.message : 'Sign-in unavailable')).finally(() => setBusy(false)); }}><span className="verification-icon"><Stethoscope size={28}/></span><span className="eyebrow">CURA AI · CLINIC WORKSPACE</span><h1>A good day of care starts here.</h1><p>Sign in with your clinic account. Your role determines which records and actions are available.</p><label htmlFor="staff-email">Staff email</label><input id="staff-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" required/><label htmlFor="staff-password">Password</label><input id="staff-password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required/><button className="btn primary full" disabled={busy}>{busy ? 'Signing in…' : 'Open workspace'} <ArrowRight size={17}/></button>{error && <ErrorBox message={error}/>} {demoAuth && <div className="demo-auth-box"><strong><CheckCircle2 size={16}/>Fictional development accounts</strong><p>reception@cura.demo · clinical@cura.demo · billing@cura.demo · records@cura.demo · manager@cura.demo</p><p>Password: <b>CuraDemo!2026</b></p><small>Demo accounts are disabled in production.</small></div>}<Link className="text-link" href="/">← Back to the patient website</Link></form></div>; }
