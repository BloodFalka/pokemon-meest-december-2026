import { loadPersonalCardCounts, loadPersonalCardPage } from '../account/store';
import { withRequestTimeout } from '../data/requestTimeout';
import { collectorService } from '../data/service';
import { languageLabels } from '../sets/models';
import type { CatalogSet, Edition, SetCard, SetScope } from '../sets/models';

export const cardSortLabels = {
  best: 'Найкращий збіг',
  new: 'Дата · спочатку нові',
  old: 'Дата · спочатку давні',
  'usd-asc': 'TCGplayer · від нижчої',
  'usd-desc': 'TCGplayer · від вищої',
  'eur-asc': 'Cardmarket · від нижчої',
  'eur-desc': 'Cardmarket · від вищої',
};

export type CardSort = keyof typeof cardSortLabels;
export type PriceMarket = 'usd' | 'eur';

export const priceMarketLabels: Record<PriceMarket, string> = {
  usd: 'TCGplayer · USD',
  eur: 'Cardmarket · EUR',
};

export const collectionScopeLabels: Record<SetScope, string> = {
  all: 'Усі карти',
  owned: 'Є в колекції',
  missing: 'Бракує',
};

export interface CardFilters {
  collection: SetScope;
  favoritesOnly: boolean;
  language: Edition | '';
  rarities: string[];
  market: PriceMarket;
  minPrice?: number;
  maxPrice?: number;
}

export const emptyCardFilters: CardFilters = {collection: 'all', favoritesOnly: false, language: '', rarities: [], market: 'usd'};

export function hasPersonalCardFilters({collection, favoritesOnly}: CardFilters) {
  return collection !== 'all' || favoritesOnly;
}

export interface CardCriteria extends CardFilters {
  query: string;
  sort: CardSort;
}

export interface PriceBounds {
  min: number;
  max: number;
}

export interface CardFacets {
  rarities: {value: string; count: number}[];
  price: Record<PriceMarket, PriceBounds | null>;
}

export interface CardFilterCounts {
  all: number;
  owned?: number;
  missing?: number;
  favorites?: number;
}

export interface CardHit {
  set: CatalogSet;
  card: SetCard;
}

export interface CardPage {
  items: CardHit[];
  total: number;
  featuredYear: number | null;
  nextOffset: number | null;
  facets?: CardFacets;
}

export interface CardPreview {
  items: (CardHit & {previewArtwork?: string})[];
  featuredYear: number;
  captured: string;
}

export async function loadCardPreview(signal: AbortSignal): Promise<CardPreview> {
  return withRequestTimeout(5_000, signal, async active => {
    const response = await fetch(import.meta.env.BASE_URL + 'catalog-preview/featured.json', {signal: active});
    if (!response.ok) throw new Error('Збережена добірка недоступна.');
    const data = await response.json() as CardPreview;
    if (!Array.isArray(data?.items) || !data.items.length || !Number.isSafeInteger(data.featuredYear)
      || !/^\d{4}-\d{2}-\d{2}$/.test(data.captured)) throw new Error('Збережена добірка недоступна.');
    return data;
  });
}

const endpoint = import.meta.env.DEV ? '/catalog/cards' : collectorService + '/catalog/cards';

export function parseCardPrice(value: string) {
  const text = value.trim().replace(',', '.');
  if (!text) return undefined;
  return /^\d{1,8}(?:\.\d{1,4})?$/.test(text) ? Number(text) : NaN;
}

export function activeCardFilterCount(filters: CardFilters) {
  return Number(filters.collection !== 'all') + Number(filters.favoritesOnly)
    + Number(Boolean(filters.language)) + filters.rarities.length
    + Number(filters.minPrice !== undefined || filters.maxPrice !== undefined);
}

