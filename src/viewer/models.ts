import type { Photo } from '../data/models';
import { imagesForVariant, selectedCardVariant } from '../data/cardVariants';
import type { CardVariant } from '../data/cardVariants';
import type { WishCard } from '../wishlist/store';

export interface GalleryPhoto {
  label: string;
  photos: Photo[];
  back?: string;
  translation?: string;
  rarity?: string;
  wish?: WishCard;
  defaultVariant?: string;
  variants?: CardVariant[];
}

export interface PhotoGallery {
  items: GalleryPhoto[];
  index: number;
  readVariant?: (key: string) => string | undefined;
  writeVariant?: (key: string, variant: string) => void;
}

export function galleryVariant(gallery: PhotoGallery, index = gallery.index) {
  const item = gallery.items[index];
  return item && selectedCardVariant(item, item.wish && gallery.readVariant?.(item.wish.key));
}

export function galleryImages(gallery: PhotoGallery, index = gallery.index) {
  const item = gallery.items[index];
  return item ? imagesForVariant(item, galleryVariant(gallery, index)) : [];
}

export interface PhotoRequest extends GalleryPhoto {
  card: boolean;
  thumbnail: HTMLElement;
  input: 'pointer' | 'keyboard';
  gallery?: PhotoGallery;
}

export interface ViewerState {
  label: string;
  translation?: string;
  card: boolean;
  face: 'front' | 'back';
  photoState: 'idle' | 'loading' | 'ready' | 'failed';
  position?: {index: number; length: number};
  rarity?: string;
  wish?: WishCard;
  variants?: CardVariant[];
  variant?: CardVariant;
  defaultVariant?: string;
}
