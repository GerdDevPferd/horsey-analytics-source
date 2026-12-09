<script lang="ts">
  // Gemeinsames Brett für alle Ansichten: Chessground (das Brett von Lichess),
  // Zugregeln kommen von chessops. Rechte Maustaste zeichnet Pfeile und Kreise.
  import { onMount } from 'svelte';
  import { Chessground } from '@lichess-org/chessground';
  import type { Api } from '@lichess-org/chessground/api';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import type { Position } from 'chessops/chess';
  import { chessgroundDests } from 'chessops/compat';
  import { makeFen } from 'chessops/fen';
  import { parseSquare } from 'chessops/util';
  import type { Role } from 'chessops/types';

  interface Props {
    pos: Position;
    orientation?: 'white' | 'black';
    lastMove?: [string, string] | undefined;
    shapes?: DrawShape[];
    onmove?: (orig: string, dest: string, promotion?: Role) => void;
    /** false: nur anschauen, keine Züge */
    interactive?: boolean;
    /** Klick auf ein Feld, auf dem keine eigene Figur steht und nichts ausgewählt ist („1 Klick“) */
    ontarget?: (square: string) => void;
  }
  let { pos, orientation = 'white', lastMove, shapes = [], onmove, interactive = true, ontarget }: Props = $props();

  let el: HTMLDivElement;
  let cg: Api | undefined;
  let promo = $state<{ orig: string; dest: string; color: 'white' | 'black'; file: number } | null>(null);

  function config() {
    return {
      fen: makeFen(pos.toSetup()),
      orientation,
      turnColor: pos.turn,
      check: pos.isCheck(),
      lastMove: lastMove as Key[] | undefined,
      movable: {
        free: false,
        color: interactive ? pos.turn : undefined,
        dests: chessgroundDests(pos) as Map<Key, Key[]>,
        showDests: true,
      },
    };
  }

  function afterMove(orig: Key, dest: Key) {
    const piece = pos.board.get(parseSquare(orig)!);
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) {
      promo = { orig, dest, color: piece.color, file: dest.charCodeAt(0) - 97 };
      return;
    }
    onmove?.(orig, dest);
  }

  function choose(role: Role | null) {
    const p = promo;
    promo = null;
    if (p && role) onmove?.(p.orig, p.dest, role);
    else cg?.set(config()); // abgebrochen: Brett zurücksetzen
  }

  onMount(() => {
    cg = Chessground(el, {
      ...config(),
      coordinates: true,
      animation: { enabled: true, duration: 150 },
      highlight: { lastMove: true, check: true },
      premovable: { enabled: false },
      draggable: { showGhost: true },
      drawable: { enabled: true, autoShapes: shapes },
      movable: { ...config().movable, events: { after: afterMove } },
      events: {
        select: (key: Key) => {
          if (!interactive || !ontarget) return;
          const piece = pos.board.get(parseSquare(key)!);
          if (piece?.color === pos.turn) return;
          // nur wenn vorher nichts ausgewählt war (sonst ist es ein normaler Zug)
          queueMicrotask(() => {
            if (!cg?.state.selected && cg?.state.lastMove?.[1] !== key) ontarget(key);
          });
        },
      },
    });
    return () => cg?.destroy();
  });

  $effect(() => {
    cg?.set(config());
    cg?.setAutoShapes(shapes);
  });

  const roles: [Role, string, string][] = [
    ['queen', '♕', '♛'],
    ['knight', '♘', '♞'],
    ['rook', '♖', '♜'],
    ['bishop', '♗', '♝'],
  ];
  const promoLeft = $derived(promo ? ((orientation === 'white' ? promo.file : 7 - promo.file) * 12.5) : 0);
  const promoTop = $derived(promo && (promo.dest[1] === '8') !== (orientation === 'black'));
</script>

<div class="board-wrap">
  <div class="board" bind:this={el}></div>
  {#if promo}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="promo-bg" onclick={() => choose(null)}>
      <div class="promo" class:top={promoTop} style:left="{promoLeft}%">
        {#each roles as [role, w, b]}
          <button onclick={(e) => { e.stopPropagation(); choose(role); }}>{promo.color === 'white' ? w : b}</button>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .board-wrap {
    position: relative;
    width: 100%;
    max-width: min(640px, calc(100vh - 120px));
    aspect-ratio: 1;
  }
  .board {
    width: 100%;
    height: 100%;
  }
  .promo-bg {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.35);
    z-index: 10;
  }
  .promo {
    position: absolute;
    width: 12.5%;
    display: flex;
    flex-direction: column;
    bottom: 0;
  }
  .promo.top {
    top: 0;
    bottom: auto;
  }
  .promo button {
    aspect-ratio: 1;
    font-size: clamp(20px, 5vw, 44px);
    line-height: 1;
    padding: 0;
    border-radius: 50%;
    background: #f4f4f4;
    color: #111;
  }
</style>
