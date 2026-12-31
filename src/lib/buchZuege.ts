// Buchleser: Welcher Zug ist gemeint, und in welcher Stellung? (Leon 29.12., Züge im Buchtext antippen)
// Aus den gelesenen Marken (buchLexer.ts) entstehen Variantenbäume. Ein Zug hängt sich an die Stellung, in der Zugnummer und
// Seite passen und in der er samt den folgenden Zügen nach den Schachregeln geht; von mehreren gewinnt die zuletzt gelesene,
// mit demselben Druckbild und derselben Klammertiefe. So lassen sich auch unlesbare Figurensymbole bestimmen; welches
// Zeichen welche Figur meint, lernt das Buch dabei selbst.
import { Chess } from 'chessops/chess';
import { makeFen, parseFen, INITIAL_FEN } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { NormalMove, Role } from 'chessops/types';
import type { Fluss, Kasten, Stueck } from './buchText';
import { istSalat, marken, nummern, symbol, type Lesart, type Marke, type Vorn } from './buchLexer';
import { volleFen } from './amZug';

export interface BuchDiagramm extends Kasten {
  /** nur die Figuren */
  brett: string;
  zug: 'w' | 'b' | null;
  /** Seite am Zug steht fest */
  sicher: boolean;
}
export interface BuchSeite {
  nr: number;
  stuecke: Stueck[];
  fluss: Fluss;
  diagramme: BuchDiagramm[];
}
export interface BuchKnoten {
  f: string;
  u?: string;
  s?: string;
  p?: number;
  k: number[];
  /** ab hier könnte ein unleserlicher Zug anders gewesen sein */
  q?: 1;
  /** Startstellung: Nummer des ersten Zugs im Buch */
  nr?: number;
}
export interface BuchZug {
  seite: number;
  /** Stelle im Text der Seite */
  von: number;
  bis: number;
  /** Knoten nach diesem Zug */
  id: number;
  /** ein Zug davor war unleserlich und nicht eindeutig */
  unsicher: boolean;
}
/** je Figurenzeichen, wie oft es für welche Figur stand */
export type Zeichen = Record<string, Partial<Record<Role, number>>>;
export interface Gelesen {
  knoten: BuchKnoten[];
  zuege: BuchZug[];
  /** nicht zugeordnete Marken je Seite */
  offen: { seite: number; von: number; bis: number }[];
  /** Knoten je Diagramm „Seite|Nummer“ */
  diagramme: Record<string, number>;
  /** Verweise auf Diagramme, die auf keiner der gelesenen Seiten stehen */
  fehlt: string[];
  zeichen: Zeichen;
}

// ---------------------------------------------------------------- Züge einer Stellung
interface Zugart {
  uci: string;
  rolle: Role;
  von: number;
  nach: number;
  schlag: Role | null;
  rochade: 'k' | 'g' | null;
  wandel?: Role;
}
const zugListen = new Map<string, Zugart[]>();
const stellungen = new Map<string, Chess | null>();
function merke(fen: string, p: Chess | null): Chess | null {
  if (stellungen.size > 20000) stellungen.clear();
  stellungen.set(fen, p);
  return p;
}
/** Stellung zur FEN, gemerkt; nicht verändern */
function stellung(fen: string): Chess | null {
  const da = stellungen.get(fen);
  if (da !== undefined) return da;
  const s = parseFen(fen);
  if (s.isErr) return merke(fen, null);
  const p = Chess.fromSetup(s.value);
  return merke(fen, p.isOk ? p.value : null);
}
function alleZuege(fen: string): Zugart[] {
  let l = zugListen.get(fen);
  if (l) return l;
  l = [];
  const p = stellung(fen);
  if (p)
    for (const [von, ziele] of p.allDests()) {
      if (ziele.isEmpty()) continue;
      const rolle = p.board.getRole(von)!;
      for (const nach of ziele) {
        const ziel = p.board.get(nach);
        const roch = rolle === 'king' && (ziel?.color === p.turn || Math.abs((von & 7) - (nach & 7)) === 2);
        if (roch) {
          l.push({ uci: makeUci({ from: von, to: nach }), rolle, von, nach: (nach & 7) > (von & 7) ? (von & 56) + 6 : (von & 56) + 2, schlag: null, rochade: (nach & 7) > (von & 7) ? 'k' : 'g' });
          continue;
        }
        const schlag = ziel?.role ?? (rolle === 'pawn' && (von & 7) !== (nach & 7) ? 'pawn' : null);
        const wandeln: (Role | undefined)[] = rolle === 'pawn' && (nach >> 3 === 0 || nach >> 3 === 7) ? ['queen', 'rook', 'bishop', 'knight'] : [undefined];
        for (const w of wandeln) l.push({ uci: makeUci({ from: von, to: nach, promotion: w } as NormalMove), rolle, von, nach, schlag, rochade: null, wandel: w });
      }
    }
  if (zugListen.size > 20000) zugListen.clear();
  zugListen.set(fen, l);
  return l;
}
/** Zug im chessops-Format; dort schlägt der König bei der Rochade den eigenen Turm */
function roh(p: Chess, z: Zugart): NormalMove {
  let to = z.nach;
  if (z.rochade) for (const t of p.dests(z.von)) if (p.board.get(t)?.color === p.turn && (t & 7) > (z.von & 7) === (z.rochade === 'k')) to = t;
  return { from: z.von, to, promotion: z.wandel } as NormalMove;
}
const danachListe = new Map<string, string>();
/** Stellung nach dem Zug */
function nachZug(fen: string, z: Zugart): string {
  const k = fen + z.uci;
  let f = danachListe.get(k);
  if (f) return f;
  const p = stellung(fen)!.clone();
  p.play(roh(p, z));
  f = makeFen(p.toSetup());
  if (!stellungen.has(f)) merke(f, p);
  if (danachListe.size > 40000) danachListe.clear();
  danachListe.set(k, f);
  return f;
}
function spiele(fen: string, uci: string): { f: string; s: string } {
  const z = alleZuege(fen).find((x) => x.uci === uci)!;
  const p = stellung(fen)!;
  return { f: nachZug(fen, z), s: makeSan(p, roh(p, z)) };
}

