<script lang="ts">
  // Trainer › Woodpecker (Leon 20.12.): feste Sammlung in Zyklen lösen, jeder Zyklus schneller als der vorige
  import { onDestroy } from 'svelte';
  import { fehlerText } from '../lib/netz';
  import { Chess, normalizeMove, type Position } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';
  import { makeSan } from 'chessops/san';
  import { makeUci, parseUci } from 'chessops/util';
  import type { NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import Board from '../lib/Board.svelte';
  import { einKlickZug } from '../lib/einKlick';
  import { trSettings } from '../lib/trainerSettings.svelte';
  import Help from '../lib/Help.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import { t, zeigeSan } from '../lib/i18n.svelte';
  import { tippt } from '../lib/tippen';
  import { istAktiv } from '../lib/ansicht.svelte';
  import { ask } from '../lib/dialog.svelte';
  import * as W from '../lib/woodpecker.svelte';

  const ansichtAktiv = istAktiv();
  W.wpLaden().then(() => {
    if (!sid) sid = W.wp.d.zuletzt && W.alleSammlungen().some((s) => s.id === W.wp.d.zuletzt) ? W.wp.d.zuletzt : 'mix-leicht';
  });

  let sid = $state('');
  const sammlungen = $derived(W.wp.geladen ? W.alleSammlungen() : []);
  const info = $derived(sammlungen.find((s) => s.id === sid) ?? null);
  const themen = $derived([...new Set(sammlungen.filter((s) => s.stufe !== 'eigen').map((s) => s.thema))]);
  const thema = $derived(info?.stufe === 'eigen' ? sid : (info?.thema ?? 'mix'));
  const stufe = $derived(info?.stufe ?? 'leicht');
  const themaName = (th: string) => t(('wp.th.' + th) as never) || th;
  function waehle(th: string, st: string) {
    const eigen = W.wp.d.eigene[th];
    sid = eigen ? th : `${th}-${st}`;
    if (!sammlungen.some((s) => s.id === sid)) sid = sammlungen.find((s) => s.thema === th)?.id ?? sid;
    W.wp.d.zuletzt = sid;
    W.wpSpeichern();
  }

  let puzzles = $state.raw<W.Puzzle[]>([]);
  let ladeFehler = $state('');
  $effect(() => {
    const id = sid;
    if (!id) return;
    puzzles = [];
    ladeFehler = '';
    W.sammlungLaden(id)
      .then((p) => {
        if (id === sid) {
          puzzles = p;
          aufgabeZeigen();
        }
      })
      .catch((e) => (ladeFehler = fehlerText(e)));
  });

  const verlauf = $derived.by(() => {
    void W.wp.d;
    return sid ? W.zyklen(sid) : [];
  });
  const zyklus = $derived.by(() => {
    void W.wp.d;
    return sid && puzzles.length ? W.aktuellerZyklus(sid, puzzles.length) : null;
  });
  const vorige = $derived(verlauf.filter((z) => z.ende));
  const ziel = $derived(vorige.length ? Math.round(vorige[vorige.length - 1].sek / 2) : 0);

  // ---------- eine Aufgabe
  let pz = $state.raw<W.Puzzle | null>(null);
  let pos = $state.raw<Position>(Chess.default());
  let schritt = $state(0); // Index des nächsten Zuges in pz.zuege
  let zuege: string[] = [];
  let status = $state<'leer' | 'gegner' | 'du' | 'richtig' | 'falsch'>('leer');
  let lastMove = $state<[string, string] | undefined>();
  let pfeil = $state<string | null>(null);
  let startMs = 0;
  let laufendSek = $state(0);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let uhr: ReturnType<typeof setInterval> | null = null;
  const orientation = $derived<'white' | 'black'>(pz ? (Chess.fromSetup(parseFen(pz[1]).unwrap()).unwrap().turn === 'white' ? 'black' : 'white') : 'white');
  onDestroy(() => {
    if (timer) clearTimeout(timer);
    if (uhr) clearInterval(uhr);
  });

  const norm = (p: Position, u: string) => {
    const m = parseUci(u) as NormalMove;
    return makeUci(normalizeMove(p, m));
  };
  function ziehen(u: string) {
    const m = normalizeMove(pos, parseUci(u)!);
    const p = pos.clone();
    p.play(m);
    pos = p;
    const roh = parseUci(u) as NormalMove;
    const sq = (n: number) => 'abcdefgh'[n % 8] + (Math.floor(n / 8) + 1);
    lastMove = [sq(roh.from), sq(roh.to)];
  }

  function aufgabeZeigen() {
    if (timer) clearTimeout(timer);
    pfeil = null;
    const z = zyklus;
    if (!z || !puzzles.length) {
      pz = null;
      status = 'leer';
      return;
    }
    pz = puzzles[z.pos];
    zuege = pz[2].split(' ');
    pos = Chess.fromSetup(parseFen(pz[1]).unwrap()).unwrap();
    lastMove = undefined;
    schritt = 0;
    status = 'gegner';
    timer = setTimeout(() => {
      ziehen(zuege[0]);
      schritt = 1;
      status = 'du';
      startMs = Date.now();
      laufendSek = 0;
      if (uhr) clearInterval(uhr);
      uhr = setInterval(() => (laufendSek = Math.floor((Date.now() - startMs) / 1000)), 1000);
    }, 450);
  }

  function einKlick(sq: string) {
    if (!trSettings.oneClick || status !== 'du' || !pz) return;
    const u = einKlickZug(pos, sq, [norm(pos, zuege[schritt])]);
    if (u) zug(u.slice(0, 2), u.slice(2, 4), u[4] === 'q' ? 'queen' : undefined);
  }
  function zug(orig: string, dest: string, promotion?: Role) {
    if (status !== 'du' || !pz) return;
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(pos, m);
    if (!pos.isLegal(nm)) return;
    const u = makeUci(nm);
    const erwartet = norm(pos, zuege[schritt]);
    // Matt ist immer richtig, auch wenn Lichess einen anderen Mattzug gespeichert hat
    const p2 = pos.clone();
    p2.play(nm);
    const matt = p2.isCheckmate();
    if (u !== erwartet && !matt) {
      fertig(false);
      return;
    }
    pos = p2;
    lastMove = [orig, dest];
    schritt++;
    if (matt || schritt >= zuege.length) {
      fertig(true);
      return;
    }
    status = 'gegner';
    timer = setTimeout(() => {
      ziehen(zuege[schritt]);
      schritt++;
      status = 'du';
    }, 300);
  }

  function fertig(ok: boolean) {
    const z = zyklus;
    if (uhr) clearInterval(uhr);
    if (!z || !pz) return;
    const sek = Math.min(600, (Date.now() - startMs) / 1000);
    z.sek += sek;
    if (ok) z.ok++;
    else {
      z.falsch++;
      z.fehler.push(pz[0]);
      pfeil = norm(pos, zuege[schritt]);
    }
    status = ok ? 'richtig' : 'falsch';
    W.wpSpeichern();
    // richtig: gleich weiter (Woodpecker lebt vom Tempo)
    if (ok) timer = setTimeout(weiter, 600);
  }
  function weiter() {
    const z = zyklus;
    if (!z) return;
    z.pos++;
    if (z.pos >= puzzles.length) z.ende = Date.now();
    W.wpSpeichern(true);
    W.wp.d = { ...W.wp.d };
    aufgabeZeigen();
  }
  function starten() {
    W.neuerZyklus(sid);
    W.wp.d = { ...W.wp.d };
    aufgabeZeigen();
  }
  async function zuruecksetzen() {
    if (!(await ask(t('wp.resetFrage'), t('wp.reset')))) return;
    W.fortschrittZuruecksetzen(sid);
    W.wp.d = { ...W.wp.d };
    aufgabeZeigen();
  }

  const shapes = $derived<DrawShape[]>(pfeil ? [{ orig: pfeil.slice(0, 2) as never, dest: pfeil.slice(2, 4) as never, brush: 'green' }] : []);
  const loesungText = $derived.by(() => {
    if (status !== 'falsch' || !pfeil) return '';
    try {
      return zeigeSan(makeSan(pos, parseUci(pfeil)!));
    } catch {
      return '';
    }
  });

  function taste(e: KeyboardEvent) {
    if (!ansichtAktiv() || tippt(e.target)) return;
    if (status === 'falsch' && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      weiter();
    }
  }

  // ---------- eigene Sammlung importieren
  let importOffen = $state(false);
  let importTitel = $state('');
  let importMeldung = $state('');
  async function importieren(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!f) return;
    const p = W.csvLesen(await f.text());
    if (!p.length) {
      importMeldung = t('wp.importLeer');
      return;
    }
    const id = W.eigeneAnlegen(importTitel.trim() || f.name.replace(/\.\w+$/, ''), p.slice(0, 5000));
    importMeldung = t('wp.importOk', { n: Math.min(p.length, 5000) });
    importTitel = '';
    sid = id;
    W.wp.d = { ...W.wp.d };
  }
  async function eigeneWeg() {
    if (!(await ask(t('wp.eigenLoeschenFrage'), t('wp.eigenLoeschen')))) return;
    W.eigeneLoeschen(sid);
    sid = 'mix-leicht';
    W.wp.d = { ...W.wp.d };
  }
  const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) + ' %' : '–');
