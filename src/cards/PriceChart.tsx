import { useState } from 'react';
import type { PointerEvent } from 'react';
import { dayLabel, historyPeriods } from '../data/priceHistory';
import type { HistoryMonths, PricePoint } from '../data/priceHistory';

interface ChartSeries {
  id: 'cardmarket' | 'tcgplayer' | 'collection';
  label: string;
  points: PricePoint[];
}

export function PricePeriods({months, onChange, label}: {
  months: HistoryMonths; onChange: (value: HistoryMonths) => void; label: string;
}) {
  return <div className="price-periods" role="group" aria-label={label}>
    {historyPeriods.map(([value, text]) => <button key={value} type="button" aria-pressed={months === value}
      onClick={() => onChange(value)}>{text}</button>)}
  </div>;
}

export function PriceChart({series, start, end, label, format, coverage, fitRange = false}: {
  series: ChartSeries[]; start: number; end: number; label: string; format: (amount: number) => string;
  coverage?: ReadonlyMap<number, string>; fitRange?: boolean;
}) {
  const [active, setActive] = useState<number>();
  const points = series.flatMap(item => item.points);
  const allDays = [...new Set(points.map(([day]) => day))].sort((a, b) => a - b);
  const activeIndex = Math.min(active ?? allDays.length - 1, allDays.length - 1);
  const selectedDay = allDays[activeIndex];
  const selected = series.flatMap(item => {
    const point = item.points.find(([day]) => day === selectedDay);
    return point ? [{id: item.id, label: item.label, amount: point[1]}] : [];
  });
  const details = coverage?.get(selectedDay);
  const max = points.reduce((highest, [, value]) => Math.max(highest, value), 0);
  const min = points.reduce((lowest, [, value]) => Math.min(lowest, value), max);
  const pad = Math.max((max - min) / 6, max * .01, .02);
  const low = fitRange ? Math.max(0, min - pad) : 0;
  const high = fitRange ? max + pad : max || 1;
  const x = (day: number) => 5 + (day - start) * 350 / (end - start);
  const y = (amount: number) => 8 + (high - amount) / (high - low) * 108;
  const dot = (day: number, amount: number) => 'M' + x(day) + ',' + y(amount) + 'h.001';

  function scrub(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const chartX = (event.clientX - rect.left) * 360 / rect.width;
    const day = start + (end - start) * (chartX - 5) / 350;
    setActive(allDays.reduce((index, nextDay, next) =>
      Math.abs(nextDay - day) < Math.abs(allDays[index] - day) ? next : index, 0));
  }

  return <figure className="price-history-chart" aria-label={label}>
    <figcaption className="price-history-point">
      <time>{dayLabel(selectedDay)}</time>
      {selected.map(({id, label, amount}) => <strong key={id} data-market={id}>
        <span className="price-series-mark" aria-hidden="true" />
        <span className="visually-hidden">{label} </span>{format(amount)}
      </strong>)}
      {details && <span className="price-history-coverage">{details}</span>}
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
          return <g data-market={id} key={id}>
            {fitRange && points.length > 1 && <polygon className="price-history-area"
              points={x(points[0][0]) + ',116 ' + line + ' ' + x(points[points.length - 1][0]) + ',116'} />}
            <polyline className="price-history-line" points={line} />
            {points.length === 1 && <path className="price-history-dot" d={dot(...points[0])} strokeWidth="6" />}
          </g>;
        })}
        {selected.map(({id, amount}) => <path data-market={id} className="price-history-dot" key={id}
          d={dot(selectedDay, amount)} strokeWidth="8" />)}
      </svg>
    </div>
    {allDays.length > 1 && <input className="price-history-range" type="range" min="0" max={allDays.length - 1}
      value={activeIndex} aria-label="Дата на графіку"
      aria-valuetext={[dayLabel(selectedDay), ...selected.map(({label, amount}) => label + ' ' + format(amount)), details].filter(Boolean).join(' · ')}
      onChange={event => setActive(event.currentTarget.valueAsNumber)} />}
    <div className="price-history-dates"><span>{dayLabel(start)}</span><span>{dayLabel(end)}</span></div>
  </figure>;
}
