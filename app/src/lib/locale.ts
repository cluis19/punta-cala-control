import { cookies } from 'next/headers';
import { normalizeLocale, type Locale } from './i18n';

/** ?lang=xx wins, then the language cookie, then the venue's default. */
export async function pickLocale(lang: string | undefined, fallback: string): Promise<Locale> {
  if (lang) return normalizeLocale(lang);
  const c = (await cookies()).get('farito_lang')?.value;
  return normalizeLocale(c || fallback);
}