</script>

<svelte:window onkeydown={taste} />

{#snippet auswahl()}
    <div class="kopf">
      <select value={thema} onchange={(e) => waehle(e.currentTarget.value, stufe === 'eigen' ? 'leicht' : stufe)} aria-label={t('wp.thema')}>
        {#each themen as th (th)}<option value={th}>{themaName(th)}</option>{/each}
        {#each Object.entries(W.wp.d.eigene) as [id, s] (id)}<option value={id}>★ {s.titel}</option>{/each}
      </select>
      {#if stufe !== 'eigen'}
        <span class="seg">
          {#each ['leicht', 'mittel', 'schwer'] as st (st)}
            <button type="button" class:akt={stufe === st} onclick={() => waehle(thema, st)}>{t(('wp.' + st) as never)}</button>
          {/each}
        </span>
      {/if}
      <span class="rechts"><Help text={t('wp.hilfe')} /></span>
    </div>
    {#if info}
      <p class="muted klein">{t('wp.info', { n: info.n, von: info.von, bis: info.bis })}</p>
    {/if}
{/snippet}
{#snippet uebersicht()}
    {#if verlauf.length}
      <table class="verlauf">
        <thead><tr><th>{t('wp.zyklus')}</th><th>{t('wp.geloest')}</th><th>{t('wp.richtig')}</th><th>{t('wp.zeit')}</th></tr></thead>
        <tbody>
          {#each verlauf as z, i (z.start)}
            <tr class:laeuft={!z.ende}>
              <td>{i + 1}</td>
              <td>{z.pos} / {puzzles.length || '–'}</td>
              <td>{pct(z.ok, z.ok + z.falsch)}</td>
              <td>{W.dauer(z.sek)}{z.ende ? '' : ' …'}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}

    <details class="verwalten" bind:open={importOffen}>
      <summary>{t('wp.verwalten')}</summary>
      <div class="v-inhalt">
        {#if verlauf.length}<button type="button" onclick={zuruecksetzen}>{t('wp.reset')}</button>{/if}
        {#if stufe === 'eigen'}<button type="button" onclick={eigeneWeg}>{t('wp.eigenLoeschen')}</button>{/if}
        <p class="klein">{@html t('wp.importText')}</p>
        <input type="text" bind:value={importTitel} placeholder={t('wp.importTitel')} />
        <input type="file" accept=".csv,text/csv,text/plain" onchange={importieren} />
        {#if importMeldung}<p class="klein">{importMeldung}</p>{/if}
      </div>
    </details>
{/snippet}

<div class="tr">
  <div class="tr-m">
    <div class="brett" class:ok={status === 'richtig'} class:nein={status === 'falsch'}>
      <Board {pos} {orientation} {lastMove} {shapes} interactive={status === 'du'} onmove={zug} ontarget={einKlick} keyinput={false} />
    </div>
  </div>
  <div class="tr-r">
    <!-- Leon 24.12.: Läuft ein Zyklus, steht neben dem Brett nur die Aufgabe; Auswahl, Verlauf und Verwalten sind dann im Menü ⚙︎ -->
    {#if zyklus}<Mehr titel={t('tr.woodpecker')}>{@render auswahl()}{@render uebersicht()}</Mehr>{:else}{@render auswahl()}{/if}

    {#if ladeFehler}
      <p class="fehler">{t('wp.ladeFehler')} ({ladeFehler})</p>
    {:else if !puzzles.length}
      <p class="muted">…</p>
    {:else if zyklus}
      <div class="zahlen">
        <div class="neben">
          <span><b>{zyklus.pos + (status === 'richtig' || status === 'falsch' ? 1 : 0)}</b> / {puzzles.length} {t('wp.geloest')}</span>
          <span>{t('wp.zyklus')} <b>{verlauf.length}</b></span>
          <span><b>{pct(zyklus.ok, zyklus.ok + zyklus.falsch)}</b> {t('wp.richtig')}</span>
          <span class:ueber={ziel > 0 && zyklus.sek + laufendSek > ziel}><b>{W.dauer(zyklus.sek + (status === 'du' ? laufendSek : 0))}</b> {ziel ? t('wp.zeitZiel', { z: W.dauer(ziel) }) : t('wp.zeit')}</span>
        </div>
      </div>
      {#if pz}
        <div class="aufgabe">
          {#if status === 'du' || status === 'gegner'}
            <p class="gross">{t(orientation === 'white' ? 'wp.weissZieht' : 'wp.schwarzZieht')}</p>
          {:else if status === 'richtig'}
            <p class="gross ok">{t('wp.richtigMeldung')}</p>
          {:else if status === 'falsch'}
            <p class="gross nein">{t('wp.falschMeldung', { z: loesungText })}</p>
            <div class="knoepfe">
              <button type="button" class="primary" onclick={weiter}>{t('wp.weiter')}</button>
              <a class="button" href={'https://lichess.org/training/' + pz[0]} target="_blank" rel="noopener">{t('wp.lichess')}</a>
            </div>
          {/if}
          <p class="muted klein">{t('wp.wertung', { r: pz[3] })}</p>
        </div>
      {/if}
    {:else}
      <div class="start">
        {#if verlauf.length}
          <p>{t('wp.fertig', { n: verlauf.length })}</p>
          {#if ziel}<p class="muted">{t('wp.naechstesZiel', { z: W.dauer(ziel) })}</p>{/if}
        {:else}
          <p>{t('wp.intro')}</p>
        {/if}
        <button type="button" class="primary" onclick={starten}>{t(verlauf.length ? 'wp.naechsterZyklus' : 'wp.ersterZyklus')}</button>
      </div>
    {/if}

    {#if !zyklus}{@render uebersicht()}{/if}
  </div>
</div>

<style>
  .tr {
    --fit: min(var(--brett-fit), calc(var(--vh) - 130px));
    display: grid;
    grid-template-columns: auto minmax(320px, 560px);
    gap: 8px 32px;
    justify-content: start;
    align-items: start;
  }
  .tr-m {
    display: flex;
    flex-direction: column;
  }
  .brett {
    width: var(--fit);
    min-width: 280px;
    border-radius: 2px;
  }
  /* Leon 21.12.: Rahmen wie in Trainer/Taktik am Chessground-Brett selbst (der Außenrahmen ist etwas größer) */
  .brett.ok :global(cg-board) {
    box-shadow: 0 0 0 4px #2e7d32;
  }
  .brett.nein :global(cg-board) {
    box-shadow: 0 0 0 4px #c62828;
  }
  .tr-r {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .kopf {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .rechts {
    margin-left: auto;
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
  .zahlen .ueber b {
    color: #e07b00;
  }
  .gross {
    font-size: 18px;
    font-weight: 600;
    margin: 0 0 8px;
  }
  .gross.ok {
    color: #2e7d32;
  }
  .gross.nein {
    color: #c62828;
  }
  .knoepfe {
    display: flex;
    gap: 8px;
  }
  .button {
    display: inline-flex;
    align-items: center;
    padding: 5px 12px;
    border: 1px solid var(--line);
    border-radius: 6px;
    text-decoration: none;
    color: inherit;
  }
  .start {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
  }
  .start p {
    margin: 0;
    line-height: 1.5;
  }
  .verlauf {
    border-collapse: collapse;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .verlauf th,
  .verlauf td {
    padding: 3px 12px 3px 0;
    text-align: left;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
  }
  .verlauf th {
    font-weight: 500;
    color: var(--muted);
  }
  .verlauf .laeuft {
    font-weight: 600;
  }
  .verwalten summary {
    cursor: pointer;
    color: var(--muted);
    font-size: 13px;
  }
  .v-inhalt {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
    margin-top: 8px;
  }
  .muted {
    color: var(--muted);
  }
  .klein {
    font-size: 12.5px;
    margin: 0;
  }
  .fehler {
    color: #c62828;
  }
  @media (max-width: 1000px) {
    .tr {
      grid-template-columns: 1fr;
    }
    .brett {
      width: min(var(--brett), 92vw);
    }
  }
  @media (max-width: 700px) {
    .brett {
      width: var(--brett-fit);
      min-width: 0;
    }
  }
</style>
