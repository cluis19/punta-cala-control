'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

const LABEL: Record<string, string> = { es: 'ES', en: 'EN', fr: 'FR', de: 'DE' };
const NAME: Record<string, string> = { es: 'Español', en: 'English', fr: 'Français', de: 'Deutsch' };

export function LangSwitch({ current, label }: { current: string; label: string }) {
  const router = useRouter(); const path = usePathname(); const sp = useSearchParams();
  function set(l: string) {
    document.cookie = `farito_lang=${l}; path=/; max-age=31536000; samesite=lax`;
    const q = new URLSearchParams(sp.toString()); q.set('lang', l);
    router.replace(`${path}?${q.toString()}`, { scroll: false });
  }
  return (
    <div className="lang" role="group" aria-label={label}>
      {Object.keys(LABEL).map(l => (
        <button key={l} type="button" aria-pressed={current === l} lang={l} aria-label={`${LABEL[l]} · ${NAME[l]}`} onClick={() => set(l)}>{LABEL[l]}</button>
      ))}
    </div>
  );
}
