import { redirect } from 'next/navigation';
import { getSession, atLeast } from '@/lib/auth';
import { getStaffVenue } from '@/lib/repo';
import { todayIn } from '@/lib/time';
import { StatsView } from '@/components/StatsView';

export const metadata = { title: 'Estadísticas' };
export const dynamic = 'force-dynamic';

export default async function StatsPage() {
  const s = await getSession(); if (!s) redirect('/entrar'); if (!atLeast(s.role, 'manager')) redirect('/panel');
  const v = await getStaffVenue(s.org); if (!v) redirect('/panel');
  return <StatsView today={todayIn(v.timezone)} />;
}
