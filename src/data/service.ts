export const collectorService = (import.meta.env.VITE_COLLECTOR_API_URL
  || 'https://api-production-aa2e4444.up.railway.app').replace(/\/$/, '');

const retiredMedia = 'https://pokemon-meest-shared.abiboblf.chatgpt.site/media';
const relayMedia = collectorService + '/media';
const r2Media = 'https://one-last-dep-media.poki-collector.workers.dev/media';
const configuredMedia = import.meta.env.VITE_CATALOG_MEDIA_BASE_URL?.replace(/\/$/, '');
const mediaBase = configuredMedia && configuredMedia !== retiredMedia ? configuredMedia : relayMedia;
const mediaMirrors = [...new Set([mediaBase, relayMedia, r2Media])];
const mediaAliases = [...mediaMirrors, retiredMedia];
const cardCorpusImages = 'https://img.cardcorpus.com';
const cardCorpusRelay = relayMedia + '/cardcorpus';
type CardCorpusSize = '240' | '480' | '960';

export function cardCorpusImage(source: string) {
  const prefix = [cardCorpusImages, cardCorpusRelay].find(base => source.startsWith(base + '/'));
  if (!prefix) return;
  const match = /^\/s1\/(240|480|960)\/([a-f\d]{32})\.avif$/i.exec(source.slice(prefix.length));
  if (match) return {size: match[1] as CardCorpusSize, hash: match[2]};
}

export function cardCorpusImageUrls(hash: string, size: CardCorpusSize) {
  const path = '/s1/' + size + '/' + hash + '.avif';
  return [cardCorpusRelay + path, cardCorpusImages + path];
}

export function catalogMirrorUrls(source: string) {
  if (!source.startsWith('https://assets.tcgdex.net/')) return [];
  const path = new URL(source).pathname;
  return mediaMirrors.map(mirror => mirror + '/tcgdex' + path);
}

export function originalCatalogImage(source: string) {
  const mirror = mediaAliases.find(base => source.startsWith(base + '/tcgdex/'));
  return mirror ? 'https://assets.tcgdex.net/' + source.slice(mirror.length + '/tcgdex/'.length) : source;
}

export function collectionMediaPath(source: string) {
  const mirror = mediaAliases.find(base => source.startsWith(base + '/photos/'));
  const relative = mirror ? source.slice(mirror.length + 1)
    : source.startsWith(import.meta.env.BASE_URL + 'photos/') ? source.slice(import.meta.env.BASE_URL.length)
      : source.replace(/^\.\//, '');
  return /^photos\/(?:[a-z\d_-]+\/)*[a-z\d_.-]+\.webp$/i.test(relative) ? relative : undefined;
}

export function collectionMediaUrls(path: string) {
  const local = import.meta.env.BASE_URL + path;
  return [mediaBase + '/' + path, local];
}
