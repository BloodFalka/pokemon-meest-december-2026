import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { accountLink } from '../account/navigation';
import { isNarutoPrivate, loadNarutoImages, loadNarutoSets, refreshAccount, useAccount } from '../account/store';
import { BottomNav } from '../app/BottomNav';
import { CardFilterDrawer, CardFilterIcon } from '../app/CardFilterDrawer';
import { CardSearchForm, CardSearchHero } from '../app/CardSearchHero';
import { CatalogSwitcher } from '../app/CatalogSwitcher';
import { isPlainLinkClick, route } from '../app/navigation';
import { Header } from '../app/Shell';
import '../styles/sets.css';
import { count, finishName, releaseMonth } from './catalog';
import type { NarutoSet, NarutoStats } from './catalog';
import { NarutoCards } from './NarutoCards';
import { NarutoRarities } from './NarutoRarities';
import { narutoRarity } from './rarities';

const tabs = [
  ['cards', 'Карти'],
  ['sets', 'Сети й хвилі'],
  ['collection', 'Моя колекція'],
] as const;

type Tab = typeof tabs[number][0];
const mainWave = /^T([1-4])W([1-9]\d*)$/;
const blisterWave = /^BlisterT([1-4])W([1-9]\d*)$/;
const wavePlural = new Intl.PluralRules('uk-UA');

function waveCount(waves: number) {
  const form = wavePlural.select(waves);
  return count.format(waves) + (form === 'one' ? ' хвиля' : form === 'few' ? ' хвилі' : ' хвиль');
}

function releaseCode(code: string) {
  const main = mainWave.exec(code);
  if (main) return code + ' · Tier ' + main[1] + ' · хвиля ' + main[2];
  const blister = blisterWave.exec(code);
  return blister ? 'Блістер · Tier ' + blister[1] + ' · хвиля ' + blister[2] : code;
}

function groupByYear(sets: NarutoSet[]) {
  const years = new Map<string, NarutoSet[]>();
  const ordered = [...sets].sort((a, b) => (b.month ?? '').localeCompare(a.month ?? ''));
  for (const set of ordered) {
    const year = set.month?.slice(0, 4) ?? 'Дата невідома';
    const releases = years.get(year);
    if (releases) releases.push(set);
    else years.set(year, [set]);
  }
  return [...years];
}

function ReleaseCover({set, onExpired, eager = false}: {set: NarutoSet; onExpired: () => void; eager?: boolean}) {
  const [failed, setFailed] = useState(false);
  const cover = set.cover;
  return <span className="naruto-release-cover">
    {cover && !failed ? <img src={cover} alt="" width="480" height="360" loading={eager ? 'eager' : 'lazy'}
      decoding="async" referrerPolicy="no-referrer" onError={() => {
        setFailed(true);
        if (Number(new URL(cover).searchParams.get('expires')) * 1000 <= Date.now() + 30_000) onExpired();
      }} /> : <span className="naruto-release-placeholder">
      <span aria-hidden="true">{set.code}</span><small>{set.code === 'Promo' ? 'Промокарти' : 'Фото упаковки відсутнє'}</small>
    </span>}
  </span>;
}

function SetList({sets, other, open, onExpired}: {
  sets: NarutoSet[]; other: boolean; open: (event: MouseEvent<HTMLAnchorElement>) => void; onExpired: () => void;
}) {
  const waves = sets.filter(set => mainWave.test(set.code));
  const extras = sets.filter(set => !mainWave.test(set.code));
  return <div className="naruto-set-list">
    <nav className="naruto-release-tabs" aria-label="Тип випуску">
      <a href={route('naruto', '', {tab: 'sets'})} aria-current={other ? undefined : 'page'} onClick={open}>
        Основні хвилі <small>{waveCount(waves.length)}</small>
      </a>
      <a href={route('naruto', '', {tab: 'sets', series: 'other'})} aria-current={other ? 'page' : undefined} onClick={open}>
        Інші випуски <small>{count.format(extras.length)}</small>
      </a>
    </nav>
    {groupByYear(other ? extras : waves).map(([year, releases]) => <section key={year}>
      <h2>{year}</h2>
      <ul className="naruto-set-grid">
        {releases.map(set => <li key={set.id}>
          <a href={route('naruto', '', {set: set.id})} onClick={open}>
            <ReleaseCover set={set} key={set.cover} onExpired={onExpired} />
            <span className="naruto-set-code">{releaseCode(set.code)}</span>
            <strong>{set.name}</strong>
            <span className="naruto-set-meta">
              {set.month && <time dateTime={set.month}>{releaseMonth.format(new Date(set.month + '-01T00:00:00Z'))}</time>}
              <span>{count.format(set.owned)} / {count.format(set.total)} зібрано</span>
            </span>
            <progress max={set.total || 1} value={set.owned} aria-label={'Зібрано варіантів · ' + set.code} />
          </a>
        </li>)}
      </ul>
    </section>)}
  </div>;
}

