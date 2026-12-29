<script lang="ts">
  // Linien über die Messpunkte, Nulllinie in der Mitte (linien_svg im alten Programm).
  type Serie = { name: string; color: string; werte: (number | null)[]; ns: number[] };
  import { berichtBreite } from '../handy.svelte';
  let {
    serien,
    labels,
    max,
    fmtAxis,
    fmtVal,
    gamesWord,
    width: pc = 640,
    height = 230,
  }: { serien: Serie[]; labels: string[]; max: number; fmtAxis: (v: number) => string; fmtVal: (v: number) => string; gamesWord: string; width?: number; height?: number } = $props();
  const width = $derived(berichtBreite(pc));
  const eng = $derived(width < pc);
  const L = $derived(eng ? 44 : 60);
  const R = $derived(eng ? 92 : 120);
  const O = 12;
  const U = $derived(eng ? 58 : 34);
  const pb = $derived(width - L - R);
  const ph = $derived(height - O - U);
  const k = $derived(labels.length);
  const xs = $derived(labels.map((_, i) => L + (k > 1 ? (pb * i) / (k - 1) : pb / 2)));
  const yv = (v: number) => O + ph / 2 - (v / max) * (ph / 2);
  const drawn = $derived.by(() => {
    const belegt: number[] = [];
    return serien
      .map((s) => {
        const pts = xs
          .map((x, i) => ({ x, w: s.werte[i], n: s.ns[i] }))
          .filter((p): p is { x: number; w: number; n: number } => p.w !== null)
          .map((p) => ({ ...p, y: yv(Math.max(-max, Math.min(max, p.w))) }));
        if (!pts.length) return null;
        const last = pts[pts.length - 1];
        let ly = last.y;
        while (belegt.some((b) => Math.abs(ly - b) < 12)) ly += 12;
        belegt.push(ly);
        return { s, pts, last, ly };
      })
      .filter((x) => x !== null);
  });
</script>

<svg viewBox="0 0 {width} {height}" class="chart" role="img" style="max-width:{width}px">
  {#each [-max, -max / 2, 0, max / 2, max] as v}
    <line x1={L} x2={L + pb} y1={yv(v)} y2={yv(v)} class={v === 0 ? 'base' : 'grid'} />
    <text x={L - 6} y={yv(v) + 4} class="ax" text-anchor="end">{fmtAxis(v)}</text>
  {/each}
  {#each labels as b, i}
    {@const anker = i === 0 && k > 1 ? 'start' : i === k - 1 && k > 1 ? 'end' : 'middle'}
    <text x={anker === 'start' ? xs[i] - 10 : anker === 'end' ? xs[i] + 10 : xs[i]} y={eng ? height - 40 + 13 * i : height - 14} class="ax" text-anchor={anker}>{b}</text>
  {/each}
  {#each drawn as d}
    <polyline
      points={d.pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
      fill="none"
      stroke={d.s.color}
      stroke-width={d.s.name === serien[0]?.name ? 3 : 2}
      stroke-linejoin="round"
      stroke-dasharray={d.s.name === serien[0]?.name ? '5 3' : undefined}
    />
    {#each d.pts as p}
      <g class="bar"><title>{d.s.name}: {fmtVal(p.w)} ({p.n} {gamesWord})</title><circle cx={p.x} cy={p.y} r="4.5" fill={d.s.color} /></g>
    {/each}
    <text x={d.last.x + 9} y={d.ly + 4} class="val" style="fill:{d.s.color}">{d.s.name} {fmtVal(d.last.w)}</text>
  {/each}
</svg>
