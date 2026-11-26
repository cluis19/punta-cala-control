import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getVenueBySlug } from '@/lib/repo';
import { getMenu } from '@/lib/features';
import { pickLocale } from '@/lib/locale';
import { intlLocale, t, type Locale } from '@/lib/i18n';
import { euroIn } from '@/lib/menu-shared';
import { LangSwitch } from '@/components/LangSwitch';
import { Icon } from '@/components/Icons';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Carta' };

const pick = (m: Record<string, string>, l: Locale) => m[l] || m.es || '';

// Public digital menu: read only, every language, allergens (EU list of 14) on every dish. Reached from the venue page and the table QR codes.
export default async function MenuPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string }> }) {
  const { slug } = await params; const { lang } = await searchParams;
  const v = await getVenueBySlug(slug); if (!v) notFound();
  const l = await pickLocale(lang, v.default_locale);
  const cats = (await getMenu(v.id)).filter(c => c.items.length > 0); const intl = intlLocale(l);
  return (
    <main className="guest-wrap" lang={l}>
      <div className="guest-top">
        <div className="row">
          <Link className="icon-btn" href={`/r/${v.slug}?lang=${l}`} aria-label={t(l, 'nav.back')}><Icon name="left" /></Link>
          <strong className="brand" style={{ fontSize: 'var(--text-lg)' }}>{v.name}</strong>
        </div>
        <Suspense><LangSwitch current={l} label={t(l, 'lang.label')} /></Suspense>
      </div>
      <h1 style={{ font: '700 var(--text-2xl)/var(--lh-2xl) var(--font-sans)' }}>{t(l, 'menu.title')}</h1>
      {cats.length === 0 && <div className="empty"><Icon name="book" large /><p className="muted">{t(l, 'menu.empty')}</p></div>}
      {cats.length > 0 && <p className="hint">{t(l, 'menu.note')}</p>}
      {cats.map(c => (
        <section key={c.id} className="card menu-cat" aria-labelledby={`c-${c.id}`}>
          <h2 id={`c-${c.id}`} style={{ font: '700 var(--text-xl)/var(--lh-xl) var(--font-sans)' }}>{pick(c.name, l)}</h2>
          {c.items.map(it => (
            <div key={it.id} className={`menu-item${it.is_available ? '' : ' is-out'}`}>
              <div className="menu-head"><strong className="menu-name">{pick(it.name, l)}</strong><span className="menu-price">{euroIn(it.price_cents, intl)}{!it.is_available && <> <span className="pill">{t(l, 'menu.soldout')}</span></>}</span></div>
              {pick(it.description, l) && <span className="muted">{pick(it.description, l)}</span>}
              {(it.allergens.length > 0 || it.dietary.length > 0) && (
                <ul className="tags" aria-label={t(l, 'menu.allergens')}>
                  {it.allergens.map(a => <li key={a}>{t(l, `allergen.${a}`)}</li>)}
                  {it.dietary.map(a => <li key={a} className="diet">{t(l, `dietary.${a}`)}</li>)}
                </ul>)}
            </div>))}
        </section>))}
      <footer className="hint"><Link href={`/r/${v.slug}/reservar?lang=${l}`}>{t(l, 'venue.book')}</Link></footer>
    </main>
  );
}
