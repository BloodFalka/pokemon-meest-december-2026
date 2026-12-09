import { publicAsset } from '../data/format';
import type { Photo } from '../data/models';
import type { PhotoGallery } from './models';

export function fullScanUrls(photos: Photo[]) {
  return [...new Set(photos.map(photo => publicAsset(photo.url)))];
}

export function photoScans(onReady: () => void) {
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
        onReady();
      }
      return;
    }
  }

  return {
    get(index: number) { return entries.get(index)?.src; },
    prepare({index, items}: PhotoGallery) {
      for (const key of entries.keys()) if (Math.abs(key - index) > 1) forget(key);
      for (const adjacent of [index - 1, index + 1]) {
        const card = items[adjacent];
        if (card) void preload(adjacent, card.photos);
      }
    },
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
