'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Mail,
  CheckCircle2,
  Stethoscope,
  CalendarDays,
  Lock,
} from 'lucide-react';
import { api, Actor, ApiError } from '@/api/clinic';
import { useClinic, ErrorBox } from './provider';

/** Segmented 6-digit OTP input inspired by shadcn/ui otp-01 (zero extra dependencies). */
function OtpCodeInput({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');

  function updateAt(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = digits.map((d, i) => (i === index ? '' : d)).join('');
      onChange(next);
      return;
    }
    if (cleaned.length > 1) {
      const merged = cleaned.slice(0, 6);
      onChange(merged);
      inputsRef.current[Math.min(5, merged.length - 1)]?.focus();
      return;
    }
    const nextDigits = [...digits];
    nextDigits[index] = cleaned;
    onChange(nextDigits.join(''));
    if (index < 5) inputsRef.current[index + 1]?.focus();
  }

  return (
    <div className="grid grid-cols-6 gap-2" role="group" aria-label="Six-digit verification code">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={el => {
            inputsRef.current[index] = el;
          }}
          id={index === 0 ? 'code' : undefined}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${index + 1} of 6`}
          maxLength={6}
          disabled={disabled}
          value={digit}
          onChange={e => updateAt(index, e.target.value)}
          onPaste={e => {
            e.preventDefault();
            const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
            if (pasted) {
              onChange(pasted);
              inputsRef.current[Math.min(5, pasted.length - 1)]?.focus();
            }
          }}
          onKeyDown={e => {
            if (e.key === 'Backspace' && !digit && index > 0) {
              inputsRef.current[index - 1]?.focus();
            } else if (e.key === 'ArrowLeft' && index > 0) {
              inputsRef.current[index - 1]?.focus();
            } else if (e.key === 'ArrowRight' && index < 5) {
              inputsRef.current[index + 1]?.focus();
            }
          }}
          className="h-12 w-full rounded-lg border border-[#CBD5E1] bg-white text-center font-mono text-lg font-semibold text-[#0F172A] transition focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 disabled:opacity-60"
        />
      ))}
    </div>
  );
}

export function VerifyPage({
  returnTo = '/book',
  onVerified,
}: {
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

  useEffect(() => {
    const t = window.setInterval(
      () => setCountdown(Math.max(0, 30 - Math.floor((Date.now() - sentAt.current) / 1000))),
      1000
    );
    return () => window.clearInterval(t);
  }, []);

  async function send() {
    setBusy(true);
    setError('');
    try {
      const c = await api<{ challengeId: string; demo: boolean; demoCode?: string }>('/auth/code', {
        method: 'POST',
        body: { contact },
      });
      setChallenge(c);
      sentAt.current = Date.now();
      setCountdown(30);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send code');
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError('');
    try {
      await api('/auth/verify', {
        method: 'POST',
        body: { challengeId: challenge!.challengeId, code },
      });
      await refresh();
      if (onVerified) onVerified();
      else router.push(safeReturn);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verification failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-[#F8FAFC] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-md">
        <div className="rounded-[24px] border border-[#E2E8F0] bg-white p-6 shadow-[0_12px_32px_rgba(15,23,42,0.06)] sm:p-8">
          <span className="mb-4 grid size-11 place-items-center rounded-2xl bg-[#EFF6FF] text-[#2563EB]" aria-hidden="true">
            <ShieldCheck size={21} />
          </span>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2563EB]">Patient verification</p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-[#0F172A]">
            {actor?.kind === 'patient'
              ? 'You’re verified.'
              : challenge
              ? 'Check your email.'
              : 'Confirm it’s you.'}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#475569]">
            {actor?.kind === 'patient'
              ? 'Your clinic choices are ready where you left them.'
              : challenge
              ? `Enter the six-digit code for ${contact}. Your booking choices are kept.`
              : 'Browse freely. Verify your email before confirming a visit or opening private clinic records.'}
          </p>

          {actor?.kind === 'patient' ? (
            <Link href={safeReturn} className="btn primary full mt-6">
              Continue <ArrowRight size={16} />
            </Link>
          ) : (
            <form
              className="mt-5"
              onSubmit={e => {
                e.preventDefault();
                void (challenge ? verify() : send());
              }}
            >
              {challenge ? (
                <>
                  <label htmlFor="code">Six-digit verification code</label>
                  <OtpCodeInput value={code} onChange={setCode} disabled={busy} />
                  {challenge.demo && (
                    <div className="demo-auth-box">
                      <strong>Local demo delivery — no email was sent</strong>
                      <p>
                        Use code <b className="tabular-nums">{challenge.demoCode}</b>. Real email delivery must be configured before a clinic pilot.
                      </p>
                    </div>
                  )}
                  <button className="btn primary full mt-5" disabled={busy || code.length !== 6}>
                    {busy ? 'Verifying…' : 'Verify & continue'} <ArrowRight size={16} />
                  </button>
                  <div className="verify-secondary">
                    <button
                      type="button"
                      onClick={() => {
                        setChallenge(null);
                        setCode('');
                      }}
                    >
                      Edit email
                    </button>
                    <button type="button" disabled={busy || countdown > 0} onClick={() => void send()}>
                      Resend{countdown > 0 ? ` in ${countdown}s` : ''}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <label htmlFor="contact">Your email</label>
                  <div className="input-icon">
                    <Mail size={17} aria-hidden="true" />
                    <input
                      type="email"
                      id="contact"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={contact}
                      onChange={e => setContact(e.target.value)}
                      required
                    />
                  </div>
                  <button className="btn primary full mt-5" disabled={busy || !contact}>
                    {busy ? 'Sending…' : 'Send verification code'} <ArrowRight size={16} />
                  </button>
                </>
              )}
            </form>
          )}
          {error && <ErrorBox message={error} />}
          <p className="fine-print mt-5">
            A shared email does not give access to another person’s history. For existing reception bookings or caregiver access, reception will verify your relationship.
          </p>
          <Link className="text-link mt-3" href="/clinic">
            Need help? Contact reception
          </Link>
        </div>
        <div className="mt-5 text-center">
          <Link className="text-link" href={safeReturn}>
            <ArrowLeft size={15} /> Back to my choices
          </Link>
        </div>
      </div>
    </div>
  );
}

export function StaffSignIn() {
  const router = useRouter();
  const { refresh, demoAuth } = useClinic();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  return (
    <div className="bg-[#F4F6F8] px-4 py-6 sm:py-10">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-[24px] border border-[#E2E8F0] bg-white shadow-[0_14px_38px_rgba(15,23,42,0.06)] lg:grid-cols-2">
        {/* Left photographic slate panel (Reference C operational workspace) */}
        <aside className="relative hidden min-h-[450px] flex-col justify-between overflow-hidden bg-[#0F172A] p-8 text-white lg:flex">
          <img
            src="/images/clinic-space.jpg"
            alt="Veya Clinic interior lounge"
            className="absolute inset-0 h-full w-full object-cover opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A] via-[#0F172A]/55 to-[#0F172A]/45" />

          <div className="relative z-10">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md">
              <Stethoscope size={13} aria-hidden="true" />
              Staff workspace
            </span>
            <h2 className="mt-6 font-display text-3xl font-bold leading-snug tracking-[-0.02em] text-white">
              One clinic.
              <br />
              One shared calendar.
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#CBD5E1]">
              Coordinate arrivals, doctor consultations, billing requests, and operational signals with role-scoped access.
            </p>
          </div>

          <ul className="relative z-10 space-y-2.5 text-xs text-[#E2E8F0]">
            <li className="flex items-center gap-2.5">
              <CalendarDays size={14} className="shrink-0 text-[#60A5FA]" aria-hidden="true" />
              Real-time sync with voice &amp; manual bookings
            </li>
            <li className="flex items-center gap-2.5">
              <Lock size={14} className="shrink-0 text-[#60A5FA]" aria-hidden="true" />
              Role-protected records &amp; audit trail
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck size={14} className="shrink-0 text-[#60A5FA]" aria-hidden="true" />
              Zero patient audio or transcripts retained
            </li>
          </ul>
        </aside>

        {/* Right sign-in form */}
        <form
          className="flex flex-col justify-center p-6 sm:p-8"
          onSubmit={e => {
            e.preventDefault();
            setBusy(true);
            setError('');
            void api<{ actor: Actor }>('/auth/staff', { method: 'POST', body: { email, password } })
              .then(async () => {
                await refresh();
                router.push('/staff');
              })
              .catch(e => setError(e instanceof ApiError ? e.message : 'Sign-in unavailable'))
              .finally(() => setBusy(false));
          }}
        >
          <span className="mb-4 grid size-11 place-items-center rounded-2xl bg-[#EFF6FF] text-[#2563EB] lg:hidden" aria-hidden="true">
            <Stethoscope size={19} />
          </span>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2563EB]">Veya Clinic · Staff workspace</p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-[#0F172A]">
            Sign in to workspace
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            Your clinic role determines which records and actions are available.
          </p>
          <label htmlFor="staff-email">Staff email</label>
          <input
            id="staff-email"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            autoComplete="username"
            required
          />
          <label htmlFor="staff-password">Password</label>
          <input
            id="staff-password"
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
          <button className="btn primary full mt-6" disabled={busy || !email.trim() || !password}>
            {busy ? 'Signing in…' : 'Open workspace'} <ArrowRight size={16} />
          </button>
          {error && <ErrorBox message={error} />}
          {demoAuth && (
            <div className="demo-auth-box">
              <strong>
                <CheckCircle2 size={15} /> Fictional development accounts
              </strong>
              <p>
                reception@cura.demo · clinical@cura.demo · billing@cura.demo · records@cura.demo · manager@cura.demo
              </p>
              <p>
                Password: <b>CuraDemo!2026</b>
              </p>
              <small>Demo accounts are disabled in production.</small>
            </div>
          )}
          <Link className="text-link mt-5" href="/">
            <ArrowLeft size={15} /> Back to the patient website
          </Link>
        </form>
      </div>
    </div>
  );
}
