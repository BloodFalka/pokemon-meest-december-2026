import type { Photo } from '../data/models';

export interface GalleryPhoto {
  label: string;
  photos: Photo[];
  translation?: string;
  rarity?: string;
}

export interface PhotoGallery {
  items: GalleryPhoto[];
  index: number;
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
}
