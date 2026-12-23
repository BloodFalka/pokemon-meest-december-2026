import { CatalogSwitcher } from '../app/CatalogSwitcher';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CollectorNotice } from '../account/CollectorControls';
import { accountLink } from '../account/navigation';
import { useOpenScan } from '../account/scan/ScanDialog';
import { useAccount } from '../account/store';
import { BottomNav } from '../app/BottomNav';
import { Header } from '../app/Shell';
import { Placeholder } from '../app/Placeholder';
import { useLocationHash } from '../app/navigation';
import { ScannerEmblem } from '../app/ScannerEmblem';
import { useLoadMoreOnScroll } from '../app/useInfiniteWindow';
import { cardPhotos } from '../data/card-photos';
import { publicAsset } from '../data/format';
import { CardTile, setCardPhoto } from './CardTile';
import { CardLayoutPicker, useCardLayout } from './libraryView';
import { cardName, cardNumber, checklistEntry } from '../sets/catalog';
import { Wishlist } from '../wishlist/Wishlist';
import { wishKey } from '../wishlist/store';
import { DesktopCardFilters, MobileCardFilters } from './CardFilterControls';
import { cardCountQuery, cardCriteriaParams, cardSortLabels, hasPersonalCardFilters, loadCardPreview, loadCards, readCardCriteria } from './catalog';
import type { CardCriteria, CardFacets, CardFilters, CardHit, CardPage, CardPreview } from './catalog';
import { useCardFilterCounts } from './useCardFilterCounts';

const headerArt = ['M6a 139/103', 'M6a 164/103'];
const integer = new Intl.NumberFormat('uk-UA');
const previewDate = new Intl.DateTimeFormat('uk-UA', {dateStyle: 'medium', timeZone: 'UTC'});

