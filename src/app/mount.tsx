import { StrictMode } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { startAccount } from '../account/store';
import { PhotoViewer } from '../viewer/PhotoViewer';
import { CurrencyProvider } from './currency';
import { applyTheme, readTheme } from './theme';
import '../styles/themes.css';
import '../styles/tailwind.css';
import '../styles/style.css';
import '../styles/pikachu.css';
import '../styles/rarity.css';
import '../styles/bottom-nav.css';
import '../styles/collector.css';

export function mount(page: ReactNode) {
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing application root');
  applyTheme(readTheme());
  window.addEventListener('pageshow', event => {
    if (event.persisted) applyTheme(readTheme());
  });
  startAccount();
  createRoot(root).render(<StrictMode><CurrencyProvider><PhotoViewer>{page}</PhotoViewer></CurrencyProvider></StrictMode>);
}
