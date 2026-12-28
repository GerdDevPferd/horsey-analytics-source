<script lang="ts">
  // Gestapelte Säulen (stapel_svg im alten Programm). Säulen mit Index ≤ hellBis werden blasser gezeichnet.
  type Serie = { name: string; color: string; werte: (number | null)[] };
  import { grafikBreite } from '../handy.svelte';
  let {
    labels,
    serien,
    einheit = '',
    hoehe = 170,
    breite: pc = 880,
    hellBis = -1,
    leer = '',
  }: { labels: string[]; serien: Serie[]; einheit?: string; hoehe?: number; breite?: number; hellBis?: number; leer?: string } = $props();
  const breite = $derived(grafikBreite(pc));
  const L = 34;
  const R = 6;
  const O = 8;
  const U = 18;
  const n = $derived(labels.length);
  const summen = $derived(labels.map((_, i) => serien.reduce((a, s) => a + (s.werte[i] ?? 0), 0)));
  const hi = $derived(Math.max(0, ...summen));
  const x = (i: number) => L + ((breite - L - R) * (i + 0.5)) / n;
  const y = (v: number) => O + (hoehe - O - U) * (1 - v / hi);
  const bw = $derived(Math.max(1.5, ((breite - L - R) / n) * 0.72));
  const achse = $derived.by(() => {
    // schmal: nur so viele Beschriftungen, wie nebeneinander passen
    const platz = ((breite - L - R) / n) || 1;
    const text = Math.max(0, ...labels.map((l) => l.length)) * 5.5 + 8;
    const schritt = Math.max(1, Math.round(n / 6), breite < pc ? Math.ceil(text / platz) : 1);
    const out: number[] = [];
    for (let i = 0; i < n; i += schritt) out.push(i);
    out.pop();
    out.push(n - 1);
    return out;
  });
  const saeulen = $derived(
    labels.map((lab, i) => {
      let unten = 0;
      const tip = [`${lab}: ${Math.round(summen[i])} ${einheit}`];
      const teile: { y: number; h: number; c: string }[] = [];
      for (const s of serien) {
        const v = s.werte[i] ?? 0;
        if (v <= 0) continue;
        tip.push(`${s.name}: ${Math.round(v)}`);
        teile.push({ y: y(unten + v), h: Math.max(0.5, y(unten) - y(unten + v)), c: s.color });
        unten += v;
      }
      return { teile, tip: tip.join('\n') };
    }),
  );
</script>

{#if !n || hi <= 0}
  <div class="klein leer">{leer}</div>
{:else}
  <svg viewBox="0 0 {breite} {hoehe}" class="lg" preserveAspectRatio="none" style="height:{hoehe}px" role="img">
    {#each [0, hi / 2, hi] as v}
      <line x1={L} x2={breite - R} y1={y(v)} y2={y(v)} stroke="currentColor" opacity=".12" />
      <text x={L - 4} y={y(v) + 3.5} text-anchor="end" class="ax">{Math.round(v)}</text>
    {/each}
    {#each achse as i}
      <text x={breite < pc && i === n - 1 ? breite : x(i)} y={hoehe - 4} text-anchor={breite < pc && i === n - 1 ? 'end' : 'middle'} class="ax">{labels[i]}</text>
    {/each}
    {#each saeulen as s, i}
      {#if s.teile.length}
        <g opacity={i <= hellBis ? 0.45 : 1}>
          <title>{s.tip}</title>
          {#each s.teile as tl}<rect x={x(i) - bw / 2} y={tl.y} width={bw} height={tl.h} fill={tl.c} />{/each}
        </g>
      {/if}
    {/each}
  </svg>
  <div class="leg">{#each serien as s}<span><i style:background={s.color}></i>{s.name}</span>{/each}</div>
{/if}

<style>
  .lg { width: 100%; display: block; overflow: visible; }
  .ax { font-size: 10px; fill: var(--muted); }
  .leer { padding: 32px 0; text-align: center; color: var(--muted); font-size: 12.5px; }
  .leg { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; color: var(--muted); margin-top: 4px; }
  .leg i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
</style>
