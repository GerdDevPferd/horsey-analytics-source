<script lang="ts">
  // Spielerseite › Explorer: Zugbaum seiner Partien mit Abgleich zu deinem Repertoire (GEGNER_EXPLORER_* im alten
  // Programm), darunter dieselben Stellungen als Liste.
  import { tick, type Snippet } from 'svelte';
  import { parseUci, makeUci } from 'chessops/util';
  import { normalizeMove, type Position } from 'chessops/chess';
  import type { Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import { istAktiv } from '../lib/ansicht.svelte';
  import NavKachel from '../lib/NavKachel.svelte';
  import * as TB from '../lib/tasten.svelte';
  import Board from '../lib/Board.svelte';
  import OppBrett from '../lib/OppBrett.svelte';
  import { t, i18n, zeigeZuege as zz, zeigeSan } from '../lib/i18n.svelte';
  import { folder, chooseFolder } from '../lib/files.svelte';
  import type { RepIndex } from '../lib/games';
  import { openInEditor } from '../lib/nav';
  import { openInAnalysis, START, lichessUrl, lineKnoten } from '../lib/analysis';
  import { moveText } from '../lib/check';
  import { sortable } from '../lib/sortable';
  import * as D from '../lib/derive';
  import * as O from '../lib/opponent';

  let {
    acc,
    idx,
    s = $bindable(),
    farbe = $bindable(),
    weg = $bindable(),
    kopf,
    onsave,
  }: {
    acc: D.Account;
    idx: RepIndex | null;
    s: O.OppSettings;
    /** Farbe des Spielers */
    farbe: 'white' | 'black';
    weg: string[];
    /** Kopf der Spielerseite */
    kopf: Snippet;
    onsave: () => void;
  } = $props();
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  let vor = $state<string[]>([]);
  let dreh = $state(false);
  let brettEl = $state<HTMLDivElement>();
  let eingabeEl = $state<HTMLDivElement | null>(null);
  const en = $derived(i18n.lang === 'en');
  const w = $derived(O.weightFn(s));
  const heWhite = $derived(farbe === 'white');
  const ex = $derived(O.explorer(acc, heWhite, weg, idx, w));
  const aw = $derived(idx ? O.auswerten(acc, idx) : null);

  const lastMove = $derived.by((): [Key, Key] | undefined => {
    const u = ex.weg.at(-1);
    return u ? [u.slice(0, 2) as Key, u.slice(2, 4) as Key] : undefined;
  });
  // Rochade als Königszug zeichnen (chessops: e1h1 → e1g1)
  const ziel = (pos: Position, u: string): Key => {
    const m = parseUci(u) as { from: number; to: number } | undefined;
    if (m && pos.board.get(m.from)?.role === 'king' && Math.abs((m.from % 8) - (m.to % 8)) > 1)
      return (((m.to % 8) > (m.from % 8) ? 'g' : 'c') + u[3]) as Key;
    return u.slice(2, 4) as Key;
  };
  const shapes = $derived.by<DrawShape[]>(() => {
    const pf: DrawShape[] = ex.zeilen.slice(0, 5).map((z) => ({
      orig: z.u.slice(0, 2) as Key,
      dest: ziel(ex.pos, z.u),
      brush: z.rep ? 'ggG' : 'ggR',
      modifiers: { lineWidth: Math.round(4 + 10 * Math.min(1, z.a / 60)) },
    }));
    for (const m of ex.mein) if (!ex.zeilen.slice(0, 5).some((z) => z.u === m.u)) pf.push({ orig: m.u.slice(0, 2) as Key, dest: ziel(ex.pos, m.u), brush: 'rep' });
    return pf;
  });
  const pfad = $derived(ex.sans.length ? ex.sans.map((x, i) => (i % 2 === 0 ? `${i / 2 + 1}. ` : '') + x).join(' ') : t('gg.grund'));

  // Navigation wie GEGNER_EXPLORER_JS
  function zug(u: string) {
    if (vor.length && vor[vor.length - 1] === u) vor = vor.slice(0, -1);
    else vor = [];
    weg = [...ex.weg, u];
  }
  function onBoardMove(orig: string, dest: string, promotion?: Role) {
    const m = parseUci(orig + dest + (promotion ? promotion[0] : ''));
    if (!m) return;
    const nm = normalizeMove(ex.pos, m);
    if (ex.pos.isLegal(nm)) zug(makeUci(nm));
  }
  function zurueck() {
    if (!ex.weg.length) return;
    vor = [...vor, ex.weg[ex.weg.length - 1]];
    weg = ex.weg.slice(0, -1);
  }
  function vorwaerts() {
    if (vor.length) {
      weg = [...weg, vor[vor.length - 1]];
      vor = vor.slice(0, -1);
    } else if (ex.zeilen.length) weg = [...ex.weg, ex.zeilen[0].u];
  }
  function anfang() {
    vor = [...vor, ...[...weg].reverse()];
    weg = [];
  }
  function ende() {
    if (!vor.length) return;
    weg = [...weg, ...[...vor].reverse()];
    vor = [];
  }
  function nachbar(r: number) {
    if (!weg.length) return;
    const oben = weg.slice(0, -1);
    const d = O.explorer(acc, heWhite, oben, idx, w);
    const i = d.zeilen.findIndex((z) => z.u === weg[weg.length - 1]);
    const j = i + r;
    if (i < 0 || j < 0 || j >= d.zeilen.length) return;
    weg = [...oben, d.zeilen[j].u];
    vor = [];
  }
  function seite(f: 'white' | 'black') {
    farbe = f;
    weg = [];
    vor = [];
  }
  function keys(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    if ((e.target as HTMLElement).closest('input,select,textarea')) return;
    const a = TB.welche(e, ['zurueck', 'vor', 'varHoch', 'varRunter', 'anfang', 'ende', 'drehen']);
    if (a === 'zurueck') zurueck();
    else if (a === 'vor') vorwaerts();
    else if (a === 'varHoch') nachbar(-1);
    else if (a === 'varRunter') nachbar(1);
    else if (a === 'anfang') anfang();
    else if (a === 'ende') ende();
    else if (a === 'drehen') {
      dreh = !dreh;
      return;
    } else return;
    e.preventDefault();
  }
  async function oeffne(f: 'white' | 'black', u: string[]) {
    farbe = f;
    weg = u;
    vor = [];
    await tick();
    brettEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function zurAnalyse() {
    openInAnalysis(START, ex.weg, ex.weg.length, '', heWhite);
  }
  function zumEditor() {
    openInEditor(heWhite ? 'black' : 'white', ex.sans);
  }

  const hwText = (m: number) => t(m === 1 ? 'gg.hw1' : 'gg.hwN', { n: m });
  const kurzDatum = (ms: number) => {
    const d = new Date(ms);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return d.getFullYear() === new Date().getFullYear() ? `${String(d.getDate()).padStart(2, '0')}.${mm}.` : `${mm}/${String(d.getFullYear()).slice(2)}`;
  };
</script>

<svelte:window onkeydown={keys} />

<OppBrett {kopf}>
  {#snippet brett()}
    <div class="tr-m brett" bind:this={brettEl}>
      <Board pos={ex.pos} orientation={(farbe === 'white') !== dreh ? 'black' : 'white'} {lastMove} {shapes} onmove={onBoardMove} inputZiel={eingabeEl} />
      <!-- Leon 19.12.: Navigation unter dem Brett wie in den anderen Reitern -->
      <NavKachel bind:eingabe={eingabeEl} {anfang} {zurueck} vor={vorwaerts} {ende} drehen={() => (dreh = !dreh)} analyse={zurAnalyse} editor={zumEditor} lichess={() => window.open(lichessUrl(lineKnoten(START, ex.weg)), '_blank', 'noopener')} pfad={zz(pfad)} zuege={ex.weg} />
    </div>
  {/snippet}
    <div class="panel gx-l">
      {#if folder.status !== 'ready'}
        <p class="klein">{t('gg.noFolder')} <button onclick={chooseFolder}>{t('ed.choose')}</button></p>
      {/if}
      <div class="gx-tabs">
        <button class:primary={farbe === 'white'} onclick={() => seite('white')}>{t('gg.withWhite', { name: acc.name })}</button>
        <button class:primary={farbe === 'black'} onclick={() => seite('black')}>{t('gg.withBlack', { name: acc.name })}</button>
        <span style="flex:1"></span>
        <label class="schalter" title={t('gg.gewT')}><input type="checkbox" bind:checked={s.gewichtet} onchange={onsave} /> {t('gg.gew')}</label>
        {#if s.gewichtet}
          <select bind:value={s.halbwert} onchange={onsave}>
            {#each O.HALBWERTE as m}<option value={m}>{hwText(m)}</option>{/each}
          </select>
        {/if}
      </div>
      {#if ex.weg.length && ex.wahrsch !== null}
        <div class="wahr" title={t('gg.wlT', { name: acc.name })}>{t('gg.wl')}<b>{O.fmtP(ex.wahrsch)}</b></div>
      {/if}
      <div class="klein info">{ex.gesamt ? (ex.seinZug ? t('gg.istAmZug', { name: acc.name }) + ' · ' : '') + ex.gesamt + ' ' + t('rp.games') : t('gg.keine', { name: acc.name })}</div>
    </div>
    <div class="rechts">
    <div class="panel gx-r">
      {#if ex.zeilen.length}
        <table class="db">
          <thead><tr><th>{t('gg.move')}</th><th class="n">{t('rp.games')}</th><th class="n">{t('gg.share')}</th><th class="n">{t('gg.score', { name: acc.name })}</th><th class="n" title={t('ex.zuletztT')}>{t('ex.zuletzt')}</th><th></th></tr></thead>
          <tbody>
            {#each ex.zeilen as z}
              <tr onclick={() => zug(z.u)}>
                <td class={z.rep ? 'in-rep' : 'fehlt'}>{zeigeSan(z.s)}</td>
                <td class="n">{z.n}</td>
                <td class="n">{z.a} %</td>
                <td class="n">{z.p === null ? '–' : z.p + ' %'}</td>
                <td class="n klein">{z.zuletzt ? kurzDatum(z.zuletzt * 1000) : ''}</td>
                <td class="klein">{ex.seinZug ? (z.rep ? t('gg.ja') : t('gg.nein')) : z.rep ? t('gg.rep') : t('gg.nrep')}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
      {#if !ex.seinZug}
        <div class="klein mein">{t('gg.meinHier')}{#if ex.mein.length}<b>{ex.mein.map((m) => m.s).join(', ')}</b>{:else}{t('gg.keinRep')}{/if}</div>
      {/if}
      <p class="klein legende" title={t('gg.legende')}><span style="color:#2e7d32">●</span> {t('gg.antwortDa')} &nbsp; <span style="color:#c62828">●</span> {t('gg.fehlt')}</p>
    </div>
    {#if aw}
    <div class="panel liste-p">
    <h3 class="liste">{t('gg.alsListe')}</h3>
    {#each [{ unser: 'black' as const, titel: t('gg.gegenSchwarz', { name: acc.name }), sym: '♚' }, { unser: 'white' as const, titel: t('gg.gegenWeiss', { name: acc.name }), sym: '♔' }] as sek}
      {@const st = aw.stellen.filter((x) => x.farbe === sek.unser).sort((a, b) => b.n - a.n || a.sans.length - b.sans.length)}
      <h3>{sek.sym} {sek.titel} <span class="klein">{t('gg.listeKlein', { p: aw.partien[sek.unser], r: aw.imRep[sek.unser] })}</span></h3>
      {#if !st.length}
        <p class="klein">{t('gg.listeLeer', { name: acc.name })}</p>
      {:else}
        {#key st}
          <table class="gg" use:sortable={t('lb.sortTip')}>
            <thead><tr><th>{t('gg.stellung', { name: acc.name })}</th><th>{t('rp.games')}</th><th title={t('gg.wahrschT', { name: acc.name })}>{t('gg.wahrsch')}</th><th>{t('gg.zuegeVon', { name: acc.name })}</th></tr></thead>
            <tbody>
              {#each st.slice(0, 40) as x}
                {@const ws = O.wahrsch(acc, sek.unser === 'black', x.weg, w)}
                <tr>
                  <td><a href="#opponent/explorer" title={t('gg.imExplorer')} onclick={(e) => { e.preventDefault(); oeffne(sek.unser === 'black' ? 'white' : 'black', x.weg); }}>{x.sans.length ? zz(moveText(x.sans)) : t('gg.grund')}</a></td>
                  <td>{x.n}</td>
                  {#if ws !== null}<td data-s={ws.toFixed(4)}>{D.prozText(ws, en)}</td>{:else}<td>–</td>{/if}
                  <td>{#each x.zuege as z, i}{#if i}{', '}{/if}<span class={z.gedeckt ? 'ok' : 'luecke'} title={z.gedeckt ? t('gg.ja') : t('gg.nein')}>{zeigeSan(z.san)} ({z.n}×)</span>{/each}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/key}
      {/if}
    {/each}
    </div>
    {/if}
    </div>
</OppBrett>

<style>
  /* Brett links wie in den anderen Reitern; rechts EINE Spalte: Kopf der Spielerseite, Zugtabelle, Liste (Leon 19./20.12.) */
  .klein { font-size: 12.5px; color: var(--muted); }
  h3 { font-size: 15px; margin: 4px 0 8px; }
  .liste-p h3 { margin: 8px 0 8px; font-size: 13.5px; }
  .liste-p a { color: var(--accent); }
  table.db th, table.db td.n { white-space: nowrap; }
  .liste-p h3.liste { margin-top: 0; }
  .gx-l { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
  .rechts { min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  .gx-r { min-width: 0; }
  .liste-p { min-width: 0; overflow-x: auto; }
  /* Leon 20.12.: nur die Tabellen scrollen, nicht die ganze Seite */
  @media (min-width: 1001px) {
    .rechts { flex: 1 1 auto; min-height: 0; overflow: hidden; }
    .gx-r { flex: 0 1 auto; max-height: 50%; min-height: 0; overflow: auto; }
    .liste-p { flex: 1 1 0; min-height: 120px; overflow: auto; }
  }
  .gx-tabs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .schalter { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; }
  .gx-tabs select { width: auto; font: inherit; font-size: 13px; }
  .wahr { margin: 8px 0 2px; }
  .info { margin: 8px 0; }
  table.db { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  table.db th { text-align: left; font-weight: 600; font-size: 12px; color: var(--muted); padding: 3px 6px; }
  table.db td { padding: 3px 6px; border-top: 1px solid var(--line); }
  table.db tbody tr { cursor: pointer; }
  table.db tbody tr:hover td { background: var(--accent-soft); }
  .n, table.db th.n { text-align: right; font-variant-numeric: tabular-nums; }
  td.in-rep { color: #2e7d32; font-weight: 600; }
  td.fehlt { color: #c62828; font-weight: 600; }
  .mein { margin-top: 8px; }
  .legende { margin-top: 8px; }
  table.gg { border-collapse: collapse; font-size: 12.5px; margin-bottom: 8px; }
  table.gg :global(td), table.gg :global(th) { padding: 3px 6px; border-bottom: 1px solid var(--line); text-align: left; }
  table.gg :global(th) { cursor: pointer; }
  .ok { color: #2e7d32; }
  .luecke { color: #c62828; font-weight: 600; }
</style>
