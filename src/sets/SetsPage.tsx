import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BottomNav } from '../app/BottomNav';
import { Header, Footer, ExternalLink } from '../app/Shell';
import { route, useLocationHash } from '../app/navigation';
import { cardPhotos } from '../data/card-photos';
import { publicAsset } from '../data/format';
import { useDistribution } from '../distribution/useDistribution';
import { CardTile, SetArt, SetProgress, SetTile } from './SetCards';
import { collected, dateLabel, filterChecklist, filterSetIndex, fold, readSetRoute, releaseFor, setEntries, setLogo, setName } from './catalog';
import { languageLabels } from './models';
import type { Language, LocalCard, SetOwner, SetResults, SetScope, SetSort } from './models';
import { loadIndex, loadSet } from './tcgdex';

const languages: [Language, string][] = [['ja', 'Японські'], ['en', 'Англійські'], ['zh', 'Китайські'], ['ko', 'Корейські']];
const indexSort: [SetSort, string][] = [['new', 'Спочатку нові'], ['old', 'Спочатку давні'], ['name', 'За назвою'], ['owned', 'Найбільше зібрано']];
const detailSort: [SetSort, string][] = [['number', 'За номером'], ['name', 'За назвою']];

export function SetsPage() {
  const [{language, setId, languageGroup}] = useState(() => readSetRoute(location.search));
  const hash = useLocationHash();
  const distribution = useDistribution();
  const pageSize = setId ? 36 : 24;
  const [owner, setOwner] = useState<SetOwner>('all');
  const [scope, setScope] = useState<SetScope>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SetSort>(setId ? 'number' : 'new');
  const [limit, setLimit] = useState(pageSize);
  const [data, setData] = useState<SetResults | null>(null);
  const [attempt, retry] = useState(0);
  const results = useRef<HTMLUListElement>(null);
  const moreFocus = useRef<number | null>(null);
  const detail = data?.kind === 'detail' ? data.set : undefined;
  const entries = useMemo(() => detail ? setEntries(detail) : [], [detail]);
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
  useLayoutEffect(() => {
    if (moreFocus.current === null) return;
    const item = results.current?.children[moreFocus.current] as HTMLElement | undefined;
    item?.focus({preventScroll: true});
    moreFocus.current = null;
  }, [limit]);

  const quantity = (card?: LocalCard) => collected(card, owner, distribution.assignments);
  const filters = {scope, query, sort, quantity};
  const indexed = data?.kind === 'index' ? filterSetIndex(data.sets, filters) : null;
  const checked = detail ? filterChecklist(entries, detail, filters) : [];
  const total = indexed?.items.length ?? checked.length;
  const kicker = detail ? [detail.id, languageLabels[detail.lang], dateLabel(detail.releaseDate)].filter(Boolean).join(' · ')
    : 'Pokémon Trading Card Game';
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
    : 'Завантажую дані TCGdex…';

  return (
    <>
      <Header />
      <main className="shell sets-main">
        <section className="sets-hero" aria-labelledby="sets-title">
          <div className="sets-hero-copy">
            {setId && <a id="sets-back" className="sets-back" href={route('sets', hash, {lang: languageGroup})}>← Усі сети</a>}
            <p id="sets-kicker" className="sets-kicker">{kicker}</p>
            <h1 id="sets-title">{title}</h1>
            {description && <p id="sets-description">{description}</p>}
            {detail && <SetProgress entries={entries} quantity={quantity} />}
          </div>
          <div id="sets-hero-art" className="sets-hero-art" aria-hidden="true">
            {detail ? <SetArt src={setLogo(detail)} fallback={detail.id.toUpperCase()} imageClass="sets-hero-logo" codeClass="sets-hero-code" lazy={false} />
              : !setId && ['132/103', '164/103', '139/103'].map(number => {
                const photo = cardPhotos['M6a ' + number];
                return photo && <img key={number} src={publicAsset(photo.thumb ?? photo.url)} alt="" decoding="async" />;
              })}
          </div>
        </section>

        <div className="sets-tools">
          {!setId && <nav id="sets-languages" className="sets-switch" aria-label="Мова сету">
            {languages.map(([key, label]) => <a key={key} data-sets-lang={key} href={route('sets', hash, {lang: key})}
              aria-current={languageGroup === key ? 'page' : undefined}>{label}</a>)}
          </nav>}
          <div className="sets-filters">
            <label className="search">
              <span id="sets-search-label" className="visually-hidden">{setId ? 'Знайти карту' : 'Знайти сет'}</span>
              <span className="search-mark" aria-hidden="true" />
              <input id="sets-search" type="search" placeholder={setId ? 'Назва або номер карти' : 'Назва або код сету'} autoComplete="off"
                value={query} onChange={event => { setQuery(event.currentTarget.value); setLimit(pageSize); }} />
            </label>
            <label className="sets-select">
              <span className="visually-hidden">Сортування</span>
              <select id="sets-sort" value={sort} onChange={event => { setSort(event.currentTarget.value as SetSort); setLimit(pageSize); }}>
                {(setId ? detailSort : indexSort).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="sets-select">
              <span className="visually-hidden">Власник</span>
              <select id="sets-owner" value={owner} onChange={event => { setOwner(event.currentTarget.value as SetOwner); setLimit(pageSize); }}>
                <option value="all">Уся колекція</option>
                <option value="max" disabled={!distribution.ready}>Макс</option>
                <option value="anton" disabled={!distribution.ready}>Антон</option>
              </select>
            </label>
          </div>
          <div className="sets-results-bar">
            <div id="sets-scope" className="sets-switch sets-switch-subtle" role="group" aria-label="Наявність">
              {scopes.map(([key, label]) => <button type="button" key={key} data-scope={key} aria-pressed={scope === key}
                onClick={() => { setScope(key); setLimit(pageSize); }}>{label}</button>)}
            </div>
            <p id="sets-result-count" role="status">{data && (setId ? 'Карт: ' : 'Сетів: ') + total}</p>
          </div>
          <p id="sets-owner-status" className="sets-state-note" hidden={distribution.ready}>{distribution.message}</p>
        </div>
        {message && <p id="sets-message" className="sets-message" role="status">{message}</p>}
        {data?.notice && <button type="button" id="sets-retry" className="sets-more" onClick={() => {
          setData(null); retry(attempt + 1);
        }}>Спробувати ще раз</button>}
        <ul ref={results} id="sets-results" className={setId ? 'sets-card-grid' : 'sets-grid'}
          aria-label={setId ? 'Карти сету' : 'Сети Pokémon'} aria-busy={!data}>
          {detail && checked.slice(0, limit).map(entry => <li key={entry.card.id} tabIndex={-1}>
            <CardTile entry={entry} set={detail} owner={owner} quantity={quantity(entry.local)} />
          </li>)}
          {indexed?.items.slice(0, limit).map(({set, owned}) => <li key={set.lang + ':' + set.id} tabIndex={-1}>
            <SetTile set={set} owned={owned} chinese={languageGroup === 'zh'} hash={hash} />
          </li>)}
        </ul>
        {total > limit && <button type="button" id="sets-more" className="sets-more" onClick={() => {
          moreFocus.current = limit; setLimit(limit + pageSize);
        }}>Показати ще {Math.min(pageSize, total - limit)}</button>}
      </main>
      <Footer caption="Прогрес за викупленими картами Meest" sourcesId="sets-sources">
        {language !== 'ko' && <ExternalLink href="https://tcgdex.dev/">Дані TCGdex</ExternalLink>}
        {(language === 'ko' || language === 'ja') &&
          <ExternalLink href="https://www.cardcorpus.com/docs/download">Дані CardCorpus (CC BY 4.0)</ExternalLink>}
        {detail && releaseFor(detail)?.sources.map(url => <ExternalLink key={url} href={url}>
          {new URL(url).hostname === 'scrydex.com' ? 'Scrydex' : 'Каталог Pokémon'}
        </ExternalLink>)}
      </Footer>
      <BottomNav active="sets" hash={hash} language={languageGroup} />
    </>
  );
}
