import { useEffect, useState } from 'react';
import { usePrices } from '../app/currency';
import type { Currency } from '../app/currencyPreference';
import { Placeholder } from '../app/Placeholder';
import { PriceChart, PricePeriods } from '../cards/PriceChart';
import { PriceChange } from '../cards/PriceChange';
import { currentPriceDay, dayLabel, historyPeriods, historyStart } from '../data/priceHistory';
import type { PricePoint } from '../data/priceHistory';
import { loadCollectionHistory } from './store';
import type { CollectionHistory, SavedCard } from './store';

const collectionPeriods = [['week', '1 тиж.'], ...historyPeriods] as const;
type CollectionPeriod = typeof collectionPeriods[number][0];
const weekStart = (end: number) => end - 7;

export function useCollectionHistory(owned: SavedCard[], owner?: string) {
  const membership = JSON.stringify([owner, owned.map(({card, quantity}) => [card.key, quantity]).sort()]);
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{membership: string; attempt: number; history?: CollectionHistory}>();

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    void loadCollectionHistory(controller.signal).then(history => {
      if (!controller.signal.aborted) setResponse({membership, attempt, history});
    }).catch(() => {
      if (!controller.signal.aborted) setResponse({membership, attempt});
    });
    return () => controller.abort();
  }, [membership, attempt, owner]);

  const ready = response?.membership === membership && response.attempt === attempt;
  return {membership, history: ready ? response.history : undefined, pending: !ready,
    retry: () => setAttempt(attempt + 1)};
}

function collectionPoints(rows: CollectionHistory['points'], currency: Currency,
  convertPrice: (amount: number, from: Currency) => number | undefined) {
  const hasUsd = rows.some(([, usd]) => usd > 0);
  const hasEur = rows.some(([, , eur]) => eur > 0);
  const usdRate = convertPrice(1, 'USD');
  const eurRate = convertPrice(1, 'EUR');
  const missingRates = (hasUsd && usdRate === undefined) || (hasEur && eurRate === undefined);
  const canChart = !missingRates || !hasUsd || !hasEur;
  const from = missingRates ? (hasUsd ? 'USD' : 'EUR') : currency;
  const points: PricePoint[] = rows.map(([day, usd, eur]) => [
    day, missingRates ? (hasUsd ? usd : eur) : usd * (usdRate ?? 0) + eur * (eurRate ?? 0),
  ]);
  return {points, from, canChart};
}

function comparableCoverage(history: CollectionHistory | undefined, first: CollectionHistory['points'][number],
  last: CollectionHistory['points'][number]) {
  return first[3] === last[3] || (last[3] > 0 || last[4] === 0)
    && Boolean(history?.events?.some(event => event.day > first[0] && event.day <= last[0]));
}

export function CollectionWeeklyChange({timeline}: {timeline: ReturnType<typeof useCollectionHistory>}) {
  const {currency, convertPrice} = usePrices();
  if (timeline.pending) return <Placeholder className="profile-change-placeholder" />;
  const rows = timeline.history?.points ?? [];
  const last = rows.at(-1);
  const baseline = last && rows.find(([day]) => day === weekStart(last[0]));
  if (baseline && last && comparableCoverage(timeline.history, baseline, last)) {
    const {points, canChart} = collectionPoints([baseline, last], currency, convertPrice);
    if (canChart && points[0][1] > 0) {
      return <span title={dayLabel(baseline[0]) + ' — ' + dayLabel(last[0])}>
        <PriceChange ratio={(points[1][1] - points[0][1]) / points[0][1]} label="за тиждень" />
      </span>;
    }
  }
  return <span>Даних за тиждень бракує</span>;
}

function eventLabel({added, removed}: NonNullable<CollectionHistory['events']>[number]) {
  return [added ? 'Додано ' + added : '', removed ? 'Видалено ' + removed : ''].filter(Boolean).join(' · ');
}

function CollectionActivity({events}: {events: NonNullable<CollectionHistory['events']>}) {
  if (!events.length) return null;
  return <details className="collection-activity">
    <summary>Зміни складу · {events.length} {events.length === 1 ? 'день' : 'дн.'}</summary>
    <ul>
      {[...events].reverse().map(event => <li key={event.day}>
        <time>{dayLabel(event.day)}</time><span>{eventLabel(event)}</span>
      </li>)}
    </ul>
  </details>;
}

