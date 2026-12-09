import { collectorService } from '../data/service';
import type { Action, Board } from './models';

const endpoint = collectorService + '/distribution';
const publicCatalog = 'https://bloodfalka.github.io/pokemon-meest-december-2026/purchases.html';

export function editLink(shareKey: string) {
  return publicCatalog + '#shared=' + shareKey;
}

export async function requestBoard(shareKey: string | null, action?: Action, signal?: AbortSignal) {
  const headers = new Headers();
  if (shareKey) headers.set('Authorization', 'Bearer ' + shareKey);
  if (action) headers.set('Content-Type', 'application/json');

  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, {once: true});
  if (signal?.aborted) abort();
  const timer = window.setTimeout(abort, 8000);
  try {
    const response = await fetch(endpoint, {
      method: action ? 'POST' : 'GET',
      headers,
      body: action ? JSON.stringify(action) : undefined,
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    });
    if (response.status === 401) throw new Error('Недійсне посилання на спільний розподіл');
    if (!response.ok && response.status !== 409) throw new Error('Спільний розподіл тимчасово недоступний');

    const board: Board = await response.json();
    if (!Number.isSafeInteger(board.revision) || board.revision < 0 || !board.assignments
      || typeof board.assignments !== 'object' || Array.isArray(board.assignments)) {
      throw new Error('Спільний розподіл тимчасово недоступний');
    }
    return { board, conflict: response.status === 409 };
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
