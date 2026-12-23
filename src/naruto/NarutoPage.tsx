import { useEffect, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { accountLink } from '../account/navigation';
import { isNarutoPrivate, loadNarutoSets, refreshAccount, useAccount } from '../account/store';
import { CatalogSwitcher } from '../app/CatalogSwitcher';
import { isPlainLinkClick, route } from '../app/navigation';
import { Header } from '../app/Shell';
import { count, releaseMonth } from './catalog';
import type { NarutoSet, NarutoStats } from './catalog';
import { NarutoCards } from './NarutoCards';

const tabs = [
  ['cards', 'Карти'],
  ['sets', 'Сети й хвилі'],
  ['collection', 'Моя колекція'],
] as const;

type Tab = typeof tabs[number][0];
const sections = ['Tier 1', 'Tier 2', 'Tier 3', 'Tier 4', 'Extra (EX)', 'Спеціальні випуски', 'Промо'];

function setGroup(code: string) {
  if (/^T[1-4]/.test(code)) return 'Tier ' + code[1];
  if (/^EX\d/.test(code)) return 'Extra (EX)';
  if (/promo/i.test(code)) return 'Промо';
  return 'Спеціальні випуски';
}

function SetList({sets, open}: {sets: NarutoSet[]; open: (event: MouseEvent<HTMLAnchorElement>) => void}) {
  return <div className="naruto-set-list">
    {sections.map(section => {
      const releases = sets.filter(set => setGroup(set.code) === section);
      return releases.length > 0 && <section key={section}>
        <h2>{section}</h2>
        <ul className="naruto-set-grid">
          {releases.map(set => <li key={set.id}>
            <a href={route('naruto', '', {set: set.id})} onClick={open}>
              <span className="naruto-set-code">{set.code}</span>
              <strong>{set.name}</strong>
              <span className="naruto-set-meta">
                {set.month && <time dateTime={set.month}>{releaseMonth.format(new Date(set.month + '-01T00:00:00Z'))}</time>}
                <span>{count.format(set.owned)} / {count.format(set.total)} зібрано</span>
              </span>
              <progress max={set.total || 1} value={set.owned} aria-label={'Зібрано варіантів · ' + set.code} />
            </a>
          </li>)}
        </ul>
      </section>;
    })}
  </div>;
}

function CatalogFilters({sets, initial, set, missing, tab, apply}: {
  sets: NarutoSet[]; initial: string; set: string; missing: boolean; tab: 'cards' | 'collection';
  apply: (params: Record<string, string>) => void;
}) {
  const [query, setQuery] = useState(initial);
  function update(release: string, mode: string) {
    apply({...(tab === 'collection' && {tab}), ...(release && {set: release}), ...(mode === 'missing' && {view: mode}),
      ...(query.trim() && {q: query.trim()})});
  }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update(set, missing ? 'missing' : 'all');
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
      <select value={set} onChange={event => update(event.currentTarget.value, missing ? 'missing' : 'all')}>
        <option value="">Усі випуски</option>
        {sets.map(release => <option key={release.id} value={release.id}>
          {release.code === release.name ? release.name : release.code + ' · ' + release.name}
        </option>)}
      </select>
    </label>
    {tab === 'cards' && <label>
      <span>Наявність</span>
      <select value={missing ? 'missing' : 'all'} onChange={event => update(set, event.currentTarget.value)}>
        <option value="all">Усі карти</option>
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
  const view = tab === 'collection' ? 'owned' : params.get('view') === 'missing' ? 'missing' : 'all';
  const [stats, setStats] = useState<NarutoStats>();
  const [access, setAccess] = useState<'loading' | 'ready' | 'private' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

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
    {tab === 'sets' ? <SetList sets={stats.sets} open={open} /> : <>
      <CatalogFilters key={query} sets={stats.sets} initial={query} set={set} tab={tab} missing={view === 'missing'}
        apply={filters => navigate(route('naruto', '', filters))} />
      {selected && <div className="naruto-selected">
        <h2>{selected.name}</h2><span>{selected.code} · {count.format(selected.owned)} / {count.format(selected.total)} зібрано</span>
      </div>}
      <NarutoCards key={JSON.stringify([set, view, query])} release={set} view={view} query={query}
        onQuantityChange={() => setAttempt(value => value + 1)} />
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
  const section = tab === 'sets' ? 'sets' : 'cards';
  useEffect(() => {
    const sync = () => setSearch(location.search);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  function navigate(path: string) {
    const url = new URL(path, location.href);
    if (url.search === location.search) return;
    history.pushState(null, '', url);
    setSearch(url.search);
    window.scrollTo(0, 0);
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
