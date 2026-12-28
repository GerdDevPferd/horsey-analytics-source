<script lang="ts">
  // Kennzahlen-Karte mit kleinem Verlauf (karte + sparkline im alten Programm); Klick zeigt den Verlauf groß mit Achsen.
  import { grafikBreite } from '../handy.svelte';
  let {
    titel,
    wert,
    einheit = '',
    werte,
    farbe,
    tip,
    labels,
    yEinheit = '',
    xTitel = '',
    null0 = true,
    leit = false,
  }: {
    titel: string;
    wert: string;
    einheit?: string;
    werte: (number | null)[];
    farbe: string;
    tip: string;
    labels: string[];
    yEinheit?: string;
    xTitel?: string;
    null0?: boolean;
    /** die eine große Zahl der Ansicht (Leon 24.12.), die übrigen Karten stehen kleiner daneben */
    leit?: boolean;
  } = $props();
  let gross = $state(false);

  const pkt = $derived(werte.map((w, i) => [i, w] as [number, number | null]).filter((p): p is [number, number] => p[1] !== null));
  const spark = $derived.by(() => {
    if (pkt.length < 2) return null;
    const lo = Math.min(...pkt.map((p) => p[1]));
    const hi = Math.max(...pkt.map((p) => p[1]));
    const sp = hi - lo || 1;
    const n = Math.max(werte.length - 1, 1);
    const xy = pkt.map(([i, w]) => [2 + (96 * i) / n, 27 - (23 * (w - lo)) / sp]);
    const linie = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    return { linie, flaeche: `${xy[0][0].toFixed(1)},29 ${linie} ${xy[xy.length - 1][0].toFixed(1)},29`, last: xy[xy.length - 1] };
  });
  const klickbar = $derived(labels.length > 0 && pkt.length >= 2);

  // große Grafik (KARTEN_CSS-Skript)
  const H = 400, L = 64, R = 18, O = 16, U = 74;
  const W = $derived(grafikBreite(860));
  const pw = $derived(W - L - R), ph = H - O - U;
  const zahl = (v: number) => String(Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10).replace('.', ',');
  const big = $derived.by(() => {
    if (!pkt.length) return null;
    const vs = pkt.map((p) => p[1]);
    let lo = null0 ? 0 : Math.min(...vs);
    let hi = Math.max(...vs);
    if (!null0) {
      const pad = (hi - lo) * 0.15 || 1;
      lo = Math.max(0, lo - pad);
      hi += pad;
    }
    if (hi <= lo) hi = lo + 1;
    const roh = (hi - lo) / 5;
    const mag = Math.pow(10, Math.floor(Math.log10(roh)));
    const st = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= roh)!;
    lo = Math.floor(lo / st) * st;
    hi = Math.ceil(hi / st) * st;
    const n = Math.max(werte.length - 1, 1);
    const xv = (i: number) => L + pw * (werte.length === 1 ? 0.5 : i / n);
    const yv = (v: number) => O + ph * (1 - (v - lo) / (hi - lo));
    const ticks: number[] = [];
    for (let v = lo; v <= hi + st / 2; v += st) ticks.push(v);
    const schritt = Math.max(1, Math.ceil(werte.length / 12));
    const xs: number[] = [];
    for (let i = 0; i < werte.length; i += schritt) xs.push(i);
    return { xv, yv, ticks, xs };
  });
  function onkey(e: KeyboardEvent) {
    if (e.key === 'Escape') gross = false;
  }
</script>

