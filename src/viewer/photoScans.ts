import { publicAsset } from '../data/format';
import type { Photo } from '../data/models';
import { cardCorpusImage, cardCorpusImageUrls, collectionMediaPath, collectionMediaUrls } from '../data/service';
import type { PhotoGallery } from './models';
import { galleryImages } from './models';
import { isLandscapeScan } from './cardScan';

interface CardScan {
  src: string;
  landscape: boolean;
}

export function fullScanUrls(photos: Photo[]) {
  return [...new Set(photos.flatMap(({url}) => {
    const corpus = cardCorpusImage(url);
    if (corpus) return cardCorpusImageUrls(corpus.hash, corpus.size);
    const path = collectionMediaPath(url);
    return path ? collectionMediaUrls(path) : [publicAsset(url)];
  }))];
}

export function photoScans() {
  const entries = new Map<number, {scan?: CardScan; image?: HTMLImageElement}>();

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
    const entry: {scan?: CardScan; image: HTMLImageElement} = {image};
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
        entry.scan = {src: url, landscape: isLandscapeScan(image)};
      }
      return;
    }
  }

  return {
    get(index: number) { return entries.get(index)?.scan; },
    decoded(index: number) {
      const entry = entries.get(index);
      return entry?.scan ? entry.image : undefined;
    },
    prepare(gallery: PhotoGallery) {
      const {index, items} = gallery;
      for (const key of entries.keys()) if (Math.abs(key - index) > 1) forget(key);
      for (const adjacent of [index - 1, index + 1]) {
        if (items[adjacent]) void preload(adjacent, galleryImages(gallery, adjacent));
      }
    },
    forget,
    remember(index: number, scan: CardScan) {
      if (entries.get(index)?.scan?.src === scan.src) return;
      forget(index);
      entries.set(index, {scan});
    },
    clear() {
      for (const key of entries.keys()) forget(key);
    },
  };
}
