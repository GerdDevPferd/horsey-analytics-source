<script lang="ts">
  // Schritt 2: alle Blunder der ganzen Partie suchen und jeweils den besseren Zug spielen.
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import { makeSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import DwRahmen from './DwRahmen.svelte';
  import * as DW from './durcharbeiten';
  import * as BL from './blunder';
  import type { GameEntry } from './games';
  import { lernstandGeaendert } from './durchSpeicher.svelte';
  import { t, zeigeSan } from './i18n.svelte';
  import { bewText } from './bewText';

  let { g, v, faelle, ev, onfertig }: { g: GameEntry; v: DW.Verlauf; faelle: BL.Fall[]; ev: BL.Ev; onfertig: (e: DW.Ergebnis, r: DW.Rueck[]) => void } = $props();

  let ply = $state(0);
  let phase = $state<'suchen' | 'spielen' | 'geloest'>('suchen');
  /** erledigte Fehler: selbst gefunden oder aufgelöst */
  let erledigt = $state<Record<number, boolean>>({});
  let fall = $state.raw<BL.Fall | null>(null);
  let meldung = $state('');
  let ok = $state<boolean | null>(null);
  let erklaerung = $state('');
  let gespielt = $state<string | null>(null);
  let best = $state<string | null>(null);
  let rechnet = $state(false);

  let rueck: DW.Rueck[] = [];
  const offen = $derived(faelle.filter((f) => !(f.ply in erledigt)));
  const eigener = $derived(ply > 0 && (ply % 2 === 1) === (g.farbe === 'white'));
  const nr = (i: number) => Math.floor(i / 2) + 1 + (i % 2 ? '…' : '.');
  const zug = (i: number) => nr(i) + ' ' + zeigeSan(v.san[i]);
  const san = (fen: string, u: string) => zeigeSan(makeSan(DW.stellung(fen), parseUci(u)!));
  const pct = (x: number) => Math.round(x) + ' %';

  async function erledigen(f: BL.Fall, gefunden: boolean) {
    erledigt = { ...erledigt, [f.ply]: gefunden };
    fall = f;
    gespielt = best = null;
    erklaerung = '';
    ok = gefunden;
    meldung = t(gefunden ? 'bl.richtig' : 'dw.blWar', { z: zug(f.ply), a: pct(f.vor), b: pct(f.nach) });
    ply = f.ply;
    phase = 'spielen';
    await BL.ergebnisMerken(await BL.staendeLaden(), 'finden', f.id, gefunden);
    lernstandGeaendert();
  }
  function markieren() {
    const f = faelle.find((x) => x.ply === ply - 1);
    if (f && !(f.ply in erledigt)) return erledigen(f, true);
    ok = null;
    meldung = t(f ? 'dw.blSchon' : 'dw.blNein', { z: zug(ply - 1) });
  }
  async function spielen(u: string) {
    if (phase !== 'spielen' || rechnet || !fall) return;
    gespielt = u;
    rechnet = true;
    const fen = fall.fens[fall.ply];
    const r = await BL.zugPruefen(ev, fen, u, null);
    rechnet = false;
    best = r.best;
    ok = r.ok;
    const gefunden = meldung;
    meldung = '';
    const w = (cp: number) => bewText(cp, g.farbe);
    erklaerung = r.ok
      ? t('bl.zugGut', { z: san(fen, u), w: w(r.cp) }) + (u !== r.best ? ' ' + t('bl.auch', { z: san(fen, r.best), w: w(r.cpBest) }) : '')
      : t('bl.zugSchwach', { z: san(fen, u), w: w(r.cp), b: san(fen, r.best), wb: w(r.cpBest) });
    rueck.push({
      name: zug(fall.ply),
      ok: erledigt[fall.ply],
      texte: [gefunden, erklaerung],
      ply: fall.ply,
      pfeile: [...(u !== r.best ? ([[u, 'blue']] as DW.Rueck['pfeile']) : []), [v.uci[fall.ply], 'red'], [r.best, 'green']],
    });
    phase = 'geloest';
  }
  function weiter() {
    if (!offen.length) return onfertig({ richtig: Object.values(erledigt).filter(Boolean).length, von: faelle.length }, rueck.sort((a, b) => a.ply - b.ply));
    phase = 'suchen';
    fall = null;
    gespielt = null;
    meldung = erklaerung = '';
  }
  const amFall = $derived(!!fall && phase !== 'suchen' && ply === fall.ply);
  const fen = $derived(amFall && gespielt && phase === 'spielen' ? DW.nachZug(v.fens[ply], gespielt) : v.fens[ply]);
  const letzter = $derived(amFall && gespielt && phase === 'spielen' ? gespielt : v.uci[ply - 1]);
  const pfeile = $derived.by((): DrawShape[] => {
    if (phase !== 'geloest' || !amFall) return [];
    const pf = (u: string, brush: string) => ({ orig: u.slice(0, 2) as never, dest: u.slice(2, 4) as never, brush });
    return [...(gespielt && gespielt !== best ? [pf(gespielt, 'blue')] : []), pf(v.uci[ply], 'red'), ...(best ? [pf(best, 'green')] : [])];
  });
  const marken = $derived(Object.fromEntries(Object.keys(erledigt).map((k) => [k, '??'])));
</script>

<DwRahmen {fen} seite={g.farbe} {letzter} shapes={pfeile} onzug={phase === 'spielen' && !rechnet ? spielen : undefined} san={v.san} {ply} onply={phase === 'spielen' ? undefined : (n) => ((ply = n), phase === 'suchen' && (meldung = ''))} {marken}>
  {#if phase === 'suchen'}
    <p class="aufgabe">{faelle.length === 1 ? t('dw.blAufgabe1') : t('dw.blAufgabe', { n: faelle.length })}</p>
    <p class="erkl muted">{t('dw.blHinweis')}{#if faelle.length > 1}{' '}{t('dw.blOffen', { n: offen.length })}{/if}</p>
    <div class="knoepfe">
      <button type="button" class="primary" disabled={!eigener} onclick={markieren}>{eigener ? t('dw.blDas', { z: zug(ply - 1) }) : t('bl.nurEigene')}</button>
      <button type="button" onclick={() => erledigen(offen[0], false)}>{t('dw.aufloesen')}</button>
    </div>
  {:else if phase === 'spielen'}
    <p class="aufgabe">{t('bl.spielenAufgabe')}</p>
  {/if}
  {#if meldung}<p class="meldung" class:ok={ok === true} class:nein={ok === false}>{meldung}</p>{/if}
  {#if rechnet}<p class="muted">{t('bl.rechnet')}</p>{/if}
  {#if phase === 'geloest'}
    <p class="meldung" class:ok={ok === true} class:nein={ok === false}>{erklaerung}</p>
    <div class="knoepfe"><button type="button" class="primary" onclick={weiter}>{offen.length ? t('dw.blWeiter') : t('dw.weiter')}</button></div>
  {/if}
</DwRahmen>
