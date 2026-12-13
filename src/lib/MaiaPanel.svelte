<script lang="ts">
  // Analysebrett › Maia 3: welche Züge Menschen der gewählten Spielstärke hier spielen (lib/maia.ts)
  import type { Position } from 'chessops/chess';
  import type { Move } from 'chessops/types';
  import { makeSan } from 'chessops/san';
  import { makeFen } from 'chessops/fen';
  import * as M from './maia';
  import { t, zeigeSan } from './i18n.svelte';

  interface Props {
    pos: Position;
    onplay?: (m: Move) => void;
    onhover?: (u: string | null) => void;
  }
  let { pos, onplay, onhover }: Props = $props();

  const gespeichert = (() => {
    try {
      return JSON.parse(localStorage.getItem('an-maia') ?? '{}');
    } catch {
      return {};
    }
  })();
  let an = $state<boolean>(gespeichert.an ?? false);
  let elo = $state<number>(gespeichert.elo ?? 1500);
  let laden = $state(0);
  let fehler = $state('');
  let erg = $state<M.MaiaErgebnis | null>(null);
  let ergFen = $state('');
  const fen = $derived(makeFen(pos.toSetup()));
  const ELOS = Array.from({ length: 19 }, (_, i) => 800 + i * 100);

  $effect(() => {
    try {
      localStorage.setItem('an-maia', JSON.stringify({ an, elo }));
    } catch { /* egal */ }
  });

  $effect(() => {
    if (!an) return;
    const p = pos;
    const f = fen;
    const e = elo;
    let weg = false;
    fehler = '';
    (async () => {
      try {
        await M.laden((x) => (laden = x));
        laden = 1;
        const r = await M.vorhersage(p, e);
        if (!weg) [erg, ergFen] = [r, f];
      } catch (err) {
        if (!weg) fehler = t('mx.fehler', { e: (err as Error).message });
      }
    })();
    return () => {
      weg = true;
    };
  });

  const zeigen = $derived(erg && ergFen === fen ? erg.zuege.filter((z, i) => i < 5 || z.p >= 0.05).slice(0, 8) : []);
  const wdl = $derived(erg && ergFen === fen ? erg.wdl : null);
</script>

<section class="panel">
  <header>
    <h2 title={t('mx.titelT')}>Maia 3</h2>
    <label><input type="checkbox" bind:checked={an} /> {t('mx.an')}</label>
    <label title={t('mx.eloT')}>{t('mx.elo')}
      <select bind:value={elo}>{#each ELOS as e}<option value={e}>{e}</option>{/each}</select>
    </label>
  </header>
  {#if an}
    {#if fehler}
      <div class="error small">{fehler}</div>
    {:else if laden < 1}
      <div class="muted small">{t('mx.laedt', { p: Math.round(laden * 100) })}</div>
    {:else if zeigen.length}
      <table>
        <tbody>
          {#each zeigen as z (z.uci)}
            <tr onmouseenter={() => onhover?.(z.uci)} onmouseleave={() => onhover?.(null)} onclick={() => onplay?.(z.move)} title={t('mx.zugT')}>
              <td class="zug">{zeigeSan(makeSan(pos, z.move))}</td>
              <td class="balken"><span style:width="{Math.max(1, z.p * 100)}%"></span></td>
              <td class="num">{(z.p * 100).toFixed(z.p < 0.1 ? 1 : 0)} %</td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if wdl}
        <div class="wdl" title={t('mx.wdlT')}>
          <span class="g" style:width="{wdl[2] * 100}%">{wdl[2] >= 0.12 ? Math.round(wdl[2] * 100) + ' %' : ''}</span>
          <span class="r" style:width="{wdl[1] * 100}%"></span>
          <span class="v" style:width="{wdl[0] * 100}%">{wdl[0] >= 0.12 ? Math.round(wdl[0] * 100) + ' %' : ''}</span>
        </div>
        <div class="muted small">{t('mx.wdl', { s: pos.turn === 'white' ? t('ed.white') : t('ed.black') })}</div>
      {/if}
    {:else if pos.isEnd()}
      <div class="muted small">{t('mx.ende')}</div>
    {/if}
  {/if}
</section>

<style>
  header {
    display: flex;
    gap: 6px 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 15px;
    margin: 0 4px 0 0;
  }
  label {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    font-size: 13px;
  }
  select {
    font: inherit;
    font-size: 13px;
  }
  table {
    width: 100%;
    margin-top: 6px;
    border-collapse: collapse;
    font-size: 13px;
  }
  tr {
    cursor: pointer;
  }
  tr:hover {
    background: var(--accent-soft);
  }
  td {
    padding: 2px 4px;
  }
  .zug {
    width: 60px;
    font-weight: 600;
  }
  .num {
    width: 54px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .balken span {
    display: block;
    height: 8px;
    border-radius: 4px;
    background: var(--accent);
  }
  .wdl {
    display: flex;
    height: 16px;
    margin-top: 8px;
    border-radius: 4px;
    overflow: hidden;
    font-size: 11px;
    line-height: 16px;
    text-align: center;
  }
  .wdl .g { background: #2e7d32; color: #fff; }
  .wdl .r { background: #9e9e9e; }
  .wdl .v { background: #c62828; color: #fff; }
  .small { font-size: 12px; margin-top: 4px; }
</style>
