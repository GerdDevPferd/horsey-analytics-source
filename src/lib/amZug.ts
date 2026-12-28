// Buchleser: Wer ist in einem Diagramm am Zug? (Leon 28.12.) Bücher sagen es auf verschiedene Weise: mit einem Zeichen neben
// dem Diagramm (○ ● □ ■ △ ▼, hohl = Weiß), mit Worten („White to move“, „Schwarz am Zug“) oder nur über die Züge davor und
// danach („12…Sb4 (D) 13.Lb1“). Jeder Hinweis stimmt für eine Seite; widersprechen sie sich, bleibt die Antwort offen.
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSquare, parseSquare } from 'chessops/util';
import type { Color, Role, SquareName } from 'chessops/types';
import type { Grau } from './brettSuche';

export type Seite = 'w' | 'b';
/** Textstück der Seite; Lage in Brettbreiten, Nullpunkt = linke obere Ecke des Diagramms, y = Grundlinie */
export interface Textstueck {
  str: string;
  x: number;
  y: number;
  w: number;
  /** Schrifthöhe */
  h: number;
}
export interface Hinweis {
  zug: Seite;
  art: 'schach' | 'zeichen' | 'worte' | 'danach' | 'davor' | 'erwaehnt';
}

const ANDERE: Record<Seite, Seite> = { w: 'b', b: 'w' };
const FARBE: Record<Seite, Color> = { w: 'white', b: 'black' };

// ---------------------------------------------------------------- Zeichen neben dem Diagramm
/** Lage des Bretts im Bild g */
interface Lage {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Rand um das Brett, in dem Zeichen und Text zum Diagramm gehören können (Anteil der Brettbreite) */
export const UMGEBUNG = 0.35;
/** Größe eines Zeichens (Anteil der Brettbreite) */
const ZEICHEN_MIN = 0.026;
const ZEICHEN_MAX = 0.11;

interface Fleck {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Bildpunkte mit Farbe */
  n: number;
}
function flecken(ink: Uint8Array, w: number, h: number): { liste: Fleck[]; marke: Int32Array } {
  const marke = new Int32Array(w * h).fill(-1);
  const liste: Fleck[] = [];
  const stapel: number[] = [];
  for (let s = 0; s < ink.length; s++) {
    if (!ink[s] || marke[s] >= 0) continue;
    const id = liste.length;
    const f: Fleck = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
    marke[s] = id;
    stapel.push(s);
    while (stapel.length) {
      const i = stapel.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      f.n++;
      f.x0 = Math.min(f.x0, x);
      f.x1 = Math.max(f.x1, x);
      f.y0 = Math.min(f.y0, y);
      f.y1 = Math.max(f.y1, y);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [a, b] = [x + dx, y + dy];
          if (a < 0 || b < 0 || a >= w || b >= h) continue;
          const j = b * w + a;
          if (ink[j] && marke[j] < 0) {
            marke[j] = id;
            stapel.push(j);
          }
        }
    }
    liste.push(f);
  }
  return { liste, marke };
}

