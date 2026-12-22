import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { saveAccountCurrency, useAccount } from '../account/store';
import { withRequestTimeout } from '../data/requestTimeout';
import { collectorService } from '../data/service';
import { currencies, currencyKey, readBrowserCurrency } from './currencyPreference';
import type { Currency } from './currencyPreference';

interface ExchangeRates {
  day: string;
  rates: Record<Currency, number>;
}

interface PriceOptions {
  from?: Currency;
}

const ratesKey = 'poki-nbu-rates';
const ratesPath = '/catalog/rates';
const formatters = new Map(currencies.map(currency => [currency, new Intl.NumberFormat('uk-UA', {
  style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
})]));

function readStorage(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function saveStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The current page can still use the selected currency and rates.
  }
}

function parseRates(value: unknown): ExchangeRates | null {
  if (!value || typeof value !== 'object') return null;
  const {day, rates} = value as Partial<ExchangeRates>;
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !rates || rates.UAH !== 1
    || currencies.some(code => !Number.isFinite(rates[code]) || rates[code] <= 0)) return null;
  return {day, rates};
}

function readRates() {
  try {
    return parseRates(JSON.parse(readStorage(ratesKey) ?? 'null'));
  } catch {
    return null;
  }
}

interface CurrencyPreferences {
  currency: Currency;
  selectCurrency: (currency: Currency) => Promise<void>;
  currencySaving: boolean;
  rateDay?: string;
  convertPrice: (amount: number, from: Currency) => number | undefined;
  ratesUnavailable: boolean;
  formatPrice: (amount: number, options?: PriceOptions) => string;
}

const CurrencyContext = createContext<CurrencyPreferences | null>(null);

export function usePrices() {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error('Missing currency provider');
  return context;
}

export function CurrencyProvider({children}: {children: ReactNode}) {
  const {status, user, currencySaving = false} = useAccount();
  const [browserCurrency, setBrowserCurrency] = useState(readBrowserCurrency);
  const currency = user?.currency ?? browserCurrency ?? 'USD';
  const [snapshot, setSnapshot] = useState(readRates);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function refreshRates() {
      try {
        const endpoint = import.meta.env.DEV ? ratesPath : collectorService + ratesPath;
        const updated = await withRequestTimeout(8_000, controller.signal, async signal => {
          const response = await fetch(endpoint, {signal});
          if (!response.ok) throw new Error('Exchange rates unavailable');
          return parseRates(await response.json());
        });
        if (!updated) throw new Error('Invalid exchange rates');
        const previous = readRates();
        const latest = previous && previous.day > updated.day ? previous : updated;
        saveStorage(ratesKey, JSON.stringify(latest));
        setSnapshot(current => current && current.day > latest.day ? current : latest);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }

    function syncStorage(event: StorageEvent) {
      if (event.key === currencyKey || event.key === null) setBrowserCurrency(readBrowserCurrency());
    }

    function restorePage(event: PageTransitionEvent) {
      if (!event.persisted) return;
      setBrowserCurrency(readBrowserCurrency());
      void refreshRates();
    }

    void refreshRates();
    window.addEventListener('storage', syncStorage);
    window.addEventListener('pageshow', restorePage);
    return () => {
      controller.abort();
      window.removeEventListener('storage', syncStorage);
      window.removeEventListener('pageshow', restorePage);
    };
  }, []);

  async function selectCurrency(choice: Currency) {
    if (status === 'ready') await saveAccountCurrency(choice);
    else {
      saveStorage(currencyKey, choice);
      setBrowserCurrency(choice);
    }
  }

  function convertPrice(amount: number, from: Currency) {
    if (from === currency) return amount;
    const rates = snapshot?.rates;
    return rates && amount * rates[from] / rates[currency];
  }

  function formatPrice(amount: number, {from = 'USD'}: PriceOptions = {}) {
    const value = convertPrice(amount, from);
    return formatters.get(value === undefined ? from : currency)!.format(value ?? amount);
  }

  return <CurrencyContext value={{
    currency, selectCurrency, currencySaving, rateDay: snapshot?.day, ratesUnavailable: failed && !snapshot, convertPrice, formatPrice,
  }}>{children}</CurrencyContext>;
}
