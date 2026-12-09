import { StrictMode } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { PhotoViewer } from '../viewer/PhotoViewer';
import '../styles/style.css';
import '../styles/pikachu.css';
import '../styles/bottom-nav.css';

export function mount(page: ReactNode) {
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing application root');
  createRoot(root).render(<StrictMode><PhotoViewer>{page}</PhotoViewer></StrictMode>);
}
