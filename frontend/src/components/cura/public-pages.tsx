'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, ArrowUpRight, Clock3, MapPin, Phone, Stethoscope } from 'lucide-react';
import type { Doctor } from '@/api/clinic';
import { getDoctorPhoto } from './doctor-media';
import { ErrorBox, PageLoading, useClinic } from './provider';

const services: Record<string, string[]> = {
  'family medicine': ['General consultations', 'Preventive care visits', 'Ongoing health follow-ups'],
  orthopaedics: ['Bone and joint concerns', 'Knee or shoulder consultations', 'Mobility and movement concerns'],
  'internal medicine': ['Adult general consultations', 'Long-term condition reviews', 'Adult health follow-ups'],
};

function DoctorPortrait({ doctor, large = false }: { doctor: Doctor; large?: boolean }) {
  const photo = getDoctorPhoto(doctor);
  if (photo) {
    return (
      <div
        className={
          large
            ? 'mb-6 h-44 w-36 overflow-hidden rounded-2xl bg-[#F2F1EC]'
            : 'h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-[#F2F1EC]'
        }
      >
        <img
          src={photo}
          alt={doctor.name}
          className="h-full w-full object-cover object-top"
        />
      </div>
    );
  }
  return (
    <div className="veya-doctor-seal" aria-hidden="true">
      <span>{doctor.initials}</span>
    </div>
  );
}

export function DoctorCard({ doctor }: { doctor: Doctor }) {
  return (
    <article className="veya-doctor-card">
      <DoctorPortrait doctor={doctor} />
      <div className="veya-doctor-card-copy">
        <p className="veya-index">{doctor.specialty}</p>
        <h3>
          <Link href={`/doctors/${doctor.id}`}>{doctor.name}</Link>
        </h3>
        <p>{doctor.bio}</p>
        <span className="tabular-nums">
          {doctor.qualifications} · From ₹{Math.min(doctor.fees.consultation, doctor.fees.follow_up)}
        </span>
      </div>
      <Link href={`/doctors/${doctor.id}`} className="veya-icon-link" aria-label={`View ${doctor.name}'s profile`}>
        <ArrowUpRight size={20} />
      </Link>
    </article>
  );
}

