<script lang="ts">
  // Eine Zeile in Auswertung › Fehler und › Phasen: wie viele Partien noch ohne Bewertung sind und ob Stockfish sie
  // gerade nach und nach prüft (nachrechnen.svelte.ts)
  import { t } from './i18n.svelte';
  import { istBeispiel } from './beispiel';
  import { run } from './gamesRun.svelte';
  import * as LC from './lc';
  import { nach, nachrechnenSetzen, offenePartien } from './nachrechnen.svelte';
  import { opt } from './options.svelte';

  const offen = $derived.by(() => {
    void run.version;
    void run.lc.konten?.length, run.lc.ratingVon, run.lc.ratingBis;
    return offenePartien(Object.values(run.data?.partien ?? {}), run.lc.von, run.lc.bis);
  });
  const n = $derived(Math.max(0, offen.length - nach.fertig));
  const minuten = $derived((offen.reduce((a, g) => a + LC.plyCount(g), 0) * (n / (offen.length || 1)) * nach.tempo) / 60000);
  const dauer = $derived(minuten < 60 ? t('nr.min', { n: Math.max(1, Math.round(minuten)) }) : t('nr.std', { n: Math.round(minuten / 60) }));
  const text = $derived(!nach.an ? t('nr.aus', { n }) : nach.akku ? t('nr.akku', { n }) : t('nr.an', { n, d: dauer }));
</script>

{#if n && opt.lc_lokale_analyse && !istBeispiel}
  <p class="hinweis stand">
    <span title={t('nr.hilfe')}>{text}</span>
    <button type="button" class="small" onclick={() => nachrechnenSetzen(!nach.an)}>{t(nach.an ? 'nr.anhalten' : 'nr.starten')}</button>
  </p>
{/if}

<style>
  .stand {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 8px 0;
    color: var(--muted);
    font-size: 0.88rem;
  }
</style>
