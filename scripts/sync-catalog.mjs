import { setTimeout as pause } from 'node:timers/promises';
import { applyCardCorpusPrices, cardCorpusCatalog, cardCorpusMarketProducts, cardCorpusPrices } from './cardcorpus.mjs';
import { extraReferenceSetIds, normalReferenceName, referenceAliases, referenceCardKey } from './catalog-reference.mjs';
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
  const cards = set.cards.map(card => {
    const candidates = new Set();
    for (const slot of keys(card, false)) {
      if (!ambiguous.has(slot) && byNumberAndName.has(slot)) candidates.add(byNumberAndName.get(slot));
    }
    if (candidates.size !== 1) return card;
    const [match] = candidates;
    const basicEnergy = /^Basic (Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal) Energy$/.test(match.englishName);
    return {...card, name: language === 'ja' && set.id === 'M7' ? match.name : card.name,
      photo: card.photo ?? match.photo, photoThumb: card.photo ? card.photoThumb : match.photoThumb,
      englishName: card.englishName ?? match.englishName, printedNumber: card.printedNumber ?? match.printedNumber,
      rarity: card.rarity ?? match.rarity ?? (basicEnergy ? 'Basic Energy' : undefined),
      cardCorpus: match.cardCorpus, defaultVariant: match.defaultVariant, variants: match.variants};
  });
  return {...set, cards};
}

async function metadata() {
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
    const source = korean?.index ?? await sourceIndex(language);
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
    const old = new Map((previous ?? []).map(({hasChecklist, coverPreview, ...set}) => [set.id, {summary: JSON.stringify(set), hasChecklist, coverPreview}]));
    const newest = [...index].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '')).slice(0, 8);
    const recent = new Set(newest.map(({id}) => id));
    const full = !previous || ['push', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME) || new Date().getUTCDay() === 0;
    const targets = new Set(index.filter(set => full || recent.has(set.id) || old.get(set.id)?.summary !== JSON.stringify(set)).map(set => set.id));
    const extraIds = extraReferenceSetIds[language] ?? {};
    const corpusById = new Map((corpus?.index ?? []).map(set => [set.id, set]));
    const priceSources = set => [(korean ? set : referenceFor(set))?.sourceId,
      ...(extraIds[set.id] ?? []).map(id => corpusById.get(id)?.sourceId)];
    const prices = await cardCorpusPrices(json, index.flatMap(priceSources));
    let written = 0;
    let priceWrites = 0;
    let withoutChecklist = 0;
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
        const set = korean ? await korean.detail(id)
          : await json(upstream + language + '/sets/' + encodeURIComponent(id), {}, {optional: true});
        let detail = mergeSupplement(set, release);
        const reference = !korean ? referenceFor(summary) : undefined;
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
        withReferenceArt += detail?.cards?.filter(card => card.photo?.startsWith('https://img.cardcorpus.com/')).length ?? 0;
        withRarity += detail?.cards?.filter(card => card.rarity).length ?? 0;
        const hasChecklist = !!detail?.cards?.length;
        checks.set(id, hasChecklist);
        if (!hasChecklist) withoutChecklist++;
        if (Array.isArray(detail?.cards)) {
          const preview = detail.cards.find(card => card.photoThumb || card.photo || card.image?.startsWith('https://assets.tcgdex.net/'));
          const coverPreview = preview?.photoThumb || preview?.photo || (preview?.image ? preview.image + '/low.webp' : undefined)
            || (language === 'en' ? englishCoverPreviews.get(id) : undefined);
          previews.set(id, coverPreview);
          const withMarketProducts = await addMarketProducts(detail);
          snapshots.set(id, {...applyCardCorpusPrices(withMarketProducts, prices), id, coverPreview, logo: summary.logo ?? detail.logo, symbol: summary.symbol ?? detail.symbol,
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
      hasChecklist: checks.get(set.id) ?? old.get(set.id)?.hasChecklist,
      coverPreview: previews.get(set.id) ?? old.get(set.id)?.coverPreview
        ?? (language === 'en' ? englishCoverPreviews.get(set.id) : undefined),
    }));
    await write('/catalog/import', {language, index: published});
    totalPriceWrites += priceWrites;
    console.log(language + ': ' + index.length + ' sets, ' + written + ' checklists updated, ' + withoutChecklist + ' unavailable, '
      + withReferenceArt + ' cards with CardCorpus scans, ' + withRarity + ' with rarity data, ' + priceWrites + ' historical prices inserted or corrected');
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
