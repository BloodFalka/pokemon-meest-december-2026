import { useEffect, useRef, useState } from 'react';
import { RarityBadge } from '../app/RarityBadge';

export function RarityFilter({options, selected, onChange}: {
  options: [string, number][];
  selected: ReadonlySet<string> | null;
  onChange: (selection: ReadonlySet<string> | null) => void;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    document.addEventListener('pointerdown', event => {
      if (event.target instanceof Node && !details.current?.contains(event.target) && details.current) {
        details.current.open = false;
      }
    }, {signal: controller.signal});
    return () => controller.abort();
  }, [open]);

  return <details ref={details} className="sets-rarity-filter relative z-[4]" onToggle={event => setOpen(event.currentTarget.open)}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return;
      event.preventDefault();
      event.currentTarget.open = false;
      summary.current?.focus();
    }}>
    <summary ref={summary} className="sets-rarity-summary flex cursor-pointer items-center justify-between border border-solid border-line bg-surface text-ink">
      <span>Рідкість</span>
      <span className="sets-rarity-selection">{selected ? `${selected.size} / ${options.length}` : 'Усі'}</span>
    </summary>
    <div className="sets-rarity-popover absolute z-[2] overflow-hidden rounded-[15px] border border-solid border-line bg-surface shadow-panel">
      <div className="sets-rarity-actions flex gap-2 border-0 border-b border-solid border-line">
        <button type="button" onClick={() => onChange(null)}>Обрати всі</button>
        <button type="button" onClick={() => onChange(new Set())}>Очистити</button>
      </div>
      <fieldset className="sets-rarity-options">
        <legend className="visually-hidden">Рідкості карт сету</legend>
        {options.map(([rarity, count]) => <label key={rarity} className="sets-rarity-option">
          <input type="checkbox" checked={!selected || selected.has(rarity)} onChange={event => {
            const next = new Set(selected ?? options.map(([value]) => value));
            if (event.currentTarget.checked) next.add(rarity);
            else next.delete(rarity);
            onChange(next.size === options.length ? null : next);
          }} />
          <RarityBadge rarity={rarity} />
          <span className="sets-rarity-count" aria-label={count + ' карт'}>{count}</span>
        </label>)}
      </fieldset>
    </div>
  </details>;
}
