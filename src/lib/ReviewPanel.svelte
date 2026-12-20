<script lang="ts">
  import { starte } from './prozesse.svelte';
  // Partie-Review (Idee aus Ruru): Gewinnchance-Kurve, Genauigkeit je Seite, Ungenauigkeiten/Fehler/Patzer.
  import { onDestroy } from 'svelte';
  import { Engine } from './engine';
  import { Chess } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';
  import type { Knoten } from './analysis';
  import * as R from './review';
  import { t } from './i18n.svelte';

  interface Props {
    N: (Knoten | null)[];
    akt: number;
    review: R.ReviewDaten | undefined;
    erg: R.ReviewErgebnis;
    onwaehle: (id: number) => void;
    onaendern: (r: R.ReviewDaten | undefined) => void;
    /** Klartext zum aktuellen Zug (Leon 20.12.) */
    erkl?: R.Erklaerung | null;
  }
  let { N, akt, review, erg, onwaehle, onaendern, erkl = null }: Props = $props();

  let sek = $state(Number(localStorage.getItem('rv-sek') ?? 1) || 1);
  let laeuft = $state(false);
  let fortschritt = $state({ n: 0, von: 0 });
  let abbruch = false;
  let eng: Engine | null = null;
  onDestroy(() => {
    abbruch = true;
    eng?.destroy();
  });

  async function starten() {
    localStorage.setItem('rv-sek', String(sek));
    const ids = R.hauptlinie(N);
    // gleiche Rechenzeit: schon bewertete Stellungen behalten
    const d: R.ReviewDaten = review && review.sek === sek ? { sek, cp: { ...review.cp }, best: { ...(review.best ?? {}) }, zweit: { ...(review.zweit ?? {}) } } : { sek, cp: {}, best: {}, zweit: {} };
    // ab 20.12. auch bester Zug und zweitbeste Fortsetzung (für Brillant/Großartig und die Erklärungen)
    const offen = ids.filter((id) => d.cp[id] === undefined || (d.best![id] === undefined && !endstellung(N[id]?.f)));
    laeuft = true;
    abbruch = false;
    fortschritt = { n: 0, von: offen.length };
    const pr = starte(t('rv.titel'), () => (abbruch = true));
    eng ??= new Engine();
    await eng.whenReady();
    for (const id of offen) {
      if (abbruch) break;
      pr.status(`${fortschritt.n}/${fortschritt.von}`);
      const kn = N[id];
      if (!kn) continue;
      const r = await eng.evalOnce(kn.f, Math.round(sek * 1000), undefined, 2);
      // Matt/Patt ohne Zug: Stockfish meldet keinen besten Zug
      d.cp[id] = r.best ? r.cp : matt(kn.f);
      if (r.best) d.best![id] = r.best;
      if (r.lines[1]) d.zweit![id] = r.lines[1].cp;
      fortschritt.n++;
      onaendern({ sek, cp: { ...d.cp }, best: { ...d.best }, zweit: { ...d.zweit } });
    }
    pr.fertig(abbruch ? t('pr.abgebrochen') : `${fortschritt.n}/${fortschritt.von}`);
    laeuft = false;
  }
  function endstellung(fen: string | undefined): boolean {
    if (!fen) return true;
    const p = Chess.fromSetup(parseFen(fen).unwrap());
    return p.isOk ? p.value.isEnd() : true;
  }
  // Endstellung ohne legalen Zug: Matt (Seite am Zug verliert) oder Patt (0); Stockfish liefert dann 0 bzw. mate 0
  function matt(fen: string): number {
    const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    if (!p.isCheckmate()) return 0;
    return p.turn === 'white' ? -10000 : 10000;
  }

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
  const FARBE: Record<string, string> = { ungenau: '#56b4e9', fehler: '#e69f00', patzer: '#df5353', brillant: R.LABEL_FARBE.brillant, grossartig: R.LABEL_FARBE.grossartig };
  const LNAME = (l: string) => t(('rv.l.' + l) as never);
  const PHASEN = ['eroeffnung', 'mittelspiel', 'endspiel'] as const;
  function klick(e: MouseEvent) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (erg.kurve.length - 1));
    const id = erg.ids[Math.max(0, Math.min(erg.ids.length - 1, i))];
    if (id !== undefined) onwaehle(id);
  }
  const pz = (x: number | null) => (x === null ? '–' : x.toFixed(1).replace('.', t('rv.komma')) + ' %');
  const hatDaten = $derived(erg.kurve.some((x) => x !== null));
</script>

<section class="panel review">
  <header>
    <h2>{t('rv.titel')}</h2>
    <select class="small" bind:value={sek} disabled={laeuft} title={t('rv.sekT')}>
      {#each [0.3, 0.5, 1, 2, 5] as s}<option value={s}>{t('rv.sek', { n: String(s).replace('.', t('rv.komma')) })}</option>{/each}
    </select>
    {#if laeuft}
      <span class="muted small">{fortschritt.n}/{fortschritt.von}</span>
      <button type="button" class="small" onclick={() => (abbruch = true)}>{t('rv.stop')}</button>
    {:else}
      <button type="button" class="small primary" disabled={erg.ids.length < 2} onclick={starten} title={t('rv.startT')}>{hatDaten && !erg.vollstaendig ? t('rv.weiter') : t('rv.start')}</button>
      {#if hatDaten}<button type="button" class="small" title={t('rv.wegT')} onclick={() => onaendern(undefined)}>×</button>{/if}
    {/if}
  </header>
  {#if hatDaten}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <svg viewBox="0 0 {B} {H}" preserveAspectRatio="none" class="kurve" onclick={klick}>
      <rect x="0" y="0" width={B} height={H} class="hg" />
      <polygon points={flaeche} class="weiss" />
      <line x1="0" x2={B} y1={H / 2} y2={H / 2} class="mitte" />
      {#if aktIdx >= 0}<line x1={aktIdx * xs} x2={aktIdx * xs} y1="0" y2={H} class="akt" />{/if}
    </svg>
    <!-- Leon 20.12.: Punkte auf der Kurve an Fehlern, Brillanten und großartigen Zügen; Klick springt hin -->
    <div class="punkte">
      {#each erg.zuege as z (z.id)}
        {@const art = z.urteil ?? z.extra}
        {#if art}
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
    {#if erkl}
      <p class="erkl"><span class="pkt" style:background={R.LABEL_FARBE[erkl.label]}></span><b>{LNAME(erkl.label)}</b> {erkl.text}</p>
    {/if}
    {#if !erg.vollstaendig && !laeuft}<p class="muted small">{t('rv.unvollst')}</p>{/if}
  {:else if !laeuft}
    <p class="muted small">{t('rv.leer')}</p>
  {/if}
</section>

<style>
  header {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 15px;
    margin: 0 4px 0 0;
  }
  .small {
    font-size: 12px;
    padding: 1px 6px;
  }
  .punkte {
    position: relative;
    height: 90px;
    margin-top: -90px;
    pointer-events: none;
  }
  .pk {
    position: absolute;
    width: 9px;
    height: 9px;
    padding: 0;
    border-radius: 50%;
    border: 1.5px solid #fff;
    transform: translate(-50%, -50%);
    cursor: pointer;
    pointer-events: auto;
    min-height: 0;
  }
  .pk.akt {
    width: 13px;
    height: 13px;
    box-shadow: 0 0 0 2px var(--accent);
  }
  .ph {
    margin-top: 2px;
    font-size: 12.5px;
  }
  .erkl {
    margin: 8px 0 0;
    font-size: 13px;
    line-height: 1.45;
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
    margin-top: 6px;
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
    margin-right: 5px;
  }
</style>
