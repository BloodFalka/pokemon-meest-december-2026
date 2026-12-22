import assert from 'node:assert/strict';
import test from 'node:test';
import { appendReferenceCards, legacyCardOwners } from './catalog-card-matching.mjs';

const sourceId = 'english/astral-radiance';
const set = {id: 'swsh10'};

function sourceCard(number, name, source = sourceId) {
  return {id: `${set.id}-${number}`, localId: number, name, cardCorpus: {set: source, card: number}};
}

test('appends a missing printing to a legacy checklist and keeps IDs stable on retry', () => {
  const saved = {...sourceCard('1', 'Beedrill'), id: 'swsh10-002'};
  const addition = sourceCard('002', 'Scyther');
  const reference = {sourceId, cards: [sourceCard('1', 'Beedrill'), addition]};
  const result = appendReferenceCards(set, [saved], reference, 'en', new Map());
  assert.deepEqual(result, [saved, {...addition, id: 'swsh10-002-cardcorpus'}]);
  assert.deepEqual(appendReferenceCards(set, result, reference, 'en', new Map()), result);
});

test('leaves ambiguous legacy entries and cards already held by separate checklists in place', () => {
  const saved = {id: 'swsh10-1', localId: '001', name: 'Pikachu (Promo)'};
  const addition = sourceCard('3', 'Scyther');
  const owners = legacyCardOwners([
    {id: 'old-set', hasChecklist: true},
    {id: 'unavailable', hasChecklist: false},
  ], {
    'old-set-04-extra': {set: sourceId, id: '4'},
    'unavailable-3': {set: sourceId, id: '3'},
  });
  const reference = {sourceId, cards: [
    sourceCard('1', 'Eevee'), sourceCard('2', 'Pikachu'), addition, sourceCard('4', 'Meowth'),
    sourceCard('TG31', 'Mew'), sourceCard('5', 'Absol', 'english/other-release'),
    sourceCard('unnumbered', 'Magnemite'),
  ]};
  assert.deepEqual(appendReferenceCards(set, [saved], reference, 'en', owners), [saved, addition]);
});
