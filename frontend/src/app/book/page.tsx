import { BookingPage } from '@/components/cura/booking';
import { redirect } from 'next/navigation';

export default async function Page({ searchParams }: { searchParams: Promise<{ doctor?: string; mode?: string }> }) {
    const { doctor, mode } = await searchParams;
    if (mode === 'voice') redirect(doctor ? `/assistant?doctor=${encodeURIComponent(doctor)}` : '/assistant');
    return <BookingPage doctorId={doctor} />;
}
