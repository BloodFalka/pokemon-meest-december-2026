import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import japaneseFlag from 'flag-icons/flags/4x3/jp.svg?url';
import englishFlag from 'flag-icons/flags/4x3/gb.svg?url';
import chineseFlag from 'flag-icons/flags/4x3/cn.svg?url';
import koreanFlag from 'flag-icons/flags/4x3/kr.svg?url';
import { BottomNav } from '../app/BottomNav';
import { Header, Footer, ExternalLink } from '../app/Shell';
import { route, useLocationHash } from '../app/navigation';
import { useInfiniteWindow } from '../app/useInfiniteWindow';
import { cardPhotos } from '../data/card-photos';
import { selectedCardVariant } from '../data/cardVariants';
import { publicAsset } from '../data/format';
import { useDistribution } from '../distribution/useDistribution';
import { cardBackStyle, cardBackUrl } from '../viewer/cardBack';
import { wishForVariant } from '../viewer/models';
import { Wishlist } from '../wishlist/Wishlist';
import { assignDefaultWishVariants, wishKey } from '../wishlist/store';
import { CardTile, SetArt, SetProgress, SetTile, setCardPhoto } from './SetCards';
import { RarityFilter } from './RarityFilter';
import { checklistRarity, collected, filterChecklist, filterSetIndex, fold, readSetRoute, releaseFor, setEntries, setLogos, setName, setYear, unknownRarity } from './catalog';
import { editionCodes, languageLabels } from './models';
import type { Language, LocalCard, SetOwner, SetResults, SetScope, SetSort } from './models';
import { loadIndex, loadSet } from './tcgdex';

const languages: [Language, string, string][] = [
  ['ja', 'Японські', japaneseFlag], ['en', 'Англійські', englishFlag],
  ['zh', 'Китайські', chineseFlag], ['ko', 'Корейські', koreanFlag],
];
const indexSort: [SetSort, string][] = [['new', 'Спочатку нові'], ['old', 'Спочатку давні'], ['name', 'За назвою'], ['owned', 'Найбільше зібрано']];
const detailSort: [SetSort, string][] = [['number', 'За номером'], ['name', 'За назвою']];

