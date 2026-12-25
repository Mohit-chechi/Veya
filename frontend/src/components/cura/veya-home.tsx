'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  CalendarDays,
  Clock3,
  MapPin,
  MessageSquare,
  Phone,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useClinic } from './provider';
import { getDoctorPhoto } from './doctor-media';
import { VoiceOrb, type VoiceOrbVariant } from '@/components/ui/voice-orb';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { cn } from '@/lib/utils';

type HeroTab = 'voice' | 'stories' | 'space';

const ORBS: Array<{
  id: string;
  label: string;
  subtitle: string;
  sample: string;
  variant: VoiceOrbVariant;
  href: string;
}> = [
  {
    id: 'intake',
    label: 'Quick Intake',
    subtitle: 'Find the right specialty in seconds',
    sample: '“Mujhe knee pain hai — kaunse doctor sahi rahenge?”',
    variant: 'pearl',
    href: '/assistant',
  },
  {
    id: 'care',
    label: 'Care Guidance',
    subtitle: 'Compare timings, fees, and languages',
    sample: '“Dr. Meera speaks Hindi and English.₹700 first visit.”',
    variant: 'iris',
    href: '/doctors',
  },
  {
    id: 'veya',
    label: 'Talk to Veya',
    subtitle: 'Warm, unhurried live voice booking in Hindi, Hinglish & English',
    sample: '“Wednesday noon works — I’ve held 12:00 pm. Ready to review?”',
    variant: 'amber',
    href: '/assistant',
  },
  {
    id: 'support',
    label: 'Post-Visit Support',
    subtitle: 'Billing help, report copies & callbacks',
    sample: '“I’ve routed your invoice query to the clinic manager.”',
    variant: 'espresso',
    href: '/help',
  },
  {
    id: 'reschedule',
    label: 'Easy Rebooking',
    subtitle: 'Same live calendar, zero phone queues',
    sample: '“Moved to Friday at 5:30 pm. Original slot kept until saved.”',
    variant: 'sage',
    href: '/my/appointments',
  },
];

const STORY_PANELS = [
  {
    id: 'voice-booking',
    eyebrow: 'Voice booking',
    title: 'Speak naturally. Leave with a confirmed time.',
    caption: 'Book in Hindi, Hinglish, or English directly against the live clinic calendar.',
    image: '/images/hero-voice.jpg',
    href: '/assistant',
    cta: 'Start talking',
  },
  {
    id: 'meera',
    eyebrow: 'Family medicine',
    title: 'Dr. Meera Shah',
    caption: 'Thoughtful primary care and unhurried first consultations.',
    image: '/images/doctor-meera.jpg',
    href: '/doctors',
    cta: 'View profile',
  },
  {
    id: 'arjun',
    eyebrow: 'Orthopaedics',
    title: 'Dr. Arjun Rao',
    caption: 'Joint, spine, and movement consultations with clear next steps.',
    image: '/images/doctor-arjun.jpg',
    href: '/doctors',
    cta: 'View profile',
  },
  {
    id: 'naina',
    eyebrow: 'Internal medicine',
    title: 'Dr. Naina Kapoor',
    caption: 'Long-term condition reviews and considered follow-up visits.',
    image: '/images/doctor-naina.jpg',
    href: '/doctors',
    cta: 'View profile',
  },
  {
    id: 'space',
    eyebrow: 'Indiranagar clinic',
    title: 'A quieter kind of waiting room.',
    caption: '24, Garden Road — designed around daylight, privacy, and on-time care.',
    image: '/images/clinic-space.jpg',
    href: '/clinic',
    cta: 'Plan your visit',
  },
];

const CAPABILITIES = [
  {
    title: 'Voice booking studio',
    description: 'Hold live slots in Hindi, Hinglish, or English with explicit review before anything is saved.',
    icon: AudioLines,
    href: '/assistant',
  },
  {
    title: 'Live IST calendar',
    description: 'See exact opening slots across every doctor. Voice and manual bookings share one ledger.',
    icon: CalendarDays,
    href: '/book',
  },
  {
    title: 'Post-visit support',
    description: 'Route billing questions, report copies, or private clinical callbacks with a trackable reference.',
    icon: MessageSquare,
    href: '/help',
  },
  {
    title: 'Private by default',
    description: 'Zero raw audio saved in browser or database. Role-protected records for every clinic team.',
    icon: ShieldCheck,
    href: '/privacy',
  },
];

