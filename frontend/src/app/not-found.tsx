import Link from 'next/link';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import { VoiceOrb } from '@/components/ui/voice-orb';

export default function NotFound() {
  return (
    <div className="bg-[#FDFCFC] px-4 py-24">
      <div className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border border-[#E8E7E2] bg-white p-10 text-center">
        <VoiceOrb variant="pearl" size={88} state="idle" className="mb-5" />
        <p className="text-xs font-medium text-[#787771]">404</p>
        <h1 className="mt-2 font-display text-3xl font-normal tracking-[-0.025em] text-[#0B0B0C]">
          Yeh page nahi mila.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#5C5B57]">
          The link may have moved or expired. Return home or pick an open time directly.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link className="btn primary" href="/">
            <ArrowLeft size={15} /> Back to home
          </Link>
          <Link className="btn outline" href="/book">
            <CalendarDays size={15} /> Book an appointment
          </Link>
        </div>
      </div>
    </div>
  );
}
