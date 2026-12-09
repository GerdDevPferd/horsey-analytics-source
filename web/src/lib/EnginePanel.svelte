<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import type { Position } from 'chessops/chess';
  import { makeFen } from 'chessops/fen';
  import { makeSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import type { Move } from 'chessops/types';
  import { formatScore, type EngineLine } from './engine';
  import { getEngine } from './engineStore';
  import { t, zeigeSan } from './i18n.svelte';
  import { sfGrenze, opt, saveOptionen } from './options.svelte';

  interface Props {
    pos: Position;
    on?: boolean;
    lines?: EngineLine[];
    onplay?: (m: Move) => void;
    /** Auswahl „bis Tiefe 40 / Tiefe 18 … / 1 s …“ (nur Analysebrett; wird gemerkt) */
    limit?: string | null;
  }
  let { pos, on = $bindable(true), lines = $bindable([]), onplay, limit = $bindable(null) }: Props = $props();
  const LIMITS: [string, string][] = [['frei', 'an.lim.frei'], ['d18', 'an.lim.d'], ['d22', 'an.lim.d'], ['d26', 'an.lim.d'], ['d30', 'an.lim.d'],
    ['t1', 'an.lim.t'], ['t3', 'an.lim.t'], ['t5', 'an.lim.t'], ['t10', 'an.lim.t'], ['t30', 'an.lim.t'], ['t60', 'an.lim.t']];
  const limLabel = (v: string, k: string) => t(k as never).replace('{n}', v.slice(1));

  let ready = $state(false);
  const engine = getEngine();
  const fen = $derived(makeFen(pos.toSetup()));

  onMount(async () => {
    engine.onUpdate((l, f) => {
      if (f === fen) lines = l;
    });
    await engine.whenReady();
    ready = true;
  });
  onDestroy(() => {
    engine.onUpdate(null);
    engine.stop();
  });

  $effect(() => {
    const f = fen;
    lines = [];
    if (!ready) return;
    const lim = limit ?? 'frei';
    engine.multiPv = Math.max(1, Math.min(5, opt.sf_linien || 3));
    if (on && !pos.isEnd()) {
      if (limit === null) {
        // Editor und Repertoire-Reiter halten an „Stockfish: begrenzen nach“ (Optionen); nur das Analysebrett rechnet frei
        const g = sfGrenze();
        if (g.depth) engine.analyse(f, g.depth);
        else engine.analyse(f, 99, g.ms);
      } else if (lim.startsWith('d')) engine.analyse(f, +lim.slice(1));
      else if (lim.startsWith('t')) engine.analyse(f, 99, +lim.slice(1) * 1000);
      else engine.analyse(f);
    } else engine.stop();
  });

  const pvSan = (l: EngineLine) => {
    try {
      // wie im alten Programm: Zugnummer nur vorn, dann die Züge (auf Deutsch mit S, L, T, D)
      const p = pos.clone();
      const sans: string[] = [];
      for (const u of l.pv.slice(0, 10)) {
        const m = parseUci(u);
        if (!m || !p.isLegal(m)) break;
        sans.push(zeigeSan(makeSan(p, m)));
        p.play(m);
      }
      return (pos.turn === 'white' ? `${pos.fullmoves}. ` : `${pos.fullmoves}… `) + sans.join(' ');
    } catch {
      return l.pv.join(' ');
    }
  };
</script>

<section class="panel">
  <header>
    <h2>{t('an.engine')}</h2>
    <label title={t('an.sfToggle')}><input type="checkbox" bind:checked={on} /></label>
    {#if limit !== null}
      <select class="small" bind:value={limit} title={t('an.limTitle')}>
        {#each LIMITS as [v, k]}<option value={v}>{limLabel(v, k)}</option>{/each}
      </select>
    {/if}
    <select class="small" title={t('an.linienT')} value={opt.sf_linien || 3} onchange={(e) => saveOptionen({ ...opt, sf_linien: +e.currentTarget.value })}>
      {#each [1, 2, 3, 4, 5] as n}<option value={n}>{t(n === 1 ? 'an.linie1' : 'an.linienN', { n })}</option>{/each}
    </select>
    {#if on && lines[0]}<span class="muted depth">{t('an.depth')} {lines[0].depth}</span>{/if}
  </header>
  {#if !ready}
    <p class="muted">{t('an.loading')}</p>
  {:else if on}
    <ol>
      {#each lines as l (l.multipv)}
        <li>
          <button class="score" onclick={() => onplay?.(parseUci(l.pv[0])!)}>{formatScore(l)}</button>
          <span class="pv">{pvSan(l)}</span>
        </li>
      {/each}
    </ol>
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
  ol {
    list-style: none;
    padding: 0;
    margin: 8px 0 0;
  }
  li {
    display: flex;
    gap: 8px;
    padding: 3px 0;
    align-items: baseline;
  }
  .depth {
    margin-left: auto;
  }
  select.small {
    font-size: 12px;
    padding: 1px 4px;
  }
  .score {
    min-width: 62px;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .pv {
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
