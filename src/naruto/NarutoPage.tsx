import { useEffect, useRef, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { useOpenScan } from '../account/scan/ScanDialog';
import { accountLink } from '../account/navigation';
import { isNarutoPrivate, loadNarutoSets, refreshAccount, useAccount } from '../account/store';
import { BottomNav } from '../app/BottomNav';
import { ScannerEmblem } from '../app/ScannerEmblem';
import { CatalogSwitcher } from '../app/CatalogSwitcher';
import { isPlainLinkClick, route } from '../app/navigation';
import { Header } from '../app/Shell';
import { count, finishName, releaseMonth } from './catalog';
import type { NarutoFacet, NarutoSet, NarutoStats } from './catalog';
import { NarutoCards } from './NarutoCards';
import { NarutoRarities } from './NarutoRarities';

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

function ReleaseCover({set, onExpired}: {set: NarutoSet; onExpired: () => void}) {
  const [failed, setFailed] = useState(false);
  const cover = set.cover;
  return <span className="naruto-release-cover">
    {cover && !failed ? <img src={cover} alt="" width="480" height="360" loading="lazy"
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

function CatalogFilters({sets, initial, set, missing, finish, finishes, personal, update}: {
  sets: NarutoSet[]; initial: string; set: string; missing: boolean;
  finish: string; finishes: NarutoFacet[]; personal: boolean;
  update: (values: Record<string, string>) => void;
}) {
  const [query, setQuery] = useState(initial);
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update({q: query.trim()});
  }
  return <form className="naruto-filters" role="search" onSubmit={search}>
    <label className="naruto-search">
      <span>Знайти карту</span>
      <input value={query} onChange={event => setQuery(event.currentTarget.value)}
        type="search" maxLength={100} placeholder="Код, персонаж або рідкість" enterKeyHint="search" />
    </label>
    <button className="naruto-primary" type="submit">Шукати</button>
    <label>
      <span>Сет або хвиля</span>
      <select value={set} onChange={event => update({set: event.currentTarget.value, rarity: '', q: query.trim()})}>
        <option value="">Усі випуски</option>
        {groupByYear(sets).map(([year, releases]) => <optgroup key={year} label={year}>
          {releases.map(release => <option key={release.id} value={release.id}>
            {release.code === release.name ? release.name : releaseCode(release.code) + ' · ' + release.name}
          </option>)}
        </optgroup>)}
      </select>
    </label>
    <label>
      <span>Фініш</span>
      <select value={finish} onChange={event => update({finish: event.currentTarget.value, q: query.trim()})}>
        <option value="">Усі фініші</option>
        {finishes.map(item => <option key={item.code} value={item.code}>{finishName(item.code)}</option>)}
      </select>
    </label>
    {!personal && <label>
      <span>Наявність</span>
      <select value={missing ? 'missing' : ''} onChange={event => update({view: event.currentTarget.value, q: query.trim()})}>
        <option value="">Усі карти</option>
        <option value="missing">Бракує в колекції</option>
      </select>
    </label>}
  </form>;
}

function NarutoCatalog({tab, locationSearch, navigate, open}: {
  tab: Tab; locationSearch: string; navigate: (path: string) => void; open: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const params = new URLSearchParams(locationSearch);
  const chosenSet = params.get('set') ?? '';
  const query = params.get('q') ?? '';
  const rarity = params.get('rarity') ?? '';
  const finish = params.get('finish') ?? '';
  const view = tab === 'collection' ? 'owned' : params.get('view') === 'missing' ? 'missing' : 'all';
  const [stats, setStats] = useState<NarutoStats>();
  const [access, setAccess] = useState<'loading' | 'ready' | 'private' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [scanRevision, setScanRevision] = useState(0);
  const openScan = useOpenScan();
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

  if (access === 'private') return <p className="naruto-message">Цей каталог Naruto доступний лише запрошеним акаунтам.</p>;
  if (!stats || access !== 'ready') return <div className="naruto-message" role="status">
    {access === 'error' ? <>
      <p>Не вдалося завантажити каталог Naruto.</p>
      <button className="naruto-primary" onClick={() => {setAccess('loading'); setAttempt(value => value + 1);}}>Спробувати ще</button>
    </> : 'Завантажую каталог Naruto…'}
  </div>;

  const selected = stats.sets.find(set => set.id === chosenSet);
  const set = selected?.id ?? '';
  function update(filters: Record<string, string>) {
    const next = {...(tab === 'collection' && {tab}), set, rarity, finish, q: query,
      view: view === 'missing' ? view : '', ...filters};
    navigate(route('naruto', '', Object.fromEntries(Object.entries(next).filter(([, value]) => value))));
  }
  return <>
    <div className="naruto-overview" aria-label="Каталог і колекція">
      <span><strong>{count.format(stats.total)}</strong> варіантів карт</span>
      <span><strong>{count.format(stats.sets.length)}</strong> випусків</span>
      <span><strong>{count.format(stats.owned)}</strong> зібрано · {count.format(stats.copies)} копій</span>
    </div>
    <nav className="naruto-tabs" aria-label="Розділи Naruto">
      {tabs.map(([key, label]) => <a key={key} href={route('naruto', '', key === 'cards' ? {} : {tab: key})}
        onClick={open} aria-current={tab === key ? 'page' : undefined}>{label}</a>)}
    </nav>
    {tab !== 'sets' && <button type="button" className="naruto-scan-trigger" onClick={openScan}>
      <ScannerEmblem /> ШІ-сканер
    </button>}
    {tab === 'sets' ? <SetList sets={stats.sets} other={params.get('series') === 'other'} open={open} onExpired={refreshCovers} /> : <>
      <CatalogFilters key={query} sets={stats.sets} initial={query} set={set} missing={view === 'missing'}
        finish={finish} finishes={stats.finishes} personal={tab === 'collection'} update={update} />
      {selected && <div className="naruto-selected">
        <ReleaseCover set={selected} key={selected.cover} onExpired={refreshCovers} />
        <div><h2>{selected.name}</h2><span>{releaseCode(selected.code)} · {count.format(selected.owned)} / {count.format(selected.total)} зібрано</span></div>
      </div>}
      <NarutoRarities facets={selected?.rarities ?? stats.rarities} selected={rarity}
        onSelect={code => update({rarity: code})} guide={!selected} />
      <NarutoCards key={JSON.stringify([set, view, query, rarity, finish, scanRevision])} release={set} view={view} query={query}
        rarity={rarity} finish={finish}
        onQuantityChange={() => setAttempt(value => value + 1)} />
    </>}
    <BottomNav catalog="naruto" active={tab === 'sets' ? 'sets' : tab === 'cards' ? 'card-catalog' : undefined} hash="" />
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
  const section = tab === 'sets' ? 'sets' : 'cards';
  useEffect(() => {
    const sync = () => setSearch(location.search);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  function navigate(path: string) {
    const url = new URL(path, location.href);
    if (url.search === location.search) return;
    const previous = new URLSearchParams(location.search);
    history.pushState(null, '', url);
    setSearch(url.search);
    if (['tab', 'series', 'set'].some(key => previous.get(key) !== url.searchParams.get(key))) window.scrollTo(0, 0);
  }
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (!isPlainLinkClick(event)) return;
    event.preventDefault();
    navigate(event.currentTarget.href);
  }
  return <>
    <Header catalog="naruto" active={tab === 'collection' ? undefined : section} />
    <main className="shell naruto-main">
      <CatalogSwitcher current="naruto" section={section} />
      <section className="naruto-hero" aria-labelledby="naruto-title">
        <h1 id="naruto-title">Naruto Kayou</h1>
        <p>Китайське видання</p>
      </section>
      {status === 'ready' && user ? <NarutoCatalog key={user.id} tab={tab} locationSearch={search} navigate={navigate} open={open} />
        : <div className="naruto-message" role="status">
          {status === 'guest' ? <>
            <p>Увійди у свій акаунт, щоб відкрити приватний каталог Naruto.</p>
            <a className="naruto-primary" href={accountLink()}>Увійти</a>
          </> : status === 'error' ? <>
            <p>Не вдалося перевірити сесію.</p>
            <button className="naruto-primary" onClick={() => void refreshAccount()}>Спробувати ще</button>
          </> : 'Перевіряю акаунт…'}
        </div>}
    </main>
  </>;
}
