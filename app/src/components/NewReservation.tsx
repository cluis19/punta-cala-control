'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { api, errText } from '@/lib/client';
import { hourLabel, instantFromLocal, localDate } from '@/lib/time';
import { PlanPicker } from './PlanPicker';
import { Icon } from './Icons';
import { useToast } from './Toast';
import type { PlanTable } from '@/lib/repo';

const roundNow = () => { const d = new Date(); d.setMinutes(Math.ceil(d.getMinutes() / 10) * 10, 0, 0); return d.toISOString(); };

/** S13: staff booking (phone or walk-in). Any minute inside the service window, optional exact tables, guest comments + internal notes. */
export function NewReservation({ tz, zones, largeOver, partyMax }: { tz: string; zones: { id: string; name: string }[]; largeOver: number; partyMax: number }) {
  const [source, setSource] = useState<'phone' | 'walkin'>('phone');
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [email, setEmail] = useState('');
  const [party, setParty] = useState(2); const [date, setDate] = useState(() => localDate(roundNow(), tz)); const [time, setTime] = useState(() => hourLabel(roundNow(), tz));
  const [zone, setZone] = useState(''); const [tableMode, setTableMode] = useState<'auto' | 'pick'>('auto'); const [sel, setSel] = useState<Map<string, PlanTable>>(new Map());
  const [notes, setNotes] = useState(''); const [staffNotes, setStaffNotes] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [fieldErr, setFieldErr] = useState<string | null>(null); const [toast, show] = useToast(); const [done, setDone] = useState<string | null>(null);
  const at = useMemo(() => instantFromLocal(date, /^\d{2}:\d{2}$/.test(time) ? time : '14:00', tz), [date, time, tz]);
  const seats = [...sel.values()].reduce((a, t) => a + t.seats, 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setErr(null); setFieldErr(null);
    if (!name.trim()) { setFieldErr('name'); setErr('Escribe el nombre.'); return; }
    setBusy(true);
    const r = await api<{ id?: string }>('/api/staff/reservations', { method: 'POST', body: {
      name, phone, email, party, startAt: at, source, notes, staffNotes, zoneId: tableMode === 'auto' && zone ? zone : null,
      tables: tableMode === 'pick' && sel.size ? [...sel.keys()] : null, idempotencyKey: `${date}-${time}-${name}-${party}-${Date.now() >> 14}`,
    } });
    setBusy(false);
    if (r.ok) {
      setDone(date); show({ text: `Reserva guardada: ${name}, ${party} pax, ${time}` });
      setName(''); setPhone(''); setEmail(''); setNotes(''); setStaffNotes(''); setSel(new Map()); setParty(2); setTableMode('auto');
    } else { setErr(errText(r.data.error)); if (['contact', 'name'].includes(r.data.error ?? '')) setFieldErr(r.data.error!); }
  }

  return (
    <>
      <div className="page-title"><h1>Nueva reserva</h1></div>
      {done && <div className="banner banner-success" role="status"><Icon name="check" large /><div><strong>Reserva guardada</strong><Link href="/panel" style={{ color: 'inherit' }}>Ver la agenda</Link></div><span /></div>}
      <form className="form-grid" onSubmit={submit} noValidate>
        <div className="seg" role="group" aria-label="Origen" style={{ justifySelf: 'start' }}>
          <button type="button" aria-pressed={source === 'phone'} onClick={() => setSource('phone')}>Teléfono</button>
          <button type="button" aria-pressed={source === 'walkin'} onClick={() => setSource('walkin')}>En el local</button>
        </div>
        {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{err}</div><span /></div>}
        <div className="two">
          <div className="field"><label htmlFor="n-name">Nombre</label><input id="n-name" className="input" value={name} onChange={e => setName(e.target.value)} maxLength={80} autoComplete="off" aria-invalid={fieldErr === 'name'} /></div>
          <div className="field"><label htmlFor="n-phone">Teléfono <span className="optional">(opcional)</span></label><input id="n-phone" className="input" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} aria-invalid={fieldErr === 'contact'} /></div>
        </div>
        <div className="field"><label htmlFor="n-email">Email <span className="optional">(opcional, para enviarle la confirmación)</span></label><input id="n-email" className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} aria-invalid={fieldErr === 'contact'} /></div>
        <div className="two">
          <div className="field"><span className="label" id="np-l">Personas</span>
            <div className="stepper" role="group" aria-labelledby="np-l" style={{ justifySelf: 'start' }}>
              <button type="button" aria-label="Una menos" disabled={party <= 1} onClick={() => setParty(p => Math.max(1, p - 1))}>−</button><output aria-live="polite">{party}</output>
              <button type="button" aria-label="Una más" disabled={party >= partyMax} onClick={() => setParty(p => Math.min(partyMax, p + 1))}>+</button>
            </div></div>
          <div className="field"><label htmlFor="n-date">Día</label><input id="n-date" className="input" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
        </div>
        <div className="field"><label htmlFor="n-time">Hora</label><input id="n-time" className="input" type="time" value={time} onChange={e => setTime(e.target.value)} aria-describedby="n-time-h" style={{ maxWidth: 200 }} />
          <span id="n-time-h" className="hint">Puedes poner cualquier minuto dentro del servicio, por ejemplo 16:20.</span></div>
        {party > largeOver && tableMode === 'auto' && <div className="banner banner-info" role="status"><Icon name="users" large /><div><strong>Grupo de más de {largeOver}</strong>Sin mesas elegidas se guarda como solicitud por confirmar. Elige las mesas para confirmarla ya.</div><span /></div>}
        <div className="field"><span className="label">Mesa</span>
          <div className="seg" role="group" aria-label="Asignación" style={{ justifySelf: 'start' }}>
            <button type="button" aria-pressed={tableMode === 'auto'} onClick={() => setTableMode('auto')}>Automática</button>
            <button type="button" aria-pressed={tableMode === 'pick'} onClick={() => setTableMode('pick')}>Elegir en el plano</button>
          </div></div>
        {tableMode === 'auto' && (
          <div className="field"><label htmlFor="n-zone">Zona</label><select id="n-zone" className="select" value={zone} onChange={e => setZone(e.target.value)} style={{ maxWidth: 280 }}>
            <option value="">Cualquiera</option>{zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></div>
        )}
        {tableMode === 'pick' && (
          <div className="stack">
            <PlanPicker at={at} mode="select" selected={new Set(sel.keys())} onLoaded={(tables) => setSel(cur => { if (!cur.size) return cur; const by = new Map(tables.map(t => [t.id, t])); return new Map([...cur.keys()].filter(k => by.has(k)).map(k => [k, by.get(k)!])); })}
              onToggle={(t) => setSel(cur => { const n = new Map(cur); n.has(t.id) ? n.delete(t.id) : n.set(t.id, t); return n; })} />
            <p className={sel.size && seats < party ? 'error-text' : 'hint'} role="status" aria-live="polite">{sel.size ? `Mesas elegidas: ${[...sel.values()].map(t => t.name).join(' + ')} · ${seats} plazas para ${party} personas${seats < party ? ' (con sillas extra puede bastar)' : ''}` : 'Toca las mesas libres que quieras usar.'}</p>
          </div>
        )}
        <div className="field"><label htmlFor="n-notes">Comentarios <span className="optional">(los ve el cliente)</span></label><textarea id="n-notes" className="textarea" value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} placeholder="Alergias, cumpleaños, carrito de bebé…" /></div>
        <div className="field"><label htmlFor="n-staff">Notas internas <span className="internal-tag"><Icon name="lock" size={14} />Solo personal</span></label><textarea id="n-staff" className="textarea internal" value={staffNotes} onChange={e => setStaffNotes(e.target.value)} maxLength={500} placeholder="Cliente habitual, mesa tranquila…" /><span className="hint">El cliente nunca las ve.</span></div>
        <button className={`btn btn-primary btn-lg btn-block${busy ? ' is-loading' : ''}`} type="submit" aria-busy={busy} aria-disabled={busy}>{busy ? 'Guardando' : 'Guardar reserva'}</button>
      </form>
      {toast}
    </>
  );
}
