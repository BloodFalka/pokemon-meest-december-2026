import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { applyCardCorpusPrices, cardCorpusCatalog, cardCorpusMarketProducts, cardCorpusPrices } from './cardcorpus.mjs';
import { extraReferenceSetIds, normalReferenceName, referenceAliases, referenceCardKey } from './catalog-reference.mjs';
import { recoverReferenceCards, vintageReference } from './catalog-card-matching.mjs';
import { catalogChecklistStats, matchingSourceSummary, prepareCatalogSets } from './catalog-repairs.mjs';
import { pocketSetLogo, restorePocketArt } from './pocket-reference.mjs';
import { restoreEnglishCardArt, restoreEnglishSetArt } from './tcgdex-recover-art.mjs';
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

const corpusEditions = {ja: 'japanese', en: 'english', 'zh-cn': 'zh-hans', 'zh-tw': 'zh-hant', ko: 'korean'};
// These English promo categories have no dedicated expansion mark. Use an actual printing from each category.
const englishCoverPreviews = new Map([
  ['wp', 'https://img.cardcorpus.com/s1/240/2a530e859369c897e034dc39f4e6afdc.avif'],
  ['jumbo', 'https://img.cardcorpus.com/s1/240/6bdb4b07d96ff95fbb58e8c52764311b.avif'],
]);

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
    const vintage = vintageReference(language, set.id);
    if (vintage) return bySourceId.get(vintage.source);
    const alias = referenceAliases[language]?.[set.id];
    if (typeof alias === 'string') return codes.get(alias.toUpperCase());
    const code = codes.get(set.id.toUpperCase());
    if (code) return code;
    const title = normalReferenceName(set.name);
    const matches = names.get(title) ?? [];
    if (matches.length === 1 && titleCount.get(title) === 1) return matches[0];
    const sameCount = matches.filter(reference => reference.cardCount.total === set.cardCount?.total);
    return sameCount.length === 1 && titleCount.get(title) === 1 ? sameCount[0] : undefined;
  };
}

