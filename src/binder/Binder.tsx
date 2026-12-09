import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { cardPhotos } from '../data/card-photos';
import { photoKey, publicAsset } from '../data/format';
import type { CardIdentity } from '../data/models';
import type { VisibleLot } from '../purchases/catalog';
import { PhotoTrigger } from '../viewer/PhotoTrigger';
import { binderCatalog, covers, pocketCounts, setLabel, sheetSize } from './catalog';
import type { CoverColor, PocketCounts } from './catalog';
import { useCoverFlight, useMediaQuery, usePageTurn } from './useBinderMotion';
import type { CoverFlight, Turn } from './useBinderMotion';

const saveKey = 'pokemon-binder-cover';

function savedCover(): CoverColor {
  try {
    const color = localStorage.getItem(saveKey);
    if (color && Object.hasOwn(covers, color)) return color as CoverColor;
  } catch {
    // A disabled store only prevents saving the selected cover.
  }
  return 'yellow';
}

function Pocket({card, entries, eager}: {card?: CardIdentity; entries: PocketCounts; eager?: boolean}) {
  if (!card) return <li className="binder-pocket binder-spare" />;
  const key = photoKey(card);
  const contents = entries.get(key);
  const printedNumber = card.number ?? 'Енергія';
  const label = [card.name, card.number].filter(Boolean).join(' ');
  const photo = cardPhotos[key];

  if (contents) {
    return (
      <li className="binder-pocket" data-number={printedNumber} title={label}>
        {photo ? <PhotoTrigger photo={photo} label={'Зображення карти ' + label} className="binder-card card-art" eager={eager} />
          : <span className="binder-no-photo">{card.name}</span>}
        {contents.qty > 1 && <span className="binder-copies">×{contents.qty}</span>}
        {contents.pending > 0 && <span className="binder-pending" title="Є копії, що очікують викупу" aria-label="Є копії, що очікують викупу" />}
        <span className="binder-number">{printedNumber}</span>
      </li>
    );
  }

  const filtered = binderCatalog.unique.has(key);
  const description = [label, filtered ? 'Поза фільтром' : 'Бракує в колекції'].filter(Boolean).join(' · ');
  return (
    <li className={'binder-pocket ' + (filtered ? 'binder-filtered' : 'binder-missing')}
      data-number={printedNumber} title={description} aria-label={description}>
      <span className="binder-pocket-mark">{filtered ? '—' : '+'}</span>
      <span className="binder-number">{printedNumber}</span>
    </li>
  );
}

interface SheetProps {
  index: number;
  side: 'left' | 'right' | 'single';
  slots: CardIdentity[];
  entries: PocketCounts;
  pages: number;
  leafFace?: 'front' | 'back';
}

function Sheet({index, side, slots, entries, pages, leafFace}: SheetProps) {
  const className = 'binder-sheet binder-sheet-' + side + (leafFace ? ' binder-leaf-' + leafFace : '');
  if (index >= pages) return <section className={className + ' binder-endpaper'} aria-hidden="true" />;
  return (
    <section className={className} data-page={index + 1} aria-label={'Сторінка ' + (index + 1)}>
      <ol className="binder-grid">
        {Array.from({length: sheetSize}, (_, pocket) => {
          const card = slots[index * sheetSize + pocket];
          return <Pocket key={card ? photoKey(card) : pocket} card={card} entries={entries} eager={!!leafFace} />;
        })}
      </ol>
      <span className="binder-folio">{index + 1}</span>
    </section>
  );
}

interface Props {
  visible: boolean;
  lots: Map<string, VisibleLot>;
  query: string;
}

