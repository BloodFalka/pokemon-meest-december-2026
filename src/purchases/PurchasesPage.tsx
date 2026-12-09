import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BottomNav } from '../app/BottomNav';
import { ExternalLink, Footer, Header } from '../app/Shell';
import { useLocationHash } from '../app/navigation';
import { useInfiniteWindow } from '../app/useInfiniteWindow';
import { Binder } from '../binder/Binder';
import { normalizeSearch } from '../data/format';
import { countCopies, totalKeys } from '../distribution/stock';
import { useDistribution } from '../distribution/useDistribution';
import { AllocationControls } from './AllocationControls';
import { CatalogControls } from './CatalogControls';
import { CardEntry, LotEntry } from './Entries';
import { Overview } from './Overview';
import { cardEntryKey, dateSpan, filterLots, initialFilters, matchingLots, matchingRows, projectLots, sorted } from './catalog';
import type { View, VisibleLot, VisibleRow } from './catalog';

function readView(): View {
  const view = new URLSearchParams(location.search).get('view');
  return view === 'binder' || view === 'lots' ? view : 'cards';
}

interface OrderedEntry {key: string}
type CatalogEntry = OrderedEntry & ({row: VisibleRow} | {id: string; lot: VisibleLot});

function useCatalogOrder<T extends OrderedEntry>(items: T[], filterKey: string) {
  const [previous, setPrevious] = useState<{filterKey: string; signature: string; positions: Map<string, number>}>();
  const ordered = useMemo(() => {
    if (previous?.filterKey !== filterKey) return items;
    const {positions} = previous;
    return [...items].sort((a, b) => (positions.get(a.key) ?? positions.size) - (positions.get(b.key) ?? positions.size));
  }, [items, previous, filterKey]);

  useLayoutEffect(() => {
    const keys = ordered.map(item => item.key);
    const signature = JSON.stringify(keys);
    if (previous?.filterKey === filterKey && previous.signature === signature) return;
    setPrevious({filterKey, signature, positions: new Map(keys.map((key, index) => [key, index]))});
  }, [ordered, previous, filterKey]);

  return ordered;
}

export function PurchasesPage() {
  const hash = useLocationHash();
  const distribution = useDistribution();
  const [filters, setFilters] = useState(initialFilters);
  const [view, setView] = useState(readView);
  const controls = useRef<HTMLElement>(null);
  const query = normalizeSearch(filters.query);
  const {owner, sort, status, rarity} = filters;
  const counts = countCopies(distribution.assignments, totalKeys);
  const projected = useMemo(() => projectLots(distribution.assignments, owner), [distribution.assignments, owner]);
  const visible = useMemo(() => filterLots(projected, {status, rarity}), [projected, status, rarity]);
  const entries = useMemo<CatalogEntry[]>(() => {
    if (view === 'binder') return [];
    if (view === 'lots') {
      return sorted(matchingLots(visible, query), sort, ([, lot]) => lot.amount, ([, lot]) => lot.day)
        .map(([id, lot]) => ({key: 'lot|' + id, id, lot}));
    }
    return sorted(matchingRows(visible, query), sort, row => row.amount, row => dateSpan(row.lots).last)
      .map(row => ({key: cardEntryKey(row), row}));
  }, [view, visible, query, sort]);
  const filterKey = JSON.stringify([view, owner, sort, query, status, rarity]);
  const ordered = useCatalogOrder(entries, filterKey);
  const {limit, hasMore, loadMore, marker} = useInfiniteWindow(filterKey, entries.length, 24);

  useEffect(() => {
    const onPopstate = () => setView(readView());
    window.addEventListener('popstate', onPopstate);
    return () => window.removeEventListener('popstate', onPopstate);
  }, []);

  function selectView(next: View) {
    if (next === view) { jumpToCatalog(); return; }
    const url = new URL(location.href);
    if (next === 'cards') url.searchParams.delete('view');
    else url.searchParams.set('view', next);
    history.pushState(history.state, '', url);
    setView(next);
    window.requestAnimationFrame(jumpToCatalog);
  }

  function jumpToCatalog() {
    controls.current?.focus({preventScroll: true});
    controls.current?.scrollIntoView({block: 'start'});
  }

  return (
    <>
      <Header />
      <main className="shell">
        <Overview lots={projected} rarity={rarity} onRarity={next => {
          setFilters({...filters, rarity: next === rarity ? '' : next});
          jumpToCatalog();
        }} />
        <section aria-label="Каталог покупок">
          <CatalogControls controls={controls} filters={filters} setFilters={setFilters} view={view}
            distribution={distribution} counts={counts} resultCount={entries.length} />
          {view !== 'binder' && <AllocationControls distribution={distribution} owner={owner}>
            {ordered.slice(0, limit).map(entry => 'row' in entry
              ? <CardEntry key={entry.key} row={entry.row} lots={visible} />
              : <LotEntry key={entry.key} id={entry.id} lot={entry.lot} />)}
            {!entries.length && <p className="empty">{owner === 'free' && !counts.free
              ? 'Усі карти вже розподілені.' : 'За цими умовами карт не знайдено.'}</p>}
          </AllocationControls>}
          {hasMore && <button ref={marker} type="button" className="sets-more" onClick={loadMore}>
            Показати ще {Math.min(24, entries.length - limit)}</button>}
          <Binder visible={view === 'binder'} lots={visible} query={query} />
        </section>
      </main>
      <Footer caption="Ціни викупу в доларах США">
        <ExternalLink href="https://app.getcollectr.com/">Зображення Collectr</ExternalLink>
        <ExternalLink href="https://www.30th.pokemon-card.com/product/m6a">Каталог Pokémon</ExternalLink>
        <ExternalLink href="https://jp.mercari.com/">Фото Mercari</ExternalLink>
      </Footer>
      <BottomNav active={view} hash={hash} onView={selectView} />
    </>
  );
}
