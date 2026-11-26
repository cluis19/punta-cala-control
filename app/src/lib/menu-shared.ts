// Shared by the server and the browser (no database imports here).
export const ALLERGENS_LIST = ['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'] as const;
export const DIETARY_LIST = ['vegetarian', 'vegan', 'halal', 'gluten_free'] as const;
export type L10nT = Record<string, string>;
export const euro = (cents: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(cents / 100);
export const euroIn = (cents: number, intl: string) => new Intl.NumberFormat(intl, { style: 'currency', currency: 'EUR' }).format(cents / 100);
