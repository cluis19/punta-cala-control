'use client';
import { useState } from 'react';
import { Icon } from './Icons';

type Props = { slug: string; date: string; party: number; longDate: string; locale: string; dict: Record<string, string> };

/** Guest waiting list: no table is held; we message the guest if one frees up. Shown when a day is full or the guest finds no suitable hour. */
export function WaitlistForm({ slug, date, party, longDate, locale, dict }: Props) {
  const tt = (k: string, v: Record<string, string | number> = {}) => (dict[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => String(v[x] ?? `{${x}}`));
  const [f, setF] = useState({ name: '', phone: '', email: '', earliest: '', latest: '', consent: false, website: '' });
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  const people = `${party} ${tt(party === 1 ? 'people_one' : 'people_other')}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    if (!f.name.trim()) { setErr('err.name'); return; }
    if (!f.phone.trim() && !f.email.trim()) { setErr('err.contact'); return; }
    if (!f.consent) { setErr('err.consent_required'); return; }
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/public/venues/${slug}/waitlist`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, party, name: f.name, phone: f.phone, email: f.email, earliest: f.earliest || null, latest: f.latest || null, consent: f.consent, locale, website: f.website }) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 201 || r.ok) setDone(true);
      else if (r.status === 429) setErr('err.rate');
      else if (['name', 'contact', 'waitlist_full', 'consent_required', 'window_invalid'].includes(d.error)) setErr(d.error === 'name' || d.error === 'contact' ? `err.${d.error}` : `err.${d.error}`);
      else setErr('err.generic');
    } catch { setErr('err.generic'); } finally { setBusy(false); }
  }

  if (done) return (
    <div className="banner banner-success" role="status"><Icon name="check" large /><div><strong>{tt('waitlist.done.title')}</strong> {tt('waitlist.done')}</div><span /></div>
  );
  return (
    <form className="card stack" onSubmit={submit} noValidate aria-labelledby="wl-h">
      <h3 id="wl-h" style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)' }}>{tt('waitlist.title')}</h3>
      <p>{tt('waitlist.intro', { party: people, date: longDate })}</p>
      {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{tt(err)}</div><span /></div>}
      <div className="row-wrap">
        <div className="field"><label htmlFor="wl-from">{tt('waitlist.from')} <span className="optional">{tt('details.optional')}</span></label><input id="wl-from" className="input" type="time" value={f.earliest} onChange={e => setF({ ...f, earliest: e.target.value })} /></div>
        <div className="field"><label htmlFor="wl-to">{tt('waitlist.to')} <span className="optional">{tt('details.optional')}</span></label><input id="wl-to" className="input" type="time" value={f.latest} onChange={e => setF({ ...f, latest: e.target.value })} /></div>
      </div>
      <p className="hint">{tt('waitlist.any')}</p>
      <div className="field"><label htmlFor="wl-name">{tt('details.name')}</label><input id="wl-name" className="input" autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} maxLength={80} required /></div>
      <div className="field"><label htmlFor="wl-phone">{tt('details.phone')}</label><input id="wl-phone" className="input" type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} maxLength={30} aria-describedby="wl-hint" /></div>
      <div className="field"><label htmlFor="wl-email">{tt('details.email')}</label><input id="wl-email" className="input" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} maxLength={120} aria-describedby="wl-hint" /><span id="wl-hint" className="hint">{tt('details.contactHint')}</span></div>
      <label className="check"><input type="checkbox" checked={f.consent} onChange={e => setF({ ...f, consent: e.target.checked })} /><span>{tt('waitlist.consent')}</span></label>
      <div className="honeypot" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={e => setF({ ...f, website: e.target.value })} /></label></div>
      <p className="hint">{tt('details.privacy')} <a href={`/privacidad?lang=${locale}`} target="_blank" rel="noopener">{tt('details.privacyLink')}</a></p>
      <button className={`btn btn-primary btn-lg btn-block${busy ? ' is-loading' : ''}`} type="submit" aria-busy={busy}>{busy ? tt('waitlist.busy') : tt('waitlist.submit')}</button>
    </form>
  );
}