function CollectionEffects({effects}: {effects: NonNullable<CollectionHistory['effects']>}) {
  const {currency, convertPrice, formatPrice} = usePrices();
  const totals = [
    {key: 'inventory', label: 'Зміни складу'},
    {key: 'market', label: 'Рух цін'},
    {key: 'newQuotes', label: 'Нові котирування'},
  ] as const;
  const signed = (amount: number, from: Currency) => (amount > 0 ? '+' : '') + formatPrice(amount, {from});
  return <dl className="collection-effects" aria-label="Внесок у зміну вартості за період">
    {totals.map(({key, label}) => {
      const usd = effects.reduce((sum, effect) => sum + effect[key][0], 0);
      const eur = effects.reduce((sum, effect) => sum + effect[key][1], 0);
      if (key === 'newQuotes' && usd === 0 && eur === 0) return null;
      const dollars = usd === 0 ? 0 : convertPrice(usd, 'USD');
      const euros = eur === 0 ? 0 : convertPrice(eur, 'EUR');
      const combined = dollars === undefined || euros === undefined ? undefined : dollars + euros;
      const amount = combined === undefined
        ? [usd && signed(usd, 'USD'), eur && signed(eur, 'EUR')].filter(Boolean).join(' · ')
        : signed(combined, currency);
      return <div key={key}><dt>{label}</dt>
        <dd data-direction={combined === undefined || combined === 0 ? undefined : combined > 0 ? 'up' : 'down'}>{amount}</dd>
      </div>;
    })}
  </dl>;
}

export function CollectionPriceHistory({timeline, copies}: {timeline: ReturnType<typeof useCollectionHistory>; copies: number}) {
  const {currency, convertPrice, formatPrice} = usePrices();
  const [period, setPeriod] = useState<CollectionPeriod>(1);
  const {pending, history, membership, retry} = timeline;
  const today = currentPriceDay();
  const end = period === 'week' ? Math.max(history?.points.at(-1)?.[0] ?? 0, history?.events?.at(-1)?.day ?? 0) || today : today;
  const start = period === 'week' ? weekStart(end) : historyStart(period, end);
  const rows = history?.points.filter(([day]) => day >= start && day <= end) ?? [];
  const {points, from, canChart} = collectionPoints(rows, currency, convertPrice);
  const coverage = new Map(rows.map(([day, , , count, total]) => [day, 'Оцінено ' + count + ' з ' + (total ?? copies) + ' копій']));
  const first = points[0];
  const last = points.at(-1);
  const trackedFrom = history?.trackedFrom;
  const events = history?.events?.filter(event => event.day >= start && event.day <= end) ?? [];
  const marks = new Map(events.filter(event => first && last && event.day >= first[0] && event.day <= last[0])
    .map(event => [event.day, eventLabel(event)]));
  const effects = history?.effects?.filter(effect => first && last && effect.day > first[0] && effect.day <= last[0]) ?? [];
  const comparable = Boolean(first && last && first[1] > 0 && first[0] < last[0]
    && (period !== 'week' || first[0] === start)
    && comparableCoverage(history, rows[0], rows[rows.length - 1]));

  return <div className="collection-history" aria-busy={pending}>
    <header className="collection-history-heading">
      <div><h3>Історія вартості</h3><p>
        {trackedFrom == null ? 'За нинішнім складом колекції' : 'Зміни складу фіксуються з ' + dayLabel(trackedFrom)}
      </p></div>
      <PricePeriods period={period} options={collectionPeriods} onChange={setPeriod} label="Період вартості колекції" />
    </header>
    {pending ? <div className="collection-chart-placeholder" role="status">
      <span className="visually-hidden">Завантажую історію вартості</span>
      <div className="collection-chart-change"><Placeholder /></div>
      <div className="price-history-chart" aria-hidden="true">
        <div className="price-history-point"><span><Placeholder /></span><span><Placeholder /></span>
          <span className="price-history-coverage"><Placeholder /></span>
        </div>
        <div className="price-history-graph">
          <div className="price-history-axis"><Placeholder /><Placeholder /><Placeholder /></div>
          <div className="price-history-plot avatar-skeleton" />
          <div className="price-history-range"><Placeholder /></div>
        </div>
        <div className="price-history-dates"><span><Placeholder /></span><span><Placeholder /></span></div>
      </div>
    </div> : !history ? <div className="collection-history-error" role="status">
        <span>Не вдалося завантажити історію.</span><button type="button" onClick={retry}>Повторити</button>
      </div>
      : !points.length ? <p>{copies || events.length ? 'За цей період немає оцінок для твоєї колекції.'
        : 'Історія з’явиться, коли додаси карти з цінами.'}</p>
      : !canChart ? <p>Для оцінки в єдиній валюті потрібен курс обміну.</p>
      : <>
        {comparable && first && last && <div className="collection-history-change">
          <PriceChange ratio={(last[1] - first[1]) / first[1]} label={period === 'week' ? 'за тиждень' : 'від ' + dayLabel(first[0])} />
        </div>}
        <PriceChart key={period + ':' + membership} series={[{id: 'collection', label: 'Вартість колекції', points}]}
          label="Графік вартості колекції" format={value => formatPrice(value, {from})}
          coverage={coverage} events={marks} fitRange />
        {trackedFrom != null && first && last && first[0] < last[0] && last[0] >= trackedFrom &&
          <CollectionEffects effects={effects} />}
        {trackedFrom != null && first && first[0] < trackedFrom && <p>
          Для дат до {dayLabel(trackedFrom)} використано склад колекції на початку відстеження.
        </p>}
      </>}
    <CollectionActivity events={events} />
  </div>;
}
