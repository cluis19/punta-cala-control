'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Icon } from './Icons';
import type { Stats } from '@/lib/features';

const DOW = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const SOURCE: Record<string, string> = { web: 'Web', widget: 'Widget', google: 'Google', staff: 'Personal', phone: 'Teléfono', walkin: 'En el local' };
const LEAD: Record<string, string> = { same_day: 'El mismo día', '1-2d': '1 a 2 días antes', '3-7d': '3 a 7 días antes', '8d+': '8 días o más antes' };
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10);
const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 1000) / 10} %`.replace('.', ',') : '—');
const shortDate = (d: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${d}T12:00:00Z`));

export function StatsView({ today }: { today: string }) {
  const [range, setRange] = useState({ from: addDays(today, -29), to: today }); const [s, setS] = useState<Stats | null>(null); const [err, setErr] = useState<string | null>(null); const [loading, setLoading] = useState(true);
  const load = useCallback(async (r: { from: string; to: string }) => {
    setLoading(true); const res = await api<{ stats: Stats }>(`/api/staff/stats?from=${r.from}&to=${r.to}`); setLoading(false);
    if (!res.ok) { setErr(res.data.error === 'bad_request' ? 'Revisa las fechas: el periodo máximo es de 13 meses.' : 'No se han podido cargar las estadísticas.'); return; }
    setErr(null); setS(res.data.stats as Stats);
  }, []);
  useEffect(() => { load(range); }, [load, range]);

  const preset = (days: number) => setRange({ from: addDays(today, -(days - 1)), to: today });
  const month = () => setRange({ from: today.slice(0, 8) + '01', to: today });
  const t = s?.totals; const closed = t ? t.attended + t.no_show : 0;
  const rowPct = (x: { no_show: number; closed: number }) => pct(x.no_show, x.closed);
  const maxDaily = Math.max(1, ...(s?.daily.map(d => d.covers) ?? [1]));

  return (
    <>
      <div className="page-title"><h1>Estadísticas</h1>
        <a className="btn btn-secondary link-btn" href={`/api/staff/stats?format=csv&from=${range.from}&to=${range.to}`}>Descargar reservas (CSV)</a></div>
      <section className="card stack" aria-label="Periodo">
        <div className="row-wrap">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => preset(7)}>Últimos 7 días</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => preset(30)}>Últimos 30 días</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => preset(90)}>Últimos 90 días</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={month}>Este mes</button>
        </div>
        <div className="row-wrap">
          <div className="field"><label htmlFor="s-from">Desde</label><input id="s-from" className="input" type="date" value={range.from} max={range.to} onChange={e => e.target.value && setRange(r => ({ ...r, from: e.target.value }))} /></div>
          <div className="field"><label htmlFor="s-to">Hasta</label><input id="s-to" className="input" type="date" value={range.to} min={range.from} onChange={e => e.target.value && setRange(r => ({ ...r, to: e.target.value }))} /></div>
        </div>
      </section>
      {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{err}</div><button className="btn btn-secondary" onClick={() => load(range)}>Reintentar</button></div>}
      {loading && !s && <div className="skeleton" style={{ height: 120 }} aria-busy="true" />}
      {s && t && (
        <div className="stack" aria-busy={loading}>
          <section className="kpis" aria-label="Resumen">
            <div className="card"><span className="muted">Reservas (sin canceladas)</span><strong className="kpi">{t.bookings - t.cancelled}</strong><span className="hint">{t.covers - t.cancelled_covers} comensales en total</span></div>
            <div className="card"><span className="muted">Atendidas</span><strong className="kpi">{t.attended}</strong><span className="hint">{t.attended_covers} comensales</span></div>
            <div className="card"><span className="muted">No vinieron</span><strong className="kpi">{t.no_show} · {pct(t.no_show, closed)}</strong><span className="hint">{t.no_show_covers} comensales que no se sentaron</span></div>
            <div className="card"><span className="muted">Canceladas</span><strong className="kpi">{t.cancelled}</strong><span className="hint">{pct(t.cancelled, t.bookings)} de las reservas</span></div>
          </section>
          {t.unresolved > 0 && <div className="banner banner-warning" role="status"><Icon name="alert" large /><div><strong>{t.unresolved} {t.unresolved === 1 ? 'reserva pasada sigue' : 'reservas pasadas siguen'} sin cerrar.</strong> Márcalas como «Terminar» o «No vino» en la agenda; si no, los porcentajes no son fiables.</div><span /></div>}
          <p className="hint">El porcentaje de no-shows se calcula sobre las reservas ya cerradas (atendidas + no vinieron). Las pendientes de cerrar, futuras y canceladas no cuentan.</p>

          <section className="card stack"><h2 className="h-sec">Comensales por día</h2>
            {s.daily.length === 0 ? <p className="muted">No hay reservas en este periodo.</p> : (
              <ul className="bars" aria-label="Comensales por día">{s.daily.map(d => (
                <li key={d.d}><span className="bar-l">{shortDate(d.d)}</span><span className="bar" aria-hidden="true"><span style={{ width: `${(d.covers / maxDaily) * 100}%` }} /></span><span className="bar-v">{d.covers}{d.no_show > 0 ? ` (${d.no_show} no vino)` : ''}</span></li>))}</ul>)}
          </section>

          <Table title="Por día de la semana" head={['Día', 'Reservas', 'Comensales', 'No vinieron', '% no-show']} rows={s.by_weekday.map(x => [DOW[x.dow], x.bookings, x.covers, x.no_show, rowPct(x)])} />
          <Table title="Por servicio" head={['Servicio', 'Reservas', 'Comensales', 'No vinieron', '% no-show']} rows={s.by_shift.map(x => [x.shift_name, x.bookings, x.covers, x.no_show, rowPct(x)])} />
          <Table title="Por tamaño del grupo" head={['Personas', 'Reservas', 'No vinieron', '% no-show']} rows={s.by_party.map(x => [x.label, x.bookings, x.no_show, rowPct(x)])} />
          <Table title="Con cuánta antelación reservaron" head={['Antelación', 'Reservas', 'No vinieron', '% no-show']} rows={s.by_lead.map(x => [LEAD[x.label] ?? x.label, x.bookings, x.no_show, rowPct(x)])} />
          <Table title="Por origen" head={['Origen', 'Reservas', 'Canceladas', 'No vinieron', '% no-show']} rows={s.by_source.map(x => [SOURCE[x.source] ?? x.source, x.bookings, x.cancelled, x.no_show, rowPct(x)])} />

          <section className="card stack"><h2 className="h-sec">Clientes con no-shows en este periodo</h2>
            {s.repeat_no_show.length === 0 ? <p className="muted">Nadie ha dejado la mesa sin avisar en este periodo.</p> : (
              <div className="table-wrap" role="region" aria-label="Clientes con no-shows (desliza para ver más columnas)" tabIndex={0}><table className="table"><thead><tr><th scope="col">Cliente</th><th scope="col">Teléfono</th><th scope="col">En el periodo</th><th scope="col">En total</th><th scope="col">Visitas</th></tr></thead>
                <tbody>{s.repeat_no_show.map(g => <tr key={g.guest_id}><td>{g.name}</td><td>{g.phone ? <a href={`tel:${g.phone}`}>{g.phone}</a> : g.email ?? '—'}</td><td>{g.no_shows}</td><td>{g.no_shows_total}</td><td>{g.visits}</td></tr>)}</tbody></table></div>)}
            <p className="hint">Un cliente con varios no-shows es candidato a pedirle confirmación por teléfono antes de guardarle mesa. La decisión es tuya: el sistema no bloquea a nadie.</p>
          </section>
        </div>
      )}
    </>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <section className="card stack"><h2 className="h-sec">{title}</h2>
      {rows.length === 0 ? <p className="muted">Sin datos en este periodo.</p> : (
        <div className="table-wrap" role="region" aria-label={`${title} (desliza para ver más columnas)`} tabIndex={0}><table className="table"><thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>))}</tr>)}</tbody></table></div>)}
    </section>
  );
}
