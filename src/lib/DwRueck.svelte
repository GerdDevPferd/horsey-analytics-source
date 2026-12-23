<script lang="ts">
  // Einen bearbeiteten Abschnitt noch einmal ansehen (Leon 23.12.): jede Aufgabe mit Stellung, Lösung und Erklärung
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import DwRahmen from './DwRahmen.svelte';
  import * as DW from './durcharbeiten';
  import { t } from './i18n.svelte';

  let { eintraege, v, seite, naechster, onweiter }: { eintraege: DW.Rueck[]; v: DW.Verlauf; seite: 'white' | 'black'; naechster: string; onweiter: () => void } = $props();
  let i = $state(0);
  const e = $derived(eintraege[Math.min(i, eintraege.length - 1)]);
  /** gezeigte Halbzüge; ohne Blättern die Stellung der Aufgabe */
  let geblaettert = $state<number | null>(null);
  const ply = $derived(geblaettert ?? e.ply);
  const linie = $derived(e.linie ? DW.linieSpielen(e.linie.fen, e.linie.zuege) : v);
  const letzter = $derived(ply > 0 ? linie.uci[ply - 1] : e.linie?.letzter);
  const pfeile = $derived.by((): DrawShape[] => (ply === e.ply ? e.pfeile.map(([u, brush]) => ({ orig: u.slice(0, 2) as never, dest: u.slice(2, 4) as never, brush })) : []));
  function zeigen(n: number) {
    i = n;
    geblaettert = null;
  }
</script>

<DwRahmen fen={linie.fens[ply]} seite={e.linie?.seite ?? seite} {letzter} shapes={pfeile} san={linie.san} {ply} ab={e.linie?.ab} onply={(n) => (geblaettert = n)}>
  {#if eintraege.length > 1}
    <div class="eintraege">
      {#each eintraege as x, n (n)}
        <button type="button" class:akt={n === i} class:ok={x.ok} class:nein={x.ok === false} aria-pressed={n === i} onclick={() => zeigen(n)}>{x.ok ? '✓' : '✗'} {x.name}</button>
      {/each}
    </div>
  {/if}
  <p class="aufgabe">{e.name}</p>
  {#each e.texte as x, n (n)}<p class={n ? 'erkl' : 'meldung'} class:ok={!n && e.ok} class:nein={!n && e.ok === false}>{x}</p>{/each}
  <div class="knoepfe"><button type="button" class="primary" onclick={onweiter}>{t('dw.zurueckZu', { s: naechster })}</button></div>
</DwRahmen>

<style>
  .eintraege {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 12px;
  }
  .eintraege .ok {
    color: #2e7d32;
  }
  .eintraege .nein {
    color: #c62828;
  }
  .eintraege .akt {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
</style>
