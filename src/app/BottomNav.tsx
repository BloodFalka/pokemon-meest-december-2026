import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { accountLink } from '../account/navigation';
import { useOpenScan } from '../account/scan/ScanDialog';
import { CatalogIcon } from './CatalogIcon';
import { ScannerEmblem } from './ScannerEmblem';
import { isPlainLinkClick, route } from './navigation';
import { useNavigationVisibility } from './useNavigationVisibility';

type Destination = 'sets' | 'card-catalog';
type NavAction = Destination | 'scan';
const links: {id: NavAction; label: string}[] = [
  {id: 'card-catalog', label: 'Карти'},
  {id: 'scan', label: 'Сканувати карти з ШІ'},
  {id: 'sets', label: 'Сети'},
];

interface Props {
  catalog?: 'pokemon' | 'naruto';
  inlineScan?: boolean;
  active?: Destination;
  hash: string;
  language?: string;
  atSetIndex?: boolean;
  action?: ReactNode;
}

export function BottomNav({active, hash, language, atSetIndex, action, catalog = 'pokemon', inlineScan = true}: Props) {
  const nav = useRef<HTMLElement>(null);
  const openScan = useOpenScan();
  const pressedWhileCompact = useRef(false);
  const next = useRef<(() => void) | null>(null);
  const [expanding, setExpanding] = useState(false);
  const [pending, setPending] = useState<NavAction | null>(null);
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

  function activate(event: MouseEvent<HTMLAnchorElement>, id: NavAction, href: string) {
    const shouldWait = compact || expanding || pressedWhileCompact.current;
    pressedWhileCompact.current = false;
    expand();
    if (!isPlainLinkClick(event)) return;
    if (id === 'sets' && atSetIndex) {
      event.preventDefault();
      next.current = null;
      setExpanding(false);
      return;
    }
    if (id === 'scan' && inlineScan && openScan()) {
      event.preventDefault();
      return;
    }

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

  const selected = pending ?? active;
  return (
    <>
      <div className="bottom-nav-spacer" aria-hidden="true" />
      <nav ref={nav} className="bottom-nav" aria-label="Розділи" aria-hidden={hidden || undefined}
        data-hidden={hidden} data-compact={compact} data-with-action={Boolean(action) || undefined} inert={hidden}
        onDragStart={event => event.preventDefault()}
        onPointerDownCapture={() => { pressedWhileCompact.current = compact; }}
        onPointerCancel={() => { pressedWhileCompact.current = false; }}
        onFocusCapture={() => { if (!pressedWhileCompact.current) expand(); }}>
        <div className="bottom-nav-links">
          {selected && <span className="bottom-nav-selection" aria-hidden="true" data-view={selected}>
            <span />
          </span>}
          {links.map(({id, label}) => {
            const href = catalog === 'naruto'
              ? route('naruto', '', id === 'scan' ? {scan: '1'} : id === 'sets' ? {tab: 'sets'} : {})
              : id === 'scan' ? accountLink('scan')
                : id === 'sets' ? route('sets', hash, language ? {lang: language} : {})
                : route('cards', hash);
            return (
              <a className="bottom-nav-link" key={id} href={href} aria-label={label} title={label} data-view={id}
                aria-current={id === active ? 'page' : undefined} data-selected={id === selected}
                tabIndex={hidden ? -1 : undefined} draggable={false} onClick={event => activate(event, id, href)}>
                {id === 'scan'
                  ? <ScannerEmblem />
                  : <span className="bottom-nav-icon">
                    <CatalogIcon page={id === 'sets' ? 'sets' : 'cards'} />
                  </span>}
              </a>
            );
          })}
        </div>
        {action && <div className="bottom-nav-action">{action}</div>}
      </nav>
    </>
  );
}
