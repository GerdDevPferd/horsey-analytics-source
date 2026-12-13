<script lang="ts">
  // Kleines, statisches Brett (Startseite „Größte Lücken“): ohne Chessground, damit es auch bei 60 px sauber aussieht.
  // Brettfarben und Figurensatz kommen wie beim großen Brett von den Klassen am <html> (brett-*, Figuren-CSS).
  import type { Position } from 'chessops/chess';
  import { makeSquare } from 'chessops/util';

  let { pos, orientation = 'white' }: { pos: Position; orientation?: 'white' | 'black' } = $props();

  const steine = $derived.by(() => {
    const out: { k: string; cls: string; x: number; y: number }[] = [];
    for (const sq of pos.board.occupied) {
      const p = pos.board.get(sq)!;
      const f = sq % 8;
      const r = Math.floor(sq / 8);
      const x = orientation === 'white' ? f : 7 - f;
      const y = orientation === 'white' ? 7 - r : r;
      out.push({ k: makeSquare(sq), cls: `${p.role} ${p.color}`, x, y });
    }
    return out;
  });
</script>

<div class="cg-wrap mb">
  <cg-board>
    {#each steine as s (s.k)}
      <piece class={s.cls} style:left="{s.x * 12.5}%" style:top="{s.y * 12.5}%"></piece>
    {/each}
  </cg-board>
</div>

<style>
  .mb {
    width: 100%;
    height: 100%;
    position: relative;
  }
  .mb cg-board {
    position: absolute;
    inset: 0;
    display: block;
    background-size: 100% 100%;
    border-radius: 3px;
  }
  .mb :global(piece) {
    position: absolute;
    width: 12.5%;
    height: 12.5%;
    transform: none !important;
    background-size: cover;
    pointer-events: none;
  }
</style>
