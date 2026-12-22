export const currencies = ['USD', 'JPY', 'EUR', 'UAH'] as const;
export type Currency = typeof currencies[number];
export const currencyKey = 'poki-display-currency';

export function readBrowserCurrency(): Currency | undefined {
  try {
    const value = localStorage.getItem(currencyKey);
    return currencies.find(currency => currency === value);
  } catch {
    return undefined;
  }
}
