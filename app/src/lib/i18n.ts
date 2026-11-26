import es from '../messages/es.json';
import en from '../messages/en.json';
import fr from '../messages/fr.json';
import de from '../messages/de.json';

export const LOCALES = ['es', 'en', 'fr', 'de'] as const;
export type Locale = (typeof LOCALES)[number];
const DICT: Record<Locale, Record<string, string>> = { es, en, fr, de };
const INTL: Record<Locale, string> = { es: 'es-ES', en: 'en-GB', fr: 'fr-FR', de: 'de-DE' };

export function normalizeLocale(v: string | null | undefined): Locale {
  const x = (v || '').toLowerCase().slice(0, 2);
  return (LOCALES as readonly string[]).includes(x) ? (x as Locale) : 'es';
}
export function intlLocale(l: Locale) { return INTL[l]; }

export function t(locale: Locale, key: string, vars: Record<string, string | number> = {}): string {
  const raw = DICT[locale][key] ?? DICT.es[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}
export function plural(locale: Locale, n: number, base = 'people'): string {
  return `${n} ${t(locale, n === 1 ? `${base}_one` : `${base}_other`)}`;
}
export function dictFor(locale: Locale) { return DICT[locale]; }
