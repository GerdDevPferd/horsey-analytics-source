<script lang="ts">
  import { platz } from '../lib/handy.svelte';
  // Auswertung › Fehler (Leon 19.12., bis 22.12. „Fehlerkarte“): Heatmap der Fehler je Feld, Fehlerquote je Zug,
  // davor die häufigsten Fehler je Repertoire
  import { t, zeigeSan } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import { ensureLoaded, berichtPartien } from '../lib/gamesRun.svelte';
  import PartienStand from '../lib/PartienStand.svelte';
  import NachrechnenStand from '../lib/NachrechnenStand.svelte';
  import LcFehlerListe from './LcFehlerListe.svelte';
  import * as FK from '../lib/fehlerKarte';
  import type { Role } from 'chessops/types';

  ensureLoaded().catch(() => {});
  const partien = $derived(berichtPartien()); // Leon 20.12.: Filter der Auswertung gelten auch hier
  const alle = $derived(FK.zuegeSammeln(partien));
  const bewertet = $derived(partien.filter((g) => FK.zuegeSammeln([g]).length).length);

  const gespeichert = (() => {
    try {
      return JSON.parse(localStorage.getItem('fk-filter') ?? '{}') as Partial<FK.Filter>;
    } catch {
      return {};
    }
  })();
  let f = $state<FK.Filter & { faerben: 'quote' | 'anzahl' }>({ seite: 'eigen', farbe: '', figur: '', phase: '', stufe: 'fehler', feld: 'nach', faerben: 'quote', ...gespeichert });
  $effect(() => localStorage.setItem('fk-filter', JSON.stringify(f)));

  const FIGUREN: [Role | '', string][] = [['', 'fk.alleFig'], ['pawn', 'fk.bauer'], ['knight', 'fk.springer'], ['bishop', 'fk.laeufer'], ['rook', 'fk.turm'], ['queen', 'fk.dame'], ['king', 'fk.koenig']];
  /** steht neben dem zugeklappten „Mehr Einstellungen“ */
  const abweichend = $derived([
    !!f.figur && t(FIGUREN.find(([k]) => k === f.figur)?.[1] as never),
    !!f.phase && t(`fk.${f.phase}` as never),
    f.stufe !== 'fehler' && t(`fk.${f.stufe}` as never),
    f.feld === 'von' && t('fk.von'),
    f.faerben === 'anzahl' && t('fk.nachAnzahl'),
  ]);
  /** Leitzahl: alle eigenen Züge, unabhängig von den Filtern der Karte */
  const eigene = $derived(FK.filtern(alle, { seite: 'eigen', farbe: '', figur: '', phase: '', stufe: 'fehler', feld: 'nach' }));
  const quoteGesamt = $derived(eigene.filter((x) => x.verlust >= FK.STUFEN.fehler).length / (eigene.length || 1));
  const auswahl = $derived(FK.filtern(alle, f));
  const karte = $derived(FK.felder(auswahl, f));
  // Liste sortierbar nach Spalten (Leon 20.12.)
  type Spalte = 'san' | 'n' | 'fehler' | 'quote';
  let sortK = $state<Spalte>('quote');
  let sortAuf = $state(false);
  function sortieren(k: Spalte) {
    sortAuf = sortK === k ? !sortAuf : k === 'san';
    sortK = k;
  }
  const liste = $derived(
    FK.zugListe(auswahl, f)
      .sort((a, b) => {
        const v = sortK === 'san' ? a.san.localeCompare(b.san) : a[sortK] - b[sortK];
        return (sortAuf ? v : -v) || b.n - a.n;
      })
      .slice(0, 40),
  );
  const pfeil = (k: Spalte) => (sortK === k ? (sortAuf ? ' ▲' : ' ▼') : '');

  // Hover über Feld oder Zeile: häufigste (Fehler-)Züge als Pfeile mit Figuren (Leon 20.12.)
  let hoverFeld = $state<string | null>(null);
  let hoverSan = $state<string | null>(null);
  const pfeile = $derived.by<FK.Pfeil[]>(() => {
    if (hoverFeld) return FK.haeufigsteZuege(auswahl, f, (x) => (f.feld === 'von' ? x.von : x.nach) === hoverFeld);
    if (hoverSan) return FK.haeufigsteZuege(auswahl, f, (x) => x.san === hoverSan);
    return [];
  });
  const maxFehler = $derived(Math.max(1, ...[...karte.values()].filter((c) => c.n >= 5).map((c) => c.fehler)));
  /** Mitte eines Feldes im 8×8-Raster (0–8) */
  const mitte = (sq: string): [number, number] => {
    const x = linien.indexOf(sq[0]);
    const y = reihen.indexOf(+sq[1]);
    return [x + 0.5, y + 0.5];
  };
  const linie = (p: FK.Pfeil) => {
    const [x1, y1] = mitte(p.von);
    const [x2, y2] = mitte(p.nach);
    const d = Math.hypot(x2 - x1, y2 - y1) || 1;
    const k = 0.42 / d;
    return { x1, y1, x2: x2 - (x2 - x1) * k, y2: y2 - (y2 - y1) * k };
  };
  const fehlerGesamt = $derived(auswahl.filter((x) => x.verlust >= FK.STUFEN[f.stufe]).length);
  const maxQuote = $derived(Math.max(0.0001, ...[...karte.values()].filter((c) => c.n >= 5).map((c) => c.fehler / c.n)));

  // Brett: Schwarz von unten, wenn nur Partien mit Schwarz gezeigt werden
  const schwarzUnten = $derived(f.farbe === 'black');
  const reihen = $derived(schwarzUnten ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1]);
  const linien = $derived(schwarzUnten ? 'hgfedcba'.split('') : 'abcdefgh'.split(''));

  function farbeVon(c: FK.Zelle | undefined): string {
    if (!c || c.n < 5) return 'transparent';
    const q = f.faerben === 'anzahl' ? c.fehler / maxFehler : c.fehler / c.n / maxQuote;
    return `color-mix(in srgb, #d32f2f ${Math.round(8 + 77 * q)}%, transparent)`;
  }
  const pz = (v: number) => `${Math.round(v * 100)} %`;
