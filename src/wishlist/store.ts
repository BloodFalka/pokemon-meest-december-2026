import { useSyncExternalStore } from 'react';

export interface WishCard {
  key: string;
  lang: 'ja' | 'en' | 'ko' | 'zh-cn' | 'zh-tw';
  set: string;
  label: string;
  query: string;
  thumbnail?: string;
}

const storageKey = 'pokemon-wishlist-v1';
const subscribers = new Set<() => void>();

function readWishlist(): WishCard[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (Array.isArray(list)) return list.filter(item => item && typeof item.key === 'string' && typeof item.set === 'string'
      && ['ja', 'en', 'ko', 'zh-cn', 'zh-tw'].includes(item.lang) && typeof item.label === 'string' && typeof item.query === 'string');
  } catch {
    // The wishlist can still be used in memory when storage is unavailable.
  }
  return [];
}

let wishlist = readWishlist();

function update(next: WishCard[]) {
  wishlist = next;
  for (const notify of subscribers) notify();
}

function refresh(event: StorageEvent) {
  if (event.key === storageKey || event.key === null) update(readWishlist());
}

function subscribe(notify: () => void) {
  if (!subscribers.size) window.addEventListener('storage', refresh);
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
    if (!subscribers.size) window.removeEventListener('storage', refresh);
  };
}

export const useWishlist = () => useSyncExternalStore(subscribe, () => wishlist);
export const useIsWished = (key: string) => useSyncExternalStore(subscribe, () => wishlist.some(card => card.key === key));

export function toggleWish(card: WishCard) {
  const next = wishlist.some(item => item.key === card.key)
    ? wishlist.filter(item => item.key !== card.key) : [card, ...wishlist];
  try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* In-memory state is still available. */ }
  update(next);
}
