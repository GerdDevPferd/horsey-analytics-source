<script lang="ts">
  // Säulendiagramm (balken_svg im alten Programm): oben abgerundete Säulen, Werte darüber, Raster in Vierteln.
  let {
    werte,
    max,
    farben,
    fmt,
    width = 640,
    height = 180,
    yTitel = '',
  }: { werte: { label: string; v: number; tip: string }[]; max: number; farben: string | string[]; fmt: (v: number) => string; width?: number; height?: number; yTitel?: string } = $props();
  const L = 40;
  const U = 28;
  const O = 14;
  const ph = $derived(height - U - O);
  const slot = $derived((width - L - 8) / Math.max(1, werte.length));
  const b = $derived(Math.min(36, slot * 0.6));
</script>

{#if werte.length}
  <svg viewBox="0 0 {width} {height}" class="chart" role="img" style="max-width:{width}px">
    {#each [0, 1, 2, 3, 4] as i}
      {@const y = O + (ph * i) / 4}
      <line x1={L} x2={width - 8} y1={y} y2={y} class="grid" />
      <text x={L - 6} y={y + 4} class="ax" text-anchor="end">{fmt(max * (1 - i / 4))}</text>
    {/each}
    {#if yTitel}<text x={L} y="9" class="ax">{yTitel}</text>{/if}
    {#each werte as w, i}
      {@const x = L + slot * i + (slot - b) / 2}
      {@const h = max === 0 ? 0 : (ph * w.v) / max}
      {@const y = O + ph - h}
      {@const r = Math.min(4, h / 2, b / 2)}
      <g class="bar">
        <title>{w.tip}</title>
        <rect x={x - (slot - b) / 2} y={O} width={slot} height={ph} fill="transparent" />
        <path
          d="M{x},{O + ph} V{y + r} Q{x},{y} {x + r},{y} H{x + b - r} Q{x + b},{y} {x + b},{y + r} V{O + ph} Z"
          fill={Array.isArray(farben) ? farben[i] : farben}
        />
        <text x={x + b / 2} y={y - 4} class="val" text-anchor="middle">{fmt(w.v)}</text>
      </g>
      <text x={x + b / 2} y={height - 10} class="ax" text-anchor="middle">{w.label}</text>
    {/each}
    <line x1={L} x2={width - 8} y1={O + ph} y2={O + ph} class="base" />
  </svg>
{/if}
