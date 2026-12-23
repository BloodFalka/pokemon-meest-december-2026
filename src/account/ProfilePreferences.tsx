import { siteName } from '../app/Shell';
import { ThemeModeOptions } from '../app/ThemeModeSwitch';
import { selectTheme, themes, useThemePreferences } from '../app/theme';
import type { Theme } from '../app/theme';
import { publicAsset } from '../data/format';
import { CollectionExport } from './CollectionActions';
import { CurrencyPicker } from './CurrencyPicker';

const emblem = publicAsset('./pokemon-30.svg');
const groups = [{scheme: 'light', label: 'Світла тема'}, {scheme: 'dark', label: 'Темна тема'}] as const;
const themeChoices = Object.keys(themes) as Theme[];

export function ProfilePreferences({loadingAccount = false, showCollectionExport = false}: {
  loadingAccount?: boolean; showCollectionExport?: boolean;
}) {
  const preferences = useThemePreferences();

  return <section className="profile-preferences" aria-label="Налаштування профілю">
    <CurrencyPicker loadingAccount={loadingAccount} />
    {showCollectionExport && <CollectionExport />}
    <div className="profile-theme-header">
      <h2 id="profile-appearance-title">Оформлення</h2>
      <ThemeModeOptions />
    </div>
    <div className="theme-groups">
      {groups.map(({scheme, label}) => <section className="theme-group" key={scheme} aria-labelledby={'theme-' + scheme}>
        <h3 id={'theme-' + scheme}>{label}</h3>
        <div className="theme-options" role="radiogroup" aria-labelledby={'theme-' + scheme}>
          {themeChoices.filter(value => themes[value].scheme === scheme).map(value =>
            <label className="theme-option" key={value}>
              <input className="visually-hidden" type="radio" name={'theme-' + scheme} value={value}
                checked={preferences[scheme] === value} onChange={() => selectTheme(value)} />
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
                <span className="theme-option-caption">
                  <span>{themes[value].label}</span><span className="theme-option-check" aria-hidden="true" />
                </span>
              </span>
            </label>)}
        </div>
      </section>)}
    </div>
  </section>;
}
