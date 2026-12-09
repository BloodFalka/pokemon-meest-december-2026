import { publicAsset } from '../data/format';
import type { Photo } from '../data/models';
import { collectionMediaPath, collectionMediaUrls } from '../data/service';
import type { PhotoGallery } from './models';
import { galleryImages } from './models';

export function fullScanUrls(photos: Photo[]) {
  return [...new Set(photos.flatMap(({url}) => {
    const path = collectionMediaPath(url);
    return path ? collectionMediaUrls(path) : [publicAsset(url)];
  }))];
}

export function photoScans() {
  const entries = new Map<number, {src?: string; image?: HTMLImageElement}>();

  function forget(index: number) {
    const entry = entries.get(index);
    entries.delete(index);
    entry?.image?.removeAttribute('src');
  }

  async function preload(index: number, photos: Photo[]) {
    if (entries.has(index) || !photos.length) return;
    const image = new Image();
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    const entry = {image, src: ''};
    entries.set(index, entry);
    for (const url of fullScanUrls(photos)) {
      if (entries.get(index) !== entry) return;
      image.src = url;
      try {
        await image.decode();
      } catch {
        continue;
      }
      if (entries.get(index) === entry) {
        entry.src = url;
      }
      return;
    }
  }

  return {
    get(index: number) { return entries.get(index)?.src; },
    prepare(gallery: PhotoGallery) {
      const {index, items} = gallery;
      for (const key of entries.keys()) if (Math.abs(key - index) > 1) forget(key);
      for (const adjacent of [index - 1, index + 1]) {
        if (items[adjacent]) void preload(adjacent, galleryImages(gallery, adjacent));
      }
    },
    forget,
    remember(index: number, src: string) {
      if (entries.get(index)?.src === src) return;
      forget(index);
      entries.set(index, {src});
    },
    clear() {
      for (const key of entries.keys()) forget(key);
    },
  };
}
