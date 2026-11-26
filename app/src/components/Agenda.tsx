'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, errText } from '@/lib/client';
import { addDays, hourLabel } from '@/lib/time';
import { Icon } from './Icons';
import { useToast } from './Toast';
import { AssignPanel } from './AssignPanel';
import type { AgendaRow } from '@/lib/repo';

type Resp = { date: string; timezone: string; isOpen: boolean; schedule: string | null; covers: number; rows: AgendaRow[]; followups: number; role: string };
const BADGE: Record<string, [string, string]> = {
  pending: ['badge-pending', 'Por confirmar'], confirmed: ['badge-reserved', 'Reservada'], seated: ['badge-seated', 'Sentada'],
  completed: ['badge-seated', 'Terminada'], cancelled: ['badge-cancelled', 'Cancelada'], no_show: ['badge-noshow', 'No vino'],
};

export function Agenda({ initialDate }: { initialDate?: string }) {
  const [date, setDate] = useState<string | null>(initialDate ?? null);
  const [data, setData] = useState<Resp | null>(null); const [error, setError] = useState(false);
  const [open, setOpen] = useState<string | null>(null); const [confirming, setConfirming] = useState<string | null>(null); const [assign, setAssign] = useState<string | null>(null);
  const [toast, show] = useToast();

  const load = useCallback(async () => {
    const r = await api<Resp>(`/api/staff/agenda${date ? `?date=${date}` : ''}`);
    if (!r.ok) { setError(true); return; } setError(false); setData(r.data as Resp); if (!date) setDate((r.data as Resp).date);
  }, [date]);
  useEffect(() => { load(); const i = setInterval(load, 20_000); return () => clearInterval(i); }, [load]);

  async function act(id: string, action: string, okMsg: string) {
    const r = await api(`/api/staff/reservations/${id}`, { method: 'PATCH', body: { action } });
    if (r.ok) { show({ text: okMsg }); setConfirming(null); load(); } else show({ text: errText(r.data.error), tone: 'error' });
  }

  if (error && !data) return <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>No se ha podido cargar la agenda.</div><button className="btn btn-secondary" onClick={load}>Reintentar</button></div>;
  if (!data) return <div className="stack" aria-busy="true"><div className="skeleton" style={{ height: 72 }} /><div className="skeleton" style={{ height: 72 }} /><div className="skeleton" style={{ height: 72 }} /><p className="hint">Cargando la agenda…</p></div>;

  const tz = data.timezone; const canAct = ['host', 'manager', 'owner'].includes(data.role);
  const title = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${data.date}T12:00:00Z`));
  const live = data.rows.filter(r => !['cancelled', 'no_show'].includes(r.status));

  return (
    <>
      <div className="page-title">
        <div><p className="muted" style={{ fontSize: 'var(--text-sm)' }}>{data.schedule ? `Calendario: ${data.schedule}` : 'Sin calendario'}</p><h1>{title}</h1></div>
        <span className="pill" title="Comensales sin contar solicitudes pendientes"><Icon name="users" />{data.covers} comensales</span>
      </div>
      <div className="date-nav" role="group" aria-label="Cambiar de día">
        <button className="icon-btn" type="button" aria-label="Día anterior" onClick={() => setDate(addDays(data.date, -1))}><Icon name="left" /></button>
        <input className="input" type="date" style={{ width: 'auto', minHeight: 44 }} aria-label="Elegir fecha" value={data.date} onChange={e => e.target.value && setDate(e.target.value)} />
        <button className="icon-btn" type="button" aria-label="Día siguiente" onClick={() => setDate(addDays(data.date, 1))}><Icon name="right" /></button>
        <button className="btn btn-secondary" type="button" onClick={() => setDate(null)}>Hoy</button>
        <button className="btn btn-secondary" type="button" onClick={() => window.print()}>Imprimir</button>
      </div>

      {data.followups > 0 && (
        <Link className="banner banner-warning link-btn" href="/panel/solicitudes" style={{ textDecoration: 'none' }}>
          <Icon name="clock" large /><div><strong>{data.followups} {data.followups === 1 ? 'solicitud' : 'solicitudes'} por confirmar</strong>Grupos de más de 10 personas. Hay que contactar a los clientes.</div><Icon name="right" />
        </Link>
      )}
      {!data.isOpen && (
        <div className="empty"><Icon name="calendar" large /><h3>Este día no hay servicio</h3><p className="muted">Si quieres abrir, usa «Abrir fechas» en Gestión.</p><Link className="btn btn-secondary link-btn" href="/panel/gestion">Ir a Gestión</Link></div>
      )}
      {data.isOpen && data.rows.length === 0 && <div className="empty"><Icon name="users" large /><h3>Aún no hay reservas</h3><p className="muted">Las nuevas aparecerán aquí al momento.</p>{canAct && <Link className="btn btn-primary link-btn" href="/panel/nueva">Nueva reserva</Link>}</div>}

      <div className="agenda" role="list" aria-label="Reservas del día">
        {data.rows.map(r => {
          const [cls, txt] = BADGE[r.status] ?? ['badge-reserved', r.status]; const isOpen = open === r.id;
          const dim = ['cancelled', 'no_show'].includes(r.status);
          return (
            <div role="listitem" key={r.id} className={`res${r.needs_followup && r.status === 'pending' ? ' is-pending' : ''}${dim ? ' is-cancelled' : ''}`} data-status={r.status}>
              <time dateTime={r.start_at}>{hourLabel(r.start_at, tz)}</time>
              <button type="button" className="row-main" style={{ all: 'unset', cursor: 'pointer', display: 'block' }} aria-expanded={isOpen} aria-controls={`d-${r.id}`} onClick={() => setOpen(isOpen ? null : r.id)}>
                <div className="who">{r.guest_name}<span className={`badge ${cls}`}>{txt}</span></div>
                <div className="meta"><span>{r.party_size} pax</span><span>{r.tables?.length ? r.tables.join(' + ') : r.needs_followup ? 'sin mesa asignada' : 'sin mesa'}</span>
                  {r.notes && <span className="note-flag"><Icon name="note" size={12} />{r.notes.length > 24 ? r.notes.slice(0, 23) + '…' : r.notes}</span>}
                  {r.staff_notes && <span aria-label="Tiene nota interna"><Icon name="lock" size={16} /></span>}</div>
              </button>
              {canAct && r.status === 'confirmed' && <button className="btn btn-primary btn-sm" style={{ minHeight: 44 }} type="button" onClick={() => act(r.id, 'seat', `${r.guest_name} sentada/o`)}>Sentar</button>}
              {canAct && r.status === 'seated' && <button className="btn btn-secondary btn-sm" style={{ minHeight: 44 }} type="button" onClick={() => act(r.id, 'complete', 'Mesa liberada')}>Terminar</button>}
              {canAct && r.status === 'pending' && <button className="btn btn-secondary btn-sm" style={{ minHeight: 44 }} type="button" onClick={() => { setOpen(r.id); setAssign(r.id); }}>Asignar</button>}
              {!(canAct && ['confirmed', 'seated', 'pending'].includes(r.status)) && <span />}
              {isOpen && (
                <div className="res-detail" id={`d-${r.id}`}>
                  <div className="row-wrap">
                    {r.guest_phone && <a className="btn btn-secondary btn-sm" style={{ minHeight: 44 }} href={`tel:${r.guest_phone}`}><Icon name="phone" />{r.guest_phone}</a>}
                    {r.guest_email && <span className="muted">{r.guest_email}</span>}
                    <span className="muted">{r.guest_visits} {r.guest_visits === 1 ? 'visita' : 'visitas'} · origen: {r.source}</span>
                  </div>
                  {r.guest_allergies?.length > 0 && <p><strong>Alergias:</strong> {r.guest_allergies.join(', ')}</p>}
                  {r.notes && <p><strong>Comentarios:</strong> {r.notes}</p>}
                  {r.staff_notes && <p className="note-flag" style={{ justifySelf: 'start', whiteSpace: 'normal' }}><Icon name="lock" size={14} /> Interno: {r.staff_notes}</p>}
                  {canAct && !dim && r.status !== 'completed' && (
                    <div className="res-actions">
                      {r.status !== 'pending' && <button type="button" className="btn btn-secondary btn-sm" style={{ minHeight: 44 }} onClick={() => setAssign(assign === r.id ? null : r.id)}>Cambiar mesas</button>}
                      {r.status === 'seated' && <button type="button" className="btn btn-secondary btn-sm" style={{ minHeight: 44 }} onClick={() => act(r.id, 'unseat', 'Vuelve a reservada')}>Deshacer sentada</button>}
                      {['pending', 'confirmed'].includes(r.status) && <button type="button" className="btn btn-secondary btn-sm" style={{ minHeight: 44 }} onClick={() => act(r.id, 'no_show', 'Marcada como no vino')}>No vino</button>}
                      <button type="button" className="btn btn-danger btn-sm" style={{ minHeight: 44 }} onClick={() => setConfirming(r.id)}>Cancelar</button>
                    </div>
                  )}
                  {confirming === r.id && (
                    <div className="banner banner-danger" role="alertdialog" aria-label="Confirmar cancelación" style={{ gridTemplateColumns: '1fr' }}>
                      <div><strong>¿Cancelar la reserva de {r.guest_name}?</strong>Se liberan sus mesas. Aviso al cliente por teléfono si hace falta.</div>
                      <div className="row-wrap"><button type="button" className="btn btn-danger" onClick={() => act(r.id, 'cancel', 'Reserva cancelada')}>Sí, cancelar</button><button type="button" className="btn btn-secondary" onClick={() => setConfirming(null)}>No</button></div>
                    </div>
                  )}
                  {assign === r.id && <AssignPanel reservationId={r.id} startAt={r.start_at} party={r.party_size} confirmLabel={r.status === 'pending' ? 'Guardar y confirmar' : 'Guardar mesas'} onClose={() => setAssign(null)} onDone={m => { setAssign(null); show({ text: m }); load(); }} />}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {data.isOpen && live.length > 0 && <p className="hint">Se actualiza solo cada 20 segundos.</p>}
      {toast}
    </>
  );
}