export function readCardCriteria(search: string): CardCriteria {
  const params = new URLSearchParams(search);
  const language = params.get('lang') ?? '';
  const sort = params.get('sort') ?? '';
  const collection = params.get('collection');
  const minPrice = parseCardPrice(params.get('min') ?? '');
  const maxPrice = parseCardPrice(params.get('max') ?? '');
  const invalidRange = Number.isNaN(minPrice) || Number.isNaN(maxPrice)
    || (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice);
  const rarities = [...new Set(params.getAll('rarity').filter(value => value && value.length <= 80))].slice(0, 128);
  return {
    collection: collection === 'owned' || collection === 'missing' ? collection : 'all',
    favoritesOnly: params.get('favorites') === '1',
    query: (params.get('q') ?? '').slice(0, 100).trim(),
    language: Object.hasOwn(languageLabels, language) ? language as Edition : '',
    sort: Object.hasOwn(cardSortLabels, sort) ? sort as CardSort : 'best',
    rarities,
    market: params.get('market') === 'eur' ? 'eur' : 'usd',
    minPrice: invalidRange ? undefined : minPrice,
    maxPrice: invalidRange ? undefined : maxPrice,
  };
}

export function cardCriteriaParams(criteria: CardCriteria) {
  const {query, language, sort, rarities, market, minPrice, maxPrice, collection, favoritesOnly} = criteria;
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (language) params.set('lang', language);
  if (sort !== 'best') params.set('sort', sort);
  if (collection !== 'all') params.set('collection', collection);
  if (favoritesOnly) params.set('favorites', '1');
  for (const rarity of [...rarities].sort()) params.append('rarity', rarity);
  if (market !== 'usd') params.set('market', market);
  if (minPrice !== undefined) params.set('min', String(minPrice));
  if (maxPrice !== undefined) params.set('max', String(maxPrice));
  return params;
}

export function cardCountQuery(filters: CardFilters, query: string, signedIn: boolean) {
  const criteria: CardCriteria = {...filters, query, sort: 'best'};
  if (!signedIn) {
    criteria.collection = 'all';
    criteria.favoritesOnly = false;
  }
  const params = cardCriteriaParams(criteria);
  if (criteria.minPrice === undefined && criteria.maxPrice === undefined) params.delete('market');
  params.set('counts', '1');
  return params.toString();
}

export async function loadCardFilterCounts(query: string, signedIn: boolean, signal: AbortSignal) {
  const data = signedIn ? await loadPersonalCardCounts(query, signal)
    : await loadPublicCards<{counts: CardFilterCounts}>(query, signal);
  return data.counts;
}

async function loadPublicCards<T>(query: string, signal: AbortSignal): Promise<T> {
  const url = endpoint + (query ? '?' + query : '');
  const unavailable = 'Не вдалося завантажити карти.';
  const fetchPage = (ms: number) => withRequestTimeout(ms, signal, async active => {
    const response = await fetch(url, {signal: active});
    if ([408, 502, 503, 504].includes(response.status)) return undefined;
    if (!response.ok) throw new Error(unavailable);
    return await response.json() as T;
  });
  const result = await fetchPage(8_000).catch(error => {
    if (signal.aborted || !(error instanceof TypeError || error?.name === 'TimeoutError')) throw error;
    return undefined;
  });
  if (result !== undefined) return result;

  await new Promise<void>(resolve => window.setTimeout(resolve, 750));
  const retry = await fetchPage(10_000);
  if (retry === undefined) throw new Error(unavailable);
  return retry;
}

type CardSearchRequest = Pick<CardCriteria, 'query' | 'language' | 'sort'> & Partial<CardFilters>;

export async function loadCards(
  criteria: CardSearchRequest,
  offset: number,
  signal: AbortSignal,
  includeFacets = false,
): Promise<CardPage> {
  const filters = {...emptyCardFilters, ...criteria};
  const params = cardCriteriaParams(filters);
  if (offset) params.set('offset', String(offset));
  else if (includeFacets) params.set('facets', '1');
  const query = params.toString();
  const data = hasPersonalCardFilters(filters) ? await loadPersonalCardPage(query, signal)
    : await loadPublicCards<CardPage>(query, signal);
  if (!Array.isArray(data.items) || !Number.isSafeInteger(data.total)
    || (data.nextOffset !== null && (!Number.isSafeInteger(data.nextOffset) || data.nextOffset <= offset))) {
    throw new Error('Не вдалося завантажити карти.');
  }
  return data;
}
