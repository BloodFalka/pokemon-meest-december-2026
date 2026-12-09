import { collectorService } from '../data/service';
import { languageLabels } from '../sets/models';
import type { CatalogSet, Edition, SetCard } from '../sets/models';

export const cardSortLabels = {
  best: 'Best Match',
  new: 'Дата · спочатку нові',
  old: 'Дата · спочатку давні',
  'usd-asc': 'TCGplayer · від нижчої',
  'usd-desc': 'TCGplayer · від вищої',
  'eur-asc': 'Cardmarket · від нижчої',
  'eur-desc': 'Cardmarket · від вищої',
};

export type CardSort = keyof typeof cardSortLabels;
export interface CardCriteria {
  query: string;
  language: Edition | '';
  sort: CardSort;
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
}

const endpoint = import.meta.env.DEV ? '/catalog/cards' : collectorService + '/catalog/cards';

export function readCardCriteria(search: string): CardCriteria {
  const params = new URLSearchParams(search);
  const language = params.get('lang') ?? '';
  const sort = params.get('sort') ?? '';
  return {
    query: (params.get('q') ?? '').slice(0, 100).trim(),
    language: Object.hasOwn(languageLabels, language) ? language as Edition : '',
    sort: Object.hasOwn(cardSortLabels, sort) ? sort as CardSort : 'best',
  };
}

export function cardCriteriaParams({query, language, sort}: CardCriteria) {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (language) params.set('lang', language);
  if (sort !== 'best') params.set('sort', sort);
  return params;
}

export async function loadCards(criteria: CardCriteria, offset: number, signal: AbortSignal): Promise<CardPage> {
  const params = cardCriteriaParams(criteria);
  if (offset) params.set('offset', String(offset));
  const query = params.toString();
  const response = await fetch(endpoint + (query ? '?' + query : ''), {signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)])});
  if (!response.ok) throw new Error('Не вдалося завантажити карти.');
  const data = await response.json() as CardPage;
  if (!Array.isArray(data.items) || !Number.isSafeInteger(data.total)
    || (data.nextOffset !== null && (!Number.isSafeInteger(data.nextOffset) || data.nextOffset <= offset))) {
    throw new Error('Не вдалося завантажити карти.');
  }
  return data;
}