function enrichReference(set, reference, language) {
  if (!reference?.cards?.length || !Array.isArray(set?.cards)) return set;
  if (set.cards.length === 0) {
    const sameName = normalReferenceName(set.name) === normalReferenceName(reference.name)
      || normalReferenceName(set.name) === normalReferenceName(reference.englishName);
    const sameCount = set.cardCount?.total > 0 && set.cardCount.total === reference.cardCount.total;
    return sameName || sameCount ? {...set, cards: reference.cards} : set;
  }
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
  const exactMatches = new Map();
  for (const card of set.cards) {
    const candidates = new Set();
    for (const slot of keys(card, false)) {
      if (!ambiguous.has(slot) && byNumberAndName.has(slot)) candidates.add(byNumberAndName.get(slot));
    }
    if (candidates.size === 1) exactMatches.set(card, candidates.values().next().value);
  }
  const replacements = recoverReferenceCards(set, reference, language, exactMatches);
  const cards = set.cards.map(card => {
    const recovered = replacements.get(card);
    const match = recovered ?? exactMatches.get(card);
    if (!match) return card;
    const basicEnergy = /^Basic (Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal) Energy$/.test(match.englishName);
    const inJapanese = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(match.name);
    const name = language === 'ja' && (set.id === 'M7' || recovered && inJapanese) ? match.name : card.name;
    return {...card, name,
      photo: card.photo ?? match.photo, photoThumb: card.photo ? card.photoThumb : match.photoThumb,
      englishName: card.englishName ?? match.englishName, printedNumber: card.printedNumber ?? match.printedNumber,
      rarity: card.rarity ?? match.rarity ?? (basicEnergy ? 'Basic Energy' : undefined),
      cardCorpus: match.cardCorpus, defaultVariant: match.defaultVariant, variants: match.variants};
  });
  return {...set, cards};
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
  const addMarketProducts = await cardCorpusMarketProducts(json);
  const measure = () => write('/catalog/import', {language: 'ja', sets: []});
  const before = await measure();
  if (Number.isSafeInteger(before.databaseBytes)) console.log('D1 before catalog import: ' + before.databaseBytes + ' bytes');
  let totalPriceWrites = 0;
  for (const language of languages) {
    const corpus = await cardCorpusCatalog(json, corpusEditions[language]).catch(error => {
      if (language === 'ko') throw error;
      console.warn(language + ': reference art unavailable: ' + error.message);
    });
    const korean = language === 'ko' ? corpus : undefined;
    const {index: source, restored} = prepareCatalogSets(language, korean?.index ?? await sourceIndex(language), corpus?.index ?? []);
    const referenceFor = referenceSets(corpus?.index ?? [], source, language);
    const byId = new Map(source.map(set => [set.id, set]));
    const index = source.map(original => {
      const set = language === 'en' ? restoreEnglishSetArt(original, byId) : original;
      const replacement = referenceFor(set);
      const referenceLogo = replacement?.logo ?? (language === 'en' ? pocketSetLogo(set.id) : undefined);
      return !korean && (referenceLogo || replacement?.symbol)
        ? {...set, referenceLogo, referenceSymbol: replacement?.symbol} : set;
    });
    const previous = await readSnapshot(language, '', true);
    const old = new Map((previous ?? []).map(set => [set.id, set]));
    const newest = [...index].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '')).slice(0, 8);
    const recent = new Set(newest.map(({id}) => id));
    const full = !previous || ['push', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME) || new Date().getUTCDay() === 0;
    const targets = new Set(index.filter(set => full || recent.has(set.id) || !old.has(set.id)
      || matchingSourceSummary(old.get(set.id)) !== matchingSourceSummary(set)).map(set => set.id));
    const extraIds = extraReferenceSetIds[language] ?? {};
    const corpusById = new Map((corpus?.index ?? []).map(set => [set.id, set]));
    const priceSources = set => [(restored.get(set.id) ?? (korean ? set : referenceFor(set)))?.sourceId,
      ...(extraIds[set.id] ?? []).map(id => corpusById.get(id)?.sourceId)];
    const prices = await cardCorpusPrices(json, index.flatMap(priceSources));
    let written = 0;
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
        const recovered = restored.get(id);
        const set = recovered || korean ? await corpus.detail(recovered?.id ?? id)
          : await json(upstream + language + '/sets/' + encodeURIComponent(id), {}, {optional: true});
        if (recovered && !set?.cards?.length) throw new Error('Empty CardCorpus repair for ' + language + '/' + id);
        let detail = mergeSupplement(set ? {...set, id} : set, release);
        const reference = !korean && !recovered ? referenceFor(summary) : undefined;
        if (language === 'en') detail = restoreEnglishCardArt(detail);
        if (corpus && reference && Array.isArray(detail?.cards)) {
          try {
            const [primary, ...extra] = await Promise.all([reference.id, ...(extraReferenceSetIds[language]?.[id] ?? [])]
              .map(referenceId => corpus.detail(referenceId)));
            if (primary) {
              detail = enrichReference(detail, {...primary, cards: [...primary.cards, ...extra.flatMap(set => set?.cards ?? [])]}, language);
            }
          } catch (error) {
            console.warn(id + ': reference art unavailable: ' + error.message);
          }
        }
        if (language === 'en') {
          try {
            detail = await restorePocketArt(json, detail);
          } catch (error) {
            console.warn(id + ': Pocket scan index unavailable: ' + error.message);
          }
          // Original links cited by the matching Limitless listing. This source is not mirrored to R2.
          if (id === 'mep' && detail?.cards) {
            detail = {...detail, cards: detail.cards.map(card => card.id === 'mep-120' && card.name === 'Celebratory Fanfare'
              ? {...card, rarity: card.rarity ?? 'Promo',
                photo: card.photo ?? 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/MEP/MEP_120_R_EN.png',
                photoThumb: card.photoThumb ?? (card.photo ? undefined : 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/MEP/MEP_120_R_EN_SM.png')}
              : card)};
          }
        }
        if (!detail?.cards?.length && old.get(id)?.hasChecklist) {
          const saved = await readSnapshot(language, id, true);
          if (saved?.cards?.length) detail = saved;
        }
        withReferenceArt += detail?.cards?.filter(card => card.photo?.startsWith('https://img.cardcorpus.com/')).length ?? 0;
        withRarity += detail?.cards?.filter(card => card.rarity).length ?? 0;
        const count = detail?.cards?.length ?? 0;
        checks.set(id, {count});
        if (!count) withoutChecklist.push(id);
        if (Array.isArray(detail?.cards)) {
          const preview = detail.cards.find(card => card.photoThumb || card.photo || card.image?.startsWith('https://assets.tcgdex.net/'));
          const coverPreview = preview?.photoThumb || preview?.photo || (preview?.image ? preview.image + '/low.webp' : undefined)
            || (language === 'en' ? englishCoverPreviews.get(id) : undefined);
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
      coverPreview: previews.get(set.id) ?? old.get(set.id)?.coverPreview
        ?? (language === 'en' ? englishCoverPreviews.get(set.id) : undefined),
    }));
    await write('/catalog/import', {language, index: published});
    totalPriceWrites += priceWrites;
    console.log(language + ': ' + index.length + ' sets, ' + written + ' checklists updated, ' + withoutChecklist.length + ' unavailable, '
      + withReferenceArt + ' cards with CardCorpus scans, ' + withRarity + ' with rarity data, ' + priceWrites + ' historical prices inserted or corrected');
    if (withoutChecklist.length) console.log(language + ' unavailable checklists: ' + withoutChecklist.join(', '));
  }
  const after = await measure();
  if (Number.isSafeInteger(after.databaseBytes)) console.log('D1 after catalog import: ' + after.databaseBytes + ' bytes; price rows changed: ' + totalPriceWrites);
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
  const artwork = new Set();
  const cardsBySet = [];
  const sampleSets = new Set(['ja:SV2a', 'en:sv03.5', 'en:base1']);
  for (const language of languages) {
    const index = await readSnapshot(language);
    for (const set of index) {
      artwork.add(assetKey(set.logo, '.webp'));
      artwork.add(assetKey(set.symbol, '.webp'));
    }
    await across(index.filter(set => set.hasChecklist !== false), 6, async ({id, releaseDate = ''}) => {
      const set = await readSnapshot(language, id, true);
      const name = language + ':' + id;
      const cards = (set?.cards ?? []).map(card => assetKey(card.image, '/high.webp')).filter(Boolean);
      if (cards.length) cardsBySet.push({name, releaseDate, cards});
    });
  }
  cardsBySet.sort((a, b) => Number(sampleSets.has(b.name)) - Number(sampleSets.has(a.name))
    || b.releaseDate.localeCompare(a.releaseDate) || a.name.localeCompare(b.name));
  artwork.delete('');
  return {artwork: [...artwork], cards: [...new Set(cardsBySet.flatMap(set => set.cards))]};
}

