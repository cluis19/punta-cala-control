'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, errText } from '@/lib/client';
import { hourLabel, localDate } from '@/lib/time';
import { AssignPanel } from './AssignPanel';
import { Icon } from './Icons';
import { useToast } from './Toast';
import type { AgendaRow } from '@/lib/repo';

/** Large-party requests (over 10): the guest was told we contact them within 24 h. Staff call, then assign tables and confirm. */
export function Requests() {
  const [rows, setRows] = useState<AgendaRow[] | null>(null); const [tz, setTz] = useState('Europe/Madrid'); const [assign, setAssign] = useState<string | null>(null); const [toast, show] = useToast(); const [err, setErr] = useState(false);
  const load = useCallback(async () => { const r = await api<{ rows: AgendaRow[]; timezone: string }>('/api/staff/followups'); if (!r.ok) { setErr(true); return; } setErr(false); setRows(r.data.rows as AgendaRow[]); setTz(r.data.timezone as string); }, []);
  useEffect(() => { load(); }, [load]);
  async function reject(id: string) { const r = await api(`/api/staff/reservations/${id}`, { method: 'PATCH', body: { action: 'cancel' } }); if (r.ok) { show({ text: 'Solicitud descartada' }); load(); } else show({ text: errText(r.data.error), tone: 'error' }); }

  return (
    <>
      <div className="page-title"><h1>Solicitudes por confirmar</h1><Link className="btn btn-secondary link-btn" href="/panel">Volver a la agenda</Link></div>
      <p className="muted">Grupos de más de 10 personas. Al cliente se le ha dicho que le contactamos en menos de 24 horas.</p>
      {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>No se han podido cargar las solicitudes.</div><button className="btn btn-secondary" onClick={load}>Reintentar</button></div>}
      {!rows && !err && <div className="skeleton" style={{ height: 96 }} aria-busy="true" />}
      {rows && rows.length === 0 && <div className="empty"><Icon name="check" large /><h3>No hay solicitudes pendientes</h3><p className="muted">Cuando alguien pida mesa para más de 10 aparecerá aquí.</p></div>}
      <div className="stack">
        {rows?.map(r => {
          const due = r.followup_due_at ? new Date(r.followup_due_at) : null; const hours = due ? Math.round((due.getTime() - Date.now()) / 3600_000) : null;
          return (
            <section key={r.id} className="card stack" aria-label={`Solicitud de ${r.guest_name}`}>
              <div className="row spread"><strong>{r.guest_name} · {r.party_size} personas</strong>
                <span className={`badge ${hours !== null && hours < 4 ? 'badge-noshow' : 'badge-pending'}`}>{hours === null ? 'Por confirmar' : hours < 0 ? `Vencida hace ${-hours} h` : `Contactar en ${hours} h`}</span></div>
              <p>{new Intl.DateTimeFormat('es-ES', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(r.start_at))} · hora aprox. {hourLabel(r.start_at, tz)}</p>
              <div className="row-wrap">
                {r.guest_phone && <a className="btn btn-secondary" href={`tel:${r.guest_phone}`}><Icon name="phone" />{r.guest_phone}</a>}
                {r.guest_email && <a className="btn btn-secondary" href={`mailto:${r.guest_email}`}>{r.guest_email}</a>}
              </div>
              {r.notes && <p><strong>Comentarios:</strong> {r.notes}</p>}
              <div className="row-wrap">
                <button type="button" className="btn btn-primary" onClick={() => setAssign(assign === r.id ? null : r.id)} aria-expanded={assign === r.id}>Asignar mesas y confirmar</button>
                <button type="button" className="btn btn-secondary" onClick={() => reject(r.id)}>Descartar</button>
                <span className="hint" style={{ alignSelf: 'center' }}>{localDate(r.start_at, tz)}</span>
              </div>
              {assign === r.id && <AssignPanel reservationId={r.id} startAt={r.start_at} party={r.party_size} confirmLabel="Guardar y confirmar" onClose={() => setAssign(null)} onDone={m => { setAssign(null); show({ text: m }); load(); }} />}
            </section>
          );
        })}
      </div>
      {toast}
    </>
  );
}
