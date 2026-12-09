import { useEffect, useRef, useState } from 'react';
import { editLink, requestBoard } from './client';
import type { Action, Assignments, AssignSet, Board, Person } from './models';
import { countCopies, decodeLegacy, sanitizeAssignments } from './stock';

const connecting = 'Підключаю спільний розподіл…';
const storageKey = 'pokemon-december-2026-owners-v1';
const syncLabel = (editable: boolean) => editable ? 'Спільний розподіл · Синхронізовано' : 'Спільний розподіл · Перегляд';
const hashParams = () => new URLSearchParams(location.hash.slice(1));

function readLocal(): Assignments | null {
  const fromHash = decodeLegacy(hashParams().get('розподіл'));
  if (fromHash) return fromHash;
  try {
    return decodeLegacy(localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

export function useDistribution() {
  const [rawShareKey] = useState(() => hashParams().get('shared'));
  const shareKey = rawShareKey && /^[A-Za-z0-9_-]{32}$/.test(rawShareKey) ? rawShareKey : null;
  const [local] = useState(readLocal);
  const [board, setBoard] = useState<Board>({ revision: -1, editable: false, assignments: {} });
  const boardRef = useRef(board);
  const [message, setMessage] = useState(connecting);
  const writing = useRef(false);
  const writeVersion = useRef(0);
  const lifecycle = useRef<AbortController | null>(null);

  function applyBoard(next: Board) {
    const current = boardRef.current;
    if (next.revision < current.revision) return;
    if (next.revision === current.revision && next.editable === current.editable) return;
    const assignments = next.revision === current.revision ? current.assignments : sanitizeAssignments(next.assignments);
    boardRef.current = { ...next, editable: next.editable === true, assignments };
    setBoard(boardRef.current);
  }

  useEffect(() => {
    const scope = new AbortController();
    lifecycle.current = scope;
    let polling = false;

    async function refresh(force = false) {
      if ((!force && document.hidden) || writing.current || polling) return;
      polling = true;
      const version = writeVersion.current;
      try {
        const {board: next} = await requestBoard(shareKey, undefined, scope.signal);
        if (scope.signal.aborted || version !== writeVersion.current) return;
        applyBoard(next);
        setMessage(syncLabel(boardRef.current.editable));
      } catch (error) {
        if (scope.signal.aborted || version !== writeVersion.current) return;
        setMessage(error instanceof Error && error.message === 'Недійсне посилання на спільний розподіл'
          ? error.message : 'Спільний розподіл тимчасово недоступний');
      } finally {
        polling = false;
      }
    }

    const refreshVisible = () => void refresh();
    document.addEventListener('visibilitychange', refreshVisible, { signal: scope.signal });
    window.addEventListener('focus', refreshVisible, { signal: scope.signal });
    window.addEventListener('hashchange', () => {
      if (hashParams().get('shared') !== rawShareKey) location.reload();
    }, { signal: scope.signal });
    const timer = window.setInterval(refreshVisible, 4500);
    void refresh(true);
    return () => {
      scope.abort();
      window.clearInterval(timer);
    };
  }, [rawShareKey, shareKey]);

  async function send(action: Action) {
    const scope = lifecycle.current;
    if (!boardRef.current.editable || writing.current || !scope || scope.signal.aborted) return false;
    writing.current = true;
    writeVersion.current += 1;
    setMessage('Зберігаю розподіл…');
    try {
      const {board: next, conflict} = await requestBoard(shareKey, action, scope.signal);
      if (scope.signal.aborted) return false;
      // Edit permission comes from the authenticated read. A write can return just the new board.
      applyBoard({...next, editable: boardRef.current.editable});
      if (conflict) {
        setMessage('Розподіл уже змінився. Перевір і повтори дію.');
        return false;
      }
      setMessage(action.type === 'import' && next.skipped
        ? 'Перенесено вільні позиції. Наявний розподіл збережено.'
        : syncLabel(boardRef.current.editable));
      return true;
    } catch {
      if (!scope.signal.aborted) setMessage('Не вдалося підтвердити збереження. Перевір стан перед повтором.');
      return false;
    } finally {
      writing.current = false;
    }
  }

  function change(keys: string[], person: Person, delta: 1 | -1) {
    const {assignments} = boardRef.current;
    const key = keys.find(key => countCopies(assignments, [key])[delta === 1 ? 'free' : person] > 0);
    return key ? send({ type: 'change', key, person, delta, before: assignments[key] ?? [0, 0] })
      : Promise.resolve(false);
  }

  function setAction(keys: string[], person: Person): AssignSet {
    const {assignments} = boardRef.current;
    return { type: 'assign-set', person, before: [...new Set(keys)].map(key => [key, assignments[key] ?? [0, 0]]) };
  }

  return {
    assignments: board.assignments,
    ready: board.revision >= 0,
    editable: board.revision >= 0 && board.editable,
    message,
    link: shareKey ? editLink(shareKey) : null,
    change, setAction, assignSet: send,
    canImport: Boolean(local && Object.keys(local).length),
    importLocal: () => send({ type: 'import', assignments: local ?? {} }),
  };
}

export type Distribution = ReturnType<typeof useDistribution>;
