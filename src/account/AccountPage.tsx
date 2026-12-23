import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { BottomNav } from '../app/BottomNav';
import { CatalogIcon } from '../app/CatalogIcon';
import { CatalogSwitcher } from '../app/CatalogSwitcher';
import type { Catalog } from '../app/CatalogSwitcher';
import { Placeholder } from '../app/Placeholder';
import { Header } from '../app/Shell';
import { route, useLocationHash } from '../app/navigation';
import { cardPhotos } from '../data/card-photos';
import { NarutoCards } from '../naruto/NarutoCards';
import type { NarutoProfileStats } from '../naruto/catalog';
import { CardThumbnail } from '../viewer/CardThumbnail';
import { usePrices } from '../app/currency';
import { savedVariant } from '../cards/savedCardFilters';
import { SavedCardList, useSavedCatalog } from '../cards/SavedCardList';
import { useCardLayout } from '../cards/libraryView';
import { preferredMarketPrice } from '../data/cardVariants';
import { wishKey } from '../wishlist/store';
import { Heart } from '../wishlist/WishButton';
import { CollectionShare } from './CollectionActions';
import { CollectorNotice } from './CollectorControls';
import { AvatarImage } from './AvatarImage';
import { CollectionPriceHistory, CollectionWeeklyChange, useCollectionHistory } from './CollectionPriceHistory';
import { ProfileAvatar } from './ProfileAvatar';
import { ProfilePreferences } from './ProfilePreferences';
import { accountReturn, scanReturn, setsHome } from './navigation';
import { authenticate, loadNarutoProfile, signOut, useAccount } from './store';
import type { CollectorUser, SavedCard } from './store';

const art = ['139/103', '132/103', '164/103'].map(number => cardPhotos['M6a ' + number]);
const profileLinks = [
  {view: 'cards', label: 'Покупки', path: 'M3 8.5 12 4l9 4.5v9L12 22l-9-4.5v-9Zm0 0 9 4.5 9-4.5M12 13v9M7.5 6.25l9 4.5'},
  {view: 'binder', label: 'Альбом', path: 'M12 6C9.5 4.5 7.5 4 3 4v14c4 0 6.5.5 9 2m0-14c2.5-1.5 4.5-2 9-2v14c-4 0-6.5.5-9 2m0-14v14M6 9h3m6 0h3'},
  {view: 'lots', label: 'Лоти Mercari', path: 'M5 8h14l2 12H3L5 8Zm4 0V6a3 3 0 1 1 6 0v2'},
];
const statLabels = ['Різних карт', 'Усього копій', 'Сетів', 'В обраному'];
const profileTabs = [
  {id: 'collection', label: 'Колекція'},
  {id: 'favorites', label: 'Обране'},
  {id: 'value', label: 'Вартість'},
] as const;
type ProfileTab = typeof profileTabs[number]['id'];
type Mode = 'login' | 'register';

function AccountArt() {
  return <aside className="account-art">
    <div className="account-art-cards" aria-hidden="true">
      {art.map((photo, index) => <CardThumbnail key={photo.url} photo={photo} className={'account-art-card account-art-card-' + index}
        width={240} height={336} eager />)}
    </div>
    <div className="account-art-copy">
      <p>Твоя колекція Pokémon</p>
      <span>Відстежуй, що вже є, і зберігай карти, які хочеш знайти.</span>
    </div>
  </aside>;
}

