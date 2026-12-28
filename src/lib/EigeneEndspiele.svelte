<script module lang="ts">
  import { t, i18n } from './i18n.svelte';
  import type { Rang } from './endspielEigene';

  type Zahl = 'ef.g' | 'ef.r' | 'ef.gewinn' | 'ef.remis';
  const mal = (n: number, k: Zahl) => (n === 1 ? t(`${k}1`) : t(k, { n }));
  /** „3 Gewinne, 1 Remis“ oder ausführlich, je nach Schlüsseln */
  export const verpasst = (r: Rang, g: Zahl, h: Zahl) => [r.gewinn ? mal(r.gewinn, g) : '', r.remis ? mal(r.remis, h) : ''].filter(Boolean).join(', ');
  export const kommtVor = (r: Rang) => (r.partien === 1 ? t('ef.partien1') : t('ef.partien', { n: r.partien }));
</script>

<script lang="ts">
  // Wie oft so ein Endspiel in den eigenen Partien vorkam, was es kostete, und die letzten Partien dazu
  import { openInAnalysis } from './analysis';
  import { nachspielen } from './durcharbeiten';

  let { rang }: { rang?: Rang } = $props();
  const datum = (ms: number) => new Date(ms).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE', { day: 'numeric', month: 'numeric', year: '2-digit' });
  const oeffnen = ({ g, ply }: Rang['beispiele'][number]) =>
    openInAnalysis('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', nachspielen(g.moves).uci, ply, `${g.gegner}, ${datum(g.zeit_ms)}`, g.farbe === 'black', {}, g.id);
</script>

{#if rang}
  <p class="eigene">
    {t('ef.bei')} {kommtVor(rang)}{rang.punkte ? ': ' + verpasst(rang, 'ef.gewinn', 'ef.remis') : ''}.
    {#each rang.beispiele.slice(0, 3) as b (b.g.id)}
      <button type="button" class="link" title={t('ef.partieT')} onclick={() => oeffnen(b)}>{b.g.gegner}, {datum(b.g.zeit_ms)}</button>{' '}
    {/each}
  </p>
{/if}

<style>
  .eigene { margin: 8px 0; font-size: 13px; line-height: 1.5; color: var(--muted); }
  .link { border: none; background: none; padding: 0 4px 0 0; font: inherit; color: var(--accent); cursor: pointer; text-decoration: underline; }
</style>
