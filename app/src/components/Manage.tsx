'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, errText } from '@/lib/client';
import { hourLabel, instantFromLocal, localDate } from '@/lib/time';
import { PlanPicker } from './PlanPicker';
import { Icon } from './Icons';
import { useToast } from './Toast';
import type { PlanTable } from '@/lib/repo';

type Exc = {
  closures: { id: string; date_from: string; date_to: string; reason: string | null; zone: string | null; shift: string | null }[];
  openings: { id: string; name: string; date_from: string; date_to: string; shifts: string }[];
  blocks: { id: string; table_name: string; zone: string; from_at: string; to_at: string; reason: string | null }[];
  zones: { id: string; name: string }[]; shifts: { id: string; name: string; schedule: string }[]; timezone: string; role: string;
};
type Affected = { reservation_id: string; start_at: string; party_size: number; guest_name: string; status: string; tables: string[] | null };
type Panel = 'open' | 'close' | 'blocktables' | 'blockzone' | null;
const DOW = [['L', 1], ['M', 2], ['X', 3], ['J', 4], ['V', 5], ['S', 6], ['D', 0]] as const;
const fmtDay = (d: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(d + 'T12:00:00Z'));
const range = (a: string, b: string) => (a === b ? fmtDay(a) : `${fmtDay(a)} – ${fmtDay(b)}`);

function AffectedList({ rows, tz }: { rows: Affected[]; tz: string }) {
  if (!rows.length) return <div className="banner banner-success" role="status"><Icon name="check" large /><div>No afecta a ninguna reserva.</div><span /></div>;
  return (
    <>
      <div className="banner banner-warning" role="status"><Icon name="alert" large /><div><strong>{rows.length} {rows.length === 1 ? 'reserva afectada' : 'reservas afectadas'}</strong>Avisa a estos clientes antes o después de guardar. No se cancelan solas.</div><span /></div>
      <ul className="affected" aria-label="Reservas afectadas">
        {rows.map(r => <li key={r.reservation_id}><span><strong>{r.guest_name}</strong> · {r.party_size} pax · {fmtDay(localDate(r.start_at, tz))} · {hourLabel(r.start_at, tz)}{r.tables?.length ? ` · ${r.tables.join('+')}` : ''}</span><span className={`badge ${r.status === 'pending' ? 'badge-pending' : 'badge-reserved'}`}>{r.status === 'pending' ? 'Por confirmar' : 'Reservada'}</span></li>)}
      </ul>
    </>
  );
}

