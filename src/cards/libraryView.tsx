import { useSyncExternalStore } from 'react';

const storageKey = 'poki-card-layout';
const listeners = new Set<() => void>();
type CardLayout = 'grid' | 'list';

function readLayout(): CardLayout {
  try { return localStorage.getItem(storageKey) === 'list' ? 'list' : 'grid'; }
  catch { return 'grid'; }
}

let layout = readLayout();

function syncLayout(value: CardLayout) {
  if (layout === value) return;
  layout = value;
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key === storageKey || event.key === null) syncLayout(readLayout());
}

function onPageShow(event: PageTransitionEvent) {
  if (event.persisted) syncLayout(readLayout());
}

function subscribe(listener: () => void) {
  if (!listeners.size) {
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onPageShow);
    syncLayout(readLayout());
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', onPageShow);
    }
  };
}

export function useCardLayout() {
  return useSyncExternalStore(subscribe, () => layout);
}

const choices = [
  {value: 'list', label: 'Список', path: 'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12'},
  {value: 'grid', label: 'Великі карти', path: 'M3 5h7v14H3zm11 0h7v14h-7z'},
] as const;

export function CardLayoutPicker() {
  const selected = useCardLayout();
  return <div className="card-layout-picker" role="group" aria-label="Вигляд карт">
    {choices.map(({value, label, path}) => <button key={value} type="button" aria-pressed={selected === value}
      onClick={() => {
        try { localStorage.setItem(storageKey, value); } catch { /* Use the choice for the current page. */ }
        syncLayout(value);
      }}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
      {label}
    </button>)}
  </div>;
}