function AccessForm({returnPath, scan}: {returnPath: string; scan: boolean}) {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const registering = mode === 'register';
  const passwordType = showPasswords ? 'text' : 'password';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password') ?? '');
    const confirmation = String(data.get('confirmation') ?? '');
    if (registering && password !== confirmation) {
      setError('Паролі не збігаються.');
      event.currentTarget.querySelector<HTMLInputElement>('[name="confirmation"]')?.focus();
      return;
    }
    setSaving(true);
    setError('');
    try {
      await authenticate(mode, {email, password, ...(registering ? {nickname: String(data.get('nickname') ?? ''), confirmation} : {})});
      location.replace(scan ? scanReturn(returnPath) : returnPath);
    } catch (failure) {
      setError(failure instanceof Error && failure.name === 'Error' && !(failure instanceof TypeError)
        ? failure.message : 'Не вдалося підключитися. Спробуй ще раз.');
      setSaving(false);
    }
  }

  return <div className="account-access">
    <AccountArt />
    <section className="account-form-panel" aria-labelledby="account-title">
      <div className="account-form-content">
        <div className="account-switch" role="group" aria-label="Доступ до акаунта">
          {([['login', 'Вхід'], ['register', 'Реєстрація']] as const).map(([key, label]) =>
            <button key={key} type="button" aria-pressed={mode === key} disabled={saving} onClick={() => {
              setMode(key);
              setShowPasswords(false);
              setError('');
            }}>{label}</button>)}
        </div>
        <h1 id="account-title">{registering ? 'Створи акаунт' : 'Вітаємо знову'}</h1>
        <p className="account-subtitle">{scan ? 'Після входу відкриється сканер карт.' : registering
          ? 'Твій прогрес буде з тобою на будь-якому пристрої.' : 'Увійди, щоб продовжити збирати карти.'}</p>
        <form className="account-form" onSubmit={submit} key={mode}>
          {registering && <label>Нікнейм<input name="nickname" autoComplete="nickname" minLength={2} maxLength={32} required /></label>}
          <label>Імейл<input name="email" type="email" autoComplete="username" maxLength={254}
            value={email} onChange={event => setEmail(event.currentTarget.value)} required /></label>
          <div className="account-password-field"><label htmlFor="account-password">Пароль</label><span className="account-password">
            <input id="account-password" name="password" type={passwordType} autoComplete={registering ? 'new-password' : 'current-password'}
              minLength={registering ? 8 : undefined}
              pattern={registering ? String.raw`(?=.*\p{Ll})(?=.*\p{Lu})(?=.*\p{Nd})(?=.*[\p{P}\p{S}]).*` : undefined} maxLength={128} aria-describedby={registering ? 'account-password-hint' : undefined} required />
            <button type="button" aria-pressed={showPasswords} aria-label={showPasswords ? 'Приховати пароль' : 'Показати пароль'}
              onClick={() => setShowPasswords(!showPasswords)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none"
                stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
              <path d="M2 12s3.7-6 10-6 10 6 10 6-3.7 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" />
              {showPasswords && <path d="m4 3 16 18" />}
            </svg></button>
          </span>{registering && <small id="account-password-hint">Від 8 символів, мала й велика літера, цифра та спецсимвол.</small>}</div>
          {registering && <label>Повтори пароль<input name="confirmation" type={passwordType} autoComplete="new-password" maxLength={128} required /></label>}
          {error && <p className="account-error" role="alert">{error}</p>}
          <button className="account-primary" type="submit" disabled={saving}>
            {saving ? 'Зачекай…' : registering ? 'Зареєструватися' : 'Увійти'}
          </button>
        </form>
      </div>
    </section>
  </div>;
}

function ProfileLinks({returnPath}: {returnPath: string}) {
  const {hash} = new URL(returnPath, location.origin);
  return <nav className="profile-links" aria-label="Покупки й альбом">
    {profileLinks.map(({view, label, path}) => <a className="profile-link" key={view}
      href={route('purchases', hash, view === 'cards' ? {} : {view})}>
      <span className="profile-link-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.65"
          strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
      </span>
      <span>{label}</span>
      <svg className="profile-link-arrow" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>
    </a>)}
  </nav>;
}

function useCollectionValue(owned: SavedCard[], catalog: ReturnType<typeof useSavedCatalog>, loading: boolean) {
  const {currency, convertPrice, formatPrice} = usePrices();
  let priced = 0;
  const sums = {USD: 0, EUR: 0};
  const pricedCurrencies = new Set<keyof typeof sums>();
  for (const {card, quantity} of owned) {
    const hit = catalog.cards?.get(wishKey(card.lang, card.set, card.cardId));
    const price = preferredMarketPrice(savedVariant(hit, card), card.lang);
    if (!price) continue;
    sums[price.currency] += price.amount * quantity;
    priced += quantity;
    pricedCurrencies.add(price.currency);
  }
  const parts = [...pricedCurrencies].map(from => ({from, value: sums[from], converted: convertPrice(sums[from], from)}));
  const total = parts.every(({converted}) => converted !== undefined)
    ? [formatPrice(parts.reduce((sum, part) => sum + (part.converted ?? 0), 0), {from: currency})]
    : parts.map(({from, value}) => formatPrice(value, {from}));
  const pending = loading || (owned.length > 0 && catalog.loading);

  return {priced, total, pending};
}

