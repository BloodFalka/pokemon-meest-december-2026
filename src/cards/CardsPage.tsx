import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CollectorNotice } from '../account/CollectorControls';
import { savedCardLink } from '../account/navigation';
import { useAccount } from '../account/store';
import { BottomNav } from '../app/BottomNav';
import { Header } from '../app/Shell';
import { useLocationHash } from '../app/navigation';
import { useLoadMoreOnScroll } from '../app/useInfiniteWindow';
import { cardPhotos } from '../data/card-photos';
import { publicAsset } from '../data/format';
import { CardTile, setCardPhoto } from '../sets/SetCards';
import { checklistEntry } from '../sets/catalog';
import { languageLabels } from '../sets/models';
import { Wishlist } from '../wishlist/Wishlist';
import { wishKey } from '../wishlist/store';
import { cardCriteriaParams, cardSortLabels, loadCards, readCardCriteria } from './catalog';
import type { CardCriteria, CardHit, CardPage } from './catalog';

const headerArt = ['M6a 139/103', 'M6a 164/103'];
const integer = new Intl.NumberFormat('uk-UA');

function SearchResults({criteria, hash}: {criteria: CardCriteria; hash: string}) {
  const account = useAccount();
  const [hits, setHits] = useState<CardHit[]>([]);
  const [page, setPage] = useState<CardPage>();
  const [request, setRequest] = useState({offset: 0});
  const [loading, setLoading] = useState(true);
  const [issue, setIssue] = useState(false);
  const [variants, setVariants] = useState<Record<string, string>>({});
  const selection = useRef(variants);
  const list = useRef<HTMLUListElement>(null);
  const focus = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadCards(criteria, request.offset, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setHits(previous => {
        const unique = new Map((request.offset ? previous : []).map(hit => [wishKey(hit.set.lang, hit.set.id, hit.card.id), hit]));
        for (const hit of result.items) unique.set(wishKey(hit.set.lang, hit.set.id, hit.card.id), hit);
        return [...unique.values()];
      });
      setPage(result);
    }).catch(() => {
      if (!controller.signal.aborted) setIssue(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [criteria, request]);

  useLayoutEffect(() => {
    if (loading || focus.current === null) return;
    list.current?.children.item(focus.current)?.querySelector('button')?.focus({preventScroll: true});
    focus.current = null;
  }, [loading, hits]);

  const gallery = useMemo(() => hits.map(({card, set}) => {
    const entry = checklistEntry(card, set);
    return {entry, item: setCardPhoto(entry, set), set};
  }), [hits]);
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

  return <>
    <div className="card-results-heading">
      <h2>{criteria.query ? 'Результати пошуку' : 'Рідкісні карти й арти'}</h2>
      <p role="status">
        {page ? <>{page.featuredYear && <time dateTime={String(page.featuredYear)}>{page.featuredYear}</time>}
          <span>Карт знайдено {integer.format(Math.max(page.total, hits.length))}</span></>
          : loading && 'Завантажую карти…'}
      </p>
    </div>
    {issue && <div className="card-search-empty" role="status">
      <p>Не вдалося завантажити карти.</p>
      <button type="button" className="sets-more" onClick={() => loadPage(request.offset)}>Спробувати ще раз</button>
    </div>}
    {!issue && !loading && !hits.length && <p className="card-search-empty" role="status">
      {criteria.query ? 'За цим запитом карт не знайдено.' : 'Для вибраної мови немає карт у добірці цього року.'}
    </p>}
    <ul ref={list} className="sets-card-grid" aria-label="Знайдені карти" aria-busy={loading}>
      {!hits.length && loading && Array.from({length: 8}, (_, index) =>
        <li key={index} className="set-card-skeleton" aria-hidden="true"><div /><span /></li>)}
      {gallery.map(({entry, item, set}, index) => {
        const wish = item.wish;
        if (!wish) return null;
        return <li key={wish.key}>
          <CardTile entry={entry} set={set} owned={owned.has(wish.key)} setLink={savedCardLink(wish, hash)}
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
  const hash = useLocationHash();
  const [criteria, setCriteria] = useState(() => readCardCriteria(location.search));
  const [input, setInput] = useState(criteria.query);
  const query = input.trim();
  const params = cardCriteriaParams(criteria).toString();

  useEffect(() => {
    if (criteria.query === query) return;
    const timer = window.setTimeout(() => setCriteria(previous => ({...previous, query})), 330);
    return () => window.clearTimeout(timer);
  }, [criteria.query, query]);

  useEffect(() => {
    const search = params ? '?' + params : '';
    if (location.search !== search) history.replaceState(history.state, '', location.pathname + search + hash);
  }, [params, hash]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCriteria(previous => previous.query === query ? previous : {...previous, query});
  }

  return <>
    <Header />
    <main className="shell sets-main card-search-main">
      <section className="card-search-hero" aria-labelledby="cards-title">
        <div className="card-search-content">
          <h1 id="cards-title">Карти Pokémon</h1>
          <form className="card-search-form" role="search" onSubmit={submit}>
            <label className="search">
              <span className="visually-hidden">Знайти карту в каталозі</span>
              <span className="search-mark" aria-hidden="true" />
              <input type="search" maxLength={100} placeholder="Назва, номер карти або код сету"
                autoComplete="off" value={input} onChange={event => setInput(event.currentTarget.value)} />
            </label>
            <button type="submit">Знайти</button>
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
      <div className="card-search-tools">
        <div className="sets-select">
          <select aria-label="Мова карт" value={criteria.language} onChange={event => setCriteria({
            ...criteria, query, language: event.currentTarget.value as CardCriteria['language'],
          })}>
            <option value="">Усі мови</option>
            {Object.entries(languageLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="sets-select">
          <select aria-label="Сортування" value={criteria.sort} onChange={event => setCriteria({
            ...criteria, query, sort: event.currentTarget.value as CardCriteria['sort'],
          })}>
            {Object.entries(cardSortLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <Wishlist hash={hash} />
      </div>
      <SearchResults key={params} criteria={criteria} hash={hash} />
    </main>
    <BottomNav active="card-catalog" hash={hash} language={criteria.language || undefined} />
  </>;
}
