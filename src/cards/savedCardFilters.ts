import type { SavedCard } from '../account/store';
import type { CardVariant } from '../data/cardVariants';
import { cardName, cardNumber, checklistEntry, checklistRarity, fold, setName, unknownRarity } from '../sets/catalog';
import { wishKey } from '../wishlist/store';
import type { WishCard } from '../wishlist/store';
import type { CardCriteria, CardFacets, CardHit, PriceMarket } from './catalog';

export const savedCardBaseKey = ({lang, set, cardId}: Pick<WishCard, 'lang' | 'set' | 'cardId'>) => wishKey(lang, set, cardId);

export function savedVariant(hit: CardHit | null | undefined, card: Pick<WishCard, 'variant'>) {
  const variants = hit?.card.variants;
  return card.variant ? variants?.find(variant => variant.id === card.variant?.id)
    : variants?.find(variant => variant.id === hit?.card.defaultVariant) ?? variants?.[0];
}

function marketPrice(variant: CardVariant | undefined, market: PriceMarket) {
  const source = market === 'usd' ? 'tcgplayer' : 'cardmarket';
  return variant?.prices?.find(quote => quote.market === source)?.amount;
}

export function filterSavedCards(entries: SavedCard[], cards: ReadonlyMap<string, CardHit | null> | undefined, filters: CardCriteria) {
  const normalized = fold(filters.query);
  const words = normalized.split(/\s+/).filter(Boolean);
  const available = entries.flatMap(entry => {
    const {card, quantity, favorite} = entry;
    if (filters.language && filters.language !== card.lang
      || filters.collection === 'owned' && !quantity
      || filters.collection === 'missing' && quantity
      || filters.favoritesOnly && !favorite) return [];
    const hit = cards?.get(savedCardBaseKey(card));
    const checklist = hit && checklistEntry(hit.card, hit.set);
    const title = fold(checklist ? cardName(checklist) : card.label);
    const rarity = checklist && checklistRarity(checklist) || unknownRarity;
    const variant = savedVariant(hit, card);
    const terms = [title, card.label, card.cardId, card.set, card.query, rarity, variant?.label, hit?.card.name,
      checklist && hit ? cardNumber(checklist, hit.set) : '', hit ? setName(hit.set) : '', hit?.set.name].map(fold).join(' ');
    if (!words.every(word => terms.includes(word))) return [];
    return [{entry, title, rarity, date: hit?.set.releaseDate ?? '', usd: marketPrice(variant, 'usd'), eur: marketPrice(variant, 'eur')}];
  });
  const selectedRarities = new Set(filters.rarities);
  const rarityCounts = new Map<string, number>();
  const price: CardFacets['price'] = {usd: null, eur: null};
  const results = available.filter(row => {
    const amount = row[filters.market];
    const passesPrice = (filters.minPrice === undefined || amount !== undefined && amount >= filters.minPrice)
      && (filters.maxPrice === undefined || amount !== undefined && amount <= filters.maxPrice);
    if (passesPrice) rarityCounts.set(row.rarity, (rarityCounts.get(row.rarity) ?? 0) + 1);
    const passesRarity = !selectedRarities.size || selectedRarities.has(row.rarity);
    if (passesRarity) {
      for (const market of ['usd', 'eur'] as const) {
        const quote = row[market];
        if (quote === undefined) continue;
        const bounds = price[market];
        price[market] = bounds ? {min: Math.min(bounds.min, quote), max: Math.max(bounds.max, quote)} : {min: quote, max: quote};
      }
    }
    return passesPrice && passesRarity;
  });
  if (filters.sort === 'new' || filters.sort === 'old') {
    const direction = filters.sort === 'new' ? -1 : 1;
    results.sort((a, b) => Number(!a.date) - Number(!b.date) || direction * a.date.localeCompare(b.date));
  } else if (filters.sort !== 'best') {
    const market = filters.sort.startsWith('usd') ? 'usd' : 'eur';
    const direction = filters.sort.endsWith('asc') ? 1 : -1;
    results.sort((a, b) => Number(a[market] === undefined) - Number(b[market] === undefined)
      || direction * ((a[market] ?? 0) - (b[market] ?? 0)));
  } else if (normalized) {
    results.sort((a, b) => Number(b.title.startsWith(normalized)) - Number(a.title.startsWith(normalized)));
  }
  return {entries: results.map(row => row.entry),
    facets: {rarities: [...rarityCounts].map(([value, count]) => ({value, count})), price}};
}
