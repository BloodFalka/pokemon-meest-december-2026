import { normalReferenceName } from './catalog-reference.mjs';
import vintageIdentities from './catalog-vintage-identities.json' with {type: 'json'};

// Early Japanese TCGdex IDs use checklist order. These CardCorpus IDs were
// verified by marketplace product, species and illustrator, or the scan.
export function vintageReference(language, setId) {
  return language === 'ja' && Object.hasOwn(vintageIdentities, setId) ? vintageIdentities[setId] : undefined;
}

function collectorNumber(value) {
  const number = String(value ?? '').normalize('NFKC').trim().toUpperCase();
  if (!/^[A-Z]*\d+[A-Z]?$/.test(number)) return undefined;
  return number.replace(/^([A-Z]*)0+(?=\d)/, '$1');
}

function printedCollectorNumber(card) {
  // “No. 023” in the early Japanese sets is a Pokédex number.
  const printed = card.printedNumber?.normalize('NFKC').match(/^([A-Z]*\d+[A-Z]?)\s*\/\s*[A-Z]*\d+$/i);
  return printed && collectorNumber(printed[1]);
}

function uniqueKeys(cards, keys) {
  const index = new Map();
  for (const card of cards) {
    for (const key of new Set(keys(card).filter(Boolean))) index.set(key, index.has(key) ? null : card);
  }
  return index;
}

const cardNames = card => [card.name, card.englishName].map(normalReferenceName);

export function cardCorpusKey(reference) {
  return reference && reference.set + '/' + (reference.card ?? reference.id);
}

export function legacyCardOwners(index, references) {
  const setIds = new Set(index.filter(set => set.hasChecklist).map(set => set.id));
  const owners = new Map();
  for (const [id, reference] of Object.entries(references)) {
    let end = id.lastIndexOf('-');
    // Set codes and card numbers can both contain hyphens.
    while (end > 0 && !setIds.has(id.slice(0, end))) end = id.lastIndexOf('-', end - 1);
    if (end <= 0) continue;
    const key = cardCorpusKey(reference);
    const sets = owners.get(key) ?? new Set();
    sets.add(id.slice(0, end));
    owners.set(key, sets);
  }
  return owners;
}

// CardCorpus combines these numbered galleries with the main checklist.
const separateGalleryNumbers = new Map([
  ['sm115', /^SV\d+$/i], ['swsh4.5', /^SV\d+$/i],
  ['swsh9', /^TG\d+$/i], ['swsh10', /^TG\d+$/i], ['swsh11', /^TG\d+$/i], ['swsh12', /^TG\d+$/i],
  ['swsh12.5', /^GG\d+$/i],
]);

function additionNames(card) {
  return [card.name, card.englishName].map(name => normalReferenceName(name?.replace(/[（(].*$/u, ''))).filter(Boolean);
}

export function appendReferenceCards(set, cards, reference, language, owners) {
  const matched = new Set(cards.map(card => cardCorpusKey(card.cardCorpus)));
  const ids = new Set(cards.map(card => card.id));
  const unresolved = cards.filter(card => !card.cardCorpus);
  const unresolvedNames = new Set(unresolved.flatMap(additionNames));
  const unresolvedNumbers = new Set(unresolved.map(card => collectorNumber(card.localId)).filter(Boolean));
  const galleryNumbers = language === 'en' ? separateGalleryNumbers.get(set.id) : undefined;
  const additions = [];
  for (const card of reference.cards) {
    const key = cardCorpusKey(card.cardCorpus);
    if (card.cardCorpus.set !== reference.sourceId || matched.has(key)
      || galleryNumbers?.test(String(card.localId)) || [...(owners.get(key) ?? [])].some(id => id !== set.id)) continue;
    // An unlinked legacy printing can still represent this CardCorpus card.
    const number = collectorNumber(card.localId);
    if (unresolved.length && (!number || unresolvedNumbers.has(number)
      || additionNames(card).some(name => unresolvedNames.has(name)))) continue;
    const id = ids.has(card.id) ? card.id + '-cardcorpus' : card.id;
    if (ids.has(id)) continue;
    matched.add(key);
    ids.add(id);
    additions.push(id === card.id ? card : {...card, id});
  }
  return [...cards, ...additions];
}

export function recoverReferenceCards(set, reference, language, exact) {
  const vintage = vintageReference(language, set.id);
  const verifiedVintage = Boolean(vintage && vintage.source === reference.sourceId);
  const names = cardNames(set);
  const sameRelease = set.releaseDate && set.releaseDate === reference.releaseDate
    && cardNames(reference).some(name => name && names.includes(name));
  if (!verifiedVintage && !sameRelease) return new Map();

  const references = reference.cards.filter(card => card.cardCorpus?.set === reference.sourceId);
  const byId = uniqueKeys(references, card => [card.cardCorpus.card]);
  const recovered = new Map();
  if (verifiedVintage) {
    for (const card of set.cards) {
      const key = vintage.cards?.[card.id];
      const match = key && byId.get(key);
      if (match) recovered.set(card, match);
    }
    if (!vintage.numbered) return recovered;
  }

  const sourceNumbers = uniqueKeys(set.cards, card => [collectorNumber(card.localId)]);
  const refNumbers = uniqueKeys(references, card => [printedCollectorNumber(card)]);
  const pairs = new Map();
  for (const [number, card] of sourceNumbers) {
    const match = refNumbers.get(number);
    if (card && match) pairs.set(card, match);
  }

  if (!verifiedVintage) {
    const anchors = [...pairs].filter(([card, match]) => exact.get(card) === match).length;
    if (anchors < 10 || anchors * 2 < pairs.size) return recovered;
    const knownNames = uniqueKeys(references, cardNames);
    for (const [card, match] of pairs) {
      const found = cardNames(card).map(name => knownNames.get(name)).filter(Boolean);
      if (found.length && !found.includes(match)) return recovered;
    }
  }

  const used = new Set([...exact.values(), ...recovered.values()]);
  for (const [card, match] of pairs) {
    if (!recovered.has(card) && !exact.has(card) && !used.has(match)) recovered.set(card, match);
  }
  return recovered;
}
