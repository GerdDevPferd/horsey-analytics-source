<script lang="ts">
  // 100-%-Balken je Zeile (gestapelt_svg im alten Programm).
  import { fx } from '../lc';
  import { berichtBreite } from '../handy.svelte';
  let {
    zeilen,
    farben,
    width: pc = 640,
  }: { zeilen: { name: string; anteile: number[]; tips: string[] }[]; farben: string[]; width?: number } = $props();
  const width = $derived(berichtBreite(pc));
  const L = 96;
  const ZH = 30;
  const B = 18;
  const h = $derived(zeilen.length * ZH + 22);
  const pb = $derived(width - L - 24);
  function segs(anteile: number[]) {
    let x = L;
    const out: { x: number; w: number; a: number; i: number }[] = [];
    anteile.forEach((a, i) => {
      const w = pb * a;
      if (w > 0) out.push({ x, w: Math.max(w - 2, 1), a, i });
      x += w;
    });
    return out;
  }
</script>

<svg viewBox="0 0 {width} {h}" class="chart" role="img" style="max-width:{width}px">
  {#each [0, 1, 2, 3, 4] as i}
    {@const x = L + (pb * i) / 4}
    <line x1={x} x2={x} y1="0" y2={h - 18} class="grid" />
    <text {x} y={h - 4} class="ax" text-anchor="middle">{i * 25} %</text>
  {/each}
  {#each zeilen as z, k}
    {@const y = k * ZH + 6}
    <text x={L - 8} y={y + B / 2 + 4} class="ax" text-anchor="end">{z.name}</text>
    {#each segs(z.anteile) as s}
      <g class="bar">
        <title>{z.tips[s.i]}</title>
        <rect x={s.x} {y} width={s.w} height={B} rx="3" fill={farben[s.i]} />
        {#if s.w > 34}<text x={s.x + s.w / 2} y={y + B / 2 + 4} class="seg" fill="#fff" text-anchor="middle">{fx(s.a * 100, 0)} %</text>{/if}
      </g>
    {/each}
  {/each}
</svg>

<style>
  .seg {
    font-size: 11px;
  }
</style>
