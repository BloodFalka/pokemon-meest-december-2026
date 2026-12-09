export const collectorService = 'https://pokemon-meest-shared.abiboblf.chatgpt.site';

const mediaOrigin = (import.meta.env.VITE_CATALOG_MEDIA_ORIGIN || collectorService).replace(/\/$/, '');

export function mirroredCatalogImage(source: string) {
  if (!source.startsWith('https://assets.tcgdex.net/')) return '';
  const path = new URL(source).pathname;
  return mediaOrigin + '/media/tcgdex' + path;
}
