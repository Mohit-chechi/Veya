import { BookingPage } from '@/components/cura/booking';
import { redirect } from 'next/navigation';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ doctor?: string; mode?: string; from?: string }>;
}) {
  const { doctor, mode, from } = await searchParams;
  if (mode === 'voice') {
    redirect(doctor ? `/assistant?doctor=${encodeURIComponent(doctor)}` : '/assistant');
  }
  return <BookingPage doctorId={doctor} voiceFallback={from === 'voice_error'} />;
}
