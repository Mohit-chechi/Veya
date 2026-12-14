import { AppointmentDetail } from '@/components/cura/patient-pages';
export default async function Page({ params }: { params: Promise<{ appointmentId: string }> }) { const p = await params; return <AppointmentDetail id={p.appointmentId} staffView/>; }
