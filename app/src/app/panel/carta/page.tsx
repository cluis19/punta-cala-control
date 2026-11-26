import { redirect } from 'next/navigation';
import { getSession, atLeast } from '@/lib/auth';
import { MenuEditor } from '@/components/MenuEditor';

export const metadata = { title: 'Carta' };
export const dynamic = 'force-dynamic';

export default async function MenuPage() {
  const s = await getSession(); if (!s) redirect('/entrar');
  return <MenuEditor canEdit={atLeast(s.role, 'manager')} canToggle={atLeast(s.role, 'host')} />;
}
