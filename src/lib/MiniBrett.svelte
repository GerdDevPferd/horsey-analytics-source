<script lang="ts">
  // Kleines, statisches Brett (Startseite „Größte Lücken“): ohne Chessground, damit es auch bei 60 px sauber aussieht.
  // Brettfarben und Figurensatz kommen wie beim großen Brett von den Klassen am <html> (brett-*, Figuren-CSS).
  import type { Position } from 'chessops/chess';
  import { makeSquare } from 'chessops/util';
  import type { Pfeil } from './startHeld';

  let { pos, orientation = 'white', pfeile = [] }: { pos: Position; orientation?: 'white' | 'black'; pfeile?: Pfeil[] } = $props();

  /** Pfeil im 8×8-Raster: Schaft bis zum Kopf, Kopf bis knapp über die Feldmitte */
  const linien = $derived(
    pfeile.map((p) => {
      const xy = (f: string) => {
        const [x, y] = [f.charCodeAt(0) - 97, +f[1] - 1];
        return orientation === 'white' ? [x + 0.5, 7.5 - y] : [7.5 - x, y + 0.5];
      };
      const [[a, b], [c, d]] = [xy(p.von), xy(p.nach)];
      const l = Math.hypot(c - a, d - b);
      const [ux, uy] = [(c - a) / l, (d - b) / l];
      const [ex, ey] = [c - ux * 0.3, d - uy * 0.3];
      return { art: p.art, a, b, ex, ey, kopf: `M${c + ux * 0.12} ${d + uy * 0.12}L${ex - uy * 0.28} ${ey + ux * 0.28}L${ex + uy * 0.28} ${ey - ux * 0.28}Z` };
    }),
  );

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
  {#if linien.length}
    <svg viewBox="0 0 8 8" aria-hidden="true">
      {#each linien as p, i (i)}<g class={p.art}><line x1={p.a} y1={p.b} x2={p.ex} y2={p.ey} /><path d={p.kopf} /></g>{/each}
    </svg>
  {/if}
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
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  g {
    opacity: 0.85;
    fill: #2e7d32;
    stroke: #2e7d32;
  }
  g.schlecht {
    fill: #c62828;
    stroke: #c62828;
  }
  line {
    stroke-width: 0.16;
    stroke-linecap: round;
  }
  path {
    stroke: none;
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
