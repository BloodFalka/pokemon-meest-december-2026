import { omittedCatalogSet } from '../src/data/catalog-set-aliases.ts';
import { normalReferenceName } from './catalog-reference.mjs';

// Verified checklists that TCGdex exposes with missing cards or mismatched set metadata.
const cardCorpusChecklists = {
  ja: {
    ADV4: 'magma-vs-aqua-two-ambitions',
    CP5: 'CP5',
    S8a: 'S8a',
  },
  en: {sp: 'sample-set'},
  'zh-cn': {
    'csm1.5': 'CSM1.5C',
    'csm2.5': 'CSM2.5C',
    CS1aC: 'CS1aC',
    CSV1C: 'CSV1C',
    CBB1C: 'CBB1C',
  },
};

export function prepareCatalogSets(language, incoming, referenceIndex) {
  const byCode = new Map(referenceIndex.map(set => [set.id.toUpperCase(), set]));
  const groups = new Map();
  for (const set of incoming) {
    if (omittedCatalogSet(language, set.id)) continue;
    const key = set.id.toUpperCase();
    const entries = groups.get(key) ?? [];
    entries.push(set);
    groups.set(key, entries);
  }

  const restored = new Map();
  for (const [id, code] of Object.entries(cardCorpusChecklists[language] ?? {})) {
    const ref = byCode.get(code.toUpperCase());
    if (!ref?.cardCount?.total) throw new Error('Required CardCorpus checklist is missing: ' + language + '/' + code);
    const key = id.toUpperCase();
    const previous = groups.get(key)?.find(set => normalReferenceName(set.name) === normalReferenceName(ref.name));
    const {sourceId, ...corrected} = ref;
    groups.set(key, [{...previous, ...corrected, id}]);
    restored.set(id, ref);
  }

  const index = [];
  for (const [key, entries] of groups) {
    const first = entries[0];
    if (entries.every(entry => entry.name === first.name && entry.releaseDate === first.releaseDate
      && entry.cardCount?.total === first.cardCount?.total)) {
      index.push(first);
      continue;
    }
    const ref = byCode.get(key);
    const matching = ref ? entries.filter(set => normalReferenceName(set.name) === normalReferenceName(ref.name)) : [];
    if (matching.length !== 1) throw new Error('Conflicting set metadata for ' + language + '/' + key);
    index.push(matching[0]);
  }
  return {index, restored};
}

export function catalogChecklistStats(set, details, previous) {
  const hasChecklist = details ? details.count > 0 : previous?.hasChecklist;
  const count = details?.count ?? previous?.cardCount?.total;
  if (!hasChecklist || count === undefined || count === set.cardCount?.total) return {hasChecklist};
  return {
    hasChecklist,
    listedCardTotal: set.cardCount?.total,
    cardCount: {...set.cardCount, total: count},
  };
}

export function matchingSourceSummary(set) {
  const {hasChecklist: _hasChecklist, coverPreview: _coverPreview, listedCardTotal, ...summary} = set;
  if (listedCardTotal !== undefined) summary.cardCount = {...summary.cardCount, total: listedCardTotal};
  return JSON.stringify(summary);
}
