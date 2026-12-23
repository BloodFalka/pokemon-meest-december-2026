import { count } from './catalog';
import type { NarutoFacet } from './catalog';
import { narutoRarity, rarityPresence } from './rarities';

export function NarutoRarityBadge({code}: {code: string}) {
  const {label, tone} = narutoRarity(code);
  return <span className="naruto-rarity" data-tone={tone} title={label}>{code}</span>;
}

export function NarutoRarities({facets, selected, onSelect, guide, quickFilters = true}: {
  facets: NarutoFacet[]; selected: string; onSelect: (rarity: string) => void; guide?: boolean; quickFilters?: boolean;
}) {
  const ordered = [...facets].sort((a, b) => narutoRarity(b.code).rank - narutoRarity(a.code).rank || a.code.localeCompare(b.code));
  const info = selected ? narutoRarity(selected) : undefined;
  const quickCodes = new Set(['R', 'SR', 'SSR', 'UR', 'AR', 'MR', 'SP', 'SE', selected]);
  const quick = guide && ordered.length > 16 ? ordered.filter(facet => quickCodes.has(facet.code)) : ordered;
  return <div className="naruto-rarities">
    {quickFilters && <div className="naruto-rarity-options" aria-label="Рідкість" role="group">
      <button type="button" aria-pressed={!selected} onClick={() => onSelect('')}>Усі рідкості</button>
      {quick.map(({code, total}) => <button key={code} type="button" data-tone={narutoRarity(code).tone}
        aria-pressed={selected === code} aria-label={code + ', ' + count.format(total)} onClick={() => onSelect(code)}>
        {code} <small>{count.format(total)}</small>
      </button>)}
    </div>}
    {quickFilters && quick.length !== ordered.length && <label className="naruto-all-rarities">
      Усі коди рідкості
      <select value={selected} onChange={event => onSelect(event.currentTarget.value)}>
        <option value="">Усі рідкості</option>
        {ordered.map(({code, total}) => <option value={code} key={code}>{code} · {count.format(total)}</option>)}
      </select>
    </label>}
    {info && <p className="naruto-rarity-detail"><strong>{info.label}.</strong> {info.detail}</p>}
    {guide && <details className="naruto-rarity-guide">
      <summary>Довідник рідкостей · {count.format(facets.length)}</summary>
      <p>Кольори позначають тип карт. Рідкість орієнтовна в межах своєї лінійки й залежить від випуску.</p>
      <dl>
        {ordered.map(({code, total}) => {
          const {label, detail, rank} = narutoRarity(code);
          return <div key={code}>
            <dt><NarutoRarityBadge code={code} /> {label} <small>· {count.format(total)} вар.</small></dt>
            <dd>{rarityPresence(rank)}. {detail}</dd>
          </div>;
        })}
      </dl>
    </details>}
  </div>;
}
