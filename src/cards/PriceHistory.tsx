import { useEffect, useState } from 'react';
import { usePrices } from '../app/currency';
import { marketNames, marketProductUrl } from '../data/cardVariants';
import type { CardVariant, Marketplace, PricePrinting } from '../data/cardVariants';
import { currentPriceDay, dayLabel, historyStart } from '../data/priceHistory';
import type { HistoryMonths, PricePoint } from '../data/priceHistory';
import { collectorService } from '../data/service';
import { PriceChart, PricePeriods } from './PriceChart';

type History = Partial<Record<Marketplace, PricePoint[]>>;
type Series = {market: Marketplace; points: PricePoint[]; currency: 'EUR' | 'USD'};

const path = '/catalog/quotes/history';
const endpoint = import.meta.env.DEV ? path : collectorService + path;
const markets = ['cardmarket', 'tcgplayer'] as const;
const percent = new Intl.NumberFormat('uk-UA', {style: 'percent', maximumFractionDigits: 2});

export function PriceHistory({printing, variant}: {printing: PricePrinting; variant: CardVariant}) {
  const {currency, convertPrice, formatPrice} = usePrices();
  const [data, setData] = useState<History>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [months, setMonths] = useState<HistoryMonths>(1);
  const {set, card} = printing;
  const variantId = variant.id;

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({set, card, variant: variantId});
    void fetch(endpoint + '?' + params, {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9000)])})
      .then(response => {
        if (!response.ok) throw new Error('Price history unavailable');
        return response.json() as Promise<History>;
      }).then(value => {
        if (!controller.signal.aborted) setData(value);
      }).catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [set, card, variantId, attempt]);

  const series: Series[] = markets.flatMap(market => {
    const points = data?.[market];
    return points?.length ? [{market, points, currency: market === 'cardmarket' ? 'EUR' : 'USD'}] : [];
  });
  const end = currentPriceDay();
  const start = historyStart(months, end);
  const visible = series.map(item => ({...item, points: item.points.filter(([day]) => day >= start && day <= end)}))
    .filter(item => item.points.length);
  const together = visible.length === 1 || visible.every(item => convertPrice(1, item.currency) !== undefined);

  return <section className="price-history">
    <header className="price-history-heading">
      <div><h3>Історія цін</h3><span>{variant.label}</span></div>
      <PricePeriods months={months} onChange={setMonths} label="Період історії цін" />
    </header>
    {failed ? <div className="price-history-status">
      <p role="status">Не вдалося завантажити історію цін.</p>
      <button type="button" onClick={() => {
        setFailed(false);
        setAttempt(attempt + 1);
      }}>Спробувати ще раз</button>
    </div> : !data ? <p className="price-history-status" role="status">Завантажую історію…</p>
      : !series.length ? <p className="price-history-status">Для цього варіанта ще немає записів цін.</p>
      : <>
        <dl className="price-series-summary">
          {series.map(({market, currency: from, points}) => {
            const [day, latest] = points.at(-1)!;
            const href = marketProductUrl(market, variant.marketProducts?.[market]);
            const peak = points.reduce((highest, [, amount]) => Math.max(highest, amount), 0);
            return <div key={market} data-market={market}>
              <dt><span className="price-series-mark" aria-hidden="true" />
                {href ? <a href={href} target="_blank" rel="noopener noreferrer">{marketNames[market]}</a> : marketNames[market]}</dt>
              <dd><strong>{formatPrice(latest, {from})}</strong> <span>{dayLabel(day)}</span></dd>
              <dd className="price-peak">Максимум <strong>{formatPrice(peak, {from})}</strong>
                {points.length > 1 && (latest < peak
                  ? <span className="price-history-down">{percent.format((latest - peak) / peak)} від максимуму</span>
                  : <span>На максимумі</span>)}</dd>
            </div>;
          })}
        </dl>
        {!visible.length ? <p className="price-history-status">За цей період немає записів.</p>
          : together ? <HistoryChart key={months} series={visible} start={start} end={end}
            from={visible.length === 1 ? visible[0].currency : currency} />
          : visible.map(item => <HistoryChart key={months + item.market} series={[item]} start={start} end={end} from={item.currency} />)}
      </>}
  </section>;
}

function HistoryChart({series, start, end, from}: {
  series: Series[]; start: number; end: number; from: 'EUR' | 'USD' | 'UAH' | 'JPY';
}) {
  const {formatPrice, convertPrice} = usePrices();
  const chart = series.map(({market, currency, points}) => ({
    id: market,
    label: marketNames[market],
    points: series.length === 1 ? points : points.map(([day, amount]): PricePoint => [day, convertPrice(amount, currency) ?? amount]),
  }));
  return <PriceChart series={chart} start={start} end={end} label={'Графік цін · ' + chart.map(item => item.label).join(', ')}
    format={amount => formatPrice(amount, {from})} />;
}
