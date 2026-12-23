import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { applyCardCorpusPrices, cardCorpusCatalog, cardCorpusLegacyIds, cardCorpusMarketProducts, cardCorpusPrices } from './cardcorpus.mjs';
import { extraReferenceSetIds, normalReferenceName, referenceAliases, referenceCardKey, referenceSubsets } from './catalog-reference.mjs';
import { appendReferenceCards, cardCorpusKey, legacyCardOwners, recoverReferenceCards, vintageReference } from './catalog-card-matching.mjs';
import { catalogChecklistStats, matchingSourceSummary } from './catalog-repairs.mjs';
import { omittedCatalogSet, retiredCatalogSetIds } from '../src/data/catalog-set-aliases.ts';
import { universalSetArtworkKey } from '../src/data/setArtwork.ts';
import { setReleases } from '../src/data/set-releases.ts';

const backend = process.env.CATALOG_API_ORIGIN ? new URL(process.env.CATALOG_API_ORIGIN).origin
  : 'https://api-production-aa2e4444.up.railway.app';
const audience = 'pokemon-meest-shared:catalog-import';
const languages = ['ja', 'en', 'zh-tw', 'zh-cn', 'ko'];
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

async function write(path, body, origin = backend) {
  return json(origin + path, {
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

function readSnapshot(language, id = '', optional = false) {
  const path = '/catalog/' + language + '/sets' + (id ? '/' + encodeURIComponent(id) : '');
  return json(backend + path + '?run=' + encodeURIComponent(process.env.GITHUB_RUN_ID ?? 'verify'),
    {cache: 'no-store'}, {optional});
}

const corpusEditions = {ja: 'japanese', en: 'english', 'zh-cn': 'zh-hans', 'zh-tw': 'zh-hant', ko: 'korean'};
function referenceSets(index, source, language) {
  const titleCount = new Map();
  for (const set of source) {
    const name = normalReferenceName(set.name);
    titleCount.set(name, (titleCount.get(name) ?? 0) + 1);
  }
  const codes = new Map(index.map(set => [set.id.toUpperCase(), set]));
  const bySourceId = new Map(index.map(set => [set.sourceId, set]));
  const names = new Map();
  for (const set of index) {
    for (const name of new Set([normalReferenceName(set.name), normalReferenceName(set.englishName)])) {
      if (!name) continue;
      const matches = names.get(name) ?? [];
      matches.push(set);
      names.set(name, matches);
    }
  }
  return set => {
    if (set.sourceId) return bySourceId.get(set.sourceId);
    const canonicalJapanese = language === 'ja' && {'SM1+':'SM1+', 'sm2+':'SM2+', 'SM4p':'SM4+', 'SM5+':'SM5+'}[set.id];
    if (canonicalJapanese) return codes.get(canonicalJapanese.toUpperCase());
    const vintage = vintageReference(language, set.id);
    if (vintage) return bySourceId.get(vintage.source);
    const alias = referenceAliases[language]?.[set.id];
    if (typeof alias === 'string') return codes.get(alias.toUpperCase());
    const title = normalReferenceName(set.name);
    const code = codes.get(set.id.toUpperCase());
    if (code && (set.releaseDate === code.releaseDate || names.get(title)?.includes(code))) return code;
    const matches = names.get(title) ?? [];
    if (matches.length === 1 && titleCount.get(title) === 1) return matches[0];
    const sameCount = matches.filter(reference => reference.cardCount.total === set.cardCount?.total);
    return sameCount.length === 1 && titleCount.get(title) === 1 ? sameCount[0] : undefined;
  };
}

async function archiveRetiredSets(language) {
  // Keep the original payload while removing retired entries from global card search.
  await across(retiredCatalogSetIds[language] ?? [], 3, async id => {
    const saved = await readSnapshot(language, id, true);
    if (!saved?.cards?.length) return;
    await write('/catalog/import', {language, sets: [{...saved, legacyCards: saved.cards, cards: [],
      cardCount: {...saved.cardCount, total: 0}}]});
  });
}

function catalogSources(language, previous, corpus) {
  const retained = previous.filter(set => !omittedCatalogSet(language, set.id));
  const referenceFor = referenceSets(corpus.index, retained, language);
  const matched = new Set();
  const ids = new Set(retained.map(set => set.id.toUpperCase()));
  const index = retained.map(set => {
    const reference = referenceFor(set);
    if (!reference) return set;
    const {listedCardTotal: _listedCardTotal, ...saved} = set;
    matched.add(reference.sourceId);
    if (referenceSubsets[language]?.has(set.id)) return {...set, sourceId: reference.sourceId};
    return {...saved, sourceId: reference.sourceId, name: reference.name,
      englishName: reference.englishName ?? set.englishName, releaseDate: reference.releaseDate ?? set.releaseDate,
      referenceLogo: reference.logo ?? set.referenceLogo, referenceSymbol: reference.symbol ?? set.referenceSymbol,
      cardCount: {...set.cardCount, ...reference.cardCount}};
  });
  for (const reference of corpus.index) {
    const key = reference.id.toUpperCase();
    if (matched.has(reference.sourceId) || ids.has(key) || !reference.cardCount.total || omittedCatalogSet(language, reference.id)) continue;
    index.push(reference);
    ids.add(key);
  }
  return index;
}

function enrichReference(set, reference, language, legacy, owners) {
  if (!reference?.cards?.length || !Array.isArray(set?.cards)) return set;
  const bySource = new Map(reference.cards.map(card => [cardCorpusKey(card.cardCorpus), card]));
  const byNumberAndName = new Map();
  const ambiguous = new Set();
  const keys = (card, reference) => {
    const variants = language === 'ja' && card.englishName ? [card, {...card, name: card.englishName}] : [card];
    return new Set(variants.map(item => referenceCardKey(item, {language, setId: set.id, reference})).filter(Boolean));
  };
  for (const card of reference.cards) {
    for (const slot of keys(card, true)) {
      if (byNumberAndName.has(slot)) ambiguous.add(slot);
      byNumberAndName.set(slot, card);
    }
  }
  const exactMatches = new Map(set.cards.flatMap(card => {
    const match = bySource.get(cardCorpusKey(card.cardCorpus ?? legacy[card.id]));
    return match ? [[card, match]] : [];
  }));
  const linked = new Set(exactMatches.values());
  for (const card of set.cards) {
    if (card.cardCorpus) continue;
    const candidates = new Set();
    for (const slot of keys(card, false)) {
      if (!ambiguous.has(slot) && byNumberAndName.has(slot)) candidates.add(byNumberAndName.get(slot));
    }
    if (candidates.size === 1) {
      const candidate = candidates.values().next().value;
      if (!linked.has(candidate)) exactMatches.set(card, candidate);
    }
  }
  const replacements = recoverReferenceCards(set, reference, language, exactMatches);
  const cards = set.cards.map(card => {
    const recovered = replacements.get(card);
    const match = recovered ?? exactMatches.get(card);
    if (!match) return card;
    const basicEnergy = /^Basic (Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal) Energy$/.test(match.englishName);
    const inJapanese = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(match.name);
    const name = language !== 'ja' || inJapanese || set.id === 'M7' ? match.name : card.name;
    const savedVariants = new Map((card.variants ?? []).map(variant => [variant.id, variant]));
    const variants = match.variants.map(variant => {
      const saved = savedVariants.get(variant.id);
      savedVariants.delete(variant.id);
      return {...saved, ...variant, photo: variant.photo ?? saved?.photo};
    });
    const referencePhoto = !card.photo?.startsWith('https://www.30th.pokemon-card.com/') && match.photo;
    return {...card, name,
      photo: referencePhoto || card.photo, photoThumb: referencePhoto ? match.photoThumb : card.photoThumb,
      englishName: match.englishName ?? card.englishName, printedNumber: match.printedNumber ?? card.printedNumber,
      rarity: match.rarity ?? card.rarity ?? (basicEnergy ? 'Basic Energy' : undefined),
      cardCorpus: match.cardCorpus, defaultVariant: match.defaultVariant ?? card.defaultVariant,
      variants: [...variants, ...savedVariants.values()]};
  });
  return {...set, cards: referenceSubsets[language]?.has(set.id) ? cards : appendReferenceCards(set, cards, reference, language, owners)};
}

async function reindexCards() {
  let processed = 0;
  let page;
  do {
    ({processed: page} = await write('/catalog/cards/reindex', {}));
    processed += page;
  } while (page > 0);
  console.log('Card search ready: ' + processed + ' checklists indexed');
}

async function exchangeRates() {
  const currencies = ['USD', 'JPY', 'EUR'];
  const day = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Kyiv', dateStyle: 'short'}).format(new Date());
  const current = await fetch(backend + '/catalog/rates', {signal: AbortSignal.timeout(5000)})
    .then(response => response.ok ? response.json() : null).catch(() => null);
  if (current?.day === day) {
    console.log('NBU exchange rates already stored for ' + day);
    return;
  }
  const [year, month, date] = day.split('-');
  const dayParam = year + month + date;
  const url = 'https://bank.gov.ua/NBU_Exchange/exchange_site?start=' + dayParam + '&end=' + dayParam + '&json';
  const rows = await json(url);
  if (!Array.isArray(rows)) throw new Error('Invalid NBU exchange rates');
  const rates = {};
  for (const code of currencies) {
    const rate = rows.find(row => row?.cc === code && row.exchangedate === date + '.' + month + '.' + year)?.rate_per_unit;
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('Missing NBU exchange rate for ' + code + ' on ' + day);
    rates[code] = rate;
  }
  const result = await write('/catalog/rates/import', {day, rates});
  console.log('NBU exchange rates:', JSON.stringify({...result, rates}));
}

async function metadata() {
  await reindexCards();
  const [addMarketProducts, legacyIds] = await Promise.all([cardCorpusMarketProducts(json), cardCorpusLegacyIds(json)]);
  const measure = () => write('/catalog/import', {language: 'ja', sets: []});
  const before = await measure();
  if (Number.isSafeInteger(before.databaseBytes)) console.log('SQLite before catalog import: ' + before.databaseBytes + ' bytes');
  let totalPriceWrites = 0;
  for (const language of languages) {
    const [corpus, previous] = await Promise.all([
      cardCorpusCatalog(json, corpusEditions[language]),
      readSnapshot(language, '', true),
    ]);
    const index = catalogSources(language, previous ?? [], corpus);
    const old = new Map((previous ?? []).map(set => [set.id, set]));
    const legacy = legacyIds[language];
    const owners = legacyCardOwners((previous ?? []).filter(set => !omittedCatalogSet(language, set.id)), legacy);
    const newest = [...index].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '')).slice(0, 8);
    const recent = new Set(newest.map(({id}) => id));
    const full = !previous || ['push', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME) || new Date().getUTCDay() === 0;
    const targets = new Set(index.filter(set => full || recent.has(set.id) || !old.has(set.id)
      || matchingSourceSummary(old.get(set.id)) !== matchingSourceSummary(set)).map(set => set.id));
    const extraIds = extraReferenceSetIds[language] ?? {};
    const bySource = new Map(corpus.index.map(set => [set.sourceId, set.id]));
    const corpusById = new Map(corpus.index.map(set => [set.id, set]));
    const priceSources = set => [set.sourceId, ...(extraIds[set.id] ?? []).map(id => corpusById.get(id)?.sourceId)];
    const prices = await cardCorpusPrices(json, index.flatMap(priceSources));
    let written = 0;
    let cardsAdded = 0;
    let priceWrites = 0;
    const withoutChecklist = [];
    let withReferenceArt = 0;
    let withRarity = 0;
    const checks = new Map();
    const previews = new Map();
    for (const batch of group(index, 8)) {
      const snapshots = new Map();
      await across(batch, 3, async summary => {
        const {id} = summary;
        if (!targets.has(id)) {
          if (priceSources(summary).some(source => prices.has(source))) {
            const previous = await readSnapshot(language, id, true);
            const updated = applyCardCorpusPrices(previous, prices);
            if (updated && updated !== previous) snapshots.set(id, updated);
          }
          return;
        }
        const release = language === 'ja' ? Object.values(setReleases).find(item => normalId(item.id) === normalId(id)) : undefined;
        const sourceId = bySource.get(summary.sourceId);
        const [saved, primary, ...extra] = await Promise.all([
          old.has(id) ? readSnapshot(language, id, true) : null,
          sourceId ? corpus.detail(sourceId) : null,
          ...(extraIds[id] ?? []).map(id => corpus.detail(id)),
        ]);
        const reference = primary && {...primary, id, cards: [
          ...primary.cards.map(card => ({...card, id: id + '-' + card.cardCorpus.card})),
          ...extra.flatMap(set => set?.cards ?? []),
        ]};
        if (primary?.cards?.length === 0) throw new Error('Empty CardCorpus checklist for ' + language + '/' + id);
        if (old.get(id)?.hasChecklist && !saved?.cards?.length) throw new Error('Saved checklist unavailable for ' + language + '/' + id);
        const corpusOwned = saved?.corpusOwned ?? !saved;
        let detail = saved ?? reference;
        if (release && (!saved || saved.cards.length < release.cards.length)) detail = mergeSupplement(detail, release);
        if (saved && reference) {
          const previousCount = detail.cards.length;
          detail = enrichReference(detail, reference, language, legacy, owners);
          cardsAdded += detail.cards.length - previousCount;
        }
        if (detail && primary) detail = {...detail, corpusOwned, name: summary.name, englishName: summary.englishName,
          releaseDate: summary.releaseDate, sourceId: summary.sourceId, cardCount: {...detail.cardCount, ...summary.cardCount}};
        withReferenceArt += detail?.cards?.filter(card => card.photo?.startsWith('https://img.cardcorpus.com/')).length ?? 0;
        withRarity += detail?.cards?.filter(card => card.rarity).length ?? 0;
        const count = detail?.cards?.length ?? 0;
        checks.set(id, {count});
        if (!count) withoutChecklist.push(id);
        if (Array.isArray(detail?.cards)) {
          const preview = detail.cards.find(card => card.photoThumb || card.photo || card.image?.startsWith('https://assets.tcgdex.net/'));
          const coverPreview = preview?.photoThumb || preview?.photo || (preview?.image ? preview.image + '/low.webp' : undefined);
          previews.set(id, coverPreview);
          const withMarketProducts = await addMarketProducts(detail);
          snapshots.set(id, {...applyCardCorpusPrices(withMarketProducts, prices), id, coverPreview,
            cardCount: {...detail.cardCount, total: count}, logo: summary.logo ?? detail.logo, symbol: summary.symbol ?? detail.symbol,
            referenceLogo: summary.referenceLogo, referenceSymbol: summary.referenceSymbol});
        }
      });
      if (snapshots.size) {
        const imported = await write('/catalog/import', {language, sets: [...snapshots.values()]});
        priceWrites += imported.priceWrites ?? 0;
        written += snapshots.size;
      }
    }
    const published = index.map(set => ({...set,
      ...catalogChecklistStats(set, checks.get(set.id), old.get(set.id)),
      coverPreview: previews.get(set.id) ?? old.get(set.id)?.coverPreview,
    }));
    await write('/catalog/import', {language, index: published});
    await archiveRetiredSets(language);
    totalPriceWrites += priceWrites;
    console.log(language + ': ' + index.length + ' sets, ' + written + ' checklists updated, ' + withoutChecklist.length + ' unavailable, '
      + cardsAdded + ' CardCorpus cards added to existing checklists, ' + withReferenceArt + ' cards with CardCorpus scans, '
      + withRarity + ' with rarity data, ' + priceWrites + ' historical prices inserted or corrected');
    if (withoutChecklist.length) console.log(language + ' unavailable checklists: ' + withoutChecklist.join(', '));
  }
  const after = await measure();
  if (Number.isSafeInteger(after.databaseBytes)) console.log('SQLite after catalog import: ' + after.databaseBytes + ' bytes; price rows changed: ' + totalPriceWrites);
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
  const cards = new Set();
  const cardCorpus = new Set();
  const previewKey = /^https:\/\/img\.cardcorpus\.com\/s1\/(?:240|480|960)\/([a-f\d]{32})\.avif$/;
  for (const language of languages) {
    const index = await readSnapshot(language);
    await across(index.filter(set => set.hasChecklist !== false), 6, async ({id}) => {
      const set = await readSnapshot(language, id, true);
      for (const card of set?.cards ?? []) {
        const key = assetKey(card.image, '/high.webp');
        if (key) cards.add(key);
        const sources = [card.photo, card.photoThumb, ...(card.variants ?? []).map(variant => variant.photo?.url)];
        for (const source of sources) {
          const hash = typeof source === 'string' && previewKey.exec(source)?.[1];
          if (hash) cardCorpus.add('cardcorpus/s1/240/' + hash + '.avif');
        }
      }
    });
  }
  return {cards, cardCorpus};
}

function mediaOrigin() {
  if (!process.env.CATALOG_R2_ORIGIN) return 'https://one-last-dep-media.poki-collector.workers.dev';
  const url = new URL(process.env.CATALOG_R2_ORIGIN);
  if (url.protocol !== 'https:' || url.origin !== url.href.slice(0, -1)) {
    throw new Error('CATALOG_R2_ORIGIN must be an HTTPS origin');
  }
  return url.origin;
}

async function listMedia(origin, filters) {
  const files = new Map();
  let cursor;
  do {
    const page = await write('/catalog/media/inventory', {cursor, ...filters}, origin);
    for (const {key, size, etag} of page.items) files.set(key, {size, etag});
    cursor = page.cursor ?? undefined;
  } while (cursor);
  return files;
}

async function storedImages(origin = mediaOrigin()) {
  const [images, missing] = await Promise.all([listMedia(origin), listMedia(origin, {missing: true})]);
  return {stored: new Map([...images].map(([key, {size}]) => [key, size])), unavailable: new Set(missing.keys())};
}

function mediaTotals(stored) {
  const files = {high: 0, low: 0, medium: 0, logo: 0, symbol: 0, other: 0};
  const bytes = {...files};
  for (const [key, size] of stored) {
    const kind = /\/(high|low|medium|logo|symbol)\.webp$/.exec(key)?.[1] ?? 'other';
    files[kind]++;
    bytes[kind] += size;
  }
  return {files: {...files, total: stored.size},
    bytes: {...bytes, total: Object.values(bytes).reduce((sum, size) => sum + size, 0)}};
}

const maxImageBytes = 5 * 1024 * 1024;
const maxUploadBytes = 7 * 1024 * 1024;
const maxWorkerUploadBytes = 1024 * 1024;

async function readImage(url, timeout = 18000) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let delay = 700 * 2 ** attempt;
    let reason = 'network';
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(timeout),
        headers: {'user-agent': 'PokiCollectorCatalogMirror/1.0'},
      });
      if (response.status === 404 || response.status === 410) {
        await response.body?.cancel();
        return undefined;
      }
      if (response.ok && Number(response.headers.get('content-length')) <= maxImageBytes) {
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length <= maxImageBytes && bytes.toString('ascii', 0, 4) === 'RIFF'
          && bytes.toString('ascii', 8, 12) === 'WEBP') return bytes;
        throw new Error('unexpected image format or size');
      }
      const retryAfter = response.headers.get('retry-after');
      if (retryAfter && /^\d+$/.test(retryAfter)) delay = Math.max(delay, Number(retryAfter) * 1000);
      await response.body?.cancel();
      reason = 'upstream HTTP ' + response.status;
    } catch (error) {
      reason = error.message;
    }
    if (attempt === 2) throw new Error(reason);
    await pause(delay);
  }
}

