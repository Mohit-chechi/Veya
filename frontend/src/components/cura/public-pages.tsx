'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Clock3,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import type { Doctor } from '@/api/clinic';
import { getDoctorPhoto } from './doctor-media';
import { ErrorBox, PageLoading, useClinic } from './provider';
import { specialtyInfoFor } from './specialties';

function DoctorPortrait({
  doctor,
  large = false,
  demo = false,
}: {
  doctor: Doctor;
  large?: boolean;
  demo?: boolean;
}) {
  const photo = getDoctorPhoto(doctor);
  const frame = large
    ? 'h-48 w-40 overflow-hidden rounded-2xl bg-[linear-gradient(155deg,#DBEAFE_0%,#EDE9FE_55%,#FCE7F3_100%)] shadow-sm'
    : 'aspect-[4/3.4] w-full overflow-hidden rounded-[16px] bg-[linear-gradient(155deg,#DBEAFE_0%,#EDE9FE_55%,#FCE7F3_100%)]';

  if (photo) {
    return (
      <div className={frame}>
        <img
          src={photo}
          alt={`${doctor.name}${demo ? ' (representative demo photo)' : ''}`}
          className="h-full w-full object-cover object-top"
        />
      </div>
    );
  }
  return (
    <div className={`${frame} flex flex-col items-center justify-center gap-1.5 font-display text-3xl font-bold text-[#1D4ED8]`}>
      <span>{doctor.initials}</span>
      {doctor.demo && (
        <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
          No photo · Demo
        </span>
      )}
    </div>
  );
}

