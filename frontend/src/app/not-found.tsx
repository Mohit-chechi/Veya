import Link from 'next/link';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import { VoiceOrb } from '@/components/ui/voice-orb';

export default function NotFound() {
  return (
    <div className="bg-[#F8FAFC] px-4 py-24">
      <div className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center">
        <VoiceOrb variant="pearl" size={88} state="idle" className="mb-5" />
        <p className="text-xs font-medium text-[#64748B]">404</p>
        <h1 className="mt-2 font-display text-3xl font-normal tracking-[-0.025em] text-[#0F172A]">
          Yeh page nahi mila.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#475569]">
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
