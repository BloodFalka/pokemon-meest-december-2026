import { StrictMode } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { startAccount } from '../account/store';
import { ScanDialog } from '../account/scan/ScanDialog';
import { PhotoViewer } from '../viewer/PhotoViewer';
import { CurrencyProvider } from './currency';
import { applyTheme, readTheme } from './theme';
import '../styles/themes.css';
import '../styles/tailwind.css';
import '../styles/style.css';
import '../styles/pikachu.css';
import '../styles/header.css';
import '../styles/rarity.css';
import '../styles/bottom-nav.css';
import '../styles/collector.css';
import '../styles/card-library.css';
import '../styles/card-filters.css';
import '../styles/collection-scan.css';

export function mount(page: ReactNode) {
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing application root');
  applyTheme(readTheme());
  window.addEventListener('pageshow', event => {
    if (event.persisted) applyTheme(readTheme());
  });
  startAccount();
  createRoot(root).render(<StrictMode><CurrencyProvider><PhotoViewer><ScanDialog>{page}</ScanDialog></PhotoViewer></CurrencyProvider></StrictMode>);
}
