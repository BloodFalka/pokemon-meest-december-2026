import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { accountLink } from '../account/navigation';
import { useAccount } from '../account/store';
import { Placeholder } from '../app/Placeholder';
import { RarityBadge, rarityLabel } from '../app/RarityBadge';
import { languageLabels } from '../sets/models';
import type { SetScope } from '../sets/models';
import { activeCardFilterCount, cardCountQuery, collectionScopeLabels, emptyCardFilters, parseCardPrice, priceMarketLabels } from './catalog';
import type { CardCriteria, CardFacets, CardFilterCounts, CardFilters, PriceBounds, PriceMarket } from './catalog';
import { useCardFilterCounts } from './useCardFilterCounts';

const desktopBreakpoint = '(min-width: 960px)';
const collapsedRarityCount = 7;
const formatNumber = new Intl.NumberFormat('uk-UA', {maximumFractionDigits: 2});

function FilterIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round">
    <path d="M3 6h18M3 12h18M3 18h18M8 3.5v5m8 1v5m-7 1v5" />
  </svg>;
}

interface PriceDraft {
  market: PriceMarket;
  min: string;
  max: string;
}

const makePriceDraft = ({market, minPrice, maxPrice}: CardFilters): PriceDraft => ({
  market, min: minPrice?.toString() ?? '', max: maxPrice?.toString() ?? '',
});

