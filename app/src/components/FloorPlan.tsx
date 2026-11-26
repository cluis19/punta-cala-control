'use client';
import { useMemo } from 'react';
import type { PlanTable } from '@/lib/repo';

type Combo = { name: string; seats_min: number; seats_max: number };
type Props = {
  tables: PlanTable[]; combos: Combo[]; zones: { id: string; name: string }[]; zoneId: string; closedZones: { zone_id: string; reason: string | null }[];
  selected: Set<string>; mode: 'view' | 'select'; selectAny?: boolean; ownReservationId?: string | null;
  onToggle?: (t: PlanTable) => void; onInspect?: (t: PlanTable) => void;
};
const LABEL: Record<string, string> = { free: 'libre', reserved: 'reservada', seated: 'sentada', pending: 'por confirmar', blocked: 'bloqueada' };

function Glyph({ st, x, y }: { st: string; x: number; y: number }) {
  return (
    <g transform={`translate(${x},${y})`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {st === 'seated' && <path d="M2 8l3.5 3.5L13 4" />}
      {st === 'blocked' && <><rect x="2.5" y="7" width="9" height="7" rx="1.5" /><path d="M4.5 7V5a2.5 2.5 0 015 0v2" /></>}
      {st === 'pending' && <><circle cx="7.5" cy="8" r="6" /><path d="M7.5 5v3.2l2 1.3" /></>}
    </g>
  );
}

/** Plan drawn from the database layout (table x/y/w/h). Status is shown by colour, border pattern, icon and text. */
export function FloorPlan({ tables, combos, zones, zoneId, closedZones, selected, mode, selectAny, ownReservationId, onToggle, onInspect }: Props) {
  const zone = zones.find(z => z.id === zoneId);
  const closed = closedZones.find(c => c.zone_id === zoneId);
  const list = useMemo(() => tables.filter(t => t.zone_id === zoneId), [tables, zoneId]);
  const comboNames = useMemo(() => new Map(combos.map(c => [c.name, c])), [combos]);
  const groupSize = useMemo(() => { const m = new Map<string, number>(); list.forEach(t => m.set(t.grp, (m.get(t.grp) ?? 0) + 1)); return m; }, [list]);
  const w = Math.max(320, ...list.map(t => t.x + t.w)) + 24; const h = Math.max(160, ...list.map(t => t.y + t.h)) + 24;
  const areas = useMemo(() => { const m = new Map<string, number>(); list.forEach(t => { if (t.area) m.set(t.area, Math.min(m.get(t.area) ?? 1e9, t.y)); }); return [...m.entries()]; }, [list]);

  return (
    <div className="plan-wrap" data-testid="floorplan">
      <div data-plan-svg role="region" aria-label={`Plano de ${zone?.name ?? ''} (desliza para ver más)`} tabIndex={-1}>
        <svg viewBox={`0 0 ${w} ${h}`} role="group" aria-label={`Plano de ${zone?.name ?? ''}`}>
          <defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="var(--color-surface-2)" /><line x1="0" y1="0" x2="0" y2="7" className="hatch-line" strokeWidth="2" /></pattern></defs>
          {areas.map(([a, y]) => <text key={a} x={16} y={y - 14} className="plan-area">{a}</text>)}
          {list.map(t => {
            const combo = groupSize.get(t.grp)! > 1 ? comboNames.get(t.grp) : undefined;
            const first = t.name.endsWith('-a') || !combo;
            const isSel = selected.has(t.id);
            const own = !!ownReservationId && t.reservation_id === ownReservationId;
            const selectable = mode === 'select' && !closed && (selectAny || t.status === 'free' || own);
            const dim = mode === 'select' && !selectable;
            const who = t.status === 'blocked' ? (t.block_reason ?? 'bloqueada') : t.who;
            // visible text, in drawing order; the accessible name starts with it so what is seen is what is announced (WCAG 2.5.3)
            const nameTxt = first ? (combo ? t.grp : t.name) : null;
            const subTxt = (first && combo ? `${combo.seats_min}–${combo.seats_max}` : String(t.seats)) + (t.w >= 80 ? ' pax' : '');
            const whoTxt = who && t.status !== 'free' && t.h >= 70 ? (who.length > 14 ? who.slice(0, 13) + '…' : who) : null;
            const visible = [nameTxt, subTxt, whoTxt].filter(Boolean).join(' ');
            const aria = `${visible}. Mesa ${t.name}, ${t.seats} personas${combo ? `, parte de ${t.grp} (${combo.seats_min}–${combo.seats_max})` : ''}, ${LABEL[t.status]}${who && t.status !== 'free' ? `, ${who}` : ''}${isSel ? ', elegida' : ''}`;
            const act = () => { if (mode === 'select') { if (selectable) onToggle?.(t); } else onInspect?.(t); };
            const cls = `tbl ${t.status}${isSel ? ' selected' : ''}${dim || closed ? ' unavailable' : ''}`;
            return (
              <g key={t.id}>
                {/* interactive part: only the shape and the status icon, so its accessible name is the aria-label (no visible text to disagree with) */}
                <g className={cls} role="button" tabIndex={closed ? -1 : 0}
                   aria-pressed={mode === 'select' ? isSel : undefined} aria-disabled={dim || !!closed || undefined} aria-label={aria} data-table={t.name} data-status={t.status}
                   onClick={act} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } }}>
                  <rect className="shape" x={t.x} y={t.y} width={t.w} height={t.h} rx={8} />
                  {isSel
                    ? <><circle className="pick-dot" cx={t.x + t.w - 14} cy={t.y + 14} r={8} /><path className="pick-tick" d={`M${t.x + t.w - 18} ${t.y + 14} l3 3 l5 -6`} /></>
                    : t.status !== 'free' && <Glyph st={t.status} x={t.x + t.w - 22} y={t.y + 6} />}
                </g>
                {/* labels drawn on top, hidden from assistive tech (the button's aria-label already says all of it) and not clickable */}
                <g className={cls} aria-hidden="true" pointerEvents="none">
                  {nameTxt && <text className="name" x={t.x + 8} y={t.y + 18}>{nameTxt}</text>}
                  <text className="sub" x={t.x + 8} y={t.y + t.h - 8}>{subTxt}</text>
                  {whoTxt && <text className="sub" x={t.x + 8} y={t.y + 36}>{whoTxt}</text>}
                </g>
              </g>
            );
          })}
          {closed && (
            <g role="img" aria-label={`${zone?.name} cerrada${closed.reason ? `: ${closed.reason}` : ''}`}>
              <rect className="plan-closed" x={6} y={6} width={w - 12} height={h - 12} rx={12} />
              <text className="plan-closed-text" x={w / 2} y={h / 2} textAnchor="middle">{`${zone?.name} cerrada${closed.reason ? `: ${closed.reason}` : ''}`}</text>
            </g>
          )}
        </svg>
      </div>
      <div className="legend" aria-label="Leyenda">
        <span><i className="sw" />Libre</span><span><i className="sw reserved" />Reservada</span><span><i className="sw seated" />Sentada</span>
        <span><i className="sw pending" />Por confirmar</span><span><i className="sw blocked" />Bloqueada</span>
      </div>
    </div>
  );
}