// ---------------------------------------------------------------- Passt ein Zug zur Lesart?
const NIE = 99;
/** Buchstaben für Figuren in den üblichen Sprachen; an erster Stelle die häufigste Bedeutung */
const BUCHSTABE: Record<string, Partial<Record<Role, number>>> = {
  K: { king: 0 }, Q: { queen: 0 }, D: { queen: 0 }, R: { rook: 0, king: 1.5 }, T: { rook: 0 }, B: { bishop: 0 }, L: { bishop: 0 }, N: { knight: 0 }, S: { knight: 0 },
  P: { knight: 0.5, pawn: 0 }, C: { knight: 0 }, F: { bishop: 0 }, A: { bishop: 0 }, V: { queen: 1, bishop: 1 }, W: { rook: 1 }, H: { queen: 1, bishop: 1 }, G: { bishop: 1 }, J: { knight: 1 },
};
/** Woran die Texterkennung Figurensymbole meist scheitern lässt: ♕ wird „W“ oder „Wi“, ♔ „<it>“ oder „@“, ♘ „lLl“ oder „tlJ“, ♖ „E“, „g“ oder „1'l“, ♗ „i.“ */
const AEHNLICH: [RegExp, ...Role[]][] = [
  // ein bloßes „W“ steht für beide
  [/^[Ww]$/, 'queen', 'king'],
  [/W|i'|i"|Y/, 'queen'],
  [/[<>@&]/, 'king'],
  [/J|L|D|lb|li:|ll?:l/, 'knight'],
  [/E|^gd?$|[1lIi!J][1l]?['"]|:[tl1i]/, 'rook'],
  [/^[.,'·]{0,2}[i1Ijt][.,:]?$/, 'bishop'],
];
const aehnlich = new Map<string, Role[]>();
/** Für welche Figuren ein unleserliches Zeichen vermutlich steht, nur nach seinem Aussehen */
function vermutet(g: string): Role[] {
  let r = aehnlich.get(g);
  if (!r) aehnlich.set(g, (r = (AEHNLICH.find(([x]) => x.test(g))?.slice(1) as Role[]) ?? []));
  return r;
}
/** Gewicht der Vermutung gegenüber einer gelesenen Stelle */
const VERMUTUNG = 1.5;
/** Wie oft das Zeichen für diese Figur stand, und wie oft überhaupt */
function belege(g: string, rolle: Role, z: Zeichen): [number, number] {
  const v = z[g];
  const r = vermutet(g);
  const n = v ? Object.values(v).reduce((s, x) => s + x, 0) : 0;
  return [(v?.[rolle] ?? 0) + (r.includes(rolle) ? VERMUTUNG / r.length : 0), n + (r.length ? VERMUTUNG : 0)];
}
function figurKosten(g: string, rolle: Role, z: Zeichen, salat: boolean): number {
  if (!g) return rolle === 'pawn' ? 0 : 6;
  const sym = symbol(g);
  if (sym) return sym === rolle ? 0 : NIE;
  if (salat && !g.includes('\ufffd')) {
    const [a, n] = belege(g, rolle, z);
    if (n) return Math.min(4, -Math.log((a + 0.15) / (n + 0.9)));
  }
  const v = g.includes('\ufffd') ? undefined : z[g];
  if (v) {
    const n = Object.values(v).reduce((s, x) => s + x, 0);
    if (n) return Math.min(4, -Math.log(((v[rolle] ?? 0) + 0.15) / (n + 0.9)));
  }
  const b = BUCHSTABE[g];
  if (b) return b[rolle] ?? 5;
  return rolle === 'pawn' ? 2.5 : 1;
}
function kosten(m: Zugart, l: Lesart, weiss: boolean, z: Zeichen, salat: boolean): number {
  if (l.art === 'frei') return 4;
  if (l.art === 'rochade') return !m.rochade ? NIE : l.lang === null ? 0 : l.lang === (m.rochade === 'g') ? 0 : NIE;
  let k: number;
  if (l.art === 'feld') {
    const t = l.ziele.find((x) => x[0] === m.nach);
    if (!t) return NIE;
    k = t[1];
    const v = (a: Vorn) => {
      if ((a.linie !== undefined && a.linie !== (m.von & 7)) || (a.reihe !== undefined && a.reihe !== m.von >> 3)) return NIE;
      let c = figurKosten(a.figur, m.rolle, z, salat);
      // „lLlbd7“: eher Sbd7 als ein Zeichen „lLlb“
      if (salat && a !== l.vorn[0] && l.vorn[0].figur.length > 1) c += 0.5;
      if (a.schlag && !m.schlag) c += 2.5;
      if (!a.schlag && m.schlag) c += 0.9;
      // „exd5“ nennt die Linie immer
      if (m.rolle === 'pawn' && m.schlag && a.linie === undefined) c += 1.5;
      return c;
    };
    k += Math.min(...l.vorn.map(v));
  } else {
    if (m.rolle !== l.figur || m.rochade) return NIE;
    k = 0;
    const linie = (x: number, wahl: number[]) => !wahl.length || wahl.includes(x);
    if (l.figur === 'pawn' && !linie(m.von & 7, l.linien)) return NIE;
    if (l.fluegel && (l.fluegel === 'd') !== (m.von & 7) < 4) k += 0.4;
    if (l.schlag) {
      if (!m.schlag || (l.schlag.figur && m.schlag !== l.schlag.figur) || !linie(m.nach & 7, l.schlag.linien)) return NIE;
    } else {
      if (m.schlag) return NIE;
      const n = l.nach!;
      if (!linie(m.nach & 7, n.linien)) return NIE;
      if (!n.linien.length) k += 2.5;
      const r = weiss ? (m.nach >> 3) + 1 : 8 - (m.nach >> 3);
      // Eine einzelne 1 am Zeilenende fehlt in Scans oft
      if (n.reihe === null) k += r === 1 ? 0.8 : 2;
      else if (n.reihe !== r) return NIE;
    }
  }
  if (m.wandel && m.wandel !== (l.wandel ?? 'queen')) return NIE;
  if (l.wandel && !m.wandel) k += 1;
  return k;
}

/** Zeichensalat: Steht der Zug so da? Nein, wenn das Figurenzeichen nicht klar für diese Figur spricht oder das Zielfeld nur nach
 *  einer Verwechslung passt. Er kann trotzdem stimmen, gilt aber als unsicher. */
function belegt(m: Zugart, l: Lesart, z: Zeichen): boolean {
  if (l.art !== 'feld') return l.art !== 'frei';
  const t = l.ziele.find((x) => x[0] === m.nach);
  if (!t || t[1] > 0.6) return false;
  return l.vorn.some((a) => {
    if (a !== l.vorn[0] && l.vorn[0].figur.length > 1) return false;
    if ((a.linie !== undefined && a.linie !== (m.von & 7)) || (a.reihe !== undefined && a.reihe !== m.von >> 3)) return false;
    if (a.schlag !== !!m.schlag) return false;
    if (!a.figur) return m.rolle === 'pawn';
    if (symbol(a.figur)) return true;
    if (a.figur.includes('\ufffd')) return false;
    const [n, alle] = belege(a.figur, m.rolle, z);
    return n >= VERMUTUNG && n >= alle * 0.6;
  });
}

// ---------------------------------------------------------------- eine Zugfolge ab einer Stellung
interface Spur {
  f: string;
  /** letzter Zug, noch nicht ausgeführt */
  z?: Zugart;
  zuege: string[];
  k: number;
  /** Stellen, die geraten sind */
  geraten: number[];
}
const BREITE = 24;
interface Lauf {
  zuege: string[];
  k: number;
  unsicher: number;
}
/** Folge von Lesarten von der Stellung f aus spielen: so weit, wie es sich nach Länge und Kosten lohnt. Ab der Stelle kern
 *  stehen nur noch Züge zur Bestätigung, sie zählen halb und werden nicht geraten. */
function folgen(f: string, l: Lesart[], z: Zeichen, kern: number, salat: boolean): Lauf {
  let spuren: Spur[] = [{ f, zuege: [], k: 0, geraten: [] }];
  let gut = spuren;
  let wert = -Infinity;
  for (let i = 0; i < l.length && spuren.length; i++) {
    const neu: Spur[] = [];
    for (const s of spuren) if (s.z) (s.f = nachZug(s.f, s.z)), (s.z = undefined);
    for (const s of spuren) {
      const weiss = s.f.includes(' w ');
      for (const m of alleZuege(s.f)) {
        const c = kosten(m, l[i], weiss, z, salat);
        if (c > 5.5) continue;
        neu.push({ f: s.f, z: m, zuege: [...s.zuege, m.uci], k: s.k + c, geraten: l[i].art === 'frei' ? [...s.geraten, i] : s.geraten });
      }
    }
    // Der Zug passt nirgends: vielleicht ist er falsch gelesen. Nur, wenn danach genug steht, um das zu prüfen.
    if (!neu.length && (salat || l[i].art === 'alt') && i > 0 && i < kern && i + 2 < l.length)
      for (const s of spuren.slice(0, 6)) if (s.geraten.length < 2) for (const m of alleZuege(s.f)) neu.push({ f: s.f, z: m, zuege: [...s.zuege, m.uci], k: s.k + 5, geraten: [...s.geraten, i] });
    neu.sort((a, b) => a.k - b.k);
    // Geratene Züge brauchen mehr Platz, bis sich der richtige zeigt
    const frisch = neu.length ? neu[0].geraten.filter((g) => g >= i - 1).length : 0;
    // In schlechten Scans wird oft geraten: Dort muss weniger reichen, sonst dauert eine Seite eine halbe Minute
    spuren = neu.slice(0, [BREITE, 90, salat ? 200 : 1200][frisch]);
    // ein geratener Zug allein beweist nichts
    const fest = spuren.filter((s) => !s.geraten.length || i - s.geraten.at(-1)! >= 2);
    const w = fest.length ? 2 * Math.min(i + 1, kern) + Math.max(0, i + 1 - kern) - fest[0].k : -Infinity;
    if (fest.length && w >= wert) {
      gut = fest;
      wert = w;
    }
  }
  const best = gut[0];
  // andere Lesarten mit gleicher Länge und fast gleichen Kosten: ab dem ersten Unterschied unsicher
  let unsicher = Infinity;
  for (const g of gut.slice(1)) if (g.k < best.k + 0.7) unsicher = Math.min(unsicher, best.zuege.findIndex((u, i) => u !== g.zuege[i]));
  return { zuege: best.zuege, k: best.k, unsicher };
}

/** Schon gespielte Folgen. Beim Lesen einer Seite kommen dieselben Seiten davor mehrmals dran, mit jedem neuen Diagramm wieder */
const schon = new Map<string, Lauf>();

// ---------------------------------------------------------------- ganze Seiten
interface Innen extends BuchKnoten {
  /** Halbzug-Zähler nach diesem Zug (2·Nr−1 nach Weiß, 2·Nr nach Schwarz); null = Zählung offen */
  halb: number | null;
  zeit: number;
  epoche: number;
  tiefe: number;
  stil: string;
  frei: boolean;
  unsicher: boolean;
  /** Startstellung eines Diagramms, dessen Seite am Zug nicht feststeht */
  beide?: boolean;
  brett: string;
}
const brettVon = (f: string) => f.split(' ')[0];
const ANFANG = brettVon(INITIAL_FEN);

export function lesen(seiten: BuchSeite[], start: Zeichen = {}): Gelesen {
  // Erst einmal lesen, dabei die Zeichen lernen, dann mit diesem Wissen noch einmal
  const erst = durchgang(seiten, start);
  const salat = Object.keys(erst.zeichen).some((g) => !BUCHSTABE[g]);
  return salat ? durchgang(seiten, erst.zeichen) : erst;
}

function durchgang(seiten: BuchSeite[], z: Zeichen): Gelesen {
  const salat = istSalat(seiten.map((s) => s.fluss.text));
  const N: Innen[] = [];
  const zuege: BuchZug[] = [];
  const offen: Gelesen['offen'] = [];
  const diagramme: Gelesen['diagramme'] = {};
  const gelernt: Zeichen = {};
  let zeit = 0;
  let epoche = 0;
  /** Diagramme nach Nummer im Buch */
  const nachNummer = new Map<string, number[]>();
  const fehlt = new Set<string>();
  /** Wurzeln der Diagramme, die noch zu keinem Zug gehören */
  const frei = new Map<number, string>();

  const wurzel = (f: string, halb: number | null, beide = false): number => {
    N.push({ f, k: [], halb, zeit: ++zeit, epoche, tiefe: 0, stil: '', frei: false, unsicher: false, beide, brett: brettVon(f) });
    return N.length - 1;
  };
  let anfang = -1;
  const anhaengen = (p: number, uci: string, m: Marke, unsicher: boolean): number => {
    let id = N[p].k.find((c) => N[c].u === uci) ?? -1;
    if (id < 0) {
      const { f, s } = spiele(N[p].f, uci);
      N.push({ f, u: uci, s, p, k: [], halb: N[p].halb === null ? null : N[p].halb! + 1, zeit: 0, epoche, tiefe: m.tiefe, stil: m.stil, frei: m.frei, unsicher, brett: brettVon(f) });
      id = N.length - 1;
      N[p].k.push(id);
    } else if (m.frei || m.tiefe < N[id].tiefe) {
      N[id].stil = m.stil;
      N[id].tiefe = Math.min(m.tiefe, N[id].tiefe);
      N[id].frei ||= m.frei;
    }
    N[id].zeit = ++zeit;
    N[id].epoche = epoche;
    // Ein Diagramm vor diesem Zug kann genau diese Stellung zeigen
    for (const [w, k] of frei) if (N[w].brett === N[id].brett && !N[w].k.length) {
      diagramme[k] = id;
      frei.delete(w);
      for (const l of nachNummer.values()) l.forEach((x, i) => x === w && (l[i] = id));
    }
    return id;
  };

  // Nummern an den Diagrammen aller Seiten
  const anDiagramm = new Map<string, string>();
  for (const s of seiten)
    for (const { i, nr } of nummern(s.fluss.text)) {
      let j = i;
      while (j < s.fluss.st.length && s.fluss.st[j] < 0) j++;
      const t = s.stuecke[s.fluss.st[j]];
      if (!t) continue;
      let best = -1;
      let ab = 0.32;
      s.diagramme.forEach((d, n) => {
        if (t.x + t.w < d.x - d.w * 0.15 || t.x > d.x + d.w * 1.15) return;
        const a = t.y < d.y + d.h / 2 ? (d.y - t.y) / d.w : (t.y - t.h - d.y - d.h) / d.w;
        if (a > -0.1 && a < ab) {
          ab = a;
          best = n;
        }
      });
      if (best >= 0 && !anDiagramm.has(`${s.nr}|${best}`)) anDiagramm.set(`${s.nr}|${best}`, nr);
    }

  // Diagramme spielen auf allen gelesenen Seiten mit; Reihenfolge = Buch
  const wurzelVon = new Map<string, number>();
  for (const s of seiten)
    s.diagramme.forEach((d, i) => {
      const k = `${s.nr}|${i}`;
      const w = wurzel(volleFen(d.brett, d.zug ?? 'w'), null, !d.sicher);
      N[w].zeit = 0;
      N[w].epoche = -99;
      wurzelVon.set(k, w);
      diagramme[k] = w;
      const nr = anDiagramm.get(k);
      if (nr) nachNummer.set(nr, [...(nachNummer.get(nr) ?? []), w]);
    });

  /** Nummer des Diagramms, von dem der Text gerade handelt */
  let bezug: string | null = null;
  for (const s of seiten) {
    const M = marken(s.fluss, s.stuecke, salat);
    const ereignisse: [number, () => void][] = [];
    for (const [i, d] of s.fluss.bretter)
      ereignisse.push([
        i,
        () => {
          const k = `${s.nr}|${d}`;
          const w = wurzelVon.get(k)!;
          if (N[w].k.length) return;
          const b = N[w].brett;
          let da = -1;
          if (b !== ANFANG) for (let n = N.length - 1; n >= 0; n--) if (n !== w && N[n].u && N[n].brett === b && (da < 0 || N[n].zeit > N[da].zeit)) da = n;
          if (da >= 0) {
            diagramme[k] = da;
            for (const l of nachNummer.values()) l.forEach((x, j) => x === w && (l[j] = da));
            N[da].zeit = ++zeit;
            N[da].epoche = epoche;
          } else {
            frei.set(w, k);
            N[w].zeit = ++zeit;
            N[w].epoche = epoche;
          }
        },
      ]);
    // Überschriften nennen das Diagramm, von dem die folgenden Züge handeln; „(siehe Diagramm 6-4)“ im Fließtext nicht
    for (const { i, nr } of nummern(s.fluss.text)) {
      const zeile = s.fluss.text.slice(s.fluss.text.lastIndexOf('\n', i) + 1, (s.fluss.text.indexOf('\n', i) + 1 || 1e9) - 1);
      if (zeile.length < 45 && !/[()]/.test(zeile)) ereignisse.push([i, () => (bezug = nr)]);
    }
    ereignisse.sort((a, b) => a[0] - b[0]);
    let e = 0;

    for (let a = 0; a < M.length; ) {
      while (e < ereignisse.length && ereignisse[e][0] <= M[a].von) ereignisse[e++][1]();
      // zusammenhängende Folge; ein ausgelassener Zug wird zum freien Platz
      const folge: { m: Marke | null; les: Lesart }[] = [{ m: M[a], les: M[a].les }];
      const ersteNr = M[a].nr;
      let halb = ersteNr === null ? null : 2 * ersteNr - (M[a].seite === 'b' ? 0 : 1);
      let b = a + 1;
      for (; b < M.length; b++) {
        const m = M[b];
                const luecke = s.fluss.text.slice(M[b - 1].bis, m.von);
        if (m.tiefe !== M[a].tiefe || ereignisse.some(([i]) => i > M[b - 1].von && i <= m.von)) break;
        if (m.nr === null) {
          if (!m.folgt) break;
          if (halb !== null) halb++;
        } else {
          if (halb === null) break;
          const h = 2 * m.nr - (m.seite === 'b' ? 0 : 1);
          const soll = halb + 1;
          if (m.folgt && (h === soll || (m.seite === null && h + 1 === soll))) halb = soll;
          else if (h === soll + 1 && luecke.length < 14 && !/[()\n]/.test(luecke.trim()) && !/\p{Ll}{3}/u.test(luecke)) {
            folge.push({ m: null, les: { art: 'frei' } });
            halb = h;
          } else break;
        }
        folge.push({ m, les: m.les });
      }
      const n = deuten(folge, s.nr, voraus(M, a, b, halb));
      if (n) a += n;
      else {
        offen.push({ seite: s.nr, von: M[a].von, bis: M[a].bis });
        a++;
      }
    }
    while (e < ereignisse.length) ereignisse[e++][1]();
  }

  /** Wie es im selben Druckbild weitergeht (über Kommentare hinweg): hilft, unter mehreren Stellungen die richtige zu wählen */
  function voraus(M: Marke[], a: number, b: number, halb: number | null): Lesart[] {
    const aus: Lesart[] = [];
    if (halb === null) return aus;
    for (let i = b; i < M.length && aus.length < 8 && M[i].von - M[b - 1].bis < 2500; i++) {
      const m = M[i];
      if (m.tiefe < M[a].tiefe) break;
      if (m.tiefe !== M[a].tiefe || m.stil !== M[a].stil) continue;
      if (m.nr === null) {
        if (m.folgt && i > 0 && M[i - 1].tiefe === m.tiefe && aus.length && aus.at(-1) === M[i - 1].les) (aus.push(m.les), halb++);
        continue;
      }
      const h = [2 * m.nr - 1, 2 * m.nr].filter((x) => (m.seite === 'w' ? x % 2 : m.seite === 'b' ? !(x % 2) : true));
      if (h.includes(halb + 1)) (aus.push(m.les), halb++);
      // derselbe Halbzug noch einmal: ab hier ist eine andere Variante gemeint
      else if (h[0] <= halb) break;
    }
    return aus;
  }

  /** Folge an die passendste Stellung hängen; gibt zurück, wie viele Marken damit erledigt sind */
  function deuten(folge: { m: Marke | null; les: Lesart }[], seite: number, danach: Lesart[]): number {
    const m = folge[0].m!;
    const les = [...folge.map((x) => x.les), ...danach];
    interface Wahl {
      n: number;
      f: string;
      vor: number;
      halb: number;
      neu?: boolean;
      /** so viele Züge davor fehlen im Text */
      luecke?: number;
    }
    const wahl: Wahl[] = [];
    // ohne eigene Nummer und ohne Vorgänger gibt es nichts, woran sich der Zug halten könnte
    if (m.nr === null) {
      const v = zuege.at(-1);
      if (!v || !m.folgt || v.seite !== seite) return 0;
      wahl.push({ n: v.id, f: N[v.id].f, vor: 0, halb: (N[v.id].halb ?? 0) + 1 });
    } else {
      const halbe = m.seite === 'w' ? [2 * m.nr - 1] : m.seite === 'b' ? [2 * m.nr] : [2 * m.nr - 1, 2 * m.nr];
      for (const h of halbe) {
        const seiteZug = h % 2 ? 'w' : 'b';
        const extra = m.seite === null && h % 2 === 0 ? 0.3 : 0;
        const da: Wahl[] = [];
        // Stellungen mit passender Zugnummer, die zuletzt gelesene zuerst
        const passend: number[] = [];
        for (let i = 0; i < N.length; i++) if (N[i].halb === h - 1 && N[i].epoche >= epoche - 3 && N[i].f.split(' ')[1] === seiteZug) passend.push(i);
        passend.sort((x, y) => N[y].zeit - N[x].zeit);
        // Nach einer Klammer geht es davor weiter: Züge aus der Klammer rücken die davor nicht nach hinten
        let rang = 0;
        passend.slice(0, 12).forEach((i) => {
          const k = N[i];
          const r = k.tiefe > m.tiefe ? rang : rang++;
          let vor = Math.min(1.6, r * 0.35) + Math.min(2.4, (epoche - k.epoche) * 0.8);
          if (k.u && k.stil !== m.stil) vor += 0.4;
          if (k.u && m.frei && !k.frei) vor += 0.4;
          if (k.tiefe > m.tiefe) vor += 0.7;
          if (k.unsicher) vor += 0.5;
          da.push({ n: i, f: k.f, vor, halb: h });
        });
        // Diagramme, deren Zugzählung offen ist oder neu beginnt
        const dia = [...new Set([...wurzelVon.values(), ...Object.values(diagramme)])];
        const genannt = bezug ? (nachNummer.get(bezug) ?? []) : [];
        for (const i of dia) {
          const k = N[i];
          if (k.halb === h - 1) continue;
          const istGenannt = genannt.includes(i);
          const hier = k.epoche >= 0;
          if (!istGenannt && !hier && !wurzelAuf(seite, i)) continue;
          // zählt schon anders: nur, wenn die Lösung wieder bei 1 anfängt
          if (k.halb !== null && m.nr! > 1) continue;
          const abstand = hier ? Math.min(1.5, (zeit - k.zeit) * 0.03) : 1;
          const vor = istGenannt ? -0.6 : 0.2 + abstand + (genannt.length ? 0.8 : 0) + (m.nr === 1 || k.halb === null ? 0 : 1);
          const zugDran = k.f.split(' ')[1];
          if (zugDran === seiteZug) da.push({ n: i, f: k.f, vor, halb: h, neu: k.halb !== null });
          else if (k.beide) da.push({ n: i, f: volleFen(k.brett, seiteZug), vor: vor + 0.2, halb: h, neu: true });
        }
        if (h === 1) da.push({ n: -1, f: INITIAL_FEN, vor: genannt.length ? 1.2 : 0.35, halb: 1 });
        wahl.push(...da.map((x) => ({ ...x, vor: x.vor + extra })));
      }
      if (bezug && m.nr <= 2 && !nachNummer.has(bezug)) fehlt.add(bezug);
    }
    let best: { w: Wahl; l: Lauf; wert: number; n: number } | null = null;
    // Alles, wovon das Ergebnis außer der Stellung abhängt: die Lesarten und was das Buch über ihre Zeichen weiß
    const zeichen = new Set(les.flatMap((x) => (x.art === 'feld' ? x.vorn.map((v) => v.figur) : [])));
    const fall = JSON.stringify([les, [...zeichen].map((x) => z[x]), folge.length, salat]);
    const pruefen = (w: Wahl) => {
      const g = w.luecke ?? 0;
      const k = `${w.f}|${g}|${fall}`;
      const l = schon.get(k) ?? folgen(w.f, g ? [...Array.from({ length: g }, (): Lesart => ({ art: 'frei' })), ...les] : les, z, g + folge.length, salat);
      if (schon.size > 20000) schon.clear();
      schon.set(k, l);
      // so viele Züge dieser Folge stehen damit fest; was danach kommt, stützt die Wahl nur
      const n = Math.min(l.zuege.length - g, folge.length);
      if (n <= 0) return;
      const dazu = l.zuege.length - g - n;
      // Geht es mitten in der Folge nicht weiter, war es wohl die falsche Stellung
      const wert = 2 * n + dazu - l.k - w.vor - (n < folge.length ? 1.5 : 0);
      if (!best || wert > best.wert + 1e-9) best = { w, l, wert, n };
    };
    wahl.forEach(pruefen);
    const b0 = best as { wert: number; n: number } | null;
    // Passt nichts, fehlen vielleicht ein oder zwei unleserliche Züge davor
    if (m.nr !== null && les.length >= 3 && (!b0 || b0.wert < 0.5 || b0.n < Math.min(2, folge.length))) {
      for (const h of m.seite === 'b' ? [2 * m.nr] : [2 * m.nr - 1])
        for (const g of [1, 2]) {
          if (g === 2 && (les.length < 5 || (best && (best as { n: number; wert: number }).wert > 0.5))) continue;
          const da = N.map((_, i) => i).filter((i) => (N[i].halb === h - 1 - g || (N[i].halb === null && h - 1 - g < 2 && N[i].epoche >= 0)) && N[i].epoche >= epoche - 1 && (N[i].f.split(' ')[1] === 'w') === (h - g) % 2 > 0);
          da.sort((x, y) => N[y].zeit - N[x].zeit);
          da.slice(0, 4 - g).forEach((i, r) => pruefen({ n: i, f: N[i].f, vor: r * 0.35 + 0.3 * (epoche - N[i].epoche), halb: h - g, luecke: g }));
        }
    }
    best = best as { w: Wahl; l: Lauf; wert: number; n: number } | null;
    // ein einzelner Zug, der nur mit Verwechslungen passt, ist eher Zufall
    if (!best || best.wert < (best.n === 1 && !danach.length ? 0.1 : 0.5)) return 0;
    const g = best.w.luecke ?? 0;
    best.l = { ...best.l, zuege: best.l.zuege.slice(0, best.n + g) };
    if (g) folge = [...Array.from({ length: g }, () => ({ m: null, les: { art: 'frei' } as Lesart })), ...folge];
    const { w, l } = best;
    let id = w.n;
    if (id < 0) {
      if (anfang < 0) anfang = wurzel(INITIAL_FEN, 0);
      id = anfang;
      if (folge.length > 3 || m.frei) epoche++;
    } else if (w.neu) id = wurzel(w.f, w.halb - 1);
    else if (N[id].halb === null) {
      N[id].f = w.f;
      N[id].halb = w.halb - 1;
    }
    for (const [k, x] of frei) if (k === w.n) (frei.delete(k), (diagramme[x] = id));
    N[id].epoche = epoche;
    let unsicher = N[id].unsicher;
    let gezaehlt = 0;
    l.zuege.forEach((u, i) => {
      if (i >= l.unsicher) unsicher = true;
      const f = folge[i];
      const vor = N[id].f;
      if (salat && f.m && !unsicher && !belegt(alleZuege(vor).find((x) => x.uci === u)!, f.les, z)) unsicher = true;
      id = anhaengen(id, u, f.m ?? m, unsicher);
      if (!f.m) return;
      gezaehlt++;
      zuege.push({ seite, von: f.m.von, bis: f.m.bis, id, unsicher });
      if (f.les.art === 'feld' && !unsicher) {
        // Figurenzeichen lernen, wenn der Zug auch ohne dieses Wissen eindeutig ist
        const zug = alleZuege(vor).find((x) => x.uci === u)!;
        const g = f.les.vorn.find((v) => v.linie === undefined && v.reihe === undefined)?.figur ?? f.les.vorn[0].figur;
        const ziele = f.les.ziele.filter((x) => x[1] < 1).map((x) => x[0]);
        if (g && !symbol(g) && !g.includes('\ufffd') && new Set(alleZuege(vor).filter((x) => ziele.includes(x.nach)).map((x) => x.rolle)).size === 1) {
          const v = (gelernt[g] ??= {});
          v[zug.rolle] = (v[zug.rolle] ?? 0) + 1;
        }
      }
    });
    return gezaehlt;
  }
  function wurzelAuf(seite: number, i: number): boolean {
    for (const [k, w] of wurzelVon) if (w === i) return k.startsWith(seite + '|');
    return false;
  }

  // Gelerntes aus früheren Seiten behalten
  for (const [g, v] of Object.entries(z)) {
    if (!gelernt[g]) gelernt[g] = { ...v };
  }
  return {
    knoten: N.map(({ f, u, s, p, k, unsicher, halb }) => ({ f, ...(u ? { u, s, p } : halb ? { nr: (halb >> 1) + 1 } : {}), ...(unsicher ? { q: 1 as const } : {}), k })),
    zuege,
    offen,
    diagramme,
    fehlt: [...fehlt],
    zeichen: gelernt,
  };
}
