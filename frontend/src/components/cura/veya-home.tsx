'use client';

import Link from 'next/link';
import { ArrowDown, ArrowRight, ArrowUpRight, AudioLines, CalendarDays, Check, CircleHelp, Clock3, MapPin, MessageSquare, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useClinic } from './provider';
import { DoctorCard } from './public-pages';

export function VoiceSculpture({ state = 'idle' }: { state?: string }) {
    return <div className="veya-sculpture" data-voice={state} aria-hidden="true">
        <div className="sculpture-grid" />
        <div className="sculpture-shadow" />
        <div className="sculpture-object"><i /><i /><i /></div>
    </div>;
}

const preview = [
    { label: 'Ask', sentence: 'I need an appointment on Wednesday around noon.', title: 'First consultation', content: 'Wednesday · Around noon', icon: AudioLines },
    { label: 'Choose', sentence: '12:00 pm exactly, please.', title: '12:00 pm selected', content: 'Wednesday · 12:00 pm IST', icon: Clock3 },
    { label: 'Review', sentence: 'Here are the details. Ready to review?', title: 'Review your visit', content: 'Doctor · Time · Published fee', icon: Check },
];

export function VeyaHome() {
    const { clinic, error, refresh } = useClinic();
    const [step, setStep] = useState(0);
    const scene = preview[step];
    return <div className="veya-home">
        <section className="veya-hero veya-wrap">
            <div className="veya-hero-copy">
                <p className="veya-index">CLINIC BOOKINGS & SUPPORT</p>
                <h1>Your next<br />visit, sorted<span>.</span></h1>
                <p>Find a doctor, choose a real appointment and get help after your visit. Start with your voice or book it yourself.</p>
                <div className="veya-actions"><Link className="btn primary large" href="/assistant"><AudioLines size={19} /> Book with voice <ArrowUpRight size={17} /></Link><Link className="btn outline large" href="/book">Book manually <ArrowRight size={18} /></Link></div>
                <a className="veya-scroll" href="#how-it-works"><ArrowDown size={14} /> See how it works</a>
            </div>
            <div className="veya-hero-visual"><VoiceSculpture /><div className="veya-visual-caption"><AudioLines size={17} /> Voice booking <span>Hindi · Hinglish · English</span></div></div>
        </section>
        <section className="veya-demo veya-wrap" id="how-it-works" aria-labelledby="preview-title">
            <div className="veya-section-heading"><h2 id="preview-title">See your visit take shape.</h2><p>Try a sample conversation. Real times come from the clinic calendar when you book.</p></div>
            <div className="veya-demo-window">
                <div className="veya-demo-bar"><span><span className="veya-live-dot" /> Booking preview</span><span className="veya-index">INTERACTIVE DEMO</span></div>
                <div className="veya-demo-content"><div className="veya-demo-message"><AudioLines size={21}/><p>“{scene.sentence}”</p></div><div className="veya-demo-result" aria-live="polite"><scene.icon size={24} /><div><strong>{scene.title}</strong><span>{scene.content}</span></div></div></div>
                <div className="veya-demo-control">{preview.map((item, i) => <button type="button" aria-pressed={i === step} key={item.label} onClick={() => setStep(i)}><span>0{i + 1}</span>{item.label}</button>)}<Link href="/assistant">Try voice booking <ArrowRight size={16}/></Link></div>
            </div>
        </section>
        <section className="veya-light"><div className="veya-wrap veya-care" id="doctors">
            <div className="veya-section-heading"><h2>Find the right<br />kind of visit.</h2><p>Compare the clinic’s specialties, fees and consultation types before choosing an appointment.</p></div>
            {clinic ? <div className="veya-roster">{clinic.doctors.filter(doctor => doctor.active).map(doctor => <DoctorCard key={doctor.id} doctor={doctor} />)}</div> : <p role="status">{error ? 'The doctor directory is temporarily unavailable.' : 'Loading the care team…'} {error && <button type="button" onClick={() => void refresh()}>Retry</button>}</p>}
            <Link className="btn outline" href="/doctors">Explore the care team <ArrowUpRight size={17}/></Link>
        </div></section>
        <section className="veya-wrap veya-aftercare" id="aftercare">
            <div className="veya-section-heading"><h2>Before and after<br />the appointment.</h2><p>See your visit details, make a change or send the clinic a request you can track.</p></div>
            <div className="veya-aftercare-grid">
                <Link href="/my/appointments"><CalendarDays size={24}/><div><h3>Your visits</h3><p>Find the time, doctor and reference for every booking.</p></div><ArrowUpRight size={18}/></Link>
                <Link href="/help"><MessageSquare size={24}/><div><h3>Raise a request</h3><p>Ask about a bill, a change, a report copy or a clinical callback.</p></div><ArrowUpRight size={18}/></Link>
                <Link href="/my/requests"><CircleHelp size={24}/><div><h3>Track a request</h3><p>Read the clinic’s reply and see who needs to act next.</p></div><ArrowUpRight size={18}/></Link>
                <Link href="/privacy"><ShieldCheck size={24}/><div><h3>Voice and privacy</h3><p>See what is shared with the clinic and how voice is used.</p></div><ArrowUpRight size={18}/></Link>
            </div>
        </section>
        {clinic && <section className="veya-light"><div className="veya-wrap veya-practical"><div><h2>Plan your visit.</h2><p><MapPin size={18}/>{clinic.address}</p><p><Clock3 size={18}/>{clinic.hoursLabel}</p><Link className="btn outline" href="/clinic">Clinic information <ArrowUpRight size={16}/></Link></div><div className="veya-faq"><h3>Before you book</h3>{clinic.faqs.map(faq => <details key={faq.question}><summary>{faq.question}</summary><p>{faq.answer}</p></details>)}</div></div></section>}
        <section className="veya-wrap veya-last"><h2>Ready to book?</h2><div className="veya-actions"><Link className="btn primary large" href="/assistant"><AudioLines size={19}/> Book with voice</Link><Link className="btn outline large" href="/book">Book manually <ArrowRight size={18}/></Link></div></section>
    </div>;
}
