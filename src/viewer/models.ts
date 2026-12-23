import type { ReactNode } from 'react';
import type { Photo } from '../data/models';
import { imagesForVariant, selectedCardVariant } from '../data/cardVariants';
import type { CardVariant, PricePrinting } from '../data/cardVariants';
import { firstPhotoThumbnail } from '../data/photoPreviews';
import { wishKey } from '../wishlist/store';
import type { WishCard } from '../wishlist/store';
import type { LenticularFrame } from './lenticular';

export interface GalleryPhoto {
  label: string;
  photos: Photo[];
  back?: string | null;
  backExample?: string;
  backThumb?: string;
  refreshMedia?: (signal: AbortSignal) => Promise<Pick<GalleryPhoto, 'photos' | 'back' | 'backThumb' | 'backExample'> | undefined>;
  lenticularFrames?: readonly LenticularFrame[];
  rarityBadge?: ReactNode;
  favoriteControl?: ReactNode;
  collectionControl?: ReactNode;
  labelLanguage?: string;
  originalName?: {text: string; language: string};
  rarity?: string;
  wish?: WishCard;
  printing?: PricePrinting;
  defaultVariant?: string;
  variants?: CardVariant[];
  fixedWish?: boolean;
}

export interface PhotoGallery {
  items: GalleryPhoto[];
  index: number;
  readVariant?: (key: string) => string | undefined;
  writeVariant?: (key: string, variant: string) => void;
  loadMore?: (signal: AbortSignal) => Promise<{items: GalleryPhoto[]; more: boolean}>;
}

export function galleryVariant(gallery: PhotoGallery, index = gallery.index) {
  const item = gallery.items[index];
  return item && selectedCardVariant(item, item.wish && gallery.readVariant?.(item.wish.key));
}

export function galleryImages(gallery: PhotoGallery, index = gallery.index) {
  const item = gallery.items[index];
  if (!item) return [];
  return item.fixedWish ? item.photos : imagesForVariant(item, galleryVariant(gallery, index));
}

export function wishForVariant(item: GalleryPhoto, variant?: CardVariant): WishCard | undefined {
  const wish = item.wish;
  if (item.fixedWish || !wish?.cardId || !variant) return wish;
  return {...wish, key: wishKey(wish.lang, wish.set, wish.cardId, variant.id),
    variant: {id: variant.id, label: variant.label}, thumbnail: firstPhotoThumbnail(imagesForVariant(item, variant))};
}

export interface ScanPhotoDetails {
  number?: string;
  set?: string;
  language?: string;
}

export interface PhotoReview {
  photo: string;
  progress: string;
  sourceDetails: ScanPhotoDetails;
  matches: (ScanPhotoDetails & {difference?: string})[];
  choose: (index: number) => void;
  skip?: () => void;
  search?: () => void;
  showAll?: () => void;
}

export interface PhotoRequest extends GalleryPhoto {
  review?: PhotoReview;
  toolbar?: ReactNode;
  showFlipControl?: boolean;
  card: boolean;
  thumbnail: HTMLElement;
  input: 'pointer' | 'keyboard';
  gallery?: PhotoGallery;
}

export interface ViewerState {
  label: string;
  labelLanguage?: GalleryPhoto['labelLanguage'];
  originalName?: GalleryPhoto['originalName'];
  card: boolean;
  face: 'front' | 'back';
  photoState: 'idle' | 'loading' | 'ready' | 'failed';
  position?: {index: number; length: number; more?: boolean};
  galleryItem?: GalleryPhoto;
  lenticular?: {index: number; length: number};
  rarity?: string;
  wish?: WishCard;
  printing?: PricePrinting;
  variants?: CardVariant[];
  variant?: CardVariant;
  defaultVariant?: string;
}
