import { BookingPage } from '@/components/cura/booking';

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ doctor?: string }> }) {
    const { doctor } = await searchParams;
    return <BookingPage doctorId={doctor} voice />;
}