/** Kreis, Quadrat oder Dreieck? Farbe des Zeichens oder null */
function form(f: Fleck, id: number, marke: Int32Array, w: number): Seite | null {
  const b = f.x1 - f.x0 + 1;
  const h = f.y1 - f.y0 + 1;
  // von außen fluten: was übrig bleibt, ist die gefüllte Form
  const B = b + 2;
  const H = h + 2;
  const aussen = new Uint8Array(B * H);
  const stapel = [0];
  aussen[0] = 1;
  const farbe = (x: number, y: number) => x > 0 && y > 0 && x <= b && y <= h && marke[(f.y0 + y - 1) * w + f.x0 + x - 1] === id;
  while (stapel.length) {
    const i = stapel.pop()!;
    const x = i % B;
    const y = (i - x) / B;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [a, c] = [x + dx, y + dy];
      if (a < 0 || c < 0 || a >= B || c >= H || aussen[c * B + a] || farbe(a, c)) continue;
      aussen[c * B + a] = 1;
      stapel.push(c * B + a);
    }
  }
  const breite = Array.from({ length: h }, (_, y) => {
    let l = B;
    let r = -1;
    let n = 0;
    for (let x = 1; x <= b; x++)
      if (!aussen[(y + 1) * B + x]) {
        l = Math.min(l, x);
        r = Math.max(r, x);
        n++;
      }
    return { l, r, n };
  });
  const flaeche = breite.reduce((s, z) => s + z.n, 0);
  const voll = f.n / flaeche;
  // hohl (nur ein dünner Rand, innen leer) oder ganz gefüllt; dazwischen liegen Buchstaben und Ziffern im Kreis
  const hohl = voll < 0.52;
  if (!hohl && voll < 0.93) return null;
  if (hohl) {
    // innen darf nichts stehen
    for (let y = Math.round(h * 0.4); y <= h * 0.65; y++) for (let x = Math.round(b * 0.4); x <= b * 0.6; x++) if (marke[(f.y0 + y) * w + f.x0 + x] >= 0) return null;
  }
  const fehler = (soll: (t: number) => number) => {
    let s = 0;
    for (let y = 0; y < h; y++) s += Math.abs(breite[y].n / b - soll((y + 0.5) / h));
    return s / h;
  };
  const kreis = fehler((t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)));
  const eckig = fehler(() => 1) < 0.06 || kreis < 0.085;
  if (!eckig && Math.min(fehler((t) => t), fehler((t) => 1 - t)) >= 0.1) return null;
  if (hohl && kreis < 0.09) {
    // Der Buchstabe O ist an den Seiten dicker als oben und unten, ein gezeichneter Kreis überall gleich
    const dicke = (x: number, y: number, dx: number, dy: number) => {
      let n = 0;
      while (n < h && marke[(f.y0 + y + n * dy) * w + f.x0 + x + n * dx] === id) n++;
      return n;
    };
    const quer = dicke(0, h >> 1, 1, 0) + dicke(b - 1, h >> 1, -1, 0);
    const laengs = dicke(b >> 1, 0, 0, 1) + dicke(b >> 1, h - 1, 0, -1);
    if (quer > laengs * 1.4 + 2) return null;
  }
  return hohl ? 'w' : 'b';
}

/** Tinte rings um das Brett (das Brett selbst bleibt leer) */
function umgebung(g: Grau, brett: Lage): { ink: Uint8Array; w: number; h: number; X0: number; Y0: number } | null {
  const rand = UMGEBUNG * brett.w;
  const X0 = Math.max(0, Math.floor(brett.x - rand));
  const Y0 = Math.max(0, Math.floor(brett.y - rand));
  const X1 = Math.min(g.W, Math.ceil(brett.x + brett.w + rand));
  const Y1 = Math.min(g.H, Math.ceil(brett.y + brett.h + rand * 0.5));
  const w = X1 - X0;
  const h = Y1 - Y0;
  if (w < 8 || h < 8) return null;
  // Papier = häufigster heller Ton des Randes, Tinte = deutlich dunkler
  const proben: number[] = [];
  for (let y = Y0; y < Y1; y += 3) for (let x = X0; x < X1; x += 3) if (x < brett.x || x > brett.x + brett.w || y < brett.y || y > brett.y + brett.h) proben.push(g.g[y * g.W + x]);
  proben.sort((a, b) => a - b);
  const papier = proben[Math.floor(proben.length * 0.7)] ?? 1;
  const tinte = proben[Math.floor(proben.length * 0.005)] ?? 0;
  const schwelle = tinte + (papier - tinte) * 0.55;
  const ink = new Uint8Array(w * h);
  const luft = brett.w * 0.012;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [px, py] = [x + X0, y + Y0];
      if (px > brett.x - luft && px < brett.x + brett.w + luft && py > brett.y - luft && py < brett.y + brett.h + luft) continue;
      if (g.g[py * g.W + px] < schwelle) ink[y * w + x] = 1;
    }
  return { ink, w, h, X0, Y0 };
}

