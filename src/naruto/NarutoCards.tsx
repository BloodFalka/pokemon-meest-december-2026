import { useCallback, useEffect, useRef, useState } from 'react';
import { loadNarutoCards, loadNarutoImages, saveNarutoQuantity } from '../account/store';
import { useLoadMoreOnScroll } from '../app/useInfiniteWindow';
import { finishName } from './catalog';
import type { NarutoCard } from './catalog';

type Side = 'front' | 'back';
const cardTitle = (card: NarutoCard) => card.characters.join(' · ') || card.code;

function CardImage({card, side, eager = false}: {card: NarutoCard; side: Side; eager?: boolean}) {
  const initial = card[side];
  const [source, setSource] = useState(initial);
  const renewed = useRef(false);
  async function renew() {
    setSource(null);
    if (renewed.current || !source) return;
    renewed.current = true;
    const expires = Number(new URL(source).searchParams.get('expires'));
    if (expires * 1000 <= Date.now()) {
      const links = await loadNarutoImages(card.id).catch(() => null);
      setSource(links?.[side] ?? null);
    }
  }
  return source ? <img src={source} alt={side === 'front' ? cardTitle(card) : 'Зворот карти ' + card.code}
    loading={eager ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer" onError={() => void renew()} />
    : <span className="naruto-image-placeholder">{initial ? 'Фото недоступне' : 'Без фото'}</span>;
}

function Copies({card, busy, change}: {card: NarutoCard; busy: boolean; change: (delta: -1 | 1) => void}) {
  return <div className="naruto-copies" aria-busy={busy}>
    <button type="button" aria-label={'Прибрати копію · ' + card.code}
      disabled={busy || !card.quantity} onClick={() => change(-1)}>−</button>
    <output aria-label="Копій">{card.quantity}</output>
    <button type="button" aria-label={'Додати копію · ' + card.code}
      disabled={busy || card.quantity >= 999} onClick={() => change(1)}>+</button>
  </div>;
}

function CardDialog({card, busy, change, close}: {
  card: NarutoCard; busy: boolean; change: (delta: -1 | 1) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [side, setSide] = useState<Side>(card.front || !card.back ? 'front' : 'back');
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return <dialog ref={dialog} className="naruto-dialog" aria-labelledby="naruto-card-title" onClose={close}>
    <header>
      <div><h2 id="naruto-card-title">{cardTitle(card)}</h2><p>{card.code} · {card.releaseCode}</p></div>
      <button aria-label="Закрити" onClick={() => dialog.current?.close()}>×</button>
    </header>
    <div className="naruto-dialog-image"><CardImage key={side} side={side} card={card} eager /></div>
    {card.front && card.back && <div className="naruto-sides" aria-label="Бік карти">
      <button aria-pressed={side === 'front'} onClick={() => setSide('front')}>Лице</button>
      <button aria-pressed={side === 'back'} onClick={() => setSide('back')}>Зворот</button>
    </div>}
    <div className="naruto-dialog-controls">
      <span>{card.rarity} · {finishName(card.finish)}</span>
      <Copies card={card} busy={busy} change={change} />
    </div>
  </dialog>;
}

export function NarutoCards({release, view, query, onQuantityChange}: {
  release: string; view: 'all' | 'missing' | 'owned'; query: string; onQuantityChange: () => void;
}) {
  const [cards, setCards] = useState<NarutoCard[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [updateError, setUpdateError] = useState('');
  const [opened, setOpened] = useState('');
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const pending = useRef<AbortController | null>(null);
  const quantities = useRef(new Set<string>());
  const load = useCallback((after: string | null) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const filters = new URLSearchParams({view, ...(query && {q: query}), ...(release && {set: release}), ...(after && {after})});
    setLoading(true);
    setLoadError(false);
    void loadNarutoCards(filters, controller.signal).then(page => {
      if (controller.signal.aborted) return;
      setCards(current => after ? [...current, ...page.cards] : page.cards);
      setNext(page.next);
    }, () => {
      if (!controller.signal.aborted) setLoadError(true);
    }).finally(() => {
      if (pending.current === controller) {
        pending.current = null;
        setLoading(false);
      }
    });
  }, [query, release, view]);

  useEffect(() => {
    load(null);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [load]);

  const loadMore = useCallback(() => load(next), [load, next]);
  const marker = useLoadMoreOnScroll(Boolean(next) && !loading && !loadError && !opened, loadMore);
  const selected = cards.find(card => card.id === opened);
  const visible = cards.filter(card => view === 'all' || (view === 'owned' ? card.quantity > 0 : card.quantity === 0));

  async function change(card: NarutoCard, delta: -1 | 1) {
    if (quantities.current.has(card.id)) return;
    quantities.current.add(card.id);
    setBusy(new Set(quantities.current));
    setUpdateError('');
    try {
      const result = await saveNarutoQuantity(card.id, card.quantity, card.quantity + delta);
      setCards(current => current.map(row => row.id === card.id ? {...row, quantity: result.quantity} : row));
      if (result.conflict) setUpdateError('Кількість уже змінилась. Показую актуальне значення.');
      onQuantityChange();
    } catch {
      setUpdateError('Не вдалося підтвердити зміну. Спробуй ще раз.');
    } finally {
      quantities.current.delete(card.id);
      setBusy(new Set(quantities.current));
    }
  }
  return <section aria-label="Карти Naruto" aria-busy={loading}>
    {updateError && <p className="naruto-message" role="alert">{updateError}</p>}
    {visible.length > 0 && <ul className="naruto-card-grid">
      {visible.map(card => <li className="naruto-card" key={card.id} data-owned={card.quantity > 0}>
        <button type="button" className="naruto-card-open" aria-haspopup="dialog" onClick={() => setOpened(card.id)}>
          <span className="naruto-art"><CardImage side={card.front || !card.back ? 'front' : 'back'} card={card} /></span>
          <span className="naruto-card-info">
            <strong>{cardTitle(card)}</strong>
            <span className="naruto-code">{card.code}</span>
            <span className="naruto-tags"><span>{card.rarity}</span><span>{finishName(card.finish)}</span></span>
          </span>
        </button>
        <Copies card={card} busy={busy.has(card.id)} change={delta => void change(card, delta)} />
      </li>)}
    </ul>}
    {!loading && !loadError && !visible.length && !next && <p className="naruto-message">
      {view === 'owned' && !query && !release ? 'У колекції Naruto ще немає карт. Додай копії в розділі «Карти».' : 'За цими фільтрами карт немає.'}
    </p>}
    {loading && <p className="naruto-loading" role="status">Завантажую карти…</p>}
    {loadError && <p className="naruto-loading" role="status">Не вдалося завантажити карти.</p>}
    {(next || loadError) && <button ref={marker} className="naruto-more" disabled={loading}
      onClick={loadMore}>{loadError ? 'Спробувати ще' : 'Показати ще'}</button>}
    {selected && <CardDialog key={selected.id} card={selected} busy={busy.has(selected.id)}
      change={delta => void change(selected, delta)} close={() => setOpened('')} />}
  </section>;
}
