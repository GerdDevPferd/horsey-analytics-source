<script lang="ts">
  // Trainer › Spielen: gegen den Regel-Gegner (Level 1–6 nach Leons Schachblatt), Maia oder Stockfish in Stufen.
  // Beim Regel-Gegner steht nach jedem Zug, welche Regel gegriffen hat; die Zeile leuchtet im Regelblatt auf.
  // „Was würde das Blatt ziehen?“ zeigt den Regelzug für dich, der Regel-Check bewertet deinen Zug.
  import { onDestroy, tick, untrack } from 'svelte';
  import { fehlerText } from '../lib/netz';
  import { get, set } from '../lib/db';
  import { Chess, normalizeMove } from 'chessops/chess';
  import { parseFen, makeFen, INITIAL_FEN } from 'chessops/fen';
  import { makeSanAndPlay } from 'chessops/san';
  import { parseUci, makeUci, opposite } from 'chessops/util';
  import type { NormalMove, Role, Color } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import Icon from '../lib/Icon.svelte';
  import Help from '../lib/Help.svelte';
  import LichessLogo from '../lib/LichessLogo.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import { anmelden, menue } from '../lib/ansichtMenue.svelte';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import { openInAnalysis, lineKnoten, anPgn, type Meta } from '../lib/analysis';
  import * as D from '../lib/analyseDruck';
  import RegelStufen from '../lib/RegelStufen.svelte';
  import * as RR from '../lib/regelReview';
  import AnalyseExport from '../lib/AnalyseExport.svelte';
  import { aktivesProfil } from '../lib/profile';
  import { Engine } from '../lib/engine';
  import * as RG from '../../packages/regel-engine/src/index';
  import { regelZug, regelCheck } from '../lib/regelBot';
  import { BEREICH_FARBE, SPIELEN_HILFE } from '../lib/regelErklaerung';
  import { loadAll } from '../lib/repertoires';
  import { startPos } from '../lib/pgntree';
  import { parseSan } from 'chessops/san';
  import type { Node, ChildNode, PgnNodeData } from 'chessops/pgn';

  type Art = 'regeln' | 'maia' | 'stockfish';
  const MAIA_ELO = [1100, 1300, 1500, 1700, 1900];
  // Stockfish-Stufen ähnlich Lichess: Skill Level, Tiefe, Zeit
  const SF = [
    { skill: 0, depth: 1, ms: 50 },
    { skill: 2, depth: 2, ms: 100 },
    { skill: 4, depth: 4, ms: 150 },
    { skill: 7, depth: 5, ms: 200 },
    { skill: 10, depth: 6, ms: 300 },
    { skill: 13, depth: 8, ms: 400 },
    { skill: 16, depth: 13, ms: 500 },
    { skill: 20, depth: 22, ms: 1000 },
  ];

  const LS = (k: string, v?: string) => {
    try {
      if (v === undefined) return localStorage.getItem('sp-' + k);
      localStorage.setItem('sp-' + k, v);
    } catch {}
    return null;
  };
  let art = $state<Art>((LS('art') as Art) ?? 'regeln');
  // Stufe (Leon 14.12.: Zwischenstufen unter Level 2; 24.12.: die oberste prüft die Regelzüge mit einer Suche); alte Einstellung „Level“ wird übernommen
  let stufeNr = $state<number>(Number(LS('stufe')) || RG.stufeVonLevel(Number(LS('level')) || 1));
  let maiaElo = $state(Number(LS('maia')) || 1500);
  // Leon 25.12.: „natürlich“ lost nach Maias Wahrscheinlichkeiten aus, „weniger Ausrutscher“ nach ihren Quadraten
  let maiaArt = $state<'natuerlich' | 'scharf'>(LS('maiaArt') === 'scharf' ? 'scharf' : 'natuerlich');
  let sfStufe = $state(Number(LS('sf')) || 3);
  let farbeWahl = $state<'white' | 'black' | 'zufall'>((LS('farbe') as 'white') ?? 'white');
  let zufall = $state(LS('zufall') !== '0');
  let check = $state(LS('check') !== '0');
  // Leon 25.12.: Stufe des Regel-Checks für die eigenen Züge, 0 = dieselbe wie der Rule-Bot
  let checkStufeWahl = $state(Number(LS('checkStufe')) || 0);
  let fenEingabe = $state('');
  // Repertoire: aus, Gegner spielt es (und fragt ab), nur abfragen
  type RepModus = 'aus' | 'spielen' | 'abfragen';
  let repModus = $state<RepModus>((LS('rep') as RepModus) ?? 'aus');
  /** Stellung (EPD) → Züge (UCI) aus den Repertoire-Dateien der eigenen Farbe, beide Seiten */
  let repBuch = $state.raw<Map<string, string[]>>(new Map());
  // gespeicherte Startstellungen
  interface Stellung { name: string; fen: string }
  const ladeStellungen = (): Stellung[] => { try { return JSON.parse(LS('stellungen') ?? '[]'); } catch { return []; } };
  let stellungen = $state<Stellung[]>(ladeStellungen());
  let stellungWahl = $state('');
  let stellungName = $state('');

  interface Zug { uci: string; san: string; wer: 'ich' | 'gegner'; regel?: RG.Entscheidung; pruef?: RG.Pruefung; /** Stufe des Regel-Checks */ pruefStufe?: number; rep?: { ok: boolean; soll: string[] }; ausRep?: boolean }
  let startFen = $state(INITIAL_FEN);
  let ich = $state<Color>('white');
  let zuege = $state.raw<Zug[]>([]);
  let denkt = $state(false);
  let ergebnis = $state('');
  let meldung = $state('');
  let hinweis = $state.raw<RG.Entscheidung | null>(null);
  let gegnerName = $state('');
  let laeuft = $state(false);
  /** Gegner dieser Partie. Was man währenddessen im Menü wählt, gilt erst für die nächste */
  interface Partie { art: Art; stufeNr: number; maiaElo: number; maiaArt: 'natuerlich' | 'scharf'; sfStufe: number; zufall: boolean; repModus: RepModus }
  const gewaehlt = (): Partie => ({ art, stufeNr, maiaElo, maiaArt, sfStufe, zufall, repModus });
  let partie = $state.raw<Partie>(gewaehlt());
  let aufgegeben = $state(false);
  let datum = $state('');
  const spielt = $derived(laeuft && !ergebnis);
  /** Stufe des Rule-Bots in dieser Partie; bei anderen Gegnern die gewählte Stufe des Regel-Checks */
  const spielStufe = $derived(laeuft && partie.art === 'regeln' ? partie.stufeNr : stufeNr);
  const checkStufe = $derived((laeuft ? partie.art : art) === 'regeln' && RG.STUFEN.some((s) => s.nr === checkStufeWahl) ? checkStufeWahl : spielStufe);
  /** Das Regelblatt gehört während der Partie zu ihr, sonst zur Auswahl */
  const blattStufe = $derived(spielt ? spielStufe : stufeNr);
  const blattDa = $derived((spielt ? partie.art : art) === 'regeln');

  const posAus = (fen: string, ucis: string[]) => {
    const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    for (const u of ucis) p.play(parseUci(u)!);
    return p;
  };
  const pos = $derived(posAus(startFen, zuege.map((z) => z.uci)));
  const dranIch = $derived(pos.turn === ich);
  const letzter = $derived(zuege.length ? zuege[zuege.length - 1] : null);
  const lastMove = $derived.by((): [string, string] | undefined => {
    if (!letzter) return undefined;
    return [letzter.uci.slice(0, 2), letzter.uci.slice(2, 4)];
  });
  const letzteRegel = $derived([...zuege].reverse().find((z) => z.regel)?.regel ?? null);
  const leuchtet = $derived(hinweis ? RG.blattZeile(hinweis, spielStufe) : letzteRegel && blattDa ? RG.blattZeile(letzteRegel, spielStufe) : '');

  const shapes = $derived.by((): DrawShape[] => {
    if (!hinweis) return [];
    const u = hinweis.uci;
    return [{ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush: 'blue' }];
  });

  // ---------- Texte ----------
  const sp = $derived<RG.Sprache>(i18n.lang === 'en' ? 'en' : 'de');
  const erklaere = (e: RG.Entscheidung) => RG.erklaere(e, sp);
  const regelName = (e: RG.Entscheidung) => RG.regelName(e, sp);
  function pruefText(z: Zug): { kl: string; txt: string } | null {
    const p = z.pruef;
    if (!p) return null;
    const folge = RR.pruefFolge(p, i18n.lang);
    if (p.schlecht) return { kl: 'schlecht', txt: p.matt ? folge : folge + ' ' + t('rg.ck.regel') };
    // Kostet auch der Regelzug etwas, steht das dabei; ein Fehler ist er nach dieser Stufe nicht
    const aber = folge ? ' ' + t('rr.trotzdem', { folge }) : '';
    if (p.passt) return { kl: 'gut', txt: t('rg.ck.passt', { regel: p.blatt ? regelName(p.blatt) : '' }) + aber };
    if (p.blatt) {
      const san = sanVon(posVor(z), p.blatt.uci);
      return { kl: 'neutral', txt: t('rg.ck.anders', { zug: zeigeSan(san), regel: erklaere(p.blatt) }) + aber };
    }
    return null;
  }
  const repSollText = (z: Zug) => { const p = posVor(z); return (z.rep?.soll ?? []).map((u) => zeigeSan(sanVon(p, u))).join(', '); };
  const posVor = (z: Zug) => posAus(startFen, zuege.slice(0, zuege.indexOf(z)).map((x) => x.uci));
  const sanVon = (p: Chess, u: string) => makeSanAndPlay(p.clone(), parseUci(u)!);

  const zugZeilen = $derived.by(() => {
    const out: { nr: string; z: Zug[] }[] = [];
    const p0 = posAus(startFen, []);
    let nr = p0.fullmoves;
    let i = 0;
    if (p0.turn === 'black' && zuege.length) {
      out.push({ nr: nr + '…', z: [zuege[0]] });
      i = 1;
      nr++;
    }
    for (; i < zuege.length; i += 2) {
      out.push({ nr: nr + '.', z: zuege.slice(i, i + 2) });
      nr++;
    }
    return out;
  });

  // ---------- Gegner ----------
  let engine: Engine | null = null;
  onDestroy(() => engine?.destroy());
  let lauf = 0;

  async function gegnerZug() {
    if (ergebnis || dranIch || denkt) return;
    const meinLauf = lauf;
    denkt = true;
    meldung = '';
    try {
      const p = pos.clone();
      let uci = '';
      let regel: RG.Entscheidung | undefined;
      const repZuege = partie.repModus === 'spielen' ? (repBuch.get(epdVon(p)) ?? []) : [];
      if (repZuege.length) {
        await new Promise((r) => setTimeout(r, 250));
        uci = partie.zufall ? repZuege[Math.floor(Math.random() * repZuege.length)] : repZuege[0];
      } else if (partie.art === 'regeln') {
        await new Promise((r) => setTimeout(r, 250));
        const e = await regelZug(makeFen(p.toSetup()), partie.stufeNr, verlauf(), partie.zufall);
        if (e) { uci = e.uci; regel = e; }
      } else if (partie.art === 'maia') {
        const M = await import('../lib/maia');
        const r = await M.vorhersage(p, partie.maiaElo, partie.maiaElo);
        uci = (partie.zufall ? M.auslosen(partie.maiaArt === 'scharf' ? M.geschaerft(r.zuege) : r.zuege) : r.zuege[0])?.uci ?? '';
      } else {
        engine ??= new Engine();
        await engine.whenReady();
        const s = SF[partie.sfStufe - 1];
        engine.setOption('Skill Level', s.skill);
        const r = await engine.evalOnce(makeFen(p.toSetup()), s.ms, undefined, 1, s.depth, true);
        uci = r.best ?? '';
      }
      if (meinLauf !== lauf || !uci) return;
      const san = sanVon(pos, uci);
      zuege = [...zuege, { uci, san, wer: 'gegner', regel, ausRep: repZuege.length > 0 }];
      endeTesten();
    } catch (ex) {
      meldung = fehlerText(ex);
    } finally {
      if (meinLauf === lauf) denkt = false;
    }
  }

  function endeTesten() {
    const p = pos;
    if (p.isCheckmate()) ergebnis = p.turn === ich ? t('rg.e.verloren') : t('rg.e.gewonnen');
    else if (p.isStalemate()) ergebnis = t('rg.e.patt');
    else if (p.isInsufficientMaterial()) ergebnis = t('rg.e.material');
    else if (p.halfmoves >= 100) ergebnis = t('rg.e.fuenfzig');
    else {
      const key = (q: Chess) => makeFen(q.toSetup()).split(' ').slice(0, 4).join(' ');
      const jetzt = key(p);
      let n = 0;
      const q = posAus(startFen, []);
      if (key(q) === jetzt) n++;
      for (const z of zuege) { q.play(parseUci(z.uci)!); if (key(q) === jetzt) n++; }
      if (n >= 3) ergebnis = t('rg.e.wiederholung');
    }
  }

  async function ziehen(orig: string, dest: string, promotion?: Role) {
    if (!dranIch || denkt || ergebnis) return;
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(pos, m);
    if (!pos.isLegal(nm)) return;
    const uci = makeUci(nm);
    const soll = partie.repModus !== 'aus' ? (repBuch.get(epdVon(pos)) ?? []) : [];
    const rep = soll.length ? { ok: soll.includes(uci), soll } : undefined;
    const meiner: Zug = { uci, san: sanVon(pos, uci), wer: 'ich', rep };
    if (check) zugPruefen(meiner, pos, verlauf());
    hinweis = null;
    zuege = [...zuege, meiner];
    endeTesten();
    await tick();
    gegnerZug();
  }

  /** Regel-Check zu einem eigenen Zug. Das Ergebnis kommt nach; bis dahin kann der Zug schon zurückgenommen oder eine neue Partie begonnen sein */
  function zugPruefen(zug: Zug, davor: Chess, bisher: string[]) {
    const pruefStufe = checkStufe;
    regelCheck(makeFen(davor.toSetup()), pruefStufe, bisher, zug.uci).then((pruef) => {
      zuege = zuege.map((z) => (z === zug ? { ...z, pruef, pruefStufe } : z));
    }).catch((ex) => { meldung = fehlerText(ex); });
  }

  /** bisherige Stellungen der Partie (nach den ersten n Zügen) samt der jetzigen */
  function verlauf(n = zuege.length): string[] {
    const p = posAus(startFen, []);
    const out = [RG.stellungsSchluessel(p)];
    for (const z of zuege.slice(0, n)) { p.play(parseUci(z.uci)!); out.push(RG.stellungsSchluessel(p)); }
    return out;
  }

  const epdVon = (p: Chess) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');

  /** Repertoire-Dateien der Farbe c einlesen: jede Stellung mit allen Zügen daraus (beide Seiten) */
  async function repLaden(c: Color): Promise<Map<string, string[]>> {
    const buch = new Map<string, string[]>();
    const reps = (await loadAll()).filter((r) => r.color === c);
    if (!reps.length) { meldung = t('rg.repKeine'); return buch; }
    for (const r of reps) for (const g of r.games) {
      let start: Chess;
      try { start = startPos(g) as Chess; } catch { continue; }
      const stapel: [Node<PgnNodeData>, Chess][] = [[g.moves, start]];
      while (stapel.length) {
        const [n, p] = stapel.pop()!;
        for (const kind of n.children as ChildNode<PgnNodeData>[]) {
          const m = parseSan(p, kind.data.san);
          if (!m) continue;
          const u = makeUci(normalizeMove(p, m));
          const k = epdVon(p);
          const l = buch.get(k) ?? [];
          if (!l.includes(u)) { l.push(u); buch.set(k, l); }
          const q = p.clone();
          q.play(m);
          stapel.push([kind, q]);
        }
      }
    }
    return buch;
  }

  async function neu() {
    lauf++;
    denkt = false;
    let fen = INITIAL_FEN;
    if (fenEingabe.trim()) {
      const s = parseFen(fenEingabe.trim());
      const c = s.isOk ? Chess.fromSetup(s.unwrap()) : null;
      if (!c || !c.isOk) { meldung = t('rg.fenFalsch'); return; }
      fen = makeFen(c.unwrap().toSetup());
    }
    partie = gewaehlt();
    startFen = fen;
    ich = farbeWahl === 'zufall' ? (Math.random() < 0.5 ? 'white' : 'black') : farbeWahl;
    zuege = [];
    ergebnis = '';
    meldung = '';
    repBuch = new Map();
    if (repModus !== 'aus') {
      const meinLauf = lauf;
      try {
        const b = await repLaden(ich);
        if (meinLauf !== lauf) return;
        repBuch = b;
      } catch (ex) {
        meldung = t('rg.repLadeFehler', { fehler: fehlerText(ex) });
      }
    }
    hinweis = null;
    gegnerName = gegnerText();
    aufgegeben = false;
    const h = new Date();
    datum = [h.getFullYear(), h.getMonth() + 1, h.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
    laeuft = true;
    tick().then(gegnerZug);
  }

  // ---------- Die Partie übersteht den Wechsel in einen anderen Bereich und das Neuladen ----------
  const MERK = 'spiel-partie';
  interface Gemerkt { startFen: string; ich: Color; zuege: Zug[]; partie: Partie; ergebnis: string; aufgegeben: boolean; gegnerName: string; datum: string }
  let geholt = $state(false);
  get<Gemerkt>(MERK).then(async (g) => {
    if (!g || lauf) return;
    try {
      posAus(g.startFen, g.zuege.map((z) => z.uci));
    } catch {
      return;
    }
    const meinLauf = ++lauf;
    ({ startFen, ich, zuege, partie, ergebnis, aufgegeben, gegnerName, datum } = g);
    laeuft = true;
    if (ergebnis) return;
    if (partie.repModus !== 'aus') {
      const b = await repLaden(ich).catch((ex) => void (meldung = t('rg.repLadeFehler', { fehler: fehlerText(ex) })));
      if (meinLauf !== lauf) return;
      if (b) repBuch = b;
    }
    // Der Regel-Check zum letzten eigenen Zug war beim Verlassen vielleicht noch nicht fertig
    const i = zuege.map((z) => z.wer).lastIndexOf('ich');
    if (check && i >= 0 && !zuege[i].pruef) zugPruefen(zuege[i], posVor(zuege[i]), verlauf(i));
    await tick();
    gegnerZug();
  }).catch(() => {}).finally(() => (geholt = true));
  $effect(() => {
    if (!geholt || !laeuft) return;
    const g: Gemerkt = { startFen, ich, zuege, partie, ergebnis, aufgegeben, gegnerName, datum };
    set(MERK, g).catch(() => {});
  });

  function gegnerText() {
    if (art === 'regeln') return t('rg.gegnerRegeln', { l: stufeNr, name: RG.stufeName(stufeNr, sp) });
    if (art === 'maia') return 'Maia ' + maiaElo + (zufall && maiaArt === 'scharf' ? ` (${t('rg.maiaScharf')})` : '');
    return t('rg.gegnerSf', { n: sfStufe });
  }
  function stellungSpeichern() {
    const name = stellungName.trim();
    if (!name) return;
    let fen = makeFen(pos.toSetup());
    if (!laeuft && fenEingabe.trim()) {
      const st = parseFen(fenEingabe.trim());
      const c = st.isOk ? Chess.fromSetup(st.unwrap()) : null;
      if (!c || !c.isOk) { meldung = t('rg.fenFalsch'); return; }
      fen = makeFen(c.unwrap().toSetup());
    }
    stellungen = [...stellungen.filter((x) => x.name !== name), { name, fen }];
    LS('stellungen', JSON.stringify(stellungen));
    stellungWahl = name;
    stellungName = '';
  }
  function stellungLoeschen() {
    stellungen = stellungen.filter((x) => x.name !== stellungWahl);
    LS('stellungen', JSON.stringify(stellungen));
    stellungWahl = '';
    fenEingabe = '';
  }
  function stellungGewaehlt() {
    fenEingabe = stellungen.find((x) => x.name === stellungWahl)?.fen ?? '';
  }
  function zurueck() {
    lauf++;
    denkt = false;
    ergebnis = '';
    aufgegeben = false;
    hinweis = null;
    let z = [...zuege];
    while (z.length && z[z.length - 1].wer === 'gegner') z.pop();
    if (z.length) z.pop();
    zuege = z;
    if (!dranIch) tick().then(gegnerZug);
  }
  function aufgeben() {
    lauf++;
    denkt = false;
    aufgegeben = true;
    ergebnis = t('rg.e.aufgegeben');
  }
  let hinweisRechnet = $state(false);
  async function blattHinweis() {
    if (!dranIch || ergebnis || hinweisRechnet) return;
    if (hinweis) { hinweis = null; return; }
    const fuer = zuege;
    const meinLauf = lauf;
    hinweisRechnet = true;
    try {
      const e = await regelZug(makeFen(pos.toSetup()), spielStufe, verlauf(), false);
      if (meinLauf === lauf && fuer.length === zuege.length) hinweis = e;
    } catch (ex) {
      meldung = fehlerText(ex);
    } finally {
      hinweisRechnet = false;
    }
  }
  function zurAnalyse() {
    openInAnalysis(startFen, zuege.map((z) => z.uci), zuege.length, gegnerName, ich === 'black', {}, undefined, partie.art === 'regeln' ? { meta: partieMeta(), regel: { stufe: spielStufe, z: notizen(true, true) } } : {});
  }

  // ---------- Export (Leon 25.12.): Partie gegen den Rule-Bot als PGN oder PDF, mit seinen Begründungen und dem Regel-Check ----------
  let exportOffen = $state(false);
  let expBot = $state(true);
  let expFehler = $state('');
  let stand = $state<{ n: number; von: number } | null>(null);
  const partieKnoten = () => lineKnoten(startFen, zuege.map((z) => z.uci));
  function partieMeta(): Meta {
    const verloren = aufgegeben || (pos.isCheckmate() && pos.turn === ich);
    const ichHeisse = aktivesProfil().name || t('rr.ich');
    return {
      event: t('rr.event'),
      site: 'Horsey Analytics',
      date: datum,
      white: ich === 'white' ? ichHeisse : gegnerName,
      black: ich === 'white' ? gegnerName : ichHeisse,
      result: !ergebnis ? '*' : verloren || pos.isCheckmate() ? ((ich === 'white') === verloren ? '0-1' : '1-0') : '1/2-1/2',
      farbe: ich,
    };
  }
  /** Erklärungen je Zug; Knoten i + 1 der Partie gehört zu Zug i */
  function notizen(bot: boolean, meine: boolean): Record<number, RR.RegelNotiz> {
    const out: Record<number, RR.RegelNotiz> = {};
    const p = posAus(startFen, []);
    zuege.forEach((z, i) => {
      const n = bot && z.regel ? RR.notizBot(z.regel) : meine && z.pruef ? RR.notizCheck(z.pruef, makeFen(p.toSetup()), z.uci, true) : null;
      if (n) out[i + 1] = n;
      p.play(parseUci(z.uci)!);
    });
    return out;
  }
  // Fehlt der Regel-Check zu eigenen Zügen (war aus) oder galt eine andere Stufe, rechnet ihn das Fenster nach
  $effect(() => {
    if (!exportOffen || !check) return;
    const st = checkStufe;
    let weg = false;
    untrack(async () => {
      expFehler = '';
      const offen = zuege.flatMap((z, i) => (z.wer === 'ich' && (!z.pruef || z.pruefStufe !== st) ? [i] : []));
      if (!offen.length) return;
      const linie = RR.halbzuege(partieKnoten());
      try {
        for (const [n, i] of offen.entries()) {
          stand = { n, von: offen.length };
          const pruef = await RR.pruefeHalbzug(linie[i], st);
          if (weg) return;
          zuege = zuege.map((z, j) => (j === i ? { ...z, pruef, pruefStufe: st } : z));
        }
      } catch (ex) {
        if (!weg) expFehler = fehlerText(ex);
      }
      if (!weg) stand = null;
    });
    return () => {
      weg = true;
      stand = null;
    };
  });
  const expTexte = () => RR.regelTexte({ stufe: spielStufe, z: notizen(expBot, check) }, i18n.lang);
  const exportName = $derived(`Rule-Bot ${datum}.pgn`);
  const expPgn = () => anPgn({ name: t('rr.event'), knoten: partieKnoten(), meta: partieMeta() }, true, expTexte());
  function expPdf(o: D.DruckOptionen) {
    exportOffen = false;
    const knoten = partieKnoten();
    D.drucken(D.druckHtml({ name: t('rr.event'), knoten, akt: knoten.length - 1, meta: partieMeta(), regel: expTexte() }, o, D.druckTexte()));
  }
  const speichern = () => {
    LS('art', art); LS('stufe', String(stufeNr)); LS('maia', String(maiaElo)); LS('maiaArt', maiaArt); LS('sf', String(sfStufe));
    LS('farbe', farbeWahl); LS('zufall', zufall ? '1' : '0'); LS('check', check ? '1' : '0'); LS('rep', repModus); LS('checkStufe', String(checkStufeWahl));
  };
  $effect(() => { void [art, stufeNr, maiaElo, maiaArt, sfStufe, farbeWahl, zufall, check, repModus, checkStufeWahl]; speichern(); });

  const statusText = $derived.by(() => {
    if (!laeuft) return { kl: '', txt: t('rg.waehle') };
    if (ergebnis) return { kl: 'ende', txt: ergebnis };
    if (denkt) return { kl: '', txt: t('rg.denkt', { name: gegnerName }) };
    return { kl: '', txt: dranIch ? t('rg.duAmZug') : '' };
  });
  const blattZeilen = $derived(RG.blattFuerStufe(blattStufe));
  // Die leuchtende Zeile in Sicht rollen, aber nur im Kasten selbst, nie die ganze Seite
  let blattEl = $state<HTMLDivElement | null>(null);
  $effect(() => {
    if (!leuchtet || !blattAuf || !blattEl) return;
    const z = blattEl.querySelector<HTMLElement>('.b-zeile.an');
    if (z) blattEl.scrollTop += z.getBoundingClientRect().top - blattEl.getBoundingClientRect().top - blattEl.clientHeight / 3;
  });
  let erklOffen = $state(false);
  // Leon 22.12.: Regelblatt zuklappbar, bleibt gemerkt
  let blattAuf = $state(LS('blatt') === '1');
  $effect(() => { LS('blatt', blattAuf ? '1' : '0'); });
  /** Am Handy steht das Blatt unter der Partie: beim Einblenden hinrollen, sonst scheint nichts zu passieren */
  async function blattUmschalten() {
    blattAuf = !blattAuf;
    await tick();
    if (blattAuf && matchMedia('(max-width: 900px)').matches) blattEl?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  /** Was hinter „Mehr Einstellungen“ vom Üblichen abweicht, steht auch zugeklappt da */
  const abweichend = $derived([
    repModus !== 'aus' && t('rg.rep') + ': ' + t(repModus === 'spielen' ? 'rg.repSpielen' : 'rg.repAbfragen'),
    fenEingabe.trim() && t('rg.start') + ': ' + (stellungWahl || 'FEN'),
    !zufall && t('rg.ohneZufall'),
    !check && t('rg.ohneCheck'),
    check && art === 'regeln' && checkStufeWahl > 0 && checkStufeWahl !== stufeNr && t('rr.abweichend', { n: checkStufeWahl }),
  ].filter(Boolean) as string[]);
  const andererGegner = $derived((Object.entries(gewaehlt()) as [keyof Partie, unknown][]).some(([k, v]) => {
    const zaehlt = { stufeNr: 'regeln', maiaElo: 'maia', maiaArt: 'maia', sfStufe: 'stockfish' }[k as string] ?? partie.art;
    return zaehlt === partie.art && partie[k] !== v;
  }));
  let zuegeEl = $state<HTMLDivElement | null>(null);
  $effect(() => { void zuege; if (zuegeEl) zuegeEl.scrollTop = zuegeEl.scrollHeight; });
  anmelden({
    titel: () => t('tr.play'),
    ord: 1,
    punkte: () => (blattDa ? [{ icon: 'log', text: t('rg.blatt'), tun: blattUmschalten }] : []),
  });
</script>

{#snippet grund()}
      <div class="zeile">
        <span class="lbl">{t('rg.gegner')}</span>
        <select aria-label={t('rg.gegner')} bind:value={art}>
          <option value="regeln">{t('rg.artRegeln')}</option>
          <option value="maia">Maia</option>
          <option value="stockfish">Stockfish</option>
        </select>
      </div>
      {#if art === 'regeln'}
      <div class="zeile">
        <span class="lbl">{t('rg.level')}</span>
        <select aria-label={t('rg.level')} bind:value={stufeNr}>
          <RegelStufen sprache={sp} elo />
        </select>
      </div>
      <div class="unter">
        <div class="bereich" style:--f={BEREICH_FARBE[RG.bereich(stufeNr).id]}><b>{RG.bereichName(RG.bereich(stufeNr).id, sp)}</b><br />{RG.bereichSatz(RG.bereich(stufeNr).id, sp)}</div>
        <div>{t(RG.stufe(stufeNr).grob ? 'rg.eloGrob' : 'rg.elo', { n: RG.stufe(stufeNr).elo })}</div>
        <a class="li" href="https://lichess.org/@/Rule-Bot" target="_blank" rel="noopener" title={t('rg.botKontoT')}><LichessLogo size={14} /> {t('rg.botKonto')}</a>
      </div>
      {/if}
      {#if art === 'maia'}
        <div class="zeile">
          <span class="lbl">{t('rg.staerke')}</span>
          <select aria-label={t('rg.staerke')} bind:value={maiaElo}>{#each MAIA_ELO as e}<option value={e}>{e}</option>{/each}</select>
        </div>
        {#if zufall}
        <div class="zeile" title={t('rg.maiaArtT')}>
          <span class="lbl">{t('rg.maiaArt')}</span>
          <select aria-label={t('rg.maiaArt')} bind:value={maiaArt}><option value="natuerlich">{t('rg.maiaNatuerlich')}</option><option value="scharf">{t('rg.maiaScharf')}</option></select>
        </div>
        {/if}
      {:else if art === 'stockfish'}
        <div class="zeile">
          <span class="lbl">{t('rg.stufe')}</span>
          <select aria-label={t('rg.stufe')} bind:value={sfStufe}>{#each SF as _, i}<option value={i + 1}>{i + 1}</option>{/each}</select>
        </div>
      {/if}
      <div class="zeile">
        <span class="lbl">{t('rg.farbe')}</span>
        <select aria-label={t('rg.farbe')} bind:value={farbeWahl}>
          <option value="white">{t('ed.white')}</option>
          <option value="black">{t('ed.black')}</option>
          <option value="zufall">{t('rg.zufallFarbe')}</option>
        </select>
      </div>
{/snippet}
{#snippet selten()}
      {#if art !== 'regeln'}
      <div class="zeile">
        <span class="lbl">{t('rg.levelCheck')}</span>
        <select aria-label={t('rg.levelCheck')} bind:value={stufeNr}>
          <RegelStufen sprache={sp} elo />
        </select>
      </div>
      {/if}
      <div class="zeile">
        <span class="lbl" title={t('rg.repT')}>{t('rg.rep')}</span>
        <select aria-label={t('rg.rep')} bind:value={repModus} title={t('rg.repT')}>
          <option value="aus">{t('rg.repAus')}</option>
          <option value="spielen">{t('rg.repSpielen')}</option>
          <option value="abfragen">{t('rg.repAbfragen')}</option>
        </select>
      </div>
      <div class="zeile">
        <span class="lbl">{t('rg.start')}</span>
        <select aria-label={t('rg.start')} bind:value={stellungWahl} onchange={stellungGewaehlt}>
          <option value="">{t('rg.startFen')}</option>
          {#each stellungen as st (st.name)}<option value={st.name}>{st.name}</option>{/each}
        </select>
        {#if stellungWahl}<button class="ikon" title={t('rg.startLoeschen')} aria-label={t('rg.startLoeschen')} onclick={stellungLoeschen}><Icon name="del" /></button>{/if}
      </div>
      <div class="zeile"><input class="fen" placeholder={t('rg.fenPh')} bind:value={fenEingabe} /></div>
      <div class="zeile">
        <input class="fen" placeholder={t('rg.startName')} bind:value={stellungName} onkeydown={(e) => e.key === 'Enter' && stellungSpeichern()} />
        <button title={t('rg.startSpeichernT')} disabled={!stellungName.trim()} onclick={stellungSpeichern}>{t('rg.startSpeichern')}</button>
      </div>
      <label class="haken"><input type="checkbox" bind:checked={zufall} /> {t('rg.zufall')}</label>
      <label class="haken"><input type="checkbox" bind:checked={check} /> {t('rg.check')}</label>
      {#if art === 'regeln' && check}{@render checkStufenWahl()}{/if}
{/snippet}
{#snippet checkStufenWahl()}
      <label class="haken">{t('rr.checkStufe')}
        <select bind:value={checkStufeWahl}>
          <option value={0}>{t('rr.wieBot')}</option>
          <RegelStufen sprache={sp} />
        </select>
      </label>
{/snippet}
{#snippet exportWahl()}
  <label class="haken"><input type="checkbox" bind:checked={expBot} /> {t('rr.expBot')}</label>
  <label class="haken"><input type="checkbox" bind:checked={check} /> {t('rr.expIch')}</label>
  {#if check}{@render checkStufenWahl()}{/if}
{/snippet}

<div class="ed">
  <div class="ed-l" class:leer={spielt && !(blattDa && blattAuf)}>
    {#if !spielt}
    <div class="kasten">
      {@render grund()}
      <div class="start"><button class="primary" onclick={neu}>{t('rg.neu')}</button>
      <Mehr {abweichend}>
      {#snippet rechts()}<Help text={t('rg.hilfe', { n: RG.STUFEN_MIT_PRUEFUNG[0].nr })} />{/snippet}
      {@render selten()}
      </Mehr>
      </div>
    </div>
    {:else}
      <!-- Leon 24.12.: Während der Partie steht neben dem Brett nur die Partie; einrichten geht über das Menü ⚙︎ -->
      <Mehr titel={t('rg.neu')}>
        {#if andererGegner}<div class="klein ab-naechster">{t('rg.abNaechster', { name: gegnerName })}</div>{/if}
        {@render grund()}
        <div class="start"><button class="primary" onclick={() => { menue.offen = false; neu(); }}>{t('rg.neu')}</button></div>
        {@render selten()}
      </Mehr>
    {/if}
    <!-- Leon 14.12.: Regelblatt nur beim Rule-Bot -->
    {#if blattDa && (!spielt || blattAuf)}
    <div class="kasten blatt" bind:this={blattEl}>
      <div class="b-titel"><button class="auf" aria-expanded={blattAuf} onclick={() => (blattAuf = !blattAuf)}><span class="pf" class:offen={blattAuf}><Icon name="next" /></span>{t('rg.blatt')}</button> <button class="link" onclick={() => (erklOffen = true)}>{t('rg.alle')}</button></div>
      {#if blattAuf}{#each blattZeilen as b, i (b.id)}
        {#if b.teil !== blattZeilen[i - 1]?.teil}<div class="b-teil">{RG.blattTeil(b.teil, sp)}</div>{/if}
        <div class="b-zeile" style:border-left-color={BEREICH_FARBE[RG.bereich(b.ab).id]} class:an={leuchtet === b.id}><span class="b-lv" title={t('rg.abStufeT', { n: b.ab })}>{t('rg.abStufe', { n: b.ab })}</span><span>{RG.blattText(b.id, blattStufe, sp)}</span></div>
      {/each}{/if}
    </div>
    {/if}
  </div>
  <div class="ed-m">
    <div class="brett">
      <Board {pos} orientation={ich} {lastMove} {shapes} interactive={laeuft && dranIch && !denkt && !ergebnis} onmove={ziehen} />
    </div>
    {#if meldung}<div class="meldung">{meldung}</div>{/if}
  </div>
  <div class="ed-r">
    <div class="kasten">
      <div class="sp-status {statusText.kl}">{statusText.txt}</div>
      {#if laeuft}<div class="klein">{t('rg.gegen', { name: gegnerName })}</div>{/if}
      {#if hinweis}
        <div class="hinweis"><b>{t('rg.botZug')}: {zeigeSan(sanVon(pos, hinweis.uci))}</b><br />{erklaere(hinweis)}</div>
      {/if}
    </div>
    {#if laeuft}<div class="kasten sp-knoepfe">
      <button class="ikon" title={t('rg.zurueck')} aria-label={t('rg.zurueck')} disabled={!laeuft || !zuege.some((z) => z.wer === 'ich')} onclick={zurueck}><Icon name="undo" /></button>
      {#if !ergebnis}
      <button title={t('rg.hinweisT')} disabled={!dranIch || denkt || hinweisRechnet} onclick={blattHinweis}>{t('rg.hinweis')}</button>
      <button onclick={aufgeben}>{t('rg.aufgeben')}</button>
      <!-- Leon 30.12.: zugeklappt verschwindet das Blatt während der Partie ganz, darum hier der Weg zurück -->
      {#if partie.art === 'regeln'}<button class="mit" aria-pressed={blattAuf} onclick={blattUmschalten}><Icon name="log" size={16} />{t('rg.blatt')}</button>{/if}
      {/if}
      <!-- Leon 27.12.: nach der Partie sind Analyse und Export die nächsten Schritte und stehen darum mit Namen da -->
      <button class:ikon={!ergebnis} class="mit" title={t('rg.analyse')} aria-label={t('rg.analyse')} disabled={!zuege.length} onclick={zurAnalyse}><Icon name="brett" size={16} />{#if ergebnis}{t('rg.analyseKurz')}{/if}</button>
      {#if partie.art === 'regeln'}<button class:ikon={!ergebnis} class="mit" title={t('rr.export')} aria-label={t('rr.export')} disabled={!zuege.length || denkt} onclick={() => (exportOffen = true)}><Icon name="export" size={16} />{#if ergebnis}{t('rr.exportKurz')}{/if}</button>{/if}
    </div>{/if}
    <div class="kasten sp-zuege" class:leer={!zuege.length} bind:this={zuegeEl}>
      {#each zugZeilen as zl}
        <div class="zz">
          <span class="nr">{zl.nr}</span>
          {#each zl.z as z}
            {@const pt = pruefText(z)}
            <span class="z" class:ich={z.wer === 'ich'}>
              <span class="san">{zeigeSan(z.san)}{#if pt && pt.kl !== 'neutral'}<span class="ck {pt.kl}">{pt.kl === 'schlecht' ? '?' : '✓'}</span>{/if}</span>
              {#if z.regel}<span class="r-tag" style:border-left-color={BEREICH_FARBE[RG.bereich(RG.stufeVonLevel(z.regel.level)).id]}>{regelName(z.regel)}</span>{#if z.regel.pruefung && z.regel.regel !== 'pruefung'}<span class="r-tag veto">Veto</span>{/if}{/if}
              {#if z.ausRep}<span class="r-tag rep">{t('rg.repZug')}</span>{/if}
              {#if z.rep}<span class="r-tag rep" class:abw={!z.rep.ok}>{z.rep.ok ? t('rg.repZug') + ' ✓' : t('rg.repZug') + ' ✗'}</span>{/if}
            </span>
          {/each}
          <!-- Leon 25.12.: Die Erläuterungen beider Seiten bleiben in der Zugliste stehen, der Bot zieht sonst zu schnell weiter -->
          {#each zl.z as z}
            {@const pt = pruefText(z)}
            {@const aend = z.pruef?.aenderungen ?? []}
            {#if z.regel || pt || aend.length || (z.rep && !z.rep.ok)}
              <div class="notiz">
                <b>{zeigeSan(z.san)}</b>
                {#if z.regel}<span class="regel">{erklaere(z.regel)}</span>{/if}
                {#if z.rep && !z.rep.ok}<span class="schlecht">{t('rg.repAbw', { zuege: repSollText(z) })}</span>{/if}
                {#if pt}<span class="pruef {pt.kl}">{pt.txt}</span>{/if}
                {#each aend as ae}<span class="aend {ae.gut ? 'gut' : 'schlecht'}">{ae.gut ? '+' : '−'} {RG.aenderungText(ae, sp)}</span>{/each}
              </div>
            {/if}
          {/each}
        </div>
      {/each}
    </div>
  </div>
</div>

{#if exportOffen}
  <AnalyseExport art="pgn" spiel={exportWahl} wartet={expFehler || (stand ? t('rr.prueft', { n: stand.n + 1, von: stand.von }) : '')} hatReview={false} hatMarkiert={false} hatKommentare={false} dreh={ich === 'black'} pgn={expPgn} dateiname={exportName} onpdf={expPdf} onzu={() => (exportOffen = false)} />
{/if}
{#if erklOffen}
  <div class="erkl-hg" role="presentation" onclick={(e) => { if (e.target === e.currentTarget) erklOffen = false; }} onkeydown={(e) => { if (e.key === 'Escape') erklOffen = false; }}>
    <div class="erkl" role="dialog" aria-modal="true" aria-label={t('rg.alle')}>
      <div class="erkl-kopf"><b>{SPIELEN_HILFE[i18n.lang === 'en' ? 'en' : 'de'].t}</b><button onclick={() => (erklOffen = false)}>{t('rg.schliessen')}</button></div>
      <div class="erkl-text">{@html SPIELEN_HILFE[i18n.lang === 'en' ? 'en' : 'de'].h}</div>
    </div>
  </div>
{/if}
<svelte:window onkeydown={(e) => { if (erklOffen && e.key === 'Escape') erklOffen = false; }} />

<style>
  .klein { font-size: 12.5px; color: var(--muted); }
  .ab-naechster { margin-bottom: 8px; color: var(--text); }
  .ed { --fit: min(var(--brett-fit), calc(var(--vh) - 130px)); display: flex; gap: 8px 32px; align-items: flex-start; }
  .kasten { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 8px 16px; }
  .ed-l { width: 300px; flex: none; height: calc(var(--vh) - 90px); overflow: auto; display: flex; flex-direction: column; gap: 8px; }
  /* Leon 13.12.: linke Spalte bis ganz unten – der untere Kasten (Regelblatt) füllt den Rest und scrollt selbst */
  .ed-l.leer { display: none; }
  .ed-l > :last-child { flex: 1 1 auto; min-height: 120px; overflow: auto; }
  .ed-m { order: -3; flex: none; display: flex; flex-direction: column; gap: 8px; }
  .brett { width: var(--fit); min-width: 280px; }
  .meldung { font-size: 13px; color: #c62828; }
  .ed-r { flex: 1; min-width: 260px; display: flex; flex-direction: column; gap: 8px; height: calc(var(--vh) - 90px); }
  .zeile { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; font-size: 13px; }
  .zeile .lbl { width: 78px; color: var(--muted); flex: none; }
  .zeile select { flex: 1; font: inherit; font-size: 13px; min-width: 0; }
  .start { margin: 16px 0 8px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .start > .primary { flex: 1; padding: 8px; font-size: 15px; }
  .auf { white-space: nowrap; display: inline-flex; gap: 4px; align-items: center; background: none; border: none; padding: 4px 0; font: inherit; font-size: 13px; font-weight: 600; color: inherit; cursor: pointer; }
  .pf { display: inline-flex; transition: transform 0.12s; }
  .pf.offen { transform: rotate(90deg); }
  .pf :global(svg) { width: 14px; height: 14px; }
  .fen { width: 100%; font-size: 12px; }
  .haken { display: flex; gap: 8px; align-items: center; font-size: 13px; margin-bottom: 4px; }
  .b-titel .link { background: none; border: none; padding: 0; color: var(--accent); cursor: pointer; font-size: 12.5px; font-weight: 400; margin-left: 8px; text-decoration: underline; }
  .erkl-hg { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4); z-index: 50; display: flex; align-items: center; justify-content: center; }
  .erkl { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; width: min(860px, 94vw); max-height: 88vh; display: flex; flex-direction: column; }
  .erkl-kopf { display: flex; justify-content: space-between; align-items: center; padding: 8px 16px; border-bottom: 1px solid var(--line); }
  .erkl-text { overflow: auto; padding: 4px 16px 16px; font-size: 14px; line-height: 1.5; }
  .erkl-text :global(h3) { font-size: 15px; margin: 16px 0 4px; }
  .erkl-text :global(li) { margin-bottom: 4px; }
  .b-titel { font-weight: 600; margin-bottom: 8px; font-size: 13px; }
  .bereich { border-left: 4px solid var(--f); padding-left: 8px; }
  .b-zeile { font-size: 12.5px; line-height: 1.35; padding: 4px 8px; border-radius: 5px; border-left: 4px solid transparent; margin-bottom: 2px; }
  .b-zeile { display: flex; gap: 8px; }
  .b-lv { flex: none; width: 34px; font-size: 11px; line-height: 17px; color: var(--muted); white-space: nowrap; }
  .b-teil { font-size: 12px; font-weight: 600; color: var(--muted); margin: 16px 0 4px; }
  .b-titel + .b-teil { margin-top: 0; }
  .unter { margin: -4px 0 8px 86px; font-size: 12px; line-height: 1.5; color: var(--muted); }
  .li { display: inline-flex; gap: 4px; align-items: center; color: var(--accent); }
  .b-zeile.an { background: var(--accent-soft); font-weight: 600; }
  .sp-status { font-size: 16px; font-weight: 600; min-height: 22px; }
  .sp-status.ende { color: #2e7d32; }
  .hinweis { margin-top: 8px; font-size: 13px; line-height: 1.4; color: var(--accent); }
  .notiz { grid-column: 2 / -1; font-size: 12.5px; line-height: 1.4; overflow-wrap: anywhere; }
  .notiz .gut { color: #2e7d32; }
  .notiz .schlecht { color: #c62828; }
  .notiz .aend { display: block; }
  .sp-knoepfe { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .sp-zuege { flex: 1 1 0; min-height: 220px; overflow: auto; font-size: 14px; line-height: 1.75; font-variant-numeric: tabular-nums; }
  .zz { display: grid; grid-template-columns: 34px 1fr 1fr; gap: 4px 8px; padding: 4px 0; border-bottom: 1px solid rgba(128, 128, 128, 0.15); }
  .sp-zuege .nr { color: #888; }
  .sp-zuege .z { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
  .sp-zuege .z.ich { font-weight: 600; }
  .r-tag { font-size: 11px; font-weight: 400; color: var(--muted); border-left: 3px solid; padding-left: 4px; margin-top: 1px; }
  .r-tag.rep { border-color: #2e7d32; }
  .r-tag.veto { border-color: #d81b60; color: #d81b60; }
  .r-tag.rep.abw { border-color: #c62828; color: #c62828; }
  .ck { margin-left: 4px; }
  .ck.gut { color: #2e7d32; }
  .ck.schlecht { color: #c62828; font-weight: 700; }
  .mit { display: inline-flex; gap: 8px; align-items: center; }
  .ikon :global(svg) { width: 16px; height: 16px; display: block; }
  @media (max-width: 900px) { .ed { flex-direction: column; } .ed-l, .ed-r { height: auto; } .ed-l { width: auto; } .brett { width: min(var(--brett), 92vw); } }
  /* Handy (Leon 15.12.): Brett zuerst, dann Partie, Einstellungen und Regelblatt darunter */
  @media (max-width: 700px) { .sp-zuege.leer { display: none; } .ed { gap: 8px; align-items: stretch; } .ed-m { order: -2; align-items: center; } .ed-r { order: -1; min-width: 0; } .sp-zuege { flex: none; max-height: 30vh; } .brett { width: var(--brett-fit); min-width: 0; } }
</style>
