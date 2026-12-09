import type { ReactNode } from 'react';
import { accountLink } from '../account/navigation';
import { useAccount } from '../account/store';
import { publicAsset } from '../data/format';
import { currencies, usePrices } from './currency';

export const siteName = 'One Last Dep';

const currencyNames = {USD: 'Долар США', JPY: 'Японська єна', EUR: 'Євро', UAH: 'Гривня'};

function CurrencyPicker() {
  const {currency, selectCurrency, rateDay, ratesUnavailable} = usePrices();
  const day = rateDay?.slice(5).split('-').reverse().join('.');
  return <div className="currency-picker">
    <div className="currency-select">
      <select aria-label="Валюта цін" aria-describedby="currency-rate-date" value={currency} onChange={event => {
        const choice = currencies.find(code => code === event.currentTarget.value);
        if (choice) selectCurrency(choice);
      }}>
        {currencies.map(code => <option title={currencyNames[code]} key={code} value={code}>{code}</option>)}
      </select>
      <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="m2.5 4.5 3.5 3 3.5-3" />
      </svg>
    </div>
    <span id="currency-rate-date" className="currency-rate-date" role="status">
      {rateDay && <>НБУ · <time dateTime={rateDay} title={rateDay.split('-').reverse().join('.')}>{day}</time></>}
      {ratesUnavailable && 'Без курсу'}
    </span>
  </div>;
}

export function Header({account = true}: {account?: boolean}) {
  const {user, status} = useAccount();
  return (
    <header className="site-header">
      <div className="shell masthead flex items-center justify-between">
        <div className="brand flex min-w-0 items-center">
          <span className="brand-emblem">
            <img src={publicAsset('./pokemon-30.svg')} alt="Pokémon TCG 30 років" />
          </span>
          <span lang="en" className="min-w-0">
            <span className="block leading-tight">{siteName}</span>
            <span className="mt-0.5 block text-[.72rem] leading-tight font-semibold tracking-normal text-muted">Just one more box.</span>
          </span>
        </div>
        <div className="masthead-actions">
          <CurrencyPicker />
          {account && <a className="account-link" href={accountLink()} title={user?.nickname ?? 'Акаунт'}>
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3" /><path d="M5 20v-1a7 7 0 0 1 14 0v1" /></svg>
            <span>{user?.nickname ?? (status === 'guest' ? 'Увійти' : 'Акаунт')}</span>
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
