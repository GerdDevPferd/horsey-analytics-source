import { get, set } from './db';

export type Theme = 'system' | 'light' | 'dark';
export const theme = $state({ value: 'system' as Theme });

const media = matchMedia('(prefers-color-scheme: dark)');

function apply() {
  const dark = theme.value === 'dark' || (theme.value === 'system' && media.matches);
  document.documentElement.classList.toggle('dark', dark);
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