export function DoctorCard({ doctor, demo = false }: { doctor: Doctor; demo?: boolean }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-[22px] border border-[#E2E8F0] bg-white p-3.5 shadow-[0_10px_30px_rgba(15,23,42,0.05)] transition hover:-translate-y-0.5 hover:shadow-[0_16px_38px_rgba(37,99,235,0.1)]">
      <DoctorPortrait doctor={doctor} demo={demo} />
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
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#64748B]">{doctor.bio}</p>
        <p className="mt-2.5 text-xs font-medium text-[#475569] tabular-nums">
          {doctor.demo && doctor.experience === 0
            ? `${doctor.qualifications} · ${doctor.languages.join(' · ')}`
            : `${doctor.qualifications} · ${doctor.experience} yrs · ${doctor.languages.join(' · ')}`}
        </p>
        <p className="mt-1 text-xs font-semibold text-[#0F172A] tabular-nums">
          Consultation ₹{doctor.fees.consultation} · Follow-up ₹{doctor.fees.follow_up}
          {doctor.demo && doctor.experience === 0 ? ' · Sample schedule' : ''}
        </p>
        <div className="mt-auto flex items-center gap-2 pt-4">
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
}

function DoctorsDirectoryContent() {
  const { clinic, loading, error, refresh } = useClinic();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [specialty, setSpecialty] = useState(searchParams.get('specialty') || '');
  const [language, setLanguage] = useState(searchParams.get('language') || '');

  useEffect(() => {
    setSearch(searchParams.get('q') || '');
    setSpecialty(searchParams.get('specialty') || '');
    setLanguage(searchParams.get('language') || '');
  }, [searchParams]);

  function updateQuery(next: { q?: string; specialty?: string; language?: string }) {
    const q = next.q ?? search;
    const s = next.specialty ?? specialty;
    const l = next.language ?? language;
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (s) params.set('specialty', s);
    if (l) params.set('language', l);
    const qs = params.toString();
    router.replace(qs ? `/doctors?${qs}` : '/doctors', { scroll: false });
  }

  if (loading) return <PageLoading />;
  if (!clinic) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8">
        <ErrorBox message={error} retry={() => void refresh()} showSupport />
      </div>
    );
  }

  const doctors = clinic.doctors.filter(item => item.active);
  const allSpecialties = [...new Set(doctors.map(d => d.specialty))];
  const allLanguages = [...new Set(doctors.flatMap(d => d.languages))];

  const matching = doctors.filter(item => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      `${item.name} ${item.specialty} ${item.bio} ${item.qualifications} ${item.languages.join(' ')}`
        .toLowerCase()
        .includes(q);
    const matchesSpecialty = !specialty || item.specialty === specialty;
    const matchesLanguage = !language || item.languages.includes(language);
    return matchesSearch && matchesSpecialty && matchesLanguage;
  });

  const hasFilters = Boolean(search.trim() || specialty || language);

  return (
    <div className="bg-[#F8FAFC] text-[#0F172A]">
      <section className="mx-auto w-full max-w-[1280px] px-4 pt-10 pb-6 sm:px-6 lg:px-8">
        <div className="veya-ice-panel rounded-[28px] border border-[#DBEAFE] px-6 py-9 sm:px-10">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2563EB]">
            Care team
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-4xl">
            Find a Doctor
          </h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#475569] sm:text-base">
            Compare listed specialties, languages, verified demo credentials, and published consultation fees before choosing a live slot.
          </p>

          <div className="mt-6 grid gap-3 md:grid-cols-[1.4fr_0.9fr_0.8fr_auto]">
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
              <input
                aria-label="Search doctors"
                type="search"
                value={search}
                onChange={e => {
                  setSearch(e.target.value);
                  updateQuery({ q: e.target.value });
                }}
                placeholder="Search name, specialty, qualification…"
                className="h-11 w-full rounded-xl border border-[#CBD5E1] bg-white pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by specialty"
              value={specialty}
              onChange={e => {
                setSpecialty(e.target.value);
                updateQuery({ specialty: e.target.value });
              }}
              className="h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            >
              <option value="">All specialties</option>
              {allSpecialties.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              aria-label="Filter by language"
              value={language}
              onChange={e => {
                setLanguage(e.target.value);
                updateQuery({ language: e.target.value });
              }}
              className="h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            >
              <option value="">All languages</option>
              {allLanguages.map(l => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSpecialty('');
                  setLanguage('');
                  router.replace('/doctors', { scroll: false });
                }}
                className="h-11 rounded-xl border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9]"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1280px] px-4 pb-6 sm:px-6 lg:px-8">
        <div className="mb-4 flex items-center justify-between text-xs text-[#64748B]">
          <span className="tabular-nums font-medium">
            Showing {matching.length} of {doctors.length} active doctor{doctors.length === 1 ? '' : 's'}
          </span>
          <Link href="/body-guide" className="font-semibold text-[#2563EB] hover:underline">
            Not sure? Explore Body Guide →
          </Link>
        </div>

        {matching.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {matching.map(item => (
              <DoctorCard doctor={item} demo={clinic.demo} key={item.id} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center">
            <h2 className="font-display text-lg font-bold text-[#0F172A]">No doctors match these filters</h2>
            <p className="mt-1.5 text-sm text-[#64748B]">
              Try resetting your search or specialty filter to view the full active care team.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSpecialty('');
                setLanguage('');
                router.replace('/doctors', { scroll: false });
              }}
              className="mt-4 inline-flex h-10 items-center rounded-full bg-[#2563EB] px-5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Reset filters
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

export function DoctorsPage({ doctorId }: { doctorId?: string }) {
  const { clinic, loading, error, refresh } = useClinic();

  if (doctorId) {
    if (loading) return <PageLoading variant="split" />;
    if (!clinic) {
      return (
        <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8">
          <ErrorBox message={error} retry={() => void refresh()} showSupport />
        </div>
      );
    }

    const doctor = clinic.doctors.find(item => item.active && item.id === doctorId);
    if (!doctor) {
      return (
        <div className="mx-auto max-w-[800px] px-4 py-16 text-center">
          <h1 className="font-display text-3xl font-bold text-[#0F172A]">Doctor unavailable</h1>
          <p className="mt-2 text-sm text-[#475569]">This doctor profile is not currently active.</p>
          <Link
            className="mt-5 inline-flex h-10 items-center rounded-full border border-[#CBD5E1] bg-white px-5 text-sm font-semibold text-[#0F172A]"
            href="/doctors"
          >
            See the care team
          </Link>
        </div>
      );
    }

    const areas = specialtyInfoFor(doctor.specialty)?.bookingItems;

    return (
      <div className="mx-auto w-full max-w-[1160px] px-4 py-10 sm:px-6 lg:px-8">
        <Link href="/doctors" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline">
          <ArrowLeft size={15} /> Back to care team
        </Link>

        <div className="mt-6 grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-[24px] border border-[#E2E8F0] bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.05)] sm:p-8">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
              <DoctorPortrait doctor={doctor} large demo={clinic.demo} />
              <div>
                <span className="inline-flex rounded-full bg-[#EFF6FF] px-3 py-1 text-xs font-semibold text-[#1D4ED8]">
                  {doctor.specialty}
                </span>
                <h1 className="mt-2.5 font-display text-3xl font-bold text-[#0F172A]">
                  {doctor.name}
                </h1>
                <p className="mt-1.5 text-sm font-medium text-[#475569]">
                  {doctor.demo && doctor.experience === 0
                    ? `${doctor.qualifications} · Sample demo schedule`
                    : `${doctor.qualifications} · ${doctor.experience} years’ experience`}
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Languages: {doctor.languages.join(' · ')}
                </p>
              </div>
            </div>

            <p className="mt-6 text-base leading-relaxed text-[#334155]">{doctor.bio}</p>

            {areas && clinic.demo && (
              <div className="mt-6 border-t border-[#F1F5F9] pt-5">
                <h2 className="font-display text-base font-bold text-[#0F172A]">What you can book for</h2>
                <ul className="mt-3 space-y-2 text-sm text-[#475569]">
                  {areas.map(area => (
                    <li key={area} className="flex items-center gap-2">
                      <Stethoscope size={16} className="text-[#2563EB]" />
                      {area}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-6 border-t border-[#F1F5F9] pt-5">
              <h2 className="font-display text-base font-bold text-[#0F172A]">Patient reviews</h2>
              <p className="mt-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
                No verified patient reviews yet. Veya never displays fabricated ratings or unverified feedback.
              </p>
            </div>

            <div className="mt-6 border-t border-[#F1F5F9] pt-5 text-sm text-[#475569]">
              <h2 className="font-display text-base font-bold text-[#0F172A]">Before your visit</h2>
              <p className="mt-2">
                {clinic.faqs.find(faq => /bring/i.test(faq.question))?.answer ||
                  'Contact reception for visit instructions.'}
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-[#64748B]">
                <MapPin size={14} /> {clinic.address}
              </p>
              {(clinic.demo || doctor.demo) && (
                <p className="mt-3 text-xs text-amber-800">
                  Demo doctor profile ({getDoctorPhoto(doctor) ? 'representative stock photo' : 'initials placeholder, no photograph'}) — not a real physician credential, verified experience claim, or live clinic schedule.
                </p>
              )}
            </div>
          </div>

          <aside className="h-fit rounded-[24px] border border-[#DBEAFE] bg-[#EEF4FF] p-6 shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
            <h2 className="font-display text-xl font-bold text-[#0F172A]">Book a Visit</h2>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-[#64748B]">
              <Clock3 size={14} /> Clinic time · Asia/Kolkata (IST)
            </p>

            <dl className="mt-5 space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-[#DBEAFE] bg-white px-4 py-3 text-sm tabular-nums">
                <dt className="font-medium text-[#475569]">New consultation</dt>
                <dd className="font-bold text-[#0F172A]">
                  ₹{doctor.fees.consultation} · {doctor.durations.consultation}m
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#DBEAFE] bg-white px-4 py-3 text-sm tabular-nums">
                <dt className="font-medium text-[#475569]">Follow-up</dt>
                <dd className="font-bold text-[#0F172A]">
                  ₹{doctor.fees.follow_up} · {doctor.durations.follow_up}m
                </dd>
              </div>
            </dl>

            <div className="mt-6 space-y-2.5">
              <Link
                href={`/book?doctor=${encodeURIComponent(doctor.id)}`}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#2563EB] px-5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
              >
                See available times <ArrowRight size={15} />
              </Link>
              <Link
                href={`/assistant?doctor=${encodeURIComponent(doctor.id)}`}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[#BFDBFE] bg-white px-5 text-sm font-semibold text-[#1D4ED8] transition hover:bg-[#EFF6FF]"
              >
                <AudioLines size={15} /> Book with voice
              </Link>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={<PageLoading />}>
      <DoctorsDirectoryContent />
    </Suspense>
  );
}

export function ClinicInfo({ privacy = false }: { privacy?: boolean }) {
  const { clinic, loading, error, refresh } = useClinic();
  if (loading) return <PageLoading />;
  if (!clinic) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8">
        <ErrorBox message={error} retry={() => void refresh()} showSupport />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1160px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="veya-ice-panel rounded-[28px] border border-[#DBEAFE] px-6 py-9 sm:px-10">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2563EB]">
          {privacy ? 'Privacy & security' : 'Clinic details'}
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-4xl">
          {privacy ? 'Privacy & Voice Choices' : 'Plan Your Visit'}
        </h1>
      </div>

      {privacy ? (
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {[
            {
              title: 'Using your voice',
              body: 'The microphone starts only when you click Start talking. Google Gemini processes live audio during the session. Manual form booking is always available.',
            },
            {
              title: 'What the clinic keeps',
              body: 'Hum aapki awaaz save nahi karte. Clinic sessions never retain raw audio or full transcripts in your browser or MongoDB. Only confirmed bookings, approved intake notes, and support tickets are saved.',
            },
            {
              title: 'Access & corrections',
              body: 'Email OTP verifies patient identity, and reception checks authorization before linking shared caregiver profiles. Contact reception to request corrections.',
            },
          ].map(card => (
            <div key={card.title} className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
                <ShieldCheck size={18} />
              </span>
              <h2 className="mt-4 font-display text-lg font-bold text-[#0F172A]">{card.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">{card.body}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="overflow-hidden rounded-[24px] border border-[#E2E8F0] bg-white shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
            <img
              src="/images/clinic-space.jpg"
              alt="Clinic reception desk (representative photo)"
              className="h-[240px] w-full object-cover sm:h-[320px]"
            />
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
              <MapPin size={22} className="text-[#2563EB]" />
              <h2 className="mt-3 font-display text-lg font-bold text-[#0F172A]">Clinic address</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">{clinic.address}</p>
              {clinic.demo ? (
                <p className="mt-3 text-xs text-[#64748B]">Fictional clinic address for demonstration.</p>
              ) : (
                <a
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline"
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clinic.address)}`}
                >
                  Get directions <ArrowUpRight size={15} />
                </a>
              )}
            </div>
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
              <Clock3 size={22} className="text-[#2563EB]" />
              <h2 className="mt-3 font-display text-lg font-bold text-[#0F172A]">Opening hours &amp; reception</h2>
              <p className="mt-2 text-sm text-[#475569]">{clinic.hoursLabel}</p>
              <p className="mt-3 flex items-center gap-2 text-sm font-semibold tabular-nums text-[#0F172A]">
                <Phone size={15} className="text-[#2563EB]" /> {clinic.phone}
              </p>
              <p className="mt-1 text-sm text-[#64748B]">{clinic.email}</p>
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                {clinic.immediateHelp}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
