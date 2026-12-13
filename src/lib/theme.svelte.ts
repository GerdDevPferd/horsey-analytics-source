import { get, set } from './db';

export type Theme = 'system' | 'light' | 'dark';
export const theme = $state({ value: 'system' as Theme });

const media = matchMedia('(prefers-color-scheme: dark)');

function apply() {
  const dark = theme.value === 'dark' || (theme.value === 'system' && media.matches);
  document.documentElement.classList.toggle('dark', dark);
  // Fenster-Kopfzeile (installierte App) in der Hintergrundfarbe
  const farbe = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', farbe || (dark ? '#161616' : '#f7f7f5'));
  merkeDesign();
}

/** Für das Skript in index.html: beim nächsten Start sofort richtig färben. */
export function merkeDesign() {
  const h = document.documentElement;
  try {
    localStorage.setItem('design-cache', JSON.stringify({ dark: h.classList.contains('dark'), schema: h.dataset.schema ?? '', bg: getComputedStyle(h).getPropertyValue('--bg').trim() }));
  } catch {
    /* egal */
  }
}

export async function loadTheme() {
  theme.value = (await get<Theme>('theme')) ?? 'system';
  apply();
  media.addEventListener('change', apply);
}

export async function setTheme(v: Theme) {
  theme.value = v;
  apply();
  await set('theme', v);
}
