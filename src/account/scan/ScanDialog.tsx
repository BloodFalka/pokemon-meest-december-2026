import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useAccount } from '../store';
const CollectionScanner = lazy(() => import('./CollectionScanner').then(module => ({default: module.CollectionScanner})));

const NarutoScanner = lazy(() => import('../../naruto/NarutoScanner').then(module => ({default: module.NarutoScanner})));

const OpenScan = createContext<() => boolean>(() => false);

export const useOpenScan = () => useContext(OpenScan);

export function ScanDialog({children, catalog = 'pokemon'}: {children: ReactNode; catalog?: 'pokemon' | 'naruto'}) {
  const Scanner = catalog === 'naruto' ? NarutoScanner : CollectionScanner;
  const {status} = useAccount();
  const dialog = useRef<HTMLDialogElement>(null);
  const requested = useRef(new URLSearchParams(location.search).get('scan') === '1');
  const [showing, setShowing] = useState(false);
  const [opened, setOpened] = useState(false);

  const open = useCallback(() => {
    if (status !== 'ready') return false;
    setOpened(true);
    setShowing(true);
    return true;
  }, [status]);

  useEffect(() => {
    if (status !== 'ready' || !requested.current) return;
    requested.current = false;
    const url = new URL(location.href);
    url.searchParams.delete('scan');
    history.replaceState(history.state, '', url);
    open();
  }, [status, open]);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (showing && status === 'ready') {
      if (!element.open) element.showModal();
    } else if (element.open) element.close();
  }, [showing, status]);

  return <OpenScan.Provider value={open}>
    {children}
    <dialog ref={dialog} className="scan-dialog" aria-labelledby="collection-scan-title"
      onClose={() => setShowing(false)}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const {left, right, top, bottom} = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) event.currentTarget.close();
      }}>
      {opened && status === 'ready' && <Suspense fallback={
        <section className="collection-scanner">
          <header className="scan-header">
            <h2 id="collection-scan-title">Додати з фото</h2>
            <button type="button" className="scan-close" aria-label="Закрити сканер" onClick={() => dialog.current?.close()}>×</button>
          </header>
          <p className="scan-working" role="status">Відкриваємо сканер…</p>
        </section>
      }><Scanner onClose={() => dialog.current?.close()} /></Suspense>}
    </dialog>
  </OpenScan.Provider>;
}
