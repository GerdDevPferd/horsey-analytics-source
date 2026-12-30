<script lang="ts">
  // Eine Zeile unter der Hauptaussage eines Berichts (Leon 30.12.): Zählt er weniger Partien, als die Filter übrig
  // lassen, stehen hier die Zahl und der Grund. Zählt er alle, steht nichts da.
  import { t } from './i18n.svelte';
  import { tsd } from './lc';

  type Grund = 'ps.ohneBew' | 'ps.bewertung' | 'ps.rep' | 'ps.wahl' | 'ps.tempo' | 'ps.uhr' | 'ps.ergebnis';
  let { n, gesamt, fehlt }: { n: number; gesamt: number; fehlt: [Grund, number][] } = $props();
  const x = $derived(fehlt.filter(([, k]) => k > 0).map(([g, k]) => t(g, { n: tsd(k) })).join(', '));
</script>

{#if n < gesamt && x}<p class="partien-stand">{t('ps.von', { n: tsd(n), m: tsd(gesamt), x })}</p>{/if}

<style>
  .partien-stand {
    margin: 0 0 8px;
    color: var(--muted);
    font-size: 0.88rem;
  }
</style>
