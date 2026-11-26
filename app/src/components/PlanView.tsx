'use client';
import { useEffect, useMemo, useState } from 'react';
import { PlanPicker } from './PlanPicker';
import { api } from '@/lib/client';
import { instantFromLocal, localDate, hourLabel } from '@/lib/time';
import { useToast } from './Toast';
import type { PlanTable } from '@/lib/repo';

const TZ = 'Europe/Madrid';
const roundNow = () => { const d = new Date(); d.setMinutes(Math.ceil(d.getMinutes() / 10) * 10, 0, 0); return d.toISOString(); };

/** S14: the room at a chosen date and time. Tap a table to see who has it. */
export function PlanView() {
  const [base, setBase] = useState<string>(() => roundNow());
  const [date, setDate] = useState(() => localDate(roundNow(), TZ)); const [time, setTime] = useState(() => hourLabel(roundNow(), TZ));
  const [sel, setSel] = useState<PlanTable | null>(null); const [toast, show] = useToast(); const [tick, setTick] = useState(0);
  const at = useMemo(() => (date && /^\d{2}:\d{2}$/.test(time) ? instantFromLocal(date, time, TZ) : base), [date, time, base]);
  useEffect(() => { setSel(null); }, [at]);

  async function unblock(id: string) {
    const r = await api(`/api/staff/blocks/${id}`, { method: 'DELETE' });
    if (r.ok) { show({ text: 'Bloqueo quitado' }); setSel(null); setTick(t => t + 1); } else show({ text: 'No se ha podido quitar el bloqueo', tone: 'error' });
  }
  return (
    <>
      <div className="page-title"><h1>Plano</h1></div>
      <div className="date-nav" role="group" aria-label="Momento a mostrar">
        <input className="input" type="date" style={{ width: 'auto', minHeight: 44 }} aria-label="Fecha" value={date} onChange={e => setDate(e.target.value)} />
        <input className="input" type="time" step={600} style={{ width: 'auto', minHeight: 44 }} aria-label="Hora" value={time} onChange={e => setTime(e.target.value)} />
        <button className="btn btn-secondary" type="button" onClick={() => { const n = roundNow(); setBase(n); setDate(localDate(n, TZ)); setTime(hourLabel(n, TZ)); }}>Ahora</button>
      </div>
      <PlanPicker key={tick} at={at} mode="view" selected={new Set()} onInspect={setSel} refreshMs={20_000} />
      <div role="status" aria-live="polite">
        {sel && (
          <div className="card stack">
            <strong>Mesa {sel.name} · {sel.seats} plazas · {sel.zone}{sel.area ? ` (${sel.area})` : ''}</strong>
            {sel.status === 'free' && <p className="muted">Libre a esa hora.</p>}
            {['reserved', 'seated', 'pending'].includes(sel.status) && <p>{sel.who} · {sel.status === 'seated' ? 'sentada' : sel.status === 'pending' ? 'por confirmar' : 'reservada'}</p>}
            {sel.status === 'blocked' && (
              <div className="row-wrap"><p>Bloqueada{sel.block_reason ? `: ${sel.block_reason}` : ''}.</p>{sel.block_id && <button type="button" className="btn btn-secondary" onClick={() => unblock(sel.block_id!)}>Quitar bloqueo</button>}</div>
            )}
          </div>
        )}
      </div>
      {toast}
    </>
  );
}
