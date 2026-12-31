// Buchleser: Züge im Text einer Buchseite finden (Leon 29.12.). Bücher drucken Züge sehr verschieden: „14.Sf3“, „14 Nf3“,
// Figurensymbole, die beim Scannen zu Zeichensalat werden („14.lLlf3“, „l .Wixh7t“), oder die alte englische Schreibweise
// („14 Kt—KB3“). Dieser Teil liest nur, was dasteht, und lässt alles Unklare offen; welcher Zug gemeint ist, entscheidet
// buchZuege.ts mit der Stellung.
import type { Role } from 'chessops/types';
import type { Fluss, Stueck } from './buchText';

/** Zielfeld (0..63) mit Kosten, falls es nur nach einer Verwechslung (l statt 1) passt */
export type Ziel = [number, number];
/** Lesarten des Teils vor dem Zielfeld: Figurenzeichen, Linie/Reihe der Herkunft, Schlagzeichen */
export interface Vorn {
  figur: string;
  linie?: number;
  reihe?: number;
  schlag: boolean;
}
export type Lesart =
  | { art: 'feld'; ziele: Ziel[]; vorn: Vorn[]; wandel?: Role }
  | { art: 'rochade'; lang: boolean | null }
  | { art: 'alt'; figur: Role; linien: number[]; fluegel?: 'k' | 'd'; nach?: { linien: number[]; reihe: number | null }; schlag?: { figur: Role | null; linien: number[] }; wandel?: Role }
  /** unleserlich oder fehlend: jeder Zug kommt in Frage */
  | { art: 'frei' };

export interface Marke {
  /** Stelle im Text, einschließlich Zugnummer */
  von: number;
  bis: number;
  /** Beginn des Zugs ohne Nummer */
  zug: number;
  nr: number | null;
  /** null = steht nicht da („11 B—B4“ kann Weiß oder Schwarz sein) */
  seite: 'w' | 'b' | null;
  les: Lesart;
  /** Klammertiefe */
  tiefe: number;
  /** Druckbild, um Haupttext und Kommentar zu unterscheiden */
  stil: string;
  /** steht am Anfang einer Zeile, die nur aus Zügen besteht */
  frei: boolean;
  /** schließt ohne anderen Text an den vorigen Zug an */
  folgt: boolean;
}

const ROLLE: Record<string, Role> = {
  '♔': 'king', '♚': 'king', '♕': 'queen', '♛': 'queen', '♖': 'rook', '♜': 'rook', '♗': 'bishop', '♝': 'bishop', '♘': 'knight', '♞': 'knight', '♙': 'pawn', '♟': 'pawn',
};
/** eindeutiges Figurensymbol */
export const symbol = (g: string): Role | undefined => {
  for (const c of g) if (ROLLE[c]) return ROLLE[c];
};

const WANDEL: Record<string, Role> = { Q: 'queen', D: 'queen', R: 'rook', T: 'rook', B: 'bishop', L: 'bishop', N: 'knight', S: 'knight' };
const wandelRolle = (s?: string): Role | undefined => (s ? ([...s].map((c) => WANDEL[c] ?? ROLLE[c]).find(Boolean) as Role | undefined) : undefined);

