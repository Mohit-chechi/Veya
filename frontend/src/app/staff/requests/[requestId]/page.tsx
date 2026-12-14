import { RequestDetail } from '@/components/cura/request-pages';
export default async function Page({ params }: { params: Promise<{ requestId: string }> }) { const p = await params; return <RequestDetail id={p.requestId} staffView/>; }
