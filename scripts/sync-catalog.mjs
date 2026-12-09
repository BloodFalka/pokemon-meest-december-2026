import { setTimeout as pause } from 'node:timers/promises';
import { cardCorpusCatalog } from './cardcorpus.mjs';
import { setReleases } from '../src/data/set-releases.ts';

const upstream = 'https://api.tcgdex.net/v2/';
const backend = 'https://pokemon-meest-shared.abiboblf.chatgpt.site';
const audience = 'pokemon-meest-shared:catalog-import';
const languages = ['ja', 'en', 'zh-cn', 'zh-tw', 'ko'];
let identity;
let validUntil = 0;
let tokenRequest;

function group(items, size) {
  return Array.from({length: Math.ceil(items.length / size)}, (_, index) => items.slice(index * size, (index + 1) * size));
}

async function across(items, concurrency, action) {
  let next = 0;
  await Promise.all(Array.from({length: Math.min(items.length, concurrency)}, async () => {
    while (next < items.length) {
      const index = next++;
      await action(items[index], index);
    }
  }));
}

async function json(url, options = {}, {optional = false, timeout = 25000} = {}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    let error;
    let delay = 1000 * 2 ** attempt;
    try {
      const response = await fetch(url, {...options, signal: AbortSignal.timeout(timeout)});
      if (response.ok) return await response.json();
      await response.body?.cancel();
      if (optional && response.status === 404) return null;
      if (response.status < 500 && response.status !== 429) {
        return Promise.reject(new Error(new URL(url).pathname + ': HTTP ' + response.status));
      }
      const retryAfter = response.headers.get('retry-after');
      if (retryAfter && /^\d+$/.test(retryAfter)) delay = Math.max(delay, Number(retryAfter) * 1000);
      error = new Error(new URL(url).pathname + ': HTTP ' + response.status);
    } catch (failure) {
      error = failure;
    }
    if (attempt === 3) throw error;
    await pause(delay);
  }
}

async function credential() {
  if (Date.now() < validUntil) return identity;
  if (!tokenRequest) {
    tokenRequest = (async () => {
      const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
      url.searchParams.set('audience', audience);
      const {value} = await json(url, {headers: {authorization: 'Bearer ' + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}});
      if (typeof value !== 'string') throw new Error('GitHub did not return a workflow identity');
      const claims = JSON.parse(Buffer.from(value.split('.')[1], 'base64url'));
      identity = value;
      validUntil = claims.exp * 1000 - 30_000;
      return identity;
    })().finally(() => { tokenRequest = undefined; });
  }
  return tokenRequest;
}

async function write(path, body) {
  return json(backend + path, {
    method: 'POST',
    headers: {'content-type': 'application/json', authorization: 'Bearer ' + await credential()},
    body: JSON.stringify(body),
  }, {timeout: 90000});
}

function normalId(id) {
  return id.replaceAll('-', '').toUpperCase();
}

function normalNumber(id) {
  return String(id).toUpperCase().replace(/^0+(?=\d+$)/, '');
}

function mergeSupplement(set, release) {
  if (!release) return set;
  if (!set) return release;
  const extra = new Map(release.cards.map(card => [normalNumber(card.localId), card]));
  const cards = set.cards.map(card => {
    const key = normalNumber(card.localId);
    const supplement = extra.get(key);
    extra.delete(key);
    return {...supplement, ...card};
  });
  return {...set, cards: [...cards, ...extra.values()]};
}

async function sourceIndex(language) {
  const query = '{ sets @locale(lang: "' + language + '") { id name releaseDate logo symbol cardCount { total } } }';
  const {data} = await json(upstream + 'graphql', {
    method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({query}),
  });
  if (!Array.isArray(data?.sets) || data.sets.length === 0) throw new Error('Empty TCGdex index for ' + language);
  const all = [...data.sets];
  if (language === 'ja') {
    for (const release of Object.values(setReleases)) {
      if (all.some(set => normalId(set.id) === normalId(release.id))) continue;
      const {cards, sources, ...summary} = release;
      all.push(summary);
    }
  }
  return all;
}

function readSnapshot(language, id = '', optional = false) {
  const path = '/catalog/' + language + '/sets' + (id ? '/' + encodeURIComponent(id) : '');
  return json(backend + path + '?run=' + encodeURIComponent(process.env.GITHUB_RUN_ID ?? 'verify'),
    {cache: 'no-store'}, {optional});
}

