import { collection } from '../data/collection';
import { matchesPurchases, photoKey } from '../data/format';
import type { CardIdentity } from '../data/models';
import { isPending, type VisibleLot } from '../purchases/catalog';

export const covers = {
  yellow: ['Жовта', '#f5d940', '#a35b28'],
  purple: ['Фіолетова', '#74608b', '#c35b89'],
  blue: ['Блакитна', '#65c6df', '#55839a'],
  pink: ['Рожева', '#efbdd2', '#8c70a2'],
  green: ['Зелена', '#69ae65', '#af5476'],
  orange: ['Помаранчева', '#f48b48', '#c69b36'],
  brown: ['Коричнева', '#9f6d53', '#6e4754'],
  white: ['Біла', '#e6e5e3', '#adb9ca'],
  rainbow: ['Райдужна', '#d9e2ed', '#b480be'],
};
export type CoverColor = keyof typeof covers;
const titleBySet: Record<string, string> = {'M6a': '30th CELEBRATION · M6a', 'M-P': 'Промо 30th · M-P'};
const missingNames: Record<number, string> = {
  119: 'Kommo-o', 121: 'Ditto', 128: 'Mewtwo ex', 129: 'Mew ex', 131: 'Gengar ex',
  151: 'Darkrai & Cresselia LEGEND', 152: 'Darkrai & Cresselia LEGEND',
};
const collator = new Intl.Collator('uk', {numeric: true});
export const sheetSize = 9;
export const setLabel = (id: string) => titleBySet[id] ?? id;

const unique = new Map(Object.values(collection.lots).flatMap(lot => lot.cards.map(card => [photoKey(card), card])));
const sets = new Map<string, CardIdentity[]>();
for (const card of unique.values()) {
  const cards = sets.get(card.set) ?? [];
  cards.push(card);
  sets.set(card.set, cards);
}
for (const [id, cards] of sets) {
  if (id === 'M6a') {
    // The printed set includes both numbered LEGEND halves.
    const numbered = Array.from({length: 165}, (_, index) => {
      const number = String(index + 1).padStart(3, '0') + '/103';
      return unique.get(id + ' ' + number) ?? {set: id, number, name: missingNames[index + 1] ?? ''};
    });
    sets.set(id, [...numbered, ...cards.filter(card => !card.number)]);
  } else cards.sort((a, b) => collator.compare(a.number ?? a.name, b.number ?? b.name));
}

export const binderCatalog = {
  unique, sets,
  ids: ['M6a', ...[...sets.keys()].filter(id => id !== 'M6a').sort(collator.compare)],
};
export type PocketCounts = Map<string, { qty: number; pending: number }>;

export function pocketCounts(lots: Iterable<VisibleLot>, query: string): PocketCounts {
  const entries: PocketCounts = new Map();
  for (const lot of lots) {
    for (const card of lot.cards) {
      if (!matchesPurchases(query, [card.name, card.number, card.set, card.rarity])) continue;
      const key = photoKey(card);
      const count = entries.get(key) ?? {qty: 0, pending: 0};
      count.qty += card.qty;
      if (isPending(lot)) count.pending += card.qty;
      entries.set(key, count);
    }
  }
  return entries;
}
