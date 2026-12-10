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
