import { AnalyticsRecords } from '@/components/cura/analytics';
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) { const filter = await searchParams; return <AnalyticsRecords filter={filter}/>; }
