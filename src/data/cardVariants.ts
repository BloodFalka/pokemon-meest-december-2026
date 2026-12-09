import type {Photo} from './models';

export interface MarketPrice {
  market: 'cardmarket' | 'tcgplayer';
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
  prices?: MarketPrice[];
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
