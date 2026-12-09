import { collection } from '../data/collection';
import type { CardIdentity } from '../data/models';
import type { Assignments, Counts, OwnerFilter } from './models';

const stock = new Map<string, number>();
const lots = new Map<string, { keys: string[] }>();
const allocationId = (id: string) => collection.lots[id]?.allocationId ?? id;

export function allocationKey(id: string, card: CardIdentity) {
  return allocationId(id) + '|' + card.set + '|' + (card.number ?? card.name);
}

for (const [id, lot] of Object.entries(collection.lots)) {
  const keys = lot.cards.map(card => {
    const key = allocationKey(id, card);
    stock.set(key, card.qty);
    return key;
  });
  lots.set(Number(allocationId(id).slice(1)).toString(36), { keys });
}
export const totalKeys = [...stock.keys()];

export function countCopies(assignments: Assignments, keys: Iterable<string>): Counts {
  const counts = { max: 0, anton: 0, free: 0 };
  for (const key of keys) {
    const limit = stock.get(key);
    if (limit === undefined) continue;
    const [max, anton] = assignments[key] ?? [0, 0];
    counts.max += max;
    counts.anton += anton;
    counts.free += limit - max - anton;
  }
  return counts;
}

export function ownerQuantity(assignments: Assignments, keys: Iterable<string>, owner: OwnerFilter) {
  const {max, anton, free} = countCopies(assignments, keys);
  if (owner === 'max') return max;
  if (owner === 'anton') return anton;
  if (owner === 'free') return free;
  return max + anton + (owner === 'all' ? free : 0);
}

export function sanitizeAssignments(assignments: Assignments): Assignments {
  const valid: Assignments = {};
  for (const [key, copies] of Object.entries(assignments)) {
    const limit = stock.get(key);
    if (limit === undefined || !Array.isArray(copies) || copies.length !== 2) continue;
    const [max, anton] = copies;
    if (Number.isInteger(max) && Number.isInteger(anton) && max >= 0 && anton >= 0 && max + anton <= limit) {
      valid[key] = [max, anton];
    }
  }
  return valid;
}

export function decodeLegacy(value: string | null): Assignments | null {
  if (value === null) return null;
  const data: Assignments = {};
  if (!value) return data;
  try {
    for (const group of value.split('.')) {
      const [id, encoded] = group.split('~');
      if (!/^[a-z0-9]+$/.test(id) || !/^[A-Za-z0-9_-]+$/.test(encoded ?? '')) return null;
      const lot = lots.get(id);
      if (!lot) continue;
      const values = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
      if (values.length !== 2 * lot.keys.length) continue;
      for (const [index, key] of lot.keys.entries()) {
        const max = values.charCodeAt(2 * index);
        const anton = values.charCodeAt(2 * index + 1);
        if ((max || anton) && max + anton <= (stock.get(key) ?? 0)) data[key] = [max, anton];
      }
    }
  } catch {
    return null;
  }
  return data;
}
