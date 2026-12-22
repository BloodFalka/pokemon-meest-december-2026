import { useId, useState } from 'react';
import type { PointerEvent } from 'react';
import { dayLabel } from '../data/priceHistory';
import type { PricePoint } from '../data/priceHistory';

interface ChartSeries {
  id: 'cardmarket' | 'tcgplayer' | 'collection';
  label: string;
  points: PricePoint[];
}

type Trend = 'up' | 'down' | 'flat';

function trendStops(points: PricePoint[], start: number, end: number) {
  const stops: {offset: number; trend: Trend}[] = [];
  let previous: Trend | undefined;
  for (let index = 1; index < points.length; index++) {
    const [day, amount] = points[index - 1];
    const next = points[index][1];
    const trend = next > amount ? 'up' : next < amount ? 'down' : 'flat';
    if (trend === previous) continue;
    const offset = (day - start) / (end - start);
    if (previous) stops.push({offset, trend: previous});
    stops.push({offset, trend});
    previous = trend;
  }
  return stops;
}

export function PricePeriods<Period extends string | number>({period, options, onChange, label}: {
  period: Period; options: readonly (readonly [Period, string])[]; onChange: (value: Period) => void; label: string;
}) {
  return <div className="price-periods" role="group" aria-label={label}>
    {options.map(([value, text]) => <button key={value} type="button" aria-pressed={period === value}
      onClick={() => onChange(value)}>{text}</button>)}
  </div>;
}

export function PriceChart({series, label, format, coverage, events, fitRange = false}: {
  series: ChartSeries[]; label: string; format: (amount: number) => string;
  coverage?: ReadonlyMap<number, string>; events?: ReadonlyMap<number, string>; fitRange?: boolean;
}) {
  const [active, setActive] = useState<number>();
  const chartId = useId();
  const points = series.flatMap(item => item.points);
  const allDays = [...new Set(points.map(([day]) => day))].sort((a, b) => a - b);
  const start = allDays[0];
  const end = allDays[allDays.length - 1];
  const activeIndex = Math.min(active ?? allDays.length - 1, allDays.length - 1);
  const selectedDay = allDays[activeIndex];
  const selected = series.flatMap(item => {
    const point = item.points.find(([day]) => day === selectedDay);
    return point ? [{id: item.id, label: item.label, amount: point[1]}] : [];
  });
  const details = coverage?.get(selectedDay);
  const selectedEvent = events?.get(selectedDay);
  const max = points.reduce((highest, [, value]) => Math.max(highest, value), 0);
  const min = points.reduce((lowest, [, value]) => Math.min(lowest, value), max);
  const pad = Math.max((max - min) / 6, max * .01, .02);
  const low = fitRange ? Math.max(0, min - pad) : 0;
  const high = fitRange ? max + pad : max || 1;
  const x = (day: number) => start === end ? 180 : 5 + (day - start) * 350 / (end - start);
  const y = (amount: number) => 8 + (high - amount) / (high - low) * 108;
  const dot = (day: number, amount: number) => 'M' + x(day) + ',' + y(amount) + 'h.001';

  function selectNearest(day: number) {
    setActive(allDays.reduce((index, nextDay, next) =>
      Math.abs(nextDay - day) < Math.abs(allDays[index] - day) ? next : index, 0));
  }

  function scrub(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const chartX = (event.clientX - rect.left) * 360 / rect.width;
    selectNearest(start + (end - start) * (chartX - 5) / 350);
  }

  return <figure className="price-history-chart" aria-label={label}>
    <figcaption className="price-history-point">
      <time>{dayLabel(selectedDay)}</time>
      {selected.map(({id, label, amount}) => <strong key={id} data-market={id}>
        <span className="price-series-mark" aria-hidden="true" />
        <span className="visually-hidden">{label} </span>{format(amount)}
      </strong>)}
      {details && <span className="price-history-coverage">{details}</span>}
      {events?.size ? <span className="price-history-event-detail" aria-hidden={!selectedEvent}>{selectedEvent}</span> : null}
    </figcaption>
    <div className="price-history-graph">
      <div className="price-history-axis" aria-hidden="true">
        <span>{format(high)}</span><span>{format((high + low) / 2)}</span><span>{format(low)}</span>
      </div>
      <svg className="price-history-plot" viewBox="0 0 360 124" preserveAspectRatio="none" aria-hidden="true"
        onPointerMove={event => { if (event.pointerType === 'mouse') scrub(event); }} onPointerDown={scrub}>
        <path className="price-history-grid" d="M5 8h350M5 62h350M5 116h350" />
        <line className="price-history-guide" x1={x(selectedDay)} x2={x(selectedDay)} y1="8" y2="116" />
        {series.map(({id, points}) => {
          const line = points.map(([day, amount]) => x(day) + ',' + y(amount)).join(' ');
          const gradient = chartId + '-' + id;
          return <g data-market={id} key={id}>
            {points.length > 1 && <>
              <defs><linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="5" x2="355" y1="0" y2="0">
                {trendStops(points, start, end).map(({offset, trend}, index) =>
                  <stop key={index} offset={offset} data-trend={trend} />)}
              </linearGradient></defs>
              <polygon className="price-history-area"
                points={x(points[0][0]) + ',116 ' + line + ' ' + x(points[points.length - 1][0]) + ',116'} />
              <polyline className="price-history-line" points={line} stroke={'url(#' + gradient + ')'} />
            </>}
            {points.length === 1 && <path className="price-history-dot" d={dot(...points[0])} strokeWidth="6" />}
          </g>;
        })}
        {selected.map(({id, amount}) => <path data-market={id} className="price-history-dot" key={id}
          d={dot(selectedDay, amount)} strokeWidth="8" />)}
        {[...events?.keys() ?? []].map(day => <line className="price-history-event" key={day}
          data-selected={day === selectedDay || undefined} x1={x(day)} x2={x(day)} y1="8" y2="17" />)}
      </svg>
      {allDays.length > 1 && <input className="price-history-range" type="range" min={start} max={end}
        value={selectedDay} aria-label="Дата на графіку"
        aria-valuetext={[dayLabel(selectedDay), ...selected.map(({label, amount}) => label + ' ' + format(amount)), details, selectedEvent].filter(Boolean).join(' · ')}
        onChange={event => selectNearest(event.currentTarget.valueAsNumber)} onKeyDown={event => {
          const forward = event.key === 'ArrowRight' || event.key === 'ArrowUp';
          if (!forward && event.key !== 'ArrowLeft' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          setActive(Math.max(0, Math.min(allDays.length - 1, activeIndex + (forward ? 1 : -1))));
        }} />}
    </div>
    <div className="price-history-dates">
      <span>Доступні дані · {dayLabel(start)}{start !== end && ' — ' + dayLabel(end)}</span>
      {series.some(item => item.points.length > 1) && <span className="price-trend-key">
        <span data-trend="up"><span aria-hidden="true">↑ </span>Зростання</span>
        <span data-trend="down"><span aria-hidden="true">↓ </span>Спад</span>
      </span>}
      {events?.size ? <span className="price-history-event-key">Зміна складу</span> : null}
    </div>
  </figure>;
}
