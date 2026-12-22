import { collection } from '../data/collection';
import { cardPhotos } from '../data/card-photos';
import { catalogSetDestination, omittedCatalogSet } from '../data/catalog-set-aliases';
import { photoKey, publicAsset } from '../data/format';
import { setNamesJa } from '../data/set-names-ja';
import productArt from '../data/set-product-art.json';
import { localSetLogos } from '../data/setArtwork';
import { setReleases } from '../data/set-releases';
import { languageLabels } from './models';
import type { CatalogSet, ChecklistEntry, Language, LocalCard, SetCard, SetDetail, SetScope, SetSort } from './models';

const collator = new Intl.Collator(undefined, {numeric: true, sensitivity: 'base'});
const shortMonths = ['січ.', 'лют.', 'бер.', 'квіт.', 'трав.', 'чер.', 'лип.', 'серп.', 'вер.', 'жовт.', 'лист.', 'груд.'];

const energyIds: Record<string, string> = {
  'Базова трав’яна енергія': 'GRA',
  'Базова вогняна енергія': 'FIR',
  'Базова водяна енергія': 'WAT',
  'Базова електрична енергія': 'LIG',
  'Базова психічна енергія': 'PSY',
  'Базова бойова енергія': 'FIG',
  'Базова темна енергія': 'DAR',
  'Базова сталева енергія': 'MET',
};

const newSetNames: Record<string, string> = {
  M4: 'Ninja Spinner', M5: 'Abyss Eye', M6: 'Storm Emeralda',
  MF: '30th Celebration Premium Deck Set · Espeon & Umbreon', SP: 'Sword & Shield Promotional Cards',
};

export const setKey = (id: string) => id.toUpperCase().replaceAll('-', '');
const numberKey = (value: string | number | null | undefined) =>
  String(value ?? '').normalize('NFKC').split('/')[0].trim().toUpperCase().replace(/^0+(?=\d+$)/, '');
export const fold = (value: string | null | undefined) =>
  (value ?? '').normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().trim();
const tokens = (query: string) => fold(query).split(/\s+/).filter(Boolean);
const matches = (query: string[], fields: (string | null | undefined)[]) =>
  query.every(term => fields.some(field => fold(field).includes(term)));

export function dateLabel(iso?: string) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return '';
  return `${date.getUTCDate()} ${shortMonths[date.getUTCMonth()]} ${iso.slice(0, 4)}`;
}
export const imageVariant = (base: string | null | undefined, file: string) =>
  base?.startsWith('https://assets.tcgdex.net/') ? base + file : '';

export function readSetRoute(search: string) {
  const params = new URLSearchParams(search);
  const lang = params.get('lang') ?? '';
  const language: Language = lang === 'zh' || Object.hasOwn(languageLabels, lang) ? lang as Language : 'ja';
  const requestedSet = catalogSetDestination(language, params.get('set') ?? '');
  const setId = language !== 'zh' && /^[a-z0-9][a-z0-9_+.-]{0,63}$/i.test(requestedSet)
    && !omittedCatalogSet(language, requestedSet) ? requestedSet : '';
  const languageGroup = language === 'zh-cn' || language === 'zh-tw' ? 'zh' : language;
  return { language, setId, languageGroup };
}

export function releaseFor(set: CatalogSet) {
  return set.lang === 'ja' ? Object.values(setReleases).find(entry => setKey(entry.id) === setKey(set.id)) : undefined;
}

export function setName(set: CatalogSet) {
  if (set.lang !== 'ja') return set.name;
  const key = setKey(set.id);
  return releaseFor(set)?.name ?? newSetNames[key] ?? setNamesJa[key] ?? set.englishName ?? set.name;
}

const setProductArt: Readonly<Record<string, {file: string}>> = productArt;

export function setLogos(set: CatalogSet) {
  const supplemental = releaseFor(set)?.logo;
  const key = set.lang + ':' + set.id.toLowerCase();
  const localLogo = localSetLogos[key];
  const product = setProductArt[key];
  const officialImage = (source?: string | null) => source?.startsWith('https://img.cardcorpus.com/') ||
    source?.startsWith('https://raw.githubusercontent.com/Vociferix/ptcgp-images/')
    ? source : imageVariant(source, '.webp');
  return [...new Set([
    localLogo ? publicAsset('./' + localLogo) : '',
    supplemental ? publicAsset(supplemental) : '',
    officialImage(set.referenceLogo), officialImage(set.logo),
    product ? publicAsset('./photos/set-covers/' + product.file) : '',
    officialImage(set.referenceSymbol), officialImage(set.symbol),
  ].filter(Boolean))];
}

function groupPurchases() {
  const grouped = new Map<string, {id: string; cards: Map<string, LocalCard>}>();
  for (const lot of Object.values(collection.lots)) {
    for (const card of lot.cards) {
      const key = setKey(card.set);
      const group = grouped.get(key) ?? { id: card.set, cards: new Map<string, LocalCard>() };
      grouped.set(key, group);
      const localId = card.number?.split('/')[0] ?? (key === 'M6A' ? energyIds[card.name] ?? null : null);
      const slot = numberKey(localId ?? card.name);
      const entry = group.cards.get(slot) ?? {
        localId, name: card.name, number: card.number, rarity: card.rarity, photo: cardPhotos[photoKey(card)],
      };
      group.cards.set(slot, entry);
    }
  }
  return grouped;
}