/** Steht das Brett aus Sicht von Schwarz da? Abgelesen an den Reihenziffern am Rand: Die 8 hat viel mehr Tinte als die 1. */
export function zifferSicht(g: Grau, brett: Lage): Seite | null {
  const u = umgebung(g, brett);
  if (!u) return null;
  const { ink, w, X0, Y0 } = u;
  const f = brett.h / 8;
  for (const links of [true, false]) {
    const x0 = Math.round((links ? brett.x - 0.11 * brett.w : brett.x + 1.012 * brett.w) - X0);
    const x1 = Math.round((links ? brett.x - 0.012 * brett.w : brett.x + 1.11 * brett.w) - X0);
    if (x0 < 0 || x1 > w) continue;
    const ziffern = Array.from({ length: 8 }, (_, r) => {
      let n = 0;
      const [m, bis] = [brett.y - Y0 + r * f, brett.y - Y0 + (r + 1) * f];
      let [l, re, o, un] = [w, -1, 1e9, -1];
      for (let y = Math.max(0, Math.round(m)); y < bis; y++)
        for (let x = x0; x < x1; x++)
          if (ink[y * w + x]) {
            n++;
            l = Math.min(l, x);
            re = Math.max(re, x);
            o = Math.min(o, y);
            un = Math.max(un, y);
          }
      return { n, b: re - l + 1, h: un - o + 1, mitte: (o + un) / 2 - m };
    });
    // in jeder Reihe genau eine Ziffer, alle ähnlich hoch und auf gleicher Höhe im Feld
    const hoch = ziffern.map((z) => z.h).sort((a, b) => a - b)[4];
    if (hoch < 4 || hoch > f * 0.75) continue;
    if (!ziffern.every((z) => z.n && Math.abs(z.h - hoch) <= Math.max(2, hoch * 0.25) && z.b <= hoch * 1.1 && Math.abs(z.mitte - f / 2) < f * 0.3)) continue;
    const v = ziffern[0].n / ziffern[7].n;
    if (v > 1.2) return 'w';
    if (v < 1 / 1.2) return 'b';
  }
  return null;
}

/** Zeichen im Umkreis des Bretts, das passendste zuerst entschieden: über dem Brett, dann daneben */
export function zeichenFinden(g: Grau, brett: Lage, text: Textstueck[] = []): Seite | null {
  const u = umgebung(g, brett);
  if (!u) return null;
  const { ink, w, h, X0, Y0 } = u;
  const { liste, marke } = flecken(ink, w, h);
  const gefunden: { zug: Seite; rang: number; ab: number }[] = [];
  liste.forEach((f, id) => {
    const b = f.x1 - f.x0 + 1;
    const c = f.y1 - f.y0 + 1;
    const gr = Math.max(b, c);
    if (gr < ZEICHEN_MIN * brett.w || gr > ZEICHEN_MAX * brett.w || gr < 7 || Math.min(b, c) < gr * 0.72) return;
    if (f.x0 < 2 || f.y0 < 2 || f.x1 > w - 3 || f.y1 > h - 3) return;
    const zug = form(f, id, marke, w);
    if (!zug) return;
    // Buchstaben stehen dicht an ihren Nachbarn („O-O“), Zeichen frei
    for (const n of liste) {
      if (n === f || n.n < 4 || n.y1 < f.y0 || n.y0 > f.y1) continue;
      const abstand = Math.max(n.x0 - f.x1, f.x0 - n.x1);
      if (abstand < gr * 0.35) return;
    }
    // Mitte in Brettbreiten
    const mx = (f.x0 + b / 2 + X0 - brett.x) / brett.w;
    const my = (f.y0 + c / 2 + Y0 - brett.y) / brett.w;
    // laut Text ein Buchstabe, eine Ziffer oder der Punkt einer Aufzählung
    if (text.some((s) => /^(?:[oO0DQ](?!\p{L})|[•·] ?)/u.test(s.str) && mx > s.x - 0.01 && mx < s.x + Math.min(s.w, s.h) + 0.01 && my < s.y + 0.01 && my > s.y - s.h * 1.2)) return;
    const unten = brett.h / brett.w;
    const rang = my < 0 ? 0 : my <= unten + 0.02 && (mx < 0 || mx > 1) ? 1 : 2;
    // unter dem Brett steht meist schon das Zeichen des nächsten Diagramms
    if (rang === 2) return;
    gefunden.push({ zug, rang, ab: rang === 0 ? -my + Math.max(0, -mx, mx - 1) : Math.max(-mx, mx - 1) });
  });
  if (!gefunden.length) return null;
  gefunden.sort((a, b) => a.rang - b.rang || a.ab - b.ab);
  const nah = gefunden.filter((x) => x.rang === gefunden[0].rang && x.ab < gefunden[0].ab + 0.05);
  return nah.every((x) => x.zug === nah[0].zug) ? nah[0].zug : null;
}

