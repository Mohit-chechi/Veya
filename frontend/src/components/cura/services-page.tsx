'use client';

import Link from 'next/link';
import { ArrowRight, AudioLines, Clock3, ShieldCheck, Stethoscope, Users } from 'lucide-react';
import { ErrorBox, PageLoading, useClinic } from './provider';

const SERVICE_IMAGES: Record<string, string> = {
  'family medicine': '/images/service-family.jpg',
  orthopaedics: '/images/service-ortho.jpg',
  'internal medicine': '/images/service-medicine.jpg',
};

const SERVICE_DETAILS: Record<string, { overview: string; items: string[] }> = {
  'family medicine': {
    overview: 'Primary outpatient care for first visits, general health questions, and ongoing family consultations.',
    items: ['New general consultations', 'Preventive health check-ins', 'Ongoing follow-up visits'],
  },
  orthopaedics: {
    overview: 'Outpatient consultations focused on bones, joints, movement, and musculoskeletal concerns.',
    items: ['Knee and shoulder consultations', 'Back, neck, and joint concerns', 'Post-visit movement follow-ups'],
  },
  'internal medicine': {
    overview: 'Adult outpatient consultations covering everyday illness, chronic condition reviews, and follow-ups.',
    items: ['Adult first consultations', 'Long-term condition reviews', 'Structured follow-up appointments'],
  },
};

export function ServicesPage() {
  const { clinic, loading, error, refresh } = useClinic();

  if (loading) return <PageLoading />;
  if (!clinic) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8">
        <ErrorBox message={error || 'Clinic services unavailable'} retry={() => void refresh()} showSupport />
      </div>
    );
  }

  const activeDoctors = clinic.doctors.filter(d => d.active);
  const specialties = [...new Set(activeDoctors.map(d => d.specialty))];

  return (
    <div className="bg-[#F8FAFC] text-[#0F172A]">
      {/* Intro band */}
      <section className="mx-auto w-full max-w-[1280px] px-4 pt-10 pb-8 sm:px-6 lg:px-8">
        <div className="veya-ice-panel rounded-[28px] border border-[#DBEAFE] px-6 py-10 sm:px-10 lg:px-12">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2563EB]">
            {clinic.name} · Departments
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-4xl">
            Clinic Services &amp; Specialties
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#475569]">
            Every service below comes directly from active doctors configured for this clinic. Published fees and consultation durations are shown before you book.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/book"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#2563EB] px-5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
            >
              Book Appointment <ArrowRight size={15} />
            </Link>
            <Link
              href="/body-guide"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-[#BFDBFE] bg-white px-5 text-sm font-semibold text-[#1D4ED8] transition hover:bg-[#EFF6FF]"
            >
              Explore Body Guide
            </Link>
          </div>
        </div>
      </section>

      {/* Services grid */}
      <section className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
        {specialties.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#475569]">
            No clinic services are currently configured. Please contact reception at{' '}
            <strong className="tabular-nums text-[#0F172A]">{clinic.phone}</strong>.
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            {specialties.map(specialty => {
              const key = specialty.toLowerCase();
              const photo = SERVICE_IMAGES[key] || '/images/hero-voice.jpg';
              const detail = SERVICE_DETAILS[key];
              const docs = activeDoctors.filter(d => d.specialty === specialty);
              const minConsult = Math.min(...docs.map(d => d.fees.consultation));
              const minFollowUp = Math.min(...docs.map(d => d.fees.follow_up));
              const consultDur = docs[0].durations.consultation;
              const followUpDur = docs[0].durations.follow_up;

              return (
                <article
                  key={specialty}
                  className="flex flex-col overflow-hidden rounded-[24px] border border-[#E2E8F0] bg-white shadow-[0_10px_30px_rgba(15,23,42,0.05)]"
                >
                  <div className="overflow-hidden border-b border-[#F1F5F9]">
                    <img
                      src={photo}
                      alt={`${specialty} consultation (representative photo)`}
                      className="h-52 w-full object-cover object-top"
                    />
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
                      <Stethoscope size={19} />
                    </span>
                    <h2 className="mt-4 font-display text-xl font-bold text-[#0F172A]">
                      {specialty}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                      {detail?.overview || 'In-person clinic consultations with published fees and live scheduling.'}
                    </p>

                    {detail?.items && clinic.demo && (
                      <ul className="mt-4 space-y-1.5 border-t border-[#F1F5F9] pt-4 text-xs text-[#475569]">
                        {detail.items.map(item => (
                          <li key={item} className="flex items-center gap-2">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-5 grid grid-cols-2 gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs tabular-nums">
                      <div>
                        <span className="block text-[11px] font-medium text-[#64748B]">Consultation</span>
                        <strong className="mt-0.5 block text-sm font-bold text-[#0F172A]">
                          ₹{minConsult} · {consultDur}m
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[11px] font-medium text-[#64748B]">Follow-up</span>
                        <strong className="mt-0.5 block text-sm font-bold text-[#0F172A]">
                          ₹{minFollowUp} · {followUpDur}m
                        </strong>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center gap-2 text-xs text-[#64748B]">
                      <Users size={14} />
                      <span>
                        {docs.map(d => d.name).join(', ')}
                      </span>
                    </div>

                    <div className="mt-auto flex items-center gap-2 pt-5">
                      <Link
                        href={`/book?doctor=${encodeURIComponent(docs[0].id)}`}
                        className="inline-flex h-10 flex-1 items-center justify-center rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
                      >
                        Book Visit
                      </Link>
                      <Link
                        href={`/doctors?specialty=${encodeURIComponent(specialty)}`}
                        className="inline-flex h-10 items-center justify-center rounded-full border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAFC]"
                      >
                        Doctors
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Limitations & privacy strip */}
      <section className="mx-auto w-full max-w-[1280px] px-4 pt-6 pb-4 sm:px-6 lg:px-8">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0F172A]">
              <ShieldCheck size={18} className="text-[#2563EB]" /> Not sure which service fits?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#475569]">
              Start with Family medicine for a general consultation, browse the educational{' '}
              <Link href="/body-guide" className="font-semibold text-[#2563EB] underline underline-offset-2">
                Body Guide
              </Link>
              , or call reception at <strong className="tabular-nums">{clinic.phone}</strong>. Service listings are for scheduling only, not medical triage.
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-amber-900">
              <Clock3 size={18} /> Emergency &amp; voice booking
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-amber-900/90">
              {clinic.immediateHelp}{' '}
              <Link href="/assistant" className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
                <AudioLines size={13} /> Talk to Veya
              </Link>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
