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
          className="h-12 w-full rounded-lg border border-[#D5D3CC] bg-white text-center font-mono text-lg font-medium text-[#0B0B0C] transition focus:border-[#0B0B0C] focus:outline-none focus:ring-2 focus:ring-[#0B0B0C]/15 disabled:opacity-60"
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
    <div className="bg-[#FDFCFC] px-4 py-6 sm:py-8">
      <div className="mx-auto max-w-md">
        <div className="rounded-2xl border border-[#E8E7E2] bg-white p-6 sm:p-7">
          <span className="mb-4 grid size-10 place-items-center rounded-full bg-[#F4F3F0] text-[#0B0B0C]" aria-hidden="true">
            <ShieldCheck size={20} />
          </span>
          <p className="text-xs font-medium text-[#787771]">Patient verification</p>
          <h1 className="mt-2 font-display text-3xl font-normal tracking-[-0.025em] text-[#0B0B0C]">
            {actor?.kind === 'patient'
              ? 'You’re verified.'
              : challenge
              ? 'Check your email.'
              : 'Confirm it’s you.'}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#5C5B57]">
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
    <div className="bg-[#FDFCFC] px-4 py-5 sm:py-7">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-2xl border border-[#E8E7E2] bg-white lg:grid-cols-2">
        {/* Left photographic cinema panel (Sesame / ElevenLabs quiet confidence) */}
        <aside className="relative hidden min-h-[450px] flex-col justify-between overflow-hidden bg-[#0D0C0B] p-7 text-white lg:flex">
          <img
            src="/images/clinic-space.jpg"
            alt="Veya Clinic interior lounge"
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D0C0B] via-[#0D0C0B]/45 to-[#0D0C0B]/40" />

          <div className="relative z-10">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
              <Stethoscope size={13} aria-hidden="true" />
              Staff workspace
            </span>
            <h2 className="mt-6 font-display text-3xl font-normal leading-snug tracking-[-0.02em] text-white">
              One clinic.
              <br />
              One shared calendar.
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/80">
              Coordinate arrivals, doctor consultations, billing requests, and operational signals with role-scoped access.
            </p>
          </div>

          <ul className="relative z-10 space-y-2.5 text-xs text-white/80">
            <li className="flex items-center gap-2.5">
              <CalendarDays size={14} className="shrink-0 text-[#F2E6D7]" aria-hidden="true" />
              Real-time sync with voice &amp; manual bookings
            </li>
            <li className="flex items-center gap-2.5">
              <Lock size={14} className="shrink-0 text-[#F2E6D7]" aria-hidden="true" />
              Role-protected records &amp; audit trail
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck size={14} className="shrink-0 text-[#F2E6D7]" aria-hidden="true" />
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
          <span className="mb-4 grid size-10 place-items-center rounded-full bg-[#F4F3F0] text-[#0B0B0C] lg:hidden" aria-hidden="true">
            <Stethoscope size={19} />
          </span>
          <p className="text-xs font-medium text-[#787771]">Veya Clinic · Staff workspace</p>
          <h1 className="mt-2 font-display text-3xl font-normal tracking-[-0.025em] text-[#0B0B0C]">
            Sign in to workspace
          </h1>
          <p className="mt-2 text-sm text-[#5C5B57]">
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