function mediaOrigin() {
  if (!process.env.CATALOG_R2_ORIGIN) return backend;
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

const assetHost = 'https://assets.tcgdex.net/';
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

const readUpstreamImage = key => readImage(assetHost + key.slice(7));
const previewKey = (key, size) => key.replace(/\/high\.webp$/, '/' + size + '.webp');
const uploadEntry = (key, bytes) => bytes ? {key, data: bytes.toString('base64')} : {key, missing: true};
const pendingImage = (key, stored, unavailable) => !stored.has(key) && !unavailable.has(key);

function mediaCoverage(cards, stored, unavailable) {
  const queued = key => pendingImage(key, stored, unavailable);
  const cardsWithBoth = cards.filter(key => stored.has(previewKey(key, 'low')) && stored.has(previewKey(key, 'medium'))).length;
  const queuedPreviews = cards.filter(key => queued(previewKey(key, 'low')) || queued(previewKey(key, 'medium'))).length;
  const queuedCards = cards.filter(key => [key, previewKey(key, 'low'), previewKey(key, 'medium')].some(queued)).length;
  return {cards: cards.length, cardsWithBoth, queuedPreviews, queuedCards, checkedWithoutBoth: cards.length - cardsWithBoth - queuedPreviews};
}

async function cardImages(key, stored, unavailable, resize, origin) {
  const needed = path => pendingImage(path, stored, unavailable);
  const low = previewKey(key, 'low');
  const medium = previewKey(key, 'medium');
  const [small, high] = await Promise.all([
    needed(low) ? readUpstreamImage(low) : undefined,
    needed(key) ? readUpstreamImage(key) : undefined,
  ]);
  const full = high ?? (stored.has(key) && (needed(medium) || needed(low) && !small)
    ? await readImage(origin + '/media/' + key) ?? await readUpstreamImage(key) : undefined);
  const files = [];
  if (needed(key)) files.push(uploadEntry(key, high));
  if (needed(low)) files.push(uploadEntry(low, small ?? (full && await resize(full, 245))));
  if (needed(medium)) files.push(uploadEntry(medium, full && await resize(full, 480)));
  return files;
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

async function copyMedia(origin, copyPrevious) {
  if (copyPrevious) await waitForMediaOrigin(origin);
  const shards = Number(process.env.CATALOG_R2_COPY_SHARDS ?? 1);
  const shard = Number(process.env.CATALOG_R2_COPY_SHARD ?? 0);
  if (!Number.isSafeInteger(shards) || shards < 1 || !Number.isSafeInteger(shard) || shard < 0 || shard >= shards) {
    throw new Error('Invalid R2 copy shard');
  }
  const owns = key => shards === 1 || createHash('sha256').update(key).digest().readUInt32BE(0) % shards === shard;
  const root = new URL('../public/photos/', import.meta.url);
  const [paths, source, current, photos] = await Promise.all([
    shard === 0 ? readdir(root, {recursive: true}) : [],
    copyPrevious ? listMedia(backend) : new Map(),
    copyPrevious ? listMedia(origin) : new Map(),
    shard === 0 ? listMedia(origin, {photos: true}) : new Map(),
  ]);
  const previous = new Map([...source].filter(([key]) => owns(key)));
  const pending = [...previous].filter(([key, file]) => {
    const target = current.get(key);
    return target?.size !== file.size || (file.etag && target.etag !== file.etag);
  }).map(([key, file]) => ({key, read: async () => {
    const bytes = await readImage(backend + '/media/' + key, 30000);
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
          return {job, entry: {...uploadEntry(key, bytes), md5: etag}};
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
    copyPrevious ? listMedia(origin) : current,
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

async function mirrorMedia() {
  const origin = mediaOrigin();
  if (origin !== backend) {
    const copyPrevious = process.env.CATALOG_R2_COPY_SOURCE === 'true';
    await copyMedia(origin, copyPrevious);
    if (copyPrevious) return;
  }
  const limit = Number(process.env.CATALOG_IMAGE_BATCH || 6000);
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('CATALOG_IMAGE_BATCH must be a positive integer');
  const [{stored, unavailable}, {cards, artwork}, {default: sharp}] = await Promise.all([
    storedImages(origin), imageInventory(), import('sharp'),
  ]);
  const pending = key => pendingImage(key, stored, unavailable);
  const cardPending = key => [key, previewKey(key, 'low'), previewKey(key, 'medium')].some(pending);
  const pendingCards = cards.filter(cardPending);
  const pendingArtwork = artwork.filter(pending);
  const batch = pendingCards.slice(0, limit);
  const totals = {saved: 0, missing: 0};
  const resize = (bytes, width) => sharp(bytes, {limitInputPixels: 12_000_000})
    .resize({width, withoutEnlargement: true}).webp({quality: 79}).toBuffer();
  const jobs = [...batch.map(key => ({key, read: () => cardImages(key, stored, unavailable, resize, origin)})),
    ...pendingArtwork.map(key => ({key, read: async () => [uploadEntry(key, await readUpstreamImage(key))]}))];
  console.log('R2 inventory at start:', JSON.stringify(mediaTotals(stored)));
  console.log(cards.length + ' TCGdex card paths, ' + pendingCards.length + ' pending, ' + batch.length + ' in this batch');
  let count = 0;
  let retry = [];
  async function runBatches(input) {
    await across(group(input, 8), 4, async jobs => {
      const found = [];
      await across(jobs, 4, async job => {
        try {
          found.push(...await job.read());
        } catch (error) {
          retry.push(job);
          if (retry.length <= 4) console.error(job.key + ': ' + error.message);
        }
      });
      try {
        await uploadImages(found, origin);
        for (const {key, missing, data} of found) {
          if (missing) unavailable.add(key);
          else stored.set(key, Buffer.byteLength(data, 'base64'));
          totals[missing ? 'missing' : 'saved']++;
        }
      } catch (error) {
        if (retry.length <= 4) console.error(error.message);
        retry.push(...jobs.filter(job => !retry.includes(job)));
      }
      count++;
      if (count % 40 === 0) console.log('Batches:', count, 'saved:', totals.saved, 'upstream missing:', totals.missing, 'retry:', retry.length);
      await pause(300);
    });
  }
  await runBatches(jobs);
  if (retry.length) {
    const pendingRetry = retry;
    retry = [];
    await pause(10000);
    await runBatches(pendingRetry);
  }
  console.log(JSON.stringify({...totals, ...mediaCoverage(cards, stored, unavailable), retry: retry.length}));
  console.log('R2 inventory at finish:', JSON.stringify(mediaTotals(stored)));
  if (retry.length) throw new Error('Remaining images will be retried on the next run');
}

async function reportMedia() {
  const origin = mediaOrigin();
  if (origin !== backend && process.env.CATALOG_R2_COPY_SOURCE === 'true') await waitForMediaOrigin(origin);
  const [{stored, unavailable}, {cards}] = await Promise.all([storedImages(), imageInventory()]);
  console.log('R2 inventory:', JSON.stringify(mediaTotals(stored)));
  console.log('Preview coverage:', JSON.stringify(mediaCoverage(cards, stored, unavailable)));
}

if (process.argv[2] === 'metadata') await metadata();
else if (process.argv[2] === 'reindex') await reindexCards();
else if (process.argv[2] === 'images') await mirrorMedia();
else if (process.argv[2] === 'inventory') await reportMedia();
else if (process.argv[2] === 'rates') await exchangeRates();
else throw new Error('Expected metadata, reindex, images, inventory or rates');
