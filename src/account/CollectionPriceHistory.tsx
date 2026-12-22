import { useEffect, useState } from 'react';
import { usePrices } from '../app/currency';
import { PriceChart, PricePeriods } from '../cards/PriceChart';
import { PriceChange } from '../cards/PriceChange';
import { currentPriceDay, dayLabel, historyStart } from '../data/priceHistory';
import type { HistoryMonths, PricePoint } from '../data/priceHistory';
import { loadCollectionHistory } from './store';
import type { CollectionHistory, SavedCard } from './store';

export function CollectionPriceHistory({owned, copies}: {owned: SavedCard[]; copies: number}) {
  const {currency, convertPrice, formatPrice} = usePrices();
  const membership = JSON.stringify(owned.map(({card, quantity}) => [card.key, quantity]).sort());
  const [months, setMonths] = useState<HistoryMonths>(1);
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{membership: string; attempt: number; history?: CollectionHistory}>();

  useEffect(() => {
    const controller = new AbortController();
    void loadCollectionHistory(controller.signal).then(history => {
      if (!controller.signal.aborted) setResponse({membership, attempt, history});
    }).catch(() => {
      if (!controller.signal.aborted) setResponse({membership, attempt});
    });
    return () => controller.abort();
  }, [membership, attempt]);

  const end = currentPriceDay();
  const start = historyStart(months, end);
  const ready = response?.membership === membership && response.attempt === attempt;
  const rows = ready ? response.history?.points.filter(([day]) => day >= start && day <= end) : undefined;
  const hasUsd = Boolean(rows?.some(([, usd]) => usd > 0));
  const hasEur = Boolean(rows?.some(([, , eur]) => eur > 0));
  const usdRate = convertPrice(1, 'USD');
  const eurRate = convertPrice(1, 'EUR');
  const missingRates = (hasUsd && usdRate === undefined) || (hasEur && eurRate === undefined);
  const canChart = !missingRates || !hasUsd || !hasEur;
  const from = missingRates ? (hasUsd ? 'USD' : 'EUR') : currency;
  const points: PricePoint[] = (rows ?? []).map(([day, usd, eur]) => [
    day, missingRates ? (hasUsd ? usd : eur) : usd * (usdRate ?? 0) + eur * (eurRate ?? 0),
  ]);
  const coverage = new Map(rows?.map(([day, , , count]) => [day, 'Оцінено ' + count + ' з ' + copies + ' копій']));
  const first = points[0];
  const last = points.at(-1);
  const comparable = Boolean(first && last && first[1] > 0 && first[0] < last[0]
    && rows?.[0][3] === rows?.at(-1)?.[3]);

  return <div className="collection-history" aria-busy={!ready}>
    <header className="collection-history-heading">
      <div><h3>Історія вартості</h3><p>За нинішнім складом колекції</p></div>
      <PricePeriods months={months} onChange={setMonths} label="Період вартості колекції" />
    </header>
    {!ready ? <p role="status">Завантажую історію…</p>
      : !response.history ? <div className="collection-history-error" role="status">
        <span>Не вдалося завантажити історію.</span><button type="button" onClick={() => setAttempt(attempt + 1)}>Повторити</button>
      </div>
      : !points.length ? <p>За цей період немає записів цін для твоїх карт.</p>
      : !canChart ? <p>Для оцінки в єдиній валюті потрібен курс обміну.</p>
      : <>
        {comparable && first && last && <div className="collection-history-change">
          <PriceChange ratio={(last[1] - first[1]) / first[1]} label={'від ' + dayLabel(first[0])} />
        </div>}
        <PriceChart key={months + ':' + membership} series={[{id: 'collection', label: 'Вартість колекції', points}]}
          start={start} end={end} label="Графік вартості колекції" format={value => formatPrice(value, {from})}
          coverage={coverage} fitRange />
      </>}
  </div>;
}