export function VeyaHome() {
  const { clinic, error, refresh } = useClinic();
  const [heroTab, setHeroTab] = useState<HeroTab>('voice');
  const [activeOrb, setActiveOrb] = useState(2); // Center amber Veya orb
  const [activePanel, setActivePanel] = useState(0);
  const [showFloatingPill, setShowFloatingPill] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowFloatingPill(window.scrollY > 520);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const selectedOrb = ORBS[activeOrb];

  return (
    <div className="bg-[#FDFCFC] text-[#0B0B0C]">
      {/* Subtle full-height vertical gallery rails (ElevenLabs signature chrome) */}
      <div className="mx-auto w-full max-w-[1360px] border-x border-[#E8E7E2]">
        {/* ---------- HERO HEADER (ElevenLabs asymmetric 2-column intro, fits 1280×680) ---------- */}
        <section className="px-5 pt-7 pb-5 sm:px-10 lg:px-12 lg:pt-9 lg:pb-6">
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
            <div>
              <h1 className="font-display text-balance text-[2.2rem] font-normal leading-[1.08] tracking-[-0.03em] text-[#0B0B0C] sm:text-[2.65rem]">
                Bringing calm care
                <br />
                to voice booking
              </h1>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Link
                  href="/assistant"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#0B0B0C] px-5 text-sm font-medium text-white transition hover:bg-[#27272A]"
                >
                  Talk to Veya
                </Link>
                <Link
                  href="/book"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[#DCDAD4] bg-white px-5 text-sm font-medium text-[#0B0B0C] transition hover:border-[#0B0B0C]/40 hover:bg-[#F4F3F0]"
                >
                  Book manually
                </Link>
              </div>
            </div>

            <div className="max-w-lg lg:pt-2">
              <p className="text-[15px] leading-[1.68] text-[#5C5B57] sm:text-base">
                Speak naturally in Hindi, Hinglish, or English to choose the right physician, hold a live IST appointment on the shared clinic calendar, and track post-visit support — without phone queues or guesswork.
              </p>
              {clinic && (
                <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#787771]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 size={13} aria-hidden="true" />
                    {clinic.hoursLabel}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin size={13} aria-hidden="true" />
                    Indiranagar, Bengaluru
                  </span>
                </p>
              )}
            </div>
          </div>
        </section>

        {/* ---------- HERO INTERACTIVE STAGE (ElevenLabs 3-Tab Switcher + Tactile Orbs) ---------- */}
        <section className="px-3 pb-10 sm:px-6 lg:px-10 lg:pb-14">
          <div className="overflow-hidden rounded-2xl border border-[#E8E7E2] bg-[#F4F3F0]">
            {/* Tab Bar */}
            <div
              role="tablist"
              aria-label="Explore Veya"
              className="grid grid-cols-3 border-b border-[#E8E7E2] bg-[#FAF9F7]"
            >
              {(
                [
                  { id: 'voice', label: 'Voice Booking', dot: 'amber' as VoiceOrbVariant },
                  { id: 'stories', label: 'Care Stories', dot: 'iris' as VoiceOrbVariant },
                  { id: 'space', label: 'The Clinic', dot: 'sage' as VoiceOrbVariant },
                ] as const
              ).map(tab => {
                const active = heroTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setHeroTab(tab.id)}
                    className={cn(
                      'flex h-10 items-center justify-center gap-2 text-xs font-medium transition sm:text-[13px]',
                      active
                        ? 'bg-[#F4F3F0] text-[#0B0B0C] shadow-[inset_0_-1px_0_#F4F3F0]'
                        : 'text-[#787771] hover:text-[#0B0B0C]'
                    )}
                  >
                    <span
                      className={cn(
                        'inline-block size-3 rounded-full',
                        tab.dot === 'amber' && 'bg-gradient-to-tr from-[#B84416] via-[#F59E56] to-[#FFD8A8]',
                        tab.dot === 'iris' && 'bg-gradient-to-tr from-[#5B59B5] via-[#E6C2FF] to-[#9EE2F5]',
                        tab.dot === 'sage' && 'bg-gradient-to-tr from-[#2E433B] via-[#A7C7B8] to-[#E5EFEA]'
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Tab Content */}
            <div className="min-h-[330px] sm:min-h-[355px]">
              <AnimatePresence mode="wait">
                {heroTab === 'voice' && (
                  <motion.div
                    key="voice"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    className="flex flex-col items-center justify-center px-4 py-7 sm:px-8 sm:py-8"
                  >
                    {/* Tactile sculpted Voice Orb gallery (ElevenLabs home-s0) */}
                    <div className="flex w-full max-w-5xl items-center justify-center gap-4 overflow-x-auto pb-2 sm:gap-7">
                      {ORBS.map((orb, idx) => {
                        const isCenter = idx === activeOrb;
                        const dist = Math.abs(idx - activeOrb);
                        const orbSize = isCenter ? 158 : dist === 1 ? 108 : 80;
                        return (
                          <button
                            key={orb.id}
                            type="button"
                            onClick={() => setActiveOrb(idx)}
                            aria-pressed={isCenter}
                            aria-label={`${orb.label}: ${orb.subtitle}`}
                            className={cn(
                              'group relative flex shrink-0 flex-col items-center transition-all duration-300 focus-visible:outline-none',
                              dist >= 2 && 'hidden md:flex opacity-65 hover:opacity-95',
                              dist === 1 && 'opacity-85 hover:opacity-100'
                            )}
                          >
                            <div className="relative flex items-center justify-center">
                              <VoiceOrb
                                variant={orb.variant}
                                size={orbSize}
                                state={isCenter ? 'speaking' : 'idle'}
                                className={cn(
                                  'transition-transform duration-300',
                                  isCenter ? 'shadow-[0_24px_60px_rgba(11,11,12,0.16)]' : 'group-hover:scale-105'
                                )}
                              />
                              {isCenter && (
                                <Link
                                  href={orb.href}
                                  aria-label={`Open ${orb.label}`}
                                  onClick={e => e.stopPropagation()}
                                  className="absolute grid size-12 place-items-center rounded-full bg-white text-[#0B0B0C] shadow-md transition hover:scale-105"
                                >
                                  <Play size={17} className="translate-x-[1px]" fill="currentColor" aria-hidden="true" />
                                </Link>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Selected Orb caption & spoken sample */}
                    <div className="mt-4 max-w-md text-center" aria-live="polite">
                      <Link
                        href={selectedOrb.href}
                        className="inline-flex items-center gap-1.5 font-display text-lg font-medium text-[#0B0B0C] hover:underline"
                      >
                        {selectedOrb.label}
                        <ArrowUpRight size={15} aria-hidden="true" />
                      </Link>
                      <p className="mt-1 text-sm text-[#5C5B57]">{selectedOrb.subtitle}</p>
                      <p className="mt-3 rounded-full border border-[#E2E1DC] bg-white px-4 py-1.5 text-xs text-[#4A4945]">
                        {selectedOrb.sample.replace('Dr. Meera speaks Hindi and English.₹700', 'Dr. Meera speaks Hindi and English · ₹700')}
                      </p>
                    </div>
                  </motion.div>
                )}

                {heroTab === 'stories' && (
                  <motion.div
                    key="stories"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    className="p-4 sm:p-6"
                  >
                    <div className="flex h-[310px] flex-col gap-3 md:h-[340px] md:flex-row">
                      {STORY_PANELS.map((panel, i) => {
                        const expanded = activePanel === i;
                        return (
                          <button
                            key={panel.id}
                            type="button"
                            onClick={() => setActivePanel(i)}
                            className={cn(
                              'group relative overflow-hidden rounded-xl bg-[#181715] text-left transition-all duration-500 ease-out',
                              expanded ? 'flex-[4.5]' : 'hidden md:block md:flex-[0.85] hover:flex-[1.1]'
                            )}
                          >
                            <img
                              src={panel.image}
                              alt={panel.title}
                              className="h-full w-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.03]"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#0D0C0B]/80 via-[#0D0C0B]/20 to-transparent" />
                            <div className="absolute inset-x-0 top-0 p-5">
                              <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                                {panel.eyebrow}
                              </span>
                            </div>
                            {expanded && (
                              <div className="absolute inset-x-0 bottom-0 flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-end">
                                <div className="max-w-md text-white">
                                  <h3 className="font-display text-2xl font-normal tracking-tight text-white">
                                    {panel.title}
                                  </h3>
                                  <p className="mt-1.5 text-sm text-white/80">{panel.caption}</p>
                                </div>
                                <Link
                                  href={panel.href}
                                  onClick={e => e.stopPropagation()}
                                  className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-white px-5 text-xs font-medium text-[#0B0B0C] transition hover:bg-[#F4F3F0]"
                                >
                                  {panel.cta}
                                  <ArrowRight size={14} aria-hidden="true" />
                                </Link>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {heroTab === 'space' && (
                  <motion.div
                    key="space"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    className="grid grid-cols-1 lg:grid-cols-[1.4fr_0.6fr]"
                  >
                    <div className="relative h-[280px] overflow-hidden lg:h-[355px]">
                      <img
                        src="/images/clinic-space.jpg"
                        alt="Sunlit Veya Clinic waiting room in Indiranagar, Bengaluru"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex flex-col justify-between p-7 sm:p-9">
                      <div>
                        <p className="text-xs font-medium text-[#787771]">Indiranagar, Bengaluru</p>
                        <h3 className="mt-2 font-display text-2xl font-normal tracking-tight text-[#0B0B0C]">
                          Designed to feel unhurried.
                        </h3>
                        <p className="mt-3 text-sm leading-relaxed text-[#5C5B57]">
                          Quiet daylight, honest published fees, and appointments scheduled tightly so you spend time with your doctor — not the lobby.
                        </p>
                      </div>
                      {clinic && (
                        <div className="mt-8 space-y-2.5 border-t border-[#E2E1DC] pt-5 text-xs text-[#5C5B57]">
                          <p className="flex items-start gap-2">
                            <MapPin size={14} className="mt-0.5 shrink-0 text-[#0B0B0C]" aria-hidden="true" />
                            {clinic.address}
                          </p>
                          <p className="flex items-start gap-2">
                            <Clock3 size={14} className="mt-0.5 shrink-0 text-[#0B0B0C]" aria-hidden="true" />
                            {clinic.hoursLabel}
                          </p>
                          <p className="flex items-start gap-2 tabular-nums">
                            <Phone size={14} className="mt-0.5 shrink-0 text-[#0B0B0C]" aria-hidden="true" />
                            {clinic.phone}
                          </p>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </section>

        {/* ---------- EXPANDING CINEMATIC STRIP (ElevenLabs /agents hero signature) ---------- */}
        <section className="border-t border-[#E8E7E2] px-5 py-16 sm:px-10 lg:px-14 lg:py-24">
          <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="font-display text-3xl font-normal tracking-[-0.025em] text-[#0B0B0C] sm:text-4xl">
                Care that feels human
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#5C5B57]">
                From the first voice call to an in-person visit in Indiranagar, every touchpoint stays connected to one live calendar.
              </p>
            </div>
            <Link
              href="/doctors"
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-[#DCDAD4] bg-white px-5 text-xs font-medium text-[#0B0B0C] transition hover:border-[#0B0B0C]/40"
            >
              Meet the care team <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
            <Link
              href="/assistant"
              className="group relative overflow-hidden rounded-2xl bg-[#141311] lg:col-span-7"
            >
              <div className="aspect-[16/10] lg:aspect-auto lg:h-[420px]">
                <img
                  src="/images/hero-voice.jpg"
                  alt="Patient speaking naturally with Veya voice booking"
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-[#0D0C0B]/80 via-[#0D0C0B]/15 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6 text-white">
                <div>
                  <span className="text-xs text-white/75">Live voice booking</span>
                  <h3 className="mt-1 font-display text-2xl font-normal tracking-tight text-white">
                    Book a visit in your own language
                  </h3>
                </div>
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-[#0B0B0C] transition group-hover:scale-105">
                  <ArrowUpRight size={17} aria-hidden="true" />
                </span>
              </div>
            </Link>

            <Link
              href="/clinic"
              className="group relative overflow-hidden rounded-2xl bg-[#141311] lg:col-span-5"
            >
              <div className="aspect-[16/10] lg:aspect-auto lg:h-[420px]">
                <img
                  src="/images/clinic-space.jpg"
                  alt="Veya Clinic interior lounge"
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-[#0D0C0B]/80 via-[#0D0C0B]/15 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6 text-white">
                <div>
                  <span className="text-xs text-white/75">24, Garden Road</span>
                  <h3 className="mt-1 font-display text-2xl font-normal tracking-tight text-white">
                    Visit the clinic
                  </h3>
                </div>
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-[#0B0B0C] transition group-hover:scale-105">
                  <ArrowUpRight size={17} aria-hidden="true" />
                </span>
              </div>
            </Link>
          </div>
        </section>

        {/* ---------- 4-COLUMN FLAT STONE GRID (ElevenLabs home-s3) ---------- */}
        <section className="border-t border-[#E8E7E2] px-5 py-16 sm:px-10 lg:px-14">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map(item => (
              <Link
                key={item.title}
                href={item.href}
                className="group flex min-h-[210px] flex-col justify-between rounded-2xl bg-[#F4F3F0] p-6 transition hover:bg-[#ECEAE5]"
              >
                <span className="grid size-9 place-items-center rounded-lg bg-white text-[#0B0B0C] shadow-[0_1px_2px_rgba(11,11,12,0.06)]">
                  <item.icon size={17} aria-hidden="true" />
                </span>
                <div className="mt-10">
                  <h3 className="text-[15px] font-medium text-[#0B0B0C]">{item.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-[#5C5B57]">
                    {item.description}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* ---------- EDITORIAL PHYSICIANS GALLERY ---------- */}
        <section className="border-t border-[#E8E7E2] px-5 py-16 sm:px-10 lg:px-14 lg:py-24" id="doctors">
          <div className="mb-10 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
            <h2 className="font-display text-3xl font-normal tracking-[-0.025em] text-[#0B0B0C] sm:text-4xl">
              Three specialists,
              <br />
              one connected team
            </h2>
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end lg:justify-end">
              <p className="max-w-sm text-sm leading-relaxed text-[#5C5B57]">
                Compare specialties, spoken languages, and published fees before choosing an open time.
              </p>
              <Link
                href="/doctors"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#DCDAD4] bg-white px-4 text-xs font-medium text-[#0B0B0C] transition hover:border-[#0B0B0C]/40"
              >
                All doctors <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {clinic ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {clinic.doctors
                .filter(d => d.active)
                .map(doctor => {
                  const photo = getDoctorPhoto(doctor);
                  return (
                    <Link
                      key={doctor.id}
                      href={`/doctors/${doctor.id}`}
                      className="group flex flex-col"
                    >
                      <div className="aspect-[3/4] overflow-hidden rounded-2xl bg-[#F2F1EC]">
                        {photo ? (
                          <img
                            src={photo}
                            alt={doctor.name}
                            className="h-full w-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="grid h-full w-full place-items-center font-display text-3xl text-[#5C5B57]">
                            {doctor.initials}
                          </div>
                        )}
                      </div>
                      <div className="mt-4 flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs text-[#787771]">{doctor.specialty}</p>
                          <h3 className="mt-0.5 text-lg font-medium text-[#0B0B0C] group-hover:underline">
                            {doctor.name}
                          </h3>
                          <p className="mt-1 text-xs text-[#5C5B57]">
                            {doctor.languages.join(' · ')}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#F4F3F0] px-3 py-1 tabular-nums text-xs font-medium text-[#0B0B0C]">
                          ₹{Math.min(doctor.fees.consultation, doctor.fees.follow_up)}+
                        </span>
                      </div>
                    </Link>
                  );
                })}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#F4F3F0] p-6 text-sm text-[#5C5B57]" role="status">
              {error ? 'The care team is temporarily unavailable.' : 'Loading physicians…'}{' '}
              {error && (
                <button type="button" className="font-medium text-[#0B0B0C] underline" onClick={() => void refresh()}>
                  Retry
                </button>
              )}
            </div>
          )}
        </section>

        {/* ---------- PLAN YOUR VISIT + ACCORDION FAQ ---------- */}
        {clinic && (
          <section className="grid grid-cols-1 gap-10 border-t border-[#E8E7E2] px-5 py-16 sm:px-10 lg:grid-cols-[0.85fr_1.15fr] lg:px-14 lg:py-24">
            <div>
              <h2 className="font-display text-3xl font-normal tracking-[-0.025em] text-[#0B0B0C]">
                Before you visit
              </h2>
              <div className="mt-6 space-y-3 text-sm text-[#5C5B57]">
                <p className="flex items-start gap-2.5">
                  <MapPin size={16} className="mt-0.5 shrink-0 text-[#0B0B0C]" aria-hidden="true" />
                  {clinic.address}
                </p>
                <p className="flex items-start gap-2.5">
                  <Clock3 size={16} className="mt-0.5 shrink-0 text-[#0B0B0C]" aria-hidden="true" />
                  {clinic.hoursLabel}
                </p>
                <p className="flex items-start gap-2.5 tabular-nums">
                  <Phone size={16} className="mt-0.5 shrink-0 text-[#0B0B0C]" aria-hidden="true" />
                  {clinic.phone}
                </p>
              </div>
              <Link
                href="/clinic"
                className="mt-7 inline-flex h-10 items-center gap-2 rounded-full border border-[#DCDAD4] bg-white px-5 text-xs font-medium text-[#0B0B0C] transition hover:border-[#0B0B0C]/40"
              >
                Clinic details <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>

            <div className="border-t border-[#E8E7E2]">
              <Accordion type="single" collapsible defaultValue="faq-0" className="w-full">
                {clinic.faqs.map((faq, index) => (
                  <AccordionItem key={faq.question} value={`faq-${index}`} className="border-[#E8E7E2]">
                    <AccordionTrigger className="py-5 text-[15px] font-medium text-[#0B0B0C] hover:text-[#3F3E3B]">
                      {faq.question}
                    </AccordionTrigger>
                    <AccordionContent className="text-sm leading-relaxed text-[#5C5B57]">
                      {faq.answer}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </section>
        )}

        {/* ---------- DARK CINEMA CLOSING BAND (Hume / LiveKit obsidian stage) ---------- */}
        <section className="px-3 pb-10 sm:px-6 lg:px-10 lg:pb-14">
          <div className="flex flex-col items-center justify-between gap-10 rounded-3xl bg-[#0D0C0B] px-7 py-14 text-[#F5F4F0] md:flex-row md:px-14 md:py-16">
            <div className="max-w-lg text-center md:text-left">
              <p className="text-xs text-[#A3A09A]">Veya Voice Studio</p>
              <h2 className="mt-2 font-display text-3xl font-normal tracking-[-0.025em] text-[#F5F4F0] sm:text-4xl">
                Start with a conversation.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#A3A09A]">
                Speak with Veya or pick a time yourself — both write to the exact same live clinic calendar.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3 md:justify-start">
                <Link
                  href="/assistant"
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-sm font-medium text-[#0D0C0B] transition hover:bg-[#ECEAE5]"
                >
                  Talk to Veya
                </Link>
                <Link
                  href="/book"
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-[#3B3834] px-5 text-sm font-medium text-[#F5F4F0] transition hover:bg-white/10"
                >
                  Book manually
                </Link>
              </div>
            </div>

            <Link href="/assistant" aria-label="Open Veya Voice Studio" className="group relative flex shrink-0 items-center justify-center">
              <VoiceOrb variant="amber" size={168} state="speaking" className="transition-transform duration-500 group-hover:scale-105" />
            </Link>
          </div>
        </section>
      </div>

      {/* Floating voice pill — appears cleanly after scrolling past hero */}
      {showFloatingPill && (
        <Link
          href="/assistant"
          className="floating-voice-pill fixed bottom-5 left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-[#E2E1DC] bg-white/95 py-1.5 pl-1.5 pr-5 text-[13px] font-medium text-[#0B0B0C] shadow-[0_12px_32px_rgba(11,11,12,0.14)] backdrop-blur-md transition hover:scale-[1.02] hover:bg-white"
        >
          <VoiceOrb variant="sage" size={28} state="idle" />
          <span>Talk to Veya</span>
        </Link>
      )}
    </div>
  );
}