// ---------------------------------------------------------------- Text
/** Textzeilen über (−), neben (0) und unter (+) dem Brett, die zu seiner Spalte gehören; in Lesereihenfolge */
export function zeilen(text: Textstueck[], hoehe: number): { ort: -1 | 0 | 1; y: number; str: string }[] {
  const nah = text.filter((s) => s.str && s.y > -0.55 && s.y < hoehe + 0.75 && s.x < 1.5 && s.x + s.w > -0.6).sort((a, b) => a.y - b.y);
  const reihen: Textstueck[][] = [];
  for (const s of nah) {
    const r = reihen.find((r) => Math.abs(r[0].y - s.y) < Math.max(0.012, Math.min(s.h, r[0].h) * 0.4));
    if (r) r.push(s);
    else reihen.push([s]);
  }
  const aus: { ort: -1 | 0 | 1; y: number; str: string }[] = [];
  for (const r of reihen) {
    r.sort((a, b) => a.x - b.x);
    const teile: { x0: number; x1: number; str: string }[] = [];
    for (const s of r) {
      if (!s.str.trim()) continue;
      const teil = teile.at(-1);
      const luecke = teil ? s.x - teil.x1 : 0;
      if (!teil || luecke > Math.max(0.1, s.h * 1.6)) teile.push({ x0: s.x, x1: s.x + s.w, str: s.str });
      else {
        teil.str += (luecke > s.h * 0.12 ? ' ' : '') + s.str;
        teil.x1 = Math.max(teil.x1, s.x + s.w);
      }
    }
    for (const t of teile) {
      const y = r[0].y;
      const ueber = Math.min(t.x1, 1) - Math.max(t.x0, 0);
      const str = t.str.replace(/\s+/g, ' ').trim();
      if (y < 0.03) {
        if (ueber > Math.min(0.15, (t.x1 - t.x0) * 0.5)) aus.push({ ort: -1, y, str });
      } else if (y > hoehe) {
        if (ueber > Math.min(0.15, (t.x1 - t.x0) * 0.5)) aus.push({ ort: 1, y: y - hoehe, str });
      } else if (t.x1 < 0.05 || t.x0 > 0.95) aus.push({ ort: 0, y, str });
    }
  }
  return aus;
}

