<script lang="ts">
  // Kleine Grafik mit mehreren Linien oder Balken (linien_svg im alten Programm, Startseite).
  // achse 'r': eigene Skala rechts (z. B. Spielstunden links, Wiederholungen rechts; Balken stehen dann nebeneinander)
  type Serie = { name: string; color: string; werte: (number | null)[]; achse?: 'r'; einheit?: string; fmt?: (v: number) => string };
  import { grafikBreite } from '../handy.svelte';
  let {
    serien,
    labels,
    einheit = '',
    hoehe = 130,
    breite = 320,
    balken = false,
    yNull = false,
    meet = false,
    fmt = (v: number) => String(Math.round(v)),
    leer = '',
  }: {
    serien: Serie[];
    labels: string[];
    einheit?: string;
    hoehe?: number;
    breite?: number;
    balken?: boolean;
    yNull?: boolean;
    meet?: boolean;
    fmt?: (v: number) => string;
    leer?: string;
  } = $props();

  const B = $derived(grafikBreite(breite));
  const H = $derived(hoehe);
  const L = 34;
  const mitR = $derived(serien.some((s) => s.achse === 'r'));
  const R = $derived(mitR ? 34 : 6);
  const O = 8;
  const U = 18;
  function skala(werte: number[], null0: boolean) {
    const lo = null0 ? 0 : Math.min(...werte);
    let hi = Math.max(...werte);
    if (hi === lo) hi = lo + 1;
    const pad = (hi - lo) * 0.08;
    const lo2 = null0 ? lo : lo - pad;
    const hi2 = hi + pad;
    const y = (v: number) => O + (H - O - U) * (1 - (v - lo2) / (hi2 - lo2));
    const raster = [null0 ? 0 : lo2, (lo2 + hi2) / 2, !balken ? hi2 - pad : hi];
    return { y, raster };
  }
  const g = $derived.by(() => {
    const werte = (r: boolean) => serien.filter((s) => (s.achse === 'r') === r).flatMap((s) => s.werte.filter((v): v is number => v !== null));
    const links = werte(false);
    const rechts = werte(true);
    const n = Math.max(0, ...serien.map((s) => s.werte.length));
    if ((!links.length && !rechts.length) || n < 1) return null;
    const null0 = balken || yNull;
    const sl = skala(links.length ? links : [0, 1], null0);
    const sr = rechts.length ? skala(rechts, null0) : null;
    const x = (i: number) => L + ((B - L - R) * (i + 0.5)) / n;
    const xl = [...new Set([0, n >> 1, n - 1])].sort((a, b) => a - b).filter((i) => i < labels.length);
    const bw = ((B - L - R) / n) * 0.7;
    // Balken mehrerer Serien nebeneinander
    const k = balken ? serien.length : 1;
    const bwS = bw / k;
    const bx = (i: number, si: number) => x(i) - bw / 2 + si * bwS;
    const yS = (s: Serie) => (s.achse === 'r' && sr ? sr.y : sl.y);
    return { n, x, y: sl.y, raster: sl.raster, sr, xl, bw, bwS, bx, yS, links: links.length > 0 };
  });
</script>

{#if !g}
  <div class="leer">{leer}</div>
{:else}
  <svg viewBox="0 0 {B} {H}" class="lg" preserveAspectRatio={meet ? 'xMidYMid meet' : 'none'} style:height="{H}px">
    {#each g.raster as v}
      <line x1={L} x2={B - R} y1={g.y(v).toFixed(1)} y2={g.y(v).toFixed(1)} stroke="currentColor" opacity=".12" />
      {#if g.links}<text x={L - 4} y={(g.y(v) + 3.5).toFixed(1)} text-anchor="end" class="ax">{fmt(v)}</text>{/if}
    {/each}
    {#if g.sr}
      {@const fr = serien.find((s) => s.achse === 'r')?.fmt ?? fmt}
      {#each g.sr.raster as v}
        <text x={B - R + 4} y={(g.sr.y(v) + 3.5).toFixed(1)} text-anchor="start" class="ax">{fr(v)}</text>
      {/each}
    {/if}
    {#each g.xl as i}
      <text x={B < breite && i === g.n - 1 ? B : g.x(i).toFixed(1)} y={H - 4} text-anchor={B < breite && i === g.n - 1 ? 'end' : 'middle'} class="ax">{labels[i]}</text>
    {/each}
    {#if balken}
      {#each serien as s, si}
        {@const y = g.yS(s)}
        {#each s.werte as v, i}
          {#if v}
            <rect x={g.bx(i, si).toFixed(1)} y={y(v).toFixed(1)} width={(g.bwS * (serien.length > 1 ? 0.9 : 1)).toFixed(1)} height={(y(0) - y(v)).toFixed(1)} rx="1.5" fill={s.color}
              ><title>{`${s.name ? s.name + ' · ' : ''}${labels[i] ?? ''}: ${(s.fmt ?? fmt)(v)} ${s.einheit ?? einheit}`}</title></rect
            >
          {/if}
        {/each}
      {/each}
    {:else}
      {#each serien as s}
        {@const pkt = s.werte.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null)}
        {#if pkt.length >= 2}
          <polyline
            points={pkt.map((p) => `${g.x(p.i).toFixed(1)},${g.y(p.v).toFixed(1)}`).join(' ')}
            fill="none"
            stroke={s.color}
            stroke-width="2"
            stroke-linejoin="round"
            vector-effect="non-scaling-stroke"
          />
        {/if}
        {#each pkt as p}
          <circle cx={g.x(p.i).toFixed(1)} cy={g.y(p.v).toFixed(1)} r="2.3" fill={s.color}><title>{`${s.name} · ${labels[p.i] ?? ''}: ${fmt(p.v)} ${einheit}`}</title></circle>
        {/each}
      {/each}
    {/if}
  </svg>
  {#if serien.length > 1 || (serien.length && serien[0].name)}
    <div class="leg">
      {#each serien as s}<span><i style:background={s.color}></i>{s.name}</span>{/each}
    </div>
  {/if}
{/if}

<style>
  svg.lg {
    width: 100%;
    display: block;
    overflow: visible;
    flex: 1;
    height: auto !important;
    min-height: 50px;
    max-height: 100%;
  }
  .ax {
    font-size: 9.5px;
    fill: currentColor;
    opacity: 0.55;
  }
  .leg {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 11.5px;
    opacity: 0.75;
    margin-top: 2px;
    flex-shrink: 0;
  }
  .leg i {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 2px;
    margin-right: 4px;
    vertical-align: -1px;
  }
  .leer {
    font-size: 12px;
    opacity: 0.6;
    padding: 32px 0;
    text-align: center;
  }
</style>
