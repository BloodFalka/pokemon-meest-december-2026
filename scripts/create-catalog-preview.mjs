import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import sharp from 'sharp';

const api = process.env.CATALOG_API_ORIGIN || 'https://pokemon-meest-shared.abiboblf.chatgpt.site';
const mirror = (process.env.VITE_CATALOG_MEDIA_BASE_URL || 'https://one-last-dep-media.poki-collector.workers.dev/media').replace(/\/$/, '');
const output = new URL('../dist/catalog-preview/', import.meta.url);

async function publicResponse(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(7_000)});
  if (!response.ok) throw new Error(response.status + ' from ' + url);
  return response;
}

async function saveArtwork({card}) {
  const original = card.image?.startsWith('https://assets.tcgdex.net/') ? card.image + '/low.webp' : undefined;
  const mirrored = original && mirror + '/tcgdex' + new URL(original).pathname;
  const sources = new Set([card.photoThumb, mirrored, original, card.photo].filter(Boolean));
  for (const source of sources) {
    if (!source.startsWith('https://')) continue;
    try {
      const response = await publicResponse(source);
      const bytes = Buffer.from(await response.arrayBuffer());
      const artwork = await sharp(bytes).rotate().resize({width: 360, withoutEnlargement: true}).webp({quality: 84}).toBuffer();
      const name = createHash('sha256').update(artwork).digest('hex').slice(0, 20) + '.webp';
      await writeFile(new URL(name, output), artwork);
      return name;
    } catch {
      // Try the other artwork already included in the public catalog.
    }
  }
}

try {
  const {items, featuredYear} = await (await publicResponse(api + '/catalog/cards')).json();
  if (!Array.isArray(items) || !items.length || !Number.isSafeInteger(featuredYear)) {
    throw new Error('Catalog returned an invalid featured page');
  }
  await mkdir(output, {recursive: true});
  const entries = [];
  for (let start = 0; start < items.length; start += 8) {
    entries.push(...await Promise.all(items.slice(start, start + 8).map(async hit => ({
      ...hit, previewArtwork: await saveArtwork(hit),
    }))));
  }
  await writeFile(new URL('featured.json', output), JSON.stringify({
    items: entries, featuredYear, captured: new Date().toISOString().slice(0, 10),
  }));
  console.log('Catalog preview:', entries.length, 'cards,', entries.filter(hit => hit.previewArtwork).length, 'local images');
} catch (error) {
  console.warn('Catalog preview is unavailable for this build.', error.message);
}
