<script lang="ts">
  // Streudiagramm je Eröffnung (streu_svg im alten Programm): x = Bewertung am Repertoire-Ende, y = deine Punkte,
  // Kreisgröße = Partien. Klick auf einen Kreis zeigt die Partien.
  type P = { name: string; x: number; y: number; n: number };
  import { berichtBreite } from '../handy.svelte';
  let {
    punkte,
    max,
    fmtAxis,
    fmtVal,
    texts,
    unsure = 10,
    onpick,
    width: pc = 640,
    height = 330,
  }: {
    punkte: P[];
    max: number;
    fmtAxis: (v: number) => string;
    fmtVal: (v: number) => string;
    texts: { xTitle: string; yTitle: string; good: string; bad: string; games: string; points: string; rest: string };
    unsure?: number;
    onpick: (name: string) => void;
    width?: number;
    height?: number;
  } = $props();
  const width = $derived(berichtBreite(pc));
  const L = 44;
  const R = 16;
  const O = 30;
  const U = 40;
  const pb = $derived(width - L - R);
  const ph = $derived(height - O - U);
  const xv = (v: number) => L + pb / 2 + (Math.max(-max, Math.min(max, v)) / max) * (pb / 2);
  const yv = (p: number) => O + ph * (1 - p);
  const rad = (n: number) => Math.min(18, 3.5 + 1.6 * Math.sqrt(n));
  const sorted = $derived([...punkte].sort((a, b) => b.n - a.n));
  const labels = $derived.by(() => {
    const boxen: [number, number, number][] = [];
    const out: { x: number; y: number; t: string; uns: boolean }[] = [];
    for (const p of sorted.slice(0, 8)) {
      let kurz = p.name.split(':').pop()!.trim();
      const rest = kurz.endsWith(' (übrige)') ? ' ' + texts.rest : '';
      if (rest) kurz = kurz.slice(0, -' (übrige)'.length);
      kurz = (kurz.length <= 24 ? kurz : kurz.slice(0, 23) + '…') + rest;
      const r = rad(p.n);
      const b = kurz.length * 5.6;
      const cx = Math.min(L + pb - b / 2, Math.max(L + b / 2, xv(p.x)));
      for (const ty of [yv(p.y) - r - 4, yv(p.y) + r + 11, yv(p.y) - r - 16, yv(p.y) + r + 23]) {
        if (O - 4 < ty && ty < O + ph + 2 && !boxen.some(([bx, by, bb]) => Math.abs(cx - bx) < (b + bb) / 2 && Math.abs(ty - by) < 12)) {
          boxen.push([cx, ty, b]);
          out.push({ x: cx, y: ty, t: kurz, uns: p.n < unsure });
          break;
        }
      }
    }
    return out;
  });
</script>

<svg viewBox="0 0 {width} {height}" class="chart streu" role="img" style="max-width:{width}px">
  {#each [0, 0.25, 0.5, 0.75, 1] as p}
    <line x1={L} x2={L + pb} y1={yv(p)} y2={yv(p)} class={p === 0.5 ? 'base' : 'grid'} />
    <text x={L - 6} y={yv(p) + 4} class="ax" text-anchor="end">{p * 100} %</text>
  {/each}
  {#each [-max, -max / 2, 0, max / 2, max] as v}
    <line x1={xv(v)} x2={xv(v)} y1={O} y2={O + ph} class={v === 0 ? 'base' : 'grid'} />
    <text x={xv(v)} y={O + ph + 14} class="ax" text-anchor="middle">{fmtAxis(v)}</text>
  {/each}
  <text x={L + pb / 2} y={height - 4} class="ax" text-anchor="middle">{texts.xTitle}</text>
  <text x={L - 30} y={O - 14} class="ax">{texts.yTitle}</text>
  <text x={L + pb - 4} y={O + 10} class="ax ecke" text-anchor="end">{texts.good}</text>
  <text x={L + 4} y={O + ph - 6} class="ax ecke">{texts.bad}</text>
  {#each sorted as p}
    {@const c = p.y >= 0.5 ? '#00897b' : '#e65100'}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <g class="bar erpunkt" class:unsicher={p.n < unsure} style="cursor:pointer" onclick={() => onpick(p.name)}>
      <title>{p.name}: {p.n} {texts.games} · {fmtVal(p.x)} · {Math.round(p.y * 100)} % {texts.points}</title>
      <circle cx={xv(p.x)} cy={yv(p.y)} r={rad(p.n)} fill={c} fill-opacity=".45" stroke={c} />
    </g>
  {/each}
  {#each labels as l}
    <text x={l.x} y={l.y} class="ax" class:unsicher={l.uns} text-anchor="middle" style="pointer-events:none">{l.t}</text>
  {/each}
</svg>
