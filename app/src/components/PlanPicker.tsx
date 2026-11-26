'use client';
import { useCallback, useEffect, useState } from 'react';
import { FloorPlan } from './FloorPlan';
import { api } from '@/lib/client';
import type { PlanTable } from '@/lib/repo';

type PlanResp = { tables: PlanTable[]; combos: { name: string; seats_min: number; seats_max: number }[]; closedZones: { zone_id: string; reason: string | null }[] };

/** Plan + zone tabs for a given instant. Used to view the room, to choose tables, and to block tables. */
export function PlanPicker({ at, mode, selected, onToggle, onInspect, selectAny, ownReservationId, refreshMs, onLoaded }: {
  at: string; mode: 'view' | 'select'; selected: Set<string>; onToggle?: (t: PlanTable) => void; onInspect?: (t: PlanTable) => void;
  selectAny?: boolean; ownReservationId?: string | null; refreshMs?: number; onLoaded?: (tables: PlanTable[], zones: { id: string; name: string }[]) => void;
}) {
  const [data, setData] = useState<PlanResp | null>(null); const [zone, setZone] = useState<string | null>(null); const [error, setError] = useState(false);
  const zones = data ? [...new Map(data.tables.map(t => [t.zone_id, { id: t.zone_id, name: t.zone }])).values()] : [];
  const load = useCallback(async () => {
    const r = await api<PlanResp>(`/api/staff/plan?at=${encodeURIComponent(at)}`);
    if (!r.ok) { setError(true); return; } setError(false); setData(r.data as PlanResp);
  }, [at]);
  useEffect(() => { load(); if (!refreshMs) return; const i = setInterval(load, refreshMs); return () => clearInterval(i); }, [load, refreshMs]);
  useEffect(() => { if (data && !zone) setZone(zones.find(z => z.name === 'Salón')?.id ?? zones[0]?.id ?? null); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (data && onLoaded) onLoaded(data.tables, zones); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <div className="banner banner-danger" role="alert"><span /><div>No se ha podido cargar el plano.</div><button className="btn btn-secondary" onClick={load}>Reintentar</button></div>;
  if (!data || !zone) return <div className="skeleton" style={{ height: 280 }} aria-busy="true" />;
  return (
    <div className="stack">
      <div className="seg" role="tablist" aria-label="Zona">
        {zones.map(z => <button key={z.id} role="tab" type="button" aria-selected={zone === z.id} onClick={() => setZone(z.id)}>{z.name === 'Paseo marítimo' ? 'Paseo' : z.name}</button>)}
      </div>
      <FloorPlan tables={data.tables} combos={data.combos} zones={zones} zoneId={zone} closedZones={data.closedZones} selected={selected} mode={mode} selectAny={selectAny} ownReservationId={ownReservationId} onToggle={onToggle} onInspect={onInspect} />
    </div>
  );
}
