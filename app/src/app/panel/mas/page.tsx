import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession, atLeast } from '@/lib/auth';
import { Icon } from '@/components/Icons';

export const metadata = { title: 'Más' };
export const dynamic = 'force-dynamic';

export default async function MorePage() {
  const s = await getSession(); if (!s) redirect('/entrar');
  const items = [
    { href: '/panel/carta', icon: 'book', label: 'Carta digital', text: 'Platos, precios, alérgenos y código QR.', ok: true },
    { href: '/panel/estadisticas', icon: 'chart', label: 'Estadísticas', text: 'Comensales, no-shows y cancelaciones.', ok: atLeast(s.role, 'manager') },
    { href: '/panel/ajustes', icon: 'sliders', label: 'Ajustes', text: 'Local, mesas, calendario y equipo.', ok: atLeast(s.role, 'manager') },
  ].filter(i => i.ok);
  return (
    <>
      <div className="page-title"><h1>Más</h1></div>
      <div className="stack">{items.map(i => <Link key={i.href} href={i.href} className="card row" style={{ textDecoration: 'none', color: 'inherit', minHeight: 64 }}><Icon name={i.icon} large /><div><strong>{i.label}</strong><br /><span className="muted">{i.text}</span></div></Link>)}</div>
    </>
  );
}
