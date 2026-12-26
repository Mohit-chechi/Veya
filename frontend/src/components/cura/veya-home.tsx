'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  CalendarDays,
  CheckCircle2,
  Clock3,
  HeartPulse,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react';
import { useClinic } from './provider';
import { getDoctorPhoto } from './doctor-media';
import { specialtyInfoFor } from './specialties';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

export function VeyaHome() {
  const { clinic, error, refresh } = useClinic();
  const router = useRouter();
  const [selectedDoctor, setSelectedDoctor] = useState('');
  const [selectedDate, setSelectedDate] = useState('');

  const doctors = clinic?.doctors.filter(d => d.active) ?? [];
  const specialties = [...new Set(doctors.map(d => d.specialty))];
  const featuredSpecialties = specialties.slice(0, 6);
  const featuredDoctors = doctors.slice(0, 6);

  function handleQuickBook(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (selectedDoctor) params.set('doctor', selectedDoctor);
    if (selectedDate) params.set('date', selectedDate);
    const qs = params.toString();
    router.push(qs ? `/book?${qs}` : '/book');
  }

  return (
    <div className="bg-[#F8FAFC] text-[#0F172A]">
      {/* 1. HERO — Reference A Blue / Lavender / Coral Gradient Card */}
      <section className="mx-auto w-full max-w-[1280px] px-4 pt-5 sm:px-6 lg:px-8 lg:pt-7">
        <div className="veya-hero-gradient relative overflow-hidden rounded-[28px] px-6 pt-10 pb-8 text-white shadow-[0_24px_60px_rgba(37,99,235,0.16)] sm:px-10 lg:px-14 lg:pt-14 lg:pb-12">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[1.08fr_0.92fr]">
            <div className="relative z-10">
              <p className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-xs font-semibold tracking-wide text-white backdrop-blur-sm">
                {clinic?.name || 'Veya Clinic'}
                {clinic?.demo && <span className="opacity-85">· Demo Preview</span>}
              </p>

              <h1 className="mt-5 font-display text-balance text-[2.35rem] font-bold leading-[1.06] tracking-[-0.03em] text-white sm:text-[3.1rem] lg:text-[3.45rem]">
                Thoughtful Care,
                <br />
                Booked in Minutes
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-white/90 sm:text-[1.05rem]">
                {clinic?.tagline || 'Good care starts with being heard.'} Discover doctors, explore health topics by body area, and book by form or live voice in Hindi, Hinglish, or English.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/book"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#2563EB] px-6 text-sm font-semibold text-white shadow-md transition hover:bg-[#1D4ED8]"
                >
                  Book Appointment
                  <ArrowRight size={16} />
                </Link>
                <Link
                  href="/assistant"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-white/35 bg-white/15 px-6 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/25"
                >
                  <AudioLines size={16} />
                  Talk to Veya
                </Link>
              </div>

              {/* Honest verified clinic facts only (no fake 96% or ICU metrics) */}
              <div className="mt-8 grid max-w-lg grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/20 bg-white/15 px-4 py-3 backdrop-blur-md">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/80">
                    Languages Supported
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    {clinic?.languages?.join(' · ') || 'English · Hindi · Hinglish'}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/20 bg-white/15 px-4 py-3 backdrop-blur-md">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/80">
                    Active Care Team
                  </p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-white">
                    {doctors.length > 0 ? `${doctors.length} physicians · ${specialties.length} specialties` : 'Configured by clinic'}
                  </p>
                </div>
              </div>
            </div>

            {/* Real Unsplash clinician portrait (no AI-generated images) */}
            <div className="relative mx-auto w-full max-w-[440px]">
              <div className="relative overflow-hidden rounded-[24px] border border-white/30 bg-white/95 shadow-2xl">
                <img
                  src="/images/doctor-naina.jpg"
                  alt="Smiling clinician standing in a bright studio (representative demo photo)"
                  className="aspect-[4/4.6] w-full object-cover object-top"
                />
              </div>
              <div className="absolute -bottom-3 left-4 right-4 flex items-center justify-between gap-2 rounded-2xl border border-white/60 bg-white/95 px-4 py-2.5 text-[#0F172A] shadow-lg backdrop-blur">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB]">
                    <CalendarDays size={16} />
                  </span>
                  <div className="text-xs">
                    <strong className="block font-semibold">Live IST Calendar</strong>
                    <span className="text-[#64748B]">Shared by web, voice &amp; desk</span>
                  </div>
                </div>
                <Link href="/doctors" className="text-xs font-semibold text-[#2563EB] hover:underline">
                  Doctors →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="mx-auto mt-6 max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900" role="alert">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-semibold hover:bg-amber-100"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* 2. Subtle Editorial Watermark Strip */}
      <div aria-hidden="true" className="mx-auto max-w-[1280px] overflow-hidden px-4 py-7 text-center select-none">
        <p className="font-display text-3xl font-extrabold uppercase tracking-[0.22em] text-[#E2E8F0] sm:text-5xl">
          VEYA CLINIC <span className="text-[#BFDBFE]">✦</span> BENGALURU
        </p>
      </div>

      {/* 3. About / Split Clinic Photo Section */}
      <section className="mx-auto w-full max-w-[1280px] px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="relative overflow-hidden rounded-[24px] border border-[#E2E8F0] bg-white shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
            <img
              src="/images/clinic-hospital.jpg"
              alt="Modern bright outpatient hospital exterior (representative photo)"
              className="aspect-[16/11] w-full object-cover"
            />
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2563EB]">
              Patient-first outpatient care
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-[2.25rem]">
              Simple Booking, Clear Steps, Private Records
            </h2>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#475569]">
              Every booking — whether completed manually, through live voice with Veya, or at the reception desk — writes to the exact same clinic schedule.
            </p>

            <ul className="mt-6 space-y-3 text-sm font-medium text-[#0F172A]">
              {[
                'One shared booking draft across voice, typing, and slot clicks',
                'Explicit review and confirmation before anything is booked',
                'Zero raw clinic audio or full transcripts saved',
                'Role-separated staff workflows with trackable support requests',
              ].map(point => (
                <li key={point} className="flex items-start gap-2.5">
                  <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[#2563EB]" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/services"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[#2563EB] px-5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
              >
                Explore Services <ArrowRight size={15} />
              </Link>
              <Link
                href="/body-guide"
                className="inline-flex h-10 items-center gap-2 rounded-full border border-[#CBD5E1] bg-white px-5 text-sm font-semibold text-[#0F172A] transition hover:bg-[#F8FAFC]"
              >
                Explore Body Guide
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Services Section — Reference A Ice-Blue Panel (real specialties only) */}
      <section className="mx-auto mt-6 w-full max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="veya-ice-panel rounded-[28px] border border-[#DBEAFE] px-6 py-12 sm:px-10 lg:px-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2563EB]">
                Our specialties
              </p>
              <h2 className="mt-1.5 font-display text-2xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-3xl">
                Explore Clinic Services
              </h2>
            </div>
            <Link
              href="/services"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-white px-4 text-xs font-semibold text-[#1D4ED8] transition hover:bg-[#EFF6FF]"
            >
              View All{specialties.length > 6 ? ` ${specialties.length}` : ''} <ArrowRight size={14} />
            </Link>
          </div>

          {featuredSpecialties.length > 0 ? (
            <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {featuredSpecialties.map((specialty, idx) => {
                const info = specialtyInfoFor(specialty);
                const photo = info?.image || null;
                const summary =
                  info?.summary || 'In-person clinic consultations with published fees and live scheduling.';
                const matchingDocs = doctors.filter(d => d.specialty === specialty);
                const highlighted = idx === 1;

                return (
                  <article
                    key={specialty}
                    className={
                      highlighted
                        ? 'veya-hero-gradient flex flex-col justify-between overflow-hidden rounded-[22px] p-6 text-white shadow-[0_14px_34px_rgba(37,99,235,0.18)]'
                        : 'flex flex-col overflow-hidden rounded-[22px] border border-[#E2E8F0] bg-white shadow-[0_10px_30px_rgba(15,23,42,0.04)]'
                    }
                  >
                    {!highlighted && photo && (
                      <div className="overflow-hidden border-b border-[#F1F5F9]">
                        <img
                          src={photo}
                          alt={`${specialty} clinic care (representative photo)`}
                          className="h-44 w-full object-cover object-top"
                        />
                      </div>
                    )}
                    <div className={highlighted ? 'flex h-full flex-col justify-between' : 'flex flex-1 flex-col p-6'}>
                      <div>
                        <span
                          className={
                            highlighted
                              ? 'inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur'
                              : 'inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]'
                          }
                        >
                          <Stethoscope size={19} />
                        </span>
                        <h3
                          className={
                            highlighted
                              ? 'mt-4 font-display text-xl font-bold text-white'
                              : 'mt-4 font-display text-lg font-bold text-[#0F172A]'
                          }
                        >
                          {specialty}
                        </h3>
                        <p
                          className={
                            highlighted
                              ? 'mt-2 text-sm leading-relaxed text-white/90'
                              : 'mt-2 text-sm leading-relaxed text-[#475569]'
                          }
                        >
                          {summary}
                        </p>
                      </div>

                      <div className="mt-5 flex items-center justify-between pt-3 text-xs font-semibold">
                        <span className={highlighted ? 'text-white/85 tabular-nums' : 'text-[#64748B] tabular-nums'}>
                          {matchingDocs.length} physician{matchingDocs.length > 1 ? 's' : ''}
                        </span>
                        <Link
                          href={`/doctors?specialty=${encodeURIComponent(specialty)}`}
                          className={
                            highlighted
                              ? 'inline-flex items-center gap-1 text-white hover:underline'
                              : 'inline-flex items-center gap-1 text-[#2563EB] hover:underline'
                          }
                        >
                          Find doctors <ArrowRight size={14} />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="mt-8 rounded-2xl border border-[#DBEAFE] bg-white p-8 text-center text-sm text-[#475569]">
              No clinic services are currently published. Check back shortly or contact reception.
            </div>
          )}
        </div>
      </section>

      {/* 5. Featured Doctors — Real Active Physicians, Zero Fake Ratings */}
      <section className="mx-auto w-full max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2563EB]">
              Our specialists
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-3xl">
              Meet the Care Team
            </h2>
          </div>
          <Link
            href="/doctors"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
          >
            All{doctors.length > 6 ? ` ${doctors.length}` : ''} Doctors <ArrowRight size={14} />
          </Link>
        </div>

        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {featuredDoctors.map(doctor => {
            const photo = getDoctorPhoto(doctor);
            return (
              <article
                key={doctor.id}
                className="flex flex-col overflow-hidden rounded-[22px] border border-[#E2E8F0] bg-white p-3.5 shadow-[0_10px_30px_rgba(15,23,42,0.05)] transition hover:-translate-y-0.5 hover:shadow-[0_16px_38px_rgba(37,99,235,0.1)]"
              >
                <div className="overflow-hidden rounded-[16px] bg-[linear-gradient(155deg,#DBEAFE_0%,#EDE9FE_55%,#FCE7F3_100%)]">
                  {photo ? (
                    <img
                      src={photo}
                      alt={`${doctor.name} (${clinic?.demo ? 'representative demo photo' : doctor.specialty})`}
                      className="aspect-[4/3.6] w-full object-cover object-top"
                    />
                  ) : (
                    <div className="flex aspect-[4/3.6] w-full flex-col items-center justify-center gap-1.5 font-display text-3xl font-bold text-[#1D4ED8]">
                      <span>{doctor.initials}</span>
                      {doctor.demo && (
                        <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                          Demo profile
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col px-1.5 pt-4 pb-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex w-fit rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D4ED8]">
                      {doctor.specialty}
                    </span>
                    {doctor.demo && (
                      <span className="inline-flex w-fit rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                        Demo
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2.5 font-display text-lg font-bold text-[#0F172A]">
                    <Link href={`/doctors/${doctor.id}`} className="hover:text-[#2563EB]">
                      {doctor.name}
                    </Link>
                  </h3>
                  <p className="mt-1 text-xs text-[#64748B]">
                    {doctor.demo && doctor.experience === 0
                      ? `${doctor.qualifications} · Sample demo schedule`
                      : `${doctor.qualifications} · ${doctor.experience} yrs experience`}
                  </p>
                  <p className="mt-2 text-xs font-medium text-[#475569] tabular-nums">
                    {doctor.languages.join(' · ')} · Consultation ₹{doctor.fees.consultation}
                  </p>

                  <div className="mt-4 flex items-center gap-2 pt-2">
                    <Link
                      href={`/book?doctor=${encodeURIComponent(doctor.id)}`}
                      className="inline-flex h-9 flex-1 items-center justify-center rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
                    >
                      Book Visit
                    </Link>
                    <Link
                      href={`/doctors/${doctor.id}`}
                      aria-label={`View ${doctor.name}'s profile`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E2E8F0] text-[#0F172A] transition hover:bg-[#F8FAFC]"
                    >
                      <ArrowUpRight size={15} />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 6. Booking Entry Panel — Reference A Ice-Blue Split Card */}
      <section className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="veya-ice-panel grid items-center gap-10 rounded-[28px] border border-[#DBEAFE] px-6 py-12 sm:px-10 lg:grid-cols-[1.05fr_0.95fr] lg:px-12">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2563EB]">
              Book online
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-3xl">
              Schedule Your Appointment in Minutes
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#475569]">
              Choose a doctor and live IST slot manually, or speak in Hindi, Hinglish, or English while the exact same booking draft updates on screen.
            </p>

            <ol className="mt-6 space-y-4">
              {[
                { step: '01', title: 'Choose your doctor or explore body areas', text: 'Filter by specialty, language, or published fee.' },
                { step: '02', title: 'Pick a live time slot (form or voice)', text: 'Every slot comes directly from the clinic calendar.' },
                { step: '03', title: 'Verify email OTP & confirm explicitly', text: 'Receive a server-confirmed reference you can manage anytime.' },
              ].map(item => (
                <li key={item.step} className="flex items-start gap-3.5">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-xs font-bold tabular-nums text-white">
                    {item.step}
                  </span>
                  <div>
                    <strong className="block text-sm font-semibold text-[#0F172A]">{item.title}</strong>
                    <span className="text-xs text-[#64748B]">{item.text}</span>
                  </div>
                </li>
              ))}
            </ol>

            {/* Emergency gradient banner (matches Reference A hotline slot cleanly) */}
            <div className="veya-hero-gradient mt-7 rounded-2xl p-5 text-white shadow-md">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/85">
                Emergency in India
              </p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums">Call 112</p>
              <p className="mt-1 text-xs leading-relaxed text-white/90">
                An appointment or support request is not emergency care. Reception: {clinic?.phone || '+91 80 5550 0123'}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleQuickBook}
            className="rounded-[24px] border border-[#E2E8F0] bg-white p-6 shadow-[0_14px_40px_rgba(15,23,42,0.06)] sm:p-8"
          >
            <h3 className="font-display text-xl font-bold text-[#0F172A]">Start a Booking</h3>
            <p className="mt-1 text-xs text-[#64748B]">No account required to browse live availability.</p>

            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="quick-doctor" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.05em] text-[#475569]">
                  Preferred Doctor
                </label>
                <div className="relative">
                  <UserRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                  <select
                    id="quick-doctor"
                    value={selectedDoctor}
                    onChange={e => setSelectedDoctor(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[#CBD5E1] bg-white pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                  >
                    <option value="">Any active doctor</option>
                    {doctors.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.name} · {d.specialty} (₹{d.fees.consultation})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="quick-date" className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.05em] text-[#475569]">
                  Preferred Date
                </label>
                <div className="relative">
                  <CalendarDays size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                  <input
                    id="quick-date"
                    type="date"
                    value={selectedDate}
                    onChange={e => setSelectedDate(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[#CBD5E1] bg-white pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#2563EB] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8]"
              >
                Check Live Slots <ArrowRight size={16} />
              </button>

              <Link
                href={selectedDoctor ? `/assistant?doctor=${encodeURIComponent(selectedDoctor)}` : '/assistant'}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-5 text-sm font-semibold text-[#1D4ED8] transition hover:bg-[#DBEAFE]"
              >
                <AudioLines size={16} /> Or Book by Voice with Veya
              </Link>
            </div>
          </form>
        </div>
      </section>

      {/* 7. Why Veya — 3×2 Hairline Feature Grid (Honest Capabilities Only) */}
      <section className="mx-auto w-full max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2563EB]">
              Built for trust
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-3xl">
              Why Patients Use Veya
            </h2>
          </div>
          <p className="max-w-md text-sm text-[#64748B]">
            Every capability below is wired directly to the clinic backend — no mock dashboards or hidden voice recording.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: AudioLines, title: 'Voice + Manual Together', desc: 'Speak in Hindi, Hinglish, or English while tapping real calendar slots in the same draft.', href: '/assistant' },
            { icon: ShieldCheck, title: 'Zero Saved Audio', desc: 'Clinic voice sessions never store raw audio or full transcripts in MongoDB or browser storage.', href: '/privacy' },
            { icon: HeartPulse, title: 'Educational Body Guide', desc: 'Browse clinic intake body areas to find relevant specialties — never an automated diagnosis.', href: '/body-guide' },
            { icon: CalendarDays, title: 'Server-Verified Slots', desc: 'Confirmation only happens after explicit review and server verification prevents double-booking.', href: '/book' },
            { icon: MessageSquare, title: 'Tracked Support Help', desc: 'Raise billing, scheduling, records, or clinical callback requests with role-isolated queues.', href: '/help' },
            { icon: Phone, title: 'Direct Clinic Reception', desc: `Reach reception at ${clinic?.phone || '+91 80 5550 0123'} anytime during opening hours.`, href: '/clinic' },
          ].map(({ icon: Icon, title, desc, href }) => (
            <Link
              key={title}
              href={href}
              className="group rounded-2xl border border-[#E2E8F0] bg-white p-6 transition hover:border-[#BFDBFE] hover:shadow-[0_10px_28px_rgba(37,99,235,0.08)]"
            >
              <div className="flex items-start justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
                  <Icon size={18} />
                </span>
                <ArrowUpRight size={16} className="text-[#94A3B8] transition group-hover:text-[#2563EB]" />
              </div>
              <h3 className="mt-4 font-display text-base font-bold text-[#0F172A]">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">{desc}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* 8. FAQs */}
      {clinic?.faqs && clinic.faqs.length > 0 && (
        <section className="mx-auto w-full max-w-[900px] px-4 pb-12 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2563EB]">FAQ</p>
            <h2 className="mt-1.5 font-display text-2xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-3xl">
              Common Questions
            </h2>
          </div>

          <Accordion type="single" collapsible className="mt-7 rounded-2xl border border-[#E2E8F0] bg-white px-6 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
            {clinic.faqs.map((faq, idx) => (
              <AccordionItem key={faq.question} value={`faq-${idx}`} className="border-[#E2E8F0]">
                <AccordionTrigger className="py-4 text-left text-sm font-semibold text-[#0F172A] hover:no-underline">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="pb-4 text-sm leading-relaxed text-[#475569]">
                  {faq.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      )}

      {/* 9. Final Gradient CTA Banner (replaces fake metrics banner with real booking CTA) */}
      <section className="mx-auto w-full max-w-[1280px] px-4 pb-4 sm:px-6 lg:px-8">
        <div className="veya-hero-gradient flex flex-col items-start justify-between gap-6 rounded-[28px] px-7 py-10 text-white shadow-[0_20px_50px_rgba(37,99,235,0.16)] md:flex-row md:items-center md:px-12">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-[-0.02em] sm:text-3xl">
              Ready to Book Your Visit?
            </h2>
            <p className="mt-2 max-w-xl text-sm text-white/90">
              <MapPin size={14} className="mr-1 inline" />
              {clinic?.address || 'Bengaluru, Karnataka'} ·{' '}
              <Clock3 size={14} className="mx-1 inline" />
              {clinic?.hoursLabel || 'See Clinic hours'}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/book"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-[#1D4ED8] shadow-sm transition hover:bg-[#EFF6FF]"
            >
              Book Appointment <ArrowRight size={15} />
            </Link>
            <Link
              href="/assistant"
              className="inline-flex h-11 items-center gap-2 rounded-full border border-white/35 bg-white/15 px-6 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/25"
            >
              <AudioLines size={15} /> Talk to Veya
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
