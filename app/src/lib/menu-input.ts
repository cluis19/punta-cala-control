import { l10n } from './api';
import { ALLERGENS, DIETARY, type MenuItem } from './features';

/** Validate a menu item sent by the editor. Price comes in euros as a number or "12,50" and is stored in cents. */
export function parseItem(b: Record<string, unknown>): Omit<MenuItem, 'id' | 'category_id' | 'sort'> | { error: string } {
  const name = l10n(b.name, 90, true); if (!name) return { error: 'name' };
  const description = l10n(b.description, 300, false) ?? {};
  if (!(typeof b.price === 'number' || (typeof b.price === 'string' && b.price.trim() !== ''))) return { error: 'price' };
  const raw = typeof b.price === 'string' ? Number(b.price.trim().replace(',', '.')) : b.price;
  if (!Number.isFinite(raw) || raw < 0 || raw > 9999) return { error: 'price' };
  const cents = Math.round(raw * 100);
  const pick = (v: unknown, allowed: readonly string[]) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && allowed.includes(x)))] : []);
  return { name, description, price_cents: cents, allergens: pick(b.allergens, ALLERGENS), dietary: pick(b.dietary, DIETARY), is_available: b.is_available !== false };
}
