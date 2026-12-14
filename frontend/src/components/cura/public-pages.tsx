'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Clock3, MapPin, Phone, Stethoscope } from 'lucide-react';
import type { Doctor } from '@/api/clinic';
import { ErrorBox, PageLoading, useClinic } from './provider';

const services: Record<string, string[]> = {
    'family medicine': ['General consultations', 'Preventive care visits', 'Ongoing health follow-ups'],
    'orthopaedics': ['Bone and joint concerns', 'Knee or shoulder consultations', 'Mobility and movement concerns'],
    'internal medicine': ['Adult general consultations', 'Long-term condition reviews', 'Adult health follow-ups'],
};

function DoctorSeal({ doctor }: { doctor: Doctor }) {
    return <div className="veya-doctor-seal" aria-hidden="true"><span>{doctor.initials}</span></div>;
}

export function DoctorCard({ doctor }: { doctor: Doctor }) {
    return <article className="veya-doctor-card">
        <DoctorSeal doctor={doctor} />
        <div className="veya-doctor-card-copy"><p className="veya-index">{doctor.specialty}</p><h3><Link href={`/doctors/${doctor.id}`}>{doctor.name}</Link></h3><p>{doctor.bio}</p><span>{doctor.qualifications} · From ₹{Math.min(doctor.fees.consultation, doctor.fees.follow_up)}</span></div>
        <Link href={`/doctors/${doctor.id}`} className="veya-icon-link" aria-label={`View ${doctor.name}'s profile`}><ArrowUpRight size={21}/></Link>
    </article>;
}

export function DoctorsPage({ doctorId }: { doctorId?: string }) {
    const { clinic, loading, error, refresh } = useClinic();
    const [search, setSearch] = useState('');
    if (loading) return <PageLoading />;
    if (!clinic) return <div className="page-container"><ErrorBox message={error} retry={() => void refresh()} /></div>;
    const doctors = clinic.doctors.filter(doctor => doctor.active);
    const doctor = doctors.find(item => item.id === doctorId);
    if (doctorId && !doctor) return <div className="page-container"><h1>Doctor unavailable</h1><Link href="/doctors">See the care team</Link></div>;
    if (doctor) {
        const areas = services[doctor.specialty.toLowerCase()];
        return <div className="page-container veya-profile"><Link className="text-link" href="/doctors"><ArrowLeft size={16}/> Care team</Link>
            <div className="veya-profile-grid"><div className="veya-profile-main"><DoctorSeal doctor={doctor} /><p className="veya-index">{doctor.specialty}</p><h1>{doctor.name}</h1><p className="lead">{doctor.bio}</p><div className="veya-profile-facts"><span>{doctor.qualifications}</span><span>{doctor.experience} years’ experience</span><span>{doctor.languages.join(' · ')}</span></div>
                {areas && clinic.demo && <section><h2>What you can book for</h2><ul>{areas.map(area => <li key={area}><Stethoscope size={17}/>{area}</li>)}</ul></section>}
                <section><h2>Before your visit</h2><p>{clinic.faqs.find(faq => /bring/i.test(faq.question))?.answer || 'Contact reception for visit instructions.'}</p><p>{clinic.address}</p>{clinic.demo && <p className="fine-print">Fictional doctor profile for the demo.</p>}</section></div>
                <aside className="veya-profile-book"><h2>Book a visit</h2><dl><div><dt>New consultation</dt><dd>₹{doctor.fees.consultation} · {doctor.durations.consultation} min</dd></div><div><dt>Follow-up</dt><dd>₹{doctor.fees.follow_up} · {doctor.durations.follow_up} min</dd></div></dl><p><Clock3 size={17}/> Clinic time · IST</p><Link className="btn primary full" href={`/book?doctor=${encodeURIComponent(doctor.id)}`}>See available times <ArrowUpRight size={17}/></Link><Link className="btn outline full" href={`/assistant?doctor=${encodeURIComponent(doctor.id)}`}>Book with voice <ArrowRight size={16}/></Link></aside></div>
        </div>;
    }
    const matching = doctors.filter(item => `${item.name} ${item.specialty} ${item.bio} ${item.languages.join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()));
    return <div className="page-container veya-directory"><div className="page-title"><p className="veya-index">CARE TEAM</p><h1>Find a doctor.</h1><p className="lead">Compare specialties and visit types, then open a profile or book a time.</p></div><label htmlFor="doctor-search">Find by name, specialty or language</label><input id="doctor-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Family medicine, Hindi…"/><div className="veya-roster">{matching.map(item => <DoctorCard doctor={item} key={item.id}/>)}</div>{!matching.length && <p role="status">No doctors match that search. Try another name or specialty.</p>}<Link className="btn outline" href="/assistant">Get help choosing <ArrowRight size={17}/></Link></div>;
}

export function ClinicInfo({ privacy = false }: { privacy?: boolean }) {
    const { clinic, loading, error, refresh } = useClinic();
    if (loading) return <PageLoading/>;
    if (!clinic) return <div className="page-container"><ErrorBox message={error} retry={() => void refresh()} /></div>;
    return <div className="page-container veya-directory"><div className="page-title"><h1>{privacy ? 'Privacy & voice choices' : 'Plan your visit.'}</h1></div>{privacy ? <div className="prose-cura"><h2>Using your voice</h2><p>The microphone starts when you choose Start voice. Gemini processes audio during the session. You can also type or use the manual form.</p><h2>What the clinic keeps</h2><p>Clinic sessions do not retain raw audio or full transcripts by default. The clinic keeps your booking, notes you approve for sharing, and request history.</p><h2>Access and corrections</h2><p>Verified patients can see their own records and authorized profiles. Contact reception to request a correction or caregiver access.</p><Link className="btn outline" href="/help">Contact the clinic <ArrowRight size={17}/></Link></div> : <div className="contact-grid"><div className="surface-card"><MapPin size={25}/><h2>Clinic address</h2><p>{clinic.address}</p>{clinic.demo ? <p className="fine-print">Fictional clinic address for demonstration.</p> : <a className="text-link" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clinic.address)}`}>Get directions <ArrowUpRight size={16}/></a>}</div><div className="surface-card"><Clock3 size={25}/><h2>Opening hours</h2><p>{clinic.hoursLabel}</p><h3>Reception</h3><p><Phone size={15}/> {clinic.phone}</p><p>{clinic.email}</p><div className="notice">{clinic.immediateHelp}</div></div></div>}</div>;
}
