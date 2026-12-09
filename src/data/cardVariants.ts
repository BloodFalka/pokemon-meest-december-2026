import type {Photo} from './models';

export type Marketplace = 'cardmarket' | 'tcgplayer';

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

export function selectedCardVariant(card: VariantImages, selected?: string) {
  return card.variants?.find(variant => variant.id === selected)
    ?? card.variants?.find(variant => variant.id === card.defaultVariant) ?? card.variants?.[0];
}

export function imagesForVariant(card: VariantImages, variant?: CardVariant) {
  if (!variant?.photo) return card.photos;
  if (variant.id === selectedCardVariant(card)?.id && card.photos.length) return [...card.photos, variant.photo];
  return [variant.photo];
}

export const isPaperVariant = (variant?: CardVariant) => variant?.finish === 'non_holo';
