<script lang="ts">
  // Auswertung › Fehlerkarte (Leon 19.12.): Heatmap der Fehler je Feld und Fehlerquote je Zug
  import { t, zeigeSan } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import { run, ensureLoaded } from '../lib/gamesRun.svelte';
  import * as FK from '../lib/fehlerKarte';
  import type { Role } from 'chessops/types';

  ensureLoaded().catch(() => {});
  const alle = $derived.by(() => {
    void run.version;
    return FK.zuegeSammeln(Object.values(run.data?.partien ?? {}));
  });

  const gespeichert = (() => {
    try {
      return JSON.parse(localStorage.getItem('fk-filter') ?? '{}') as Partial<FK.Filter>;
    } catch {
      return {};
    }
  })();
  let f = $state<FK.Filter>({ seite: 'eigen', farbe: '', figur: '', phase: '', stufe: 'fehler', feld: 'nach', ...gespeichert });
  $effect(() => localStorage.setItem('fk-filter', JSON.stringify(f)));

  const auswahl = $derived(FK.filtern(alle, f));
  const karte = $derived(FK.felder(auswahl, f));
  const liste = $derived(FK.zugListe(auswahl, f).slice(0, 25));
  const fehlerGesamt = $derived(auswahl.filter((x) => x.verlust >= FK.STUFEN[f.stufe]).length);
  const maxQuote = $derived(Math.max(0.0001, ...[...karte.values()].filter((c) => c.n >= 5).map((c) => c.fehler / c.n)));

  // Brett: Schwarz von unten, wenn nur Partien mit Schwarz gezeigt werden
  const schwarzUnten = $derived(f.farbe === 'black');
  const reihen = $derived(schwarzUnten ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1]);
  const linien = $derived(schwarzUnten ? 'hgfedcba'.split('') : 'abcdefgh'.split(''));
  const FIGUREN: [Role | '', string][] = [['', 'fk.alleFig'], ['pawn', 'fk.bauer'], ['knight', 'fk.springer'], ['bishop', 'fk.laeufer'], ['rook', 'fk.turm'], ['queen', 'fk.dame'], ['king', 'fk.koenig']];

  function farbeVon(c: FK.Zelle | undefined): string {
    if (!c || c.n < 5) return 'transparent';
    const q = c.fehler / c.n / maxQuote;
    return `color-mix(in srgb, #d32f2f ${Math.round(8 + 77 * q)}%, transparent)`;
  }
  const pz = (v: number) => `${Math.round(v * 100)} %`;
</script>

<div class="fk">
  <div class="filter">
    <span class="seg">
      <button class:akt={f.seite === 'eigen'} onclick={() => (f.seite = 'eigen')}>{t('fk.eigen')}</button>
      <button class:akt={f.seite === 'gegner'} onclick={() => (f.seite = 'gegner')}>{t('fk.gegner')}</button>
    </span>
    <span class="seg" title={t('gm.color')}>
      <button class:akt={f.farbe === ''} onclick={() => (f.farbe = '')}>{t('gm.both')}</button>
      <button class:akt={f.farbe === 'white'} title={t('ed.white')} onclick={() => (f.farbe = 'white')}>♔</button>
      <button class:akt={f.farbe === 'black'} title={t('ed.black')} onclick={() => (f.farbe = 'black')}>♚</button>
    </span>
    <select bind:value={f.figur} aria-label={t('fk.figur')}>
      {#each FIGUREN as [k, l] (k)}<option value={k}>{t(l as never)}</option>{/each}
    </select>
    <select bind:value={f.phase} aria-label={t('fk.phase')}>
      <option value="">{t('fk.allePhasen')}</option>
      <option value="eroeffnung">{t('fk.eroeffnung')}</option>
      <option value="mittelspiel">{t('fk.mittelspiel')}</option>
      <option value="endspiel">{t('fk.endspiel')}</option>
    </select>
    <select bind:value={f.stufe} aria-label={t('fk.stufe')}>
      <option value="ungenau">{t('fk.ungenau')}</option>
      <option value="fehler">{t('fk.fehler')}</option>
      <option value="blunder">{t('fk.blunder')}</option>
    </select>
    <span class="seg" title={t('fk.feldT')}>
      <button class:akt={f.feld === 'nach'} onclick={() => (f.feld = 'nach')}>{t('fk.nach')}</button>
      <button class:akt={f.feld === 'von'} onclick={() => (f.feld = 'von')}>{t('fk.von')}</button>
    </span>
    <Help text={t('fk.hilfe')} />
  </div>

  {#if !alle.length}
    <p class="muted">{t('fk.leer')}</p>
  {:else}
    <p class="muted klein">{t('fk.summe', { z: auswahl.length.toLocaleString(), f: fehlerGesamt.toLocaleString(), q: auswahl.length ? pz(fehlerGesamt / auswahl.length) : '–' })}</p>
    <div class="raster">
      <div class="brett" role="img" aria-label={t('fk.titel')}>
        {#each reihen as r (r)}
          {#each linien as l, i (l)}
            {@const sq = l + r}
            {@const c = karte.get(sq)}
            <div class="feld" class:hell={(i + r) % 2 === (schwarzUnten ? 1 : 0)} title={c ? t('fk.feldInfo', { sq, n: c.n, f: c.fehler, q: pz(c.fehler / c.n) }) : sq}>
              <div class="farbe" style:background={farbeVon(c)}></div>
              {#if c && c.n >= 5}<span class="q">{pz(c.fehler / c.n)}</span><span class="n">{c.n}</span>{/if}
              {#if i === 0}<span class="kr">{r}</span>{/if}
              {#if r === reihen[7]}<span class="kl">{l}</span>{/if}
            </div>
          {/each}
        {/each}
      </div>
      <div class="zuege">
        <h3>{t('fk.zuegeT')}</h3>
        {#if liste.length}
          <table>
            <thead><tr><th>{t('fk.zug')}</th><th>{t('fk.gespielt')}</th><th>{t('fk.fehlerN')}</th><th>{t('fk.quote')}</th></tr></thead>
            <tbody>
              {#each liste as z (z.san)}
                <tr>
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
  {/if}
</div>

<style>
  .fk {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .filter {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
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
  .raster {
    display: grid;
    grid-template-columns: minmax(280px, 520px) minmax(260px, 420px);
    gap: 28px;
    align-items: start;
  }
  @media (max-width: 900px) {
    .raster {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .brett {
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
    margin: 0 0 6px;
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
