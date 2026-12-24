<script lang="ts">
  // Ergebnis der Review: Verlaufskurve mit Punkten, Genauigkeit, Zahl der Fehler, Genauigkeit je Phase.
  // Im Stockfish-Tab des Analysebretts und im letzten Abschnitt von „Partie durcharbeiten“.
  import type { Knoten } from './analysis';
  import * as R from './review';
  import { t } from './i18n.svelte';

  interface Props {
    N: (Knoten | null)[];
    akt: number;
    erg: R.ReviewErgebnis;
    onwaehle: (id: number) => void;
    /** Punkte auf der Kurve (Leon 21.12.: letzter Buchzug und eigene Züge mit Bewertung) */
    punkte?: { id: number; label: R.Label }[];
  }
  let { N, akt, erg, onwaehle, punkte = [] }: Props = $props();

  // Kurve
  const B = 300;
  const H = 90;
  const xs = $derived(erg.kurve.length > 1 ? B / (erg.kurve.length - 1) : B);
  const pfad = $derived.by(() => {
    const p: string[] = [];
    erg.kurve.forEach((w, i) => {
      if (w === null) return;
      p.push(`${(i * xs).toFixed(1)},${(H - (w / 100) * H).toFixed(1)}`);
    });
    return p;
  });
  const flaeche = $derived(pfad.length ? `0,${H} ${pfad.join(' ')} ${pfad[pfad.length - 1].split(',')[0]},${H}` : '');
  const aktIdx = $derived(erg.ids.indexOf(akt));
  const FARBE: Record<string, string> = R.LABEL_FARBE;
  const LNAME = (l: string) => t(('rv.l.' + l) as never);
  const PHASEN = ['eroeffnung', 'mittelspiel', 'endspiel'] as const;
  function klick(e: MouseEvent) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (erg.kurve.length - 1));
    const id = erg.ids[Math.max(0, Math.min(erg.ids.length - 1, i))];
    if (id !== undefined) onwaehle(id);
  }
  const pz = (x: number | null) => (x === null ? '–' : x.toFixed(1).replace('.', t('rv.komma')) + ' %');
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<svg viewBox="0 0 {B} {H}" preserveAspectRatio="none" class="kurve" onclick={klick}>
  <rect x="0" y="0" width={B} height={H} class="hg" />
  <polygon points={flaeche} class="weiss" />
  <line x1="0" x2={B} y1={H / 2} y2={H / 2} class="mitte" />
  {#if aktIdx >= 0}<line x1={aktIdx * xs} x2={aktIdx * xs} y1="0" y2={H} class="akt" />{/if}
</svg>
<!-- Leon 20.12.: Punkte auf der Kurve an Fehlern, Brillanten und großartigen Zügen; Klick springt hin -->
<div class="punkte">
  {#each punkte as pkt (pkt.id)}
    {@const z = erg.zuege.find((x) => x.id === pkt.id)!}
    {@const art = pkt.label}
    {#if z}
      {@const i = erg.ids.indexOf(z.id)}
      <button
        type="button"
        class="pk"
        class:akt={z.id === akt}
        style:left="{(i / Math.max(1, erg.kurve.length - 1)) * 100}%"
        style:top="{100 - (erg.kurve[i] ?? 50)}%"
        style:background={FARBE[art]}
        title="{Math.ceil(i / 2)}{z.weiss ? '.' : '…'} {N[z.id]?.s ?? ''}: {LNAME(art)}"
        aria-label={LNAME(art)}
        onclick={() => onwaehle(z.id)}
      ></button>
    {/if}
  {/each}
</div>
<table class="gn">
  <thead><tr><th></th><th>{t('rv.weiss')}</th><th>{t('rv.schwarz')}</th></tr></thead>
  <tbody>
    <tr><td>{t('rv.genau')}</td><td><b>{pz(erg.genauigkeit.weiss)}</b></td><td><b>{pz(erg.genauigkeit.schwarz)}</b></td></tr>
    {#each ['ungenau', 'fehler', 'patzer'] as const as u (u)}
      <tr><td><span class="pkt" style:background={FARBE[u]}></span>{t(('rv.' + u) as never)} <span class="muted">{R.URTEIL_ZEICHEN[u]}</span></td><td>{erg.zaehl.weiss[u]}</td><td>{erg.zaehl.schwarz[u]}</td></tr>
    {/each}
  </tbody>
</table>
<!-- Genauigkeit je Partiephase (Leon 20.12.) -->
{#if PHASEN.some((ph) => erg.phasen[ph].weiss !== null || erg.phasen[ph].schwarz !== null)}
  <table class="gn ph">
    <tbody>
      {#each PHASEN as ph (ph)}
        {#if erg.phasen[ph].weiss !== null || erg.phasen[ph].schwarz !== null}
          <tr><td class="muted">{t(('rv.ph.' + ph) as never)}</td><td>{pz(erg.phasen[ph].weiss)}</td><td>{pz(erg.phasen[ph].schwarz)}</td></tr>
        {/if}
      {/each}
    </tbody>
  </table>
{/if}

<style>
  .punkte {
    position: relative;
    height: 90px;
    margin-top: -90px;
    pointer-events: none;
  }
  /* Leon 21.12.: alle Punkte gleich groß und kreisrund, Rand in der dunklen Farbe der Kurve */
  .pk {
    position: absolute;
    box-sizing: border-box;
    width: 11px;
    height: 11px;
    min-width: 0;
    min-height: 0;
    max-width: none;
    padding: 0;
    margin: 0;
    flex: none;
    aspect-ratio: 1;
    border-radius: 50%;
    border: 2px solid #403d39;
    transform: translate(-50%, -50%);
    cursor: pointer;
    pointer-events: auto;
    line-height: 0;
    font-size: 0;
  }
  .pk.akt {
    outline: 2px solid var(--accent);
    outline-offset: 0;
  }
  .ph {
    margin-top: 2px;
    font-size: 12.5px;
  }
  .kurve {
    width: 100%;
    height: 90px;
    margin-top: 8px;
    cursor: pointer;
    border-radius: 4px;
    display: block;
  }
  .hg {
    fill: #403d39;
  }
  .weiss {
    fill: #e8e8e8;
  }
  .mitte {
    stroke: #888;
    stroke-width: 0.5;
    vector-effect: non-scaling-stroke;
  }
  .akt {
    stroke: var(--accent);
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }
  .gn {
    width: 100%;
    margin-top: 8px;
    font-size: 13px;
    border-collapse: collapse;
  }
  .gn th,
  .gn td {
    text-align: right;
    padding: 1px 4px;
  }
  .gn th:first-child,
  .gn td:first-child {
    text-align: left;
  }
  .pkt {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    margin-right: 4px;
  }
</style>
