import { Suspense } from 'react';
import { getReservationByToken } from '@/lib/repo';
import { pickLocale } from '@/lib/locale';
import { intlLocale, normalizeLocale, plural, t } from '@/lib/i18n';
import { hourLabel } from '@/lib/time';
import { LangSwitch } from '@/components/LangSwitch';
import { Icon } from '@/components/Icons';
import { CancelButton } from '@/components/CancelButton';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mi reserva', robots: { index: false } };

export default async function ManagePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string }> }) {
  const { token } = await params; const { lang } = await searchParams;
  const r = /^[0-9a-f]{32}$/.test(token) ? await getReservationByToken(token) : null;
  const l = await pickLocale(lang, r ? normalizeLocale(r.guest_locale) : 'es');
  if (!r) return (<main className="guest-wrap" lang={l}><div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{t(l, 'ok.notFound')}</div><span /></div></main>);

  const when = new Intl.DateTimeFormat(intlLocale(l), { timeZone: r.timezone, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(r.start_at));
  const time = hourLabel(r.start_at, r.timezone);
  const cancelled = r.status === 'cancelled'; const request = r.needs_followup && r.status === 'pending';
  const tooLate = new Date(r.start_at).getTime() - r.cancel_cutoff_hours * 3600_000 < Date.now();
  const canCancel = ['pending', 'confirmed'].includes(r.status) && !tooLate;

  return (
    <main className="guest-wrap" lang={l}>
      <div className="guest-top"><span className="brand">{r.venue_name}</span><Suspense><LangSwitch current={l} label={t(l, 'lang.label')} /></Suspense></div>
      {cancelled ? (
        <div className="banner banner-danger" role="status"><Icon name="x" large /><div><strong>{t(l, 'ok.cancelled')}</strong>{t(l, 'ok.cancelledText')}</div><span /></div>
      ) : request ? (
        <div className="banner banner-warning" role="status"><Icon name="clock" large /><div><strong>{t(l, 'req.title')}</strong>{t(l, 'req.text')}</div><span /></div>
      ) : r.status === 'confirmed' || r.status === 'seated' || r.status === 'completed' ? (
        <div className="banner banner-success" role="status"><Icon name="check" large /><div><strong>{t(l, 'ok.title')}</strong>{t(l, 'ok.emailSent')}</div><span /></div>
      ) : (
        <div className="banner banner-warning" role="status"><Icon name="clock" large /><div><strong>{t(l, `status.${r.status}`)}</strong></div><span /></div>
      )}
      <section className="card stack" aria-label={t(l, 'ok.title')}>
        <div><p className="muted" style={{ fontSize: 'var(--text-sm)' }}>{r.venue_name}</p><h1 className="cap-first" style={{ font: '700 var(--text-xl)/var(--lh-xl) var(--font-sans)' }}>{when} · {time}</h1></div>
        <div className="row-wrap"><span className="pill"><Icon name="users" />{plural(l, r.party_size)}</span>{!request && r.zones?.map(z => <span className="pill" key={z}>{z}</span>)}</div>
        {r.notes && <p><span className="muted">{t(l, 'ok.comments')}: </span>{r.notes}</p>}
        <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>{t(l, 'ok.where')} {!cancelled && t(l, 'ok.hint')}</p>
        {!cancelled && !request && <a className="btn btn-secondary btn-block link-btn" href={`/api/public/reservations/${r.public_token}/ics`}><Icon name="calendar" />{t(l, 'ok.calendar')}</a>}
        {canCancel && <CancelButton token={r.public_token} labels={{ cancel: t(l, 'ok.cancel'), ask: t(l, 'ok.cancelAsk'), yes: t(l, 'ok.cancelYes'), no: t(l, 'ok.cancelNo'), generic: t(l, 'err.generic'), tooLate: t(l, 'ok.tooLate') }} />}
        {!canCancel && ['pending', 'confirmed'].includes(r.status) && <p className="hint">{t(l, 'ok.tooLate')}</p>}
      </section>
    </main>
  );
}