export function Manage() {
  const [d, setD] = useState<Exc | null>(null); const [panel, setPanel] = useState<Panel>(null); const [err, setErr] = useState(false); const [toast, show] = useToast();
  const load = useCallback(async () => { const r = await api<Exc>('/api/staff/exceptions'); if (!r.ok) { setErr(true); return; } setErr(false); setD(r.data as Exc); }, []);
  useEffect(() => { load(); }, [load]);
  if (err && !d) return <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>No se ha podido cargar Gestión.</div><button className="btn btn-secondary" onClick={load}>Reintentar</button></div>;
  if (!d) return <div className="stack" aria-busy="true"><div className="skeleton" style={{ height: 56 }} /><div className="skeleton" style={{ height: 56 }} /></div>;

  const canHost = ['host', 'manager', 'owner'].includes(d.role); const canManager = ['manager', 'owner'].includes(d.role);
  const done = (msg: string) => { setPanel(null); show({ text: msg }); load(); };
  const del = async (url: string, msg: string) => { const r = await api(url, { method: 'DELETE' }); if (r.ok) { show({ text: msg }); load(); } else show({ text: errText(r.data.error), tone: 'error' }); };
  const BTN = (key: Panel, icon: string, label: string, hint: string, allowed: boolean) => allowed && (
    <button type="button" className="btn btn-secondary btn-block" style={{ justifyContent: 'flex-start', minHeight: 56 }} aria-expanded={panel === key} onClick={() => setPanel(panel === key ? null : key)}>
      <Icon name={icon} large />{label}<span className="muted" style={{ marginLeft: 'auto', fontWeight: 400, fontSize: 'var(--text-sm)' }}>{hint}</span></button>
  );

  return (
    <>
      <div className="page-title"><h1>Gestión</h1></div>
      <div className="stack" style={{ gap: 'var(--space-2)' }}>
        {BTN('open', 'calendar', 'Abrir fechas', 'Semana Santa, Feria…', canManager)}
        {panel === 'open' && <OpenDates onDone={done} />}
        {BTN('close', 'ban', 'Cerrar fechas', 'día, turno o zona', canHost)}
        {panel === 'close' && <CloseDates d={d} onDone={done} />}
        {BTN('blocktables', 'lock', 'Bloquear mesas', 'por horas', canHost)}
        {panel === 'blocktables' && <BlockTables tz={d.timezone} onDone={done} />}
        {BTN('blockzone', 'sun', 'Bloquear zona', 'viento, lluvia', canHost)}
        {panel === 'blockzone' && <BlockZone d={d} onDone={done} />}
        {!canHost && <p className="hint">Tu usuario solo puede consultar. Pide a un encargado que abra, cierre o bloquee.</p>}
      </div>

      <section className="stack" aria-labelledby="l1"><h2 id="l1" style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)' }}>Cierres</h2>
        {d.closures.length === 0 ? <p className="muted">No hay cierres programados.</p> : (
          <div className="exception-list">{d.closures.map(c => (
            <div className="exception" key={c.id}><span><strong>{range(c.date_from, c.date_to)}</strong>{c.zone ? ` · ${c.zone}` : ' · todo el local'}{c.shift ? ` · ${c.shift}` : ''}{c.reason ? ` · ${c.reason}` : ''}</span>
              {canHost && <button type="button" className="btn btn-secondary btn-sm" style={{ minHeight: 44 }} onClick={() => del(`/api/staff/closures/${c.id}`, 'Cierre quitado')}>Quitar</button>}</div>))}</div>)}
      </section>
      <section className="stack" aria-labelledby="l2"><h2 id="l2" style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)' }}>Aperturas especiales</h2>
        {d.openings.length === 0 ? <p className="muted">No hay aperturas especiales. Los horarios son los de la temporada.</p> : (
          <div className="exception-list">{d.openings.map(o => (
            <div className="exception" key={o.id}><span><strong>{range(o.date_from, o.date_to)}</strong> · {o.name}{o.shifts ? ` · ${o.shifts}` : ''}</span>
              {canManager && <button type="button" className="btn btn-secondary btn-sm" style={{ minHeight: 44 }} onClick={() => del(`/api/staff/schedules/${o.id}`, 'Apertura quitada')}>Quitar</button>}</div>))}</div>)}
      </section>
      <section className="stack" aria-labelledby="l3"><h2 id="l3" style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)' }}>Mesas bloqueadas</h2>
        {d.blocks.length === 0 ? <p className="muted">No hay mesas bloqueadas.</p> : (
          <div className="exception-list">{d.blocks.map(b => (
            <div className="exception" key={b.id}><span><strong>{b.table_name}</strong> ({b.zone}) · {fmtDay(localDate(b.from_at, d.timezone))} {hourLabel(b.from_at, d.timezone)}–{hourLabel(b.to_at, d.timezone)}{b.reason ? ` · ${b.reason}` : ''}</span>
              {canHost && <button type="button" className="btn btn-secondary btn-sm" style={{ minHeight: 44 }} onClick={() => del(`/api/staff/blocks/${b.id}`, 'Bloqueo quitado')}>Quitar</button>}</div>))}</div>)}
      </section>
      {toast}
    </>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="sheet sheet-panel" role="region" aria-label={title}><div className="sheet-head"><h3>{title}</h3></div>{children}</div>;
}

