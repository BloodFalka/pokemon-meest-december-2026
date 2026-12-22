import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SavedCard } from '../account/store';
import { useInfiniteWindow } from '../app/useInfiniteWindow';
import { imagesForVariant } from '../data/cardVariants';
import { withRequestTimeout } from '../data/requestTimeout';
import { collectorService } from '../data/service';
import { cardName, cardNumber, checklistEntry } from '../sets/catalog';
import { cardBackUrl } from '../viewer/cardBack';
import type { GalleryPhoto } from '../viewer/models';
import { wishKey } from '../wishlist/store';
import type { WishCard } from '../wishlist/store';
import { CardTile, setCardPhoto } from './CardTile';
import { CardLayoutPicker, useCardLayout } from './libraryView';
import { MobileCardFilters } from './CardFilterControls';
import { cardCriteriaParams, cardSortLabels, emptyCardFilters } from './catalog';
import type { CardCriteria, CardSort } from './catalog';
import { filterSavedCards, savedCardBaseKey as baseKey, savedVariant } from './savedCardFilters';
import type { CardHit } from './catalog';

const lookupPath = '/catalog/cards/lookup';
const endpoint = import.meta.env.DEV ? lookupPath : collectorService + lookupPath;

export function useSavedCatalog(entries: readonly {card: Pick<WishCard, 'lang' | 'set' | 'cardId'>}[]) {
  const ids = JSON.stringify([...new Set(entries.map(({card}) => baseKey(card)))].sort());
  const cache = useRef(new Map<string, CardHit | null>());
  const [result, setResult] = useState<{ids: string; cards: ReadonlyMap<string, CardHit | null>; failed: boolean}>();
  const [attempt, setAttempt] = useState(0);
  const [completed, setCompleted] = useState(-1);
  const loading = ids !== '[]' && (result?.ids !== ids || completed !== attempt);

  useEffect(() => {
    const controller = new AbortController();
    const keys = (JSON.parse(ids) as string[]).filter(key => !cache.current.has(key));
    const batches: URLSearchParams[] = [];
    let query = new URLSearchParams();
    let bytes = 0;
    for (const key of keys) {
      const size = encodeURIComponent(key).length + 4;
      if (query.size >= 24 || bytes + size > 5500) {
        batches.push(query);
        query = new URLSearchParams();
        bytes = 0;
      }
      query.append('id', key);
      bytes += size;
    }
    if (query.size) batches.push(query);

    let next = 0;
    let failed = false;
    async function loadBatch() {
      while (next < batches.length && !controller.signal.aborted) {
        const params = batches[next++];
        try {
          const {items} = await withRequestTimeout(9_000, controller.signal, async signal => {
            const response = await fetch(endpoint + '?' + params, {signal});
            if (!response.ok) throw new Error('Card lookup unavailable');
            return await response.json() as {items: CardHit[]};
          });
          if (controller.signal.aborted) return;
          const found = new Map(items.map(({card, set}) => [wishKey(set.lang, set.id, card.id), {card, set}]));
          for (const key of params.getAll('id')) cache.current.set(key, found.get(key) ?? null);
        } catch {
          failed = true;
        }
      }
    }

    void Promise.all(Array.from({length: Math.min(4, batches.length)}, loadBatch)).then(() => {
      if (controller.signal.aborted) return;
      setResult({ids, cards: new Map(cache.current), failed});
      setCompleted(attempt);
    });
    return () => controller.abort();
  }, [ids, attempt]);

  return {cards: result?.cards, loading, failed: !loading && result?.ids === ids && result.failed,
    retry: () => setAttempt(attempt + 1)};
}

