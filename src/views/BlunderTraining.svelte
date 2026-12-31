<script lang="ts">
  // Trainer › Blunder finden (Leon 20.12.): zwei Übungen aus den eigenen bewerteten Partien.
  // „Blunder finden“: Zugfolge durchgehen, den Zug markieren, der die Partie gekippt hat, dann den besseren Zug spielen.
  // „Welcher Zug ist besser?“: guter Zug, dein Partiezug und ein Zug, auf den Spieler deines Levels hereinfallen.
  import { onDestroy } from 'svelte';
  import { Chess, normalizeMove, type Position } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';
  import { makeSan } from 'chessops/san';
  import { makeUci, parseUci } from 'chessops/util';
  import type { NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import Board from '../lib/Board.svelte';
  import Help from '../lib/Help.svelte';
  import { anmelden } from '../lib/ansichtMenue.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import { t, zeigeSan } from '../lib/i18n.svelte';
  import { tippt } from '../lib/tippen';
  import { istAktiv } from '../lib/ansicht.svelte';
  import { run, ensureLoaded } from '../lib/gamesRun.svelte';
  import { Engine } from '../lib/engine';
  import * as BL from '../lib/blunder';
  import { menschlich } from '../lib/verlockend';
  import KandidatenWahl from '../lib/KandidatenWahl.svelte';
  import { beiLernstandWechsel } from '../lib/durchSpeicher.svelte';
  import Icon from '../lib/Icon.svelte';
  import LichessLogo from '../lib/LichessLogo.svelte';
  import ChesscomLogo from '../lib/ChesscomLogo.svelte';
  import { partieOeffnen } from '../lib/partieLink';
  import { linkAt } from '../lib/games';
  import { einKlickZug } from '../lib/einKlick';
  import { trSettings } from '../lib/trainerSettings.svelte';

  // Leon 20.12.: „Blunder finden“ und „Besserer Zug“ sind eigene Tabs unter Trainer › Taktiken
  let { art }: { art: BL.Art } = $props();
  const ansichtAktiv = istAktiv();
  const modus = $derived(art);
  // Reihenfolge: Wiederholung (Spaced Repetition), neueste zuerst, Zufall (Leon 20.12.)
  let reihe = $state<BL.Reihe>((localStorage.getItem('bl-reihe') as BL.Reihe) || 'sr');
  function reiheSetzen(r: BL.Reihe) {
    reihe = r;
    localStorage.setItem('bl-reihe', r);
    naechste();
  }

  let st = $state<BL.Staende>({});
  let geladen = $state(false);
  const partien = $derived((void run.version, Object.values(run.data?.partien ?? {})));
  const fehlzuege = $derived(BL.faelleSuchen(partien, modus === 'finden' ? 20 : 10));
  // Besserer Zug: dazwischen Stellungen, die du richtig gespielt hast (Leon 23.12.), sonst wäre dein Zug immer falsch
  let gute = $state.raw<BL.Fall[]>([]);
  const faelle = $derived(gute.length ? [...fehlzuege, ...gute] : fehlzuege);
  (async () => {
    await ensureLoaded().catch(() => {});
    st = await BL.staendeLaden();
    if (modus === 'besser') gute = BL.guteMitFalle(partien, await BL.vorLaden());
    geladen = true;
    naechste();
  })();
  // „Partie durcharbeiten“ schreibt in denselben Lernstand
  beiLernstandWechsel(async () => (st = await BL.staendeLaden()));
  const zahl = $derived(BL.zaehlen(st, modus));
  // „Neueste zuerst“: Auswahlliste aller Übungen, neueste Partie oben
  const liste = $derived(reihe === 'neueste' ? BL.offeneFaelle(faelle, st, modus).sort((a, b) => b.partie.zeit_ms - a.partie.zeit_ms || a.ply - b.ply).slice(0, 300) : []);
  const listenText = (f: BL.Fall) => {
    const e = st[modus + '|' + f.id];
    return `${new Date(f.partie.zeit_ms).toLocaleDateString()} · ${f.partie.gegner} · ${zugNr(f.ply)} ${zeigeSan(f.san[f.ply])}${e ? (e.ok ? ' ✓' : ' ✗') : ''}`;
  };

  // eigener Stockfish für die Prüfungen (der App-Stockfish gehört dem Analysebrett)
  let engine: Engine | null = null;
  const sf = () => (engine ??= new Engine());
  // im Hintergrund die nächsten Übungen vorrechnen (zweiter Stockfish), damit die Pfeile gleich da sind
  let vorEngine: Engine | null = null;
  let vorAus = false;
  let vorLaeuft = false;
  /** hier schon gesucht */
  const ohneGute = new Set<string>();
  async function vorrechnen() {
    if (vorLaeuft || vorAus || !geladen) return;
    vorLaeuft = true;
    try {
      vorEngine ??= new Engine();
      await vorEngine.whenReady();
      const offen = BL.offeneFaelle(faelle, st, 'besser');
      const naechste: BL.Fall[] = [];
      const tmp = { ...st };
      let aus = fall?.id;
      for (let i = 0; i < 6; i++) {
        const f = BL.naechster(offen.filter((x) => !naechste.includes(x)), tmp, 'besser', aus, reihe === 'zufall' ? 'sr' : reihe);
        if (!f) break;
        naechste.push(f);
        aus = f.id;
      }
      for (const f of naechste) {
        if (vorAus) break;
        await BL.vorbereiten(f, (...a) => vorEngine!.evalOnce(...a), menschlich);
      }
      // auf drei Fehler etwa eine richtig gespielte Stellung, neueste Partien zuerst
      const da = new Set(gute.map((f) => f.partie.id));
      const suche = [...partien].filter((g) => !da.has(g.id) && !ohneGute.has(g.id)).sort((a, b) => b.zeit_ms - a.zeit_ms);
      for (const g of suche) {
        if (vorAus || gute.length >= Math.min(40, fehlzuege.length / 3)) break;
        ohneGute.add(g.id);
        if (!BL.guteZuege(g).length) continue;
        const neu = await BL.guteSuchen(g, (...a) => vorEngine!.evalOnce(...a), menschlich, 1, 3, () => vorAus);
        if (neu.length) gute = [...gute, ...neu];
      }
    } catch (e) {
      console.warn('Vorrechnen:', e);
    } finally {
      vorLaeuft = false;
    }
  }
  $effect(() => {
    if (modus === 'besser' && geladen && fall) vorrechnen();
  });
  onDestroy(() => {
    vorAus = true;
    engine?.destroy();
    vorEngine?.destroy();
  });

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
  let vor = $state.raw<BL.Vorbereitet | null>(null);
  let auswahl = $state.raw<BL.Wahl | null>(null);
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
    zeigen(BL.naechster(faelle, st, modus, fall?.id, reihe));
  }
  /** eine bestimmte Übung (Auswahl in der Liste) */
  function zeigen(f: BL.Fall | null) {
    lauf++;
    meldung = '';
    meldungOk = null;
    erklaerung = '';
    gefunden = null;
    eigenerZug = null;
    besterZug = null;
    gewaehlt = null;
    vor = auswahl = null;
    rechnet = false;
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
    const v = await BL.vorbereitet(f.id);
    const best = v?.best ?? (await sf().evalOnce(f.fens[f.ply], 1200, undefined, 1).catch(() => null))?.best ?? null;
    if (meinLauf !== lauf) return;
    besterZug = best;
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
    const r = await BL.zugPruefen((...a) => sf().evalOnce(...a), f.fens[f.ply], u, besterZug).catch(() => null);
    if (meinLauf !== lauf) return;
    if (!r) {
      // Stockfish ausgefallen (Meldung unten rechts): Zug zurück, noch einmal versuchen
      eigenerZug = '';
      zeigePly = f.ply;
      rechnet = false;
      return;
    }
    besterZug = r.best;
    rechnet = false;
    const p = posVor(f, f.ply);
    meldungOk = r.ok && gefunden !== false ? true : r.ok ? null : false;
    erklaerung = r.ok
      ? t('bl.zugGut', { z: zeigeSan(sanVon(p, u)), w: bewText(r.cp) }) + (u !== r.best ? ' ' + t('bl.auch', { z: zeigeSan(sanVon(p, r.best)), w: bewText(r.cpBest) }) : '')
      : t('bl.zugSchwach', { z: zeigeSan(sanVon(p, u)), w: bewText(r.cp), b: zeigeSan(sanVon(p, r.best)), wb: bewText(r.cpBest) });
    phase = 'fertig';
  }

  // ---------- Welcher Zug ist besser?
  async function vergleichVorbereiten(f: BL.Fall) {
    const meinLauf = lauf;
    rechnet = true;
    // vorgerechnet (Partien-Check oder Hintergrund) → sofort; sonst jetzt rechnen und für später merken
    const v = await BL.vorbereiten(f, (...a) => sf().evalOnce(...a), menschlich).catch(() => null);
    if (meinLauf !== lauf) return;
    if (!v) {
      rechnet = false;
      return;
    }
    const w = BL.wahl(f, v);
    if (!w) {
      // Stockfish hält den Partiezug doch für gut, und es gibt keine Falle: überspringen
      await BL.weglegen(st, 'besser', f.id);
      st = { ...st };
      naechste();
      return;
    }
    vor = v;
    auswahl = w;
    rechnet = false;
    phase = 'waehlen';
  }
  async function waehlen(u: string) {
    if (!fall || phase !== 'waehlen' || !auswahl) return;
    gewaehlt = u;
    phase = 'fertig';
    await BL.ergebnisMerken(st, 'besser', fall.id, u === auswahl.richtig);
    st = { ...st };
  }
  // Nach der Auflösung durch die ganze Partie blättern (Leon 20.12.)
  function blaettern(d: number) {
    if (!fall || phase !== 'fertig') return;
    zeigePly = Math.max(0, Math.min(fall.uci.length, d === Infinity ? fall.uci.length : d === -Infinity ? 0 : zeigePly + d));
  }
  function einKlick(sq: string) {
    if (!trSettings.oneClick || !fall || phase !== 'spielen' || rechnet) return;
    const u = einKlickZug(posVor(fall, fall.ply), sq);
    if (u) pruefen(u);
  }
  const imAnalysebrett = () => fall && partieOeffnen(fall.partie.id, fall.ply);
  function partieZugZeigen() {
    if (!fall) return;
    zeigePly = zeigePly === fall.ply ? fall.ply + 1 : fall.ply;
  }

  const shapes = $derived.by<DrawShape[]>(() => {
    if (!fall) return [];
    const pfeil = (u: string | null, brush: string): DrawShape[] => (u ? [{ orig: u.slice(0, 2) as never, dest: u.slice(2, 4) as never, brush }] : []);
    if (modus === 'besser') return auswahl && zeigePly === fall.ply ? BL.wahlPfeile(auswahl, phase === 'fertig') : [];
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
    } else if (phase === 'fertig' && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      naechste();
    } else if (phase === 'fertig' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      blaettern(e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'Home' ? -Infinity : Infinity);
    }
  }

  const gegner = $derived(fall ? `${fall.partie.gegner}${fall.partie.gegnerElo ? ' (' + fall.partie.gegnerElo + ')' : ''}` : '');
  const datum = $derived(fall ? new Date(fall.partie.zeit_ms).toLocaleDateString() : '');
  const zugNr = (ply: number) => Math.floor(ply / 2) + 1 + (ply % 2 ? '…' : '.');
  /** gezeigte Züge als Text (bis zum aktuellen) */
  const verlauf = $derived.by(() => {
    if (!fall || (modus !== 'finden' && phase !== 'fertig')) return [] as { ply: number; text: string }[];
    const bis = phase === 'suchen' ? start + idx : phase === 'fertig' ? fall.uci.length : ende;
    const out: { ply: number; text: string }[] = [];
    const ab = phase === 'fertig' ? 0 : start;
    for (let i = ab; i < bis; i++) out.push({ ply: i, text: (i % 2 === 0 || i === ab ? zugNr(i) + ' ' : '') + zeigeSan(fall.san[i]) });
    return out;
  });
  const nOffen = $derived(BL.offeneFaelle(faelle, st, modus).length);
  const nFaellig = $derived(BL.anzahlFaellig(faelle, st, modus));
  anmelden({
    titel: () => t('nav.trainer'),
    ord: 1,
    punkte: () =>
      !fall
        ? []
        : [
            { icon: 'brett', text: t('nk.analyseT'), titel: t('bl.analyseT'), tun: imAnalysebrett },
            ...(!fall.partie.link ? [] : [{ icon: 'ext' as const, text: t(fall.partie.plattform === 'chesscom' ? 'mn.beiCc' : 'nk.lichess'), tun: () => fall && window.open(linkAt(fall.partie, fall.ply + 1), '_blank', 'noopener') }]),
          ],
  });
