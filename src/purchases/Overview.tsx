import { cardCount, currency } from '../data/format';
import { isPending, summarizeRarities } from './catalog';
import type { VisibleLot } from './catalog';

const rarityTitles = new Map([
  ['C', 'Common'], ['U', 'Uncommon'], ['R', 'Rare'], ['RR', 'Double Rare'], ['AR', 'Art Rare'],
  ['CHR', 'Character Rare'], ['SR', 'Super Rare'], ['SAR', 'Special Art Rare'],
]);
const regularRarities = new Set(['C', 'U', 'R']);
export const rarityLabel = (rarity: string) => regularRarities.has(rarity) ? rarityTitles.get(rarity) : rarity;

export function RarityBadge({rarity}: {rarity: string}) {
  return <span className="rarity-badge" data-rarity={rarity} title={regularRarities.has(rarity) ? undefined : rarityTitles.get(rarity)}>
    {rarityLabel(rarity)}
  </span>;
}

const featured = ['AR', 'SAR', 'SR', 'CHR', 'RR', 'Промо'];

export function Overview({lots, rarity, onRarity}: {
  lots: Map<string, VisibleLot>; rarity: string; onRarity: (rarity: string) => void;
}) {
  const all = [...lots.values()];
  const totals = [
    { id: 'bought', label: 'Викуплено', rows: all.filter(lot => !isPending(lot)) },
    { id: 'pending', label: 'У закупівлі', rows: all.filter(isPending) },
    { id: 'combined', label: 'Разом за заявками', rows: all },
  ];
  const rarities = summarizeRarities(all);
  const totalFor = (key: string) => (rarities.get(key)?.bought ?? 0) + (rarities.get(key)?.pending ?? 0);
  const max = Math.max(...[...rarities.keys()].map(totalFor), 1);
  const other = [...rarities.keys()].filter(key => !featured.includes(key)).sort((a, b) => totalFor(b) - totalFor(a));

  function renderTiles(keys: string[]) {
    return keys.map(key => {
      const {bought, pending} = rarities.get(key) ?? {bought: 0, pending: 0};
      return <li key={key} className="rarity-tile" data-rarity={key}>
        <button type="button" className="rarity-trigger" aria-pressed={rarity === key} onClick={() => onRarity(key)}>
          <span className="rarity-title"><RarityBadge rarity={key} /><strong className="rarity-total">{bought + pending}</strong></span>
          <span className="rarity-bar" aria-hidden="true">
            {bought > 0 && <span className="rarity-bought" style={{width: 100 * bought / max + '%'}} />}
            {pending > 0 && <span className="rarity-pending" style={{width: 100 * pending / max + '%'}} />}
          </span>
          <span className="rarity-split">
            {bought > 0 && <span>{bought} викуплено</span>}
            {pending > 0 && <span className="rarity-pending-text">{pending} у закупівлі</span>}
          </span>
        </button>
      </li>;
    });
  }

  return (
    <>
      <section className="intro" aria-labelledby="heading">
        <div>
          <p className="overline">Грудень 2026</p>
          <h1 id="heading">Покупки карт</h1>
          <p className="as-of">За даними Meest на 9 грудня 2026 року</p>
        </div>
        <dl className="totals">
          {totals.map(({id, label, rows}) => <div key={id} className={id === 'bought' ? undefined : id + '-total'}>
            <dt>{label}</dt>
            <dd id={id + '-total'}>{currency.format(rows.reduce((sum, row) => sum + row.amount, 0))}</dd>
            <span id={id + '-cards'}>{cardCount(rows.reduce((sum, row) => sum + row.quantity, 0))}</span>
          </div>)}
        </dl>
      </section>
      <section className="rarity-panel" aria-labelledby="rarity-heading">
        <div className="rarity-header">
          <h2 id="rarity-heading">Карти за рідкістю</h2>
          <div className="rarity-legend">
            <span><i className="rarity-bought" aria-hidden="true" /> Викуплено</span>
            <span><i className="rarity-pending" aria-hidden="true" /> У закупівлі</span>
          </div>
        </div>
        <ul id="rarity-grid" className="rarity-grid" aria-label="Основні рідкості">{renderTiles(featured)}</ul>
        <details className="rarity-other">
          <summary>Інші рідкості й типи карт</summary>
          <ul id="rarity-other" className="rarity-grid">{renderTiles(other)}</ul>
        </details>
      </section>
    </>
  );
}