export function Binder({visible, lots, query}: Props) {
  const [set, setSet] = useState(binderCatalog.ids[0]);
  const [page, setPage] = useState(0);
  const [opened, setOpened] = useState(false);
  const [color, setColor] = useState(savedCover);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [flight, setFlight] = useState<CoverFlight | null>(null);

  const stage = useRef<HTMLDivElement>(null);
  const leaf = useRef<HTMLDivElement>(null);
  const flyingCover = useRef<HTMLImageElement>(null);
  const cover = useRef<HTMLButtonElement>(null);
  const coverImage = useRef<HTMLImageElement>(null);
  const pageSelect = useRef<HTMLSelectElement>(null);
  const moveFocus = useRef(false);
  const previousQuery = useRef('');
  const swipe = useRef<{id: number; x: number; y: number} | null>(null);
  const ignoreTap = useRef(false);

  const wide = useMediaQuery('(min-width: 870px)');
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const span = wide ? 2 : 1;
  const slots = binderCatalog.sets.get(set) ?? [];
  const pages = Math.max(1, Math.ceil(slots.length / sheetSize));
  const current = Math.floor(Math.min(page, pages - 1) / span) * span;
  const entries = useMemo(() => pocketCounts(lots.values(), query), [lots, query]);
  const filled = slots.filter(card => entries.has(photoKey(card))).length;
  const [label, tone, trim] = covers[color];
  const src = publicAsset('./photos/binder/151-' + color + '.webp');

  usePageTurn(leaf, turn, setTurn);
  useCoverFlight(flyingCover, flight, setFlight);
  useLayoutEffect(() => {
    setPage(index => Math.floor(index / span) * span);
    setTurn(null);
  }, [span, reduced]);
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (opened ? pageSelect.current : cover.current)?.focus({preventScroll: true});
  }, [opened]);
  useLayoutEffect(() => {
    if (!visible || previousQuery.current === query) return;
    previousQuery.current = query;
    if (!query) return;
    const first = slots.findIndex(card => entries.has(photoKey(card)));
    if (first >= 0) {
      setTurn(null);
      setPage(Math.floor(first / (sheetSize * span)) * span);
      setOpened(true);
    }
  }, [visible, query, slots, entries, span]);

  function changePage(index: number, select?: HTMLSelectElement) {
    const target = Math.floor(Math.max(0, Math.min(index, pages - 1)) / span) * span;
    if (target === current || turn || !opened) {
      if (select) select.value = String(current);
      return;
    }
    if (!reduced) setTurn({from: current, to: target, dual: wide, forward: target > current});
    setPage(target);
  }

  function openBook(open: boolean) {
    if (opened === open) return;
    if (open && !reduced && coverImage.current && stage.current) {
      const bounds = coverImage.current.getBoundingClientRect();
      const from = stage.current.getBoundingClientRect();
      if (bounds.width) setFlight({left: bounds.left - from.left, top: bounds.top - from.top, width: bounds.width, height: bounds.height, src});
    } else setFlight(null);
    setTurn(null);
    moveFocus.current = true;
    setOpened(open);
  }

  function endSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = swipe.current;
    if (start?.id !== event.pointerId) return;
    swipe.current = null;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    ignoreTap.current = Math.hypot(dx, dy) > 12;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    if (opened) changePage(current + (dx < 0 ? span : -span));
    else if (dx < 0) openBook(true);
  }

  const left = wide && turn?.forward ? turn.from : current;
  const right = wide && turn && !turn.forward ? turn.from + 1 : current + 1;
  const sheetProps = {slots, entries, pages};
  return (
    <section id="binder" className="binder" aria-labelledby="binder-title" hidden={!visible}
      style={{'--binder-tone': tone, '--binder-trim': trim} as CSSProperties}
      onKeyDown={event => {
        if (!opened || (event.target instanceof Element && event.target.closest('select'))
          || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        changePage(current + (event.key === 'ArrowLeft' ? -span : span));
      }}>
      <div className="binder-heading">
        <div>
          <h2 id="binder-title">Альбом</h2>
          <p id="binder-progress" className="binder-progress" role="status">{filled} / {slots.length} заповнено</p>
        </div>
        <label className="binder-set-label" htmlFor="binder-set">
          <span>Сет</span>
          <select id="binder-set" value={set} onChange={event => {
            setTurn(null); setSet(event.currentTarget.value); setPage(0);
          }}>
            {binderCatalog.ids.map(id => <option key={id} value={id}>{setLabel(id)}</option>)}
          </select>
        </label>
      </div>
      <details className="binder-settings">
        <summary>Налаштування альбому <span id="binder-cover-name">{label}</span></summary>
        <div className="binder-settings-body">
          <div className="binder-swatches" role="group" aria-label="Колір обкладинки">
            {(Object.keys(covers) as CoverColor[]).map(key => {
              const [name, main, edge] = covers[key];
              const swatch = key === 'rainbow'
                ? 'conic-gradient(#f7b7c4,#ecdc7f,#83cfb2,#8aabe0,#f7b7c4)'
                : 'linear-gradient(125deg,' + main + ' 69%,' + edge + ' 70%)';
              return <button key={key} type="button" className="binder-swatch" value={key} title={name}
                aria-label={name + ' обкладинка'} aria-pressed={key === color} style={{'--swatch': swatch} as CSSProperties}
                onClick={() => { setColor(key); try { localStorage.setItem(saveKey, key); } catch {} }} />;
            })}
          </div>
          <a href="https://sanseking.com/collections/pokemon-151-series-binder" target="_blank" rel="noopener noreferrer">Обкладинки Sanseking 151</a>
        </div>
      </details>
      <div className="binder-nav" hidden={!opened}>
        <button id="binder-prev" type="button" aria-label="Попередня сторінка" disabled={current === 0} onClick={() => changePage(current - span)}>‹</button>
        <label className="binder-page-label">
          <span className="visually-hidden">Перейти до сторінки</span>
          <select id="binder-page" ref={pageSelect} value={current} onChange={event => changePage(Number(event.currentTarget.value), event.currentTarget)}>
            {Array.from({length: Math.ceil(pages / span)}, (_, i) => {
              const start = i * span;
              const end = Math.min(pages, start + span);
              return <option key={start} value={start}>Стор. {start + 1 === end ? end : (start + 1) + '–' + end} / {pages}</option>;
            })}
          </select>
        </label>
        <button id="binder-next" type="button" aria-label="Наступна сторінка" disabled={current + span >= pages} onClick={() => changePage(current + span)}>›</button>
        <button id="binder-close" type="button" onClick={() => openBook(false)}>Обкладинка</button>
      </div>
      <div ref={stage} className="binder-stage" data-open={opened}
        onPointerDown={event => {
          if (!event.isPrimary) { swipe.current = null; return; }
          ignoreTap.current = false;
          swipe.current = event.pointerType === 'touch' ? {id: event.pointerId, x: event.clientX, y: event.clientY} : null;
        }}
        onPointerUp={endSwipe} onPointerCancel={() => { swipe.current = null; }}
        onClickCapture={event => {
          if (ignoreTap.current && event.detail) { event.preventDefault(); event.stopPropagation(); }
        }}>
        <div className="binder-pages" aria-label="Кишеньки альбому" data-dual={wide} inert={!opened || !!turn}>
          <Sheet {...sheetProps} index={left} side={wide ? 'left' : 'single'} />
          {wide && <Sheet {...sheetProps} index={right} side="right" />}
          {turn && turn.dual === wide && <div ref={leaf} className="binder-leaf" data-direction={turn.forward ? 'next' : 'prev'} aria-hidden="true" inert>
            <Sheet {...sheetProps} index={turn.from + (wide && turn.forward ? 1 : 0)}
              side={wide ? (turn.forward ? 'right' : 'left') : 'single'} leafFace="front" />
            {wide ? <Sheet {...sheetProps} index={turn.to + (turn.forward ? 0 : 1)}
              side={turn.forward ? 'left' : 'right'} leafFace="back" /> : <div className="binder-sheet binder-leaf-back" />}
          </div>}
        </div>
        <button type="button" ref={cover} className="binder-cover" hidden={opened} onClick={() => openBook(true)}>
          <img ref={coverImage} src={src} alt="" width="500" height="650" />
          <span>Відкрити альбом</span>
        </button>
        {flight && <div className="binder-cover-flight" aria-hidden="true">
          <img ref={flyingCover} src={flight.src} alt="" style={{left: flight.left, top: flight.top, width: flight.width, height: flight.height}} />
        </div>}
      </div>
      <div className="binder-legend" hidden={!opened}>
        <span className="binder-legend-missing">Бракує в колекції</span>
        <span className="binder-legend-filtered">Поза фільтром</span>
        <span className="binder-legend-pending">Очікує викупу</span>
      </div>
    </section>
  );
}
