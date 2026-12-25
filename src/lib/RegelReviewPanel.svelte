<script lang="ts">
  // Analyse › Stockfish: Der Rule-Bot prüft die Hauptlinie und erklärt jeden Zug nach seinen Regeln (Leon 25.12.).
  import { onDestroy } from 'svelte';
  import * as RG from '../../packages/regel-engine/src/index';
  import type { Tab } from './analysis';
  import { i18n, t } from './i18n.svelte';
  import { starte } from './prozesse.svelte';
  import * as RR from './regelReview';

  let { tab, akt, onaendern }: { tab: Tab; akt: number; onaendern: () => void } = $props();

  const gemerkt = Number(localStorage.getItem('rr-stufe'));
  let stufe = $state(RG.STUFEN.some((s) => s.nr === gemerkt) ? gemerkt : RG.PRUEF_STUFE.nr);
  let lauf = $state.raw<{ tab: Tab; aus: boolean } | null>(null);
  let stand = $state({ n: 0, von: 0 });
  onDestroy(() => {
    if (lauf) lauf.aus = true;
  });
  const hatDaten = $derived(Object.keys(tab.regel?.z ?? {}).length > 0);
  const jetzt = $derived(tab.regel?.z[akt]);

  export async function starten() {
    if (lauf) return;
    localStorage.setItem('rr-stufe', String(stufe));
    const tt = tab;
    const l = { tab: tt, aus: false };
    lauf = l;
    const pr = starte(t('rr.titel'), () => (l.aus = true));
    try {
      const fertig = await RR.regelReview(tt, stufe, () => l.aus, (n, von) => {
        stand = { n, von };
        pr.status(`${n}/${von}`);
        onaendern();
      });
      pr.fertig(fertig ? undefined : t('pr.abgebrochen'));
    } catch (e) {
      pr.fehler(e);
    }
    lauf = null;
    onaendern();
  }
  function entfernen() {
    delete tab.regel;
    onaendern();
  }
</script>

<section class="panel">
  <header>
    <h2>{t('rr.titel')}</h2>
    <select class="small" bind:value={stufe} disabled={!!lauf} title={t('rr.stufeT')} aria-label={t('rr.stufeT')}>
      {#each RG.STUFEN as s (s.nr)}<option value={s.nr}>{t('rg.level')} {s.nr} · {RG.stufeName(s.nr, i18n.lang)}</option>{/each}
    </select>
    {#if lauf}
      <span class="muted small">{stand.n}/{stand.von}</span>
      <button type="button" class="small" onclick={() => lauf && (lauf.aus = true)}>{t('rv.stop')}</button>
    {:else}
      <button type="button" class="small primary" disabled={!tab.knoten[0]?.k.length} title={t('rr.startT')} onclick={starten}>{t('rr.start')}</button>
      {#if hatDaten}<button type="button" class="small" title={t('rr.wegT')} aria-label={t('rr.wegT')} onclick={entfernen}>×</button>{/if}
    {/if}
  </header>
  <p class="muted small">{jetzt ? RR.notizText(jetzt, i18n.lang) : t(hatDaten ? 'rr.fertig' : 'rr.leer')}</p>
</section>

<style>
  header {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 15px;
    margin: 0 4px 0 0;
  }
  select {
    max-width: 240px;
    min-width: 0;
  }
  .small {
    font-size: 12px;
  }
  header .small {
    padding: 1px 8px;
  }
</style>