function addJapaneseArt(set, reference) {
  if (!reference?.cards?.length || !set?.cards?.length) return set;
  const byNumber = new Map();
  const ambiguous = new Set();
  for (const card of reference.cards) {
    const number = normalNumber(card.localId);
    if (byNumber.has(number)) ambiguous.add(number);
    byNumber.set(number, card);
  }
  const cards = set.cards.map(card => {
    if (card.image || card.photo) return card;
    const number = normalNumber(card.localId);
    const art = byNumber.get(number);
    if (!art?.photo || ambiguous.has(number) || card.name.normalize('NFKC').replace(/\s+/g, '') !==
      art.name.normalize('NFKC').replace(/\s+/g, '')) return card;
    return {...card, photo: art.photo, photoThumb: art.photoThumb};
  });
  return {...set, cards};
}

async function metadata() {
  for (const language of languages) {
    const korean = language === 'ko' ? await cardCorpusCatalog(json, 'korean') : undefined;
    const japanese = language === 'ja' ? await cardCorpusCatalog(json, 'japanese').catch(error => {
      console.warn('Japanese reference art unavailable:', error.message);
    }) : undefined;
    const japaneseByCode = new Map(japanese?.index.map(set => [set.id.toUpperCase(), set]));
    const source = korean?.index ?? await sourceIndex(language);
    const index = source.map(set => {
      const replacement = japaneseByCode.get(set.id.toUpperCase());
      return replacement && !set.logo && !set.symbol
        ? {...set, logo: replacement.logo, symbol: replacement.symbol} : set;
    });
    const previous = await readSnapshot(language, '', true);
    const old = new Map((previous ?? []).map(({hasChecklist, ...set}) => [set.id, {summary: JSON.stringify(set), hasChecklist}]));
    const newest = [...index].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '')).slice(0, 8);
    const recent = new Set(newest.map(({id}) => id));
    const full = !previous || ['push', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME) || new Date().getUTCDay() === 0;
    const targets = index.filter(set => full || recent.has(set.id) || old.get(set.id)?.summary !== JSON.stringify(set));
    let written = 0;
    let withoutChecklist = 0;
    const checks = new Map();
    for (const batch of group(targets, 8)) {
      const snapshots = new Map();
      await across(batch, 3, async ({id}) => {
        const release = language === 'ja' ? Object.values(setReleases).find(item => normalId(item.id) === normalId(id)) : undefined;
        const set = korean ? await korean.detail(id)
          : await json(upstream + language + '/sets/' + encodeURIComponent(id), {}, {optional: true});
        let detail = mergeSupplement(set, release);
        const reference = japaneseByCode.get(id.toUpperCase());
        if (japanese && reference && detail?.cards?.some(card => !card.image && !card.photo)) {
          try {
            detail = addJapaneseArt(detail, await japanese.detail(reference.id));
          } catch (error) {
            console.warn(id + ': Japanese reference art unavailable: ' + error.message);
          }
        }
        const hasChecklist = !!detail?.cards?.length;
        checks.set(id, hasChecklist);
        if (!hasChecklist) withoutChecklist++;
        if (Array.isArray(detail?.cards)) snapshots.set(id, {...detail, id});
      });
      if (snapshots.size) {
        await write('/catalog/import', {language, sets: [...snapshots.values()]});
        written += snapshots.size;
      }
    }
    const published = index.map(set => ({...set, hasChecklist: checks.get(set.id) ?? old.get(set.id)?.hasChecklist}));
    await write('/catalog/import', {language, index: published});
    console.log(language + ': ' + index.length + ' sets, ' + written + ' checklists updated, ' + withoutChecklist + ' unavailable from TCGdex');
  }
}

function assetKey(base, suffix) {
  if (typeof base !== 'string') return '';
  try {
    const url = new URL(base);
    if (url.origin !== 'https://assets.tcgdex.net' || url.search || url.hash) return '';
    const key = 'tcgdex' + url.pathname + suffix;
    return /^tcgdex\/(ja|en|zh-cn|zh-tw|ko)\/(?:[a-z\d_+.%@-]+\/){0,8}[a-z\d_+.%@-]+\.webp$/i.test(key)
      && key.length <= 230 && !/%(?:2f|5c|2e|25|00)/i.test(key) ? key : '';
  } catch {
    return '';
  }
}

async function imageInventory() {
  const keys = new Set();
  for (const language of languages) {
    const index = await readSnapshot(language);
    // Seed the original English Base Set early so the public media route can be checked during the import.
    if (language === 'en') index.sort((a, b) => Number(b.id === 'base1') - Number(a.id === 'base1'));
    for (const set of index) {
      keys.add(assetKey(set.logo, '.webp'));
      keys.add(assetKey(set.symbol, '.webp'));
    }
    await across(index, 5, async ({id}) => {
      const set = await readSnapshot(language, id, true);
      for (const card of set?.cards ?? []) keys.add(assetKey(card.image, '/high.webp'));
    });
  }
  keys.delete('');
  const baseCard = 'tcgdex/en/base/base1/1/high.webp';
  return keys.delete(baseCard) ? [baseCard, ...keys] : [...keys];
}

