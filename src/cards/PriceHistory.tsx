import { useEffect, useState } from 'react';
import type { PointerEvent } from 'react';
import { usePrices } from '../app/currency';
import { marketNames, marketProductUrl } from '../data/cardVariants';
import type { CardVariant, Marketplace, PricePrinting } from '../data/cardVariants';
import { collectorService } from '../data/service';

type Point = [day: number, amount: number];
type History = Partial<Record<Marketplace, Point[]>>;
type Series = {market: Marketplace; points: Point[]; currency: 'EUR' | 'USD'};

const path = '/catalog/quotes/history';
const endpoint = import.meta.env.DEV ? path : collectorService + path;
const markets = ['cardmarket', 'tcgplayer'] as const;
const periods = [[1, '1 міс.'], [3, '3 міс.'], [6, '6 міс.'], [12, '1 рік']] as const;
const date = new Intl.DateTimeFormat('uk-UA', {dateStyle: 'medium', timeZone: 'UTC'});
const percent = new Intl.NumberFormat('uk-UA', {style: 'percent', maximumFractionDigits: 2});
const dayMilliseconds = 86_400_000;
const dayLabel = (day: number) => date.format(day * dayMilliseconds);

function historyStart(months: number, end: number) {
  const from = new Date(end * dayMilliseconds);
  const day = from.getUTCDate();
  from.setUTCDate(1);
  from.setUTCMonth(from.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0)).getUTCDate();
  from.setUTCDate(Math.min(day, lastDay));
  return from.getTime() / dayMilliseconds;
}

export function PriceHistory({printing, variant}: {printing: PricePrinting; variant: CardVariant}) {
  const {currency, convertPrice, formatPrice} = usePrices();
  const [data, setData] = useState<History>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [months, setMonths] = useState(1);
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
  const end = Math.floor(Date.now() / dayMilliseconds);
  const start = historyStart(months, end);
  const visible = series.map(item => ({...item, points: item.points.filter(([day]) => day >= start && day <= end)}))
    .filter(item => item.points.length);
  const together = visible.length === 1 || visible.every(item => convertPrice(1, item.currency) !== undefined);

  return <section className="price-history">
    <header className="price-history-heading">
      <div><h3>Історія цін</h3><span>{variant.label}</span></div>
      <div className="price-periods" role="group" aria-label="Період історії цін">
        {periods.map(([value, label]) => <button key={value} type="button" aria-pressed={months === value}
          onClick={() => setMonths(value)}>{label}</button>)}
      </div>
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
  const [active, setActive] = useState<number>();
  const allDays = [...new Set(series.flatMap(item => item.points.map(([day]) => day)))].sort((a, b) => a - b);
  const selectedDay = allDays[active ?? allDays.length - 1];
  const format = (amount: number) => formatPrice(amount, {from});
  const display = (amount: number, currency: Series['currency']) => series.length === 1 ? amount : convertPrice(amount, currency) ?? amount;
  const maximum = series.reduce((highest, item) => item.points.reduce((peak, [, amount]) =>
    Math.max(peak, display(amount, item.currency)), highest), 0);
  const axis = maximum || 1;
  const x = (day: number) => 5 + (day - start) * 350 / (end - start);
  const y = (amount: number) => 8 + (1 - amount / axis) * 108;

  function scrub(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const chartX = (event.clientX - rect.left) * 360 / rect.width;
    const day = start + (end - start) * (chartX - 5) / 350;
    setActive(allDays.reduce((index, nextDay, next) =>
      Math.abs(nextDay - day) < Math.abs(allDays[index] - day) ? next : index, 0));
  }

  const selected = series.flatMap(item => {
    const point = item.points.find(([day]) => day === selectedDay);
    return point ? [{market: item.market, amount: display(point[1], item.currency)}] : [];
  });

  return <figure className="price-history-chart" aria-label={'Графік цін · ' + series.map(item => marketNames[item.market]).join(', ')}>
    <figcaption className="price-history-point">
      <time>{dayLabel(selectedDay)}</time>
      {selected.map(({market, amount}) => <strong key={market} data-market={market}>
        <span className="price-series-mark" aria-hidden="true" />
        <span className="visually-hidden">{marketNames[market]} </span>{format(amount)}
      </strong>)}
    </figcaption>
    <div className="price-history-graph">
      <div className="price-history-axis" aria-hidden="true"><span>{format(axis)}</span><span>{format(axis / 2)}</span><span>{format(0)}</span></div>
      <svg className="price-history-plot" viewBox="0 0 360 124" preserveAspectRatio="none" aria-hidden="true"
        onPointerMove={event => { if (event.pointerType === 'mouse') scrub(event); }} onPointerDown={scrub}>
        <path className="price-history-grid" d="M5 8h350M5 62h350M5 116h350" />
        <line className="price-history-guide" x1={x(selectedDay)} x2={x(selectedDay)} y1="8" y2="116" />
        {series.map(({market, currency, points}) =>
          <g data-market={market} key={market}>
            <polyline className="price-history-line" points={points.map(([day, amount]) =>
              x(day) + ',' + y(display(amount, currency))).join(' ')} />
            {points.length === 1 && <circle className="price-history-dot" cx={x(points[0][0])}
              cy={y(display(points[0][1], currency))} r="3" />}
          </g>)}
        {selected.map(({market, amount}) => <circle data-market={market} className="price-history-dot" key={market}
          cx={x(selectedDay)} cy={y(amount)} r="4" />)}
      </svg>
    </div>
    {allDays.length > 1 && <input className="price-history-range" type="range" min="0" max={allDays.length - 1}
      value={active ?? allDays.length - 1} aria-label="Дата на графіку"
      aria-valuetext={[dayLabel(selectedDay), ...selected.map(({market, amount}) => marketNames[market] + ' ' + format(amount))].join(' · ')}
      onChange={event => setActive(event.currentTarget.valueAsNumber)} />}
    <div className="price-history-dates"><span>{dayLabel(start)}</span><span>{dayLabel(end)}</span></div>
  </figure>;
}
