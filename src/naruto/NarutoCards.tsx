import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { loadNarutoCards, loadNarutoImages, saveNarutoFavorite, saveNarutoQuantity } from '../account/store';
import { CollectionCounter } from '../account/CollectorControls';
import { CardLayoutPicker, useCardLayout } from '../cards/libraryView';
import { useLoadMoreOnScroll } from '../app/useInfiniteWindow';
import { orientCardScan } from '../viewer/cardScan';
import { cardBackStyle } from '../viewer/cardBack';
import { prepareLenticular } from '../viewer/lenticular';
import { FavoriteButton } from '../wishlist/WishButton';
import { useOpenPhoto } from '../viewer/PhotoViewer';
import type { GalleryPhoto } from '../viewer/models';
import { NarutoRarityBadge } from './NarutoRarities';
import { finishName } from './catalog';
import type { NarutoCard } from './catalog';
import { lenticularFrames } from './lenticularScans';

type Side = 'front' | 'back';
const cardTitle = (card: NarutoCard) => card.characters.join(' · ') || card.code;

function needsNewLink(url: string | null) {
  return !!url && Number(new URL(url).searchParams.get('expires')) * 1000 <= Date.now() + 30_000;
}

function CardImage({card, side, previewBack}: {card: NarutoCard; side: Side; previewBack: string | null}) {
  const initial = card[side];
  const [source, setSource] = useState(initial);
  const [loaded, setLoaded] = useState(false);
  const [split, setSplit] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renewed = useRef(false);
  const frames = side === 'front' ? lenticularFrames(source) : undefined;

  function show(image: HTMLImageElement) {
    const draw = frames && canvas.current && prepareLenticular(canvas.current, image, frames);
    draw?.(0);
    setSplit(Boolean(draw));
    orientCardScan(image);
    setLoaded(true);
  }

  async function renew() {
    setLoaded(false);
    setSplit(false);
    setSource(null);
    if (renewed.current || !source) return;
    renewed.current = true;
    if (needsNewLink(source)) {
      const links = await loadNarutoImages(card.id).catch(() => null);
      setSource(links?.[side] ?? null);
    }
  }
  const placeholder = card.backThumb ?? previewBack;
  return <span className="naruto-art" style={!loaded && placeholder ? cardBackStyle(placeholder) : undefined}>
    {source ? <img src={source} alt="" data-photo-preview={!frames || loaded && !split || undefined}
      data-lenticular-source={split || undefined} hidden={split} loading="lazy" decoding="async"
      referrerPolicy="no-referrer" onLoad={event => show(event.currentTarget)} onError={() => void renew()} />
      : <span className="naruto-image-placeholder">{initial ? 'Фото недоступне' : 'Без фото'}</span>}
    {frames && <canvas ref={canvas} data-lenticular-thumb hidden={!split} aria-hidden="true" />}
  </span>;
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
  return <FavoriteButton className={label ? 'wish-button' : 'wish-button naruto-favorite'}
    wished={card.favorite} name={action + ' · ' + card.code} disabled={busy} toggle={toggle} showLabel={label} />;
}

type CopyResult = {quantity: number; conflict?: boolean};
type CopyChange = (card: NarutoCard, delta: -1 | 1) => Promise<CopyResult | undefined>;
type FavoriteChange = (card: NarutoCard) => Promise<boolean | undefined>;
const favoriteFailed = 'Не вдалося зберегти обране. Спробуй ще раз.';
const copyConflict = 'Кількість уже змінилась. Показую актуальне значення.';
const copyFailed = 'Не вдалося підтвердити зміну. Спробуй ще раз.';

type GalleryPersonalProps = {current: () => NarutoCard; subscribe: (callback: () => void) => () => void};

function GalleryCollection({current, subscribe, change}: GalleryPersonalProps & {change: CopyChange}) {
  const quantity = useSyncExternalStore(subscribe, () => current().quantity);
  const card = current();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function update(delta: -1 | 1) {
    setBusy(true);
    setError('');
    try {
      const result = await change({...card, quantity}, delta);
      if (!result) setError(copyFailed);
      else if (result.conflict) setError(copyConflict);
    } finally {
      setBusy(false);
    }
  }
  return <div className="photo-collector">
    <span>У колекції</span>
    <CollectionCounter quantity={quantity} label={card.code} busy={busy} max={999} change={delta => void update(delta)} />
    {error && <span className="collector-notice" role="alert">{error}</span>}
  </div>;
}

