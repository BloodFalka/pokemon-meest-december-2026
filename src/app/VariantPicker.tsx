import { marketProductUrl } from '../data/cardVariants';
import type {CardVariant, MarketPrice, Marketplace} from '../data/cardVariants';

const markets = ['cardmarket', 'tcgplayer'] as const;
const marketNames = {cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer'};
const currencies = {
  EUR: new Intl.NumberFormat('uk-UA', {style: 'currency', currency: 'EUR'}),
  USD: new Intl.NumberFormat('uk-UA', {style: 'currency', currency: 'USD'}),
};
const date = new Intl.DateTimeFormat('uk-UA', {dateStyle: 'medium', timeZone: 'UTC'});

function MarketQuote({market, price, product}: {market: Marketplace; price?: MarketPrice; product?: number}) {
  const href = marketProductUrl(market, product);
  if (!href && !price) return null;
  const day = price && date.format(new Date(price.day + 'T00:00:00Z'));
  const quote = <>
    <span className="variant-market-name">{marketNames[market]}{href && <span aria-hidden="true"> ↗</span>}</span>
    {price && <strong>{currencies[price.currency].format(price.amount)}</strong>}
  </>;
  if (!href) return <span className="variant-quote" title={day}>{quote}</span>;
  return <a className="variant-quote variant-market-link" href={href} target="_blank" rel="noopener noreferrer" title={day}>
    {quote}<span className="visually-hidden"> · відкрити сторінку карти в новій вкладці</span>
  </a>;
}

export function VariantPicker({variants, selected, defaultVariant, onSelect, label}: {
  variants: CardVariant[]; selected: CardVariant; defaultVariant?: string; onSelect: (id: string) => void; label: string;
}) {
  return <div className="variant-picker">
    {variants.length > 1 ? <select aria-label={label} value={selected.id} onChange={event => onSelect(event.currentTarget.value)}>
      {variants.map(variant => <option key={variant.id} value={variant.id}>{variant.label}</option>)}
    </select> : <span className="single-variant">{selected.label}</span>}
    <div className="variant-prices" aria-live="polite">
      {!selected.prices?.length && <span className="variant-no-price">Ціни немає</span>}
      {markets.map(market => <MarketQuote key={market} market={market} product={selected.marketProducts?.[market]}
        price={selected.prices?.find(price => price.market === market)} />)}
    </div>
    {(selected.borrowedImage || (!selected.photo && selected.id !== (defaultVariant ?? variants[0]?.id))) &&
      <span className="variant-image-note">Ілюстрація іншого варіанта</span>}
  </div>;
}
