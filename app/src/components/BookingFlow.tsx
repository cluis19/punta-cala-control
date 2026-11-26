'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DatePicker } from './DatePicker';
import { Icon } from './Icons';
import { WaitlistForm } from './WaitlistForm';
import { groupByHour } from '@/lib/time';

type Slot = { slot_at: string; shift_id: string; shift_name: string };
type Props = {
  slug: string; venueName: string; tz: string; intl: string; locale: string; today: string; partyMin: number; partyMax: number; largeOver: number; horizonDays: number;
  zones: { id: string; name: string }[]; dict: Record<string, string>; initialDate?: string | null; initialParty?: number | null;
};

const zoneKey = (n: string) => { const s = n.toLowerCase(); return s.startsWith('terraza') ? 'terraza' : s.startsWith('paseo') ? 'paseo' : 'salon'; };

export function BookingFlow(p: Props) {
  const router = useRouter();
  const tt = (k: string, v: Record<string, string | number> = {}) => (p.dict[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => String(v[x] ?? `{${x}}`));
  const [step, setStep] = useState<'when' | 'details'>('when');
  const [party, setParty] = useState(p.initialParty ?? 2);
  const [showWl, setShowWl] = useState(false);
  const [zone, setZone] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(p.initialDate ?? null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [shift, setShift] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [pref, setPref] = useState<string>('Comida');
  const [form, setForm] = useState({ name: '', phone: '', email: '', notes: '', consent: false, website: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idem = useRef<string>('');
  const heading = useRef<HTMLHeadingElement>(null);
  const large = party > p.largeOver;

  // load slots whenever the inputs change
  useEffect(() => {
    if (!date) { setSlots(null); return; }
    let live = true; setLoading(true); setPicked(null); setShowWl(false);
    const q = new URLSearchParams({ date, party: String(party) }); if (zone && !large) q.set('zone', zone);
    fetch(`/api/public/venues/${p.slug}/slots?${q}`).then(r => r.json()).then((d: { slots?: Slot[] }) => {
      if (!live) return; const s = d.slots ?? []; setSlots(s);
      const shifts = [...new Set(s.map(x => x.shift_name))]; setShift(cur => (cur && shifts.includes(cur) ? cur : shifts[0] ?? null)); if (shifts.length && !shifts.includes(pref)) setPref(shifts[0]);
    }).catch(() => live && setSlots([])).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [date, party, zone, large, p.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { heading.current?.focus(); }, [step]);

  const shifts = useMemo(() => [...new Set((slots ?? []).map(s => s.shift_name))], [slots]);
  const grouped = useMemo(() => groupByHour((slots ?? []).filter(s => !shift || s.shift_name === shift), p.tz), [slots, shift, p.tz]);
  const longDate = date ? new Intl.DateTimeFormat(p.intl, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00Z`)) : '';
  const label = (iso: string) => new Intl.DateTimeFormat(p.intl, { timeZone: p.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  const people = (n: number) => `${n} ${tt(n === 1 ? 'people_one' : 'people_other')}`;
  const shiftName = (n: string) => (n === 'Comida' ? tt('book.lunch') : n === 'Cena' ? tt('book.dinner') : n);

  // request flow: choose the slot of the preferred service closest to 14:30 / 21:00
  function requestSlot(): string | null {
    const target = pref === 'Cena' ? 21 * 60 : 14 * 60 + 30; const list = (slots ?? []).filter(s => s.shift_name === pref);
    const mins = (iso: string) => { const [h, m] = label(iso).split(':').map(Number); return h * 60 + m; };
    return list.sort((a, b) => Math.abs(mins(a.slot_at) - target) - Math.abs(mins(b.slot_at) - target))[0]?.slot_at ?? null;
  }
  const chosen = large ? requestSlot() : picked;
  const canContinue = !!date && !!chosen;

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!chosen || busy) return;
    if (!form.name.trim()) { setErr('err.name'); return; }
    if (!form.phone.trim() && !form.email.trim()) { setErr('err.contact'); return; }
    setBusy(true); setErr(null); if (!idem.current) idem.current = crypto.randomUUID();
    const notes = large ? `[${shiftName(pref)}] ${form.notes}`.trim() : form.notes;
    try {
      const r = await fetch(`/api/public/venues/${p.slug}/reservations`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idem.current },
        body: JSON.stringify({ startAt: chosen, party, zoneId: large ? null : zone, name: form.name, phone: form.phone, email: form.email, notes, consent: form.consent, locale: p.locale, website: form.website }),
      });
      const d = await r.json();
      if (r.status === 201) { router.push(`/b/${d.token}?lang=${p.locale}`); return; }
      if (r.status === 409 && d.error === 'duplicate_booking') setErr('err.duplicate');
      else if (r.status === 409) { setErr('err.slot_taken'); idem.current = ''; setStep('when'); setDate(d0 => d0); setSlots(null); setPicked(null); setTimeout(() => setDate(date), 0); }
      else if (r.status === 429) setErr('err.rate');
      else if (r.status === 422 && ['contact', 'name'].includes(d.error)) setErr(`err.${d.error}`);
      else if (r.status === 422) setErr('err.closed');
      else setErr('err.generic');
    } catch { setErr('err.generic'); } finally { setBusy(false); }
  }

  const stepper = (
    <div className="field">
      <span className="label" id="party-l">{tt('book.party')}</span>
      <div className="row">
        <div className="stepper" role="group" aria-labelledby="party-l">
          <button type="button" aria-label="−" disabled={party <= p.partyMin} onClick={() => setParty(x => Math.max(p.partyMin, x - 1))}>−</button>
          <output aria-live="polite" id="party-out">{party}</output>
          <button type="button" aria-label="+" disabled={party >= p.partyMax} onClick={() => setParty(x => Math.min(p.partyMax, x + 1))}>+</button>
        </div>
        <span className="muted">{large ? tt('people_request') : tt(party === 1 ? 'people_one' : 'people_other')}</span>
      </div>
    </div>
  );

  if (step === 'details') {
    return (
      <form className="stack" onSubmit={submit} noValidate>
        <div className="steps" aria-hidden="true"><span className="on" /><span className="on" /></div>
        <h2 ref={heading} tabIndex={-1} style={{ font: '700 var(--text-xl)/var(--lh-xl) var(--font-sans)' }}>{tt('details.title')}</h2>
        <p className="pill" style={{ justifySelf: 'start' }}>{tt('details.summary', { party: people(party), date: longDate, time: label(chosen!) })}</p>
        {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{tt(err)}</div><span /></div>}
        <div className="field"><label htmlFor="g-name">{tt('details.name')}</label><input id="g-name" className="input" autoComplete="name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} maxLength={80} required aria-invalid={err === 'err.name'} /></div>
        <div className="field"><label htmlFor="g-phone">{tt('details.phone')}</label><input id="g-phone" className="input" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} maxLength={30} aria-describedby="g-hint" aria-invalid={err === 'err.contact'} /></div>
        <div className="field"><label htmlFor="g-email">{tt('details.email')}</label><input id="g-email" className="input" type="email" autoComplete="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} maxLength={120} aria-describedby="g-hint" aria-invalid={err === 'err.contact'} /><span id="g-hint" className="hint">{tt('details.contactHint')}</span></div>
        <div className="field"><label htmlFor="g-notes">{tt('details.comments')} <span className="optional">{tt('details.optional')}</span></label><textarea id="g-notes" className="textarea" placeholder={tt('details.commentsHint')} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} maxLength={500} /></div>
        <label className="check"><input type="checkbox" checked={form.consent} onChange={e => setForm({ ...form, consent: e.target.checked })} /><span>{tt('details.consent')}</span></label>
        <div className="honeypot" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={e => setForm({ ...form, website: e.target.value })} /></label></div>
        <p className="hint">{tt('details.privacy')} <a href={`/privacidad?lang=${p.locale}`} target="_blank" rel="noopener">{tt('details.privacyLink')}</a></p>
        <button className={`btn btn-primary btn-lg btn-block${busy ? ' is-loading' : ''}`} type="submit" aria-busy={busy} aria-disabled={busy}>{busy ? tt('details.submitting') : large ? tt('large.send') : tt('details.submit')}</button>
        <button className="btn btn-ghost btn-block" type="button" onClick={() => setStep('when')}>{tt('details.back')}</button>
      </form>
    );
  }

  return (
    <div className="stack">
      <div className="steps" aria-hidden="true"><span className="on" /><span /></div>
      <h2 ref={heading} tabIndex={-1} className="sr-only">{tt('book.title', { name: p.venueName })}</h2>
      {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{tt(err)}</div><span /></div>}
      {stepper}
      {!large && (
        <div className="field">
          <span className="label" id="zone-l">{tt('book.zone')}</span>
          <div className="choice" role="radiogroup" aria-labelledby="zone-l">
            <label><input type="radio" name="zona" checked={zone === null} onChange={() => setZone(null)} /><span>{tt('zone.any')}<small>{tt('zone.any.hint')}</small></span></label>
            {p.zones.map(z => (
              <label key={z.id}><input type="radio" name="zona" checked={zone === z.id} onChange={() => setZone(z.id)} /><span>{tt(`zone.${zoneKey(z.name)}`)}<small>{tt(`zone.${zoneKey(z.name)}.hint`)}</small></span></label>
            ))}
          </div>
        </div>
      )}
      <div className="field">
        <span className="label">{tt('book.day')}</span>
        <DatePicker slug={p.slug} today={p.today} horizonDays={p.horizonDays} value={date} onChange={setDate} locale={p.intl} labels={{ prev: tt('book.prevMonth'), next: tt('book.nextMonth'), closed: tt('book.closedDay') }} />
      </div>
      {date && loading && <p className="muted" role="status">{tt('book.loading')}</p>}
      {date && !loading && slots && slots.length === 0 && <div className="banner banner-warning" role="status"><Icon name="alert" large /><div>{tt('book.noSlots')}</div><span /></div>}
      {date && !loading && slots && !large && (slots.length === 0 || showWl) && <WaitlistForm key={`${date}-${party}`} slug={p.slug} date={date} party={party} longDate={longDate} locale={p.locale} dict={p.dict} />}

      {date && !loading && slots && slots.length > 0 && !large && (
        <div className="stack">
          <div className="row spread">
            <span className="label">{tt('book.time')}</span>
            {shifts.length > 1 && (
              <div className="seg" role="tablist" aria-label={tt('book.time')}>
                {shifts.map(s => <button key={s} role="tab" type="button" aria-selected={shift === s} onClick={() => { setShift(s); setPicked(null); }}>{shiftName(s)}</button>)}
              </div>
            )}
          </div>
          <div className="slots">
            {grouped.map(g => (
              <div className="slot-group" role="group" aria-labelledby={`h${g.hour}`} key={g.hour}>
                <h4 id={`h${g.hour}`}>{g.hour} h</h4>
                <div className="slot-grid">{g.times.map(tm => <button key={tm.iso} type="button" className="slot" aria-pressed={picked === tm.iso} onClick={() => setPicked(tm.iso)}>{tm.label}</button>)}</div>
              </div>
            ))}
          </div>
          <p className="hint">{tt('book.fullNote')}</p>
          {!showWl && <button type="button" className="btn btn-ghost" onClick={() => setShowWl(true)}>{tt('waitlist.link')}</button>}
        </div>
      )}

      {large && (
        <div className="stack">
          <div className="banner banner-info" role="status"><Icon name="users" large /><div><strong>{tt('large.title', { n: p.largeOver })}</strong>{tt('large.text')}</div><span /></div>
          {date && !loading && shifts.length > 0 && (
            <div className="field"><label htmlFor="pref">{tt('large.approx')} <span className="optional">{tt('details.optional')}</span></label>
              <select id="pref" className="select" value={pref} onChange={e => setPref(e.target.value)}>
                {shifts.map(s => <option key={s} value={s}>{s === 'Cena' ? tt('large.dinner') : tt('large.lunch')}</option>)}
              </select></div>
          )}
        </div>
      )}

      <button className="btn btn-primary btn-lg btn-block" type="button" aria-disabled={!canContinue} onClick={() => canContinue && setStep('details')}>
        {canContinue ? (large ? tt('large.send') : tt('book.continue', { time: label(chosen!) })) : tt('book.chooseTime')}
      </button>
    </div>
  );
}
