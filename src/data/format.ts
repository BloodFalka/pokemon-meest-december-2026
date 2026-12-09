import type { CardIdentity } from './models';

export const currency = new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'USD' });
export const perCard = new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
const plural = new Intl.PluralRules('uk-UA');

export function cardCount(quantity: number) {
  const ending = { one: 'карта', few: 'карти', many: 'карт', other: 'карт', zero: 'карт', two: 'карти' };
  return quantity + ' ' + ending[plural.select(quantity)];
}

export function photoKey({set, number, name}: CardIdentity) {
  return set + ' ' + (number ?? name);
}

export function publicAsset(path: string) {
  return path.startsWith('./') ? import.meta.env.BASE_URL + path.slice(2) : path;
}

export function normalizeSearch(value: string) {
  return value.normalize('NFKC').toLowerCase().trim();
}

export function matchesPurchases(query: string, terms: (string | null | undefined)[]) {
  const text = normalizeSearch(terms.join(' '));
  return query.split(/\s+/).every(term => text.includes(term));
}
