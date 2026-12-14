import { HelpPage } from '@/components/cura/request-pages';
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const q = await searchParams; return <HelpPage appointmentId={q.appointment}/>; }