</script>

{#if eigene.length}
  <div class="leit"><b>{pz(quoteGesamt)}</b><span>{t('gz.fehler')}</span></div>
  <PartienStand n={bewertet} gesamt={partien.length} fehlt={[['ps.ohneBew', partien.length - bewertet]]} />
{/if}
<NachrechnenStand />
<!-- Leon 22.12.: die Liste steht vor der Karte -->
<LcFehlerListe {partien} stufe={f.stufe} />

<!-- Leon 20.12.: Brett an derselben Stelle wie überall, daneben die Optionen, ganz rechts die Zugliste -->
<div class="fk" class:eng={platz.b > 0 && platz.b < 1150} id="fehlerkarte">
  <div class="brett-sp">
    <div class="brett" role="img" aria-label={t('fk.titel')} onmouseleave={() => (hoverFeld = null)}>
      {#each reihen as r (r)}
        {#each linien as l, i (l)}
          {@const sq = l + r}
          {@const c = karte.get(sq)}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="feld" class:hell={(i + r) % 2 === (schwarzUnten ? 1 : 0)} class:hover={hoverFeld === sq} title={c ? t('fk.feldInfo', { sq, n: c.n, f: c.fehler, q: pz(c.fehler / c.n) }) : sq} onmouseenter={() => (hoverFeld = sq)}>
            <div class="farbe" style:background={farbeVon(c)}></div>
            {#if c && c.n >= 5}
              {#if f.faerben === 'anzahl'}<span class="q">{c.fehler}</span><span class="n">{pz(c.fehler / c.n)}</span>
              {:else}<span class="q">{pz(c.fehler / c.n)}</span><span class="n">{c.n}</span>{/if}
            {/if}
            {#if i === 0}<span class="kr">{r}</span>{/if}
            {#if r === reihen[7]}<span class="kl">{l}</span>{/if}
          </div>
        {/each}
      {/each}
      {#if pfeile.length}
        <div class="cg-wrap figuren" aria-hidden="true">
          {#each pfeile as p (p.von + p.nach + p.figur)}
            {@const [x, y] = mitte(p.von)}
            <piece class="{p.weiss ? 'white' : 'black'} {p.figur}" style:left="{(x - 0.5) * 12.5}%" style:top="{(y - 0.5) * 12.5}%"></piece>
          {/each}
        </div>
        <svg class="pfeile" viewBox="0 0 8 8" aria-hidden="true">
          <defs>
            <marker id="fk-spitze" orient="auto" markerUnits="userSpaceOnUse" markerWidth="0.5" markerHeight="0.5" refX="0.05" refY="0.25" overflow="visible"><path d="M0,0 V0.5 L0.4,0.25 Z" fill="#15781b" fill-opacity="0.85" /></marker>
            <marker id="fk-spitze-f" orient="auto" markerUnits="userSpaceOnUse" markerWidth="0.5" markerHeight="0.5" refX="0.05" refY="0.25" overflow="visible"><path d="M0,0 V0.5 L0.4,0.25 Z" fill="#b71c1c" fill-opacity="0.85" /></marker>
          </defs>
          {#each pfeile as p (p.von + p.nach + p.figur)}
            {@const li = linie(p)}
            {@const rot = p.fehler * 2 >= p.n}
            <line {...li} stroke={rot ? '#b71c1c' : '#15781b'} stroke-opacity="0.75" stroke-width={0.05 + 0.2 * p.anteil} marker-end="url(#{rot ? 'fk-spitze-f' : 'fk-spitze'})" />
          {/each}
        </svg>
      {/if}
    </div>
    {#if pfeile.length}
      <p class="muted klein pfeil-text">{pfeile.map((p) => `${p.von}–${p.nach} ${p.n}× (${pz(p.anteil)})${p.fehler ? ' · ' + t('fk.davonFehler', { n: p.fehler }) : ''}`).join(' | ')}</p>
    {:else if alle.length}
      <p class="muted klein pfeil-text">{t('fk.hoverTipp')}</p>
    {/if}
  </div>

  <div class="optionen">
    <div class="kopf"><h3>{t('fk.titel')}</h3><Help text={t('fk.hilfe')} /></div>
    <span class="seg">
      <button class:akt={f.seite === 'eigen'} onclick={() => (f.seite = 'eigen')}>{t('fk.eigen')}</button>
      <button class:akt={f.seite === 'gegner'} onclick={() => (f.seite = 'gegner')}>{t('fk.gegner')}</button>
    </span>
    <div class="fk-zeile">
    <span class="seg" title={t('gm.color')}>
      <button class:akt={f.farbe === ''} onclick={() => (f.farbe = '')}>{t('gm.both')}</button>
      <button class:akt={f.farbe === 'white'} title={t('ed.white')} onclick={() => (f.farbe = 'white')}>♔</button>
      <button class:akt={f.farbe === 'black'} title={t('ed.black')} onclick={() => (f.farbe = 'black')}>♚</button>
    </span>
    <Mehr {abweichend}>
    <div class="weitere">
    <label>{t('fk.figur')}
      <select bind:value={f.figur}>
        {#each FIGUREN as [k, l] (k)}<option value={k}>{t(l as never)}</option>{/each}
      </select>
    </label>
    <label>{t('fk.phase')}
      <select bind:value={f.phase}>
        <option value="">{t('fk.allePhasen')}</option>
        <option value="eroeffnung">{t('fk.eroeffnung')}</option>
        <option value="mittelspiel">{t('fk.mittelspiel')}</option>
        <option value="endspiel">{t('fk.endspiel')}</option>
      </select>
    </label>
    <label>{t('fk.stufe')}
      <select bind:value={f.stufe}>
        <option value="ungenau">{t('fk.ungenau')}</option>
        <option value="fehler">{t('fk.fehler')}</option>
        <option value="blunder">{t('fk.blunder')}</option>
      </select>
    </label>
    <span class="seg" title={t('fk.feldT')}>
      <button class:akt={f.feld === 'nach'} onclick={() => (f.feld = 'nach')}>{t('fk.nach')}</button>
      <button class:akt={f.feld === 'von'} onclick={() => (f.feld = 'von')}>{t('fk.von')}</button>
    </span>
    <span class="seg" title={t('fk.faerbenT')}>
      <button class:akt={f.faerben === 'quote'} onclick={() => (f.faerben = 'quote')}>{t('fk.nachQuote')}</button>
      <button class:akt={f.faerben === 'anzahl'} onclick={() => (f.faerben = 'anzahl')}>{t('fk.nachAnzahl')}</button>
    </span>
    </div>
    </Mehr>
    </div>
    {#if alle.length}
      <p class="muted klein">{t('fk.summe', { z: auswahl.length.toLocaleString(), f: fehlerGesamt.toLocaleString(), q: auswahl.length ? pz(fehlerGesamt / auswahl.length) : '–' })}</p>
    {/if}
  </div>

  <div class="zuege">
    <h3>{t('fk.zuegeT')}</h3>
    {#if !alle.length}
      <p class="muted">{t('fk.leer')}</p>
    {:else if liste.length}
      <table onmouseleave={() => (hoverSan = null)}>
        <thead>
          <tr>
            <th class="sort" onclick={() => sortieren('san')}>{t('fk.zug')}{pfeil('san')}</th>
            <th class="sort" onclick={() => sortieren('n')}>{t('fk.gespielt')}{pfeil('n')}</th>
            <th class="sort" onclick={() => sortieren('fehler')}>{t('fk.fehlerN')}{pfeil('fehler')}</th>
            <th class="sort" onclick={() => sortieren('quote')}>{t('fk.quote')}{pfeil('quote')}</th>
          </tr>
        </thead>
        <tbody>
          {#each liste as z (z.san)}
            <tr class:hover={hoverSan === z.san} onmouseenter={() => (hoverSan = z.san)}>
              <td class="san">{zeigeSan(z.san)}</td>
              <td>{z.n}</td>
              <td>{z.fehler}</td>
              <td><span class="balken"><i style:width={pz(z.quote)}></i></span> {pz(z.quote)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="muted klein">{t('fk.keineZuege')}</p>
    {/if}
  </div>
</div>

<style>
  .fk {
    margin-top: 16px;
    border-top: 1px solid var(--line);
    padding-top: 16px;
    --fit: min(var(--brett-fit), calc(var(--vh) - 170px));
    display: grid;
    grid-template-columns: auto minmax(200px, 240px) minmax(260px, 420px);
    gap: 8px 32px;
    justify-content: start;
    align-items: start;
  }
  .brett-sp {
    width: var(--fit);
    min-width: 280px;
  }
  .optionen,
  .weitere {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
  }
  .fk-zeile {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 8px;
    align-items: center;
  }
  .optionen label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 12.5px;
    color: var(--muted);
  }
  .optionen .kopf {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .pfeil-text {
    margin-top: 8px;
    min-height: 1.4em;
  }
  .figuren {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .figuren :global(piece) {
    opacity: 0.6;
  }
  .pfeile {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .feld.hover {
    outline: 2px solid #003088;
    outline-offset: -2px;
  }
  th.sort {
    cursor: pointer;
    user-select: none;
    white-space: nowrap;
  }
  th.sort:hover {
    color: var(--text);
  }
  tr.hover td {
    background: var(--accent-soft);
  }
  /* neben den Filtern zu schmal für drei Spalten */
  .fk.eng {
    grid-template-columns: auto minmax(200px, 1fr);
  }
  .fk.eng .zuege {
    grid-column: 1 / -1;
  }
  @media (max-width: 1200px) {
    .fk {
      grid-template-columns: auto minmax(200px, 1fr);
    }
    .zuege {
      grid-column: 1 / -1;
    }
  }
  @media (max-width: 700px) {
    .fk {
      grid-template-columns: minmax(0, 1fr);
    }
    .brett-sp {
      width: var(--brett-fit);
      min-width: 0;
    }
  }
  .seg {
    display: inline-flex;
  }
  .seg button {
    border-radius: 0;
    margin-left: -1px;
  }
  .seg button:first-child {
    border-radius: 6px 0 0 6px;
  }
  .seg button:last-child {
    border-radius: 0 6px 6px 0;
  }
  .seg button.akt {
    background: var(--accent);
    color: var(--accent-text);
    border-color: var(--accent);
  }
  .brett {
    position: relative;
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    aspect-ratio: 1;
    border: 1px solid var(--line);
  }
  .feld {
    position: relative;
    background: #b58863;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-variant-numeric: tabular-nums;
    color: #fff;
  }
  .feld.hell {
    background: #f0d9b5;
    color: #222;
  }
  .farbe {
    position: absolute;
    inset: 0;
  }
  .q {
    position: relative;
    font-size: 13px;
    font-weight: 600;
  }
  .n {
    position: relative;
    font-size: 10px;
    opacity: 0.75;
  }
  .kr,
  .kl {
    position: absolute;
    font-size: 10px;
    opacity: 0.7;
  }
  .kr {
    top: 2px;
    left: 3px;
  }
  .kl {
    bottom: 1px;
    right: 3px;
  }
  h3 {
    font-size: 14px;
    margin: 0 0 8px;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    text-align: left;
    padding: 3px 6px;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
  }
  th {
    font-weight: 500;
    color: var(--muted);
  }
  .san {
    font-weight: 600;
  }
  .balken {
    display: inline-block;
    width: 60px;
    height: 6px;
    background: color-mix(in srgb, var(--line) 70%, transparent);
    border-radius: 3px;
    overflow: hidden;
    vertical-align: middle;
  }
  .balken i {
    display: block;
    height: 100%;
    background: #d32f2f;
  }
  .muted {
    color: var(--muted);
  }
  .klein {
    font-size: 12.5px;
    margin: 0;
  }
</style>
