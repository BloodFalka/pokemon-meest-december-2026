import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { Counts, OwnerFilter } from '../distribution/models';
import type { Distribution } from '../distribution/useDistribution';
import { rarityLabel } from './Overview';
import { initialFilters } from './catalog';
import type { Filters, Sort, Status, View } from './catalog';

const views: [View, string][] = [['cards', 'Карти'], ['binder', 'Альбом'], ['lots', 'Лоти Mercari']];
const owners: [OwnerFilter, string][] = [['all', 'Усі карти'], ['max', 'Макс'], ['anton', 'Антон'], ['assigned', 'Обидва'], ['free', 'Нерозподілені']];
const statuses: [Status, string][] = [['all', 'Усі статуси'], ['bought', 'Викуплено'], ['pending', 'У закупівлі']];

interface Props {
  controls: RefObject<HTMLElement | null>;
  filters: Filters;
  setFilters: (filters: Filters) => void;
  view: View;
  setView: (view: View) => void;
  distribution: Distribution;
  counts: Counts;
  resultCount: number;
}

export function CatalogControls({controls, filters, setFilters, view, setView, distribution, counts, resultCount}: Props) {
  const [shareResult, setShareResult] = useState('');
  const [manualLink, setManualLink] = useState('');
  const shareDialog = useRef<HTMLDialogElement>(null);
  const shareInput = useRef<HTMLInputElement>(null);
  const {max, anton, free} = counts;

  useLayoutEffect(() => {
    if (!manualLink || !shareDialog.current) return;
    shareDialog.current.showModal();
    shareInput.current?.select();
  }, [manualLink]);

  async function share() {
    if (!distribution.editable || !distribution.link) return;
    try {
      await navigator.clipboard.writeText(distribution.link);
      setShareResult('Посилання скопійовано');
    } catch {
      setManualLink(distribution.link);
    }
  }

  return (
    <section ref={controls} className="catalog-controls" id="catalog-controls" aria-label="Пошук і фільтри" tabIndex={-1} data-view-mode={view}>
      <div className="toolbar">
        <label className="search">
          <span className="visually-hidden">Пошук за назвою, серією або номером</span>
          <span aria-hidden="true" className="search-mark" />
          <input id="search" type="search" placeholder="Назва, серія або номер карти" value={filters.query}
            onChange={event => setFilters({...filters, query: event.currentTarget.value})} />
        </label>
        <div className="switch" role="group" aria-label="Представлення каталогу">
          {views.map(([key, label]) => <button key={key} type="button" data-view={key} aria-pressed={view === key}
            onClick={() => setView(key)}>{label}</button>)}
        </div>
      </div>
      <div className="owner-bar">
        <div className="owner-switch" role="group" aria-label="Показати карти власника">
          {owners.map(([key, label]) => <button key={key} type="button" data-owner={key} aria-pressed={filters.owner === key}
            disabled={key !== 'all' && !distribution.ready} onClick={() => setFilters({...filters, owner: key})}>
            {label}
            {key !== 'all' && key !== 'assigned' && <span className="filter-count" aria-hidden="true" hidden={!distribution.ready}>{counts[key]}</span>}
          </button>)}
        </div>
        <div className="owner-share">
          <p id="owner-count" hidden={!distribution.ready}>Розподілено {max + anton} із {max + anton + free} карт</p>
          <p id="sync-status" role="status">{distribution.message}</p>
          <button type="button" id="import-owners" hidden={!distribution.editable || !distribution.canImport || !free}
            onClick={() => void distribution.importLocal()}>Перенести розподіл із цього браузера</button>
          <button type="button" id="share-owners" hidden={!distribution.editable || !distribution.link}
            onClick={() => void share()}>Копіювати посилання для редагування</button>
          <span id="share-result" role="status">{shareResult}</span>
        </div>
      </div>
      <div className="filters">
        <div className="filter-options" role="group" aria-label="Статус">
          {statuses.map(([key, label]) => <button key={key} type="button" data-status={key} aria-pressed={filters.status === key}
            onClick={() => setFilters({...filters, status: key})}>{label}</button>)}
        </div>
        <div className="list-options">
          <label className="sort-label visually-hidden" htmlFor="sort">Сортування</label>
          <div className="sort-control">
            <select id="sort" value={filters.sort} onChange={event => setFilters({...filters, sort: event.currentTarget.value as Sort})}>
              <option value="default">Початковий порядок</option>
              <option value="price-high">Сума від більшої</option>
              <option value="price-low">Сума від меншої</option>
              <option value="date-new">Спочатку нові</option>
              <option value="date-old">Спочатку давніші</option>
            </select>
          </div>
        </div>
      </div>
      <div className="results-bar">
        <p id="result-count" role="status">{view === 'binder' ? '' : 'Результатів ' + resultCount}</p>
        <button type="button" id="active-rarity" hidden={!filters.rarity} data-rarity={filters.rarity}
          aria-label={'Прибрати фільтр рідкості ' + rarityLabel(filters.rarity)}
          onClick={() => { setFilters({...filters, rarity: ''}); controls.current?.focus({preventScroll: true}); }}>
          {rarityLabel(filters.rarity)}
        </button>
        <button type="button" id="reset-filters" hidden={(Object.keys(initialFilters) as (keyof Filters)[])
          .every(key => (key === 'query' ? filters.query.trim() : filters[key]) === initialFilters[key])}
          onClick={() => { setFilters(initialFilters); controls.current?.focus({preventScroll: true}); }}>Скинути фільтри</button>
      </div>
      <dialog ref={shareDialog} id="share-dialog" aria-labelledby="share-heading" onClose={() => setManualLink('')}>
        <form method="dialog"><button className="close-photo" aria-label="Закрити посилання">×</button></form>
        <h2 id="share-heading">Посилання на розподіл</h2>
        <input ref={shareInput} id="share-url" type="url" aria-label="Посилання на розподіл" readOnly value={manualLink} />
      </dialog>
    </section>
  );
}
