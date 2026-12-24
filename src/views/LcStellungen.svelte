<script lang="ts">
  import GrafikTabelle from '../lib/GrafikTabelle.svelte';
  // Reiter „Stellungen“ wie im alten Bericht: wie oft du die Stellungen deines Repertoires erreicht hast.
  import Help from '../lib/Help.svelte';
  import { t, type Key } from '../lib/i18n.svelte';
  import { run } from '../lib/gamesRun.svelte';
  import { imZeitraum } from '../lib/lc';
  import * as R from '../lib/report';

  const games = $derived.by(() => {
    void run.version;
    return run.data ? Object.values(run.data.partien).filter((g) => imZeitraum(g, run.lc.von, run.lc.bis)) : [];
  });
  const data = $derived(run.index ? R.stellungsHaeufigkeit(games, run.index) : []);
  const gesamt = $derived(data.reduce((a, f) => a + f.gesamt, 0));
  const erreicht = $derived(data.reduce((a, f) => a + f.erreicht, 0));
  const stufe = (k: string) => (k === 'nie' ? t('ls.never') : k === '50+' ? t('ls.50') : k);
  const bereich = (k: string) => (k === '21+' ? t('ls.from21') : t('ls.moves', { r: k }));
  const pc = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
</script>

{#if gesamt}<div class="leit"><b>{pc(erreicht, gesamt)} %</b><span>{t('gz.erreicht')}</span></div>{/if}
<h3>{t('ls.title')}<Help text={t('ls.hint')} /></h3>
{#each data as f (f.farbe)}
  <h4>{f.farbe === 'white' ? t('ed.white') : t('ed.black')}</h4>
  <p class="sum">{t('ls.sum', { g: f.gesamt, a: f.alle, p: f.partien, e: f.erreicht, pc: pc(f.erreicht, f.gesamt) })}</p>
  <div class="tabs2">
    <GrafikTabelle id={'ls-stufen-' + f.farbe} spalte={2} prozent>
    {#snippet tabelle()}
    <table>
      <thead><tr><th>{t('ls.reached')}</th><th>{t('ls.positions')}</th><th>{t('ls.share')}</th><th></th></tr></thead>
      <tbody>
        {#each f.stufen as s (s.key)}
          <tr>
            <td>{stufe(s.key)}</td>
            <td>{s.anz}</td>
            <td>{Math.round(s.anteil)} %</td>
            <td><div class="mini" style="width:{Math.round(s.anteil * 2)}px"></div></td>
          </tr>
        {/each}
      </tbody>
    </table>
    {/snippet}
    </GrafikTabelle>
    <GrafikTabelle id={'ls-tiefe-' + f.farbe} spalte={2}>
    {#snippet tabelle()}
    <table>
      <thead><tr><th>{t('ls.depth')}</th><th>{t('ls.positions')}</th><th>{t('ls.min1')}</th><th>{t('ls.min5')}</th></tr></thead>
      <tbody>
        {#each f.tiefe as r (r.key)}
          <tr>
            <td>{bereich(r.key)}</td>
            <td>{r.n}</td>
            <td>{r.ein} <span class="n">({pc(r.ein, r.n)} %)</span></td>
            <td>{r.fuenf} <span class="n">({pc(r.fuenf, r.n)} %)</span></td>
          </tr>
        {/each}
      </tbody>
    </table>
    {/snippet}
    </GrafikTabelle>
  </div>
{/each}

<style>
  h3 {
    font-size: 1rem;
    margin: 0.6rem 0 0.2rem;
  }
  h4 {
    margin: 1rem 0 0.2rem;
    font-size: 0.95rem;
  }
  .sum {
    margin: 0 0 0.5rem;
    opacity: 0.8;
  }
  .tabs2 {
    display: flex;
    gap: 2rem;
    flex-wrap: wrap;
    align-items: flex-start;
  }
  .tabs2 > :global(.gt) {
    flex: 1 1 340px;
    max-width: 560px;
  }
  table {
    border-collapse: collapse;
    font-size: 0.85rem;
    margin: 0.4rem 0;
  }
  th,
  td {
    padding: 3px 10px;
    text-align: right;
    border-bottom: 1px solid var(--line);
  }
  th:first-child,
  td:first-child {
    text-align: left;
  }
  .n {
    color: #999;
    font-size: 0.75rem;
  }
  .mini {
    height: 10px;
    background: #607d8b;
    border-radius: 2px;
  }
</style>
