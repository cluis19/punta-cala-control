'use client';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from './Icons';
import { addDays } from '@/lib/time';

type Day = { day: string; is_open: boolean };

/** Month grid, Monday first. Closed days are disabled and struck through. Days before today or beyond the booking horizon are disabled. */
export function DatePicker({ slug, today, horizonDays, value, onChange, locale, labels }: {
  slug: string; today: string; horizonDays: number; value: string | null; onChange: (d: string) => void; locale: string;
  labels: { prev: string; next: string; closed: string };
}) {
  const [month, setMonth] = useState((value ?? today).slice(0, 7));
  const [days, setDays] = useState<Record<string, boolean>>({});
  const last = addDays(today, horizonDays);

  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`; const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate(); const lastOfMonth = `${month}-${String(daysInMonth).padStart(2, '0')}`;

  useEffect(() => {
    let live = true;
    fetch(`/api/public/venues/${slug}/open-days?from=${first}&to=${lastOfMonth}`).then(r => r.json()).then((d: { days: Day[] }) => {
      if (!live) return; const map: Record<string, boolean> = {}; d.days.forEach(x => { map[x.day] = x.is_open; }); setDays(map);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [slug, first, lastOfMonth]);

  const title = useMemo(() => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00Z`)), [month, locale]);
  const dows = useMemo(() => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'narrow' }).format(new Date(Date.UTC(2024, 0, 1 + i, 12)))), [locale]);
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const prevMonth = () => setMonth(new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7));
  const nextMonth = () => setMonth(new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7));
  const canPrev = first > today.slice(0, 7) + '-01'; const canNext = lastOfMonth < last;

  return (
    <div className="cal">
      <div className="cal-head">
        <button type="button" className="icon-btn" aria-label={labels.prev} onClick={prevMonth} disabled={!canPrev} style={!canPrev ? { opacity: 0.4 } : undefined}><Icon name="left" /></button>
        <h3 aria-live="polite">{title}</h3>
        <button type="button" className="icon-btn" aria-label={labels.next} onClick={nextMonth} disabled={!canNext} style={!canNext ? { opacity: 0.4 } : undefined}><Icon name="right" /></button>
      </div>
      <div className="cal-grid" role="group" aria-label={title}>
        {dows.map((d, i) => <span key={i} className="cal-dow" aria-hidden="true">{d}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, '0')}`; const open = days[d] === true; const out = d < today || d > last;
          const disabled = out || !open;
          const label = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d}T12:00:00Z`)) + (!out && !open ? `, ${labels.closed}` : '');
          return (
            <button key={d} type="button" className="cal-day" disabled={disabled} aria-pressed={value === d} aria-label={label} data-today={d === today} data-past={d < today || undefined} onClick={() => onChange(d)}>{i + 1}</button>
          );
        })}
      </div>
    </div>
  );
}