// ---------------------------------------------------------------- Abrir fechas
function OpenDates({ onDone }: { onDone: (m: string) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [name, setName] = useState('Apertura especial'); const [from, setFrom] = useState(today); const [to, setTo] = useState(today);
  const [days, setDays] = useState<Set<number>>(new Set([5, 6, 0])); const [lunch, setLunch] = useState({ on: true, first: '13:30', last: '16:20' }); const [dinner, setDinner] = useState({ on: false, first: '20:30', last: '22:50' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  async function save() {
    if (!lunch.on && !dinner.on) { setErr('Elige al menos un servicio.'); return; } if (!days.size) { setErr('Elige al menos un día de la semana.'); return; } if (to < from) { setErr('La fecha final es anterior a la inicial.'); return; }
    setBusy(true); setErr(null);
    const shifts = [lunch.on && { name: 'Comida', weekdays: [...days], first: lunch.first, last: lunch.last }, dinner.on && { name: 'Cena', weekdays: [...days], first: dinner.first, last: dinner.last }].filter(Boolean);
    const r = await api('/api/staff/open-dates', { method: 'POST', body: { name, from, to, shifts } }); setBusy(false);
    if (r.ok) onDone('Fechas abiertas'); else setErr(errText(r.data.error));
  }
  return (
    <Shell title="Abrir fechas">
      <p className="hint">Abre días que normalmente están cerrados o cambia el horario de un rango. Sustituye al calendario de temporada solo en esas fechas.</p>
      {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{err}</div><span /></div>}
      <div className="field"><label htmlFor="o-name">Nombre</label><input id="o-name" className="input" value={name} maxLength={80} onChange={e => setName(e.target.value)} /></div>
      <div className="two"><div className="field"><label htmlFor="o-from">Desde</label><input id="o-from" className="input" type="date" value={from} onChange={e => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></div>
        <div className="field"><label htmlFor="o-to">Hasta</label><input id="o-to" className="input" type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></div></div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="label">Días de la semana con servicio</legend>
        <div className="weekdays">{DOW.map(([l, n]) => <label key={n}><input type="checkbox" checked={days.has(n)} onChange={e => setDays(s => { const x = new Set(s); e.target.checked ? x.add(n) : x.delete(n); return x; })} aria-label={['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][n]} />{l}</label>)}</div></fieldset>
      {([['Comida', lunch, setLunch], ['Cena', dinner, setDinner]] as const).map(([label, v, set]) => (
        <div key={label} className="stack" style={{ gap: 'var(--space-2)' }}>
          <label className="check"><input type="checkbox" checked={v.on} onChange={e => set({ ...v, on: e.target.checked })} /><span><strong>{label}</strong></span></label>
          {v.on && <div className="two"><div className="field"><label htmlFor={`${label}-f`}>Primera mesa</label><input id={`${label}-f`} className="input" type="time" value={v.first} onChange={e => set({ ...v, first: e.target.value })} /></div>
            <div className="field"><label htmlFor={`${label}-l`}>Última mesa</label><input id={`${label}-l`} className="input" type="time" value={v.last} onChange={e => set({ ...v, last: e.target.value })} /></div></div>}
        </div>))}
      <button type="button" className={`btn btn-primary btn-lg btn-block${busy ? ' is-loading' : ''}`} aria-disabled={busy} onClick={() => !busy && save()}>Abrir fechas</button>
    </Shell>
  );
}

// ---------------------------------------------------------------- Cerrar fechas
function CloseDates({ d, onDone }: { d: Exc; onDone: (m: string) => void }) {
  const today = localDate(new Date().toISOString(), d.timezone);
  const [scope, setScope] = useState<'venue' | 'shift' | 'zone'>('venue'); const [from, setFrom] = useState(today); const [to, setTo] = useState(today);
  const [zoneId, setZoneId] = useState(d.zones[0]?.id ?? ''); const [shiftId, setShiftId] = useState(d.shifts[0]?.id ?? ''); const [reason, setReason] = useState('');
  const [rows, setRows] = useState<Affected[] | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const body = useMemo(() => ({ from, to, zoneId: scope === 'zone' ? zoneId : undefined, shiftId: scope === 'shift' ? shiftId : undefined }), [from, to, scope, zoneId, shiftId]);
  useEffect(() => { setRows(null); if (to < from) return; let live = true; api<{ rows: Affected[] }>('/api/staff/closures/preview', { method: 'POST', body }).then(r => live && r.ok && setRows(r.data.rows as Affected[])); return () => { live = false; }; }, [body, from, to]);
  const days = to >= from ? Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1 : 0;
  async function save() { setBusy(true); setErr(null); const r = await api('/api/staff/closures', { method: 'POST', body: { ...body, reason } }); setBusy(false); if (r.ok) onDone(`Cerrado: ${range(from, to)}`); else setErr(errText(r.data.error)); }
  return (
    <Shell title="Cerrar fechas">
      {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{err}</div><span /></div>}
      <div className="field"><span className="label">Qué cerrar</span><div className="seg" role="group" aria-label="Alcance">
        <button type="button" aria-pressed={scope === 'venue'} onClick={() => setScope('venue')}>Todo el local</button><button type="button" aria-pressed={scope === 'shift'} onClick={() => setScope('shift')}>Un turno</button><button type="button" aria-pressed={scope === 'zone'} onClick={() => setScope('zone')}>Una zona</button></div></div>
      <div className="two"><div className="field"><label htmlFor="c-from">Desde</label><input id="c-from" className="input" type="date" value={from} onChange={e => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></div>
        <div className="field"><label htmlFor="c-to">Hasta</label><input id="c-to" className="input" type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></div></div>
      {scope === 'shift' && <div className="field"><label htmlFor="c-shift">Turno</label><select id="c-shift" className="select" value={shiftId} onChange={e => setShiftId(e.target.value)}>{d.shifts.map(s => <option key={s.id} value={s.id}>{s.name} ({s.schedule})</option>)}</select></div>}
      {scope === 'zone' && <div className="field"><label htmlFor="c-zone">Zona</label><select id="c-zone" className="select" value={zoneId} onChange={e => setZoneId(e.target.value)}>{d.zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></div>}
      <div className="field"><label htmlFor="c-why">Motivo <span className="optional">(opcional)</span></label><input id="c-why" className="input" value={reason} maxLength={120} onChange={e => setReason(e.target.value)} placeholder="Carnaval, viento de levante, evento privado…" /></div>
      {rows === null ? <div className="skeleton" style={{ height: 56 }} aria-busy="true" /> : <AffectedList rows={rows} tz={d.timezone} />}
      <button type="button" className={`btn btn-danger btn-lg btn-block${busy ? ' is-loading' : ''}`} aria-disabled={busy || days === 0} onClick={() => !busy && days > 0 && save()}>{`Cerrar ${days} ${days === 1 ? 'día' : 'días'}`}</button>
    </Shell>
  );
}

// ---------------------------------------------------------------- Bloquear mesas
function BlockTables({ tz, onDone }: { tz: string; onDone: (m: string) => void }) {
  const now = new Date(); now.setMinutes(Math.ceil(now.getMinutes() / 10) * 10, 0, 0);
  const [date, setDate] = useState(localDate(now.toISOString(), tz)); const [from, setFrom] = useState(hourLabel(now.toISOString(), tz)); const [to, setTo] = useState(hourLabel(new Date(now.getTime() + 3 * 3600_000).toISOString(), tz));
  const [sel, setSel] = useState<Map<string, PlanTable>>(new Map()); const [reason, setReason] = useState(''); const [rows, setRows] = useState<Affected[] | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const fromIso = instantFromLocal(date, from, tz); const toIso = instantFromLocal(date, to, tz); const valid = toIso > fromIso;
  useEffect(() => { setRows(null); if (!sel.size || !valid) return; let live = true; api<{ rows: Affected[] }>('/api/staff/blocks', { method: 'POST', body: { tables: [...sel.keys()], from: fromIso, to: toIso, dryRun: true } }).then(r => live && r.ok && setRows(r.data.rows as Affected[])); return () => { live = false; }; }, [sel, fromIso, toIso, valid]);
  async function save() {
    setBusy(true); setErr(null);
    const r = await api<{ affected: number }>('/api/staff/blocks', { method: 'POST', body: { tables: [...sel.keys()], from: fromIso, to: toIso, reason, force: true } }); setBusy(false);
    if (r.ok) onDone(`${sel.size} ${sel.size === 1 ? 'mesa bloqueada' : 'mesas bloqueadas'}${r.data.affected ? ` · ${r.data.affected} reservas afectadas` : ''}`); else setErr(errText(r.data.error));
  }
  return (
    <Shell title="Bloquear mesas">
      {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{err}</div><span /></div>}
      <div className="two">
        <div className="field"><label htmlFor="b-date">Día</label><input id="b-date" className="input" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
        <div className="field"><label htmlFor="b-from">Desde</label><input id="b-from" className="input" type="time" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div className="field"><label htmlFor="b-to">Hasta</label><input id="b-to" className="input" type="time" value={to} onChange={e => setTo(e.target.value)} aria-invalid={!valid} /></div>
      </div>
      {!valid && <p className="error-text" role="alert"><Icon name="alert" />La hora final debe ser posterior a la inicial.</p>}
      <PlanPicker at={fromIso} mode="select" selectAny selected={new Set(sel.keys())} onToggle={t => setSel(c => { const n = new Map(c); n.has(t.id) ? n.delete(t.id) : n.set(t.id, t); return n; })} />
      <p className="hint" role="status" aria-live="polite">{sel.size ? `Mesas elegidas: ${[...sel.values()].map(t => t.name).join(', ')}` : 'Toca las mesas que quieras bloquear (también las que tienen reserva).'}</p>
      <div className="field"><label htmlFor="b-why">Motivo <span className="optional">(opcional)</span></label><input id="b-why" className="input" value={reason} maxLength={120} onChange={e => setReason(e.target.value)} placeholder="Toldo roto, evento privado, para un grupo…" /></div>
      {sel.size > 0 && valid && (rows === null ? <div className="skeleton" style={{ height: 48 }} aria-busy="true" /> : <AffectedList rows={rows} tz={tz} />)}
      <button type="button" className={`btn btn-danger btn-lg btn-block${busy ? ' is-loading' : ''}`} aria-disabled={busy || !sel.size || !valid} onClick={() => !busy && sel.size && valid && save()}>{rows && rows.length ? 'Bloquear igualmente' : 'Bloquear mesas'}</button>
    </Shell>
  );
}

// ---------------------------------------------------------------- Bloquear zona
function BlockZone({ d, onDone }: { d: Exc; onDone: (m: string) => void }) {
  const today = localDate(new Date().toISOString(), d.timezone);
  const [zoneId, setZoneId] = useState(d.zones[0]?.id ?? ''); const [date, setDate] = useState(today); const [reason, setReason] = useState('Viento de levante');
  const [shiftId, setShiftId] = useState(''); const [rows, setRows] = useState<Affected[] | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setRows(null); let live = true; api<{ rows: Affected[] }>('/api/staff/closures/preview', { method: 'POST', body: { from: date, to: date, zoneId, shiftId: shiftId || undefined } }).then(r => live && r.ok && setRows(r.data.rows as Affected[])); return () => { live = false; }; }, [zoneId, date, shiftId]);
  async function save() { setBusy(true); setErr(null); const r = await api('/api/staff/closures', { method: 'POST', body: { from: date, to: date, zoneId, shiftId: shiftId || undefined, reason } }); setBusy(false); if (r.ok) onDone(`${d.zones.find(z => z.id === zoneId)?.name} cerrada el ${fmtDay(date)}`); else setErr(errText(r.data.error)); }
  return (
    <Shell title="Bloquear zona">
      <p className="hint">Para viento, lluvia o un evento: la zona deja de ofrecerse para ese día (o un turno) y las demás siguen abiertas.</p>
      {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{err}</div><span /></div>}
      <div className="two"><div className="field"><label htmlFor="z-zone">Zona</label><select id="z-zone" className="select" value={zoneId} onChange={e => setZoneId(e.target.value)}>{d.zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></div>
        <div className="field"><label htmlFor="z-date">Día</label><input id="z-date" className="input" type="date" value={date} onChange={e => setDate(e.target.value)} /></div></div>
      <div className="field"><label htmlFor="z-shift">Turno</label><select id="z-shift" className="select" value={shiftId} onChange={e => setShiftId(e.target.value)}><option value="">Todo el día</option>{d.shifts.map(s => <option key={s.id} value={s.id}>{s.name} ({s.schedule})</option>)}</select></div>
      <div className="field"><label htmlFor="z-why">Motivo <span className="optional">(opcional)</span></label><input id="z-why" className="input" value={reason} maxLength={120} onChange={e => setReason(e.target.value)} /></div>
      {rows === null ? <div className="skeleton" style={{ height: 56 }} aria-busy="true" /> : <AffectedList rows={rows} tz={d.timezone} />}
      <button type="button" className={`btn btn-danger btn-lg btn-block${busy ? ' is-loading' : ''}`} aria-disabled={busy} onClick={() => !busy && save()}>Cerrar la zona</button>
    </Shell>
  );
}
