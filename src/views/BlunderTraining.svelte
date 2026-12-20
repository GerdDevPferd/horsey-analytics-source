<script lang="ts">
  // Trainer › Blunder finden (Leon 20.12.): zwei Übungen aus den eigenen bewerteten Partien.
  // „Blunder finden“: Zugfolge durchgehen, den Zug markieren, der die Partie gekippt hat, dann den besseren Zug spielen.
  // „Welcher Zug ist besser?“: dein Partiezug gegen den Stockfish-Zug, du wählst, die App erklärt.
  import { onDestroy } from 'svelte';
  import { Chess, normalizeMove, type Position } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';
  import { makeSan } from 'chessops/san';
  import { makeUci, parseUci } from 'chessops/util';
  import type { NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import Board from '../lib/Board.svelte';
  import Help from '../lib/Help.svelte';
  import Menu from '../lib/Menu.svelte';
  import { t, zeigeSan } from '../lib/i18n.svelte';
  import { tippt } from '../lib/tippen';
  import { istAktiv } from '../lib/ansicht.svelte';
  import { run, ensureLoaded } from '../lib/gamesRun.svelte';
  import { Engine } from '../lib/engine';
  import * as BL from '../lib/blunder';

  const ansichtAktiv = istAktiv();
  type Modus = 'finden' | 'besser';
  let modus = $state<Modus>(localStorage.getItem('bl-modus') === 'besser' ? 'besser' : 'finden');
  let menuOffen = $state(false);
  function modusSetzen(m: Modus) {
    modus = m;
    localStorage.setItem('bl-modus', m);
    menuOffen = false;
    fall = null;
    naechste();
  }

  let st = $state<BL.Staende>({});
  let geladen = $state(false);
  const faelle = $derived.by(() => {
    void run.version;
    const ps = Object.values(run.data?.partien ?? {});
    return BL.faelleSuchen(ps, modus === 'finden' ? 20 : 10);
  });
  (async () => {
    await ensureLoaded().catch(() => {});
    st = await BL.staendeLaden();
    geladen = true;
    naechste();
  })();
  const zahl = $derived(BL.zaehlen(st, modus));

  // eigener Stockfish für die Prüfungen (der App-Stockfish gehört dem Analysebrett)
  let engine: Engine | null = null;
  const sf = () => (engine ??= new Engine());
  onDestroy(() => engine?.destroy());

  // ---------- gemeinsamer Zustand
  let fall = $state.raw<BL.Fall | null>(null);
  let start = $state(0);
  let ende = $state(0);
  /** Zahl der gezeigten Halbzüge ab start */
  let idx = $state(0);
  type Phase = 'suchen' | 'spielen' | 'fertig' | 'waehlen' | 'rechnen';
  let phase = $state<Phase>('suchen');
  let meldung = $state('');
  let meldungOk = $state<boolean | null>(null);
  let erklaerung = $state('');
  let gefunden = $state<boolean | null>(null);
  let eigenerZug = $state<string | null>(null);
  let besterZug = $state<string | null>(null);
  let kandidaten = $state<string[]>([]); // Reihenfolge A/B
  let gewaehlt = $state<string | null>(null);
  let rechnet = $state(false);
  let lauf = 0;

  const posVor = (f: BL.Fall, i: number): Position => {
    if (i < f.fens.length) return Chess.fromSetup(parseFen(f.fens[i]).unwrap()).unwrap();
    const p = posVor(f, i - 1);
    p.play(parseUci(f.uci[i - 1])!);
    return p;
  };
  const orientation = $derived<'white' | 'black'>(fall?.partie.farbe ?? 'white');
  const sanVon = (p: Position, u: string) => makeSan(p, parseUci(u)!);
  const pct = (v: number) => `${Math.round(v)} %`;
  const eigeneSicht = (cpWeiss: number) => (fall?.partie.farbe === 'black' ? -cpWeiss : cpWeiss);
  const bewText = (cpWeiss: number) => {
    const c = eigeneSicht(cpWeiss);
    if (Math.abs(c) >= 9000) return c > 0 ? '#' : '−#';
    return (c > 0 ? '+' : c < 0 ? '−' : '') + (Math.abs(c) / 100).toFixed(1);
  };

  // gezeigte Stellung
  let zeigePly = $state(0);
  const pos = $derived(fall ? posVor(fall, zeigePly) : Chess.default());
  const lastMove = $derived.by<[string, string] | undefined>(() => {
    if (!fall) return undefined;
    if (eigenerZug && phase !== 'suchen' && zeigePly === fall.ply + 1) return [eigenerZug.slice(0, 2), eigenerZug.slice(2, 4)];
    const u = zeigePly > 0 ? fall.uci[zeigePly - 1] : null;
    return u ? [u.slice(0, 2), u.slice(2, 4)] : undefined;
  });

  function naechste() {
    lauf++;
    meldung = '';
    meldungOk = null;
    erklaerung = '';
    gefunden = null;
    eigenerZug = null;
    besterZug = null;
    gewaehlt = null;
    kandidaten = [];
    rechnet = false;
    const f = BL.naechster(faelle, st, modus, fall?.id);
    fall = f;
    if (!f) return;
    if (modus === 'finden') {
      start = Math.max(0, f.ply - 6);
      ende = Math.min(f.uci.length, f.ply + 1 + 1 + Math.floor(Math.random() * 3));
      idx = 0;
      zeigePly = start;
      phase = 'suchen';
    } else {
      zeigePly = f.ply;
      phase = 'rechnen';
      vergleichVorbereiten(f);
    }
  }

  // ---------- Blunder finden
  function schritt(d: number) {
    if (!fall || phase !== 'suchen') return;
    idx = Math.max(0, Math.min(ende - start, idx + d));
    zeigePly = start + idx;
  }
  /** zuletzt gezeigter Zug ist ein eigener */
  const eigenerGezeigt = $derived(!!fall && idx > 0 && (start + idx - 1) % 2 === (fall.partie.farbe === 'white' ? 0 : 1));
  async function markieren() {
    if (!fall || phase !== 'suchen' || !eigenerGezeigt) return;
    const markiert = start + idx - 1;
    gefunden = markiert === fall.ply;
    await BL.ergebnisMerken(st, 'finden', fall.id, gefunden);
    st = { ...st };
    const p = posVor(fall, fall.ply);
    const s = sanVon(p, fall.uci[fall.ply]);
    meldungOk = gefunden;
    meldung = gefunden
      ? t('bl.richtig', { z: zeigeSan(s), a: pct(fall.vor), b: pct(fall.nach) })
      : t('bl.falsch', { z: zeigeSan(s), a: pct(fall.vor), b: pct(fall.nach) });
    zeigePly = fall.ply;
    phase = 'spielen';
    besterHolen(fall);
  }
  async function besterHolen(f: BL.Fall) {
    const meinLauf = lauf;
    rechnet = true;
    const r = await sf().evalOnce(f.fens[f.ply], 1200, undefined, 1);
    if (meinLauf !== lauf) return;
    besterZug = r.best;
    rechnet = false;
  }
  function zug(orig: string, dest: string, promotion?: Role) {
    if (!fall || phase !== 'spielen') return;
    const p = posVor(fall, fall.ply);
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(p, m);
    if (!p.isLegal(nm)) return;
    pruefen(makeUci(nm));
  }
  async function pruefen(u: string) {
    if (!fall) return;
    const f = fall;
    const meinLauf = lauf;
    eigenerZug = u;
    zeigePly = f.ply + 1;
    rechnet = true;
    const fen = f.fens[f.ply];
    if (!besterZug) besterZug = (await sf().evalOnce(fen, 1200, undefined, 1)).best;
    const best = besterZug!;
    const r = await sf().evalOnce(fen, 1200, [...new Set([u, best])]);
    if (meinLauf !== lauf) return;
    rechnet = false;
    const p = posVor(f, f.ply);
    const wDu = BL.wp(eigeneSicht(r.byMove[u] ?? r.cp));
    const wBest = BL.wp(eigeneSicht(r.byMove[best] ?? r.cp));
    const ok = u === best || wDu >= wBest - 5;
    meldungOk = ok && gefunden !== false ? true : ok ? null : false;
    erklaerung = ok
      ? t('bl.zugGut', { z: zeigeSan(sanVon(p, u)), w: bewText(r.byMove[u] ?? r.cp) }) + (u !== best ? ' ' + t('bl.auch', { z: zeigeSan(sanVon(p, best)), w: bewText(r.byMove[best]) }) : '')
      : t('bl.zugSchwach', { z: zeigeSan(sanVon(p, u)), w: bewText(r.byMove[u] ?? r.cp), b: zeigeSan(sanVon(p, best)), wb: bewText(r.byMove[best]) });
    phase = 'fertig';
  }

  // ---------- Welcher Zug ist besser?
  let werte = $state<Record<string, number>>({});
  let widerlegung = $state<string | null>(null);
  async function vergleichVorbereiten(f: BL.Fall) {
    const meinLauf = lauf;
    rechnet = true;
    const fen = f.fens[f.ply];
    const gespielt = f.uci[f.ply];
    const r1 = await sf().evalOnce(fen, 1500, undefined, 1);
    if (meinLauf !== lauf) return;
    const best = r1.best;
    if (!best || best === gespielt) {
      // Stockfish hält den Partiezug doch für den besten: überspringen
      await BL.weglegen(st, 'besser', f.id);
      st = { ...st };
      naechste();
      return;
    }
    const r2 = await sf().evalOnce(fen, 1500, [gespielt, best]);
    if (meinLauf !== lauf) return;
    werte = r2.byMove;
    besterZug = best;
    eigenerZug = gespielt;
    kandidaten = Math.random() < 0.5 ? [gespielt, best] : [best, gespielt];
    rechnet = false;
    phase = 'waehlen';
  }
  async function waehlen(u: string) {
    if (!fall || phase !== 'waehlen' || !besterZug || !eigenerZug) return;
    const f = fall;
    gewaehlt = u;
    const ok = u === besterZug;
    await BL.ergebnisMerken(st, 'besser', f.id, ok);
    st = { ...st };
    meldungOk = ok;
    const p = posVor(f, f.ply);
    const sB = zeigeSan(sanVon(p, besterZug));
    const sE = zeigeSan(sanVon(p, eigenerZug));
    meldung = ok ? t('bl.besserRichtig', { z: sB }) : t('bl.besserFalsch', { z: sB });
    // Erklärung: was nach deinem Partiezug droht
    const nach = posVor(f, f.ply + 1);
    const meinLauf = lauf;
    rechnet = true;
    const r = await sf().evalOnce(f.fens[f.ply + 1] ?? '', 1000, undefined, 1);
    if (meinLauf !== lauf) return;
    rechnet = false;
    widerlegung = r.best;
    erklaerung = t('bl.besserErkl', {
      e: sE,
      we: bewText(werte[eigenerZug]),
      b: sB,
      wb: bewText(werte[besterZug]),
      a: r.best ? zeigeSan(sanVon(nach, r.best)) : '–',
      vor: pct(f.vor),
      nach: pct(f.nach),
    });
    phase = 'fertig';
  }
  function partieZugZeigen() {
    if (!fall) return;
    zeigePly = zeigePly === fall.ply ? fall.ply + 1 : fall.ply;
  }

  const shapes = $derived.by<DrawShape[]>(() => {
    if (!fall) return [];
    const pfeil = (u: string | null, brush: string): DrawShape[] => (u ? [{ orig: u.slice(0, 2) as never, dest: u.slice(2, 4) as never, brush }] : []);
    if (modus === 'besser' && zeigePly === fall.ply) {
      if (phase === 'waehlen') return [...pfeil(kandidaten[0], 'blue'), ...pfeil(kandidaten[1], 'purple')];
      if (phase === 'fertig') return [...pfeil(besterZug, 'green'), ...pfeil(eigenerZug, 'red')];
    }
    if (modus === 'besser' && phase === 'fertig' && zeigePly === fall.ply + 1) return pfeil(widerlegung, 'red');
    if (modus === 'finden' && phase === 'fertig' && zeigePly === fall.ply + 1 && besterZug && eigenerZug !== besterZug) return [];
    if (modus === 'finden' && (phase === 'fertig') && zeigePly === fall.ply) return pfeil(besterZug, 'green');
    return [];
  });

  function taste(e: KeyboardEvent) {
    if (!ansichtAktiv() || tippt(e.target)) return;
    if (modus === 'finden' && phase === 'suchen') {
      if (e.key === 'ArrowRight') (e.preventDefault(), schritt(1));
      else if (e.key === 'ArrowLeft') (e.preventDefault(), schritt(-1));
      else if (e.key === '?' || e.key === 'Enter') (e.preventDefault(), markieren());
    } else if (modus === 'besser' && phase === 'waehlen' && (e.key === 'a' || e.key === 'b' || e.key === '1' || e.key === '2')) {
      e.preventDefault();
      waehlen(kandidaten[e.key === 'a' || e.key === '1' ? 0 : 1]);
    } else if (phase === 'fertig' && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      naechste();
    }
  }

  const sanKand = (u: string) => (fall ? zeigeSan(sanVon(posVor(fall, fall.ply), u)) : '');
  const gegner = $derived(fall ? `${fall.partie.gegner}${fall.partie.gegnerElo ? ' (' + fall.partie.gegnerElo + ')' : ''}` : '');
  const datum = $derived(fall ? new Date(fall.partie.zeit_ms).toLocaleDateString() : '');
  const zugNr = (ply: number) => Math.floor(ply / 2) + 1 + (ply % 2 ? '…' : '.');
  /** gezeigte Züge als Text (bis zum aktuellen) */
  const verlauf = $derived.by(() => {
    if (!fall || modus !== 'finden') return [] as { ply: number; text: string }[];
    const bis = phase === 'suchen' ? start + idx : ende;
    const out: { ply: number; text: string }[] = [];
    for (let i = start; i < bis; i++) out.push({ ply: i, text: (i % 2 === 0 || i === start ? zugNr(i) + ' ' : '') + zeigeSan(fall.san[i]) });
    return out;
  });
</script>

<svelte:window onkeydown={taste} />

<div class="tr">
  <div class="tr-m">
    <div class="brett">
      <Board {pos} {orientation} {lastMove} {shapes} interactive={modus === 'finden' && phase === 'spielen' && !rechnet} onmove={zug} keyinput={false} toene />
    </div>
  </div>
  <div class="tr-r">
    <div class="kopf">
      <Menu bind:open={menuOffen} label={t(modus === 'finden' ? 'bl.finden' : 'bl.besser')}>
        <button type="button" class:an={modus === 'finden'} onclick={() => modusSetzen('finden')}>{t('bl.finden')}</button>
        <button type="button" class:an={modus === 'besser'} onclick={() => modusSetzen('besser')}>{t('bl.besser')}</button>
      </Menu>
      <span class="zahlen"><b>{faelle.filter((f) => !st[modus + '|' + f.id]?.weg).length}</b> {t('bl.aufgaben')}{#if zahl.n}{' · '}<b>{Math.round((100 * zahl.richtig) / zahl.n)} %</b> {t('bl.richtigQuote', { n: zahl.n })}{/if}</span>
      <span class="rechts"><Help text={t('bl.hilfe')} /></span>
    </div>

    {#if !geladen}
      <p class="muted">…</p>
    {:else if !fall}
      <p class="muted">{t('bl.leer')}</p>
    {:else}
      <div class="kasten">
        <p class="quelle">{t('bl.quelle', { g: gegner, d: datum, f: t(fall.partie.farbe === 'white' ? 'ed.white' : 'ed.black') })} <a href={fall.partie.link} target="_blank" rel="noopener">↗</a></p>

        {#if modus === 'finden'}
          {#if phase === 'suchen'}
            <p class="aufgabe">{t('bl.findenAufgabe')}</p>
          {:else if phase === 'spielen'}
            <p class="aufgabe">{t('bl.spielenAufgabe')}</p>
          {/if}
          <p class="verlauf">
            {#each verlauf as v (v.ply)}<span class="vz" class:markiert={phase !== 'suchen' && v.ply === fall.ply} class:aktuell={phase === 'suchen' && v.ply === start + idx - 1}>{v.text}{phase !== 'suchen' && v.ply === fall.ply ? '??' : ''}</span>{/each}
          </p>
          {#if phase === 'suchen'}
            <div class="knoepfe">
              <button type="button" onclick={() => schritt(-1)} disabled={idx === 0} aria-label="◀">◀</button>
              <button type="button" onclick={() => schritt(1)} disabled={idx >= ende - start} aria-label="▶">▶</button>
              <button type="button" class="primary" onclick={markieren} disabled={!eigenerGezeigt} title={eigenerGezeigt ? '' : t('bl.nurEigene')}>?? {t('bl.markieren')}</button>
            </div>
          {/if}
        {:else if phase === 'rechnen'}
          <p class="muted">{t('bl.rechnet')}</p>
        {:else}
          <p class="aufgabe">{t('bl.besserAufgabe', { z: zugNr(fall.ply) })}</p>
          <div class="kand">
            {#each kandidaten as k, i (k)}
              <button type="button" class="k{i}" class:gewaehlt={gewaehlt === k} class:richtig={phase === 'fertig' && k === besterZug} class:falsch={phase === 'fertig' && k === eigenerZug} onclick={() => waehlen(k)} disabled={phase !== 'waehlen'}>
                <span class="bu">{i === 0 ? 'A' : 'B'}</span> {sanKand(k)}
                {#if phase === 'fertig'}<span class="w">{bewText(werte[k])}{k === eigenerZug ? ' · ' + t('bl.deinZug') : ' · Stockfish'}</span>{/if}
              </button>
            {/each}
          </div>
        {/if}

        {#if meldung}<p class="meldung" class:ok={meldungOk === true} class:nein={meldungOk === false}>{meldung}</p>{/if}
        {#if rechnet && phase !== 'rechnen'}<p class="muted">{t('bl.rechnet')}</p>{/if}
        {#if erklaerung}<p class="erkl">{erklaerung}</p>{/if}
        {#if phase === 'fertig'}
          <div class="knoepfe">
            <button type="button" class="primary" onclick={naechste}>{t('bl.weiter')}</button>
            <button type="button" onclick={partieZugZeigen}>{zeigePly === fall.ply ? t('bl.nachZug') : t('bl.vorZug')}</button>
          </div>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .tr {
    --fit: min(var(--brett-fit), calc(var(--vh) - 130px));
    display: grid;
    grid-template-columns: auto minmax(320px, 560px);
    gap: 10px 30px;
    justify-content: start;
    align-items: start;
  }
  .tr-m {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .brett {
    width: var(--fit);
    min-width: 280px;
  }
  .tr-r {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .kopf {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
  }
  .kopf .rechts {
    margin-left: auto;
  }
  .kopf :global(.an) {
    font-weight: 600;
  }
  .zahlen {
    font-size: 12.5px;
    color: var(--muted);
  }
  .zahlen b {
    color: var(--text);
  }
  .quelle {
    font-size: 12.5px;
    color: var(--muted);
    margin: 0 0 6px;
  }
  .quelle a {
    text-decoration: none;
  }
  .aufgabe {
    font-size: 15px;
    font-weight: 600;
    margin: 0 0 8px;
  }
  .verlauf {
    font-size: 14px;
    line-height: 1.7;
    margin: 0 0 8px;
  }
  .verlauf .vz {
    margin-right: 0.45em;
  }
  .verlauf .aktuell {
    background: var(--accent-soft);
    border-radius: 3px;
    padding: 0 2px;
  }
  .verlauf .markiert {
    color: #c62828;
    font-weight: 700;
  }
  .knoepfe {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin: 6px 0;
  }
  .kand {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .kand button {
    min-width: 150px;
    padding: 8px 14px;
    font-size: 16px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    border-width: 2px;
  }
  .kand .k0 {
    border-color: #003088;
  }
  .kand .k1 {
    border-color: #68217a;
  }
  .bu {
    font-size: 12px;
    color: var(--muted);
  }
  .kand .w {
    font-size: 12px;
    color: var(--muted);
  }
  .kand button.richtig {
    background: color-mix(in srgb, #2e7d32 14%, transparent);
  }
  .kand button.gewaehlt.falsch {
    background: color-mix(in srgb, #c62828 12%, transparent);
  }
  .kand button:disabled {
    opacity: 1;
    cursor: default;
  }
  .meldung {
    font-size: 15px;
    margin: 8px 0 4px;
  }
  .meldung.ok {
    color: #2e7d32;
  }
  .meldung.nein {
    color: #c62828;
  }
  .erkl {
    font-size: 14px;
    line-height: 1.5;
    margin: 4px 0;
  }
  .muted {
    color: var(--muted);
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
