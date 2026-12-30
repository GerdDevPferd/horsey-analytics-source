// Wann eine falsch gelöste Aufgabe wiederkommt, nach Optionen › Trainer „Falsch gespielt: wieder nach“
import { t } from './i18n.svelte';
import { trSettings } from './trainerSettings.svelte';

export function wiederText(): string {
  const m = trSettings.fehlerMin ?? 1;
  return m < 60 ? t('tr.inMin', { n: m }) : m < 1440 ? t('tr.inStd', { n: m / 60 }) : t('tr.inMorgen');
}
