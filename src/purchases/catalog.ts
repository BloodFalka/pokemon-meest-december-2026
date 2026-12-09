import { collection } from '../data/collection';
import { matchesPurchases, photoKey } from '../data/format';
import type { CardCopy, Lot, LotRef, PurchaseRow } from '../data/models';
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
  prices?: number[];
}

export interface VisibleLot extends Lot {
  cards: VisibleCard[];
}

export interface VisibleRow extends PurchaseRow {
  allLots: LotRef[];
  fullQuantity: number;
  rarity?: string;
}

export const initialFilters: Filters = { status: 'all', owner: 'all', sort: 'price-high', query: '', rarity: '' };
export const paidPendingLabel = 'Оплачено · очікує викупу';
export const isPending = (lot: Lot) => ['Замовлення в закупівлі', 'Очікує оплати', paidPendingLabel].includes(lot.status);
export const cardEntryKey = (row: PurchaseRow) => 'card|' + photoKey(row) + '|' + row.variant;

const lotEntries = Object.entries(collection.lots);

function consolidateCards(rows: PurchaseRow[]) {
  const standalone = new Map<string, PurchaseRow>();
  const result: PurchaseRow[] = [];
  for (const row of rows) {
    if (row.grouped) {
      result.push(row);
      continue;
    }
    const key = cardEntryKey(row);
    const existing = standalone.get(key);
    if (existing) {
      existing.lots.push(...row.lots);
      existing.quantity += row.quantity;
    } else {
      const card = {...row, lots: [...row.lots]};
      standalone.set(key, card);
      result.push(card);
    }
  }
  return result;
}

const cardRows = consolidateCards(collection.rows);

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

function projectRow(row: PurchaseRow, lots: Map<string, VisibleLot>): VisibleRow {
  const rarities = new Set<string>();
  const refs = row.lots.flatMap(({id}) => {
    const lot = lots.get(id);
    if (!lot?.quantity) return [];
    if (row.grouped) {
      for (const card of lot.cards) rarities.add(card.rarity);
      return [{id, quantity: lot.quantity}];
    }
    const card = lot.cards.find(item => photoKey(item) === photoKey(row));
    if (!card) return [];
    rarities.add(card.rarity);
    return [{id, quantity: card.qty}];
  });
  return {
    ...row, lots: refs, allLots: row.lots, fullQuantity: row.quantity,
    rarity: rarities.size === 1 ? rarities.values().next().value : undefined,
    pending: refs.every(({id}) => isPending(collection.lots[id])),
    quantity: refs.reduce((sum, {quantity}) => sum + quantity, 0),
    amount: refs.reduce((sum, {id, quantity}) => sum + quantity * collection.lots[id].unit, 0),
  };
}

export function matchingRows(lots: Map<string, VisibleLot>, query: string) {
  return cardRows.map(row => projectRow(row, lots)).filter(row => row.quantity && matchesPurchases(query, [
    row.name, row.set, row.number, row.variant,
    ...(row.grouped ? row.lots.flatMap(({id}) => lots.get(id)?.cards.flatMap(card => [card.name, card.number]) ?? []) : []),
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

export function cardsInSet(lots: LotRef[], visible: Map<string, VisibleLot>, allLots: LotRef[]) {
  const cards = new Map<string, VisibleCard & {prices: number[]}>();
  for (const {id} of lots) {
    const lot = visible.get(id);
    if (!lot) continue;
    for (const card of lot.cards) {
      const key = photoKey(card);
      const item = cards.get(key) ?? { ...card, qty: 0, prices: [], stock: [] };
      item.qty += card.qty;
      item.prices.push(lot.unit);
      item.stock.push(...card.stock);
      cards.set(key, item);
    }
  }
  const orderedKeys = new Set(allLots.flatMap(({id}) => collection.lots[id].cards.map(photoKey)));
  return [...orderedKeys].flatMap(key => cards.get(key) ?? []);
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
