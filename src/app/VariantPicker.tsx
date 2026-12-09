import type {CardVariant, MarketPrice} from '../data/cardVariants';

const markets = {cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer'};
const currencies = {
  EUR: new Intl.NumberFormat('uk-UA', {style: 'currency', currency: 'EUR'}),
  USD: new Intl.NumberFormat('uk-UA', {style: 'currency', currency: 'USD'}),
};
const date = new Intl.DateTimeFormat('uk-UA', {dateStyle: 'medium', timeZone: 'UTC'});

function Price({price}: {price: MarketPrice}) {
  const {market, currency, amount, day} = price;
  return <span className="variant-quote" title={date.format(new Date(day + 'T00:00:00Z'))}>
    <span>{markets[market]}</span> <strong>{currencies[currency].format(amount)}</strong>
  </span>;
}

export function VariantPicker({variants, selected, defaultVariant, onSelect, label}: {
  variants: CardVariant[]; selected: CardVariant; defaultVariant?: string; onSelect: (id: string) => void; label: string;
}) {
  return <div className="variant-picker">
    {variants.length > 1 ? <select aria-label={label} value={selected.id} onChange={event => onSelect(event.currentTarget.value)}>
      {variants.map(variant => <option key={variant.id} value={variant.id}>{variant.label}</option>)}
    </select> : <span className="single-variant">{selected.label}</span>}
    <div className="variant-prices" aria-live="polite">
      {selected.prices?.length ? selected.prices.map(price => <Price price={price} key={price.market} />) : <span>Ціни немає</span>}
    </div>
    {(selected.borrowedImage || (!selected.photo && selected.id !== (defaultVariant ?? variants[0]?.id))) &&
      <span className="variant-image-note">Ілюстрація іншого варіанта</span>}
  </div>;
}
