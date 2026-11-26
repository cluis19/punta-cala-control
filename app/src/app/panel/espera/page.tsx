import { redirect } from 'next/navigation';
import { getSession, atLeast } from '@/lib/auth';
import { getStaffVenue } from '@/lib/repo';
import { todayIn } from '@/lib/time';
import { WaitlistPanel } from '@/components/WaitlistPanel';

export const metadata = { title: 'Lista de espera' };
export const dynamic = 'force-dynamic';

export default async function WaitlistPage() {
  const s = await getSession(); if (!s) redirect('/entrar');
  const v = await getStaffVenue(s.org); if (!v) redirect('/panel');
  return <WaitlistPanel canEdit={atLeast(s.role, 'host')} today={todayIn(v.timezone)} />;
}
