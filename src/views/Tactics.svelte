<script lang="ts">
  import { onDestroy } from 'svelte';
  import { istAktiv } from '../lib/ansicht.svelte';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  import { escHtml } from '../lib/sicher';
  import { partieLinkHtml } from '../lib/partieLink';
  import * as TB from '../lib/tasten.svelte';
  // Trainer › Taktik wie im alten Programm (taktik_kopf, TAKTIK_HTML, TAKTIK_JS, tk_naechste/tk_zug/tk_loeschen):
  // Aufgaben aus deinen Partien, fällige zuerst; Hinweis in drei Stufen, Lösung zeigen, Bewertung 1–4, Löschen mit
  // Rückgängig, ←/→ durch die gezeigten Stellungen.
  import { Chess, type Position } from 'chessops/chess';
  import { makeFen, parseFen } from 'chessops/fen';
  import { makeSan } from 'chessops/san';
  import { parseUci, makeUci } from 'chessops/util';
  import { normalizeMove } from 'chessops/chess';
  import type { NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import { einKlickZug } from '../lib/einKlick';
  import Menu from '../lib/Menu.svelte';
  import { anmelden } from '../lib/ansichtMenue.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import Icon from '../lib/Icon.svelte';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import { beiLernstandWechsel } from '../lib/durchSpeicher.svelte';
  import { names } from '../lib/gamesRun.svelte';
  import { loadGames } from '../lib/games';
  import * as TR from '../lib/trainer';
  import { trainerZusammen } from '../lib/zusammen';
  import { solangeLeer } from '../lib/wiederkehr.svelte';
  import * as TK from '../lib/tactics';
  import { taktikPruefer } from '../lib/taktikPruefer';
  import * as FP from '../lib/fremdePartien';
  import * as B from '../lib/batch.svelte';
  import { trSettings, saveTrSettings } from '../lib/trainerSettings.svelte';
  import { wiederText } from '../lib/wiederText';

  const en = $derived(i18n.lang === 'en');
  let d = $state.raw<TK.TacticsData>({ partien: {}, aufgaben: {}, geloescht: {} });
  let s = $state<TK.TkSettings>({ ...TK.TK_DEFAULTS });
  let tr = $state<TR.TrainerData | null>(null);
  let ich = $state('');
  let offenePartien = $state(0);
  let geladen = $state(false);

  let A = $state.raw<TK.Aufgabe | null>(null);
  let neuK = $state(false);
  let schritt = 0;
  let fehler = false;
  let fertig = $state(false);
  let offen = $state(false);
  let laeuft = $state(false);
  let umg = $state(false);
  let H = $state.raw<{ f: string; m: string }[]>([]);
  let hi = $state(0);
  let rahmen = $state('');
  /** stärkster Hinweis bei dieser Aufgabe (0 keiner, 1 Figur, 2 Zug), auch wenn er wieder ausgeblendet ist */
  let geholfen = $state(0);
  const hoechste = $derived(TR.hoechstNote(geholfen));
  /** ohne eigene Bewertung zählt richtig als „Gut“, mit Hinweis weniger */
  const note = $derived(Math.min(3, hoechste) as 1 | 2 | 3);
  const hilfeText = () => (geholfen ? `<br><span class=klein>${esc(t(geholfen > 1 ? 'tr.hilfeZug' : 'tr.hilfeFigur'))}</span>` : '');
  let zeich = $state<{ h: number; shapes: DrawShape[] }>({ h: 0, shapes: [] });
  let knoepfe = $state<'frage' | 'weiter' | 'noten' | ''>('');
  let aufgabe = $state('');
  let info = $state('');
  let motive = $state('');
  let vorschau = $state<Record<number, number>>({});
  let geloescht = $state<string | null>(null);
  let anim = 0;
  const pruefer = taktikPruefer();
  onDestroy(() => pruefer.ende());

  const esc = (x: string) => escHtml(x);
  const fromFen = (f: string) => Chess.fromSetup(parseFen(f).unwrap()).unwrap();
  const sichtbar = $derived(TK.visible(d, s));
  const anz = $derived(Object.fromEntries(TK.ARTEN.map((k) => [k, sichtbar.filter((a) => a.art === k).length])) as Record<TK.Art, number>);
  /** zählt hoch, solange nichts zu üben ist: Zahlen hängen auch an der Uhr */
  let takt = $state(0);
  const zahlen = $derived(takt >= 0 && tr ? TK.zahlen(d, s, tr.karten) : null);
  const kurz = $derived(s.arten.length === TK.ARTEN.length ? t('tr.alle') : `${s.arten.length}/${TK.ARTEN.length}`);
  const ichName = $derived(ich || (en ? 'You' : 'Du'));

  const shown = $derived(H.length ? fromFen(H[hi].f) : null);
  const lastMove = $derived.by((): [string, string] | undefined => {
    const m = H[hi]?.m;
    if (!m) return undefined;
    const p = parseUci(m);
    if (!p || !('from' in p)) return undefined;
    // Rochade (König schlägt Turm) als Königszug markieren
    return [m.slice(0, 2), m.slice(2, 4)];
  });
  const aktiv = $derived(!!A && !fertig && !laeuft && hi === H.length - 1);
  const orientation = $derived<'white' | 'black'>(((A?.farbe ?? 'white') === 'black') !== umg ? 'black' : 'white');

  async function laden() {
    d = await TK.loadTactics();
    s = await TK.loadTkSettings();
    tr = await TR.loadData();
    ich = (await names()).lichess;
    const g = await loadGames();
    offenePartien = Object.values(g.partien).filter((e) => e.id && !(e.id in d.partien)).length;
    geladen = true;
    naechste();
  }
  laden();
  solangeLeer(
    () => geladen && !A,
    () => {
      if (tr && !laeuft && TK.liste(d, s, tr.karten).length) naechste();
      else takt++;
    },
  );

  beiLernstandWechsel(async () => {
    if (!tr) return;
    d = await TK.loadTactics();
    tr = await TR.loadData();
  });

  async function saveTr() {
    const x = tr && ($state.snapshot(tr) as TR.TrainerData);
    try {
      // Karten, die ein anderes Fenster inzwischen beantwortet hat, auch hier übernehmen
      if (x && (await TR.saveData(x)) && tr) trainerZusammen(tr, x);
    } catch { /* gemeldet von db.ts; der Stand bleibt im Speicher und geht mit der nächsten Antwort mit */ }
  }
  const tageText = (n: number) => (n === 0 ? wiederText() : t('tr.inTagen', { n, t: n === 1 ? t('tr.tag') : t('tr.tageDat') }));

  function infoText(a: TK.Aufgabe, mitLoesung: boolean): string {
    const i = TK.info(a, ichName);
    const dt = a.zeit ? new Date(a.zeit).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
    let h =
      partieLinkHtml({ id: a.partie, link: a.link, eigen: a.art !== 'fremd' && a.partie !== 'import' }, a.halbzug, `♔ ${esc(i.weiss)} – ♚ ${esc(i.schwarz)}`, `${t('tk.partie')} · ${t('ed.white')} – ${t('ed.black')}`) +
      (dt ? ' · ' + dt : '') +
      (a.tempo ? ' · ' + esc(a.tempo) : '');
    if (mitLoesung) {
      // Art als kurzes Wort (Leon 30.12.): Verpasst, Gefunden, Gegner, Import
      const art = a.art === 'fremd' ? t('tk.artImport') : t(ART_NAME[a.art][0] as never);
      h += `<br><span class="tk-art tk-${a.art}">${esc(art)}</span>`;
      if (a.art === 'verpasst') h += esc(t('tk.verpasst')) + '<b>' + esc(zeigeSan(i.gespielt)) + '</b>';
      else if (a.art === 'gegner') h += esc(t('tk.nachFehler')) + esc(a.gegner) + esc(a.gegner_fand ? t('tk.gegnerJ') : t('tk.gegnerN'));
      else if (a.art === 'fremd' && a.rating) h += 'Rating ' + a.rating;
    }
    return h;
  }

  function frage(a: TK.Aufgabe): string {
    const x = tr!.karten['taktik|' + a.id];
    const zuege = (a.loesung.length + 1) >> 1;
    return (
      `<b>${esc(t('tk.finde'))}${esc(a.farbe === 'white' ? t('ed.white') : t('ed.black'))}</b> · <span class=klein>${zuege}${esc(zuege === 1 ? t('tk.zug') : t('tk.zuege'))}` +
      (x ? ` · ${esc(t('tr.iv'))} ${TR.interval(x)} ${esc(TR.interval(x) === 1 ? t('tr.tag') : t('tr.tage'))}` : ` · ${esc(t('tr.neuK'))}`) +
      '</span>'
    );
  }
  /** Lösung alter Aufgaben im Hintergrund auf ein zu frühes Ende geprüft */
  let ergaenzt: Promise<void> = Promise.resolve();

  function naechste(skip = '') {
    if (laeuft || !tr) return;
    TR.tagPruefen(tr);
    takt++;
    geloescht = null;
    const liste = TK.liste(d, s, tr.karten);
    const rest = liste.filter((a) => a.id !== skip);
    const a = (rest.length ? rest : liste)[0] ?? null;
    fertig = false;
    offen = false;
    fehler = false;
    schritt = 0;
    geholfen = 0;
    rahmen = '';
    zeich = { h: 0, shapes: [] };
    motive = '';
    A = a;
    if (!a) {
      aufgabe = esc(t('tk.leer'));
      info = sichtbar.length ? '' : esc(t('tk.leer2'));
      H = [];
      knoepfe = '';
      return;
    }
    const x = tr.karten['taktik|' + a.id];
    neuK = !x;
    aufgabe = frage(a);
    ergaenzt = pruefer.ergaenzen(a).then((neu) => {
      if (neu !== a) d = { ...d, aufgaben: { ...d.aufgaben, [a.id]: neu } };
      if (A !== a) return;
      A = neu;
      if (aufgabe === frage(a)) aufgabe = frage(neu);
    });
    info = infoText(a, false);
    knoepfe = 'frage';
    H = [{ f: a.fen0, m: '' }];
    hi = 0;
    const id = ++anim;
    laeuft = true;
    setTimeout(() => {
      if (id !== anim) return;
      H = [...H, { f: a.fen, m: a.letzter }];
      hi = 1;
      laeuft = false;
    }, 450);
  }

  function aktPos(): Position {
    const p = fromFen(A!.fen);
    for (const u of A!.loesung.slice(0, schritt)) p.play(parseUci(u)!);
    return p;
  }

  // 1-Klick wie im Trainer (Leon 20.12.)
  function einKlick(sq: string) {
    if (!trSettings.oneClick || !A || !aktiv) return;
    const u = einKlickZug(aktPos(), sq, [A.loesung[schritt]]);
    if (u) ziehen(u.slice(0, 2), u.slice(2, 4), u[4] === 'q' ? 'queen' : undefined);
  }
  async function ziehen(orig: string, dest: string, promotion?: Role) {
    if (!A || fertig || laeuft || !tr) return;
    const b = aktPos();
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(b, m);
    if (!b.isLegal(nm)) return;
    const uci = makeUci(nm);
    const nach = b.clone();
    nach.play(nm);
    const richtig = uci === A.loesung[schritt] || nach.isCheckmate();
    const key = 'taktik|' + A.id;
    if (!richtig) {
      // Gewinnt der Zug genauso, ist er kein Fehler (Leon 30.12.)
      const vorher = { H, aufgabe };
      H = [...H, { f: makeFen(nach.toSetup()), m: uci }];
      hi = H.length - 1;
      aufgabe = `<span class=klein>${esc(t('tk.prueft'))}</span>`;
      laeuft = true;
      const san = zeigeSan(makeSan(b, nm));
      const urteil = await pruefer.pruefen(A, makeFen(b.toSetup()), A.loesung[schritt], uci);
      laeuft = false;
      if (urteil === 'gleich') {
        A = await TK.kuerzenUndSpeichern(A, schritt);
        d = { ...d, aufgaben: { ...d.aufgaben, [A.id]: A } };
        rahmen = '#2e7d32';
        zeich = { h: 0, shapes: [] };
        let x: TR.CardState | null = null;
        if (!fehler) {
          x = TR.tkRichtig(tr, key);
          saveTr();
        }
        return ende(true, x, san);
      }
      H = vorher.H;
      hi = H.length - 1;
      if (urteil === 'gewinnt') {
        aufgabe = `<span class=ok>${esc(t('tk.auchMatt', { z: san }))}</span>`;
        return;
      }
      if (!fehler) {
        TR.tkFalsch(tr, key);
        saveTr();
      }
      fehler = true;
      // Stellung mit rotem Rahmen neu zeichnen (die Figur springt zurück), nach 500 ms wieder normal
      H = [...H];
      rahmen = '#c62828';
      laeuft = true;
      setTimeout(() => {
        rahmen = '';
        laeuft = false;
      }, 500);
      aufgabe = `<span class=falsch>${esc(t('tk.falsch'))}</span>`;
      return;
    }
    H = [...H, { f: makeFen(nach.toSetup()), m: uci }];
    hi = H.length - 1;
    rahmen = '#2e7d32';
    zeich = { h: 0, shapes: [] };
    if (schritt + 1 >= A.loesung.length && TK.endeOffen(A)) {
      laeuft = true;
      await ergaenzt;
      laeuft = false;
    }
    if (schritt + 1 >= A.loesung.length || nach.isCheckmate()) {
      let x: TR.CardState | null = null;
      if (!fehler) {
        x = TR.tkRichtig(tr, key);
        saveTr();
      }
      return ende(true, x);
    }
    aufgabe = `<span class=ok>${esc(t('tk.weiter'))}</span>`;
    const antwort = A.loesung[schritt + 1];
    schritt += 2;
    laeuft = true;
    setTimeout(() => {
      const p2 = nach.clone();
      p2.play(parseUci(antwort)!);
      H = [...H, { f: makeFen(p2.toSetup()), m: antwort }];
      hi = H.length - 1;
      rahmen = '';
      laeuft = false;
    }, 450);
  }

  function loesungSan(a: TK.Aufgabe) {
    return TK.sans(a).map((x) => esc(zeigeSan(x))).join(' ');
  }

  async function ende(geloest: boolean, x: TR.CardState | null, anderer = '') {
    if (!A || !tr) return;
    fertig = true;
    const ok = geloest && !fehler;
    let h = (ok ? `<span class=ok>${esc(t('tk.geloest'))}</span> ${esc(t('tk.loes'))}` : `<span class=falsch>${esc(t('tk.loes'))}</span> `) + `<b>${loesungSan(A)}</b>` + (anderer ? `<br><span class=klein>${esc(t('tk.auch', { z: anderer }))}</span>` : '');
    info = infoText(A, true);
    const mot = (A.motive ?? []).map((m) => t(`tk.m.${m}` as never)).filter(Boolean);
    motive = mot.length ? t('tk.motive') + mot.join(', ') : '';
    if (ok && x) vorschau = TR.preview(x);
    if (ok) h += hilfeText();
    if (ok && trSettings.rating && hoechste > 1) {
      offen = true;
      if (!geholfen) h += `<br><span class=klein>${esc(t('tr.bewerten'))}</span>`;
      knoepfe = 'noten';
    } else if (ok) {
      TR.rateKey(tr, 'taktik|' + A.id, note);
      await saveTr();
      h += `<br><span class=klein>${esc(t('tr.wieder'))}${esc(tageText(vorschau[note]))}</span>`;
      knoepfe = 'weiter';
    } else {
      h += `<br><span class=klein>${esc(t('tr.wieder'))}${esc(wiederText())}</span>`;
      knoepfe = 'weiter';
    }
    aufgabe = h;
  }

  function aufgeben() {
    if (!A || fertig || laeuft || !tr) return;
    if (!fehler) {
      TR.tkFalsch(tr, 'taktik|' + A.id);
      saveTr();
    }
    fehler = true;
    const b = aktPos();
    const fens: { f: string; m: string }[] = [];
    for (const u of A.loesung.slice(schritt)) {
      b.play(parseUci(u)!);
      fens.push({ f: makeFen(b.toSetup()), m: u });
    }
    laeuft = true;
    zeich = { h: 0, shapes: [] };
    const id = ++anim;
    let i = 0;
    const weiter = () => {
      if (id !== anim) return;
      if (i >= fens.length) {
        laeuft = false;
        ende(false, null);
        return;
      }
      H = [...H, fens[i++]];
      hi = H.length - 1;
      setTimeout(weiter, 600);
    };
    weiter();
  }

  async function bewerten(n: 1 | 2 | 3 | 4) {
    if (!offen || !A || !tr) return;
    offen = false;
    TR.rateKey(tr, 'taktik|' + A.id, Math.min(n, hoechste) as typeof n);
    await saveTr();
    naechste();
  }

  async function loeschen() {
    if (!A || laeuft) return;
    const id = A.id;
    d = await TK.taktikAendern((x) => {
      if (x.aufgaben[id]) x.geloescht[id] = x.aufgaben[id];
      delete x.aufgaben[id];
    });
    naechste();
    geloescht = id;
  }
  async function rueckgaengig(e: Event) {
    e.preventDefault();
    const id = geloescht;
    if (!id) return;
    d = await TK.taktikAendern((x) => {
      const a = x.geloescht[id];
      delete x.geloescht[id];
      if (a && typeof a === 'object') x.aufgaben[id] = a;
    });
    geloescht = null;
    naechste();
  }

  // Hinweis in Stufen: 1. Startfeld, 2. Zugpfeil, 3. wieder weg
  function hinweis() {
    if (!A || fertig || laeuft) return;
    hi = H.length - 1;
    geholfen = Math.max(geholfen, (zeich.h + 1) % 3);
    if (zeich.h === 2) {
      zeich = { h: 0, shapes: [] };
      return;
    }
    const z = A.loesung[schritt];
    if (zeich.h === 1) zeich = { h: 2, shapes: [{ orig: z.slice(0, 2) as Key, dest: z.slice(2, 4) as Key, brush: 'hover' }] };
    else zeich = { h: 1, shapes: [{ orig: z.slice(0, 2) as Key, brush: 'hover' }] };
  }

  async function zurAnalyse() {
    if (!A) return;
    const i = TK.info(A, ichName);
    const dt = A.zeit ? new Date(A.zeit).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
    const name = (en ? 'Tactic' : 'Taktik') + `: ${i.weiss} – ${i.schwarz}` + (dt ? `, ${dt}` : '');
    const neben: Record<number, string[]> = A.gespielt_uci && A.gespielt_uci !== A.loesung[0] ? { 1: [A.gespielt_uci] } : {};
    await openInAnalysis(A.fen0, [A.letzter, ...A.loesung], 1, name, A.farbe === 'black', neben);
  }

  function hZeigen(i: number) {
    if (!H.length || laeuft) return;
    hi = Math.max(0, Math.min(H.length - 1, i));
  }

  function onKey(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    if ((e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
    const a = TB.welche(e, ['loesung', 'ueberspringen', 'hinweis', 'analyse', 'drehen', 'nochmal', 'schwer', 'gut', 'leicht', 'weiter', 'loeschen', 'zurueck', 'vor', 'anfang', 'ende']);
    const weiter = a === 'weiter' || (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey);
    const note = ({ nochmal: 1, schwer: 2, gut: 3, leicht: 4 } as Record<string, 1 | 2 | 3 | 4>)[a ?? ''];
    if (a === 'loesung' && knoepfe === 'frage') aufgeben();
    else if (a === 'ueberspringen' && knoepfe === 'frage') naechste(A?.id);
    else if (a === 'hinweis' && knoepfe === 'frage') hinweis();
    else if (a === 'analyse') zurAnalyse();
    else if (a === 'drehen') umg = !umg;
    else if (offen && note) bewerten(note);
    else if (offen && weiter) bewerten(3);
    else if (fertig && !offen && weiter) naechste();
    else if (a === 'loeschen') loeschen();
    else if (a === 'zurueck') hZeigen(hi - 1);
    else if (a === 'vor') hZeigen(hi + 1);
    else if (a === 'anfang') hZeigen(0);
    else if (a === 'ende') hZeigen(H.length - 1);
    else return;
    e.preventDefault();
  }

  async function einstellen() {
    await TK.saveTkSettings(s);
    naechste();
  }
  function artUmschalten(k: TK.Art, an: boolean) {
    const neu = an ? [...s.arten, k] : s.arten.filter((x) => x !== k);
    s.arten = TK.ARTEN.filter((x) => neu.includes(x));
    if (!s.arten.length) s.arten = [...TK.ARTEN];
    einstellen();
  }
  // Import (Leons Liste 22): Lichess-Rätsel (CSV) übernehmen oder fremde Partien (PGN) durchsuchen
  let importMeldung = $state('');
  let optOffen = $state(false);
  async function raetselImport(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const l = FP.leseRaetselCsv(await f.text());
    let n = 0;
    d = await TK.taktikAendern((x) => (n = TK.importRaetsel(x, l)));
    importMeldung = t('tk.importN', { n });
    naechste();
  }
  async function pgnSuchen(e: Event) {
    const fs = [...((e.target as HTMLInputElement).files ?? [])];
    if (!fs.length) return;
    const partien = (await Promise.all(fs.map((f) => f.text()))).flatMap((x) => FP.lesePgn(x));
    optOffen = false;
    importMeldung = t('tk.pgnN', { n: partien.length });
    if (!partien.length) return;
    await B.runTactics((x) => (d = x), partien.map((p) => ({ ...FP.alsEintrag(p, 'white'), gegner: `${p.weiss} – ${p.schwarz}` })));
    naechste();
  }

  async function suchen() {
    await B.runTactics((x) => (d = x));
    const g = await loadGames();
    offenePartien = Object.values(g.partien).filter((e) => e.id && !(e.id in d.partien)).length;
    naechste();
  }
  const standText = $derived(
    d.zeit
      ? t('tk.stand', { d: TK.zeitText(d.zeit, en), n: sichtbar.length, p: Object.keys(d.partien).length }) + (offenePartien ? t('tk.offen', { n: offenePartien }) : '')
      : t('tk.nie'),
  );
  const ART_NAME: Record<TK.Art, [string, string]> = { verpasst: ['tk.aVerpasst', 'tk.aVerpasstT'], gefunden: ['tk.aGefunden', 'tk.aGefundenT'], gegner: ['tk.aGegner', 'tk.aGegnerT'], fremd: ['tk.aFremd', 'tk.aFremdT'] };
  let eingabeEl = $state<HTMLDivElement | null>(null);
  anmelden({
    titel: () => t('tr.tactics'),
    ord: 1,
    punkte: () => [
      { icon: 'help', text: t('tr.hint'), titel: t('tr.hintT'), taste: 'hinweis', aus: knoepfe !== 'frage', tun: hinweis },
      { icon: 'last', text: t('tr.skip'), titel: t('tr.skipT'), taste: 'ueberspringen', aus: knoepfe !== 'frage', tun: () => naechste(A?.id) },
      { icon: 'flip', text: t('nk.drehen'), taste: 'drehen', tun: () => (umg = !umg) },
      { icon: 'brett', text: t('nk.analyseT'), taste: 'analyse', aus: !A, tun: zurAnalyse },
      { icon: 'del', text: t('mn.aufgabeWeg'), taste: 'loeschen', aus: !A, tun: loeschen },
      { icon: 'search', text: d.zeit ? t('tk.suchenNeu') : t('tk.suchen'), titel: standText, aus: B.job.busy || (!!d.zeit && !offenePartien), tun: suchen },
    ],
  });
</script>

<svelte:window onkeydown={onKey} />

<!-- Leon 19.12.: wie Trainer › Eröffnungen – Brett links an derselben Stelle, rechts Kopfzeile (meiste Optionen hinter ⚙),
     Zahlen und Aufgabe; Zugeingabe unter dem Brett -->
<div class="tr">
  <div class="tr-m">
    <div class="brett" style:--rahmen={rahmen || 'transparent'}>
      {#if shown}
        <Board inputZiel={eingabeEl} pos={shown} {orientation} {lastMove} shapes={zeich.shapes} interactive={aktiv} toene onmove={ziehen} ontarget={einKlick} />
      {:else}
        <div class="leer-brett"></div>
      {/if}
    </div>
    <div class="unter">
      <span style="flex:1"></span>
      <div class="eingabe" bind:this={eingabeEl}></div>
    </div>
  </div>
  <div class="tr-r">
    <div class="kopf">
      <Mehr titel={t('mn.uebung')} abweichend={[s.arten.length < TK.ARTEN.length && t('tk.menu', { x: kurz })]}>
        <div class="auswahl">
          {#each TK.ARTEN as k}
            <label title={t(ART_NAME[k][1] as never)}><input type="checkbox" checked={s.arten.includes(k)} onchange={(e) => artUmschalten(k, e.currentTarget.checked)} /> {t(ART_NAME[k][0] as never)} <span class="klein">({anz[k]})</span></label>
          {/each}
        </div>
      </Mehr>
      <Menu label={t('tr.einstellungen')} oben bind:open={optOffen}>
        <div class="auswahl">
          <label title={t('tk.stufeT')}>{t('tk.stufeL')}
            <select bind:value={s.stufe} onchange={einstellen}>
              <option value="streng">{t('tk.streng')}</option>
              <option value="mittel">{t('tk.mittel')}</option>
              <option value="locker">{t('tk.locker')}</option>
            </select>
          </label>
          <label title={t('tk.blunderT')}><input type="checkbox" bind:checked={s.blunder} disabled={s.stufe === 'locker'} onchange={einstellen} /> {t('tk.blunder')}</label>
          <label title={t('tr.notenT')}><input type="checkbox" bind:checked={trSettings.rating} onchange={() => saveTrSettings()} /> {t('tr.rating')}</label>
          <b class="klein abst">{t('tk.import')}</b>
          <label class="button" title={t('tk.importRT')}>{t('tk.importR')}<input type="file" accept=".csv,text/csv" hidden onchange={raetselImport} /></label>
          <label class="button" title={t('tk.importPT')}>{t('tk.importP')}<input type="file" accept=".pgn" multiple hidden onchange={pgnSuchen} /></label>
        </div>
      </Menu>
      <div class="kopf-unten">
        {#if B.job.kind === 'tactics'}
          <button onclick={B.cancel}>{t('pg.cancel')}</button> <span class="klein stand">{B.job.text}</span>
        {:else}
          {#if !A && (offenePartien || !d.zeit)}
            <button class="primary" title={t('tk.suchenT')} onclick={suchen}>{d.zeit ? t('tk.suchenNeu') : t('tk.suchen')}</button>
          {/if}
          {#if !A}<span class="klein stand" title={standText}>{standText}</span>{/if}
        {/if}
        {#if importMeldung}<span class="klein">{importMeldung}</span>{/if}
        {#if B.job.error && !B.job.busy}<span class="fehler">{B.job.error}</span>{/if}
      </div>
    </div>
    {#if !A}{@render zahlenzeile()}{/if}
    <div class="kasten aufgabe">
      {#if !geladen}
        <div class="gross klein">{t('tr.loading')}</div>
      {:else}
        <div class="gross">{@html aufgabe}</div>
        <div class="klein info">{@html info}</div>
        {#if motive}<div class="klein info">{motive}</div>{/if}
        <div class="knoepfe">
          {#if knoepfe === 'frage'}
            <button title={t('tr.hintT')} onclick={hinweis}>{t('tr.hint')}</button>
            <button title={t('tr.loesT')} onclick={aufgeben}>{t('tr.loesZeigen')}</button>
          {:else if knoepfe === 'weiter'}
            <button class="primary" title={t('tr.weiterT')} onclick={() => naechste()}>{t('tr.weiterL')}</button>
          {:else if knoepfe === 'noten'}
            <span class="noten">
              {#each ([1, 2, 3, 4] as const).filter((n) => n <= hoechste) as n}
                <button class="note{n}" class:primary={n === note} title={t(`tr.n${n}T` as never)} onclick={() => bewerten(n)}><span><b>{n}</b> {t(`tr.r${n}` as never)}</span><span class="klein">{tageText(vorschau[n] ?? 0)}</span></button>
              {/each}
            </span>
          {/if}
          <span style="flex:1"></span>
          {#if A && knoepfe && knoepfe !== 'frage'}
            <button class="ikon" title={t('tk.anT')} aria-label={t('tk.anT')} onclick={zurAnalyse}><Icon name="brett" /></button>
            <button class="ikon" title={t('tk.delT')} aria-label={t('tk.delT')} onclick={loeschen}><Icon name="del" /></button>
          {/if}
        </div>
        {#if geloescht}<div class="klein info">{t('tk.del')} <a href="#trainer/tactics" onclick={rueckgaengig}>{t('tk.undo')}</a></div>{/if}
      {/if}
    </div>
    <!-- unter der Aufgabe, damit deren Text beim Auflösen nicht verrutscht (Leon 30.12.) -->
    {#if A && knoepfe !== 'frage'}{@render zahlenzeile()}{/if}
  </div>
</div>

{#snippet zahlenzeile()}
  {#if zahlen && tr}
    {@const erledigt = tr.tag.richtig + tr.tag.falsch}
    <div class="zahlen" class:unten={!!A}>
      {#if !A}<div class="leit"><b>{zahlen.faellig}</b><span>{t(zahlen.faellig === 1 ? 'gz.taktik1' : 'gz.taktik')}</span></div>{/if}
      <div class="neben">
        <span><b>{zahlen.neu}</b> {t('tk.neu')}</span>
        <span><b>{zahlen.gelernt} / {zahlen.aufgaben}</b> {t('tr.learned')}</span>
        {#if erledigt}<span><b>{tr.tag.richtig} / {erledigt}</b> {t('tr.richtigHeute')} ({Math.round((100 * tr.tag.richtig) / erledigt)} %)</span>{/if}
      </div>
    </div>
  {/if}
{/snippet}

<style>
  /* Aufbau wie Trainer › Eröffnungen (Leon 19.12.): Brett links an derselben Stelle, rechts Kopf, Zahlen, Aufgabe */
  .tr { --fit: min(var(--brett-fit), calc(var(--vh) - 130px)); display: grid; grid-template-columns: auto minmax(320px, 560px); gap: 8px 32px; justify-content: start; align-items: start; }
  .tr-m { flex: none; display: flex; flex-direction: column; gap: 8px; }
  .unter { display: flex; gap: 16px; align-items: center; }
  .eingabe { flex: 0 1 220px; margin-left: auto; }
  .eingabe:empty { display: none; }
  .eingabe :global(.brett-tasten) { margin: 0; width: 100%; box-sizing: border-box; }
  .brett { width: var(--fit); min-width: 280px; border-radius: 2px; }
  .brett :global(cg-board) { box-shadow: 0 0 0 4px var(--rahmen); }
  .tr-r { min-width: 0; display: flex; flex-direction: column; gap: 16px; }
  .kopf { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; min-height: 32px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
  .kopf:not(:has(:global(button, span, select, a))) { display: none; }
  .kopf-unten { flex-basis: 100%; display: flex; gap: 8px; align-items: center; flex-wrap: nowrap; min-width: 0; }
  .kopf-unten:not(:has(*)) { display: none; }
  /* langer Stand-Text wird gekürzt statt die Kopfzeile aus dem Bild zu schieben (Leon 13.12.) */
  .stand { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .auswahl { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 240px; }
  .auswahl label { display: flex; align-items: center; gap: 4px; white-space: nowrap; }
  .auswahl select { font: inherit; font-size: 13px; width: auto; }
  .auswahl .abst { margin-top: 8px; }
  .klein { font-size: 12.5px; color: var(--muted); }
  .fehler { color: #c62828; }
  .zahlen { padding-bottom: 16px; border-bottom: 1px solid var(--line); }
  .zahlen.unten { padding: 16px 0 0; border: 0; border-top: 1px solid var(--line); }
  .tr .tr-r .kasten.kasten { border-top: none; }
  .aufgabe { padding: 2px 0 0; }
  .gross { font-size: 20px; line-height: 1.4; }
  .gross :global(.ok) { color: #2e7d32; font-weight: 600; }
  .gross :global(.falsch) { color: #c62828; font-weight: 600; }
  .gross :global(.klein) { font-size: 12.5px; color: var(--muted); }
  .info { margin-top: 8px; }
  .info :global(.tk-art) { display: inline-block; margin: 4px 8px 0 0; padding: 0 8px; border: 1px solid currentColor; border-radius: 999px; font-weight: 600; line-height: 1.6; }
  .info :global(.tk-verpasst) { color: #c62828; }
  .info :global(.tk-gefunden) { color: #2e7d32; }
  .info :global(.tk-gegner) { color: #ef6c00; }
  .knoepfe { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; align-items: center; }
  .noten { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
  .noten button { display: flex; flex-direction: column; align-items: center; min-width: 78px; line-height: 1.25; }
  .noten .klein { font-size: 11px; opacity: 0.8; color: inherit; }
  .note1 { border-color: #c62828 !important; }
  .note2 { border-color: #ef6c00 !important; }
  .note4 { border-color: #2e7d32 !important; }
  .leer-brett { aspect-ratio: 1; background: repeating-conic-gradient(#b58863 0% 25%, #f0d9b5 0% 50%) 0 0 / 25% 25%; }
  .ikon :global(svg) { width: 16px; height: 16px; display: block; }
  @media (max-width: 1000px) { .tr { grid-template-columns: 1fr; } .brett { width: min(var(--brett), 92vw); } }
  /* Handy (Leon 15.12./19.12.): Brett zuerst, bildschirmbreit; Knöpfe gleich darunter */
  @media (max-width: 700px) {
    .tr { gap: 8px; }
    .brett { width: var(--brett-fit); min-width: 0; }
    .eingabe { display: none; }
    .tr-r .aufgabe { order: -1; display: flex; flex-direction: column; }
    .aufgabe .knoepfe { order: -1; margin: 0 0 8px; }
    .knoepfe button { min-height: 40px; }
  }
</style>
