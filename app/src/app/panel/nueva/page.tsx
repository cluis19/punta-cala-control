import { redirect } from 'next/navigation';
import { getSession, atLeast } from '@/lib/auth';
import { getStaffVenue, getZones } from '@/lib/repo';
import { NewReservation } from '@/components/NewReservation';

export const metadata = { title: 'Nueva reserva' };
export const dynamic = 'force-dynamic';

export default async function NewPage() {
  const s = await getSession(); if (!s) redirect('/entrar'); if (!atLeast(s.role, 'host')) redirect('/panel');
  const v = await getStaffVenue(s.org); if (!v) redirect('/panel');
  return <NewReservation tz={v.timezone} zones={await getZones(v.id)} largeOver={v.large_party_over} partyMax={v.party_size_max} />;
}
