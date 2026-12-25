import { BookingPage } from '@/components/cura/booking';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ doctorId?: string; date?: string }>;
}) {
  const params = await searchParams;
  const doctorId = typeof params.doctorId === 'string' ? params.doctorId : undefined;
  const date = typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : undefined;
  return <BookingPage reception doctorId={doctorId} initialDate={date} />;
}
