// Time helpers. The database stores UTC; every wall-clock value shown to people is in the VENUE's time zone.

export function hourLabel(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('es-ES', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

/** Local calendar date (YYYY-MM-DD) of an instant in the venue time zone. */
export function localDate(iso: string | Date, tz: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
  return parts; // en-CA gives YYYY-MM-DD
}

export function todayIn(tz: string): string { return localDate(new Date(), tz); }

/** Group slot instants by local clock hour: [{hour:'14', times:[{iso,label}]}] */
export function groupByHour(slots: { slot_at: string }[], tz: string): { hour: string; times: { iso: string; label: string }[] }[] {
  const groups = new Map<string, { iso: string; label: string }[]>();
  for (const s of slots) {
    const label = hourLabel(s.slot_at, tz);
    const h = label.slice(0, 2);
    if (!groups.has(h)) groups.set(h, []);
    groups.get(h)!.push({ iso: s.slot_at, label });
  }
  return [...groups.entries()].map(([hour, times]) => ({ hour, times }));
}

/** Instant for a venue-local date + HH:MM. Works across daylight-saving changes. */
export function instantFromLocal(date: string, time: string, tz: string): string {
  const [y, m, d] = date.split('-').map(Number); const [hh, mm] = time.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) { // correct by the zone offset at that instant
    const asLocal = new Date(new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(guess)).replace(' ', 'T') + 'Z').getTime();
    guess += Date.UTC(y, m - 1, d, hh, mm) - asLocal;
  }
  return new Date(guess).toISOString();
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}

export function longDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(date + 'T12:00:00Z'));
}
