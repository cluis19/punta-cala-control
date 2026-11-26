'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, errText } from '@/lib/client';
import { Icon } from './Icons';
import { useToast } from './Toast';
import type { WaitRow } from '@/lib/features';

const STATUS: Record<string, { text: string; cls: string }> = {
  waiting: { text: 'Esperando', cls: 'badge-pending' }, offered: { text: 'Avisado', cls: 'badge-reserved' },
  booked: { text: 'Ya reservó', cls: 'badge-seated' }, expired: { text: 'Caducada', cls: 'badge-cancelled' }, cancelled: { text: 'Quitada', cls: 'badge-cancelled' },
};
const longDate = (d: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d}T12:00:00Z`));

export function WaitlistPanel({ canEdit, today }: { canEdit: boolean; today: string }) {
  const [rows, setRows] = useState<WaitRow[] | null>(null); const [err, setErr] = useState(false); const [toast, show] = useToast(); const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ date: today, party: 2, earliest: '', latest: '', name: '', phone: '', email: '' }); const [busy, setBusy] = useState(false); const [formErr, setFormErr] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await api<{ rows: WaitRow[] }>('/api/staff/waitlist'); if (!r.ok) { setErr(true); return; } setErr(false); setRows(r.data.rows as WaitRow[]); }, []);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);

  async function act(id: string, action: 'offer' | 'cancel' | 'booked') {
    const r = await api(`/api/staff/waitlist/${id}`, { method: 'PATCH', body: { action } });
    if (r.ok) { show({ text: action === 'offer' ? 'Aviso enviado' : action === 'booked' ? 'Marcada como reservada' : 'Quitada de la lista' }); load(); } else show({ text: errText(r.data.error), tone: 'error' });
  }
  async function add(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setFormErr(null);
    const r = await api('/api/staff/waitlist', { method: 'POST', body: { ...f, earliest: f.earliest || null, latest: f.latest || null, phone: f.phone || null, email: f.email || null } });
    setBusy(false);
    if (r.ok) { show({ text: 'Apuntada en la lista de espera' }); setAdding(false); setF({ ...f, name: '', phone: '', email: '' }); load(); }
    else setFormErr(r.data.error === 'waitlist_full' ? 'La lista de ese día está completa.' : r.data.error === 'date_out_of_range' ? 'Esa fecha no es válida.' : r.data.error === 'party_size_out_of_range' ? 'Para más de 10 personas se usa una solicitud de grupo, no la lista de espera.' : errText(r.data.error));
  }

  const open = rows?.filter(r => r.status === 'waiting' || r.status === 'offered') ?? []; const closed = rows?.filter(r => r.status !== 'waiting' && r.status !== 'offered') ?? [];
  const byDate = open.reduce<Record<string, WaitRow[]>>((m, r) => ((m[r.service_date] ??= []).push(r), m), {});

  const card = (r: WaitRow) => {
    const s = STATUS[r.status] ?? { text: r.status, cls: '' }; const hot = r.status === 'waiting' && r.open_slots > 0;
    return (
      <section key={r.id} className="card stack" aria-label={`${r.guest_name}, ${r.party_size} personas`}>
        <div className="row spread"><strong>{r.guest_name} · {r.party_size} {r.party_size === 1 ? 'persona' : 'personas'}</strong><span className={`badge ${s.cls}`}>{s.text}</span></div>
        <p className="muted">{r.earliest || r.latest ? `Hora: ${r.earliest ? `desde las ${r.earliest}` : ''}${r.earliest && r.latest ? ' ' : ''}${r.latest ? `hasta las ${r.latest}` : ''}` : 'Cualquier hora'}{r.notes ? ` · ${r.notes}` : ''}</p>
        {hot && <div className="banner banner-success" role="status"><Icon name="check" large /><div><strong>Hay hueco ahora</strong> ({r.open_slots} {r.open_slots === 1 ? 'hora libre' : 'horas libres'} en su franja). El aviso automático sale en unos minutos, o avísale ya.</div><span /></div>}
        {r.status === 'offered' && r.offer_expires_at && <p className="hint">Tiene hasta las {new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(r.offer_expires_at))} para reservar.</p>}
        <div className="row-wrap">
          {r.phone && <a className="btn btn-secondary link-btn" href={`tel:${r.phone}`}><Icon name="phone" />{r.phone}</a>}
          {r.email && <a className="btn btn-secondary link-btn" href={`mailto:${r.email}`}>{r.email}</a>}
        </div>
        {canEdit && (r.status === 'waiting' || r.status === 'offered') && (
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={() => act(r.id, 'offer')}>{r.status === 'offered' ? 'Avisar otra vez' : 'Avisar ahora'}</button>
            <button type="button" className="btn btn-secondary" onClick={() => act(r.id, 'booked')}>Ya tiene mesa</button>
            <button type="button" className="btn btn-ghost" onClick={() => act(r.id, 'cancel')}>Quitar</button>
          </div>)}
      </section>
    );
  };

  return (
    <>
      <div className="page-title"><h1>Lista de espera</h1>{canEdit && <button type="button" className="btn btn-primary" aria-expanded={adding} onClick={() => setAdding(a => !a)}><Icon name="plus" />Apuntar a alguien</button>}</div>
      <p className="muted">Clientes que no encontraron mesa. Cuando se libera una (por una cancelación, un cierre levantado o una mesa desbloqueada) el sistema les avisa solo, por orden de llegada, y tienen unas 2 horas para reservar. Si prefieres llamar tú, usa «Avisar ahora».</p>
      {adding && (
        <form className="card stack" onSubmit={add} aria-label="Apuntar a la lista de espera" noValidate>
          {formErr && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{formErr}</div><span /></div>}
          <div className="row-wrap">
            <div className="field"><label htmlFor="w-date">Día</label><input id="w-date" className="input" type="date" min={today} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} required /></div>
            <div className="field"><label htmlFor="w-party">Personas</label><input id="w-party" className="input" type="number" min={1} max={10} value={f.party} onChange={e => setF({ ...f, party: Number(e.target.value) })} /></div>
            <div className="field"><label htmlFor="w-from">Desde las <span className="optional">(opcional)</span></label><input id="w-from" className="input" type="time" value={f.earliest} onChange={e => setF({ ...f, earliest: e.target.value })} /></div>
            <div className="field"><label htmlFor="w-to">Hasta las <span className="optional">(opcional)</span></label><input id="w-to" className="input" type="time" value={f.latest} onChange={e => setF({ ...f, latest: e.target.value })} /></div>
          </div>
          <div className="field"><label htmlFor="w-name">Nombre</label><input id="w-name" className="input" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} maxLength={80} required /></div>
          <div className="row-wrap">
            <div className="field"><label htmlFor="w-phone">Teléfono</label><input id="w-phone" className="input" type="tel" inputMode="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
            <div className="field"><label htmlFor="w-email">Email</label><input id="w-email" className="input" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></div>
          </div>
          <p className="hint">Pregunta al cliente si quiere que le avisemos. Hace falta teléfono o email.</p>
          <div className="row-wrap"><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Apuntar'}</button><button className="btn btn-ghost" type="button" onClick={() => setAdding(false)}>Cancelar</button></div>
        </form>)}
      {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>No se ha podido cargar la lista.</div><button className="btn btn-secondary" onClick={load}>Reintentar</button></div>}
      {!rows && !err && <div className="skeleton" style={{ height: 96 }} aria-busy="true" />}
      {rows && open.length === 0 && <div className="empty"><Icon name="check" large /><h3>Nadie en la lista de espera</h3><p className="muted">Cuando un día se llene, los clientes podrán apuntarse desde la web de reservas.</p></div>}
      <div className="stack">
        {Object.entries(byDate).map(([d, list]) => (
          <div key={d} className="stack"><h2 style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)', textTransform: 'capitalize' }}>{longDate(d)} <span className="muted" style={{ fontWeight: 400 }}>· {list.length}</span></h2>{list.map(card)}</div>
        ))}
        {closed.length > 0 && <details className="card"><summary>Últimos dos días ({closed.length})</summary><div className="stack" style={{ marginTop: 12 }}>{closed.map(card)}</div></details>}
      </div>
      {toast}
    </>
  );
}