</script>

{#snippet zugSpan(v: { ply: number; text: string })}
  {@const fertigBlaettern = phase === 'fertig'}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <span
    class="vz"
    class:klickbar={fertigBlaettern}
    class:markiert={phase !== 'suchen' && v.ply === fall?.ply && (modus === 'finden' || auswahl?.richtig !== fall?.uci[fall.ply])}
    class:aktuell={phase === 'suchen' ? v.ply === start + idx - 1 : fertigBlaettern && v.ply === zeigePly - 1}
    onclick={() => fertigBlaettern && (zeigePly = v.ply + 1)}>{v.text}{phase !== 'suchen' && v.ply === fall?.ply && (modus === 'finden' || auswahl?.richtig !== fall?.uci[fall.ply]) ? '??' : ''}</span>
{/snippet}

<svelte:window onkeydown={taste} />

<div class="tr">
  <div class="tr-m">
    <div class="brett">
      <Board {pos} {orientation} {lastMove} {shapes} interactive={modus === 'finden' && phase === 'spielen' && !rechnet} onmove={zug} ontarget={einKlick} keyinput={false} toene />
    </div>
  </div>
  <div class="tr-r">
    <!-- Leon 24.12.: neben dem Brett nur die Aufgabe; Reihenfolge und Auswahl stehen im Menü ⚙︎ -->
    <div class="kopf">
      <Mehr titel={t('mn.uebung')} abweichend={[reihe !== 'sr' && t(reihe === 'neueste' ? 'bl.reiheNeu' : 'bl.reiheZufall')]}>
        <label title={t('bl.reiheT')}>{t('mn.reihe')}
          <select class="reihe" value={reihe} onchange={(e) => reiheSetzen(e.currentTarget.value as BL.Reihe)}>
            <option value="sr">{t('bl.reiheSr')}</option>
            <option value="neueste">{t('bl.reiheNeu')}</option>
            <option value="zufall">{t('bl.reiheZufall')}</option>
          </select>
        </label>
        {#if reihe === 'neueste' && liste.length}
          <select class="wahl" value={fall?.id ?? ''} title={t('bl.wahlT')} aria-label={t('bl.wahlT')} onchange={(e) => zeigen(liste.find((f) => f.id === e.currentTarget.value) ?? null)}>
            {#each liste as f (f.id)}<option value={f.id}>{listenText(f)}</option>{/each}
          </select>
        {/if}
        <span>{t('mn.anleitung')} <Help text={t('bl.hilfe')} /></span>
      </Mehr>
    </div>
    {#if !fall}{@render zahlenzeile()}{/if}

    {#if !geladen}
      <p class="muted">…</p>
    {:else if !fall}
      <p class="muted">{t('bl.leer')}</p>
    {:else}
      <div class="kasten">
        <p class="quelle">
          {t('bl.quelle', { g: gegner, d: datum, f: t(fall.partie.farbe === 'white' ? 'ed.white' : 'ed.black') })}
          {#if phase === 'fertig'}
            <button type="button" class="ik" title={t('bl.analyseT')} aria-label={t('bl.analyseT')} onclick={imAnalysebrett}><Icon name="brett" size={15} /></button>
            {#if fall.partie.link}<a class="ik" href={linkAt(fall.partie, fall.ply + 1)} target="_blank" rel="noopener" title={fall.partie.plattform === 'chesscom' ? 'Chess.com' : 'Lichess'}>{#if fall.partie.plattform === 'chesscom'}<ChesscomLogo size={14} />{:else}<LichessLogo size={14} />{/if}</a>{/if}
          {/if}
        </p>

        {#if modus === 'finden'}
          {#if phase === 'suchen'}
            <p class="aufgabe">{t('bl.findenAufgabe')}</p>
          {:else if phase === 'spielen'}
            <p class="aufgabe">{t('bl.spielenAufgabe')}</p>
          {/if}
          <p class="verlauf">
            {#each verlauf as v (v.ply)}{@render zugSpan(v)}{/each}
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
        {:else if vor && auswahl}
          <KandidatenWahl {fall} {vor} wahl={auswahl} {gewaehlt} onwahl={waehlen} />
        {/if}

        {#if meldung}<p class="meldung" class:ok={meldungOk === true} class:nein={meldungOk === false}>{meldung}</p>{/if}
        {#if rechnet && phase !== 'rechnen'}<p class="muted">{t('bl.rechnet')}</p>{/if}
        {#if erklaerung}<p class="erkl">{erklaerung}</p>{/if}
        {#if phase === 'fertig'}
          {#if modus === 'besser'}
            <p class="verlauf">{#each verlauf as v (v.ply)}{@render zugSpan(v)}{/each}</p>
          {/if}
          <div class="knoepfe">
            <button type="button" class="primary" onclick={naechste}>{t('bl.weiter')}</button>
            <button type="button" onclick={partieZugZeigen}>{zeigePly === fall.ply ? t('bl.nachZug') : t('bl.vorZug')}</button>
            <span class="nav">
              <button type="button" onclick={() => blaettern(-Infinity)} aria-label="|◀">|◀</button>
              <button type="button" onclick={() => blaettern(-1)} aria-label="◀">◀</button>
              <button type="button" onclick={() => blaettern(1)} aria-label="▶">▶</button>
              <button type="button" onclick={() => blaettern(Infinity)} aria-label="▶|">▶|</button>
            </span>
          </div>
        {/if}
      </div>
    {/if}
    <!-- unter der Aufgabe, damit deren Text beim Auflösen nicht verrutscht (Leon 30.12.) -->
    {#if fall && phase === 'fertig'}{@render zahlenzeile()}{/if}
  </div>
</div>

{#snippet zahlenzeile()}
  <div class="zahlen">
    {#if fall}<!-- die Aufgabe bleibt das Große -->{:else if reihe === 'sr'}<div class="leit"><b>{nFaellig}</b><span>{t(nFaellig === 1 ? 'gz.faellig1' : 'gz.faellig')}</span></div>
    {:else}<div class="leit"><b>{nOffen}</b><span>{t(nOffen === 1 ? 'gz.aufgabe1' : 'gz.aufgaben')}</span></div>{/if}
    <div class="neben">
      {#if reihe === 'sr'}<span><b>{nOffen}</b> {t('bl.aufgaben')}</span>{/if}
      {#if zahl.n}<span><b>{Math.round((100 * zahl.richtig) / zahl.n)} %</b> {t('bl.richtigQuote', { n: zahl.n })}</span>{/if}
    </div>
  </div>
{/snippet}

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
    gap: 16px;
  }
  .kopf {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
  }
  .kopf :global(.an) {
    font-weight: 600;
  }
  .quelle {
    font-size: 12.5px;
    color: var(--muted);
    margin: 0 0 8px;
  }
  .quelle a {
    text-decoration: none;
  }
  .aufgabe {
    font-size: 18px;
    line-height: 1.35;
    font-weight: 600;
    margin: 0 0 8px;
  }
  .verlauf {
    font-size: 14px;
    line-height: 1.7;
    margin: 0 0 8px;
  }
  .verlauf .klickbar {
    cursor: pointer;
  }
  .verlauf .klickbar:hover {
    color: var(--accent);
  }
  .quelle .ik {
    display: inline-flex;
    vertical-align: middle;
    border: none;
    background: none;
    padding: 0 4px;
    color: var(--muted);
    cursor: pointer;
  }
  .quelle .ik:hover {
    color: var(--accent);
  }
  .nav {
    display: inline-flex;
    gap: 4px;
    margin-left: auto;
  }
  .reihe,
  .wahl {
    font-size: 13px;
    max-width: 260px;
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
    margin: 8px 0;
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