function Profile({user, cards, returnPath, game, gameHref, setGame}: {
  user?: CollectorUser; cards: ReadonlyMap<string, SavedCard>; returnPath: string;
  game: Catalog; gameHref: (catalog: Catalog) => string; setGame: (catalog: Catalog) => void;
}) {
  const [requestedView, setView] = useState<ProfileTab>('collection');
  const naruto = game === 'naruto';
  const view = naruto && requestedView === 'value' ? 'collection' : requestedView;
  const tabs = naruto ? profileTabs.slice(0, 2) : profileTabs;
  const owner = naruto ? user?.id : undefined;
  const [narutoSummary, setNarutoSummary] = useState<{owner: string; stats?: NarutoProfileStats}>();
  const [narutoAttempt, setNarutoAttempt] = useState(0);
  const narutoStats = narutoSummary?.owner === owner ? narutoSummary?.stats : undefined;
  const narutoError = Boolean(owner && narutoSummary?.owner === owner && !narutoStats);
  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    void loadNarutoProfile(controller.signal).then(stats => {
      if (!controller.signal.aborted) setNarutoSummary({owner, stats});
    }).catch(() => {
      if (!controller.signal.aborted) setNarutoSummary({owner});
    });
    return () => controller.abort();
  }, [owner, narutoAttempt]);
  const refreshNaruto = () => setNarutoAttempt(value => value + 1);
  const logoutDialog = useRef<HTMLDialogElement>(null);
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const loading = !user;
  const layout = useCardLayout();
  const entries = naruto ? [] : [...cards.values()];
  const owned = entries.filter(entry => entry.quantity > 0);
  const favorites = entries.filter(entry => entry.favorite);
  const distinct = new Set(owned.map(({card}) => wishKey(card.lang, card.set, card.cardId))).size;
  const copies = owned.reduce((sum, entry) => sum + entry.quantity, 0);
  const stats = naruto ? [narutoStats?.owned, narutoStats?.copies, narutoStats?.sets, narutoStats?.favorites]
    : [distinct, copies, new Set(owned.map(({card}) => card.lang + '/' + card.set)).size, favorites.length];
  const countPending = loading || (naruto && !narutoStats && !narutoError);
  const displayStat = (index: number) => countPending ? <Placeholder /> : stats[index] ?? '—';
  const catalog = useSavedCatalog(entries);
  const {priced, total, pending} = useCollectionValue(owned, catalog, loading);
  const coverage = copies ? 'Оцінено ' + priced + ' з ' + copies + ' копій' : 'У колекції поки немає карт';
  const timeline = useCollectionHistory(owned, naruto ? undefined : user?.id);

  async function logout() {
    setLeaving(true);
    setLogoutError('');
    try {
      await signOut();
      logoutDialog.current?.close();
    } catch {
      setLogoutError('Не вдалося вийти. Спробуй ще раз.');
    } finally {
      setLeaving(false);
    }
  }

  return <div className={'profile' + (naruto ? ' naruto-profile' : '')}>
    {user?.naruto && <CatalogSwitcher current={game} href={gameHref} onSelect={setGame} />}
    <section className="profile-hero" aria-labelledby="profile-title" aria-busy={loading}>
      {user ? <ProfileAvatar user={user} /> : <div className="profile-avatar"><AvatarImage /></div>}
      <h1 className="profile-name" id="profile-title" title={user?.nickname}>{user ? user.nickname : <>
        <span className="visually-hidden">Завантажую профіль</span><Placeholder className="profile-name-placeholder" />
      </>}</h1>
      <p className="profile-email">{user ? user.email : <Placeholder className="profile-email-placeholder" />}</p>
      <div className="profile-hero-actions">
        {user && !naruto && <CollectionShare />}
        <button type="button" className="profile-logout" disabled={loading || leaving} aria-hidden={loading || undefined}
          aria-haspopup="dialog" onClick={() => {
            setLogoutError('');
            logoutDialog.current?.showModal();
          }}>{loading ? <Placeholder className="profile-logout-placeholder" /> : 'Вийти'}</button>
      </div>
      <dl className="profile-stats" aria-label={'Статистика ' + (naruto ? 'Naruto' : 'Pokémon')} aria-busy={countPending}>
        {statLabels.map((label, index) => <div key={label}><dt>{naruto && index === 0 ? 'Варіантів карт' : label}</dt>
          <dd>{displayStat(index)}</dd>
        </div>)}
        {!naruto && <div className="profile-value-kpi" aria-busy={pending}>
          <dt>Вартість колекції</dt>
          <dd>
            <span className="profile-value-amount" aria-live="polite">
              {pending ? <Placeholder className="collection-value-placeholder" />
                : priced || !copies ? total.map(value => <span key={value}>{value}</span>)
                : <span className="profile-value-unavailable">{catalog.failed ? 'Оцінка недоступна' : 'Цін поки немає'}</span>}
            </span>
            <span className="profile-value-change"><CollectionWeeklyChange timeline={timeline} /></span>
          </dd>
        </div>}
      </dl>
      {narutoError && <div className="profile-naruto-error" role="status">
        <span>Не вдалося завантажити статистику Naruto.</span>
        <button type="button" className="collection-secondary" onClick={refreshNaruto}>Спробувати ще</button>
      </div>}
    </section>
    <dialog ref={logoutDialog} className="avatar-dialog profile-logout-dialog" aria-labelledby="profile-logout-title"
      onCancel={event => { if (leaving) event.preventDefault(); }}>
      <h2 id="profile-logout-title">Вийти з акаунта?</h2>
      {logoutError && <p className="account-error" role="alert">{logoutError}</p>}
      <div className="profile-logout-dialog-actions">
        <button className="collection-secondary" type="button" autoFocus disabled={leaving}
          onClick={() => logoutDialog.current?.close()}>Скасувати</button>
        <button className="profile-logout" type="button" disabled={leaving}
          onClick={() => void logout()}>{leaving ? 'Виходжу…' : 'Вийти'}</button>
      </div>
    </dialog>
    <details className="profile-settings">
      <summary>
        <span className="profile-link-icon">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h16M4 17h16M9 4v6m6 4v6" />
          </svg>
        </span>
        <span className="profile-settings-label">
          <strong>Налаштування</strong>
          <span>{naruto ? 'Валюта й оформлення' : 'Валюта, оформлення й експорт'}</span>
        </span>
        <svg className="profile-settings-chevron" viewBox="0 0 16 16" width="16" height="16" fill="none"
          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </summary>
      <ProfilePreferences loadingAccount={loading} showCollectionExport={Boolean(user) && !naruto} />
    </details>
    {!naruto && <ProfileLinks returnPath={returnPath} />}
    <div className="profile-tabs" data-view={view} data-catalog={game} role="tablist"
      aria-label={'Огляд колекції ' + (naruto ? 'Naruto' : 'Pokémon')} onKeyDown={event => {
      const index = tabs.findIndex(tab => tab.id === view);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
        : event.key === 'ArrowRight' ? (index + 1) % tabs.length
          : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : undefined;
      if (next === undefined) return;
      event.preventDefault();
      const id = tabs[next].id;
      setView(id);
      event.currentTarget.querySelector<HTMLButtonElement>('#profile-tab-' + id)?.focus();
    }}>
      {tabs.map(({id, label}) => <button className="profile-tab" type="button" role="tab" key={id}
        id={'profile-tab-' + id} aria-controls={'profile-panel-' + id} aria-selected={view === id}
        tabIndex={view === id ? 0 : -1} onClick={() => setView(id)}>
        {id === 'collection' ? <CatalogIcon page="cards" /> : id === 'favorites' ? <Heart filled={view === id} />
          : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden="true"><path d="M4 4v16h16M7 15l4-4 3 2 5-6" /></svg>}
        <span className="profile-tab-label">{label}</span>{id !== 'value' && <span className="profile-list-count">
          {displayStat(id === 'collection' ? 0 : 3)}
        </span>}
      </button>)}
    </div>
    <CollectorNotice />
    {tabs.map(({id}) => {
      const list = id === 'collection' ? owned : favorites;
      return <section key={id} className="profile-library" id={'profile-panel-' + id} role="tabpanel"
        aria-labelledby={'profile-tab-' + id} hidden={view !== id} aria-busy={loading || undefined}>
        {view === id && (naruto ? <>
          <div className="profile-library-header"><a href={route('naruto', '', {tab: 'sets'})}>Переглянути сети Naruto</a></div>
          <NarutoCards key={id} view={id === 'favorites' ? 'favorites' : 'owned'} onPersonalChange={refreshNaruto} />
        </> : id === 'value' ? <>
          <div className="collection-value-coverage" aria-busy={pending}>
            <div className="collection-coverage-summary">
              <span>{pending ? <Placeholder className="collection-coverage-placeholder" /> : coverage}</span>
              {(pending || copies > 0) && <strong className="collection-coverage-percent" aria-hidden="true">
                {pending ? <Placeholder /> : Math.floor(priced / copies * 100) + '%'}
              </strong>}
            </div>
            {pending ? <span className="collection-coverage-meter avatar-skeleton" aria-hidden="true" />
              : <progress className="collection-coverage-meter" value={priced} max={Math.max(1, copies)}
                aria-label="Покриття ринкової оцінки" aria-valuetext={coverage} aria-hidden={!copies} />}
            {!pending && catalog.failed && <button type="button" onClick={catalog.retry}>Повторити завантаження цін</button>}
          </div>
          <CollectionPriceHistory timeline={timeline} copies={copies} />
        </> : <>
          <div className="profile-library-header"><a href={setsHome()}>Переглянути сети</a></div>
          {loading ? <ul className="card-library profile-library-placeholder" data-layout={layout} aria-hidden="true">
            {Array.from({length: 4}, (_, index) => <li className="set-card-skeleton" key={index}><div /><span /></li>)}
          </ul> : list.length ? <SavedCardList entries={list} catalog={catalog} scope={id}
            label={id === 'collection' ? 'Зібрані карти' : 'Обрані карти'} /> : <div className="profile-empty">
            <h2>{id === 'collection' ? 'Колекція поки порожня' : 'Обране поки порожнє'}</h2>
            <p>{id === 'collection' ? 'Відкрий сет і натисни «+» під картою, яку вже маєш.' : 'Натисни на серце біля карти, яку хочеш зберегти.'}</p>
            <a className="account-primary" href={setsHome()}>Відкрити сети</a>
          </div>}
        </>)}
      </section>;
    })}
  </div>;
}