const WEISS = 'white|wei(?:ß|ss)|blancs?|blancas|wit|bianco|w';
const SCHWARZ = 'black|schwarz|noirs?|negras|zwart|nero|b';
const seiteVon = (s: string): Seite => (new RegExp(`^(?:${WEISS})$`, 'i').test(s) ? 'w' : 'b');
const AM_ZUG = [
  // White to move / to play and win / to make his 32nd move; White moves / plays / mates
  /\b(white|black)(?:\s*\([^)]*\))?(?:\s+is)?\s+to\s+(?:move|play|make|mate|win|draw)\b/i,
  /\b(white|black)['’]s\s+(?:turn|move)\b/i,
  // Weiß am Zug, Weiß zieht (und gewinnt), Weiß setzt in 2 Zügen matt
  /(?:^|[^\p{L}])(wei(?:ß|ss)|schwarz)(?:\s*\([^)]*\))?(?:\s+ist)?\s+(?:am\s+zug|setzt\s+(?:in|matt)|setzt\s+mit)/iu,
  /\bam\s+zug(?:\s+ist)?:?\s+(wei(?:ß|ss)|schwarz)/iu,
  /\b(?:trait\s+aux)\s+(blancs|noirs)\b/i,
  /\b(blancs|noirs)\s+jouent\b/i,
  /\bjuegan\s+(?:las\s+)?(blancas|negras)\b/i,
  /\b(wit|zwart)\s+aan\s+zet\b/i,
  /\b(bianco|nero)\s+(?:muove|al\s+tratto)\b/i,
];
/** nur als eigene kurze Unterschrift: „White wins“, „Schwarz zieht und gewinnt“ */
const KURZ = [/^(white|black)\s+(?:plays|moves|mates|wins|draws)\b/i, /^(wei(?:ß|ss)|schwarz)\s+(?:zieht|beginnt|gewinnt)(?:$|[^\p{L}])/iu];
/** „mit Schwarz am Zug wäre es remis“ meint eine andere Stellung */
const NUR_WENN = /\b(?:mit|with|if|were|wenn|falls|bei|wäre|ist|it['’]s|whether|ob)\s*$/iu;
/** „After White's 15th move“, „Nach dem 15. Zug von Weiß“ */
const NACH_ZUG = [/\b(?:after|position after)\s+(white|black)['’]s\s+(?:\d+\w*\s+)?move/i, /\bnach\s+(?:dem\s+)?\d+\.\s+zug\s+von\s+(wei(?:ß|ss)|schwarz)/iu];

function worte(z: ReturnType<typeof zeilen>): Seite[] {
  const stimmen = new Set<Seite>();
  for (const { ort, y, str } of z) {
    if (ort === 0) {
      // Randspalte: „W?“, „B?“
      const m = /^([WB])\s*\?$/.exec(str);
      if (m) stimmen.add(seiteVon(m[1]));
      continue;
    }
    if (Math.abs(y) > 0.32) continue;
    for (const [liste, um, laenge] of [[AM_ZUG, false, 200], [KURZ, false, 40], [NACH_ZUG, true, 200]] as const) {
      if (str.length > laenge) continue;
      for (const re of liste) {
        const m = re.exec(str);
        // im Fließtext nur am Zeilenanfang
        if (!m || (m.index > 2 && str.length > 48) || NUR_WENN.test(str.slice(0, m.index + (/^\P{L}/u.test(m[0]) ? 1 : 0)))) continue;
        const s = seiteVon(m[1]);
        stimmen.add(um ? ANDERE[s] : s);
        break;
      }
    }
  }
  return [...stimmen];
}

const ROLLE: Record<string, Role> = {
  K: 'king', Q: 'queen', D: 'queen', R: 'rook', T: 'rook', B: 'bishop', L: 'bishop', N: 'knight', S: 'knight',
  '♔': 'king', '♚': 'king', '♕': 'queen', '♛': 'queen', '♖': 'rook', '♜': 'rook', '♗': 'bishop', '♝': 'bishop', '♘': 'knight', '♞': 'knight',
};
interface Zug {
  seite: Seite;
  nr: number;
  /** Figur; undefined = unbekanntes Zeichen (Figurenschrift) */
  rolle?: Role;
  bauer: boolean;
  ziel?: SquareName;
  rochade?: 'k' | 'g';
  /** Stelle im Text */
  i: number;
  ende: number;
}
/** Züge mit Zugnummer, dazu die Antwort von Schwarz gleich dahinter */
function zuegeLesen(s: string): Zug[] {
  const aus: Zug[] = [];
  const SAN = String.raw`([^\s\d.,;()]{0,4}?)([a-h]?[1-8]?[x×:\-–]?)([a-h][1-8])(?:=?[QRBNDTLS♕♖♗♘])?[+#†‡!?]*|([O0]\s?[-–]\s?[O0](?:\s?[-–]\s?[O0])?)[+#!?]*`;
  const lies = (m: RegExpExecArray, k: number, seite: Seite, nr: number, i: number): Zug => {
    if (m[k + 3]) return { seite, nr, bauer: false, rochade: /[O0].*[O0].*[O0]/.test(m[k + 3]) ? 'g' : 'k', i, ende: m.index + m[0].length };
    const vor = m[k].replace(/[x×:\-–]/g, '');
    const letzte = [...vor].reverse().find((c) => ROLLE[c]);
    return { seite, nr, rolle: letzte ? ROLLE[letzte] : undefined, bauer: !vor || /^[a-h]$/.test(vor), ziel: m[k + 2] as SquareName, i, ende: m.index + m[0].length };
  };
  const re = new RegExp(String.raw`(?<![\d.\-–/])(\d{1,3})\s?(\.?\s?(?:\.\s?\.\s?\.|…)|\.)\s?(?:${SAN})`, 'gu');
  const danach = new RegExp(String.raw`^\s+(?:${SAN})(?=[\s,.;:)(\]]|$)`, 'u');
  for (let m; (m = re.exec(s)); ) {
    const weiss = m[2] === '.';
    const z = lies(m, 3, weiss ? 'w' : 'b', +m[1], m.index);
    aus.push(z);
    if (!weiss) continue;
    const d = danach.exec(s.slice(z.ende));
    if (d) {
      const a = lies(d, 1, 'b', z.nr, z.ende);
      aus.push({ ...a, ende: z.ende + d[0].length });
    }
  }
  return aus;
}

/** Stellung mit Zugrecht; Rochade erlaubt, wenn König und Turm auf ihren Ausgangsfeldern stehen */
export function volleFen(boardFen: string, zug: Seite): string {
  const s = parseFen(`${boardFen} ${zug} - - 0 1`);
  if (s.isErr) return `${boardFen} ${zug} - - 0 1`;
  const steht = (feld: SquareName, farbe: Color, rolle: Role) => {
    const p = s.value.board.get(parseSquare(feld));
    return p?.color === farbe && p.role === rolle;
  };
  const r =
    (steht('e1', 'white', 'king') ? (steht('h1', 'white', 'rook') ? 'K' : '') + (steht('a1', 'white', 'rook') ? 'Q' : '') : '') +
    (steht('e8', 'black', 'king') ? (steht('h8', 'black', 'rook') ? 'k' : '') + (steht('a8', 'black', 'rook') ? 'q' : '') : '');
  return `${boardFen} ${zug} ${r || '-'} - 0 1`;
}
function stellung(boardFen: string, zug: Seite): Chess | null {
  const s = parseFen(volleFen(boardFen, zug));
  if (s.isErr) return null;
  const p = Chess.fromSetup(s.value);
  return p.isOk ? p.value : null;
}
/** Ist der Zug in dieser Stellung möglich? */
function moeglich(boardFen: string, z: Zug): boolean {
  const p = stellung(boardFen, z.seite);
  if (!p) return false;
  if (z.rochade) {
    const k = p.board.kingOf(p.turn);
    return k !== undefined && p.dests(k).intersects(p.board[p.turn].intersect(p.board.rook));
  }
  const ziel = parseSquare(z.ziel!);
  for (const [von, d] of p.allDests()) {
    if (!d.has(ziel)) continue;
    const r = p.board.getRole(von)!;
    if (z.rolle ? r === z.rolle : z.bauer ? r === 'pawn' : r !== 'pawn') return true;
  }
  return false;
}
/** Steht die Figur dieses Zugs jetzt auf ihrem Zielfeld? */
function geschehen(boardFen: string, z: Zug): boolean {
  const s = parseFen(`${boardFen} w - - 0 1`);
  if (s.isErr) return false;
  const farbe = FARBE[z.seite];
  if (z.rochade) {
    const k = s.value.board.kingOf(farbe);
    return k !== undefined && makeSquare(k) === (z.rochade === 'k' ? 'g' : 'c') + (z.seite === 'w' ? '1' : '8');
  }
  const p = s.value.board.get(parseSquare(z.ziel!));
  return !!p && p.color === farbe && (z.rolle ? p.role === z.rolle : z.bauer ? p.role === 'pawn' : p.role !== 'pawn');
}

/** Alle Hinweise auf die Seite am Zug */
export function hinweise(boardFen: string, text: Textstueck[], hoehe: number, zeichen: Seite | null): Hinweis[] {
  const aus: Hinweis[] = [];
  // Wer im Schach steht, ist am Zug
  const [wUnmoeglich, bUnmoeglich] = [!stellung(boardFen, 'w'), !stellung(boardFen, 'b')];
  if (wUnmoeglich !== bUnmoeglich) aus.push({ zug: wUnmoeglich ? 'b' : 'w', art: 'schach' });
  if (zeichen) aus.push({ zug: zeichen, art: 'zeichen' });
  const z = zeilen(text, hoehe);
  for (const w of worte(z)) aus.push({ zug: w, art: 'worte' });
  const fluss = (ort: -1 | 1) => z.filter((l) => l.ort === ort).map((l) => l.str).join(' ');
  const davor = zuegeLesen(fluss(-1)).at(-1);
  const folgt = davor && geschehen(boardFen, davor) ? davor : undefined;
  if (folgt) aus.push({ zug: ANDERE[folgt.seite], art: 'davor' });
  // Der Text darunter nennt oft auch andere Züge („Besser war 14.Lc4“). Sicher ist ein Zug nur, wenn er direkt an den letzten
  // Zug darüber anschließt, der Text mit ihm beginnt oder
  // die Zählung mit ihm bei 1 anfängt (gemessen: 95 % richtig, sonst 60 %).
  const unten = zuegeLesen(fluss(1));
  const naechster = unten[0];
  if (naechster && moeglich(boardFen, naechster)) {
    const schliesstAn = folgt && naechster.seite !== folgt.seite && naechster.nr === folgt.nr + (folgt.seite === 'b' ? 1 : 0);
    if (!folgt || schliesstAn) aus.push({ zug: naechster.seite, art: schliesstAn || naechster.i < 3 || naechster.nr === 1 ? 'danach' : 'erwaehnt' });
  }
  return aus;
}

export interface AmZug {
  /** vermutete Seite, null = kein Hinweis */
  zug: Seite | null;
  sicher: boolean;
}
/** Seite am Zug aus allen Hinweisen. Zeichen und Worte zum Diagramm schlagen Züge aus dem Text; Widersprüche bleiben unsicher. */
export function amZugFinden(boardFen: string, text: Textstueck[], hoehe: number, zeichen: Seite | null): AmZug {
  const h = hinweise(boardFen, text, hoehe, zeichen);
  const von = (...arten: Hinweis['art'][]) => h.filter((x) => arten.includes(x.art)).map((x) => x.zug);
  const klar = von('schach', 'zeichen', 'worte');
  const zuege = von('davor', 'danach');
  // Schach ist Schachregel; sagt das Buch etwas anderes, ist wohl eine Figur falsch gelesen
  for (const stimmen of [klar, zuege]) if (stimmen.length) return { zug: stimmen[0], sicher: stimmen.every((x) => x === stimmen[0]) };
  return { zug: von('erwaehnt')[0] ?? null, sicher: false };
}

// ---------------------------------------------------------------- Blickrichtung
/** Wie sehr die Figuren für Weiß unten (+) oder oben (−) sprechen: Bauern und Könige stehen meist noch auf ihrer Seite */
function lagePunkte(diagrammFen: string): number {
  const WERT = [-1.5, -1.5, -1, -0.4, 0.4, 1, 1.5, 1.5];
  const KOENIG = [-1.5, -1, -0.3, 0, 0, 0.3, 1, 1.5];
  let s = 0;
  diagrammFen.split('/').forEach((reihe, r) => {
    for (const c of reihe) {
      if (c === 'P') s += WERT[r];
      else if (c === 'p') s -= WERT[r];
      else if (c === 'K') s += KOENIG[r];
      else if (c === 'k') s -= KOENIG[r];
    }
  });
  return s;
}
/**
 * Welche Seite steht im Diagramm unten? diagrammFen = Figuren so gelesen, wie sie gedruckt sind (oberste Reihe zuerst).
 * Erst die Reihenziffern, dann „WHITE“/„BLACK“ über und unter dem Brett, zuletzt die Stellung selbst.
 */
export function untenFinden(diagrammFen: string, text: Textstueck[], hoehe: number, ziffern: Seite | null): Seite {
  if (ziffern) return ziffern;
  const z = zeilen(text, hoehe).filter((l) => Math.abs(l.y) < 0.2);
  const farbe = (ort: number): Seite | null => {
    for (const l of z) {
      const m = l.ort === ort && /^\P{L}*(white|black|wei(?:ß|ss)|schwarz)\P{L}*$/iu.exec(l.str);
      if (m) return seiteVon(m[1]);
    }
    return null;
  };
  const [oben, unten] = [farbe(-1), farbe(1)];
  if (oben && unten && oben !== unten) return unten;
  return lagePunkte(diagrammFen) < -5 ? 'b' : 'w';
}
