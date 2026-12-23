import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export function CardFilterIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round">
    <path d="M3 6h18M3 12h18M3 18h18M8 3.5v5m8 1v5m-7 1v5" />
  </svg>;
}

export function CardFilterDrawer({count, inline = false, actions, placeTrigger, children}: {
  count: number; inline?: boolean; actions?: ReactNode;
  placeTrigger?: (trigger: ReactNode) => ReactNode; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const close = () => dialog.current?.close();

  useEffect(() => {
    if (inline) return;
    const query = window.matchMedia('(min-width: 960px)');
    const layoutChanged = () => { if (query.matches) dialog.current?.close(); };
    query.addEventListener('change', layoutChanged);
    return () => query.removeEventListener('change', layoutChanged);
  }, [inline]);

  const trigger = <button type="button" className="card-filter-trigger" data-inline={inline || undefined}
    aria-haspopup="dialog" aria-expanded={open} aria-label={count ? 'Фільтри карт · ' + count : 'Фільтри карт'}
    onClick={() => {dialog.current?.showModal(); setOpen(true);}}>
    <CardFilterIcon />{inline && 'Фільтри'}{count > 0 && <span aria-hidden="true">{count}</span>}
  </button>;

  return <>
    {placeTrigger ? placeTrigger(trigger) : trigger}
    <dialog ref={dialog} className="card-filter-drawer" aria-labelledby={title}
      onClose={event => { if (event.target === event.currentTarget) setOpen(false); }}
      onClick={event => { if (event.target === dialog.current) close(); }}>
      <div className="card-filter-sheet">
        <header className="card-filter-sheet-header">
          <h2 id={title}><CardFilterIcon />Фільтри</h2>
          <div className="card-filter-sheet-tools">
            {actions}
            <button type="button" className="card-filter-close" autoFocus aria-label="Закрити фільтри" onClick={close}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        </header>
        {open && children(close)}
      </div>
    </dialog>
  </>;
}