/** was hinter einem Zug stehen darf */
const NACH = /^(?:\s?(?:dis\.?\s?ch|dbl\.?\s?ch|ch|e\.?\s?p|mate)\b\.?|\s?[!?+†‡#±∓⩲⩱∞↑→⇆□⩱⩲]|\s?t(?![\p{L}\d])|=(?![QRBNDTLS])|\s?[-–]\+|N(?=[\s.,;)]|$))*/u;

// ---------------------------------------------------------------- Zug in Feldschreibweise
const ZIFFER: Record<string, [string, number][]> = {
  l: [['1', 0.2], ['7', 2.5]], I: [['1', 0.2]], i: [['1', 0.6]], '|': [['1', 0.4]], S: [['5', 0.4], ['8', 2]], Z: [['2', 0.5]], B: [['8', 0.6]], '!': [['1', 1.5]], G: [['6', 1]], T: [['7', 1.2]],
};
/** häufige Lesefehler alter Scans; nur mit Aufpreis */
const VERWECHSELT: Record<string, string> = { '1': '74', '7': '1', '3': '85', '8': '36', '5': '63', '6': '58', '4': '1', '2': '' };
const LINIE_VERWECHSELT: Record<string, string> = { e: 'c', c: 'e', b: 'h', h: 'b', f: 't', a: '', d: '', g: '' };

const feld = (l: string, r: string) => 'abcdefgh'.indexOf(l) + 8 * (+r - 1);
function ziele(l: string, r: string, salat: boolean): Ziel[] {
  if (!salat) return [[feld(l, r), 0]];
  const aus: Ziel[] = [];
  const dazu = (a: string, b: string, k: number) => {
    const f = feld(a, b);
    if (!aus.some((x) => x[0] === f)) aus.push([f, k]);
  };
  const reihen: [string, number][] = /[1-8]/.test(r) ? [[r, 0], ...[...VERWECHSELT[r]].map((x): [string, number] => [x, 2.5])] : (ZIFFER[r] ?? []);
  for (const [z, k] of reihen) dazu(l, z, k);
  for (const m of LINIE_VERWECHSELT[l] ?? '') if (/[a-h]/.test(m)) dazu(m, reihen[0][0], 2.5 + reihen[0][1]);
  return aus;
}
const SCHLAG = /[x×X:]/;
function vorn(s: string, salat: boolean): Vorn[] {
  const roh = s.replace(/\s/g, '');
  const schlag = SCHLAG.test(roh.slice(-1));
  const g = schlag ? roh.slice(0, -1) : roh;
  const aus: Vorn[] = [];
  const m = /([a-h])?([1-8])?$/.exec(g)!;
  if (m[1] || m[2]) aus.push({ figur: g.slice(0, g.length - m[0].length), linie: m[1] ? 'abcdefgh'.indexOf(m[1]) : undefined, reihe: m[2] ? +m[2] - 1 : undefined, schlag });
  // „1h“ kann auch der Rest eines Turmsymbols sein
  // … und ein einzelnes „g“ der Turm selbst („gh8“)
  if (!aus.length || (salat && !symbol(g))) aus.push({ figur: g, schlag });
  return aus;
}

const ROCH = /^[O0oQ]\s?[-–—‐‑¬]\s?[O0oQ](\s?[-–—‐‑¬]\s?[O0oQ])?(?![\d\p{L}])/u;
const REIHE = '[1-8lIiS|ZBGT]';
// Sauber gedruckt: vor dem Feld höchstens Figur, Herkunft und Schlagzeichen. In schlechten Scans darf dort fast alles stehen.
const LANG = '(?:\\s?([x×X:\\-–—])\\s?([a-h])\\s?([1-8]))?';
const SAUBER = new RegExp(String.raw`^((?:[^\s,;:()\[\]{}“”„\d.…]{0,4}?|[KQRBNSDTL♔-♟]\s)[a-h]?[1-8]?[x×X:]?)([a-h])([1-8])${LANG}`, 'u');
const SALAT = new RegExp(String.raw`^((?:[^\s,;:()\[\]{}“”„][^\s;()\[\]{}“”„]{0,7}?|[KQRBNSDTL♔-♟]\s)?[x×X:]?)([a-h])\s?(${REIHE})${LANG}`, 'u');
/** „ab“, „ed“: Bauer schlägt, nur die Linien stehen da */
const LINIEN_SCHLAG = /^([a-h])[x×:]?([a-h])(?![\p{L}\d])/u;
const UMWANDLUNG = /^\s?(?:=\s?|\/|\()?([QRBNDTLS♕♖♗♘♛♜♝♞])\)?(?![\p{L}\d])/u;
/** Kleinbuchstaben im Vorderteil sprechen für ein Wort („the4“ gibt es nicht, „and5“ schon) */
const WORT = /^\p{Ll}{3,}$/u;

function feldZug(r: string, salat: boolean): { les: Lesart; n: number } | null {
  const c = ROCH.exec(r);
  if (c) return { les: { art: 'rochade', lang: !!c[1] }, n: c[0].length };
  const m = (salat ? SALAT : SAUBER).exec(r);
  if (!m || WORT.test(m[1])) {
    const b = LINIEN_SCHLAG.exec(r);
    if (!b || Math.abs(b[1].charCodeAt(0) - b[2].charCodeAt(0)) !== 1) return null;
    return { les: { art: 'feld', ziele: Array.from({ length: 6 }, (_, i): Ziel => [feld(b[2], String(i + 2)), 0]), vorn: [{ figur: '', linie: 'abcdefgh'.indexOf(b[1]), schlag: true }] }, n: b[0].length };
  }
  // „If 2“, „and it“ sind Wörter, kein Zug; „Elel“ ist Te1
  if (salat && !/^E[l1]/.test(r) && /^\p{L}+(?:\s\S|[^\d\s])$/u.test(m[0]) && /^\p{L}?\p{Ll}+(?!\S)/u.test(r)) return null;
  let n = m[0].length;
  m[1] ??= '';
  let v = vorn(m[1], salat);
  let z: Ziel[];
  if (m[5]) {
    // lange Schreibweise: das erste Feld ist die Herkunft
    z = ziele(m[5], m[6], salat);
    const von = ziele(m[2], m[3], salat)[0];
    if (!von) return null;
    const figur = m[1].replace(/\s/g, '');
    v = [{ figur, linie: von[0] & 7, reihe: von[0] >> 3, schlag: SCHLAG.test(m[4]) }];
  } else {
    z = ziele(m[2], m[3], salat);
    // „gl d7t“: Was wie ein Feld aussah, gehört noch zum Figurensymbol
    // („ibS a6“ dagegen sind zwei Züge: vor dem Feld steht schon eine Figur)
    if (!/[1-8]/.test(m[3]) && !(m[3] === 'S' && m[1])) {
      const w = new RegExp(String.raw`^\s?([x×X])?([a-h])\s?(${REIHE})`).exec(r.slice(n));
      if (w && /[1-8]/.test(w[3])) {
        z = ziele(w[2], w[3], salat);
        v = [{ figur: (m[1] + m[2]).replace(/\s/g, ''), schlag: !!w[1] }, { figur: (m[1] + m[2] + m[3]).replace(/\s/g, ''), schlag: !!w[1] }];
        n += w[0].length;
      }
    }
  }
  if (!z.length) return null;
  let wandel: Role | undefined;
  const u = z.some(([f]) => f >> 3 === 0 || f >> 3 === 7) ? UMWANDLUNG.exec(r.slice(n)) : null;
  if (u) {
    wandel = wandelRolle(u[1]);
    n += u[0].length;
  }
  // direkt dahinter darf kein Wort weitergehen
  const rest = r.slice(n);
  if (/^\d/.test(rest) || (/^\p{L}/u.test(rest) && !/^(?:\p{L}(?!\p{L})|ch\b|e\.?p)/u.test(rest))) return null;
  // ein einzelner Buchstabe mit zweifelhafter Ziffer ohne Figur („al“, „bi“) ist Text, „bS“ dagegen b5
  if (!m[5] && !/[1-8S]/.test(m[3]) && !v.some((x) => x.figur)) return null;
  return { les: { art: 'feld', ziele: z, vorn: v, wandel }, n };
}

// ---------------------------------------------------------------- alte englische Schreibweise
const ALT_ROLLE: Record<string, Role> = { P: 'pawn', K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', Kt: 'knight' };
const KT = '(?:K\\s?t|N)';
const FIG = String.raw`(?:([KQ])\s?)?(?:(${KT}|[RB])\s?)?(P)|(?:([KQ])\s?)?(${KT}|[RB])|([KQ])`;
const LIN = String.raw`(?:([KQ])\s?)?(${KT}|[RB])|([KQ])`;
const STRICH = String.raw`\s?[-–—‐=~]{1,2}\s?`;
const ALT_ZUG = new RegExp(String.raw`^(?:${FIG})${STRICH}(?:(?:${LIN})\s?([1-8lI](?![\d]))?)?`);
const ALT_SCHLAG = new RegExp(String.raw`^(?:${FIG})\s?[x×X*]\s?(?:${FIG})(?!(?!ch|e\.?\s?p)[a-z])`);
const ALT_ROCH = /^[Cc]astles(?:\s?\(?\s?([KQ])(?:\s?R|\s?side)?\s?\)?)?/;
const LINIEN: Record<string, number[]> = { R: [0, 7], N: [1, 6], B: [2, 5] };
const kt = (s?: string) => (s ? (/^(?:K\s?t|N)$/.test(s) ? 'N' : s) : undefined);
/** Linien zu „QB“, „K“, „Kt“ … */
function linien(fl?: string, fig?: string): number[] {
  const f = kt(fig);
  if (!f) return fl === 'Q' ? [3] : fl === 'K' ? [4] : [];
  return fl === 'Q' ? [LINIEN[f][0]] : fl === 'K' ? [LINIEN[f][1]] : LINIEN[f];
}
function altFigur(m: RegExpExecArray, i: number): { figur: Role; linien: number[]; fluegel?: 'k' | 'd' } {
  if (m[i + 2]) return { figur: 'pawn', linien: linien(m[i], m[i + 1]) };
  if (m[i + 4]) return { figur: ALT_ROLLE[kt(m[i + 4])!], linien: [], fluegel: m[i + 3] === 'K' ? 'k' : m[i + 3] === 'Q' ? 'd' : undefined };
  return { figur: ALT_ROLLE[m[i + 5]], linien: [] };
}
function altZug(r: string): { les: Lesart; n: number } | null {
  const c = ALT_ROCH.exec(r);
  if (c) return { les: { art: 'rochade', lang: c[1] ? c[1] === 'Q' : null }, n: c[0].trimEnd().length };
  let m = ALT_SCHLAG.exec(r);
  if (m) {
    const a = altFigur(m, 1);
    const b = altFigur(m, 7);
    let n = m[0].length;
    let wandel: Role | undefined;
    const u = /^\s?(?:=|\(|\/)\s?(Q|R|B|Kt|N)\)?/.exec(r.slice(n));
    if (u) {
      wandel = ALT_ROLLE[u[1]];
      n += u[0].length;
    }
    return { les: { art: 'alt', ...a, schlag: { figur: b.figur, linien: b.linien }, wandel }, n };
  }
  m = ALT_ZUG.exec(r);
  if (!m) return null;
  const a = altFigur(m, 1);
  const [fl, fig, allein, rang] = m.slice(7, 11);
  const l = linien(fl ?? allein, fig);
  let n = m[0].trimEnd().length;
  const reihe = rang ? (/[1-8]/.test(rang) ? +rang : 1) : null;
  // „B—“ ohne Ziel: nur Rest eines Zugs
  let wandel: Role | undefined;
  const u = /^\s?(?:=|\(|\/)\s?(Q|R|B|Kt|N)\)?/.exec(r.slice(n));
  if (u && reihe === 8) {
    wandel = ALT_ROLLE[u[1]];
    n += u[0].length;
  }
  if (/^(?!ch|mate|e\.?\s?p)[a-z]/.test(r.slice(n))) return null;
  return { les: { art: 'alt', ...a, nach: { linien: l, reihe }, wandel }, n };
}

// ---------------------------------------------------------------- Text → Marken
const NR = /(?<![\p{L}\d.\-–/§$€%])\(?([1-9lIiS][\dlIiSO]{0,2})(?:\)?\s?((?:[.,·]\s?){2,6}|…\s?|[.,]\s?…\s?)|\s?(\.)\s{0,2}|\)?[\s,]\s?)/gu;
/** In schlechten Scans zerfällt „11.“ zu „1 1 .“, und „1.“ am Zeilenanfang wird zu „L“ */
const NR_SALAT = /(?<![\p{L}\d.\-–/§$€%])\(?([1-9lI]\s[\dlIiSO](?=\s?[.…])|(?<=^|\n)L(?=\.\.|[^\s.]{0,5}\s?[a-h][1-8S])|[1-9lIiS][\dlIiSO]{0,2})(?:\)?\s?((?:[.,·•]\s?){2,6}|…\s?|[.,]\s?…\s?)|\s?(\.)\s{0,2}|(?<=L)|\)?[\s,]\s?)/gu;
const zahl = (s: string) => s === 'L' ? 1 : +s.replace(/\s/g, '').replace(/[lIi]/g, '1').replace(/S/g, '5').replace(/O/g, '0');

/** Sind die Figurensymbole beim Scannen zu Zeichensalat geworden? */
export function istSalat(texte: string[]): boolean {
  let gut = 0;
  let schlecht = 0;
  for (const T of texte) {
    gut += [...T.matchAll(/(?<![\p{L}\d])[KQRBNSDTLPCFA♔-♟][a-h1-8]?x?[a-h][1-8](?!\d)/gu)].length;
    schlecht += [...T.matchAll(/(?<=[\s.…])(?![KQRBNSDTLPCFA♔-♟]?[a-h1-8]?[x:]?[a-h][1-8])[^\s,;().…\d–-]{1,6}?[a-h][1-8](?![\p{L}\d])/gu)].length;
  }
  return schlecht > 5 && schlecht > gut * 0.5;
}

export function marken(fl: Fluss, st: Stueck[], salat = false): Marke[] {
  const T = fl.text;
  const aus: Marke[] = [];
  // Klammertiefe je Zeichen; ein Absatz ohne schließende Klammer darf den Rest der Seite nicht mitziehen
  const tiefe = new Uint8Array(T.length + 1);
  let d = 0;
  let seit = 0;
  for (let i = 0; i < T.length; i++) {
    const c = T[i];
    if (c === '(' || c === '[') {
      d = Math.min(9, d + 1);
      seit = i;
    }
    tiefe[i] = d;
    if (c === ')' || c === ']') d = Math.max(0, d - 1);
    if (d && i - seit > 1500) d = 0;
  }
  const stilVon = (i: number) => {
    while (i < T.length && fl.st[i] < 0) i++;
    const s = st[fl.st[i]];
    return s ? s.f : '';
  };
  const zugAn = (i: number) => {
    const r = T.slice(i, i + 40).replace(/\n/g, ' ');
    const alt = altZug(r);
    if (alt) return alt;
    return feldZug(r, salat);
  };
  const setzen = (von: number, zug: number, z: { les: Lesart; n: number }, nr: number | null, seite: Marke['seite']) => {
    const nach = NACH.exec(T.slice(zug + z.n, zug + z.n + 14).replace(/\n/g, ' '))![0].trimEnd().length;
    const bis = zug + z.n + nach;
    const vor = aus.at(-1);
    const luecke = vor ? T.slice(vor.bis, von) : 'x';
    aus.push({
      von, bis, zug, nr, seite, les: z.les, tiefe: tiefe[zug], stil: stilVon(zug + z.n - 1), frei: false,
      folgt: !!vor && /^[\s.,;:]*$/.test(luecke) && vor.tiefe === tiefe[zug],
    });
    return bis;
  };
  const NUMMER = salat ? NR_SALAT : NR;
  NUMMER.lastIndex = 0;
  for (let m; (m = NUMMER.exec(T)); ) {
    const [ganz, zif, mehr] = m;
    const punkt = m[3] ?? (zif === 'L' && !mehr ? '.' : undefined);
    const rein = /^\d+$/.test(zif);
    if (!rein && !mehr && !punkt) {
      NUMMER.lastIndex = m.index + 1;
      continue;
    }
    const nr = zahl(zif);
    let i = m.index + ganz.length;
    while (T[i] === ' ' || T[i] === '\n') i++;
    const z = nr && nr < 250 ? zugAn(i) : null;
    // „1 e4“ ohne Punkt gibt es, „5 a6“ in Tabellen auch: nur mit klarem Zielfeld
    if (!z || (!punkt && !mehr && /\d/.test(T[i])) || (!punkt && !mehr && z.les.art === 'feld' && z.les.ziele[0][1] > 0)) {
      NUMMER.lastIndex = m.index + Math.max(1, zif.length);
      continue;
    }
    const von = T[m.index] === '(' && !/^\(\w+\)/.test(ganz) ? m.index + 1 : m.index;
    let ende = setzen(von, i, z, nr, mehr ? 'b' : punkt ? 'w' : null);
    // Antwort von Schwarz gleich dahinter
    if (!mehr) {
      const w = /^(?:\s*,)?\s+|^\s*,\s*/.exec(T.slice(ende, ende + 6));
      if (w && (z.les.art === 'alt' || !w[0].includes(','))) {
        const j = ende + w[0].length;
        // „i.d4“ ist ein Läufer, keine Zugnummer
        if (!/^\(?[1-9lIi]\d{0,2}\s?[.)…]/.test(T.slice(j, j + 6)) || (salat && /^i\.[x×]?[a-h]/.test(T.slice(j, j + 6)))) {
          const a = zugAn(j);
          if (a) ende = setzen(j, j, a, null, null);
        }
      }
    }
    NUMMER.lastIndex = ende;
  }
  // „(4) P—Q3; (5) P—Q4“: Folgt gleich die nächste Nummer, war es der Zug von Schwarz, sonst mit Antwort dahinter der von Weiß
  aus.forEach((a, i) => {
    const n = aus[i + 1];
    if (a.nr === null || a.seite || !n?.folgt) return;
    if (n.nr === null) a.seite = 'w';
    else if (n.nr === a.nr + 1) a.seite = 'b';
  });
  // Zeilen, die nur aus Zügen bestehen
  let zeile = 0;
  for (const ende of [...T.matchAll(/\n|$/g)].map((x) => x.index)) {
    const drin = aus.filter((a) => a.von >= zeile && a.bis <= ende);
    if (drin.length) {
      let rest = '';
      let p = zeile;
      for (const a of drin) {
        rest += T.slice(p, a.von);
        p = a.bis;
      }
      rest += T.slice(p, ende);
      if (!/[\p{L}\d(]/u.test(rest) && T.slice(zeile, drin[0].von).trim() === '' && drin[0].nr !== null) for (const a of drin) a.frei = true;
    }
    zeile = ende + 1;
  }
  return aus;
}

/** „Diagramm 1-3“, „Ex. 2-7“, „Aufgabe 12“ → einheitlicher Schlüssel „1-3“ */
export function nummern(T: string): { i: number; nr: string }[] {
  const aus: { i: number; nr: string }[] = [];
  for (const m of T.matchAll(/(?<!\p{L})(?:Diagram(?:me?)?|Ex(?:ercise)?|Aufgabe|Übung|Problem|Position|Stellung|Puzzle|Study|Studie|Nr|No|Fig(?:ure)?|Example|Beispiel)s?\.?\s{0,2}((?:[\dIl] ?){1,4}(?:[-–—.] ?(?:[\dIl] ?){1,3})?)(?![\p{L}\d])/giu)) {
    const nr = m[1].replace(/\s/g, '').replace(/[Il]/g, '1').replace(/[–—.]/g, '-').replace(/-$/, '');
    if (nr) aus.push({ i: m.index, nr });
  }
  return aus;
}