const previewKey = (key, size) => key.replace(/\/high\.webp$/, '/' + size + '.webp');
const pendingImage = (key, stored, unavailable) => !stored.has(key) && !unavailable.has(key);

function mediaCoverage(cards, stored, unavailable) {
  const queued = key => pendingImage(key, stored, unavailable);
  const cardsWithBoth = cards.filter(key => stored.has(previewKey(key, 'low')) && stored.has(previewKey(key, 'medium'))).length;
  const queuedPreviews = cards.filter(key => queued(previewKey(key, 'low')) || queued(previewKey(key, 'medium'))).length;
  const queuedCards = cards.filter(key => [key, previewKey(key, 'low'), previewKey(key, 'medium')].some(queued)).length;
  return {cards: cards.length, cardsWithBoth, queuedPreviews, queuedCards, checkedWithoutBoth: cards.length - cardsWithBoth - queuedPreviews};
}

async function uploadImages(images, origin) {
  const groups = [[]];
  const limit = origin === backend ? maxUploadBytes : maxWorkerUploadBytes;
  let size = 0;
  for (const image of images) {
    const bytes = (image.data?.length ?? 0) + image.key.length + 100;
    if (groups.at(-1).length >= 24 || size + bytes > limit) {
      groups.push([]);
      size = 0;
    }
    groups.at(-1).push(image);
    size += bytes;
  }
  for (const group of groups) {
    if (group.length) await write('/catalog/media/upload', {images: group}, origin);
  }
}

