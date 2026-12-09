import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import type { View } from '../purchases/catalog';
import { route } from './navigation';
import { useNavigationVisibility } from './useNavigationVisibility';

type Destination = View | 'sets' | 'card-catalog';
const links: {id: Destination; label: string; path: string}[] = [
  {id: 'cards', label: 'Покупки', path: 'M3 8.5 12 4l9 4.5v9L12 22l-9-4.5v-9Zm0 0 9 4.5 9-4.5M12 13v9M7.5 6.25l9 4.5'},
  {id: 'binder', label: 'Альбом', path: 'M12 6C9.5 4.5 7.5 4 3 4v14c4 0 6.5.5 9 2m0-14c2.5-1.5 4.5-2 9-2v14c-4 0-6.5.5-9 2m0-14v14M6 9h3m6 0h3'},
  {id: 'lots', label: 'Лоти Mercari', path: 'M5 8h14l2 12H3L5 8Zm4 0V6a3 3 0 1 1 6 0v2'},
  {id: 'sets', label: 'Сети', path: 'M4 10h6a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1Zm10 0h6a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1ZM4 22h6a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1Zm10 0h6a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1Z'},
  {id: 'card-catalog', label: 'Карти', path: 'M7 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10m-4-3h7a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Zm2-8 2-3 2 3-2 3-2-3Z'},
];

interface Props {
  active: Destination;
  hash: string;
  language?: string;
  onView?: (view: View) => void;
}

export function BottomNav({active, hash, language, onView}: Props) {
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

    const inPage = id !== 'sets' && id !== 'card-catalog' && onView;
    if (!shouldWait && !inPage) {
      setPending(id);
      return;
    }
    event.preventDefault();
    const move = () => {
      setPending(id);
      if (inPage) onView(id);
      else location.assign(href);
    };
    if (shouldWait) {
      next.current = move;
      setExpanding(true);
    } else move();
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
          <span className="bottom-nav-selection" aria-hidden="true" style={{transform: 'translateX(' + activeIndex * 100 + '%)'}}>
            <span />
          </span>
          {links.map(({id, label, path}, index) => {
            const href = id === 'sets' ? route('sets', hash, language ? {lang: language} : {})
              : id === 'card-catalog' ? route('cards', hash)
                : route('purchases', hash, id === 'cards' ? {} : {view: id});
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
