import { StaffCalendar } from '@/components/cura/staff-pages';
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const q = await searchParams; return <StaffCalendar initialDate={q.date}/>; }