async function waitForMediaOrigin(origin) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const response = await fetch(origin, {method: 'HEAD', signal: AbortSignal.timeout(8000)}).catch(() => null);
    if (response && response.status < 500) return;
    if (attempt === 0) console.log('Waiting for the new media origin to respond over HTTPS');
    await pause(15000);
  }
  throw new Error('The new media origin is unavailable over HTTPS');
}

async function copyMedia(origin, sourceOrigin) {
  if (sourceOrigin) await waitForMediaOrigin(origin);
  const shards = Number(process.env.CATALOG_R2_COPY_SHARDS ?? 1);
  const shard = Number(process.env.CATALOG_R2_COPY_SHARD ?? 0);
  if (!Number.isSafeInteger(shards) || shards < 1 || !Number.isSafeInteger(shard) || shard < 0 || shard >= shards) {
    throw new Error('Invalid R2 copy shard');
  }
  const owns = key => shards === 1 || createHash('sha256').update(key).digest().readUInt32BE(0) % shards === shard;
  const root = new URL('../public/photos/', import.meta.url);
  const [paths, source, current, photos] = await Promise.all([
    shard === 0 ? readdir(root, {recursive: true}) : [],
    sourceOrigin ? listMedia(sourceOrigin) : new Map(),
    sourceOrigin ? listMedia(origin) : new Map(),
    shard === 0 ? listMedia(origin, {photos: true}) : new Map(),
  ]);
  const previous = new Map([...source].filter(([key]) => owns(key)));
  const pending = [...previous].filter(([key, file]) => {
    const target = current.get(key);
    return target?.size !== file.size || (file.etag && target.etag !== file.etag);
  }).map(([key, file]) => ({key, read: async () => {
    const bytes = await readImage(sourceOrigin + '/media/' + key, 30000);
    if (bytes?.length !== file.size) throw new Error('Source image missing or size changed: ' + key);
    return bytes;
  }}));
  const jobs = pending.concat(paths.filter(path => path.endsWith('.webp')).sort()
    .map(path => ({key: 'photos/' + path, read: () => readFile(new URL(path, root))})));
  const expected = new Map();
  console.log('Shard ' + shard + ' of ' + shards + ': ' + previous.size + ' existing mirror objects, ' + pending.length + ' to copy; ' + (jobs.length - pending.length) + ' repository photos');
  let batches = 0;
  let copied = 0;
  let retry = new Map();
  const failure = (job, error) => {
    retry.set(job.key, job);
    if (retry.size <= 8) console.error(job.key + ': ' + error.message);
  };
  async function copyBatches(input) {
    await across(group(input, 12), 4, async batch => {
      const files = await Promise.all(batch.map(async job => {
        try {
          const {key} = job;
          const bytes = await job.read();
          const etag = createHash('md5').update(bytes).digest('hex');
          expected.set(key, {size: bytes.length, etag});
          if (photos.get(key)?.etag === etag) return;
          return {job, entry: {key, data: bytes.toString('base64'), md5: etag}};
        } catch (error) {
          failure(job, error);
        }
      }));
      const changes = files.filter(Boolean);
      try {
        await uploadImages(changes.map(change => change.entry), origin);
        copied += changes.length;
      } catch (error) {
        for (const {job} of changes) failure(job, error);
      }
      if (++batches % 80 === 0) console.log('Copied and checked during upload:', copied, 'to retry:', retry.size);
    });
  }
  await copyBatches(jobs);
  for (let pass = 0; retry.size && pass < 2; pass++) {
    const outstanding = [...retry.values()];
    retry = new Map();
    await pause(5000);
    await copyBatches(outstanding);
  }
  if (retry.size) throw new Error(retry.size + ' objects still need copying on the next run');
  const [verifiedCatalog, verifiedPhotos] = await Promise.all([
    sourceOrigin ? listMedia(origin) : current,
    shard === 0 ? listMedia(origin, {photos: true}) : photos,
  ]);
  for (const [key, file] of expected) {
    const verified = (key.startsWith('photos/') ? verifiedPhotos : verifiedCatalog).get(key);
    if (verified?.etag !== file.etag || verified.size !== file.size) throw new Error('Copy verification failed: ' + key);
  }
  for (const [key, file] of previous) {
    const target = verifiedCatalog.get(key);
    if (target?.size !== file.size || (file.etag && target.etag !== file.etag)) {
      throw new Error('Existing mirror is missing at the destination: ' + key);
    }
  }
  const bytes = files => [...files.values()].reduce((sum, file) => sum + file.size, 0);
  console.log('R2 copy complete:', JSON.stringify({
    copied, photos: verifiedPhotos.size, photosBytes: bytes(verifiedPhotos),
    checkedCatalog: previous.size, catalogBytes: bytes(previous),
  }));
}

