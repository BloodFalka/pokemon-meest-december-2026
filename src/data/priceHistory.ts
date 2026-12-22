export type PricePoint = [day: number, amount: number];
export const historyPeriods = [[1, '1 міс.'], [3, '3 міс.'], [6, '6 міс.'], [12, '1 рік']] as const;
export type HistoryMonths = typeof historyPeriods[number][0];

const dayMilliseconds = 86_400_000;
const date = new Intl.DateTimeFormat('uk-UA', {dateStyle: 'medium', timeZone: 'UTC'});

export const dayLabel = (day: number) => date.format(day * dayMilliseconds);
export const currentPriceDay = () => Math.floor(Date.now() / dayMilliseconds);

export function historyStart(months: number, end: number) {
  const from = new Date(end * dayMilliseconds);
  const day = from.getUTCDate();
  from.setUTCDate(1);
  from.setUTCMonth(from.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0)).getUTCDate();
  from.setUTCDate(Math.min(day, lastDay));
  return from.getTime() / dayMilliseconds;
}
