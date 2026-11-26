import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { StaffNav, LogoutButton } from '@/components/StaffNav';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Panel', robots: { index: false } };

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession(); if (!s) redirect('/entrar');
  return (
    <div className="shell">
      <header className="shell-head">
        <span className="brand">Punta Cala</span>
        <div className="row"><span className="muted" style={{ fontSize: 'var(--text-sm)' }}>{s.name}</span><LogoutButton /></div>
      </header>
      <nav className="shell-side" aria-label="Principal"><StaffNav variant="side" role={s.role} /></nav>
      <main className="shell-main" id="main">{children}</main>
      <div className="shell-nav"><nav className="bottomnav" aria-label="Principal"><StaffNav variant="bottom" role={s.role} /></nav></div>
    </div>
  );
}