function savedCardItem(card: WishCard, hit?: CardHit | null) {
  const entry = hit && checklistEntry(hit.card, hit.set);
  const item = hit && entry && setCardPhoto(entry, hit.set);
  const variant = savedVariant(hit, card);
  const displayVariant = variant ?? card.variant;
  const fallback = card.thumbnail ? [{url: card.thumbnail}] : [];
  const photos = item && (!card.variant || variant)
    ? [...imagesForVariant(item, variant), ...fallback]
    : [...fallback, ...item?.photos ?? []];
  const photo: GalleryPhoto = {
    ...item,
    label: item?.label ?? card.label,
    photos,
    back: cardBackUrl(card.lang),
    fixedWish: true,
    wish: card,
    defaultVariant: displayVariant?.id,
    variants: displayVariant ? [displayVariant] : undefined,
  };
  return {
    photo,
    title: entry ? cardName(entry) : card.label,
    number: entry && hit ? cardNumber(entry, hit.set) : undefined,
    set: hit?.set ?? {id: card.set, name: card.set.toUpperCase(), lang: card.lang},
  };
}

export function SavedCardList({entries, catalog, label, scope, hash = ''}: {
  entries: SavedCard[]; catalog: ReturnType<typeof useSavedCatalog>; label: string;
  scope: 'collection' | 'favorites'; hash?: string;
}) {
  const layout = useCardLayout();
  const [criteria, setCriteria] = useState<CardCriteria>({...emptyCardFilters, query: '', sort: 'best'});
  const filtered = useMemo(() => filterSavedCards(entries, catalog.cards, criteria), [entries, catalog.cards, criteria]);
  const {limit, hasMore, loadMore, marker} = useInfiniteWindow(cardCriteriaParams(criteria).toString(), filtered.entries.length,
    24, !catalog.loading && !catalog.failed);
  const visible = filtered.entries.slice(0, limit);
  const rows = visible.map(({card}) => savedCardItem(card, catalog.cards?.get(baseKey(card))));
  const items = rows.map(row => row.photo);
  const list = useRef<HTMLUListElement>(null);
  const focus = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (focus.current === null) return;
    list.current?.children.item(focus.current)?.querySelector('button')?.focus({preventScroll: true});
    focus.current = null;
  }, [limit]);

  return <>
    {catalog.failed && <div className="saved-catalog-issue" role="status">
      <span>Частина даних каталогу недоступна.</span><button type="button" onClick={catalog.retry}>Повторити</button>
    </div>}
    <div className="saved-card-tools">
      <label className="search">
        <span className="visually-hidden">Знайти серед збережених карт</span>
        <span className="search-mark" aria-hidden="true" />
        <input type="search" maxLength={100} value={criteria.query} placeholder="Назва, номер або сет"
          onChange={event => setCriteria({...criteria, query: event.currentTarget.value})} />
      </label>
      <MobileCardFilters filters={criteria} facets={filtered.facets} scope={scope}
        onApply={filters => setCriteria(previous => ({...previous, ...filters}))} />
      <label className="sets-select saved-card-sort">
        <span className="visually-hidden">Сортування</span>
        <select value={criteria.sort} onChange={event => setCriteria({...criteria, sort: event.currentTarget.value as CardSort})}>
          {Object.entries(cardSortLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>
      <CardLayoutPicker />
      <p className="saved-card-count" role="status">{filtered.entries.length} з {entries.length} карт</p>
    </div>
    {!visible.length && <p className="saved-card-empty" role="status">За цими фільтрами карт немає.</p>}
    <ul ref={list} className="card-library" data-layout={layout} aria-label={label} aria-busy={catalog.loading}>
      {rows.map(({title, number, set}, index) => {
        const {card, quantity} = visible[index];
        return <li key={card.key}>
          <CardTile title={title} number={number} set={set} hash={hash} layout={layout}
            owned={quantity > 0} gallery={{items, index}} eager={index < 4} />
        </li>;
      })}
    </ul>
    {hasMore && <button ref={marker} className="card-library-more" type="button" onClick={event => {
      if (!event.detail) focus.current = limit;
      loadMore();
    }}>Показати ще</button>}
  </>;
}
