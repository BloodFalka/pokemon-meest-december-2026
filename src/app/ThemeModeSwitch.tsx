import { useEffect, useId, useRef, useState } from 'react';
import { selectThemeMode, useThemePreferences } from './theme';
import type { ThemeMode } from './theme';

const modes = [
  {id: 'light', label: 'Світла'},
  {id: 'dark', label: 'Темна'},
  {id: 'system', label: 'Авто'},
] as const;

function ThemeModeIcon({mode}: {mode: ThemeMode}) {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {mode === 'light' ? <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </> : mode === 'dark'
      ? <path d="M20.7 14.2A8.8 8.8 0 0 1 9.8 3.3a9 9 0 1 0 10.9 10.9Z" />
      : <path d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm4 17h8m-4-4v4" />}
  </svg>;
}

export function ThemeModeOptions({onSelect}: {onSelect?: () => void}) {
  const {mode} = useThemePreferences();
  return <div className="theme-mode-options" role="group" aria-label="Режим оформлення">
    {modes.map(({id, label}) => <button type="button" key={id} aria-pressed={mode === id} title={label} onClick={() => {
      selectThemeMode(id);
      onSelect?.();
    }}>
      <ThemeModeIcon mode={id} /><span>{label}</span>
    </button>)}
  </div>;
}

export function HeaderThemeSwitch() {
  const {mode} = useThemePreferences();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function close() {
    trigger.current?.focus();
    setOpen(false);
  }

  return <>
    <div className="masthead-theme-inline"><ThemeModeOptions /></div>
    <div ref={container} className="masthead-theme-popup" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (!open || event.key !== 'Escape') return;
      event.preventDefault();
      close();
    }}>
      <button ref={trigger} className="theme-mode-trigger" type="button"
        aria-label={'Режим оформлення · ' + modes.find(item => item.id === mode)?.label} aria-expanded={open}
        aria-controls={id} onClick={() => setOpen(value => !value)}>
        <ThemeModeIcon mode={mode} />
      </button>
      <div className="theme-mode-popover" id={id} hidden={!open}><ThemeModeOptions onSelect={close} /></div>
    </div>
  </>;
}
