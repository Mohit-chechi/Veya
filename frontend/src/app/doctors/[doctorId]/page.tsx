import { DoctorsPage } from '@/components/cura/public-pages';
export default async function Page({ params }: { params: Promise<{ doctorId: string }> }) { const p = await params; return <DoctorsPage doctorId={p.doctorId}/>; }