function SearchResults({criteria, hash, onFacets, featured}: {
  criteria: CardCriteria; hash: string; onFacets: (facets: CardFacets | undefined) => void; featured: boolean;
}) {
  const account = useAccount();
  const layout = useCardLayout();
  const [hits, setHits] = useState<CardHit[]>([]);
  const [page, setPage] = useState<CardPage>();
  const [preview, setPreview] = useState<CardPreview>();
  const [request, setRequest] = useState({offset: 0});
  const [loading, setLoading] = useState(true);
  const [issue, setIssue] = useState(false);
  const [variants, setVariants] = useState<Record<string, string>>({});
  const selection = useRef(variants);
  const list = useRef<HTMLUListElement>(null);
  const focus = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const backup = new AbortController();
    const timer = featured && !request.offset ? window.setTimeout(() => {
      void loadCardPreview(backup.signal).then(data => {
        if (!backup.signal.aborted) setPreview(data);
      }).catch(() => {});
    }, 1200) : undefined;
    void loadCards(criteria, request.offset, controller.signal, true).then(result => {
      if (controller.signal.aborted) return;
      window.clearTimeout(timer);
      backup.abort();
      setPreview(undefined);
      setHits(previous => {
        const unique = new Map((request.offset ? previous : []).map(hit => [wishKey(hit.set.lang, hit.set.id, hit.card.id), hit]));
        for (const hit of result.items) unique.set(wishKey(hit.set.lang, hit.set.id, hit.card.id), hit);
        return [...unique.values()];
      });
      setPage(result);
      if (!request.offset) onFacets(result.facets);
    }).catch(() => {
      if (!controller.signal.aborted) setIssue(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => {
      controller.abort();
      backup.abort();
      window.clearTimeout(timer);
    };
  }, [criteria, request, onFacets, featured]);

  useLayoutEffect(() => {
    if (loading || focus.current === null) return;
    list.current?.children.item(focus.current)?.querySelector('button')?.focus({preventScroll: true});
    focus.current = null;
  }, [loading, hits]);

  const saved = page ? undefined : preview;
  const gallery = useMemo(() => (saved?.items ?? hits).map(({card, set}, index) => {
    const entry = checklistEntry(card, set);
    const item = setCardPhoto(entry, set);
    const artwork = saved?.items[index]?.previewArtwork;
    if (artwork && /^[a-f\d]{20}\.webp$/.test(artwork)) {
      const url = './catalog-preview/' + artwork;
      item.photos.unshift({url, thumb: url});
    }
    return {entry, item, set};
  }), [hits, saved]);
  const items = useMemo(() => gallery.map(({item}) => item), [gallery]);
  const owned = useMemo(() => new Set([...account.cards.values()].filter(saved => saved.quantity > 0)
    .map(({card}) => wishKey(card.lang, card.set, card.cardId))), [account.cards]);

  const loadPage = useCallback((offset: number) => {
    setIssue(false);
    setLoading(true);
    setRequest({offset});
  }, []);

  const nextOffset = page?.nextOffset;
  const loadMore = useCallback(() => {
    if (!loading && !issue && nextOffset != null) loadPage(nextOffset);
  }, [loading, issue, nextOffset, loadPage]);
  const marker = useLoadMoreOnScroll(!loading && !issue && nextOffset != null, loadMore);

  function writeVariant(key: string, variant: string) {
    const next = {...selection.current, [key]: variant};
    selection.current = next;
    setVariants(next);
  }

  const title = criteria.query ? 'Результати пошуку'
    : criteria.favoritesOnly ? 'Обрані карти'
      : criteria.collection === 'owned' ? 'Карти в колекції'
        : criteria.collection === 'missing' ? 'Карти, яких бракує'
          : criteria.rarities.length ? 'Карти за рідкістю' : 'Рідкісні карти й арти';
  const noMatches = hasPersonalCardFilters(criteria) || criteria.query
    ? 'За цими фільтрами карт не знайдено.' : 'За цими фільтрами немає карт у добірці цього року.';

  return <>
    <div className="card-results-heading">
      <h2>{title}</h2>
      <p role="status" aria-busy={loading && !page && !saved}>
        {page ? <>{page.featuredYear && <time dateTime={String(page.featuredYear)}>{page.featuredYear}</time>}
          <span>Карт знайдено {integer.format(Math.max(page.total, hits.length))}</span></>
          : saved ? <><time dateTime={String(saved.featuredYear)}>{saved.featuredYear}</time>
            <span>Карт у добірці {integer.format(saved.items.length)}</span></>
            : loading && <span>Карт знайдено <Placeholder /></span>}
      </p>
      <CardLayoutPicker />
    </div>
    {(issue || saved) && <div className="card-search-empty" role="status">
      <p>{saved ? 'Збережена добірка від ' + previewDate.format(new Date(saved.captured)) : 'Не вдалося завантажити карти.'}</p>
      {issue && <button type="button" className="sets-more" onClick={() => loadPage(request.offset)}>Спробувати ще раз</button>}
    </div>}
    {!issue && !loading && !gallery.length && <p className="card-search-empty" role="status">
      {noMatches}
    </p>}
    <ul ref={list} className="card-library" data-layout={layout} aria-label="Знайдені карти" aria-busy={loading && !saved}>
      {!gallery.length && loading && Array.from({length: 8}, (_, index) =>
        <li key={index} className="set-card-skeleton" aria-hidden="true"><div /><span /></li>)}
      {gallery.map(({entry, item, set}, index) => {
        const wish = item.wish;
        if (!wish) return null;
        return <li key={wish.key}>
          <CardTile title={cardName(entry)} number={cardNumber(entry, set)} layout={layout} owned={owned.has(wish.key)}
            set={set} hash={hash}
            gallery={{items, index, readVariant: key => selection.current[key], writeVariant}}
            selected={variants[wish.key]} eager={index < 4} />
        </li>;
      })}
    </ul>
    {!issue && nextOffset != null && <button ref={marker} type="button" className="sets-more"
      disabled={loading} onClick={event => {
        if (!event.detail) focus.current = hits.length;
        loadMore();
      }}>{loading ? 'Завантажую карти…' : 'Показати ще карти'}</button>}
  </>;
}

export function CardsPage() {
  const openScan = useOpenScan();
  const hash = useLocationHash();
  const account = useAccount();
  const [criteria, setCriteria] = useState(() => readCardCriteria(location.search));
  const [input, setInput] = useState(criteria.query);
  const [savedFacets, setSavedFacets] = useState<{owner?: string; data?: CardFacets}>();
  const query = input.trim();
  const params = cardCriteriaParams(criteria).toString();
  const personal = hasPersonalCardFilters(criteria);
  const accountId = account.status === 'ready' ? account.user?.id : undefined;
  const owner = personal ? accountId : undefined;
  const needsAccount = personal && !owner;
  const facets = !needsAccount && savedFacets?.owner === owner ? savedFacets?.data : undefined;
  const receiveFacets = useCallback((data: CardFacets | undefined) => setSavedFacets({owner, data}), [owner]);

  const [ownedKeys, favoriteKeys] = useMemo(() => {
    const owned = new Set<string>();
    const favorites = new Set<string>();
    for (const {card, quantity, favorite} of account.cards.values()) {
      const key = wishKey(card.lang, card.set, card.cardId);
      if (quantity > 0) owned.add(key);
      if (favorite) favorites.add(key);
    }
    return [JSON.stringify([...owned].sort()), JSON.stringify([...favorites].sort())];
  }, [account.cards]);
  const membership = owner ? JSON.stringify([owner, criteria.collection !== 'all' ? ownedKeys : '',
    criteria.favoritesOnly ? favoriteKeys : '']) : '';
  const countMembership = accountId ? JSON.stringify([ownedKeys, favoriteKeys]) : '';
  const countQuery = cardCountQuery(criteria, criteria.query, Boolean(accountId));
  const {counts, loading: countsLoading} = useCardFilterCounts(countQuery, accountId, countMembership);

  useEffect(() => {
    if (criteria.query === query) return;
    const timer = window.setTimeout(() => setCriteria(previous => ({...previous, query})), 330);
    return () => window.clearTimeout(timer);
  }, [criteria.query, query]);

  useEffect(() => {
    const search = params ? '?' + params : '';
    if (location.search !== search) history.replaceState(history.state, '', location.pathname + search + hash);
  }, [params, hash]);

  function apply(filters: CardFilters) {
    setCriteria(previous => ({...filters, query, sort: previous.sort}));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCriteria(previous => previous.query === query ? previous : {...previous, query});
  }

  const filterProps = {filters: criteria, facets, onApply: apply, actions: <Wishlist hash={hash} />,
    catalog: {counts, countsLoading, countQuery, countMembership, accountId}};

  return <>
    <Header active="cards" hash={hash} language={criteria.language} />
    <main className="shell sets-main card-search-main">
      <CatalogSwitcher current="pokemon" section="cards" />
      <section className="card-search-hero" aria-labelledby="cards-title">
        <div className="card-search-content">
          <h1 id="cards-title">Карти Pokémon</h1>
          <form className="card-search-form" role="search" onSubmit={submit}>
            <label className="search">
              <span className="visually-hidden">Знайти карту в каталозі</span>
              <span className="search-mark" aria-hidden="true" />
              <input type="search" maxLength={100} placeholder="Назва, номер або сет" enterKeyHint="search"
                autoComplete="off" value={input} onChange={event => setInput(event.currentTarget.value)} />
            </label>
            <a className="card-search-scan" href={accountLink('scan')} aria-label="Сканувати карти з ШІ"
              aria-haspopup={accountId ? 'dialog' : undefined} onClick={event => {
                if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                if (openScan()) event.preventDefault();
                else event.currentTarget.href = accountLink('scan');
              }}>
              <ScannerEmblem />
              <span>ШІ-сканер</span>
            </a>
          </form>
        </div>
        <div className="card-search-art" aria-hidden="true">
          {headerArt.map(key => {
            const photo = cardPhotos[key];
            return <img key={key} src={publicAsset(photo.thumb ?? photo.url)} alt="" width="110" height="154" decoding="async" />;
          })}
        </div>
      </section>
      <CollectorNotice />
      <div className="card-search-layout">
        <DesktopCardFilters {...filterProps} />
        <div className="card-search-results">
          <div className="card-search-tools">
            <div className="sets-select">
              <select aria-label="Сортування" value={criteria.sort} onChange={event => setCriteria({
                ...criteria, query, sort: event.currentTarget.value as CardCriteria['sort'],
              })}>
                {Object.entries(cardSortLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
          {needsAccount ? <div className="card-search-empty" role="status">
            {account.status === 'loading' ? <p>Завантажую акаунт…</p>
              : account.status === 'guest' ? <a href={accountLink()}>Увійти, щоб застосувати особисті фільтри</a>
                : <p>Особисті фільтри доступні після завантаження акаунта.</p>}
          </div> : <SearchResults key={params + '|' + membership} criteria={criteria} hash={hash} onFacets={receiveFacets} featured={!params} />}
        </div>
      </div>
    </main>
    <MobileCardFilters {...filterProps} placeTrigger={action =>
      <BottomNav active="card-catalog" hash={hash} language={criteria.language || undefined} action={action} />} />
  </>;
}
