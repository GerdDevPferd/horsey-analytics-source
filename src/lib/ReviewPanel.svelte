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
  }
  let { N, akt, review, erg, onwaehle, onaendern }: Props = $props();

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
    const d: R.ReviewDaten = review && review.sek === sek ? { sek, cp: { ...review.cp } } : { sek, cp: {} };
    const offen = ids.filter((id) => d.cp[id] === undefined);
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
      const r = await eng.evalOnce(kn.f, Math.round(sek * 1000));
      // Matt/Patt ohne Zug: Stockfish meldet keinen besten Zug
      d.cp[id] = r.best ? r.cp : matt(kn.f);
      fortschritt.n++;
      onaendern({ sek, cp: { ...d.cp } });
    }
    pr.fertig(abbruch ? t('pr.abgebrochen') : `${fortschritt.n}/${fortschritt.von}`);
    laeuft = false;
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
  const FARBE: Record<string, string> = { ungenau: '#56b4e9', fehler: '#e69f00', patzer: '#df5353' };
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
      {#each erg.zuege as z (z.id)}
        {#if z.urteil}
          {@const i = erg.ids.indexOf(z.id)}
          <circle cx={i * xs} cy={H - ((erg.kurve[i] ?? 50) / 100) * H} r="3" fill={FARBE[z.urteil]} vector-effect="non-scaling-stroke" />
        {/if}
      {/each}
    </svg>
    <table class="gn">
      <thead><tr><th></th><th>{t('rv.weiss')}</th><th>{t('rv.schwarz')}</th></tr></thead>
      <tbody>
        <tr><td>{t('rv.genau')}</td><td><b>{pz(erg.genauigkeit.weiss)}</b></td><td><b>{pz(erg.genauigkeit.schwarz)}</b></td></tr>
        {#each ['ungenau', 'fehler', 'patzer'] as const as u (u)}
          <tr><td><span class="pkt" style:background={FARBE[u]}></span>{t(('rv.' + u) as never)} <span class="muted">{R.URTEIL_ZEICHEN[u]}</span></td><td>{erg.zaehl.weiss[u]}</td><td>{erg.zaehl.schwarz[u]}</td></tr>
        {/each}
      </tbody>
    </table>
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
