import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useLocationHash() {
  return useSyncExternalStore(subscribe, () => location.hash);
}

export function route(page: 'purchases' | 'sets' | 'cards', hash: string, query: Record<string, string> = {}) {
  const params = new URLSearchParams(query).toString();
  return import.meta.env.BASE_URL + (page + '.html') + (params ? '?' + params : '') + hash;
}
