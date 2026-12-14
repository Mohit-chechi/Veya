import { StaffRequests } from '@/components/cura/request-pages';
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const q = await searchParams; return <StaffRequests initialCategory={q.category} initialStatus={q.status} initialOwner={q.owner}/>; }
