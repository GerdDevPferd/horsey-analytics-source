<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import type { Position } from 'chessops/chess';
  import { makeFen } from 'chessops/fen';
  import { makeSanVariation } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import type { Move } from 'chessops/types';
  import { formatScore, type EngineLine } from './engine';
  import { getEngine } from './engineStore';
  import { t } from './i18n.svelte';

  interface Props {
    pos: Position;
    on?: boolean;
    lines?: EngineLine[];
    onplay?: (m: Move) => void;
  }
  let { pos, on = $bindable(true), lines = $bindable([]), onplay }: Props = $props();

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
    if (on && !pos.isEnd()) engine.analyse(f);
    else engine.stop();
  });

  const pvSan = (l: EngineLine) => {
    try {
      return makeSanVariation(pos.clone(), l.pv.slice(0, 10).map((u) => parseUci(u)!));
    } catch {
      return l.pv.join(' ');
    }
  };
</script>

<section class="panel">
  <header>
    <h2>{t('an.engine')}</h2>
    <label><input type="checkbox" bind:checked={on} /> {on ? t('an.on') : t('an.off')}</label>
    {#if on && lines[0]}<span class="muted">{t('an.depth')} {lines[0].depth}</span>{/if}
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
