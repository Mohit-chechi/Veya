import type { Doctor } from '@/api/clinic';

export function getDoctorPhoto(doctor: Pick<Doctor, 'name' | 'id'>): string | null {
  const key = `${doctor.id} ${doctor.name}`.toLowerCase();
  if (key.includes('meera')) return '/images/doctor-meera.jpg';
  if (key.includes('arjun')) return '/images/doctor-arjun.jpg';
  if (key.includes('naina')) return '/images/doctor-naina.jpg';
  return null;
}
