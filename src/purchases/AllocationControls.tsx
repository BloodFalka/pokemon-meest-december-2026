import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { collection } from '../data/collection';
import { people } from '../distribution/models';
import type { AssignSet, OwnerFilter, Person } from '../distribution/models';
import { allocationKey, countCopies } from '../distribution/stock';
import type { Distribution } from '../distribution/useDistribution';

interface PendingAssignment {
  action: AssignSet;
  description: string;
  hasFree: boolean;
  focus: string;
}

interface Controls {
  distribution: Distribution;
  show: boolean;
  assign: (keys: string[], person: Person, label: string, focus: string) => void;
  change: (keys: string[], person: Person, delta: 1 | -1, focus: string) => void;
}

const context = createContext<Controls | null>(null);
const recipients = {max: 'Максу', anton: 'Антону'};
const persons: Person[] = ['max', 'anton'];

export function AllocationControls({distribution, owner, children}: {
  distribution: Distribution; owner: OwnerFilter; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const previousList = useRef<HTMLElement | null>(null);
  const [pending, setPending] = useState<PendingAssignment | null>(null);
  const [restore, setRestore] = useState<{key: string; alternate?: string} | null>(null);

  useLayoutEffect(() => {
    if (!pending || !dialog.current) return;
    dialog.current.returnValue = 'cancel';
    dialog.current.showModal();
  }, [pending]);

  useLayoutEffect(() => {
    if (!restore) return;
    const buttons = Array.from(root.current?.querySelectorAll<HTMLButtonElement>('button[data-owner-action]:enabled') ?? []);
    const button = buttons.find(item => item.dataset.ownerAction === restore.key)
      ?? buttons.find(item => item.dataset.ownerAction === restore.alternate);
    (button ?? previousList.current)?.focus({preventScroll: true});
    previousList.current = null;
  }, [restore]);

  function rememberList() {
    previousList.current = document.activeElement?.closest<HTMLElement>('.included') ?? null;
  }

  async function assignNow(action: AssignSet, focus: string) {
    await distribution.assignSet(action);
    setRestore({key: focus});
  }

  const controls: Controls = {
    distribution,
    show: distribution.ready && (owner === 'all' || owner === 'free'),
    async change(keys, person, delta, focus) {
      rememberList();
      await distribution.change(keys, person, delta);
      setRestore({key: focus, alternate: focus.replace(/\|(-?1)$/, '|' + -delta)});
    },
    assign(keys, person, label, focus) {
      const {max, anton, free} = countCopies(distribution.assignments, keys);
      const reassigned = person === 'max' ? anton : max;
      const action = distribution.setAction(keys, person);
      rememberList();
      if (reassigned) {
        setPending({
          action, focus, hasFree: free > 0,
          description: label + ' · ' + (max + anton + free) + ' шт. Передати ' + recipients[person]
            + ', включно з ' + reassigned + ' шт., закріпленими за іншим власником?',
        });
      } else void assignNow(action, focus);
    },
  };

  return (
    <context.Provider value={controls}>
      <div ref={root} id="listing" className="listing">{children}</div>
      <dialog ref={dialog} id="set-dialog" aria-labelledby="set-title" aria-describedby="set-description" onClose={event => {
        const choice = event.currentTarget.returnValue;
        if (pending && (choice === 'assign' || choice === 'remaining')) {
          void assignNow({...pending.action, remainingOnly: choice === 'remaining'}, pending.focus);
        }
        setPending(null);
      }}>
        <form method="dialog">
          <h2 id="set-title">Передати весь набір?</h2>
          <p id="set-description">{pending?.description}</p>
          <div className="dialog-actions">
            <button value="cancel" autoFocus>Скасувати</button>
            <button value="remaining" hidden={!pending?.hasFree}>Лише нерозподілені</button>
            <button value="assign">Передати набір</button>
          </div>
        </form>
      </dialog>
    </context.Provider>
  );
}

interface ControlProps {
  keys: string[];
  label: string;
  scope: string;
}

export function OwnerButtons({keys, label, scope, breakdown = false}: ControlProps & {breakdown?: boolean}) {
  const controls = useContext(context);
  if (!controls?.distribution.ready || (!controls.show && !breakdown)) return null;
  const {distribution, change} = controls;
  const counts = countCopies(distribution.assignments, keys);
  const editable = controls.show && distribution.editable;
  return (
    <div className={'owner-actions' + (breakdown ? ' owner-breakdown' : '')} role="group" aria-label={'Розподіл ' + label}>
      {persons.map(person => {
        const name = people[person];
        const base = scope + '|' + label + '|' + person;
        if (!editable) return (breakdown || counts[person] > 0) && <div key={person} className={'owner-person ' + person}>
          <span className="owner-badge">{name} {counts[person]}</span>
        </div>;
        return <div key={person} className={'owner-person ' + person}>
          <button type="button" className="owner-add" disabled={!counts.free} data-owner-action={base + '|1'}
            aria-label={'Додати ' + label + ' для ' + name + (breakdown ? ' · у власника ' + counts[person] : '')}
            onClick={() => change(keys, person, 1, base + '|1')}>
            {breakdown ? `${name} ${counts[person]}${counts.free ? ' +' : ''}` : name + (counts[person] ? ' ' + counts[person] : ' +')}
          </button>
          {counts[person] > 0 && <button type="button" className="owner-remove" data-owner-action={base + '|-1'}
            aria-label={'Зняти одну копію ' + label + ' для ' + name} onClick={() => change(keys, person, -1, base + '|-1')}>−</button>}
        </div>;
      })}
      {breakdown && counts.free > 0 && <span className="owner-badge owner-free">Вільні {counts.free}</span>}
    </div>
  );
}

export function SetButtons({ids, label, scope}: Omit<ControlProps, 'keys'> & {ids: string[]}) {
  const controls = useContext(context);
  if (!controls?.show) return null;
  const keys = ids.flatMap(id => collection.lots[id].cards.map(card => allocationKey(id, card)));
  const {distribution, assign} = controls;
  if (!distribution.editable) return <OwnerButtons keys={keys} label={label} scope={scope} />;
  const {max, anton, free} = countCopies(distribution.assignments, keys);
  return (
    <div className="set-actions owner-actions" role="group" aria-label={'Розподіл усього набору ' + label}>
      <span className="set-action-label">Увесь набір · {max + anton + free} шт.</span>
      {persons.map(person => {
        const focus = scope + '|set|' + person;
        return <div key={person} className={'owner-person ' + person}>
          <button type="button" className="owner-add" disabled={free + (person === 'max' ? anton : max) === 0}
            data-owner-action={focus} aria-label={'Передати весь набір ' + recipients[person] + ' · ' + label}
            onClick={() => assign(keys, person, label, focus)}>{recipients[person]}</button>
        </div>;
      })}
    </div>
  );
}
