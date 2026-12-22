import { collection } from '../data/collection';
import { matchesPurchases, photoKey } from '../data/format';
import type { CardCopy, CardIdentity, Lot, LotRef } from '../data/models';
import type { Assignments, OwnerFilter } from '../distribution/models';
import { allocationKey, ownerQuantity } from '../distribution/stock';

export type View = 'cards' | 'binder' | 'lots';
export type Status = 'all' | 'bought' | 'pending';
export type Sort = 'default' | 'price-high' | 'price-low' | 'date-new' | 'date-old';

export interface Filters {
  status: Status;
  owner: OwnerFilter;
  sort: Sort;
  query: string;
  rarity: string;
}

export interface VisibleCard extends CardCopy {
  stock: string[];
}

export interface VisibleLot extends Lot {
  cards: VisibleCard[];
}

export interface VisibleRow extends CardIdentity {
  rarity: string;
  variant?: string;
  stock: string[];
  lots: LotRef[];
  quantity: number;
  amount: number;
  pending: boolean;
}

export const initialFilters: Filters = { status: 'all', owner: 'all', sort: 'price-high', query: '', rarity: '' };
export const paidPendingLabel = 'Оплачено · очікує викупу';
export const isPending = (lot: Lot) => ['Замовлення в закупівлі', 'Очікує оплати', paidPendingLabel].includes(lot.status);
export const cardEntryKey = (card: CardIdentity) => 'card|' + photoKey(card);

const lotEntries = Object.entries(collection.lots);
const cardVariants = new Map(collection.rows.filter(row => !row.grouped).map(row => [photoKey(row), row.variant]));

function lotWithCards(lot: Lot, cards: VisibleCard[]): VisibleLot {
  const quantity = cards.reduce((sum, card) => sum + card.qty, 0);
  return { ...lot, cards, quantity, amount: quantity * lot.unit };
}

export function projectLots(assignments: Assignments, owner: OwnerFilter) {
  return new Map(lotEntries.map(([id, lot]) => {
    const cards = lot.cards.map(card => {
      const stock = [allocationKey(id, card)];
      return { ...card, stock, qty: ownerQuantity(assignments, stock, owner) };
    }).filter(({qty}) => qty > 0);
    return [id, lotWithCards(lot, cards)];
  }));
}

export function filterLots(projected: Map<string, VisibleLot>, {status, rarity}: Pick<Filters, "status" | "rarity">) {
  const visible = new Map<string, VisibleLot>();
  for (const [id, lot] of projected) {
    if (status !== 'all' && isPending(lot) !== (status === 'pending')) continue;
    visible.set(id, rarity ? lotWithCards(lot, lot.cards.filter(card => card.rarity === rarity)) : lot);
  }
  return visible;
}

const purchaseStock = projectLots({}, 'all');

export function matchingRows(filters: Pick<Filters, 'owner' | 'status' | 'rarity'>, assignments: Assignments, query: string) {
  const rows = new Map<string, VisibleRow>();
  for (const [id, lot] of filterLots(purchaseStock, filters)) {
    for (const {set, number, name, rarity, stock} of lot.cards) {
      const key = photoKey({set, number, name});
      const row: VisibleRow = rows.get(key) ?? {
        set, number, name, rarity, variant: cardVariants.get(key),
        stock: [], lots: [], quantity: 0, amount: 0, pending: true,
      };
      row.stock.push(...stock);
      rows.set(key, row);
      const quantity = ownerQuantity(assignments, stock, filters.owner);
      if (!quantity) continue;
      row.lots.push({id, quantity});
      row.quantity += quantity;
      row.amount += quantity * lot.unit;
      row.pending &&= isPending(lot);
    }
  }
  return [...rows.values()].filter(row => row.quantity && matchesPurchases(query, [
    row.name, row.set, row.number, row.rarity, row.variant,
  ]));
}

export function matchingLots(lots: Map<string, VisibleLot>, query: string) {
  return [...lots].filter(([, lot]) => lot.quantity && matchesPurchases(query, [
    lot.title, ...lot.cards.flatMap(card => [card.set, card.number, card.name]),
  ]));
}

export function dateSpan(lots: LotRef[]) {
  const days = lots.map(({id}) => collection.lots[id].day);
  return { first: Math.min(...days), last: Math.max(...days) };
}

export function sorted<T>(items: T[], sort: Sort, amount: (item: T) => number, date: (item: T) => number) {
  const comparators: Record<Exclude<Sort, 'default'>, (a: T, b: T) => number> = {
    'price-high': (a, b) => amount(b) - amount(a),
    'price-low': (a, b) => amount(a) - amount(b),
    'date-new': (a, b) => date(b) - date(a),
    'date-old': (a, b) => date(a) - date(b),
  };
  return sort === 'default' ? items : [...items].sort(comparators[sort]);
}

export function summarizeRarities(lots: Iterable<VisibleLot>) {
  const counts = new Map<string, {bought: number; pending: number}>();
  for (const lot of lots) {
    const status = isPending(lot) ? 'pending' : 'bought';
    for (const card of lot.cards) {
      const row = counts.get(card.rarity) ?? { bought: 0, pending: 0 };
      row[status] += card.qty;
      counts.set(card.rarity, row);
    }
  }
  return counts;
}