export function DoctorsPage({ doctorId }: { doctorId?: string }) {
  const { clinic, loading, error, refresh } = useClinic();
  const [search, setSearch] = useState('');

  if (loading) return <PageLoading />;
  if (!clinic) {
    return (
      <div className="page-container">
        <ErrorBox message={error} retry={() => void refresh()} showSupport />
      </div>
    );
  }

  const doctors = clinic.doctors.filter(doctor => doctor.active);
  const doctor = doctors.find(item => item.id === doctorId);

  if (doctorId && !doctor) {
    return (
      <div className="page-container">
        <h1>Doctor unavailable</h1>
        <p className="lead">This doctor profile is not currently active.</p>
        <Link className="btn outline" href="/doctors" style={{ marginTop: 18 }}>
          See the care team
        </Link>
      </div>
    );
  }

  if (doctor) {
    const areas = services[doctor.specialty.toLowerCase()];
    return (
      <div className="page-container veya-profile">
        <Link className="text-link" href="/doctors">
          <ArrowLeft size={16} /> Care team
        </Link>
        <div className="veya-profile-grid">
          <div className="veya-profile-main">
            <DoctorPortrait doctor={doctor} large />
            <p className="veya-index">{doctor.specialty}</p>
            <h1 className="font-display font-normal">{doctor.name}</h1>
            <p className="lead">{doctor.bio}</p>
            <div className="veya-profile-facts">
              <span>{doctor.qualifications}</span>
              <span>{doctor.experience} years’ experience</span>
              <span>{doctor.languages.join(' · ')}</span>
            </div>
            {areas && clinic.demo && (
              <section>
                <h2>What you can book for</h2>
                <ul>
                  {areas.map(area => (
                    <li key={area}>
                      <Stethoscope size={17} aria-hidden="true" />
                      {area}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h2>Before your visit</h2>
              <p>
                {clinic.faqs.find(faq => /bring/i.test(faq.question))?.answer ||
                  'Contact reception for visit instructions.'}
              </p>
              <p>{clinic.address}</p>
              {clinic.demo && <p className="fine-print">Fictional doctor profile for the demo.</p>}
            </section>
          </div>
          <aside className="veya-profile-book">
            <h2>Book a visit</h2>
            <dl>
              <div>
                <dt>New consultation</dt>
                <dd className="tabular-nums">
                  ₹{doctor.fees.consultation} · {doctor.durations.consultation} min
                </dd>
              </div>
              <div>
                <dt>Follow-up</dt>
                <dd className="tabular-nums">
                  ₹{doctor.fees.follow_up} · {doctor.durations.follow_up} min
                </dd>
              </div>
            </dl>
            <p>
              <Clock3 size={16} aria-hidden="true" /> Clinic time · IST
            </p>
            <Link className="btn primary full" href={`/book?doctor=${encodeURIComponent(doctor.id)}`}>
              See available times
            </Link>
            <Link className="btn outline full" href={`/assistant?doctor=${encodeURIComponent(doctor.id)}`}>
              Book with voice
            </Link>
          </aside>
        </div>
      </div>
    );
  }

  const matching = doctors.filter(item =>
    `${item.name} ${item.specialty} ${item.bio} ${item.languages.join(' ')}`
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );

  return (
    <div className="page-container veya-directory">
      <div className="page-title">
        <p className="veya-index">Care team</p>
        <h1 className="font-display font-normal">Find a doctor.</h1>
        <p className="lead">Compare specialties, languages, and visit fees, then choose an open time.</p>
      </div>
      <label htmlFor="doctor-search">Find by name, specialty or language</label>
      <input
        id="doctor-search"
        type="search"
        value={search}
        onChange={event => setSearch(event.target.value)}
        placeholder="Family medicine, Hindi…"
      />
      <div className="veya-roster">
        {matching.map(item => (
          <DoctorCard doctor={item} key={item.id} />
        ))}
      </div>
      {!matching.length && (
        <p role="status" style={{ marginTop: 18 }}>
          No doctors match that search. Try another name or specialty.
        </p>
      )}
      <Link className="btn outline" href="/assistant">
        Get help choosing
      </Link>
    </div>
  );
}

export function ClinicInfo({ privacy = false }: { privacy?: boolean }) {
  const { clinic, loading, error, refresh } = useClinic();
  if (loading) return <PageLoading />;
  if (!clinic) {
    return (
      <div className="page-container">
        <ErrorBox message={error} retry={() => void refresh()} showSupport />
      </div>
    );
  }

  return (
    <div className="page-container veya-directory">
      <div className="page-title">
        <span className="eyebrow">{privacy ? 'Privacy' : 'Clinic details'}</span>
        <h1 className="font-display font-normal">
          {privacy ? 'Privacy & voice choices' : 'Plan your visit.'}
        </h1>
      </div>
      {privacy ? (
        <div className="prose-cura">
          <h2>Using your voice</h2>
          <p>
            The microphone starts only when you click Start talking. Google Gemini processes live audio during the session. You can always type or switch to the manual booking form.
          </p>
          <h2>What the clinic keeps</h2>
          <p>
            Hum aapki awaaz save nahi karte. Clinic sessions do not retain raw audio or full transcripts in your browser or database. The clinic stores your confirmed booking, optional notes you approve for sharing, and support request history.
          </p>
          <h2>Access and corrections</h2>
          <p>
            Verified patients can view only their own records and authorized profiles. Contact reception to request a correction or caregiver access.
          </p>
          <Link className="btn outline" href="/help" style={{ marginTop: 10 }}>
            Contact the clinic
          </Link>
        </div>
      ) : (
        <>
          <div className="mb-5 overflow-hidden rounded-2xl border border-[#E8E7E2] bg-[#F4F3F0]">
            <img
              src="/images/clinic-space.jpg"
              alt="Veya Clinic lounge in Indiranagar, Bengaluru"
              className="h-[190px] w-full object-cover sm:h-[220px]"
            />
          </div>
          <div className="contact-grid">
            <div className="surface-card">
              <MapPin size={24} aria-hidden="true" />
              <h2>Clinic address</h2>
              <p>{clinic.address}</p>
              {clinic.demo ? (
                <p className="fine-print">Fictional clinic address for demonstration.</p>
              ) : (
                <a
                  className="text-link"
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clinic.address)}`}
                >
                  Get directions <ArrowUpRight size={16} />
                </a>
              )}
            </div>
            <div className="surface-card">
              <Clock3 size={24} aria-hidden="true" />
              <h2>Opening hours</h2>
              <p>{clinic.hoursLabel}</p>
              <h3 style={{ marginTop: 18 }}>Reception</h3>
              <p className="tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Phone size={15} aria-hidden="true" /> {clinic.phone}
              </p>
              <p>{clinic.email}</p>
              <div className="notice">{clinic.immediateHelp}</div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
