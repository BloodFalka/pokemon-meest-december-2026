import { useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';

export function isPlainLinkClick(event: MouseEvent<HTMLAnchorElement>) {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useLocationHash() {
  return useSyncExternalStore(subscribe, () => location.hash);
}

export function route(page: 'purchases' | 'sets' | 'cards' | 'naruto', hash: string, query: Record<string, string> = {}) {
  const params = new URLSearchParams(query).toString();
  return import.meta.env.BASE_URL + (page + '.html') + (params ? '?' + params : '') + hash;
}
