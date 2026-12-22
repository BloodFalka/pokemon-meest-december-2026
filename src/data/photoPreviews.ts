import { publicAsset } from './format';
import type { Photo } from './models';
import { cardCorpusImage, cardCorpusImageUrls, catalogMirrorUrls, collectionMediaPath, collectionMediaUrls, originalCatalogImage } from './service';

export interface ImagePreview {
  src: string;
  srcSet?: string;
}

function responsive(small: string, medium: string, smallWidth: number): ImagePreview {
  return {src: small, srcSet: `${small} ${smallWidth}w, ${medium} 480w`};
}

function sourcePreviews(source: string): ImagePreview[] {
  if (/^\.\/catalog-preview\/[a-f\d]{20}\.webp$/.test(source)) return [{src: publicAsset(source)}];
  const original = originalCatalogImage(source);
  const tcgdex = /^(https:\/\/assets\.tcgdex\.net\/.+)\/(?:low|medium|high)\.webp$/.exec(original)?.[1];
  if (tcgdex) {
    const small = tcgdex + '/low.webp';
    const medium = catalogMirrorUrls(tcgdex + '/medium.webp');
    return catalogMirrorUrls(small).flatMap((src, index) => [responsive(src, medium[index], 245), {src}]);
  }
  const corpus = cardCorpusImage(source);
  if (corpus) {
    const medium = cardCorpusImageUrls(corpus.hash, '480');
    return cardCorpusImageUrls(corpus.hash, '240').flatMap((src, index) => [responsive(src, medium[index], 240), {src}]);
  }
  const path = collectionMediaPath(source);
  if (path?.startsWith('photos/thumbs/')) return collectionMediaUrls(path).map(src => ({src}));
  if (/^https:\/\/limitlesstcg\.nyc3\.cdn\.digitaloceanspaces\.com\/.+_SM\.png$/i.test(source)) return [{src: source}];
  return [];
}

export function photoPreviews({url, thumb}: Photo): ImagePreview[] {
  const available = sourcePreviews(url);
  if (available.length || !thumb || thumb === url) return available;
  const sizedThumb = sourcePreviews(thumb);
  return sizedThumb.length ? sizedThumb : [{src: publicAsset(thumb)}];
}

export function firstPhotoThumbnail(photos: Photo[]) {
  return photos.flatMap(photoPreviews)[0]?.src;
}