async function storedImages() {
  const known = new Set();
  for (const missing of [false, true]) {
    let cursor;
    do {
      const page = await write('/catalog/media/inventory', {cursor, missing});
      for (const {key} of page.items) known.add(key);
      cursor = page.cursor ?? undefined;
    } while (cursor);
  }
  return known;
}

const assetHost = 'https://assets.tcgdex.net/';
const mediaProbe = 'tcgdex/en/base/base1/1/high.webp';
const maxImageBytes = 5 * 1024 * 1024;
const maxUploadBytes = 7 * 1024 * 1024;

async function readImage(key) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let delay = 700 * 2 ** attempt;
    let reason = 'network';
    try {
      const response = await fetch(assetHost + key.slice(7), {
        signal: AbortSignal.timeout(18000),
        headers: {'user-agent': 'PokiCollectorCatalogMirror/1.0'},
      });
      if (response.status === 404 || response.status === 410) {
        await response.body?.cancel();
        return {key, missing: true};
      }
      if (response.ok && Number(response.headers.get('content-length')) <= maxImageBytes) {
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length <= maxImageBytes && bytes.toString('ascii', 0, 4) === 'RIFF'
          && bytes.toString('ascii', 8, 12) === 'WEBP') return {key, data: bytes.toString('base64')};
        return {key, error: 'unexpected image format or size'};
      }
      const retryAfter = response.headers.get('retry-after');
      if (retryAfter && /^\d+$/.test(retryAfter)) delay = Math.max(delay, Number(retryAfter) * 1000);
      await response.body?.cancel();
      reason = 'upstream HTTP ' + response.status;
    } catch (error) {
      reason = error.name;
    }
    if (attempt === 2) return {key, error: reason};
    await pause(delay);
  }
}

async function uploadImages(images) {
  const groups = [[]];
  let size = 0;
  for (const image of images) {
    const bytes = (image.data?.length ?? 0) + image.key.length + 100;
    if (size + bytes > maxUploadBytes) {
      groups.push([]);
      size = 0;
    }
    groups.at(-1).push(image);
    size += bytes;
  }
  for (const group of groups) {
    if (group.length) await write('/catalog/media/upload', {images: group});
  }
}

async function mirrorMedia() {
  const [known, keys] = await Promise.all([storedImages(), imageInventory()]);
  const pending = keys.filter(key => !known.has(key));
  const totals = {saved: 0, missing: 0};
  if (pending[0] === mediaProbe) {
    const sample = await readImage(pending.shift());
    if (sample.error || sample.missing) throw new Error('Media preflight could not read the sample: ' + (sample.error ?? '404'));
    await uploadImages([sample]);
    const mirrored = await fetch(backend + '/media/' + mediaProbe, {method: 'HEAD', cache: 'no-store'});
    if (!mirrored.ok || mirrored.headers.get('content-type') !== 'image/webp') {
      throw new Error('Media preflight could not read the uploaded sample: ' + mirrored.status);
    }
    totals.saved++;
    console.log('Verified first high-resolution image in our storage.');
  }
  console.log(keys.length + ' source images, ' + known.size + ' previously checked, ' + pending.length + ' pending');
  let count = 0;
  let retry = [];
  async function runBatches(input) {
    await across(group(input, 12), 4, async keys => {
      const found = [];
      await across(keys, 4, async key => {
        const image = await readImage(key);
        if (image.error) {
          retry.push(key);
          if (retry.length <= 4) console.error(key + ': ' + image.error);
        } else found.push(image);
      });
      try {
        await uploadImages(found);
        totals.saved += found.filter(image => !image.missing).length;
        totals.missing += found.filter(image => image.missing).length;
      } catch (error) {
        if (retry.length <= 4) console.error(error.message);
        retry.push(...found.map(image => image.key));
      }
      count++;
      if (count % 40 === 0) console.log('Batches:', count, 'saved:', totals.saved, 'upstream missing:', totals.missing, 'retry:', retry.length);
      await pause(300);
    });
  }
  await runBatches(pending);
  if (retry.length) {
    const pendingRetry = retry;
    retry = [];
    await pause(10000);
    await runBatches(pendingRetry);
  }
  console.log(JSON.stringify({...totals, retry: retry.length}));
  if (retry.length) throw new Error('Remaining images will be retried on the next run');
}

if (process.argv[2] === 'metadata') await metadata();
else if (process.argv[2] === 'images') await mirrorMedia();
else throw new Error('Expected metadata or images');
