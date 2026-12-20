<script lang="ts">
  // Zugquelle „Eigene Datenbanken“ (Leon 19.12., Punkt 19): Auswahl einer Datenbank oder eines Labels,
  // Züge mit Statistik wie bei Lichess, darunter Partien, die die Stellung erreicht haben; Verwaltung aufklappbar.
  import type { Position } from 'chessops/chess';
  import type { Move } from 'chessops/types';
  import { parseUci } from 'chessops/util';
  import { t, zeigeSan } from './i18n.svelte';
  import { ask, message } from './dialog.svelte';
  import { openInAnalysis } from './analysis';
  import * as E from './eigeneDbs.svelte';

  interface Props {
    pos: Position;
    known?: string[];
    onplay?: (m: Move) => void;
    onhover?: (uci: string | null) => void;
    onpartie?: (startFen: string, ucis: string[], bis: number, name: string, dreh: boolean) => void;
    ls?: string;
  }
  let { pos, known = [], onplay, onhover, onpartie, ls = 'ed' }: Props = $props();

  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  // svelte-ignore state_referenced_locally
  let auswahl = $state(localStorage.getItem(ls + '-edb') ?? '');
  let verwalten = $state(false);
  let result = $state<Awaited<ReturnType<typeof E.zuegeAn>>>(null);
  let laedt = $state(false);
  let fehler = $state('');

  E.laden().then(() => {
    if (!E.idsDerAuswahl(auswahl).length) auswahl = E.edb.liste[0] ? 'db:' + E.edb.liste[0].id : '';
    if (!E.edb.liste.length) verwalten = true;
  });

  $effect(() => {
    const p = pos;
    const a = auswahl;
    void E.edb.liste;
    let weg = false;
    result = null;
    fehler = '';
    if (!a) return;
    laedt = true;
    const timer = setTimeout(async () => {
      try {
        const r = await E.zuegeAn(p, a);
        if (!weg) result = r;
      } catch (e) {
        if (!weg) fehler = String((e as Error).message ?? e);
      } finally {
        if (!weg) laedt = false;
      }
    }, 150);
    return () => {
      weg = true;
      clearTimeout(timer);
    };
  });
  function waehlen() {
    localStorage.setItem(ls + '-edb', auswahl);
  }

  const total = (r: { white: number; draws: number; black: number }) => r.white + r.draws + r.black;
  const pct = (a: number, n: number) => (n ? Math.round((a * 100) / n) : 0);
  const fmt = (n: number) => n.toLocaleString(navigator.language);
  const strip = (s: string) => s.replace(/[+#!?]/g, '');
  const ply = $derived((pos.fullmoves - 1) * 2 + (pos.turn === 'black' ? 1 : 0));

  function oeffnen(g: E.DbPartie) {
    const name = `${g.weiss} – ${g.schwarz}${g.datum ? ' ' + g.datum.slice(0, 4) : ''}`;
    (onpartie ?? ((s, u, b, n, d) => openInAnalysis(s, u, b, n, d)))(START, E.ucisVon(g.zuege), ply, name, pos.turn === 'black');
  }

  // ---------------------------------------------------------------- Verwaltung
  let neuName = $state('');
  let ziel = $state('neu');
  let einlesen = $state('');
  let dateiFeld = $state<HTMLInputElement>();
  async function importieren() {
    const files = [...(dateiFeld?.files ?? [])];
    if (!files.length) return;
    einlesen = t('edb.liest', { n: 0 });
    try {
      const ps = await E.pgnEinlesen(files, (n) => (einlesen = t('edb.liest', { n: fmt(n) })));
      if (!ps.length) {
        message(t('edb.leer'));
        return;
      }
      if (ziel === 'neu') {
        const m = await E.anlegen(neuName.trim() || files[0].name.replace(/\.pgn$/i, ''), ps);
        auswahl = 'db:' + m.id;
        waehlen();
      } else await E.hinzufuegen(ziel, ps);
      neuName = '';
      if (dateiFeld) dateiFeld.value = '';
      message(t('edb.fertig', { n: fmt(ps.length) }) + (ps.length >= E.MAX_PARTIEN ? ' ' + t('edb.max', { n: fmt(E.MAX_PARTIEN) }) : ''));
    } finally {
      einlesen = '';
    }
  }
  async function loeschen(d: E.DbMeta) {
    if (!(await ask(t('edb.loeschenF', { name: d.name }), t('edb.loeschen'), undefined, undefined, true))) return;
    await E.loeschen(d.id);
    if (E.idsDerAuswahl(auswahl).length === 0) auswahl = E.edb.liste[0] ? 'db:' + E.edb.liste[0].id : '';
    waehlen();
  }
  async function exportieren(d: E.DbMeta) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([await E.alsPgn(d.id)], { type: 'application/x-chess-pgn' }));
    a.download = `${d.name}.pgn`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const labelsText = (d: E.DbMeta) => d.labels.join(', ');
  const labelsAus = (s: string) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))];