const featuredPrints = ['e4a0f6d8e310b6f3e636fae46392c4ef', 'cc186dffb800086c72a85d58eb9541c6'];
const emptyFilters = {set: '', rarity: '', finish: '', view: '', back: ''};
type NarutoFilters = typeof emptyFilters;

function NarutoFilterForm({stats, initial, personal, mobile = false, onApply}: {
  stats: NarutoStats; initial: NarutoFilters; personal: boolean; mobile?: boolean; onApply: (filters: NarutoFilters) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const rarities = stats.sets.find(set => set.id === draft.set)?.rarities ?? stats.rarities;
  const ordered = [...rarities].sort((a, b) => narutoRarity(b.code).rank - narutoRarity(a.code).rank || a.code.localeCompare(b.code));
  const backs = stats.sets.find(set => set.id === draft.set)?.backs ?? stats.backs;
  return <form className={mobile ? 'card-filter-form-mobile' : undefined} onSubmit={event => {
    event.preventDefault();
    onApply(draft);
  }}>
    <div className="card-filter-fields">
      <fieldset className="card-filter-section">
        <legend>Сет або хвиля</legend>
        <div className="sets-select"><select aria-label="Сет або хвиля" value={draft.set}
          onChange={event => setDraft({...draft, set: event.currentTarget.value, rarity: ''})}>
          <option value="">Усі випуски</option>
          {groupByYear(stats.sets).map(([year, releases]) => <optgroup key={year} label={year}>
            {releases.map(release => <option key={release.id} value={release.id}>
              {release.code === release.name ? release.name : releaseCode(release.code) + ' · ' + release.name}
            </option>)}
          </optgroup>)}
        </select></div>
      </fieldset>
      <fieldset className="card-filter-section">
        <legend>Рідкість</legend>
        <div className="sets-select"><select aria-label="Рідкість" value={draft.rarity}
          onChange={event => setDraft({...draft, rarity: event.currentTarget.value})}>
          <option value="">Усі рідкості</option>
          {ordered.map(({code, total}) => <option key={code} value={code}>
            {code} · {narutoRarity(code).label} · {count.format(total)}
          </option>)}
        </select></div>
      </fieldset>
      <fieldset className="card-filter-section">
        <legend>Фініш</legend>
        <div className="sets-select"><select aria-label="Фініш" value={draft.finish}
          onChange={event => setDraft({...draft, finish: event.currentTarget.value})}>
          <option value="">Усі фініші</option>
          {stats.finishes.map(item => <option key={item.code} value={item.code}>{finishName(item.code)}</option>)}
        </select></div>
      </fieldset>
      <fieldset className="card-filter-section">
        <legend>Фото карти</legend>
        <label className="card-filter-choice">
          <input type="checkbox" checked={draft.back === '1'}
            onChange={event => setDraft({...draft, back: event.currentTarget.checked ? '1' : ''})} />
          Є скан звороту <span className="sets-scope-count">{count.format(backs)}</span>
        </label>
      </fieldset>
      {!personal && <fieldset className="card-filter-section">
        <legend>Моя колекція</legend>
        <div className="sets-select"><select aria-label="Моя колекція" value={draft.view}
          onChange={event => setDraft({...draft, view: event.currentTarget.value})}>
          <option value="">Усі карти</option>
          <option value="owned">Є в колекції</option>
          <option value="missing">Бракує в колекції</option>
          <option value="favorites">В обраному</option>
        </select></div>
      </fieldset>}
    </div>
    <footer className="card-filter-actions">
      <button className="card-filter-apply" type="submit">{mobile ? 'Показати карти' : 'Застосувати'}</button>
      <button className="card-filter-reset" type="button" disabled={!Object.values(draft).some(Boolean)}
        onClick={() => setDraft(emptyFilters)}>Скинути все</button>
    </footer>
  </form>;
}

function NarutoCatalog({tab, locationSearch, navigate, open}: {
  tab: Tab; locationSearch: string; navigate: (path: string, replace?: boolean) => void; open: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const params = new URLSearchParams(locationSearch);
  const chosenSet = params.get('set') ?? '';
  const query = params.get('q') ?? '';
  const rarity = params.get('rarity') ?? '';
  const finish = params.get('finish') ?? '';
  const back = params.get('back') === '1' ? '1' : '';
  const requestedView = params.get('view');
  const view = tab === 'collection' ? 'owned' : requestedView === 'owned' || requestedView === 'missing' || requestedView === 'favorites' ? requestedView : 'all';
  const [input, setInput] = useState(query);
  const [featured, setFeatured] = useState<(string | null)[]>([]);
  const [stats, setStats] = useState<NarutoStats>();
  const [access, setAccess] = useState<'loading' | 'ready' | 'private' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [scanRevision, setScanRevision] = useState(0);
  useEffect(() => {
    const sync = () => {setAttempt(value => value + 1); setScanRevision(value => value + 1);};
    window.addEventListener('naruto-collection-changed', sync);
    return () => window.removeEventListener('naruto-collection-changed', sync);
  }, []);
  const refreshedCovers = useRef(0);
  function refreshCovers() {
    if (Date.now() - refreshedCovers.current < 60_000) return;
    refreshedCovers.current = Date.now();
    setAttempt(value => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadNarutoSets(controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setStats(data);
      setAccess('ready');
    }, error => {
      if (!controller.signal.aborted) setAccess(current => isNarutoPrivate(error) ? 'private' : current === 'ready' ? current : 'error');
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (access !== 'ready') return;
    const controller = new AbortController();
    void Promise.all(featuredPrints.map(id => loadNarutoImages(id, controller.signal)
      .then(photo => photo.front, () => null))).then(images => {
      if (!controller.signal.aborted) setFeatured(images);
    });
    return () => controller.abort();
  }, [access]);

  const selected = stats?.sets.find(set => set.id === chosenSet);
  const set = selected?.id ?? chosenSet;
  const availability = tab === 'collection' || view === 'all' ? '' : view;
  const update = useCallback((filters: Record<string, string>, replace = false) => {
    const next = {...(tab === 'collection' && {tab}), set, rarity, finish, back, q: query, view: availability, ...filters};
    navigate(route('naruto', '', Object.fromEntries(Object.entries(next).filter(([, value]) => value))), replace);
  }, [tab, set, rarity, finish, back, query, availability, navigate]);

  useEffect(() => {setInput(query);}, [query]);
  useEffect(() => {
    const text = input.trim();
    if (tab === 'sets' || text === query) return;
    const timer = window.setTimeout(() => update({q: text}, true), 330);
    return () => window.clearTimeout(timer);
  }, [input, query, tab, update]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update({q: input.trim()}, true);
  }

  const search = tab !== 'sets' && access === 'ready' ? {value: input, placeholder: 'Код або персонаж',
    change: setInput, submit, scanHref: route('naruto', '', {scan: '1', ...(set && {set})}), scanDialog: true} : undefined;
  const hero = selected && search ? <section className="sets-hero sets-hero-detail naruto-set-hero" aria-labelledby="naruto-title">
    <div className="sets-hero-copy">
      <a className="sets-back" href={route('naruto', '', {tab: 'sets', ...(!mainWave.test(selected.code) && {series: 'other'})})}
        onClick={open}>← Усі випуски</a>
      <p className="sets-kicker">
        <span className="sets-kicker-code">{releaseCode(selected.code)}</span>
        {selected.month && <time dateTime={selected.month}>{releaseMonth.format(new Date(selected.month + '-01T00:00:00Z'))}</time>}
      </p>
      <h1 id="naruto-title">{selected.name}</h1>
      <div className="sets-progress">
        <div className="sets-progress-label"><strong>{count.format(selected.owned)} / {count.format(selected.total)}</strong> Зібрано</div>
        <progress max={selected.total || 1} value={selected.owned} aria-label={'Прогрес · ' + selected.code} />
      </div>
    </div>
    <div className="sets-hero-art"><ReleaseCover set={selected} key={selected.cover} onExpired={refreshCovers} eager /></div>
    <div className="naruto-set-search"><CardSearchForm search={search} /></div>
  </section> : <CardSearchHero id="naruto-title" title="Naruto Kayou" search={search}
    artwork={featured.flatMap((url, i) => url ? [<img key={i} src={url} alt="" width="110" height="154"
      decoding="async" referrerPolicy="no-referrer" />] : [])} />;

  if (access === 'private') return <>{hero}<p className="naruto-message">Цей каталог Naruto доступний лише запрошеним акаунтам.</p></>;
  if (!stats || access !== 'ready') return <>{hero}<div className="naruto-message" role="status">
    {access === 'error' ? <>
      <p>Не вдалося завантажити каталог Naruto.</p>
      <button className="naruto-primary" onClick={() => {setAccess('loading'); setAttempt(value => value + 1);}}>Спробувати ще</button>
    </> : 'Завантажую каталог Naruto…'}
  </div></>;

  const filters = {set, rarity, finish, view: availability, back};
  const backs = selected?.backs ?? stats.backs;
  const filterCount = Object.values(filters).filter(Boolean).length;
  const filterKey = JSON.stringify(filters);
  const apply = (values: NarutoFilters) => update({...values, q: input.trim()});
  return <>
    {hero}
    <div className="naruto-overview" aria-label="Каталог і колекція">
      <span><strong>{count.format(stats.total)}</strong> варіантів карт</span>
      <span><strong>{count.format(stats.sets.length)}</strong> випусків</span>
      <span><strong>{count.format(stats.owned)}</strong> зібрано · {count.format(stats.copies)} копій</span>
    </div>
    <nav className="naruto-tabs" aria-label="Розділи Naruto">
      {tabs.map(([key, label]) => <a key={key} href={route('naruto', '', key === 'cards' ? {} : {tab: key})}
        onClick={open} aria-current={tab === key ? 'page' : undefined}>{label}</a>)}
    </nav>
    {tab === 'sets' ? <>
      <SetList sets={stats.sets} other={params.get('series') === 'other'} open={open} onExpired={refreshCovers} />
      <BottomNav catalog="naruto" active="sets" hash="" />
    </> : <>
      <div className="card-search-layout">
        <aside className="card-filter-sidebar" aria-label="Фільтри карт Naruto">
          <h2><CardFilterIcon />Фільтри</h2>
          <NarutoFilterForm key={filterKey} stats={stats} initial={filters} personal={tab === 'collection'} onApply={apply} />
        </aside>
        <div className="card-search-results">
          {(backs > 0 || back) && <button className="naruto-back-filter" type="button" aria-pressed={back === '1'}
            onClick={() => update({back: back ? '' : '1', q: input.trim()})}>
            Зі сканом звороту <small>{count.format(backs)}</small>
          </button>}
          <NarutoRarities facets={selected?.rarities ?? stats.rarities} selected={rarity}
            onSelect={code => update({rarity: code, q: input.trim()})} guide={!selected} quickFilters={!!selected} />
          <NarutoCards key={JSON.stringify([filterKey, tab, query, scanRevision])} release={set} view={view} query={query}
            rarity={rarity} finish={finish} back={back} onPersonalChange={() => setAttempt(value => value + 1)} />
        </div>
      </div>
      <CardFilterDrawer count={filterCount} placeTrigger={action =>
        <BottomNav catalog="naruto" active={tab === 'cards' ? 'card-catalog' : undefined} hash="" action={action} />
      }>{close => <NarutoFilterForm stats={stats} initial={filters} personal={tab === 'collection'} mobile onApply={values => {
        apply(values);
        close();
      }} />}</CardFilterDrawer>
    </>}
  </>;
}

function getTab(search: string): Tab {
  const tab = new URLSearchParams(search).get('tab');
  return tab === 'sets' || tab === 'collection' ? tab : 'cards';
}

export function NarutoPage() {
  const {status, user} = useAccount();
  const [search, setSearch] = useState(location.search);
  const tab = getTab(search);
  const browsingSets = tab === 'sets';
  const section = browsingSets || new URLSearchParams(search).has('set') ? 'sets' : 'cards';
  useEffect(() => {
    const sync = () => setSearch(location.search);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  const navigate = useCallback((path: string, replace = false) => {
    const url = new URL(path, location.href);
    if (url.search === location.search) return;
    const previous = new URLSearchParams(location.search);
    if (replace) history.replaceState(history.state, '', url);
    else history.pushState(null, '', url);
    setSearch(url.search);
    if (['tab', 'series', 'set'].some(key => previous.get(key) !== url.searchParams.get(key))) window.scrollTo(0, 0);
  }, []);
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (!isPlainLinkClick(event)) return;
    event.preventDefault();
    navigate(event.currentTarget.href);
  }
  return <>
    <Header catalog="naruto" active={tab === 'collection' ? undefined : browsingSets ? 'sets' : 'cards'} />
    <main className="shell naruto-main">
      <CatalogSwitcher current="naruto" section={section} />
      {status === 'ready' && user ? <NarutoCatalog key={user.id} tab={tab} locationSearch={search} navigate={navigate} open={open} />
        : <><CardSearchHero id="naruto-title" title="Naruto Kayou" /><div className="naruto-message" role="status">
          {status === 'guest' ? <>
            <p>Увійди у свій акаунт, щоб відкрити приватний каталог Naruto.</p>
            <a className="naruto-primary" href={accountLink()}>Увійти</a>
          </> : status === 'error' ? <>
            <p>Не вдалося перевірити сесію.</p>
            <button className="naruto-primary" onClick={() => void refreshAccount()}>Спробувати ще</button>
          </> : 'Перевіряю акаунт…'}
        </div></>}
    </main>
  </>;
}