async function mirrorCorpusThumbnail(origin, key) {
  for (const delay of [0, 750, 2500]) {
    if (delay) await pause(delay);
    try {
      const response = await fetch(origin + '/media/' + key, {signal: AbortSignal.timeout(12000)});
      await response.arrayBuffer();
      if (response.ok && response.headers.get('content-type') === 'image/avif') return 'saved';
      if (response.status === 404) return 'unavailable';
    } catch {
      // Failed requests stay in the queue with the same immutable R2 key.
    }
  }
  return 'transient';
}

async function mirrorSetArtwork(origin, storedCorpus) {
  const indexes = await Promise.all(languages.map(language => readSnapshot(language)));
  const sources = new Set(indexes.flat().flatMap(set => [
    set.referenceLogo, set.logo, set.referenceSymbol, set.symbol, set.coverPreview,
  ]).filter(Boolean));
  const corpus = new Set();
  const tcgdex = new Map();
  for (const source of sources) {
    const match = /^https:\/\/img\.cardcorpus\.com\/(s1\/(?:240|480|960)\/[a-f\d]{32}\.avif)$/.exec(source);
    if (match) corpus.add('cardcorpus/' + match[1]);
    const suffix = source.endsWith('.webp') ? '' : '.webp';
    const image = source + suffix;
    const key = assetKey(source, suffix) || universalSetArtworkKey(image);
    if (key) tcgdex.set(key, image);
  }

  const pendingCorpus = [...corpus].filter(key => !storedCorpus.has(key));
  const counts = {existing: corpus.size - pendingCorpus.length, saved: 0, unavailable: 0, transient: 0};
  await across(pendingCorpus, 12, async key => {
    const result = await mirrorCorpusThumbnail(origin, key);
    counts[result]++;
    if (result === 'saved') storedCorpus.add(key);
  });

  await across(group([...tcgdex], 12), 4, async batch => {
    const images = await Promise.all(batch.map(async ([key, source]) => {
      try {
        const response = await fetch(origin + '/media/' + key, {method: 'HEAD', signal: AbortSignal.timeout(10000)});
        if (response.ok) {
          counts.existing++;
          return;
        }
        const bytes = await readImage(source);
        if (!bytes) {
          counts.unavailable++;
          console.log('Set artwork unavailable at source:', key);
          return;
        }
        return {key, data: bytes.toString('base64'), md5: createHash('md5').update(bytes).digest('hex')};
      } catch (error) {
        counts.transient++;
        console.warn('Set artwork mirror:', key, error.message);
      }
    }));
    const pending = images.filter(Boolean);
    await uploadImages(pending, origin);
    counts.saved += pending.length;
  });
  console.log('Set artwork in R2:', JSON.stringify({total: corpus.size + tcgdex.size, ...counts}));
  return counts.transient;
}

