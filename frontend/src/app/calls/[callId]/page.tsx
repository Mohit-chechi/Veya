import { CallDetailView } from '@/components/call-detail-view';

export default async function CallDetailPage({
  params,
}: {
  params: Promise<{ callId: string }>;
}) {
  const { callId } = await params;
  return <CallDetailView callId={callId} />;
}
