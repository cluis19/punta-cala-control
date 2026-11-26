'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function CancelButton({ token, labels }: { token: string; labels: { cancel: string; ask: string; yes: string; no: string; generic: string; tooLate: string } }) {
  const router = useRouter(); const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  async function go() {
    setBusy(true); setErr(null);
    const r = await fetch(`/api/public/reservations/${token}/cancel`, { method: 'POST' }).catch(() => null);
    setBusy(false);
    if (r && r.ok) { router.refresh(); return; }
    setErr(r && r.status === 409 ? labels.tooLate : labels.generic);
  }
  if (!ask) return <button type="button" className="btn btn-ghost btn-block" style={{ color: 'var(--color-danger)' }} onClick={() => setAsk(true)}>{labels.cancel}</button>;
  return (
    <div className="banner banner-danger" role="alertdialog" aria-label={labels.ask} style={{ gridTemplateColumns: '1fr' }}>
      <div><strong>{labels.ask}</strong>{err && <span role="alert">{err}</span>}</div>
      <div className="row-wrap">
        <button type="button" className={`btn btn-danger${busy ? ' is-loading' : ''}`} onClick={go} aria-disabled={busy}>{labels.yes}</button>
        <button type="button" className="btn btn-secondary" onClick={() => setAsk(false)}>{labels.no}</button>
      </div>
    </div>
  );
}