async function mirrorMedia() {
  const origin = mediaOrigin();
  if (origin === backend) throw new Error('Set CATALOG_R2_ORIGIN to sync media to the project bucket');
  const copyingPrevious = process.env.CATALOG_R2_COPY_SOURCE === 'true';
  const sourceOrigin = copyingPrevious ? new URL(process.env.CATALOG_R2_COPY_ORIGIN || origin) : null;
  if (sourceOrigin && (sourceOrigin.protocol !== 'https:' || sourceOrigin.origin === origin
    || sourceOrigin.hostname.endsWith('.chatgpt.site'))) {
    throw new Error('Set CATALOG_R2_COPY_ORIGIN to the previous R2 Worker origin');
  }
  await copyMedia(origin, sourceOrigin?.origin);
  if (copyingPrevious) return;

  const batch = Number(process.env.CARD_CORPUS_IMAGE_BATCH ?? 6000);
  if (!Number.isSafeInteger(batch) || batch < 0 || batch > 12000) throw new Error('Invalid CardCorpus image batch');
  const stored = new Set((await listMedia(origin, {cardCorpus: true})).keys());
  const artworkRetries = await mirrorSetArtwork(origin, stored);
  const {cardCorpus} = await imageInventory();
  const pending = [...cardCorpus].filter(key => !stored.has(key));
  const counts = {saved: 0, unavailable: 0, transient: 0};
  await across(pending.slice(0, batch), 12, async key => {
    counts[await mirrorCorpusThumbnail(origin, key)]++;
  });
  console.log('CardCorpus previews:', JSON.stringify({total: cardCorpus.size, ...counts, queued: pending.length - counts.saved}));
  if (artworkRetries) throw new Error(artworkRetries + ' set images remain queued for retry');
  if (counts.transient) throw new Error(counts.transient + ' CardCorpus thumbnails remain queued for retry');
}

