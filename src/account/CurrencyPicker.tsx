import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import usFlag from 'flag-icons/flags/4x3/us.svg?url';
import jpFlag from 'flag-icons/flags/4x3/jp.svg?url';
import euFlag from 'flag-icons/flags/4x3/eu.svg?url';
import uaFlag from 'flag-icons/flags/4x3/ua.svg?url';
import { usePrices } from '../app/currency';
import { Placeholder } from '../app/Placeholder';
import { currencies } from '../app/currencyPreference';
import type { Currency } from '../app/currencyPreference';

const choices = {
  USD: {name: 'Долар США', flag: usFlag},
  JPY: {name: 'Японська єна', flag: jpFlag},
  EUR: {name: 'Євро', flag: euFlag},
  UAH: {name: 'Гривня', flag: uaFlag},
};

function CurrencyLabel({code}: {code: Currency}) {
  const {name, flag} = choices[code];
  return <>
    <img className="currency-flag" src={flag} width="24" height="18" alt="" />
    <span className="currency-name">{name}</span>
    <span className="currency-code">{code}</span>
  </>;
}

export function CurrencyPicker({loadingAccount = false}: {loadingAccount?: boolean}) {
  const {currency, selectCurrency, currencySaving, rateDay, ratesUnavailable} = usePrices();
  const unavailable = loadingAccount || currencySaving;
  const rateHint = rateDay ? 'Курс НБУ на ' + rateDay.split('-').reverse().join('.')
    : ratesUnavailable ? 'Курс НБУ недоступний' : undefined;
  const id = useId();
  const picker = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const open = highlighted !== null;
  const current = currencies.indexOf(currency);

  useLayoutEffect(() => {
    if (!open) return;
    function fitMenu() {
      if (!picker.current || !menu.current) return;
      const {top, bottom} = picker.current.getBoundingClientRect();
      const roomBelow = window.innerHeight - bottom;
      menu.current.toggleAttribute('data-open-up', roomBelow < menu.current.offsetHeight + 12 && top > roomBelow);
    }
    fitMenu();
    window.addEventListener('resize', fitMenu);
    return () => window.removeEventListener('resize', fitMenu);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setHighlighted(null);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function choose(code: Currency) {
    setHighlighted(null);
    if (unavailable) return;
    setFailed(false);
    void selectCurrency(code).catch(() => setFailed(true));
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    if (unavailable) return;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        const offset = event.key === 'ArrowDown' ? 1 : -1;
        setHighlighted(index => index === null ? current : Math.max(0, Math.min(currencies.length - 1, index + offset)));
        break;
      }
      case 'Home':
        setHighlighted(0);
        break;
      case 'End':
        setHighlighted(currencies.length - 1);
        break;
      case 'Escape':
        if (!open) return;
        setHighlighted(null);
        event.stopPropagation();
        break;
      case 'Enter':
      case ' ':
        if (highlighted === null) return;
        choose(currencies[highlighted]);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  return <div className="profile-currency">
    <div>
      <h2 id={id + '-label'}>Валюта цін</h2>
      {(rateHint || currencySaving) && <p id={id + '-rate'} className="currency-rate" role="status">
        {currencySaving ? 'Зберігаю валюту…' : rateHint}
      </p>}
      {failed && <p className="currency-rate currency-error" role="alert">Не вдалося зберегти валюту. Спробуй ще раз.</p>}
    </div>
    <div ref={picker} className="currency-picker" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setHighlighted(null);
    }}>
      <button className="currency-trigger" type="button" role="combobox" aria-expanded={open}
        aria-labelledby={id + '-label ' + id + '-value'} aria-describedby={rateHint || currencySaving ? id + '-rate' : undefined}
        aria-disabled={unavailable || undefined} aria-busy={loadingAccount || undefined}
        aria-controls={id + '-options'} aria-activedescendant={open ? id + '-' + currencies[highlighted] : undefined}
        onClick={() => { if (!unavailable) setHighlighted(open ? null : current); }} onKeyDown={navigate}>
        <span id={id + '-value'} className="currency-label">{loadingAccount ? <>
          <Placeholder className="currency-flag-placeholder" /><Placeholder className="currency-name-placeholder" /><Placeholder />
        </> : <CurrencyLabel code={currency} />}</span>
        <svg className="currency-chevron" viewBox="0 0 16 16" width="16" height="16" fill="none"
          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      <ul ref={menu} id={id + '-options'} className="currency-options" role="listbox" aria-labelledby={id + '-label'} hidden={!open}
        onMouseDown={event => event.preventDefault()}>
        {currencies.map((code, index) => <li key={code} id={id + '-' + code} className="currency-option"
          role="option" aria-selected={currency === code} data-highlighted={highlighted === index || undefined}
          onPointerMove={() => setHighlighted(index)} onClick={() => choose(code)}>
          <span className="currency-label"><CurrencyLabel code={code} /></span>
          <svg className="currency-check" viewBox="0 0 16 16" width="16" height="16" fill="none"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3.5 8 3 3 6-6" />
          </svg>
        </li>)}
      </ul>
    </div>
  </div>;
}
