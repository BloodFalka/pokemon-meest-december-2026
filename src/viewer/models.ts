import type { Photo } from '../data/models';

export interface GalleryPhoto {
  label: string;
  photos: Photo[];
  rarity?: string;
}

export interface PhotoGallery {
  items: GalleryPhoto[];
  index: number;
}

export interface PhotoRequest extends GalleryPhoto {
  card: boolean;
  thumbnail: HTMLElement;
  gallery?: PhotoGallery;
}

export interface ViewerState {
  label: string;
  card: boolean;
  hint: string;
  face: 'front' | 'back';
  photoState: 'idle' | 'loading' | 'ready' | 'failed';
  position?: {index: number; length: number};
  rarity?: string;
}
