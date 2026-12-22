import { useEffect, useState } from 'react';
import type { MarketPrice, PricePrinting } from '../data/cardVariants';
import { withRequestTimeout } from '../data/requestTimeout';
import { collectorService } from '../data/service';

type Baseline = {day: number; previous: number | null; peak: number | null};
type Pending = {id: string; resolve: (baseline?: Baseline) => void};

const path = '/catalog/quotes/baselines';
const endpoint = import.meta.env.DEV ? path : collectorService + path;
const percentage = new Intl.NumberFormat('uk-UA', {style: 'percent', maximumFractionDigits: 2, signDisplay: 'exceptZero'});
const queue: Pending[] = [];
const requests = new Map<string, {validUntil: number; promise: Promise<Baseline | undefined>}>();

async function fetchBaselines(batch: Pending[], query: URLSearchParams) {
  try {
    const {baseline, amounts} = await withRequestTimeout(9_000, undefined, async signal => {
      const response = await fetch(endpoint + '?' + query, {signal});
      if (!response.ok) throw new Error('Price baselines unavailable');
      return await response.json() as {baseline: number; amounts: Record<string, Omit<Baseline, 'day'>>};
    });
    for (const {id, resolve} of batch) {
      resolve(amounts[id] ? {...amounts[id], day: baseline} : undefined);
    }
  } catch {
    for (const {id, resolve} of batch) {
      requests.delete(id);
      resolve(undefined);
    }
  }
}

function flushBaselines() {
  while (queue.length) {
    const query = new URLSearchParams();
    let bytes = 0;
    let count = 0;
    for (const {id} of queue) {
      const size = encodeURIComponent(id).length + 4;
      if (count && (count >= 24 || bytes + size > 5500)) break;
      query.append('id', id);
      bytes += size;
      count++;
    }
    void fetchBaselines(queue.splice(0, count), query);
  }
}

function loadBaseline(id: string) {
  const previous = requests.get(id);
  const now = Date.now();
  if (previous && previous.validUntil > now) return previous.promise;
  const promise = new Promise<Baseline | undefined>(resolve => {
    if (!queue.length) queueMicrotask(flushBaselines);
    queue.push({id, resolve});
  });
  requests.set(id, {validUntil: now + 300_000, promise});
  return promise;
}

export function PriceChange({ratio, label}: {ratio: number; label: string}) {
  const rounded = Math.round(Math.abs(ratio) * 10_000);
  const direction = !rounded ? 'flat' : ratio > 0 ? 'up' : 'down';
  return <span className="price-change" data-direction={direction}>
    <span aria-hidden="true">{direction === 'up' ? '▲' : direction === 'down' ? '▼' : '–'}</span>
    {percentage.format(ratio)} <span className="price-change-period">{label}</span>
  </span>;
}

export function MonthlyPriceChange({printing, variant, price}: {printing?: PricePrinting; variant: string; price: MarketPrice}) {
  const id = printing ? JSON.stringify([printing.set, printing.card, variant, price.market]) : '';
  const [quote, setQuote] = useState<{id: string; baseline: Baseline}>();

  useEffect(() => {
    if (!id) return;
    let current = true;
    void loadBaseline(id).then(baseline => {
      if (current) setQuote(baseline ? {id, baseline} : undefined);
    });
    return () => { current = false; };
  }, [id]);

  if (!quote || quote.id !== id) return null;
  const {day, previous, peak} = quote.baseline;
  if (previous && Date.parse(price.day) / 86_400_000 > day) {
    return <PriceChange ratio={(price.amount - previous) / previous} label="за міс." />;
  }
  return peak && price.amount <= peak ? <PriceChange ratio={(price.amount - peak) / peak} label="від піку" /> : null;
}
