import { collectorService } from '../data/service';
import { omittedCatalogSet } from '../data/catalog-set-aliases';
import { setReleases } from '../data/set-releases';
import { mergeRelease, purchases, setKey } from './catalog';
import type { CatalogSet, Edition, SetDetail, SetResults, SetSummary, SupplementalRelease } from './models';

const api = collectorService + '/catalog/';

async function cached<T>(key: string, load: () => Promise<unknown>, validate: (data: unknown) => data is T) {
  const storageKey = 'pokemon-sets-v2:' + key;
  let previous: { data: unknown } | null = null;
  try {
    const stored = sessionStorage.getItem(storageKey);
    if (stored) previous = JSON.parse(stored);
  } catch {
    // Keep loading when the browser denies storage access.
  }
  try {
    const data = await load();
    if (!validate(data)) throw new Error('Недійсна відповідь TCGdex');
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ data }));
    } catch {
      // The response remains usable without the cache.
    }
    return data;
  } catch (error) {
    if (previous && validate(previous.data)) return previous.data;
    throw error;
  }
}

async function request(path: string, controller: AbortSignal) {
  const timeout = new AbortController();
  const cancel = () => timeout.abort();
  controller.addEventListener('abort', cancel, {once: true});
  if (controller.aborted) cancel();
  const timer = window.setTimeout(cancel, 9000);
  try {
    const response = await fetch(api + path, { signal: timeout.signal, cache: 'no-cache' });
    if (!response.ok) throw new Error('TCGdex ' + response.status);
    return await response.json();
  } finally {
    window.clearTimeout(timer);
    controller.removeEventListener('abort', cancel);
  }
}

function isSummary(value: unknown): value is SetSummary {
  return Boolean(value && typeof value === 'object' && 'id' in value && typeof value.id === 'string'
    && 'name' in value && typeof value.name === 'string');
}

function isIndex(value: unknown): value is SetSummary[] {
  return Array.isArray(value) && value.length > 0 && value.every(isSummary);
}

function isDetail(value: unknown): value is Omit<SetDetail, 'lang'> {
  return isSummary(value) && 'cards' in value && Array.isArray(value.cards);
}

async function fetchIndex(lang: Edition, signal: AbortSignal) {
  const sets = await cached(lang, () => request(lang + '/sets', signal), isIndex);
  return sets.filter(set => !omittedCatalogSet(lang, set.id));
}

export async function loadIndex(language: Edition | 'zh', signal: AbortSignal): Promise<SetResults> {
  const editions: Edition[] = language === 'zh' ? ['zh-cn', 'zh-tw'] : [language];
  const loaded = await Promise.allSettled(editions.map(async lang => (await fetchIndex(lang, signal)).map(set => ({...set, lang}))));
  const sets: CatalogSet[] = loaded.flatMap(entry => entry.status === 'fulfilled' ? entry.value : []);
  if (language === 'ja') {
    const listed = new Set(sets.map(set => setKey(set.id)));
    const supplemental: (SupplementalRelease | {id: string; name?: string})[] = [
      ...Object.values(setReleases), ...purchases.values(),
    ];
    for (const entry of supplemental) {
      if (listed.has(setKey(entry.id)) || omittedCatalogSet('ja', entry.id)) continue;
      sets.push({...entry, lang: 'ja', name: entry.name ?? entry.id});
      listed.add(setKey(entry.id));
    }
  }
  const failed = loaded.some(entry => entry.status === 'rejected');
  const notice = failed ? (sets.length ? 'Частина сетів TCGdex тимчасово недоступна.' : 'Не вдалося завантажити сети TCGdex.') : '';
  return { kind: 'index', sets, notice };
}

export async function loadSet(language: Edition, id: string, signal: AbortSignal): Promise<SetResults> {
  const release = language === 'ja' ? Object.values(setReleases).find(entry => setKey(entry.id) === setKey(id)) : undefined;
  const requestedId = release?.id ?? id;
  try {
    const data = await cached(language + '/' + requestedId,
      () => request(language + '/sets/' + encodeURIComponent(requestedId), signal), isDetail);
    return { kind: 'detail', set: mergeRelease({...data, lang: language}), notice: '' };
  } catch {
    if (!release) {
      try {
        const index = await fetchIndex(language, signal);
        const listed = index.find(entry => entry.id === id);
        if (listed?.hasChecklist === false) {
          return {kind: 'detail', set: {...listed, lang: language, cards: []}, notice: ''};
        }
      } catch {
        // The existing local collection can still be shown when the index is unavailable.
      }
    }
    const local = language === 'ja' ? purchases.get(setKey(id)) : undefined;
    const set: SetDetail = {
      ...release, id: requestedId, lang: language, name: release?.name ?? local?.id ?? id,
      cards: release?.cards ?? [], incomplete: !release,
    };
    const notice = release ? '' : local ? 'Чекліст TCGdex недоступний. Показано карти з Meest.'
      : 'Не вдалося завантажити чекліст цього сету.';
    return { kind: 'detail', set, notice };
  }
}