</script>

<section class="panel edb">
  <header>
    {#if E.edb.liste.length}
      <select class="quelle" title={t('edb.auswahlT')} bind:value={auswahl} onchange={waehlen}>
        <optgroup label={t('edb.dbs')}>
          {#each E.edb.liste as d (d.id)}<option value={'db:' + d.id}>{d.name} ({fmt(d.n)})</option>{/each}
        </optgroup>
        {#if E.alleLabels().length}
          <optgroup label={t('edb.labels')}>
            {#each E.alleLabels() as l}<option value={'lb:' + l}>🏷 {l}</option>{/each}
          </optgroup>
        {/if}
      </select>
    {:else}
      <h2>{t('edb.titel')}</h2>
    {/if}
    <button class="small" class:an={verwalten} onclick={() => (verwalten = !verwalten)}>{t('edb.verwalten')} ▾</button>
    {#if laedt}<span class="muted">…</span>{/if}
    {#if result}<span class="muted total">{fmt(total(result))} {t('ex.games')}</span>{/if}
  </header>

  {#if verwalten}
    <div class="verw">
      {#if !E.edb.liste.length}<p class="muted">{t('edb.keine')}</p>{/if}
      {#each E.edb.liste as d (d.id)}
        <div class="db-zeile">
          <input class="name" value={d.name} title={t('edb.nameT')} onchange={(e) => E.aendern(d.id, { name: e.currentTarget.value.trim() || d.name })} />
          <input class="lb" value={labelsText(d)} placeholder={t('edb.labelsPh')} title={t('edb.labelsT')} onchange={(e) => E.aendern(d.id, { labels: labelsAus(e.currentTarget.value) })} />
          <span class="muted n">{fmt(d.n)}</span>
          <button class="small" title={t('edb.exportT')} onclick={() => exportieren(d)}>PGN</button>
          <button class="small" title={t('edb.loeschen')} aria-label={t('edb.loeschen')} onclick={() => loeschen(d)}>✕</button>
        </div>
      {/each}
      <div class="import">
        <input type="file" accept=".pgn,application/x-chess-pgn,text/plain" multiple bind:this={dateiFeld} />
        <select bind:value={ziel}>
          <option value="neu">{t('edb.neu')}</option>
          {#each E.edb.liste as d (d.id)}<option value={d.id}>{t('edb.dazu', { name: d.name })}</option>{/each}
        </select>
        {#if ziel === 'neu'}<input class="name" bind:value={neuName} placeholder={t('edb.namePh')} />{/if}
        <button class="primary small" disabled={!!einlesen} onclick={importieren}>{t('edb.import')}</button>
        {#if einlesen}<span class="muted">{einlesen}</span>{/if}
      </div>
      <p class="muted klein">{t('edb.hinweis', { n: E.MAX_PLY / 2 })}</p>
    </div>
  {/if}

  {#if fehler}
    <p class="error">{fehler}</p>
  {:else if result}
    {#if !result.moves.length}
      <p class="muted">{t('ex.none')}</p>
    {:else}
      <table>
        <tbody>
          {#each result.moves as m (m.uci)}
            {@const n = total(m)}
            <tr class:known={known.includes(strip(m.san))} onclick={() => { onhover?.(null); onplay?.(parseUci(m.uci)!); }} onmouseenter={() => onhover?.(m.uci)} onmouseleave={() => onhover?.(null)}>
              <td class="san">{zeigeSan(m.san)}</td>
              <td class="num">{pct(n, total(result))}%</td>
              <td class="num">{fmt(n)}</td>
              <td class="bar">
                <div class="wdl" title={`${pct(m.white, n)} / ${pct(m.draws, n)} / ${pct(m.black, n)}`}>
                  <span class="w" style:width="{pct(m.white, n)}%">{pct(m.white, n) >= 12 ? pct(m.white, n) + '%' : ''}</span>
                  <span class="d" style:width="{pct(m.draws, n)}%">{pct(m.draws, n) >= 12 ? pct(m.draws, n) + '%' : ''}</span>
                  <span class="b" style:width="{pct(m.black, n)}%">{pct(m.black, n) >= 12 ? pct(m.black, n) + '%' : ''}</span>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    {#if result.partien.length}
      <h3>{t('edb.partien')}</h3>
      <table class="pt">
        <tbody>
          {#each result.partien as g (g.db + g.nr)}
            <tr title={t('edb.oeffnenT')} onclick={() => oeffnen(g)}>
              <td class="san">{g.zuege[ply] ? zeigeSan(g.zuege[ply]) : ''}</td>
              <td class="spieler">{g.weiss}{#if g.we}{" "}<span class="muted">{g.we}</span>{/if} – {g.schwarz}{#if g.be}{" "}<span class="muted">{g.be}</span>{/if}</td>
              <td class="num kurz">{g.ergebnis}</td>
              <td class="num kurz">{g.datum.slice(0, 4).replace('?', '')}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</section>

<style>
  section.panel {
    container-type: inline-size;
    min-width: 0;
  }
  header {
    display: flex;
    gap: 12px;
    align-items: baseline;
  }
  h2 {
    font-size: 15px;
    margin: 0;
  }
  h3 {
    font-size: 13px;
    margin: 10px 0 0;
    color: var(--muted);
    font-weight: 500;
  }
  .quelle {
    font: inherit;
    font-size: 15px;
    font-weight: 600;
    border: none;
    background: transparent;
    color: inherit;
    padding: 0;
    cursor: pointer;
    max-width: 60%;
  }
  .small {
    padding: 1px 8px;
    font-size: 12px;
  }
  .total {
    margin-left: auto;
    font-size: 12px;
    white-space: nowrap;
  }
  .verw {
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    margin: 8px 0;
    padding: 6px 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 13px;
  }
  .db-zeile,
  .import {
    display: flex;
    gap: 6px;
    align-items: center;
    flex-wrap: wrap;
  }
  .db-zeile .name {
    flex: 1 1 120px;
    min-width: 0;
  }
  .db-zeile .lb {
    flex: 1 1 120px;
    min-width: 0;
  }
  .import input[type='file'] {
    max-width: 220px;
  }
  .n {
    min-width: 48px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .klein {
    font-size: 12px;
    margin: 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    margin-top: 6px;
  }
  table.pt {
    table-layout: fixed;
  }
  table.pt .san {
    width: 52px;
  }
  table.pt .kurz {
    width: 44px;
  }
  .spieler {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  tr {
    cursor: pointer;
  }
  tr:hover {
    background: var(--accent-soft);
  }
  tr.known .san {
    font-weight: 700;
    color: var(--accent);
  }
  td {
    padding: 3px 4px;
  }
  .san {
    width: 64px;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    width: 56px;
  }
  .wdl {
    display: flex;
    height: 16px;
    border-radius: 3px;
    overflow: hidden;
    font-size: 10px;
    line-height: 16px;
    border: 1px solid var(--line);
  }
  .wdl span {
    text-align: center;
    overflow: hidden;
  }
  .w {
    background: #fff;
    color: #333;
  }
  .d {
    background: #a0a0a0;
    color: #fff;
  }
  .b {
    background: #333;
    color: #fff;
  }
  @container (max-width: 360px) {
    .num {
      width: 40px;
    }
  }
</style>
