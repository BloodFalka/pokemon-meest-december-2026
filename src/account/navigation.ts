import { route } from '../app/navigation';
import type { WishCard } from '../wishlist/store';

export const setsHome = () => route('sets', '');

export function accountLink(view?: 'scan') {
  const base = import.meta.env.BASE_URL;
  const returnPath = view === 'scan' && location.pathname === base + 'account.html'
    ? accountReturn(location.hash) : location.pathname + location.search + location.hash;
  const query = new URLSearchParams();
  if (view === 'scan') query.set('scan', '1');
  if (new URL(returnPath, location.origin).pathname === base + 'naruto.html') query.set('catalog', 'naruto');
  return base + 'account.html' + (query.size ? '?' + query : '') + '#' + new URLSearchParams({return: returnPath});
}

export function accountReturn(hash: string) {
  const base = import.meta.env.BASE_URL;
  const value = new URLSearchParams(hash.slice(1)).get('return');
  if (!value || !value.startsWith('/') || /^\/[\\/]/.test(value)) return base;
  const url = new URL(value, location.origin);
  const allowed = [base, ...['index.html', 'sets.html', 'cards.html', 'purchases.html', 'naruto.html'].map(page => base + page)];
  return url.origin === location.origin && allowed.includes(url.pathname)
    ? url.pathname + url.search + url.hash : base;
}

export function scanReturn(path: string) {
  const url = new URL(path, location.origin);
  url.searchParams.set('scan', '1');
  return url.pathname + url.search + url.hash;
}

export function savedCardLink(card: WishCard, hash = '') {
  return route('sets', hash, {lang: card.lang, set: card.set, q: card.query, card: card.cardId,
    ...(card.variant ? {variant: card.variant.id} : {})});
}
