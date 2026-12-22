const sitesService = 'https://pokemon-meest-shared.abiboblf.chatgpt.site';
export const collectorService = (import.meta.env.VITE_COLLECTOR_API_URL
  || 'https://one-last-dep-media.poki-collector.workers.dev/api').replace(/\/$/, '');

const sitesMedia = sitesService + '/media';
const mediaBase = (import.meta.env.VITE_CATALOG_MEDIA_BASE_URL || sitesMedia).replace(/\/$/, '');
const mediaMirrors = [...new Set([mediaBase, sitesMedia])];

export function catalogMirrorUrls(source: string) {
  if (!source.startsWith('https://assets.tcgdex.net/')) return [];
  const path = new URL(source).pathname;
  return mediaMirrors.map(mirror => mirror + '/tcgdex' + path);
}

export function originalCatalogImage(source: string) {
  const mirror = mediaMirrors.find(base => source.startsWith(base + '/tcgdex/'));
  return mirror ? 'https://assets.tcgdex.net/' + source.slice(mirror.length + '/tcgdex/'.length) : source;
}

export function collectionMediaPath(source: string) {
  const relative = source.startsWith(mediaBase + '/photos/') ? source.slice(mediaBase.length + 1)
    : source.startsWith(import.meta.env.BASE_URL + 'photos/') ? source.slice(import.meta.env.BASE_URL.length)
      : source.replace(/^\.\//, '');
  return /^photos\/(?:[a-z\d_-]+\/)*[a-z\d_.-]+\.webp$/i.test(relative) ? relative : undefined;
}

export function collectionMediaUrls(path: string) {
  const local = import.meta.env.BASE_URL + path;
  return mediaBase === sitesMedia ? [local] : [mediaBase + '/' + path, local];
}
