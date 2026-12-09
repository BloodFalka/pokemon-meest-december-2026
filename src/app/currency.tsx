import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { collectorService } from '../data/service';

export const currencies = ['USD', 'JPY', 'EUR', 'UAH'] as const;
export type Currency = typeof currencies[number];

interface ExchangeRates {
  day: string;
  rates: Record<Currency, number>;
}

interface PriceOptions {
  from?: Currency;
  perCard?: boolean;
}

const currencyKey = 'poki-display-currency';
const ratesKey = 'poki-nbu-rates';
const ratesPath = '/catalog/rates';
const formatters = new Map(currencies.map(currency => [currency, {
  standard: new Intl.NumberFormat('uk-UA', {style: 'currency', currency}),
  perCard: new Intl.NumberFormat('uk-UA', {style: 'currency', currency, maximumFractionDigits: 4}),
}]));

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

function readCurrency(): Currency {
  const value = readStorage(currencyKey);
  return currencies.find(currency => currency === value) ?? 'USD';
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
  selectCurrency: (currency: Currency) => void;
  rateDay?: string;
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
  const [currency, setCurrency] = useState(readCurrency);
  const [snapshot, setSnapshot] = useState(readRates);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function refreshRates() {
      try {
        const endpoint = import.meta.env.DEV ? ratesPath : collectorService + ratesPath;
        const response = await fetch(endpoint, {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])});
        if (!response.ok) throw new Error('Exchange rates unavailable');
        const updated = parseRates(await response.json());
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
      if (event.key === currencyKey || event.key === null) setCurrency(readCurrency());
    }

    function restorePage(event: PageTransitionEvent) {
      if (!event.persisted) return;
      setCurrency(readCurrency());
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

  function selectCurrency(choice: Currency) {
    saveStorage(currencyKey, choice);
    setCurrency(choice);
  }

  function formatPrice(amount: number, {from = 'USD', perCard = false}: PriceOptions = {}) {
    const rates = snapshot?.rates;
    const display = rates ? currency : from;
    const value = rates && from !== display ? amount * rates[from] / rates[display] : amount;
    return formatters.get(display)![perCard ? 'perCard' : 'standard'].format(value);
  }

  return <CurrencyContext value={{
    currency, selectCurrency, rateDay: snapshot?.day, ratesUnavailable: failed && !snapshot, formatPrice,
  }}>{children}</CurrencyContext>;
}
