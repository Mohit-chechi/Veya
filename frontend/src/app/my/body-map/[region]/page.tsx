import { PatientBodyRegion } from '@/components/cura/companion-pages';
export default async function Page({ params }: { params: Promise<{ region: string }> }) {
  const { region } = await params;
  return <PatientBodyRegion slug={region} />;
}
