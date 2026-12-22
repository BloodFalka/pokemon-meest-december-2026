import { useSyncExternalStore } from 'react';

export const themes = {
  pikachu: {label: 'Пікачу', scheme: 'light', color: '#fff3bc'},
  'standard-light': {label: 'Стандартна', scheme: 'light', color: '#f4f5f7'},
  umbreon: {label: 'Умбреон', scheme: 'dark', color: '#181520'},
  'standard-dark': {label: 'Стандартна', scheme: 'dark', color: '#14161a'},
} as const;

export type Theme = keyof typeof themes;
type Scheme = 'light' | 'dark';
export type ThemeMode = Scheme | 'system';
interface ThemePreferences {
  mode: ThemeMode;
  light: Theme;
  dark: Theme;
}

const storageKey = 'pokemon-theme-preferences';
const previousKey = 'pokemon-theme';
const darkMode = matchMedia('(prefers-color-scheme: dark)');
const defaults: ThemePreferences = {mode: 'dark', light: 'pikachu', dark: 'umbreon'};
const listeners = new Set<() => void>();

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && Object.hasOwn(themes, value);
}

function readPreferences(): ThemePreferences {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Partial<ThemePreferences> | null;
    if (stored) {
      return {
        mode: stored.mode === 'light' || stored.mode === 'system' ? stored.mode : 'dark',
        light: isTheme(stored.light) && themes[stored.light].scheme === 'light' ? stored.light : defaults.light,
        dark: isTheme(stored.dark) && themes[stored.dark].scheme === 'dark' ? stored.dark : defaults.dark,
      };
    }
    if (localStorage.getItem(previousKey) === 'pikachu') return {...defaults, mode: 'light'};
  } catch {
    // Keep the applied preferences when browser storage is unavailable.
    return preferences ?? defaults;
  }
  return defaults;
}

let preferences = defaults;
preferences = readPreferences();

function applyTheme() {
  const scheme = preferences.mode === 'system' ? (darkMode.matches ? 'dark' : 'light') : preferences.mode;
  const theme = preferences[scheme];
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themes[theme].color);
}

function update(next: ThemePreferences) {
  preferences = next;
  applyTheme();
  for (const listener of listeners) listener();
}

function save(next: ThemePreferences) {
  update(next);
  try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch {
    // The current page still uses the selected themes.
  }
}

export function startTheme() {
  applyTheme();
  darkMode.addEventListener('change', applyTheme);
  window.addEventListener('pageshow', event => {
    if (event.persisted) update(readPreferences());
  });
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) update(readPreferences());
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useThemePreferences() {
  return useSyncExternalStore(subscribe, () => preferences);
}

export function selectThemeMode(mode: ThemeMode) {
  save({...preferences, mode});
}

export function selectTheme(theme: Theme) {
  save({...preferences, [themes[theme].scheme]: theme});
}
