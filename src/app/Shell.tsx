import type { ReactNode } from 'react';
import { AvatarImage } from '../account/AvatarImage';
import { isAvatar } from '../account/avatars';
import { accountLink } from '../account/navigation';
import { useAccount } from '../account/store';
import { publicAsset } from '../data/format';
import { currencies, usePrices } from './currency';
import { route } from './navigation';

export const siteName = 'One Last Dep';

const currencyNames = {USD: 'Долар США', JPY: 'Японська єна', EUR: 'Євро', UAH: 'Гривня'};

function CurrencyPicker() {
  const {currency, selectCurrency, rateDay, ratesUnavailable} = usePrices();
  const rateHint = rateDay ? 'Курс НБУ на ' + rateDay.split('-').reverse().join('.')
    : ratesUnavailable ? 'Курс НБУ недоступний' : undefined;

  return <div className="currency-select">
    <select aria-label="Валюта цін" title={rateHint} value={currency} onChange={event => {
      const choice = currencies.find(code => code === event.currentTarget.value);
      if (choice) selectCurrency(choice);
    }}>
      {currencies.map(code => <option title={currencyNames[code]} key={code} value={code}>{code}</option>)}
    </select>
    <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="m2.5 4.5 3.5 3 3.5-3" />
    </svg>
  </div>;
}

export function Header({account = true, active, hash = '', language}: {
  account?: boolean; active?: 'cards' | 'sets'; hash?: string; language?: string;
}) {
  const {user, status} = useAccount();
  const avatar = user?.avatar;
  const loadingAccount = status === 'loading';
  return (
    <header className="site-header">
      <div className="shell masthead">
        <a className="brand" href={import.meta.env.BASE_URL} aria-label={siteName + ' · Головна'}>
          <span className="brand-emblem"><img src={publicAsset('./pokemon-30.svg')} alt="" width="38" height="38" /></span>
          <span className="brand-text" lang="en">
            <span className="brand-name">{siteName}</span>
            <span className="brand-tagline">Just one more box.</span>
          </span>
        </a>
        <nav className="masthead-nav" aria-label="Каталог">
          <a href={route('cards', hash)} aria-current={active === 'cards' ? 'page' : undefined}>Карти</a>
          <a href={route('sets', hash, language ? {lang: language} : {})}
            aria-current={active === 'sets' ? 'page' : undefined}>Сети</a>
        </nav>
        <div className="masthead-actions">
          <CurrencyPicker />
          {account && <a className="account-link" data-guest={status === 'guest' || undefined} href={accountLink()}
            aria-label={loadingAccount ? 'Акаунт' : undefined} title={user?.nickname ?? 'Акаунт'}>
            {isAvatar(avatar) ? <AvatarImage avatar={avatar} eager />
              : loadingAccount ? <AvatarImage />
              : <span className="account-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
                strokeWidth="1.65" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="8" r="3" /><path d="M5 20v-1a7 7 0 0 1 14 0v1" />
              </svg></span>}
            {loadingAccount ? <span className="account-name avatar-skeleton" aria-hidden="true" />
              : <span className="account-name">{user?.nickname ?? (status === 'guest' ? 'Увійти' : 'Акаунт')}</span>}
          </a>}
        </div>
      </div>
    </header>
  );
}

export function Footer({caption, children, sourcesId}: {caption: string; children: ReactNode; sourcesId?: string}) {
  return <footer className="shell flex flex-wrap justify-between gap-x-5 gap-y-2 text-muted">
    <span>{caption}</span><div id={sourcesId} className="flex flex-wrap gap-x-4 gap-y-1">{children}</div>
  </footer>;
}

export function ExternalLink({href, children}: {href: string; children: ReactNode}) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}
