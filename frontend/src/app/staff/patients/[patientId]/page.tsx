import { PatientHistory } from '@/components/cura/request-pages';
export default async function Page({ params }: { params: Promise<{ patientId: string }> }) { const p = await params; return <PatientHistory id={p.patientId}/>; }
