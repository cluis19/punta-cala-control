import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getVenueBySlug, getZones } from '@/lib/repo';
import { pickLocale } from '@/lib/locale';
import { dictFor, intlLocale, t } from '@/lib/i18n';
import { todayIn } from '@/lib/time';
import { BookingFlow } from '@/components/BookingFlow';
import { LangSwitch } from '@/components/LangSwitch';
import { Icon } from '@/components/Icons';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reservar' };

export default async function BookPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string; date?: string; party?: string }> }) {
  const { slug } = await params; const { lang, date, party } = await searchParams;
  const v = await getVenueBySlug(slug); if (!v) notFound();
  const l = await pickLocale(lang, v.default_locale);
  const zones = await getZones(v.id);
  const today = todayIn(v.timezone);
  const initialDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today ? date : null;      // links from waiting-list messages
  const pn = Number(party); const initialParty = Number.isInteger(pn) && pn >= v.party_size_min && pn <= v.party_size_max ? pn : null;
  return (
    <main className="guest-wrap" lang={l}>
      <div className="guest-top">
        <div className="row">
          <Link className="icon-btn" href={`/r/${v.slug}?lang=${l}`} aria-label={t(l, 'nav.back')}><Icon name="left" /></Link>
          <strong className="brand" style={{ fontSize: 'var(--text-lg)' }}>{t(l, 'book.title', { name: v.name })}</strong>
        </div>
        <Suspense><LangSwitch current={l} label={t(l, 'lang.label')} /></Suspense>
      </div>
      {v.status === 'paused'
        ? <div className="banner banner-warning" role="status"><Icon name="alert" large /><div><strong>{t(l, 'venue.paused')}</strong>{v.phone ? ` ${v.phone}` : ''}</div><span /></div>
        : <BookingFlow slug={v.slug} venueName={v.name} tz={v.timezone} intl={intlLocale(l)} locale={l} today={today} partyMin={v.party_size_min}
        partyMax={v.party_size_max} largeOver={v.large_party_over} horizonDays={v.horizon_days} zones={zones} dict={dictFor(l)} initialDate={initialDate} initialParty={initialParty} />}
    </main>
  );
}
