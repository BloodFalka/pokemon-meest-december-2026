import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Header } from '../app/Shell';
import { route, useLocationHash } from '../app/navigation';
import { cardPhotos } from '../data/card-photos';
import { CardThumbnail } from '../viewer/CardThumbnail';
import { usePrices } from '../app/currency';
import { savedVariant } from '../cards/savedCardFilters';
import { SavedCardList, useSavedCatalog } from '../cards/SavedCardList';
import { preferredMarketPrice } from '../data/cardVariants';
import { wishKey } from '../wishlist/store';
import { CollectorNotice } from './CollectorControls';
import { CollectionPriceHistory } from './CollectionPriceHistory';
import { ThemePicker } from './ThemePicker';
import { accountReturn, scanReturn, setsHome } from './navigation';
import { authenticate, signOut, useAccount } from './store';
import type { CollectorUser, SavedCard } from './store';

const art = ['139/103', '132/103', '164/103'].map(number => cardPhotos['M6a ' + number]);
const profileLinks = [
  {view: 'cards', label: 'Покупки', path: 'M3 8.5 12 4l9 4.5v9L12 22l-9-4.5v-9Zm0 0 9 4.5 9-4.5M12 13v9M7.5 6.25l9 4.5'},
  {view: 'binder', label: 'Альбом', path: 'M12 6C9.5 4.5 7.5 4 3 4v14c4 0 6.5.5 9 2m0-14c2.5-1.5 4.5-2 9-2v14c-4 0-6.5.5-9 2m0-14v14M6 9h3m6 0h3'},
  {view: 'lots', label: 'Лоти Mercari', path: 'M5 8h14l2 12H3L5 8Zm4 0V6a3 3 0 1 1 6 0v2'},
];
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
        <a href={returnPath} className="account-guest">До каталогу</a>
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

function CollectionValue({owned, copies, catalog}: {
  owned: SavedCard[]; copies: number; catalog: ReturnType<typeof useSavedCatalog>;
}) {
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
  const pending = owned.length > 0 && catalog.loading;

  return <section className="collection-value" aria-labelledby="collection-value-title" aria-busy={pending}>
    <h2 id="collection-value-title">Ринкова вартість колекції</h2>
    <div className="collection-value-amount" aria-live="polite">
      {pending ? <span>Рахую…</span> : priced || !copies ? total.map(value => <strong key={value}>{value}</strong>)
        : <span>{catalog.failed ? 'Оцінка недоступна' : 'Цін поки немає'}</span>}
    </div>
    {copies > 0 && !pending && <div className="collection-value-coverage">
      <progress value={priced} max={copies} aria-label="Покриття ринкової оцінки" />
      <span>Оцінено {priced} з {copies} копій</span>
      {catalog.failed && <button type="button" onClick={catalog.retry}>Повторити завантаження цін</button>}
    </div>}
    {copies > 0 && <CollectionPriceHistory owned={owned} copies={copies} />}
  </section>;
}

function Profile({user, cards, returnPath}: {user: CollectorUser; cards: ReadonlyMap<string, SavedCard>; returnPath: string}) {
  const [view, setView] = useState<'collection' | 'favorites'>('collection');
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');
  const entries = [...cards.values()];
  const owned = entries.filter(entry => entry.quantity > 0);
  const favorites = entries.filter(entry => entry.favorite);
  const distinct = new Set(owned.map(({card}) => wishKey(card.lang, card.set, card.cardId))).size;
  const copies = owned.reduce((sum, entry) => sum + entry.quantity, 0);
  const list = view === 'collection' ? owned : favorites;
  const catalog = useSavedCatalog(entries);

  async function logout() {
    setLeaving(true);
    setError('');
    try { await signOut(); }
    catch { setError('Не вдалося вийти. Спробуй ще раз.'); }
    finally { setLeaving(false); }
  }

  return <div className="profile">
    <section className="profile-hero" aria-labelledby="profile-title">
      <div className="profile-avatar" aria-hidden="true">{Array.from(user.nickname)[0]?.toLocaleUpperCase('uk')}</div>
      <div className="profile-identity"><h1 id="profile-title">{user.nickname}</h1><p>{user.email}</p></div>
      <button type="button" className="profile-logout" disabled={leaving} onClick={() => void logout()}>Вийти</button>
      <dl className="profile-stats">
        <div><dt>Різних карт</dt><dd>{distinct}</dd></div>
        <div><dt>Усього копій</dt><dd>{copies}</dd></div>
        <div><dt>Сетів</dt><dd>{new Set(owned.map(({card}) => card.lang + '/' + card.set)).size}</dd></div>
        <div><dt>В обраному</dt><dd>{favorites.length}</dd></div>
      </dl>
    </section>
    {error && <p className="account-error" role="alert">{error}</p>}
    <CollectionValue owned={owned} copies={copies} catalog={catalog} />
    <ProfileLinks returnPath={returnPath} />
    <CollectorNotice />
    <ThemePicker />
    <section className="profile-library" aria-label="Твої карти">
      <div className="profile-library-header">
        <div className="account-switch" role="group" aria-label="Список карт">
          <button type="button" aria-pressed={view === 'collection'} onClick={() => setView('collection')}>Колекція</button>
          <button type="button" aria-pressed={view === 'favorites'} onClick={() => setView('favorites')}>Обране</button>
        </div>
        <a href={setsHome()}>Переглянути сети</a>
      </div>
      {list.length ? <SavedCardList key={view} entries={list} catalog={catalog} scope={view}
        label={view === 'collection' ? 'Зібрані карти' : 'Обрані карти'} /> : <div className="profile-empty">
        <h2>{view === 'collection' ? 'Колекція поки порожня' : 'Обране поки порожнє'}</h2>
        <p>{view === 'collection' ? 'Відкрий сет і натисни «+» під картою, яку вже маєш.' : 'Натисни на серце біля карти, яку хочеш зберегти.'}</p>
        <a className="account-primary" href={setsHome()}>Відкрити сети</a>
      </div>}
    </section>
  </div>;
}

export function AccountPage() {
  const {status, user, cards} = useAccount();
  const returnPath = accountReturn(useLocationHash());
  const scan = new URLSearchParams(location.search).get('scan') === '1';
  useEffect(() => {
    if (scan && status === 'ready') location.replace(scanReturn(returnPath));
  }, [scan, status, returnPath]);
  return <>
    <Header account={false} />
    <main className="shell account-main">
      {status === 'guest' ? <div className="account-guest-layout"><AccessForm returnPath={returnPath} scan={scan} /><ThemePicker /></div>
        : status === 'ready' && user ? <><a className="account-back" href={returnPath}>До каталогу</a>
          <Profile user={user} cards={cards} returnPath={returnPath} /></>
          : <section className="account-loading" aria-label="Акаунт">
            {status === 'loading' && <p role="status">Завантажую акаунт…</p>}
            <CollectorNotice /><a href={returnPath}>До каталогу</a>
          </section>}
    </main>
  </>;
}
