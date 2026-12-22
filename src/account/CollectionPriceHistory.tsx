import { useEffect, useState } from 'react';
import { usePrices } from '../app/currency';
import type { Currency } from '../app/currencyPreference';
import { Placeholder } from '../app/Placeholder';
import { PriceChart, PricePeriods } from '../cards/PriceChart';
import { PriceChange } from '../cards/PriceChange';
import { currentPriceDay, dayLabel, historyStart } from '../data/priceHistory';
import type { HistoryMonths, PricePoint } from '../data/priceHistory';
import { loadCollectionHistory } from './store';
import type { CollectionHistory, SavedCard } from './store';

export function useCollectionHistory(owned: SavedCard[], loading: boolean) {
  const membership = JSON.stringify(owned.map(({card, quantity}) => [card.key, quantity]).sort());
  const hasCards = owned.length > 0;
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{membership: string; attempt: number; history?: CollectionHistory}>();

  useEffect(() => {
    if (loading || !hasCards) return;
    const controller = new AbortController();
    void loadCollectionHistory(controller.signal).then(history => {
      if (!controller.signal.aborted) setResponse({membership, attempt, history});
    }).catch(() => {
      if (!controller.signal.aborted) setResponse({membership, attempt});
    });
    return () => controller.abort();
  }, [membership, attempt, loading, hasCards]);

  const ready = response?.membership === membership && response.attempt === attempt;
  return {membership, history: ready ? response.history : undefined, pending: loading || (hasCards && !ready),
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

export function CollectionMonthlyChange({timeline}: {timeline: ReturnType<typeof useCollectionHistory>}) {
  const {currency, convertPrice} = usePrices();
  if (timeline.pending) return <Placeholder className="profile-change-placeholder" />;
  const rows = timeline.history?.points ?? [];
  const last = rows.at(-1);
  const cutoff = last && historyStart(1, last[0]);
  const baseline = cutoff === undefined ? undefined : rows.filter(([day]) => day <= cutoff).at(-1);
  if (baseline && last && baseline[3] === last[3]) {
    const {points, canChart} = collectionPoints([baseline, last], currency, convertPrice);
    if (canChart && points[0][1] > 0) {
      return <span title={dayLabel(baseline[0]) + ' — ' + dayLabel(last[0])}>
        <PriceChange ratio={(points[1][1] - points[0][1]) / points[0][1]} label="за місяць" />
      </span>;
    }
  }
  return <span>Місячних даних бракує</span>;
}

export function CollectionPriceHistory({timeline, copies}: {timeline: ReturnType<typeof useCollectionHistory>; copies: number}) {
  const {currency, convertPrice, formatPrice} = usePrices();
  const [months, setMonths] = useState<HistoryMonths>(1);
  const {pending, history, membership, retry} = timeline;
  const end = currentPriceDay();
  const start = historyStart(months, end);
  const rows = history?.points.filter(([day]) => day >= start && day <= end) ?? [];
  const {points, from, canChart} = collectionPoints(rows, currency, convertPrice);
  const coverage = new Map(rows.map(([day, , , count]) => [day, 'Оцінено ' + count + ' з ' + copies + ' копій']));
  const first = points[0];
  const last = points.at(-1);
  const comparable = Boolean(first && last && first[1] > 0 && first[0] < last[0]
    && rows[0][3] === rows.at(-1)?.[3]);

  return <div className="collection-history" aria-busy={pending}>
    <header className="collection-history-heading">
      <div><h3>Історія вартості</h3><p>За нинішнім складом колекції</p></div>
      <PricePeriods months={months} onChange={setMonths} label="Період вартості колекції" />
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
    </div> : !copies ? <p className="collection-history-empty">Історія з’явиться, коли додаси карти з цінами.</p>
      : !history ? <div className="collection-history-error" role="status">
        <span>Не вдалося завантажити історію.</span><button type="button" onClick={retry}>Повторити</button>
      </div>
      : !points.length ? <p>За цей період немає записів цін для твоїх карт.</p>
      : !canChart ? <p>Для оцінки в єдиній валюті потрібен курс обміну.</p>
      : <>
        {comparable && first && last && <div className="collection-history-change">
          <PriceChange ratio={(last[1] - first[1]) / first[1]} label={'від ' + dayLabel(first[0])} />
        </div>}
        <PriceChart key={months + ':' + membership} series={[{id: 'collection', label: 'Вартість колекції', points}]}
          label="Графік вартості колекції" format={value => formatPrice(value, {from})}
          coverage={coverage} fitRange />
      </>}
  </div>;
}