<svelte:window onkeydown={gross ? onkey : undefined} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="kz" class:leitkarte={leit} class:klick={klickbar} title={tip} onclick={() => klickbar && (gross = true)}>
  <div class="t"><span>{titel}</span></div>
  <div class="w">{wert}<span class="u">{einheit}</span></div>
  {#if spark}
    <svg viewBox="0 0 100 30" preserveAspectRatio="none">
      <title>{tip}</title>
      <polygon points={spark.flaeche} fill={farbe} opacity=".12" />
      <polyline points={spark.linie} fill="none" stroke={farbe} stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
      <circle cx={spark.last[0].toFixed(1)} cy={spark.last[1].toFixed(1)} r="2.2" fill={farbe} />
    </svg>
  {/if}
</div>

{#if gross && big}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="kz-gross" onclick={(e) => e.target === e.currentTarget && (gross = false)}>
    <div>
      <button class="zu" title="Esc" onclick={() => (gross = false)}>×</button>
      <h3>{tip}</h3>
      <svg viewBox="0 0 {W} {H}">
        {#each big.ticks as v}
          <line class="gl" x1={L} x2={L + pw} y1={big.yv(v)} y2={big.yv(v)} />
          <text x={L - 8} y={big.yv(v) + 4} text-anchor="end">{zahl(v)}</text>
        {/each}
        {#each big.xs as i}
          <line class="gl" x1={big.xv(i)} x2={big.xv(i)} y1={O} y2={O + ph} />
          <text transform="translate({big.xv(i)},{O + ph + 14}) rotate(-35)" text-anchor="end">{labels[i]}</text>
        {/each}
        <line x1={L} x2={L} y1={O} y2={O + ph} stroke="#999" />
        <line x1={L} x2={L + pw} y1={O + ph} y2={O + ph} stroke="#999" />
        <polyline fill="none" stroke={farbe} stroke-width="2.2" stroke-linejoin="round" points={pkt.map(([i, v]) => `${big.xv(i)},${big.yv(v)}`).join(' ')} />
        {#each pkt as [i, v]}
          <circle cx={big.xv(i)} cy={big.yv(v)} r="3.5" fill={farbe}><title>{labels[i]}: {zahl(v)}{yEinheit ? ' ' + yEinheit : ''}</title></circle>
        {/each}
        <text x={L + pw / 2} y={H - 4} text-anchor="middle">{xTitel}</text>
        <text transform="translate(14,{O + ph / 2}) rotate(-90)" text-anchor="middle">{yEinheit}</text>
      </svg>
    </div>
  </div>
{/if}

<style>
  /* Leon 15.12.: keine Kacheln – Kennzahl mit Linie darüber */
  .kz {
    background: transparent;
    border: none;
    border-top: 1px solid var(--line);
    border-radius: 0;
    padding: 8px 2px 8px;
    display: flex;
    flex-direction: column;
  }
  .kz.klick {
    cursor: zoom-in;
  }
  .kz.klick:hover {
    border-top-color: var(--accent);
  }
  .t {
    font-size: 0.8rem;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .w {
    font-size: 1.2rem;
    font-weight: 600;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .leitkarte .w {
    font-size: 46px;
    font-weight: 700;
    letter-spacing: -0.025em;
    line-height: 1.05;
  }
  .leitkarte .u {
    font-size: 17px;
    letter-spacing: 0;
  }
  .u {
    font-size: 0.78rem;
    color: var(--muted);
    font-weight: 400;
    margin-left: 4px;
  }
  .kz > svg {
    display: block;
    width: 100%;
    height: 30px;
    margin-top: auto;
  }
  .kz-gross {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    z-index: 999;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .kz-gross > div {
    background: var(--panel);
    color: var(--text);
    border-radius: 10px;
    padding: 16px 16px 8px;
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.35);
    width: min(900px, 94vw);
    position: relative;
  }
  .kz-gross h3 {
    margin: 0 0 8px;
    font-size: 16px;
  }
  .zu {
    position: absolute;
    right: 10px;
    top: 6px;
    border: 0;
    background: none;
    font-size: 22px;
    cursor: pointer;
    color: var(--muted);
  }
  .kz-gross svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .kz-gross text {
    font-size: 12px;
    fill: var(--muted);
  }
  .kz-gross .gl {
    stroke: var(--line);
  }
</style>
