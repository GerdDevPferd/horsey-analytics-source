<script lang="ts">
  import { t } from '../lib/i18n.svelte';
  import { run, saveLc } from '../lib/gamesRun.svelte';
  import RankList from '../lib/RankList.svelte';
  import * as R from '../lib/report';
  import { imZeitraum } from '../lib/lc';

  let { tab }: { tab: 'nov' | 'dev' | 'open' } = $props();
  const min = $derived(run.lc.schwelle);
  let fColor = $state<'all' | 'white' | 'black'>('all');
  let sortKey = $state<'n' | 'points' | 'evalRep'>('n');

  const games = $derived.by(() => {
    void run.version;
    return run.data ? Object.values(run.data.partien).filter((g) => (fColor === 'all' || g.farbe === fColor) && imZeitraum(g, run.lc.von, run.lc.bis)) : [];
  });
  const nov = $derived(run.index && tab === 'nov' ? R.novelties(games, run.index) : []);
  const end = $derived(run.index && tab === 'nov' ? R.ends(games, run.index) : []);
  const dev = $derived(tab === 'dev' ? R.deviations(games) : []);
  const open = $derived.by(() => {
    if (tab !== 'open') return [];
    const rows = R.openings(games);
    if (sortKey === 'points') rows.sort((a, b) => b.points - a.points);
    if (sortKey === 'evalRep') rows.sort((a, b) => (b.evalRep ?? -99) - (a.evalRep ?? -99));
    return rows;
  });
  const fmtEval = (v: number | null) => (v === null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2));
</script>

<section class="panel filters">
  <select bind:value={fColor}>
    <option value="all">{t('gm.allColors')}</option>
    <option value="white">♔ {t('ed.white')}</option>
    <option value="black">♚ {t('ed.black')}</option>
  </select>
  {#if tab !== 'open'}
    <label>{t('rp.min')} <input type="number" min="2" max="99" bind:value={run.lc.schwelle} onchange={saveLc} class="num" />×</label>
  {/if}
</section>

{#if tab === 'nov'}
  <section class="panel">
    <h2>{t('rp.novTitle')}</h2>
    <p class="muted">{t('rp.novHint')}</p>
    <RankList groups={nov} {min} kind="nov" />
  </section>
  <section class="panel">
    <h2>{t('rp.endTitle')}</h2>
    <p class="muted">{t('rp.endHint')}</p>
    <RankList groups={end} {min} kind="end" />
  </section>
{:else if tab === 'dev'}
  <section class="panel">
    <h2>{t('rp.devTitle')}</h2>
    <p class="muted">{t('rp.devHint')}</p>
    <RankList groups={dev} {min} kind="dev" />
  </section>
{:else}
  <section class="panel">
    <h2>{t('rp.openTitle')}</h2>
    <p class="muted">{t('rp.openHint')}</p>
    <table>
      <thead>
        <tr>
          <th>{t('rp.opening')}</th>
          <th></th>
          <th class="num"><button class="th" onclick={() => (sortKey = 'n')}>{t('rp.games')}</button></th>
          <th class="num"><button class="th" onclick={() => (sortKey = 'points')}>{t('rp.points')}</button></th>
          <th class="num"><button class="th" onclick={() => (sortKey = 'evalRep')}>{t('rp.evalRep')}</button></th>
        </tr>
      </thead>
      <tbody>
        {#each open as r}
          <tr class:unsure={r.n < 10} title={r.n < 10 ? t('rp.unsure', { n: r.n }) : ''}>
            <td>{r.name}</td>
            <td>{r.farbe === 'white' ? '♔' : '♚'}</td>
            <td class="num">{r.n}</td>
            <td class="num">{r.points} %</td>
            <td class="num" title={r.evalN ? t('rp.evalN', { n: r.evalN }) : ''}>{fmtEval(r.evalRep)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>
{/if}

<style>
  .filters {
    display: flex;
    gap: 12px;
    align-items: center;
  }
  select {
    font: inherit;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--text);
    padding: 4px 6px;
  }
  .num {
    width: 64px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  input.num {
    margin: 0 4px;
  }
  h2 {
    font-size: 15px;
    margin: 0 0 4px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    margin-top: 8px;
  }
  th {
    text-align: left;
    color: var(--muted);
    font-weight: 500;
    border-bottom: 1px solid var(--line);
    padding: 4px 6px;
  }
  td {
    padding: 4px 6px;
    border-bottom: 1px solid var(--line);
  }
  .th {
    border: none;
    background: none;
    padding: 0;
    color: inherit;
  }
  tr.unsure td {
    color: var(--muted);
  }
</style>
