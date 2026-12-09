<script lang="ts">
  import type { Position } from 'chessops/chess';
  import { makeFen } from 'chessops/fen';
  import { parseUci } from 'chessops/util';
  import type { Move } from 'chessops/types';
  import { explore, explorerFilter, saveExplorerFilter, NeedsLogin, SPEEDS, RATINGS, type ExplorerResult } from './explorer.svelte';
  import { lichess, login } from './lichess.svelte';
  import { t } from './i18n.svelte';

  interface Props {
    pos: Position;
    /** Züge, die schon im Repertoire stehen (SAN ohne +/#), werden markiert. */
    known?: string[];
    onplay?: (m: Move) => void;
  }
  let { pos, known = [], onplay }: Props = $props();

  let result = $state<ExplorerResult | null>(null);
  let error = $state('');
  let needsLogin = $state(false);
  let loading = $state(false);
  let showFilter = $state(false);

  const fen = $derived(makeFen(pos.toSetup()));
  const total = (r: { white: number; draws: number; black: number }) => r.white + r.draws + r.black;
  const pct = (a: number, n: number) => (n ? Math.round((a * 100) / n) : 0);
  const fmt = (n: number) => n.toLocaleString(navigator.language);

  $effect(() => {
    const f = fen;
    // Filter als Abhängigkeit lesen, damit eine Änderung neu lädt
    void explorerFilter.db, explorerFilter.speeds.length, explorerFilter.ratings.length, lichess.token;
    let cancelled = false;
    loading = true;
    error = '';
    needsLogin = false;
    const timer = setTimeout(async () => {
      try {
        const r = await explore(f);
        if (!cancelled) result = r;
      } catch (e) {
        if (cancelled) return;
        result = null;
        if (e instanceof NeedsLogin) needsLogin = true;
        else error = String((e as Error).message ?? e);
      } finally {
        if (!cancelled) loading = false;
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  function toggle<T>(list: T[], v: T): T[] {
    return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  }
  function changed() {
    saveExplorerFilter();
  }
  const strip = (s: string) => s.replace(/[+#!?]/g, '');
</script>

<section class="panel">
  <header>
    <h2>{t('ex.title')}</h2>
    <button class="small" onclick={() => (showFilter = !showFilter)}>{t('ex.filter')} ▾</button>
    {#if loading}<span class="muted">…</span>{/if}
  </header>

  {#if showFilter}
    <div class="filter">
      <div>
        <label><input type="radio" bind:group={explorerFilter.db} value="lichess" onchange={changed} /> Lichess</label>
        <label><input type="radio" bind:group={explorerFilter.db} value="masters" onchange={changed} /> {t('ex.masters')}</label>
      </div>
      {#if explorerFilter.db === 'lichess'}
        <div>
          {#each SPEEDS as s}
            <label><input type="checkbox" checked={explorerFilter.speeds.includes(s)} onchange={() => { explorerFilter.speeds = toggle(explorerFilter.speeds, s); changed(); }} /> {t(`ex.${s}` as never)}</label>
          {/each}
        </div>
        <div>
          {#each RATINGS as r}
            <label><input type="checkbox" checked={explorerFilter.ratings.includes(r)} onchange={() => { explorerFilter.ratings = toggle(explorerFilter.ratings, r); changed(); }} /> {r}</label>
          {/each}
        </div>
      {/if}
    </div>
  {/if}

  {#if needsLogin}
    <p class="muted">{t('ex.login')}</p>
    <button class="primary" onclick={login}>{t('set.login')}</button>
  {:else if error}
    <p class="error">{error}</p>
  {:else if result}
    {#if result.opening}<p class="opening">{result.opening.eco} {result.opening.name}</p>{/if}
    {#if result.moves.length === 0}
      <p class="muted">{t('ex.none')}</p>
    {:else}
      <table>
        <tbody>
          {#each result.moves as m (m.uci)}
            {@const n = total(m)}
            <tr class:known={known.includes(strip(m.san))} onclick={() => onplay?.(parseUci(m.uci)!)}>
              <td class="san">{m.san}</td>
              <td class="num">{pct(n, total(result))}%</td>
              <td class="num">{fmt(n)}</td>
              <td class="bar">
                <div class="wdl" title={`${pct(m.white, n)} / ${pct(m.draws, n)} / ${pct(m.black, n)}`}>
                  <span class="w" style:width="{pct(m.white, n)}%">{pct(m.white, n) >= 12 ? pct(m.white, n) + '%' : ''}</span>
                  <span class="d" style:width="{pct(m.draws, n)}%">{pct(m.draws, n) >= 12 ? pct(m.draws, n) + '%' : ''}</span>
                  <span class="b" style:width="{pct(m.black, n)}%">{pct(m.black, n) >= 12 ? pct(m.black, n) + '%' : ''}</span>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</section>

<style>
  header {
    display: flex;
    gap: 12px;
    align-items: baseline;
  }
  h2 {
    font-size: 15px;
    margin: 0;
  }
  .small {
    padding: 1px 8px;
    font-size: 12px;
  }
  .filter {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 8px 0;
    font-size: 13px;
  }
  .filter label {
    margin-right: 10px;
    white-space: nowrap;
  }
  .opening {
    font-size: 13px;
    color: var(--muted);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    margin-top: 6px;
  }
  tr {
    cursor: pointer;
  }
  tr:hover {
    background: var(--accent-soft);
  }
  tr.known .san {
    font-weight: 700;
    color: var(--accent);
  }
  td {
    padding: 3px 4px;
  }
  .san {
    width: 64px;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    width: 56px;
  }
  .wdl {
    display: flex;
    height: 16px;
    border-radius: 3px;
    overflow: hidden;
    font-size: 10px;
    line-height: 16px;
    border: 1px solid var(--line);
  }
  .wdl span {
    text-align: center;
    overflow: hidden;
  }
  .w {
    background: #fff;
    color: #333;
  }
  .d {
    background: #a0a0a0;
    color: #fff;
  }
  .b {
    background: #333;
    color: #fff;
  }
</style>
