import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { PinLogin } from '@/components/PinLogin';

export const metadata = { title: 'Entrar', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await getSession()) redirect('/panel');
  return <PinLogin />;
}
