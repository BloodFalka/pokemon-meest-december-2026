import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { route } from './navigation';
import { useNavigationVisibility } from './useNavigationVisibility';

type Destination = 'sets' | 'card-catalog';
const links: {id: Destination; label: string; path: string}[] = [
  {id: 'sets', label: 'Сети', path: 'M4.5 2.75h15l-1.1 3.6v11.3l1.1 3.6h-15l1.1-3.6V6.35l-1.1-3.6Zm1.1 3.6h12.8M5.6 17.65h12.8M8.75 12a3.25 3.25 0 1 0 6.5 0 3.25 3.25 0 0 0-6.5 0Zm0 0h2m2.5 0h2m-3.25-.4v.8'},
  {id: 'card-catalog', label: 'Карти', path: 'M7 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10m-4-3h7a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Zm2-8 2-3 2 3-2 3-2-3Z'},
];

interface Props {
  active?: Destination;
  hash: string;
  language?: string;
}

export function BottomNav({active, hash, language}: Props) {
  const nav = useRef<HTMLElement>(null);
  const pressedWhileCompact = useRef(false);
  const next = useRef<(() => void) | null>(null);
  const [expanding, setExpanding] = useState(false);
  const [pending, setPending] = useState<Destination | null>(null);
  const {hidden, compact, expand} = useNavigationVisibility(active);

  useEffect(() => {
    next.current = null;
    setExpanding(false);
    setPending(null);
  }, [active, hidden]);

  useLayoutEffect(() => {
    const dock = nav.current;
    if (!expanding || !dock || hidden) return;
    let timer = 0;
    let finished = false;
    const firstLink = dock.querySelector('a');
    const finish = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      const move = next.current;
      next.current = null;
      setExpanding(false);
      move?.();
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }

    function onTransitionEnd(event: TransitionEvent) {
      if (event.target === firstLink && event.propertyName === 'min-height') finish();
    }

    const duration = parseFloat(getComputedStyle(dock).getPropertyValue('--nav-motion-duration')) || 320;
    dock.addEventListener('transitionend', onTransitionEnd);
    timer = window.setTimeout(finish, duration + 50);
    return () => {
      finished = true;
      window.clearTimeout(timer);
      dock.removeEventListener('transitionend', onTransitionEnd);
    };
  }, [expanding, hidden, active]);

  function activate(event: MouseEvent<HTMLAnchorElement>, id: Destination, href: string) {
    const shouldWait = compact || expanding || pressedWhileCompact.current;
    pressedWhileCompact.current = false;
    expand();
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

    if (!shouldWait) {
      setPending(id);
      return;
    }
    event.preventDefault();
    next.current = () => {
      setPending(id);
      location.assign(href);
    };
    setExpanding(true);
  }

  const activeIndex = links.findIndex(({id}) => id === (pending ?? active));
  return (
    <>
      <div className="bottom-nav-spacer" aria-hidden="true" />
      <nav ref={nav} className="bottom-nav" aria-label="Розділи" aria-hidden={hidden || undefined}
        data-hidden={hidden} data-compact={compact} inert={hidden}
        onDragStart={event => event.preventDefault()}
        onPointerDownCapture={() => { pressedWhileCompact.current = compact; }}
        onPointerCancel={() => { pressedWhileCompact.current = false; }}
        onFocusCapture={() => { if (!pressedWhileCompact.current) expand(); }}>
        <div className="bottom-nav-links">
          {activeIndex >= 0 && <span className="bottom-nav-selection" aria-hidden="true" style={{transform: 'translateX(' + activeIndex * 100 + '%)'}}>
            <span />
          </span>}
          {links.map(({id, label, path}, index) => {
            const href = id === 'sets' ? route('sets', hash, language ? {lang: language} : {})
              : route('cards', hash);
            return (
              <a className="bottom-nav-link" key={id} href={href} aria-label={label} title={label} data-view={id}
                aria-current={id === active ? 'page' : undefined} data-selected={index === activeIndex}
                tabIndex={hidden ? -1 : undefined} draggable={false} onClick={event => activate(event, id, href)}>
                <span className="bottom-nav-icon">
                  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65"
                    strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
                </span>
              </a>
            );
          })}
        </div>
      </nav>
    </>
  );
}
