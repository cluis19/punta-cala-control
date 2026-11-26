import { redirect } from 'next/navigation';
import { getSession, atLeast } from '@/lib/auth';
import { getStaffVenue, settings } from '@/lib/repo';
import { query } from '@/lib/db';

export const metadata = { title: 'Ajustes' };
export const dynamic = 'force-dynamic';
const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const ROLE: Record<string, string> = { owner: 'Dueño', manager: 'Encargado', host: 'Anfitrión', staff: 'Solo lectura' };

// S40/S41 (first cut): read-only view of the room, the seasons and the team. Editing comes in the next iteration.
export default async function SettingsPage() {
  const s = await getSession(); if (!s) redirect('/entrar'); if (!atLeast(s.role, 'manager')) redirect('/panel');
  const v = await getStaffVenue(s.org); if (!v) redirect('/panel');
  const [st, seasons, team] = await Promise.all([
    settings(v.id),
    query<{ name: string; from_date: string; to_date: string; priority: number }>(`select name, to_char(from_date,'DD/MM') as from_date, to_char(to_date,'DD/MM') as to_date, priority from venue_schedules where venue_id = $1 and recurring_yearly order by priority, from_date`, [v.id]),
    query<{ name: string; role: string; is_active: boolean }>('select name, role, is_active from staff_members where org_id = $1 order by created_at', [v.org_id]),
  ]);
  return (
    <>
      <div className="page-title"><h1>Ajustes</h1></div>
      <p className="hint">Vista de consulta. Para cambiar mesas, turnos o personal, de momento se pide al equipo técnico; la edición llega en la siguiente iteración.</p>
      <section className="card stack"><h2 style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)' }}>Local</h2>
        <dl className="kv"><dt>Nombre</dt><dd>{v.name}</dd><dt>Zona horaria</dt><dd>{v.timezone}</dd><dt>Estancia</dt><dd>{v.default_duration_min} min</dd><dt>Horas ofrecidas</dt><dd>cada {v.slot_interval_min} min</dd>
          <dt>Reserva automática hasta</dt><dd>{v.large_party_over} personas</dd><dt>Se puede reservar con</dt><dd>hasta {v.horizon_days} días de antelación</dd><dt>Cancelar online hasta</dt><dd>{v.cancel_cutoff_hours} h antes</dd></dl></section>
      <section className="card stack"><h2 style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)' }}>Zonas y mesas</h2>
        <ul style={{ margin: 0, paddingLeft: 20 }}>{st.zones.map(z => <li key={z.name}><strong>{z.name}</strong>: {z.tables} módulos o mesas, {z.seats} plazas</li>)}</ul>
        <p className="muted">Mesas que se juntan: {st.combos.map(c => `${c.name} (${c.seats_min}–${c.seats_max})`).join(', ')}</p></section>
      <section className="card stack"><h2 style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)' }}>Calendario de temporadas</h2>
        <ul style={{ margin: 0, paddingLeft: 20 }}>{seasons.map(x => <li key={x.name}><strong>{x.name}</strong>: del {x.from_date} al {x.to_date}</li>)}</ul>
        <div className="table-wrap" role="region" aria-label="Turnos (desliza para ver más columnas)" tabIndex={0}><table className="table"><thead><tr><th scope="col">Calendario</th><th scope="col">Turno</th><th scope="col">Días</th><th scope="col">Entradas</th></tr></thead>
          <tbody>{st.shifts.map(sh => <tr key={sh.id}><td>{sh.schedule}</td><td>{sh.name}</td><td>{sh.weekdays.map(d => DOW[d]).join(' ')}</td><td>{sh.first_seating}–{sh.last_seating}</td></tr>)}</tbody></table></div></section>
      <section className="card stack"><h2 style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)' }}>Equipo</h2>
        <ul style={{ margin: 0, paddingLeft: 20 }}>{team.map(m => <li key={m.name}>{m.name} · {ROLE[m.role]}{m.is_active ? '' : ' (desactivado)'}</li>)}</ul></section>
    </>
  );
}
