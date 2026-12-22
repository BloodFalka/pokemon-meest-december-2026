import { useEffect, useState } from 'react';
import { siteName } from '../app/Shell';
import { isTheme, readTheme, saveTheme, themes } from '../app/theme';
import { publicAsset } from '../data/format';
import { CurrencyPicker } from './CurrencyPicker';

const emblem = publicAsset('./pokemon-30.svg');

export function ProfilePreferences() {
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => {
    function restoreSelection(event: PageTransitionEvent) {
      if (event.persisted) setTheme(readTheme());
    }
    window.addEventListener('pageshow', restoreSelection);
    return () => window.removeEventListener('pageshow', restoreSelection);
  }, []);

  return <section className="profile-preferences" aria-label="Налаштування профілю">
    <CurrencyPicker />
    <h2 id="profile-appearance-title">Оформлення</h2>
    <div className="theme-options" role="radiogroup" aria-labelledby="profile-appearance-title">
      {Object.entries(themes).map(([value, label]) => <label className="theme-option" key={value}>
        <input className="visually-hidden" type="radio" name="theme" value={value} checked={theme === value} onChange={() => {
          if (!isTheme(value)) return;
          saveTheme(value);
          setTheme(value);
        }} />
        <span className="theme-option-card">
          <span className="theme-preview" data-theme-preview={value} aria-hidden="true">
            <span className="theme-preview-header"><img src={emblem} alt="" /><span lang="en">{siteName}</span></span>
            <span className="theme-preview-content">
              <span className="theme-preview-hero">
                <strong>Колекція</strong><span className="theme-preview-action">Сети</span>
              </span>
              <span className="theme-preview-tiles"><span /><span /></span>
            </span>
          </span>
          <span className="theme-option-caption"><span>{label}</span><span className="theme-option-check" aria-hidden="true" /></span>
        </span>
      </label>)}
    </div>
  </section>;
}