function PriceFields({draft, change, bounds, error}: {
  draft: PriceDraft;
  change: (value: PriceDraft) => void;
  bounds: PriceBounds | null | undefined;
  error: string;
}) {
  const messageId = useId();
  const low = bounds ? Math.floor(bounds.min) : 0;
  const high = bounds ? Math.ceil(bounds.max) : 0;
  const step = high - low <= 15 ? 0.01 : 1;
  const currentMin = parseCardPrice(draft.min);
  const currentMax = parseCardPrice(draft.max);
  const from = Math.min(high, Math.max(low, currentMin !== undefined && Number.isFinite(currentMin) ? currentMin : low));
  const to = Math.max(from, Math.min(high, currentMax !== undefined && Number.isFinite(currentMax) ? currentMax : high));
  const percent = (amount: number) => (amount - low) * 100 / (high - low);
  const currency = draft.market.toUpperCase();

  return <fieldset className="card-filter-section">
    <legend>Ціна</legend>
    <label className="sets-select card-filter-market">
      <span className="visually-hidden">Маркетплейс для ціни</span>
      <select aria-label="Маркетплейс для ціни" value={draft.market} onChange={event => {
        change({market: event.currentTarget.value as PriceMarket, min: '', max: ''});
      }}>
        {Object.entries(priceMarketLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <div className="card-price-inputs">
      <label><span>Від</span><input type="text" inputMode="decimal" maxLength={13} value={draft.min}
        aria-invalid={Boolean(error)} aria-describedby={error ? messageId : undefined}
        placeholder={bounds ? formatNumber.format(bounds.min) : '0'} onChange={event => change({...draft, min: event.currentTarget.value})} /></label>
      <label><span>До</span><input type="text" inputMode="decimal" maxLength={13} value={draft.max}
        aria-invalid={Boolean(error)} aria-describedby={error ? messageId : undefined}
        placeholder={bounds ? formatNumber.format(bounds.max) : 'Будь-яка'} onChange={event => change({...draft, max: event.currentTarget.value})} /></label>
    </div>
    {high > low && <div className="card-price-slider">
      <div className="card-price-rail" style={{'--price-from': percent(from) + '%', '--price-to': percent(to) + '%'} as CSSProperties}>
        <input type="range" aria-label="Мінімальна ціна" aria-valuetext={formatNumber.format(from) + ' ' + currency}
          min={low} max={high} step={step} value={from} style={{zIndex: from === to && from > low ? 2 : undefined}}
          onChange={event => change({...draft, min: String(Math.min(Number(event.currentTarget.value), to))})} />
        <input type="range" aria-label="Максимальна ціна" aria-valuetext={formatNumber.format(to) + ' ' + currency}
          min={low} max={high} step={step} value={to}
          onChange={event => change({...draft, max: String(Math.max(Number(event.currentTarget.value), from))})} />
      </div>
      <div className="card-price-ends" aria-hidden="true"><span>{formatNumber.format(low)} {currency}</span>
        <span>{formatNumber.format(high)} {currency}</span></div>
    </div>}
    {bounds === null && <p className="card-filter-note">Для цієї добірки немає цін у {currency}.</p>}
    {error && <p id={messageId} className="card-filter-error" role="status">{error}</p>}
  </fieldset>;
}

interface FilterProps {
  filters: CardCriteria;
  facets?: CardFacets;
  onApply: (filters: CardFilters) => void;
  scope?: 'collection' | 'favorites';
  actions?: ReactNode;
  catalog?: {
    counts?: CardFilterCounts;
    countsLoading: boolean;
    countQuery: string;
    countMembership: string;
    accountId?: string;
  };
}

function FilterCount({id, count}: {id: string; count?: number}) {
  return <span id={id} className="sets-scope-count" aria-hidden="true">{count === undefined ? <Placeholder /> : formatNumber.format(count)}</span>;
}

function FilterForm({filters, facets, onApply, catalog, scope, actions, mobile = false}:
  FilterProps & {mobile?: boolean}) {
  const {status: accountStatus} = useAccount();
  const signedIn = accountStatus === 'ready';
  const scopeName = useId();
  const [collection, setCollection] = useState(filters.collection);
  const [favoritesOnly, setFavoritesOnly] = useState(filters.favoritesOnly);
  const [language, setLanguage] = useState(filters.language);
  const [rarities, setRarities] = useState(filters.rarities);
  const [price, setPrice] = useState(() => makePriceDraft(filters));
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { setCollection(filters.collection); }, [filters.collection]);
  useEffect(() => { setFavoritesOnly(filters.favoritesOnly); }, [filters.favoritesOnly]);
  useEffect(() => { setLanguage(filters.language); }, [filters.language]);
  useEffect(() => { setRarities(filters.rarities); }, [filters.rarities]);
  const {market, minPrice, maxPrice} = filters;
  useEffect(() => {
    setPrice({market, min: minPrice?.toString() ?? '', max: maxPrice?.toString() ?? ''});
  }, [market, minPrice, maxPrice]);

  const from = parseCardPrice(price.min);
  const to = parseCardPrice(price.max);
  const invalidPrice = Number.isNaN(from) || Number.isNaN(to);
  const error = invalidPrice ? 'Введи ціну числом.' : from !== undefined && to !== undefined && from > to
    ? 'Ціна «Від» має бути не більшою за ціну «До».' : '';
  const draft = {collection, favoritesOnly, language, rarities, market: price.market, minPrice: from, maxPrice: to};
  const draftQuery = catalog && mobile && !error ? cardCountQuery(draft, filters.query, signedIn) : undefined;
  const draftRequest = draftQuery !== catalog?.countQuery ? draftQuery : undefined;
  const draftCounts = useCardFilterCounts(draftRequest, catalog?.accountId, catalog?.countMembership ?? '', 220);
  const displayedCounts = draftRequest ? draftCounts.counts : catalog?.counts;
  const countsLoading = draftRequest ? draftCounts.loading : catalog?.countsLoading;
  const personalCountsLoading = accountStatus === 'loading' || (signedIn && countsLoading);
  const favoriteCount = displayedCounts?.favorites;
  const favoriteCountId = scopeName + '-favorites';
  const active = activeCardFilterCount(draft);
  const options = useMemo(() => {
    const choices = new Map(facets?.rarities.map(entry => [entry.value, entry.count]));
    for (const value of rarities) if (!choices.has(value)) choices.set(value, 0);
    return [...choices].sort(([a, first], [b, second]) => second - first || rarityLabel(a).localeCompare(rarityLabel(b), 'uk'));
  }, [facets, rarities]);
  const collapsed = options.filter(([value], index) => index < collapsedRarityCount || rarities.includes(value));
  const visible = expanded ? options : collapsed;

  function choosePersonal(scope: SetScope, favorite: boolean) {
    setCollection(scope);
    setFavoritesOnly(favorite);
    if (!mobile) onApply({...filters, collection: scope, favoritesOnly: favorite});
  }

  function chooseLanguage(value: CardFilters['language']) {
    setLanguage(value);
    if (!mobile) onApply({...filters, language: value});
  }

  function chooseRarities(values: string[]) {
    setRarities(values);
    if (!mobile) onApply({...filters, rarities: values});
  }

  function reset() {
    setCollection('all');
    setFavoritesOnly(false);
    setLanguage('');
    setRarities([]);
    setPrice(makePriceDraft(emptyCardFilters));
    if (!mobile) onApply(emptyCardFilters);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!error) onApply(draft);
  }

  return <>
    <form className={mobile ? 'card-filter-form card-filter-form-mobile' : 'card-filter-form'} onSubmit={submit}>
      <div className="card-filter-fields">
        <fieldset className="card-filter-section">
          <legend>Колекція</legend>
          {scope !== 'collection' && <div className="card-filter-collection">
            {(Object.entries(collectionScopeLabels) as [SetScope, string][]).map(([value, label]) => {
              const count = displayedCounts?.[value];
              const countId = scopeName + '-' + value;
              return <label className="card-filter-choice" key={value}>
                <input type="radio" name={scopeName} checked={collection === value}
                  disabled={!signedIn && value !== 'all'} onChange={() => choosePersonal(value, favoritesOnly)}
                  aria-describedby={count === undefined ? undefined : countId} />
                <span>{label}</span>
                {(count !== undefined || (value === 'all' ? countsLoading : personalCountsLoading)) &&
                  <FilterCount id={countId} count={count} />}
              </label>;
            })}
          </div>}
          {scope !== 'favorites' && <label className="card-filter-choice card-filter-favorite">
            <input type="checkbox" checked={favoritesOnly} disabled={!signedIn && !favoritesOnly}
              onChange={event => choosePersonal(collection, event.currentTarget.checked)}
              aria-describedby={favoriteCount === undefined ? undefined : favoriteCountId} />
            <span>Тільки обране</span>
            {(favoriteCount !== undefined || personalCountsLoading) && <FilterCount id={favoriteCountId} count={favoriteCount} />}
          </label>}
          {catalog && accountStatus === 'guest' && <p className="card-filter-note"><a href={accountLink()}>Увійти для особистих фільтрів</a></p>}
        </fieldset>
        <fieldset className="card-filter-section">
          <legend>Мова</legend>
          <div className="sets-select">
            <select aria-label="Мова карт" value={language} onChange={event => chooseLanguage(event.currentTarget.value as CardFilters['language'])}>
              <option value="">Усі мови</option>
              {Object.entries(languageLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        </fieldset>
        <fieldset className="card-filter-section">
          <legend>Рідкість</legend>
          {rarities.length > 0 && <button type="button" className="card-filter-clear" onClick={() => chooseRarities([])}>Усі рідкості</button>}
          {visible.length ? <div className="card-filter-rarities">
            {visible.map(([value, count]) => {
              const checked = rarities.includes(value);
              return <label key={value} className="card-filter-rarity" data-selected={checked}>
                <input type="checkbox" checked={checked} aria-label={rarityLabel(value)} onChange={() => {
                  chooseRarities(checked ? rarities.filter(item => item !== value) : [...rarities, value]);
                }} />
                <RarityBadge rarity={value} />
                <span className="card-filter-count" title={formatNumber.format(count) + ' карт'}>{formatNumber.format(count)}</span>
              </label>;
            })}
          </div> : <p className="card-filter-note">{facets ? 'Рідкостей для цього запиту немає.' : 'Завантажую рідкості…'}</p>}
          {options.length > collapsed.length &&
            <button type="button" className="card-filter-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Згорнути' : 'Ще рідкості (' + (options.length - collapsed.length) + ')'}
            </button>}
        </fieldset>
        <PriceFields draft={price} change={setPrice} bounds={facets?.price[price.market]} error={error} />
      </div>
      <footer className="card-filter-actions">
        <button type="submit" className="card-filter-apply" disabled={Boolean(error)}>{mobile ? 'Показати карти' : 'Застосувати'}</button>
        <button type="button" className="card-filter-reset" disabled={!active && price.market === emptyCardFilters.market}
          onClick={reset}>Скинути все</button>
      </footer>
    </form>
    {!mobile && actions && <div className="card-filter-wishlist">{actions}</div>}
  </>;
}

export function DesktopCardFilters(props: FilterProps) {
  return <aside className="card-filter-sidebar" aria-label="Фільтри карт">
    <h2><FilterIcon />Фільтри</h2>
    <FilterForm {...props} />
  </aside>;
}

export function MobileCardFilters({placeTrigger, ...props}: FilterProps & {placeTrigger?: (trigger: ReactNode) => ReactNode}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const count = activeCardFilterCount(props.filters);

  useEffect(() => {
    if (props.scope) return;
    const query = window.matchMedia(desktopBreakpoint);
    const layoutChanged = () => { if (query.matches) dialog.current?.close(); };
    query.addEventListener('change', layoutChanged);
    return () => query.removeEventListener('change', layoutChanged);
  }, [props.scope]);

  function show() {
    dialog.current?.showModal();
    setOpen(true);
  }

  const trigger = <button type="button" className="card-filter-trigger" data-inline={Boolean(props.scope) || undefined} aria-haspopup="dialog"
    aria-expanded={open} aria-label={count ? 'Фільтри карт · ' + count : 'Фільтри карт'} onClick={show}>
    <FilterIcon />{props.scope && 'Фільтри'}{count > 0 && <span aria-hidden="true">{count}</span>}
  </button>;

  return <>
    {placeTrigger ? placeTrigger(trigger) : trigger}
    <dialog ref={dialog} className="card-filter-drawer" aria-labelledby={title} onClose={event => { if (event.target === event.currentTarget) setOpen(false); }}
      onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}>
      <div className="card-filter-sheet">
        <header className="card-filter-sheet-header">
          <h2 id={title}><FilterIcon />Фільтри</h2>
          <div className="card-filter-sheet-tools">
            {props.actions}
            <button type="button" className="card-filter-close" autoFocus aria-label="Закрити фільтри" onClick={() => dialog.current?.close()}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        </header>
        {open && <FilterForm {...props} mobile onApply={filters => {
          props.onApply(filters);
          dialog.current?.close();
        }} />}
      </div>
    </dialog>
  </>;
}
