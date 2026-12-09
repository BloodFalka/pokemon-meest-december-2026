export const themes = {pikachu: 'Пікачу', umbreon: 'Умбреон'} as const;
export type Theme = keyof typeof themes;

const storageKey = 'pokemon-theme';

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && Object.hasOwn(themes, value);
}

export function readTheme(): Theme {
  try {
    const value = localStorage.getItem(storageKey);
    if (isTheme(value)) return value;
  } catch {
    // The default theme also works when storage is blocked.
  }
  return 'pikachu';
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

export function saveTheme(theme: Theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(storageKey, theme);
  } catch {
    // The selected theme still applies for the current page.
  }
}
