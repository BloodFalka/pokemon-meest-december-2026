import { usePrices } from './currency';
import { preferredMarketPrice } from '../data/cardVariants';
import { MonthlyPriceChange } from '../cards/PriceChange';
import type { CardVariant, PricePrinting } from '../data/cardVariants';

export function VariantPrice({variant, language, printing}: {variant: CardVariant; language?: string; printing?: PricePrinting}) {
  const {formatPrice} = usePrices();
  const price = preferredMarketPrice(variant, language);
  return <span className="variant-price">
    <span aria-live="polite">{price ? <strong>{formatPrice(price.amount, {from: price.currency})}</strong> : 'Ціни немає'}</span>
    {price && <MonthlyPriceChange printing={printing} variant={variant.id} price={price} />}
  </span>;
}

export function VariantPicker({variants, selected, defaultVariant, onSelect, label, language, printing}: {
  variants: CardVariant[]; selected: CardVariant; defaultVariant?: string; onSelect: (id: string) => void;
  label: string; language?: string; printing?: PricePrinting;
}) {
  return <div className="variant-picker">
    {variants.length > 1 ? <select aria-label={label} value={selected.id} onChange={event => onSelect(event.currentTarget.value)}>
      {variants.map(variant => <option key={variant.id} value={variant.id}>{variant.label}</option>)}
    </select> : <span className="single-variant">{selected.label}</span>}
    <VariantPrice variant={selected} language={language} printing={printing} />
    {(selected.borrowedImage || (!selected.photo && selected.id !== (defaultVariant ?? variants[0]?.id))) &&
      <span className="variant-image-note">Ілюстрація іншого варіанта</span>}
  </div>;
}