export const purchases = groupPurchases();
export const localCards = (set: CatalogSet) => set.lang === 'ja' ? purchases.get(setKey(set.id))?.cards : undefined;

export function cardName({card}: ChecklistEntry) {
  return card.englishName?.trim() || card.name;
}

export function cardNumber({card, local}: ChecklistEntry, set: CatalogSet) {
  if (local?.number) return local.number;
  if (card.printedNumber) return card.printedNumber;
  if (card.localId == null) return '';
  if (['M6A', '30TH'].includes(setKey(set.id)) && /^[RGB]$/.test(card.localId)) return card.localId + '/RGB';
  return '#' + card.localId;
}

export function checklistEntry(card: SetCard, set: CatalogSet): ChecklistEntry {
  return {card, local: localCards(set)?.get(numberKey(card.localId))};
}

export function setEntries(set: SetDetail) {
  const local = localCards(set);
  const entries: ChecklistEntry[] = set.cards.filter(validCard).map(card => checklistEntry(card, set));
  const listed = new Set(entries.map(({card}) => numberKey(card.localId)));
  for (const [key, card] of local ?? []) {
    if (!listed.has(key)) entries.push({
      card: { id: 'local-' + key, name: card.name, localId: card.localId }, local: card, unlisted: true,
    });
  }
  return entries;
}

export function validCard(card: SetCard) {
  return card?.id && card.localId != null && typeof card.name === 'string';
}

export function mergeRelease(set: SetDetail): SetDetail {
  const release = releaseFor(set);
  if (!release) return set;
  const alternate = new Map(release.cards.map(card => [numberKey(card.localId), card]));
  const cards = set.cards.filter(validCard).map(card => {
    const key = numberKey(card.localId);
    const fallback = alternate.get(key);
    alternate.delete(key);
    return {...fallback, ...card};
  });
  return {...set, cards: [...cards, ...alternate.values()]};
}

export function filterChecklist(entries: ChecklistEntry[], set: CatalogSet, options: SetFilters & {
  owned: (entry: ChecklistEntry) => boolean; prices?: ReadonlyMap<string, number>;
}) {
  const query = tokens(options.query);
  const counts = {all: 0, owned: 0, missing: 0};
  const items = entries.filter(entry => {
    const {card, local, unlisted} = entry;
    const rarity = checklistRarity(entry);
    if (options.rarities && !options.rarities.has(rarity ?? unknownRarity)) return false;
    if (!matches(query, [card.name, card.englishName, local?.name, cardNumber(entry, set),
      card.localId, numberKey(card.localId), rarity, card.rarity])) return false;
    const owned = options.owned(entry);
    const missing = !owned && !unlisted;
    counts.all++;
    if (owned) counts.owned++;
    if (missing) counts.missing++;
    return options.scope === 'all' || (options.scope === 'owned' ? owned : missing);
  }).sort((a, b) => {
    if (options.sort === 'name') return collator.compare(cardName(a), cardName(b));
    if (options.sort === 'price') {
      const first = options.prices?.get(a.card.id) ?? Infinity;
      const second = options.prices?.get(b.card.id) ?? Infinity;
      if (first !== second) return first - second;
    }
    return collator.compare(a.card.localId ?? '', b.card.localId ?? '');
  });
  return {items, counts};
}

export const unknownRarity = 'Без даних';

export function checklistRarity(entry: ChecklistEntry) {
  const value = entry.card.rarity?.trim();
  if (!value || /^(unknown|none|unmarked|n\/a)$/i.test(value)) return entry.local?.rarity;
  const printed = /\(([A-Z]{1,4})\)$/.exec(value)?.[1];
  if (printed) return printed;
  const known: Record<string, string> = {
    common: 'C', uncommon: 'U', rare: 'R', promo: 'Промо', 'black star promo': 'Промо',
    'basic energy': 'Базова енергія', 'art rare': 'AR', 'character rare': 'CHR', 'special art rare': 'SAR',
    'double rare': 'RR', 'super rare': 'SR',
  };
  return known[value.toLowerCase()] ?? value;
}

interface SetFilters {
  query: string;
  scope: SetScope;
  sort: SetSort;
  rarities?: ReadonlySet<string> | null;
}

export function filterSetIndex(sets: CatalogSet[], options: SetFilters & {owned: (set: CatalogSet) => number}) {
  const query = tokens(options.query);
  const indexed = sets.map(set => ({
    set, owned: options.owned(set),
  }));
  const inCollection = indexed.filter(({owned}) => owned > 0).length;
  const matching = indexed.filter(({set}) => matches(query, [set.id, set.name, set.englishName, setName(set)]));
  const owned = matching.filter(entry => entry.owned > 0);
  const items = options.scope === 'all' ? matching : owned;
  items.sort(({set: a, owned: firstOwned}, {set: b, owned: secondOwned}) => {
    const newest = (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '');
    if (options.sort === 'old') return Number(!a.releaseDate) - Number(!b.releaseDate) || -newest;
    if (options.sort === 'name') return collator.compare(setName(a), setName(b));
    return (options.sort === 'owned' ? secondOwned - firstOwned : 0) || newest || collator.compare(setName(a), setName(b));
  });
  return {items, inCollection, allCount: matching.length, ownedCount: owned.length};
}

export const setYear = (set: CatalogSet) => /^\d{4}(?=-)/.exec(set.releaseDate ?? '')?.[0] ?? '';
