export const collectorService = 'https://pokemon-meest-shared.abiboblf.chatgpt.site';

const mediaBase = (import.meta.env.VITE_CATALOG_MEDIA_BASE_URL || collectorService + '/media').replace(/\/$/, '');

export function mirroredCatalogImage(source: string) {
  if (!source.startsWith('https://assets.tcgdex.net/')) return '';
  const path = new URL(source).pathname;
  return mediaBase + '/tcgdex' + path;
}
