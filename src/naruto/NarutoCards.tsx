import { useCallback, useEffect, useRef, useState } from 'react';
import { loadNarutoCards, loadNarutoImages, saveNarutoFavorite, saveNarutoQuantity } from '../account/store';
import { CardLayoutPicker, useCardLayout } from '../cards/libraryView';
import { useLoadMoreOnScroll } from '../app/useInfiniteWindow';
import { orientCardScan } from '../viewer/cardScan';
import { Heart } from '../wishlist/WishButton';
import { useOpenPhoto } from '../viewer/PhotoViewer';
import { NarutoRarityBadge } from './NarutoRarities';
import { finishName } from './catalog';
import type { NarutoCard } from './catalog';

type Side = 'front' | 'back';
const cardTitle = (card: NarutoCard) => card.characters.join(' · ') || card.code;

function needsNewLink(url: string | null) {
  return !!url && Number(new URL(url).searchParams.get('expires')) * 1000 <= Date.now() + 30_000;
}

function CardImage({card, side}: {card: NarutoCard; side: Side}) {
  const initial = card[side];
  const [source, setSource] = useState(initial);
  const renewed = useRef(false);
  async function renew() {
    setSource(null);
    if (renewed.current || !source) return;
    renewed.current = true;
    if (needsNewLink(source)) {
      const links = await loadNarutoImages(card.id).catch(() => null);
      setSource(links?.[side] ?? null);
    }
  }
  return source ? <img src={source} alt="" data-photo-preview loading="lazy" decoding="async"
    referrerPolicy="no-referrer" onLoad={event => orientCardScan(event.currentTarget)} onError={() => void renew()} />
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

function Favorite({card, busy, toggle, label = false}: {
  card: NarutoCard; busy: boolean; toggle: () => void; label?: boolean;
}) {
  const action = card.favorite ? 'Прибрати з обраного' : 'Додати в обране';
  return <button type="button" className="wish-button naruto-favorite" aria-label={action + ' · ' + card.code}
    title={action} aria-pressed={card.favorite} disabled={busy} onClick={toggle}>
    <Heart filled={card.favorite} />
    {label && <span>{card.favorite ? 'В обраному' : 'В обране'}</span>}
  </button>;
}

type CopyResult = {quantity: number; conflict?: boolean};
type CopyChange = (card: NarutoCard, delta: -1 | 1) => Promise<CopyResult | undefined>;
type FavoriteChange = (card: NarutoCard) => Promise<boolean | undefined>;
const favoriteFailed = 'Не вдалося зберегти обране. Спробуй ще раз.';
const copyConflict = 'Кількість уже змінилась. Показую актуальне значення.';
const copyFailed = 'Не вдалося підтвердити зміну. Спробуй ще раз.';

function CardViewerToolbar({card, change, toggle}: {card: NarutoCard; change: CopyChange; toggle: FavoriteChange}) {
  const [quantity, setQuantity] = useState(card.quantity);
  const [favorite, setFavorite] = useState(card.favorite);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function update(delta: -1 | 1) {
    setBusy(true);
    setError('');
    try {
      const result = await change({...card, quantity}, delta);
      if (result) {
        setQuantity(result.quantity);
        if (result.conflict) setError(copyConflict);
      } else setError(copyFailed);
    } finally {
      setBusy(false);
    }
  }
  async function updateFavorite() {
    setBusy(true);
    setError('');
    try {
      const result = await toggle({...card, favorite});
      if (result === undefined) setError(favoriteFailed);
      else setFavorite(result);
    } finally {
      setBusy(false);
    }
  }
  return <div className="naruto-viewer-controls">
    <div>
      <span>{card.releaseCode} · {finishName(card.finish)}</span>
      <Copies card={{...card, quantity}} busy={busy} change={delta => void update(delta)} />
      <Favorite card={{...card, favorite}} label busy={busy} toggle={() => void updateFavorite()} />
    </div>
    {error && <small role="alert">{error}</small>}
  </div>;
}

function CardDialog({card, busy, change, toggle, close}: {
  card: NarutoCard; busy: boolean; change: (delta: -1 | 1) => void; toggle: () => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return <dialog ref={dialog} className="naruto-dialog" aria-labelledby="naruto-card-title" onClose={close}>
    <header>
      <div><h2 id="naruto-card-title">{cardTitle(card)}</h2><p>{card.code} · {card.releaseCode}</p></div>
      <button aria-label="Закрити" onClick={() => dialog.current?.close()}>×</button>
    </header>
    <p className="naruto-no-scan">Для цієї карти скан ще не додано.</p>
    <div className="naruto-dialog-controls">
      <span><NarutoRarityBadge code={card.rarity} />{card.finish !== 'STD' && ' · ' + finishName(card.finish)}</span>
      <Copies card={card} busy={busy} change={change} />
      <Favorite card={card} busy={busy} toggle={toggle} />
    </div>
  </dialog>;
}

export function NarutoCards({release = '', view, query = '', rarity = '', finish = '', back = '', onPersonalChange}: {
  release?: string; view: 'all' | 'missing' | 'owned' | 'favorites'; query?: string; rarity?: string; finish?: string; back?: string; onPersonalChange: () => void;
}) {
  const [cards, setCards] = useState<NarutoCard[]>([]);
  const layout = useCardLayout();
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [updateError, setUpdateError] = useState('');
  const [opened, setOpened] = useState('');
  const [opening, setOpening] = useState('');
  const openPhoto = useOpenPhoto();
  const photoAttempt = useRef(0);
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const pending = useRef<AbortController | null>(null);
  const changes = useRef(new Set<string>());
  const load = useCallback((after: string | null) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const filters = new URLSearchParams({view, ...(query && {q: query}), ...(release && {set: release}), ...(rarity && {rarity}), ...(finish && {finish}), ...(back && {back}), ...(after && {after})});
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
  }, [query, release, view, rarity, finish, back]);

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
  const visible = cards.filter(card => view === 'all' || (view === 'favorites' ? card.favorite : view === 'owned' ? card.quantity > 0 : card.quantity === 0));

  async function openCard(card: NarutoCard, thumbnail: HTMLButtonElement, input: 'pointer' | 'keyboard') {
    const attempt = ++photoAttempt.current;
    setOpening('');
    if (!card.front && !card.back) {
      setOpened(card.id);
      return;
    }
    let links = card;
    setUpdateError('');
    if (needsNewLink(card.front) || needsNewLink(card.back)) {
      setOpening(card.id);
      const refreshed = await loadNarutoImages(card.id).catch(() => undefined);
      if (attempt !== photoAttempt.current || !thumbnail.isConnected) return;
      setOpening('');
      if (!refreshed?.front && !refreshed?.back) {
        setUpdateError('Не вдалося відкрити скан. Спробуй ще раз.');
        return;
      }
      links = {...card, ...refreshed};
    }
    const url = links.front ?? links.back;
    if (!url) return;
    const name = cardTitle(card);
    openPhoto({
      label: name === card.code ? name : name + ' · ' + card.code,
      rarity: card.rarity,
      photos: [{url}],
      card: !!links.front,
      back: links.back,
      showFlipControl: true,
      thumbnail,
      input,
      toolbar: <CardViewerToolbar card={card} change={change} toggle={toggleFavorite} />,
    });
  }

  async function change(card: NarutoCard, delta: -1 | 1): Promise<CopyResult | undefined> {
    if (changes.current.has(card.id)) return;
    changes.current.add(card.id);
    setBusy(new Set(changes.current));
    setUpdateError('');
    try {
      const result = await saveNarutoQuantity(card.id, card.quantity, card.quantity + delta);
      setCards(current => current.map(row => row.id === card.id ? {...row, quantity: result.quantity} : row));
      if (result.conflict) setUpdateError(copyConflict);
      onPersonalChange();
      return result;
    } catch {
      setUpdateError(copyFailed);
    } finally {
      changes.current.delete(card.id);
      setBusy(new Set(changes.current));
    }
  }
  async function toggleFavorite(card: NarutoCard): Promise<boolean | undefined> {
    if (changes.current.has(card.id)) return;
    changes.current.add(card.id);
    setBusy(new Set(changes.current));
    setUpdateError('');
    try {
      const {favorite} = await saveNarutoFavorite(card.id, !card.favorite);
      setCards(current => current.map(row => row.id === card.id ? {...row, favorite} : row));
      onPersonalChange();
      return favorite;
    } catch {
      setUpdateError(favoriteFailed);
    } finally {
      changes.current.delete(card.id);
      setBusy(new Set(changes.current));
    }
  }

  return <section aria-label="Карти Naruto" aria-busy={loading}>
    {updateError && <p className="naruto-message" role="alert">{updateError}</p>}
    {(visible.length > 0 || loading) && <div className="naruto-layout"><CardLayoutPicker /></div>}
    {visible.length > 0 && <ul className="naruto-card-grid" data-layout={layout}>
      {visible.map(card => <li className="naruto-card" key={card.id} data-owned={card.quantity > 0}>
        <button type="button" className="naruto-card-open" aria-haspopup="dialog" aria-busy={opening === card.id}
          aria-label={(card.front ? 'Відкрити 3D-перегляд · ' : 'Відкрити карту · ') + card.code}
          onClick={event => void openCard(card, event.currentTarget, event.detail ? 'pointer' : 'keyboard')}>
          <span className="naruto-art"><CardImage side={card.front || !card.back ? 'front' : 'back'} card={card} /></span>
          <span className="naruto-card-info">
            <strong>{cardTitle(card)}</strong>
            <span className="naruto-code">{card.code}</span>
            <span className="naruto-tags"><NarutoRarityBadge code={card.rarity} />
              {card.finish !== 'STD' && <span>{finishName(card.finish)}</span>}
              {card.back && <span>Є скан звороту</span>}</span>
          </span>
        </button>
        <div className="naruto-card-actions">
          <Copies card={card} busy={busy.has(card.id)} change={delta => void change(card, delta)} />
          <Favorite card={card} busy={busy.has(card.id)} toggle={() => void toggleFavorite(card)} />
        </div>
      </li>)}
    </ul>}
    {!loading && !loadError && !visible.length && !next && <p className="naruto-message">
      {view === 'owned' && !query && !release ? 'У колекції Naruto ще немає карт. Додай копії в розділі «Карти».'
        : view === 'favorites' && !query && !release ? 'В обраному Naruto ще немає карт. Натисни на серце біля карти, яку хочеш зберегти.'
          : 'За цими фільтрами карт немає.'}
    </p>}
    {loading && <p className="naruto-loading" role="status">Завантажую карти…</p>}
    {loadError && <p className="naruto-loading" role="status">Не вдалося завантажити карти.</p>}
    {(next || loadError) && <button ref={marker} className="naruto-more" disabled={loading}
      onClick={loadMore}>{loadError ? 'Спробувати ще' : 'Показати ще'}</button>}
    {selected && <CardDialog key={selected.id} card={selected} busy={busy.has(selected.id)}
      change={delta => void change(selected, delta)} toggle={() => void toggleFavorite(selected)} close={() => setOpened('')} />}
  </section>;
}
