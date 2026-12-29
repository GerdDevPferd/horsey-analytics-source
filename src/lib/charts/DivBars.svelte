<script lang="ts">
  // Waagerechte Balken um eine Nulllinie (divergierend_svg im alten Programm).
  import { berichtBreite } from '../handy.svelte';
  let {
    rows,
    max,
    fmtAxis,
    fmtVal,
    width: pc = 640,
    left: links = 150,
  }: { rows: { name: string; v: number; tip: string }[]; max: number; fmtAxis: (v: number) => string; fmtVal: (v: number) => string; width?: number; left?: number } = $props();
  const width = $derived(berichtBreite(pc));
  const left = $derived(width < pc ? Math.min(links, 132) : links);
  const zh = 26;
  const b = 16;
  const h = $derived(rows.length * zh + 22);
  const pb = $derived(width - left - 40);
  const mid = $derived(left + pb / 2);
  const sk = $derived(pb / 2 / max);
</script>

<svg viewBox="0 0 {width} {h}" class="chart" role="img" style="max-width:{width}px">
  {#each [-max, -max / 2, 0, max / 2, max] as v}
    {@const x = mid + v * sk}
    <line x1={x} x2={x} y1="0" y2={h - 18} class={v === 0 ? 'base' : 'grid'} />
    <text x={x} y={h - 4} class="ax" text-anchor="middle">{fmtAxis(v)}</text>
  {/each}
  {#each rows as r, i}
    {@const y = i * zh + 5}
    {@const w = Math.abs(r.v) * sk}
    {@const x = r.v >= 0 ? mid : mid - w}
    <text x={left - 8} y={y + b / 2 + 4} class="ax" text-anchor="end">{r.name}</text>
    <g class="bar"><title>{r.tip}</title><rect {x} {y} width={Math.max(w, 1)} height={b} rx="3" fill={r.v >= 0 ? '#00897b' : '#e65100'} /></g>
    <text x={r.v >= 0 ? mid + w + 4 : mid - w - 4} y={y + b / 2 + 4} class="val" text-anchor={r.v >= 0 ? 'start' : 'end'}>{fmtVal(r.v)}</text>
  {/each}
</svg>