export function AccountPage() {
  const {status, user, cards} = useAccount();
  const returnPath = accountReturn(useLocationHash());
  const {hash} = new URL(returnPath, location.origin);
  const selectedCatalog = (): Catalog => new URLSearchParams(location.search).get('catalog') === 'naruto' ? 'naruto' : 'pokemon';
  const [requestedGame, setRequestedGame] = useState(selectedCatalog);
  const game = user?.naruto ? requestedGame : 'pokemon';
  const scan = new URLSearchParams(location.search).get('scan') === '1';
  useEffect(() => {
    const sync = () => setRequestedGame(selectedCatalog());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  function gameHref(catalog: Catalog) {
    const url = new URL(location.href);
    url.searchParams.set('catalog', catalog);
    url.searchParams.delete('scan');
    return url.pathname + url.search + url.hash;
  }

  function setGame(catalog: Catalog) {
    if (catalog === game) return;
    history.pushState(null, '', gameHref(catalog));
    setRequestedGame(catalog);
  }
  useEffect(() => {
    if (scan && status === 'ready') location.replace(scanReturn(returnPath));
  }, [scan, status, returnPath]);
  return <>
    <Header active="account" hash={hash} catalog={game} />
    <main className="shell account-main">
      {status === 'guest' ? <div className="account-guest-layout"><AccessForm returnPath={returnPath} scan={scan} /><ProfilePreferences /></div>
        : status === 'ready' || status === 'loading' ? <Profile user={user} cards={cards} returnPath={returnPath} game={game} gameHref={gameHref} setGame={setGame} />
          : <section className="account-loading" aria-label="Акаунт">
            <CollectorNotice />
          </section>}
    </main>
    <BottomNav hash={hash} catalog={game} inlineScan={game === 'pokemon'} />
  </>;
}
