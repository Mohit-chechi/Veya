import { VerifyPage } from '@/components/cura/auth-pages';
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const q = await searchParams; return <VerifyPage returnTo={q.returnTo}/>; }