function GalleryFavorite({current, subscribe, toggle}: GalleryPersonalProps & {toggle: FavoriteChange}) {
  const favorite = useSyncExternalStore(subscribe, () => current().favorite);
  const card = current();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function update() {
    setBusy(true);
    setError('');
    try {
      const result = await toggle({...card, favorite});
      if (result === undefined) setError(favoriteFailed);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <Favorite card={{...card, favorite}} label busy={busy} toggle={() => void update()} />
    {error && <span className="collector-notice" role="alert">{error}</span>}
  </>;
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
  const [previewBack, setPreviewBack] = useState<string | null>(null);
  const [previewBackThumb, setPreviewBackThumb] = useState<string | null>(null);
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
  const personal = useRef(new Map<string, Partial<Pick<NarutoCard, 'quantity' | 'favorite'>>>());
  const personalListeners = useRef(new Set<() => void>());
  const subscribePersonal = useCallback((callback: () => void) => {
    personalListeners.current.add(callback);
    return () => { personalListeners.current.delete(callback); };
  }, []);
  function updatePersonal(id: string, update: Partial<Pick<NarutoCard, 'quantity' | 'favorite'>>) {
    personal.current.set(id, {...personal.current.get(id), ...update});
    personalListeners.current.forEach(listener => listener());
  }
  const filterParams = useCallback((after: string | null) =>
    new URLSearchParams({view, ...(query && {q: query}), ...(release && {set: release}), ...(rarity && {rarity}), ...(finish && {finish}), ...(back && {back}), ...(after && {after})}),
  [query, release, view, rarity, finish, back]);
  const load = useCallback((after: string | null) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    if (!after) setNext(null);
    setLoading(true);
    setLoadError(false);
    void loadNarutoCards(filterParams(after), controller.signal).then(page => {
      if (controller.signal.aborted) return;
      setCards(current => after ? [...current, ...page.cards] : page.cards);
      setPreviewBack(page.previewBack ?? null);
      setPreviewBackThumb(page.previewBackThumb ?? null);
      setNext(page.next);
    }, () => {
      if (!controller.signal.aborted) setLoadError(true);
    }).finally(() => {
      if (pending.current === controller) {
        pending.current = null;
        setLoading(false);
      }
    });
  }, [filterParams]);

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
    let backExample = previewBack;
    let exampleThumb = previewBackThumb;
    setUpdateError('');
    if (needsNewLink(card.front) || needsNewLink(card.back) || needsNewLink(previewBack)) {
      setOpening(card.id);
      const refreshed = await loadNarutoImages(card.id).catch(() => undefined);
      if (attempt !== photoAttempt.current || !thumbnail.isConnected) return;
      setOpening('');
      if (!refreshed?.front && !refreshed?.back) {
        setUpdateError('Не вдалося відкрити скан. Спробуй ще раз.');
        return;
      }
      links = {...card, ...refreshed};
      backExample = refreshed.previewBack ?? null;
      exampleThumb = refreshed.previewBackThumb ?? null;
      setPreviewBack(backExample);
      setPreviewBackThumb(exampleThumb);
    }
    const url = links.front ?? links.back;
    if (!url) return;
    function makeItem(row: NarutoCard, sample: string | null, sampleThumb: string | null): GalleryPhoto {
      const name = cardTitle(row);
      const title = name === row.code ? name : name + ' · ' + row.code;
      const current = () => ({...row, ...personal.current.get(row.id)});
      let media = row;
      let example = sample;
      return {
        label: title, photos: row.front ? [{url: row.front}] : [],
        back: row.back, backExample: sample ?? undefined, backThumb: row.backThumb ?? sampleThumb ?? undefined,
        refreshMedia: async signal => {
          if (!needsNewLink(media.front) && !needsNewLink(media.back) && !needsNewLink(example)) return;
          const fresh = await loadNarutoImages(row.id, signal);
          if (!fresh.front) return;
          media = {...media, ...fresh};
          example = fresh.previewBack ?? null;
          return {photos: [{url: fresh.front}], back: fresh.back, backExample: example ?? undefined,
            backThumb: fresh.backThumb ?? fresh.previewBackThumb ?? undefined};
        },
        lenticularFrames: lenticularFrames(row.front),
        rarityBadge: <NarutoRarityBadge code={row.rarity} />,
        originalName: {text: row.releaseCode + ' · ' + finishName(row.finish), language: 'uk'},
        favoriteControl: <GalleryFavorite key={row.id} current={current} subscribe={subscribePersonal} toggle={toggleFavorite} />,
        collectionControl: <GalleryCollection key={row.id} current={current} subscribe={subscribePersonal} change={change} />,
      };
    }

    const item = makeItem(links, backExample, exampleThumb);
    const items = visible.filter(row => row.front || row.id === card.id).map(row => row.id === card.id ?
      item : makeItem(row, backExample, exampleThumb));
    let cursor = next;
    const gallery = links.front ? {
      items, index: items.indexOf(item),
      loadMore: cursor ? async (signal: AbortSignal) => {
        let entries: GalleryPhoto[] = [];
        while (cursor && !entries.length) {
          const page = await loadNarutoCards(filterParams(cursor), signal);
          entries = page.cards.filter(row => row.front).map(row =>
            makeItem(row, page.previewBack ?? null, page.previewBackThumb ?? null));
          cursor = page.next;
        }
        return {items: entries, more: Boolean(cursor)};
      } : undefined,
    } : undefined;
    openPhoto({
      ...item,
      photos: [{url}],
      card: !!links.front,
      showFlipControl: true,
      thumbnail,
      input,
      gallery,
    });
  }

  async function change(card: NarutoCard, delta: -1 | 1): Promise<CopyResult | undefined> {
    if (changes.current.has(card.id)) return;
    changes.current.add(card.id);
    setBusy(new Set(changes.current));
    setUpdateError('');
    try {
      const result = await saveNarutoQuantity(card.id, card.quantity, card.quantity + delta);
      updatePersonal(card.id, {quantity: result.quantity});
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
      updatePersonal(card.id, {favorite});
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
          <CardImage key={card.front ?? card.back} side={card.front || !card.back ? 'front' : 'back'} card={card} previewBack={previewBackThumb} />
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
