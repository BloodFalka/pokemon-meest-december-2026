export const themes = {pikachu: 'Пікачу', umbreon: 'Умбреон'} as const;
export type Theme = keyof typeof themes;

const storageKey = 'pokemon-theme';
const browserColors: Record<Theme, string> = {pikachu: '#fff3bc', umbreon: '#181520'};

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && Object.hasOwn(themes, value);
}

export function readTheme(): Theme {
  try {
    const value = localStorage.getItem(storageKey);
    if (isTheme(value)) return value;
  } catch {
    // Keep the applied theme when storage is blocked.
  }
  const applied = document.documentElement.dataset.theme;
  return isTheme(applied) ? applied : 'umbreon';
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', browserColors[theme]);
}

export function saveTheme(theme: Theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(storageKey, theme);
  } catch {
    // The selected theme still applies for the current page.
  }
}