async function reportMedia() {
  const origin = mediaOrigin();
  if (origin !== backend && process.env.CATALOG_R2_COPY_SOURCE === 'true') await waitForMediaOrigin(origin);
  const [{stored, unavailable}, {cards, cardCorpus}, storedCorpus] = await Promise.all([
    storedImages(), imageInventory(), listMedia(origin, {cardCorpus: true}),
  ]);
  console.log('R2 inventory:', JSON.stringify(mediaTotals(stored)));
  console.log('Preview coverage:', JSON.stringify(mediaCoverage([...cards], stored, unavailable)));
  const mirrored = [...cardCorpus].filter(key => storedCorpus.has(key)).length;
  const bytes = [...storedCorpus.values()].reduce((sum, item) => sum + item.size, 0);
  console.log('CardCorpus R2 inventory:', JSON.stringify({objects: storedCorpus.size, bytes, thumbnails: mirrored, queued: cardCorpus.size - mirrored}));
}

if (process.argv[2] === 'metadata') await metadata();
else if (process.argv[2] === 'reindex') await reindexCards();
else if (process.argv[2] === 'images') await mirrorMedia();
else if (process.argv[2] === 'inventory') await reportMedia();
else if (process.argv[2] === 'rates') await exchangeRates();
else throw new Error('Expected metadata, reindex, images, inventory or rates');