export function SetsPage() {
  const [{language, setId, languageGroup}] = useState(() => readSetRoute(location.search));
  const [params] = useState(() => new URLSearchParams(location.search));
  const hash = useLocationHash();
  const distribution = useDistribution();
  const pageSize = setId ? 36 : 24;
  const skeletonBack = setId && language !== 'zh' ? cardBackStyle(cardBackUrl(language)) : undefined;
  const [owner, setOwner] = useState<SetOwner>('all');
  const [scope, setScope] = useState<SetScope>('all');
  const [query, setQuery] = useState(() => setId ? params.get('q') ?? '' : '');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(() => {
    const cardId = params.get('card');
    const variant = params.get('variant');
    return setId && language !== 'zh' && cardId && variant ? {[wishKey(language, setId, cardId)]: variant} : {};
  });
  const selection = useRef(selectedVariants);
  const readVariant = (key: string) => selection.current[key];
  function writeVariant(key: string, variant: string) {
    const next = {...selection.current, [key]: variant};
    selection.current = next;
    setSelectedVariants(next);
  }
  const [sort, setSort] = useState<SetSort>(setId ? 'number' : 'new');
  const [rarities, setRarities] = useState<ReadonlySet<string> | null>(null);
  const [data, setData] = useState<SetResults | null>(null);
  const [attempt, retry] = useState(0);
  const results = useRef<HTMLUListElement>(null);
  const moreFocus = useRef<number | null>(null);
  const detail = data?.kind === 'detail' ? data.set : undefined;
  const entries = useMemo(() => detail ? setEntries(detail) : [], [detail]);
  const rarityOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      const rarity = checklistRarity(entry) ?? unknownRarity;
      counts.set(rarity, (counts.get(rarity) ?? 0) + 1);
    }
    return [...counts].sort(([a, first], [b, second]) => Number(a === unknownRarity) - Number(b === unknownRarity)
      || second - first || a.localeCompare(b));
  }, [entries]);
  const title = detail ? setName(detail) : 'Сети Pokémon';

  useEffect(() => {
    const controller = new AbortController();
    const load = setId && language !== 'zh' ? loadSet(language, setId, controller.signal)
      : loadIndex(language, controller.signal);
    void load.then(result => {
      if (controller.signal.aborted) return;
      if (result.kind === 'detail' && result.set.incomplete) setScope(previous => previous === 'missing' ? 'all' : previous);
      setData(result);
    });
    return () => controller.abort();
  }, [language, setId, attempt]);
  useEffect(() => {
    document.title = detail ? title + ' · Сети Pokémon' : 'Сети Pokémon · Останній Додеп';
  }, [detail, title]);
  useEffect(() => {
    if (!detail) return;
    const defaults = entries.flatMap(entry => {
      const item = setCardPhoto(entry, detail);
      const defaultWish = wishForVariant(item, selectedCardVariant(item));
      return item.wish && defaultWish?.variant ? [[item.wish.key, defaultWish] as const] : [];
    });
    assignDefaultWishVariants(new Map(defaults));
  }, [detail, entries]);
  const quantity = (card?: LocalCard) => collected(card, owner, distribution.assignments);
  const filters = {scope, query, sort, quantity, rarities};
  const indexed = data?.kind === 'index' ? filterSetIndex(data.sets, filters) : null;
  const checklist = detail ? filterChecklist(entries, detail, filters) : null;
  const checked = checklist?.items ?? [];
  const total = indexed?.items.length ?? checked.length;
  const {limit, hasMore, loadMore, marker} = useInfiniteWindow(JSON.stringify([owner, scope, query, sort, attempt, rarities && [...rarities].sort()]), total, pageSize);
  const gallery = detail ? checked.map(entry => setCardPhoto(entry, detail)) : [];
  useLayoutEffect(() => {
    if (moreFocus.current === null) return;
    const item = results.current?.querySelectorAll<HTMLElement>('[data-set-result]')[moreFocus.current];
    item?.focus({preventScroll: true});
    moreFocus.current = null;
  }, [limit]);
  const releaseDate = detail?.releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(detail.releaseDate)
    ? detail.releaseDate.split('-').reverse().join('.') : undefined;
  const original = detail?.originalName ?? detail?.name;
  const description = detail ? (detail.lang === 'ja' && detail.id === 'M6a'
    ? '165 номерних карт, 8 базових енергій і 3 RGB Mew'
    : fold(original) === fold(title) || original === detail.id ? '' : original)
    : indexed?.inCollection ? 'Сетів із викупленими картами: ' + indexed.inCollection : '';
  const scopes: [SetScope, string][] = [['all', setId ? 'Усі карти' : 'Усі сети'], ['owned', 'Є в колекції']];
  if (setId && !detail?.incomplete) scopes.push(['missing', 'Бракує']);
  const emptyMessage = detail && !detail.incomplete && entries.length === 0
    ? 'Джерело поки не додало карти до цього сету.' : 'За цими фільтрами нічого не знайдено.';
  const message = data ? [data.notice, total ? '' : emptyMessage].filter(Boolean).join(' ')
    : 'Завантажую каталог…';
  const showYears = sort === 'new' || sort === 'old';

  return (
    <>
      <Header />
      <main className="shell sets-main">
        <section className={'sets-hero' + (setId ? ' sets-hero-detail' : '')} aria-labelledby="sets-title">
          <div className="sets-hero-copy">
            {setId && <a id="sets-back" className="sets-back" href={route('sets', hash, {lang: languageGroup})}>← Усі сети</a>}
            <p id="sets-kicker" className="sets-kicker">{detail ? <>
              <span className="sets-kicker-code">{detail.id.toUpperCase()}</span>
              <abbr className="sets-kicker-code" title={languageLabels[detail.lang]}>
                <span aria-hidden="true">{editionCodes[detail.lang]}</span><span className="visually-hidden">{languageLabels[detail.lang]}</span>
              </abbr>
              {releaseDate && <time dateTime={detail.releaseDate}>{releaseDate}</time>}
            </> : 'Pokémon Trading Card Game'}</p>
            <h1 id="sets-title">{title}</h1>
            {description && <p id="sets-description">{description}</p>}
            {detail && <SetProgress entries={entries} quantity={quantity} />}
          </div>
          <div id="sets-hero-art" className={'sets-hero-art' + (!setId ? ' sets-hero-stack' : '')} aria-hidden="true">
            {detail ? <SetArt logos={setLogos(detail)} preview={detail.coverPreview} fallback={detail.id.toUpperCase()} imageClass="sets-hero-logo" codeClass="sets-hero-code" lazy={false} />
              : !setId && ['132/103', '164/103', '139/103'].map(number => {
                const photo = cardPhotos['M6a ' + number];
                return photo && <img key={number} src={publicAsset(photo.thumb ?? photo.url)} alt="" decoding="async" />;
              })}
          </div>
        </section>

        <div className="sets-tools">
          <div className="sets-tools-heading">
            {!setId && <nav id="sets-languages" className="sets-switch" aria-label="Мова сету">
              {languages.map(([key, label, flag]) => <a key={key} data-sets-lang={key} href={route('sets', hash, {lang: key})}
                aria-label={label} title={label} aria-current={languageGroup === key ? 'page' : undefined}>
                <img className="sets-language-flag" src={flag} width="20" height="15" alt="" />{editionCodes[key]}</a>)}
            </nav>}
            <Wishlist hash={hash} />
          </div>
          <div className={'sets-filters' + (rarityOptions.length ? ' has-rarity' : '')}>
            <label className="search">
              <span id="sets-search-label" className="visually-hidden">{setId ? 'Знайти карту' : 'Знайти сет'}</span>
              <span className="search-mark" aria-hidden="true" />
              <input id="sets-search" type="search" placeholder={setId ? 'Назва або номер карти' : 'Назва або код сету'} autoComplete="off"
                value={query} onChange={event => setQuery(event.currentTarget.value)} />
            </label>
            <label className="sets-select">
              <span className="visually-hidden">Сортування</span>
              <select id="sets-sort" value={sort} onChange={event => setSort(event.currentTarget.value as SetSort)}>
                {(setId ? detailSort : indexSort).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="sets-select">
              <span className="visually-hidden">Власник</span>
              <select id="sets-owner" value={owner} onChange={event => setOwner(event.currentTarget.value as SetOwner)}>
                <option value="all">Уся колекція</option>
                <option value="max" disabled={!distribution.ready}>Макс</option>
                <option value="anton" disabled={!distribution.ready}>Антон</option>
              </select>
            </label>
            {!!rarityOptions.length && <RarityFilter options={rarityOptions} selected={rarities} onChange={setRarities} />}
          </div>
          <div className="sets-results-bar">
            <div id="sets-scope" className={'sets-switch sets-switch-subtle' + (setId ? ' set-card-scopes' : '')} role="group" aria-label="Наявність">
              {scopes.map(([key, label]) => {
                const count = checklist?.counts[key] ?? (indexed && (key === 'all' ? indexed.allCount : indexed.ownedCount));
                return <button type="button" key={key} data-scope={key} aria-pressed={scope === key} onClick={() => setScope(key)}>
                  {label}{typeof count === 'number' && <span className="sets-scope-count">{count}</span>}
                </button>;
              })}
            </div>
            <p id="sets-result-count" className={setId ? 'visually-hidden' : undefined} role="status">{data && (setId ? 'Карт: ' : 'Сетів: ') + total}</p>
          </div>
          <p id="sets-owner-status" className="sets-state-note" hidden={distribution.ready}>{distribution.message}</p>
        </div>
        {message && <p id="sets-message" className="sets-message" role="status">{message}</p>}
        {data?.notice && <button type="button" id="sets-retry" className="sets-more" onClick={() => {
          setData(null); retry(attempt + 1);
        }}>Спробувати ще раз</button>}
        <ul ref={results} id="sets-results" className={setId ? 'sets-card-grid' : 'sets-grid'}
          aria-label={setId ? 'Карти сету' : 'Сети Pokémon'} aria-busy={!data} style={!data ? skeletonBack : undefined}>
          {!data && Array.from({length: setId ? 8 : 6}, (_, index) => <li key={index} aria-hidden="true"
            className={setId ? 'set-card-skeleton' : 'set-tile-skeleton'}><div /><span /></li>)}
          {detail && checked.slice(0, limit).map((entry, index) => <li key={entry.card.id} tabIndex={-1} data-set-result>
            <CardTile entry={entry} set={detail} owner={owner} quantity={quantity(entry.local)}
              selected={selectedVariants[gallery[index].wish?.key ?? '']} gallery={{items: gallery, index, readVariant, writeVariant}} eager={index < 4} />
          </li>)}
          {indexed?.items.slice(0, limit).map(({set, owned}, index, visible) => {
            const year = setYear(set);
            return <Fragment key={set.lang + ':' + set.id}>
              {showYears && (!index || year !== setYear(visible[index - 1].set)) && <li className="sets-year-break" role="presentation">
                <h2>{year || 'Рік невідомий'}</h2>
              </li>}
              <li tabIndex={-1} data-set-result><SetTile set={set} owned={owned} chinese={languageGroup === 'zh'} hash={hash} /></li>
            </Fragment>;
          })}
        </ul>
        {hasMore && <button ref={marker} type="button" id="sets-more" className="sets-more" onClick={() => {
          moreFocus.current = limit; loadMore();
        }}>Показати ще {Math.min(pageSize, total - limit)}</button>}
      </main>
      <Footer caption="Прогрес за викупленими картами Meest" sourcesId="sets-sources">
        {language !== 'ko' && <ExternalLink href="https://tcgdex.dev/">Дані TCGdex</ExternalLink>}
        <ExternalLink href="https://www.cardcorpus.com/docs/download">Дані CardCorpus (CC BY 4.0)</ExternalLink>
        {language === 'en' && <ExternalLink href="https://github.com/Vociferix/ptcgp-images">Зображення Pocket</ExternalLink>}
        {language === 'en' && setId === 'mep' && <ExternalLink href="https://limitlesstcg.com/cards/MEP/120">Зображення Limitless</ExternalLink>}
        {detail && releaseFor(detail)?.sources.map(url => <ExternalLink key={url} href={url}>
          {new URL(url).hostname === 'scrydex.com' ? 'Scrydex' : 'Каталог Pokémon'}
        </ExternalLink>)}
      </Footer>
      <BottomNav active="sets" hash={hash} language={languageGroup} />
    </>
  );
}
