import type {Photo} from './models';

export type Marketplace = 'cardmarket' | 'tcgplayer';
export const marketNames = {cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer'};

export interface PricePrinting {
  set: string;
  card: string;
}

export interface MarketPrice {
  market: Marketplace;
  currency: 'EUR' | 'USD';
  amount: number;
  day: string;
}

export interface CardVariant {
  id: string;
  label: string;
  finish?: string;
  photo?: Photo;
  borrowedImage?: boolean;
  marketProducts?: Partial<Record<Marketplace, number>>;
  prices?: MarketPrice[];
}

export function marketProductUrl(market: Marketplace, product?: number) {
  if (product === undefined || !Number.isSafeInteger(product) || product <= 0) return undefined;
  return market === 'cardmarket' ? 'https://www.cardmarket.com/en/Pokemon/Products?idProduct=' + product
    : 'https://www.tcgplayer.com/product/' + product;
}

export interface VariantImages {
  photos: Photo[];
  variants?: CardVariant[];
  defaultVariant?: string;
}

export function selectedCardVariant(card: Pick<VariantImages, 'variants' | 'defaultVariant'>, selected?: string) {
  return card.variants?.find(variant => variant.id === selected)
    ?? card.variants?.find(variant => variant.id === card.defaultVariant) ?? card.variants?.[0];
}

export function imagesForVariant(card: VariantImages, variant?: CardVariant) {
  if (!variant?.photo) return card.photos;
  if (variant.id === selectedCardVariant(card)?.id && card.photos.length) return [...card.photos, variant.photo];
  return [variant.photo, ...card.photos];
}

export const isPaperVariant = (variant?: CardVariant) => variant?.finish === 'non_holo';

export function preferredMarketPrice(variant: CardVariant | undefined, language?: string) {
  const prices = variant?.prices?.filter(price => Number.isFinite(price.amount) && price.amount >= 0);
  const preferred = language === 'en' ? 'tcgplayer' : 'cardmarket';
  return prices?.find(price => price.market === preferred) ?? prices?.[0];
}
