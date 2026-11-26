'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from './Icons';
import { api } from '@/lib/client';

const ITEMS = [
  { href: '/panel', label: 'Agenda', icon: 'list', min: 'staff' },
  { href: '/panel/plano', label: 'Plano', icon: 'plan', min: 'staff' },
  { href: '/panel/nueva', label: 'Nueva', icon: 'plus', min: 'host' },
  { href: '/panel/espera', label: 'Espera', icon: 'clock', min: 'staff' },
  { href: '/panel/gestion', label: 'Gestión', icon: 'sliders', min: 'staff' },
];
const RANK: Record<string, number> = { staff: 0, host: 1, manager: 2, owner: 3 };

export function StaffNav({ variant, role }: { variant: 'side' | 'bottom'; role: string }) {
  const path = usePathname();
  const items = ITEMS.filter(i => RANK[role] >= RANK[i.min]);
  const cur = (h: string) => (h === '/panel' ? path === '/panel' || path.startsWith('/panel/solicitudes') : path.startsWith(h));
  return (
    <>
      {items.map(i => (
        <Link key={i.href} href={i.href} aria-current={cur(i.href) ? 'page' : undefined}><Icon name={i.icon} large />{i.label}</Link>
      ))}
      {variant === 'side' && <Link href="/panel/carta" aria-current={path.startsWith('/panel/carta') ? 'page' : undefined}><Icon name="book" large />Carta</Link>}
      {variant === 'side' && RANK[role] >= 2 && <Link href="/panel/estadisticas" aria-current={path.startsWith('/panel/estadisticas') ? 'page' : undefined}><Icon name="chart" large />Estadísticas</Link>}
      {variant === 'side' && RANK[role] >= 2 && <Link href="/panel/ajustes" aria-current={path.startsWith('/panel/ajustes') ? 'page' : undefined}><Icon name="sliders" large />Ajustes</Link>}
      {variant === 'bottom' && <Link href="/panel/mas" aria-current={path.startsWith('/panel/mas') || path.startsWith('/panel/carta') || path.startsWith('/panel/estadisticas') || path.startsWith('/panel/ajustes') ? 'page' : undefined}><Icon name="list" large />Más</Link>}
    </>
  );
}

export function LogoutButton() {
  const router = useRouter();
  return <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} onClick={async () => { await api('/api/auth/logout', { method: 'POST' }); router.replace('/entrar'); router.refresh(); }}>Salir</button>;
}
