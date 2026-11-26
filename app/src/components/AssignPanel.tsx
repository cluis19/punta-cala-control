'use client';
import { useState } from 'react';
import { PlanPicker } from './PlanPicker';
import { api, errText } from '@/lib/client';
import type { PlanTable } from '@/lib/repo';

/** Choose the tables for a booking (also how a large-party request becomes a confirmed booking). */
export function AssignPanel({ reservationId, startAt, party, confirmLabel, onClose, onDone }: {
  reservationId: string; startAt: string; party: number; confirmLabel: string; onClose: () => void; onDone: (msg: string) => void;
}) {
  const [sel, setSel] = useState<Set<string>>(new Set()); const [seats, setSeats] = useState<Map<string, PlanTable>>(new Map());
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [init, setInit] = useState(false);
  const total = [...sel].reduce((a, id) => a + (seats.get(id)?.seats ?? 0), 0);
  const names = [...sel].map(id => seats.get(id)?.name).filter(Boolean).join(' + ');

  async function save() {
    setBusy(true); setErr(null);
    const r = await api(`/api/staff/reservations/${reservationId}/assign`, { method: 'POST', body: { tables: [...sel], confirm: true } });
    setBusy(false);
    if (r.ok) onDone(`Mesas asignadas: ${names}`); else setErr(errText(r.data.error));
  }
  return (
    <div className="stack sheet-panel" role="region" aria-label="Elegir mesas">
      <PlanPicker at={startAt} mode="select" ownReservationId={reservationId} selected={sel}
        onLoaded={(tables) => { const m = new Map(tables.map(t => [t.id, t])); setSeats(m); if (!init) { setInit(true); setSel(new Set(tables.filter(t => t.reservation_id === reservationId).map(t => t.id))); } }}
        onToggle={(t) => setSel(s => { const n = new Set(s); n.has(t.id) ? n.delete(t.id) : n.add(t.id); return n; })} />
      <p role="status" aria-live="polite" className={total && total < party ? 'error-text' : 'hint'}>
        {sel.size ? `Mesas elegidas: ${names} · ${total} plazas para ${party} personas${total < party ? ' (con sillas extra puede bastar)' : ''}` : 'Toca las mesas libres que quieras usar.'}
      </p>
      {err && <div className="banner banner-danger" role="alert"><span /><div>{err}</div><span /></div>}
      <div className="row-wrap">
        <button type="button" className={`btn btn-primary${busy ? ' is-loading' : ''}`} aria-disabled={!sel.size || busy} onClick={() => sel.size && !busy && save()}>{confirmLabel}</button>
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cerrar</button>
      </div>
    </div>
  );
}
