import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getVenueBySlug } from '@/lib/repo';
import { getMenu } from '@/lib/features';
import { pickLocale } from '@/lib/locale';
import { t } from '@/lib/i18n';
import { LangSwitch } from '@/components/LangSwitch';
import { Icon } from '@/components/Icons';

export const dynamic = 'force-dynamic';

export default async function VenuePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string }> }) {
  const { slug } = await params; const { lang } = await searchParams;
  const v = await getVenueBySlug(slug); if (!v) notFound();
  const l = await pickLocale(lang, v.default_locale);
  const hasMenu = (await getMenu(v.id)).some(c => c.items.length > 0);
  return (
    <main className="guest-wrap" lang={l}>
      <div className="guest-top">
        <span className="brand">{v.name}</span>
        <Suspense><LangSwitch current={l} label={t(l, 'lang.label')} /></Suspense>
      </div>
      <section className="hero" aria-labelledby="h">
        <h1 id="h">{v.name}</h1>
        <p>{t(l, 'venue.tagline')}</p>
        {v.status === 'paused'
          ? <div className="banner banner-warning" role="status"><Icon name="alert" large /><div><strong>{t(l, 'venue.paused')}</strong>{v.phone ? ` ${v.phone}` : ''}</div><span /></div>
          : <Link className="btn btn-primary btn-lg link-btn" href={`/r/${v.slug}/reservar?lang=${l}`}><Icon name="calendar" />{t(l, 'venue.book')}</Link>}
        {hasMenu && <Link className="btn btn-secondary btn-lg link-btn" href={`/r/${v.slug}/carta?lang=${l}`}><Icon name="book" />{t(l, 'venue.menu')}</Link>}
      </section>
      <section className="card stack" aria-labelledby="hh">
        <h2 id="hh" style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)' }}>{t(l, 'venue.hours')}</h2>
        <p>{t(l, 'venue.winter')}</p>
        <p>{t(l, 'venue.summer')}</p>
        <p className="hint">{t(l, 'venue.note')}</p>
        {v.phone && <p><a className="btn btn-secondary link-btn" href={`tel:${v.phone}`}><Icon name="phone" />{v.phone}</a></p>}
      </section>
      <footer className="hint"><Link href={`/privacidad?lang=${l}`}>{t(l, 'details.privacyLink')}</Link></footer>
    </main>
  );
}
