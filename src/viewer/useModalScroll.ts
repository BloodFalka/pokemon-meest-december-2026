import { useCallback, useLayoutEffect, useRef } from 'react';

export function useModalScroll() {
  const position = useRef<{x: number; y: number} | null>(null);

  const unlock = useCallback(() => {
    const current = position.current;
    if (!current) return;
    const root = document.documentElement;
    root.classList.remove('modal-open');
    root.style.removeProperty('--modal-top');
    root.style.removeProperty('--modal-gutter');
    window.scrollTo({left: current.x, top: current.y, behavior: 'instant'});
    position.current = null;
  }, []);

  const sync = useCallback(() => {
    const isOpen = Boolean(document.querySelector('dialog[open]'));
    if (!isOpen) {
      unlock();
    } else if (!position.current) {
      const root = document.documentElement;
      position.current = {x: window.scrollX, y: window.scrollY};
      root.style.setProperty('--modal-top', -position.current.y + 'px');
      if (!CSS.supports('scrollbar-gutter', 'stable')) {
        root.style.setProperty('--modal-gutter', window.innerWidth - root.clientWidth + 'px');
      }
      root.classList.add('modal-open');
    }
  }, [unlock]);

  useLayoutEffect(() => {
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {subtree: true, attributeFilter: ['open']});
    return () => { observer.disconnect(); unlock(); };
  }, [sync, unlock]);

  return sync;
}
