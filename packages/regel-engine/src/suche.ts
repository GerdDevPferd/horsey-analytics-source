// Prüfsuche für die oberste Stufe: Alpha-Beta-Suche über alle Züge bis zu einer festen Tiefe, danach Schlagfolgen bis zur Ruhe.
// Sie zählt Material (Figurenwerte wie im Regelblatt) und Matt, auf den obersten Stufen dazu Stellungsmerkmale (stellung.ts).
// Dadurch lässt sich jedes Urteil als Zugfolge zeigen: Die Hauptvariante endet genau mit dem Wert, den die Suche meldet. Eigenes kleines Brett (0x88), weil chessops
// für einige hunderttausend Stellungen je Zug zu langsam ist.
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import type { NormalMove, Role } from 'chessops/types';
import { makeUci } from 'chessops/util';
import { beitraege, stellungswert, STELLUNG_HOECHSTENS, type Merkmal } from './stellung';

/** Alle Werte der Suche in Hundertstel Bauern */
export const MATT_WERT = 30000;
/** ab hier bedeutet ein Wert „Matt“ (MATT_WERT − Halbzüge bis zum Matt) */
export const MATT_GRENZE = 29000;
/** Ist nach einer Tiefe schon so viel gerechnet, beginnt die Suche keine weitere (hält sie auf dem Handy kurz, bleibt aber reproduzierbar) */
const KNOTEN_GENUG = 250_000;

const B = 1, N = 2, L = 3, T = 4, D = 5, K = 6;
const WERTE = [0, 100, 300, 300, 500, 900, 0];
/** Um so viel darf ein einzelner Zug die Stellungsmerkmale verbessern, ohne dass die Abkürzungen am Ende der Suche ihn übersehen */
const RAND = 150;
const ART: Record<Role, number> = { pawn: B, knight: N, bishop: L, rook: T, queen: D, king: K };
const SPRUNG_N = [-33, -31, -18, -14, 14, 18, 31, 33];
const GERADE = [-16, -1, 1, 16];
const SCHRAEG = [-17, -15, 15, 17];
const RUNDUM = [...GERADE, ...SCHRAEG];

// Zug als Zahl: von (7 Bit) | nach (7) | Umwandlung (3) | Rochade (1) | en passant (1)
const ROCHADE = 1 << 17;
const EP = 1 << 18;
const von = (m: number) => m & 127;
const nach = (m: number) => (m >> 7) & 127;
const umw = (m: number) => (m >> 14) & 7;

const feld88 = (s: number) => ((s >> 3) << 4) | (s & 7);
const name = (s: number) => 'abcdefgh'[s & 7] + ((s >> 4) + 1);

// feste Zufallszahlen für die Stellungsschlüssel (zweimal 32 Bit)
let saat = 0x9e3779b9;
const zahl = () => {
  saat = (saat + 0x6d2b79f5) | 0;
  let t = Math.imul(saat ^ (saat >>> 15), 1 | saat);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) | 0;
};
const Z1 = Int32Array.from({ length: 13 * 128 }, zahl);
const Z2 = Int32Array.from({ length: 13 * 128 }, zahl);
const ZR1 = Int32Array.from({ length: 16 }, zahl);
const ZR2 = Int32Array.from({ length: 16 }, zahl);
const ZE1 = Int32Array.from({ length: 128 }, zahl);
const ZE2 = Int32Array.from({ length: 128 }, zahl);
const ZS1 = zahl();
const ZS2 = zahl();

// Rochaderechte: 1 weiß kurz, 2 weiß lang, 4 schwarz kurz, 8 schwarz lang; Maske je Feld, das ein Recht beendet
const RECHTE = new Uint8Array(128).fill(15);
RECHTE[0x04] = 12; RECHTE[0x07] = 14; RECHTE[0x00] = 13;
RECHTE[0x74] = 3; RECHTE[0x77] = 11; RECHTE[0x70] = 7;

/** Spielbrett der Suche: Figuren weiß 1–6, schwarz −1 bis −6 */
export class Brett {
  b = new Int8Array(128);
  /** 1 = Weiß am Zug, −1 = Schwarz */
  seite = 1;
  rechte = 0;
  ep = -1;
  /** Königsfelder: [Weiß, Schwarz] */
  k = [0, 0];
  /** Materialbilanz aus Sicht von Weiß */
  mat = 0;
  h1 = 0;
  h2 = 0;
  /** Bauern und Figurenwert (ohne Bauern): [Weiß, Schwarz] */
  bauern = [0, 0];
  figuren = [0, 0];
  /** zählt neben Material auch die Stellung */
  stellung = false;
  private stapel: number[] = [];

  constructor(pos: Chess) {
    for (const [s, p] of pos.board) {
      const f = feld88(s);
      this.setze(f, p.color === 'white' ? ART[p.role] : -ART[p.role]);
      if (p.role === 'king') this.k[p.color === 'white' ? 0 : 1] = f;
    }
    this.seite = pos.turn === 'white' ? 1 : -1;
    for (const s of pos.castles.castlingRights) {
      const f = feld88(s);
      if (f === 0x07 && this.b[0x04] === K) this.rechte |= 1;
      if (f === 0x00 && this.b[0x04] === K) this.rechte |= 2;
      if (f === 0x77 && this.b[0x74] === -K) this.rechte |= 4;
      if (f === 0x70 && this.b[0x74] === -K) this.rechte |= 8;
    }
    if (pos.epSquare !== undefined) this.ep = feld88(pos.epSquare);
    this.h1 ^= ZR1[this.rechte] ^ (this.ep >= 0 ? ZE1[this.ep] : 0) ^ (this.seite < 0 ? ZS1 : 0);
    this.h2 ^= ZR2[this.rechte] ^ (this.ep >= 0 ? ZE2[this.ep] : 0) ^ (this.seite < 0 ? ZS2 : 0);
  }

  private zaehle(p: number, n: number) {
    const c = p > 0 ? 0 : 1, art = Math.abs(p), w = n * WERTE[art];
    this.mat += c ? -w : w;
    if (art === B) this.bauern[c] += n;
    else this.figuren[c] += w;
  }
  private setze(f: number, p: number) {
    this.b[f] = p;
    this.zaehle(p, 1);
    const i = (p + 6) * 128 + f;
    this.h1 ^= Z1[i];
    this.h2 ^= Z2[i];
  }
  private leere(f: number) {
    const p = this.b[f];
    this.b[f] = 0;
    this.zaehle(p, -1);
    const i = (p + 6) * 128 + f;
    this.h1 ^= Z1[i];
    this.h2 ^= Z2[i];
  }

  /** Welcher Anteil des Vorteils zählt? 1, solange er zu gewinnen ist. Ohne Bauern genügt höchstens eine Leichtfigur mehr
   *  selten zum Matt, zwei Springer genügen auch nicht, und ebenso wenig Läufer und Randbauer mit falscher Eckfarbe. */
  anteil(): number {
    if (!this.mat) return 1;
    const c = this.mat > 0 ? 0 : 1, g = 1 - c;
    if (this.bauern[c]) return this.figuren[c] === 300 && !this.figuren[g] && !this.bauern[g] && this.falscheEcke(c) ? 0 : 1;
    const [ich, er] = [this.figuren[c], this.figuren[g]];
    if (ich === 600 && !er && this.nurSpringer(c)) return 0;
    if (ich - er > 300) return 1;
    return ich < 500 ? 0 : er <= 300 ? 1 / 16 : 1 / 5;
  }
  private nurSpringer(c: number): boolean {
    for (let f = 0; f < 120; f++) if (!(f & 0x88) && this.b[f] === (c ? -L : L)) return false;
    return true;
  }
  /** Seite c hat einen Läufer und nur Bauern auf einer Randlinie, der Läufer beherrscht das Umwandlungsfeld nicht, und der gegnerische König steht dort */
  private falscheEcke(c: number): boolean {
    const s = c ? -1 : 1;
    let laeufer = -1, linie = -1;
    for (let f = 0; f < 120; f++) {
      if (f & 0x88) continue;
      const p = this.b[f] * s;
      if (p === L) laeufer = f;
      if (p !== B) continue;
      const l = f & 7;
      if ((l !== 0 && l !== 7) || (linie >= 0 && linie !== l)) return false;
      linie = l;
    }
    if (laeufer < 0) return false;
    const ecke = (c ? 0 : 0x70) | linie, k = this.k[1 - c];
    const farbe = (f: number) => ((f >> 4) + f) & 1;
    return farbe(laeufer) !== farbe(ecke) && Math.abs((k & 7) - linie) <= 1 && Math.abs((k >> 4) - (ecke >> 4)) <= 1;
  }

  /** Wert aus Sicht der Seite am Zug. Liegt er sicher außerhalb von alpha und beta, genügt das Material */
  wertung(alpha = -Infinity, beta = Infinity): number {
    const m = this.mat * this.seite;
    const teil = this.anteil();
    if (teil < 1) return Math.round((m + (this.stellung ? stellungswert(this.b, this.k, this.seite) : 0)) * teil);
    if (!this.stellung || m + STELLUNG_HOECHSTENS <= alpha || m - STELLUNG_HOECHSTENS >= beta) return m;
    return m + Math.round(stellungswert(this.b, this.k, this.seite));
  }

  /** Greift die Seite `s` das Feld f an? */
  angegriffen(f: number, s: number): boolean {
    const b = this.b;
    for (const d of s > 0 ? [-17, -15] : [17, 15]) { const x = f + d; if (!(x & 0x88) && b[x] === s * B) return true; }
    for (const d of SPRUNG_N) { const x = f + d; if (!(x & 0x88) && b[x] === s * N) return true; }
    for (const d of RUNDUM) { const x = f + d; if (!(x & 0x88) && b[x] === s * K) return true; }
    for (const d of GERADE) {
      let x = f + d;
      while (!(x & 0x88) && !b[x]) x += d;
      if (!(x & 0x88) && (b[x] === s * T || b[x] === s * D)) return true;
    }
    for (const d of SCHRAEG) {
      let x = f + d;
      while (!(x & 0x88) && !b[x]) x += d;
      if (!(x & 0x88) && (b[x] === s * L || b[x] === s * D)) return true;
    }
    return false;
  }
  schach(): boolean { return this.angegriffen(this.k[this.seite > 0 ? 0 : 1], -this.seite); }

  /** Züge, die den eigenen König im Schach lassen können (ziehe() sortiert sie aus); nurSchlag = Schläge und Umwandlungen */
  zuege(nurSchlag: boolean): number[] {
    const { b, seite: s } = this;
    const out: number[] = [];
    for (let f = 0; f < 120; f++) {
      if (f & 0x88) { f += 7; continue; }
      const p = b[f] * s;
      if (p <= 0) continue;
      if (p === B) {
        const d = 16 * s;
        const letzte = s > 0 ? 7 : 0;
        const v = f + d;
        if (v & 0x88) continue;
        const um = v >> 4 === letzte;
        if (!b[v]) {
          if (um) out.push(f | (v << 7) | (D << 14), f | (v << 7) | (N << 14));
          else if (!nurSchlag) {
            out.push(f | (v << 7));
            if (f >> 4 === (s > 0 ? 1 : 6) && !b[v + d]) out.push(f | ((v + d) << 7));
          }
        }
        for (const q of [v - 1, v + 1]) {
          if (q & 0x88) continue;
          if (b[q] * s < 0) {
            if (um) out.push(f | (q << 7) | (D << 14), f | (q << 7) | (N << 14));
            else out.push(f | (q << 7));
          } else if (q === this.ep) out.push(f | (q << 7) | EP);
        }
        continue;
      }
      const weit = p === L || p === T || p === D;
      for (const d of p === N ? SPRUNG_N : p === L ? SCHRAEG : p === T ? GERADE : RUNDUM) {
        let x = f + d;
        while (!(x & 0x88)) {
          const z = b[x] * s;
          if (z > 0) break;
          if (z < 0 || !nurSchlag) out.push(f | (x << 7));
          if (z < 0 || !weit) break;
          x += d;
        }
      }
      if (p === K && !nurSchlag) {
        const r = s > 0 ? this.rechte : this.rechte >> 2;
        if (r & 3 && !this.angegriffen(f, -s)) {
          if (r & 1 && !b[f + 1] && !b[f + 2] && !this.angegriffen(f + 1, -s)) out.push(f | ((f + 2) << 7) | ROCHADE);
          if (r & 2 && !b[f - 1] && !b[f - 2] && !b[f - 3] && !this.angegriffen(f - 1, -s)) out.push(f | ((f - 2) << 7) | ROCHADE);
        }
      }
    }
    return out;
  }

  /** Zug ausführen; false (und schon zurückgenommen), wenn der eigene König danach im Schach steht */
  ziehe(m: number): boolean {
    const s = this.seite;
    const f = von(m);
    const z = nach(m);
    const p = this.b[f];
    const opferFeld = m & EP ? z - 16 * s : z;
    const opfer = this.b[opferFeld];
    this.stapel.push(m, opfer, this.rechte, this.ep, this.h1, this.h2);
    if (opfer) this.leere(opferFeld);
    this.leere(f);
    this.setze(z, umw(m) ? umw(m) * s : p);
    if (m & ROCHADE) {
      const kurz = z > f;
      this.leere(kurz ? z + 1 : z - 2);
      this.setze(kurz ? z - 1 : z + 1, T * s);
    }
    if (p === K * s) this.k[s > 0 ? 0 : 1] = z;
    if (this.ep >= 0) { this.h1 ^= ZE1[this.ep]; this.h2 ^= ZE2[this.ep]; }
    this.ep = -1;
    if (p === B * s && z - f === 32 * s) {
      // nur merken, wenn wirklich ein Bauer en passant schlagen könnte (sonst gälten gleiche Stellungen als verschieden)
      if ((!((z + 1) & 0x88) && this.b[z + 1] === -s * B) || (!((z - 1) & 0x88) && this.b[z - 1] === -s * B)) {
        this.ep = f + 16 * s;
        this.h1 ^= ZE1[this.ep];
        this.h2 ^= ZE2[this.ep];
      }
    }
    const r = this.rechte & RECHTE[f] & RECHTE[z];
    if (r !== this.rechte) {
      this.h1 ^= ZR1[this.rechte] ^ ZR1[r];
      this.h2 ^= ZR2[this.rechte] ^ ZR2[r];
      this.rechte = r;
    }
    this.seite = -s;
    this.h1 ^= ZS1;
    this.h2 ^= ZS2;
    if (this.angegriffen(this.k[s > 0 ? 0 : 1], -s)) { this.zurueck(); return false; }
    return true;
  }
  zurueck() {
    const st = this.stapel;
    const h2 = st.pop()!;
    const h1 = st.pop()!;
    this.ep = st.pop()!;
    this.rechte = st.pop()!;
    const opfer = st.pop()!;
    const m = st.pop()!;
    const s = (this.seite = -this.seite);
    const f = von(m);
    const z = nach(m);
    const p = umw(m) ? B * s : this.b[z];
    this.leere(z);
    this.setze(f, p);
    if (opfer) this.setze(m & EP ? z - 16 * s : z, opfer);
    if (m & ROCHADE) {
      const kurz = z > f;
      this.leere(kurz ? z - 1 : z + 1);
      this.setze(kurz ? z + 1 : z - 2, T * s);
    }
    if (p === K * s) this.k[s > 0 ? 0 : 1] = f;
    this.h1 = h1;
    this.h2 = h2;
  }

  legale(): number[] {
    return this.zuege(false).filter((m) => { if (!this.ziehe(m)) return false; this.zurueck(); return true; });
  }
  /** UCI wie chessops: Rochade als König→Turm */
  uci(m: number): string {
    const z = m & ROCHADE ? (nach(m) > von(m) ? nach(m) + 1 : nach(m) - 2) : nach(m);
    return name(von(m)) + name(z) + (umw(m) ? ' pnbrqk'[umw(m)] : '');
  }
}

// Stellungstabelle: Schlüssel, Wert, Tiefe/Art, bester Zug; gilt nur für eine Prüfung (generation)
const TAB = 1 << 18;
let tab: { h: Int32Array; w: Int16Array; t: Int8Array; a: Uint8Array; m: Int32Array; g: Int32Array } | null = null;
let generation = 0;
const GENAU = 0, MIND = 1, HOECHST = 2;

/** Zugfolge ab einem Zug samt Ergebnis aus Sicht der Seite, die den ersten Zug macht */
export interface Variante {
  wert: number;
  /** Züge in UCI (chessops), der erste ist der geprüfte Zug */
  linie: string[];
  /** Material am Ende der Zugfolge und Beitrag jedes Merkmals dort, aus derselben Sicht; merkmale nur, wenn die Suche die Stellung zählt */
  material: number;
  merkmale: Record<Merkmal, number> | null;
  /** Die Zugfolge endet in einer Stellung, die schon da war */
  wiederholt: boolean;
  /** Der Vorteil am Ende der Zugfolge reicht kaum zum Mattsetzen (Brett.anteil) */
  karg: boolean;
}

/** Prüfung aller Züge einer Stellung bis zu einer festen Tiefe (in Halbzügen, der eigene Zug zählt mit). */
export class Pruefsuche {
  private br: Brett;
  private wurzel: number[];
  private killer: Int32Array[] = [];
  private pv: number[][] = [];
  private verlauf = new Int32Array(1 << 14);
  /** Schlüssel der Stellungen auf dem Weg von der Wurzel, je Halbzug zwei Zahlen */
  private pfad: number[] = [];
  /** Schlüssel der Stellungen, die in der Partie schon da waren und noch einmal entstehen können */
  private dagewesen = new Map<number, number>();
  /** Wert jetzt, aus Sicht der Seite am Zug */
  readonly stand: number;
  /** erreichte Tiefe in Halbzügen */
  tiefe = 0;
  /** Wert des besten Zugs */
  best = -MATT_WERT;
  knoten = 0;

  /** frueher: bisherige Stellungen der Partie (FEN ohne Zugzähler); kommt eine wieder vor, zählt die Suche das als Remis */
  constructor(pos: Chess, tiefe: number, readonly stellung = false, frueher: readonly string[] = []) {
    this.br = new Brett(pos);
    this.pfad = [this.br.h1, this.br.h2];
    const figuren = pos.board.occupied.size();
    for (const f of frueher) {
      if (f.split(' ')[0].replace(/[^a-z]/gi, '').length !== figuren) continue;
      const alt = new Brett(Chess.fromSetup(parseFen(f).unwrap()).unwrap());
      this.dagewesen.set(alt.h1, alt.h2);
    }
    this.br.stellung = stellung;
    this.stand = this.br.wertung();
    tab ??= { h: new Int32Array(TAB), w: new Int16Array(TAB), t: new Int8Array(TAB), a: new Uint8Array(TAB), m: new Int32Array(TAB), g: new Int32Array(TAB) };
    generation++;
    // Der Bot wandelt nur in eine Dame um (zuege() in engine.ts); ein Springer als bester Zug ließe sonst keinen Regelzug bestehen
    this.wurzel = this.br.legale().filter((m) => umw(m) !== N);
    for (let d = 1; d <= tiefe && (d === 1 || this.knoten < KNOTEN_GENUG); d++) {
      let alpha = -MATT_WERT;
      let erster = 0;
      this.wurzel.forEach((m, i) => {
        const w = this.zugWert(m, d, alpha, MATT_WERT);
        if (w > alpha) { alpha = w; erster = i; }
      });
      this.wurzel.unshift(...this.wurzel.splice(erster, 1));
      this.best = alpha;
      this.tiefe = d;
    }
  }

  private zugWert(m: number, d: number, alpha: number, beta: number): number {
    this.br.ziehe(m);
    const w = -this.suche(d - 1, -beta, -alpha, 1);
    this.br.zurueck();
    return w;
  }
  private finde(m: NormalMove): number {
    const u = makeUci(m);
    return this.wurzel.find((x) => this.br.uci(x) === u)!;
  }
  /** bester Zug in UCI (chessops) */
  get bester(): string { return this.br.uci(this.wurzel[0]); }
  /** Erreicht der Zug mindestens diesen Wert? */
  haelt(m: NormalMove, wert: number): boolean {
    return this.zugWert(this.finde(m), this.tiefe, wert - 1, wert) >= wert;
  }
  /** Genauer Wert und beiderseits beste Fortsetzung nach einem Zug */
  variante(m: NormalMove): Variante {
    const x = this.finde(m);
    const wert = this.zugWert(x, this.tiefe, -MATT_WERT, MATT_WERT);
    const { br } = this;
    const zuege = [x, ...(this.pv[1] ?? [])];
    const s = br.seite;
    const linie = zuege.map((y, i) => {
      const u = br.uci(y);
      br.ziehe(y);
      if (i < zuege.length - 1) { this.pfad[2 * i + 2] = br.h1; this.pfad[2 * i + 3] = br.h2; }
      return u;
    });
    const ende = { wiederholt: this.wiederholt(zuege.length), karg: br.anteil() < 1, material: br.mat * s, merkmale: this.stellung ? beitraege(br.b, br.k, s) : null };
    for (const _ of zuege) br.zurueck();
    return { wert, linie, ...ende };
  }

  /** War die Stellung auf dem Brett in der Partie oder auf dem Weg hierher schon da? Dann zählt sie als Remis: Wer besser steht,
   *  meidet sie, und ein Dauerschach fällt auf, ohne tiefer zu rechnen. */
  private wiederholt(ply: number): boolean {
    const { h1, h2 } = this.br;
    if (this.dagewesen.size && this.dagewesen.get(h1) === h2) return true;
    for (let j = 2 * (ply - 4); j >= 0; j -= 4) if (this.pfad[j] === h1 && this.pfad[j + 1] === h2) return true;
    return false;
  }

  private ordne(l: number[], tabZug: number, ply: number): number[] {
    const b = this.br.b;
    const k = this.killer[ply];
    const punkte: number[] = [];
    // Einfügesortieren: die Listen sind kurz, und ohne Zwischenlisten geht es deutlich schneller
    for (let i = 0; i < l.length; i++) {
      const m = l[i];
      const o = m & EP ? B : Math.abs(b[nach(m)]);
      const w = m === tabZug ? 1e9
        : o || umw(m) ? 5e8 + (WERTE[o] + WERTE[umw(m)]) * 100 - WERTE[Math.abs(b[von(m)])]
        : k && (m === k[0] || m === k[1]) ? 4e8
        : this.verlauf[m & 0x3fff];
      let j = i;
      for (; j > 0 && punkte[j - 1] < w; j--) { punkte[j] = punkte[j - 1]; l[j] = l[j - 1]; }
      punkte[j] = w;
      l[j] = m;
    }
    return l;
  }

  private suche(d: number, alpha: number, beta: number, ply: number): number {
    if (this.wiederholt(ply)) { this.pv[ply] = []; return 0; }
    if (d <= 0) return this.ruhe(alpha, beta, ply);
    this.pfad[2 * ply] = this.br.h1;
    this.pfad[2 * ply + 1] = this.br.h2;
    this.knoten++;
    this.pv[ply] = [];
    const { br } = this;
    const t = tab!;
    const i = br.h1 & (TAB - 1);
    const hauptweg = beta - alpha > 1;
    let tabZug = 0;
    if (t.g[i] === generation && t.h[i] === br.h2) {
      tabZug = t.m[i];
      // Auf dem Hauptweg nicht abkürzen, sonst fehlt der Rest der Zugfolge für die Begründung.
      // Mattwerte hängen vom Abstand zur Wurzel ab und werden immer neu gerechnet.
      if (!hauptweg && t.t[i] === d && Math.abs(t.w[i]) < MATT_GRENZE) {
        const w = t.w[i];
        if (t.a[i] === GENAU || (t.a[i] === MIND && w >= beta) || (t.a[i] === HOECHST && w <= alpha)) return w;
      }
    }
    const alpha0 = alpha;
    let best = -Infinity;
    let bz = 0;
    const jetzt = d === 1 ? br.wertung(alpha, beta) + (this.stellung ? RAND : 0) : 0;
    // Wer aus dem Schach zieht, verbessert seine Stellung vielleicht um mehr als RAND
    const imSchach = this.stellung && d === 1 && br.schach();
    for (const m of this.ordne(br.zuege(false), tabZug, ply)) {
      const ruhig = !br.b[nach(m)] && !(m & EP) && !umw(m);
      if (!br.ziehe(m)) continue;
      let w: number;
      // Letzter Halbzug: Nach einem ruhigen Zug ohne Schach darf der Gegner einfach aufhören, mehr als jetzt wird es also nicht
      if (d === 1 && ruhig && jetzt <= alpha && !imSchach && !br.schach() && br.anteil() === 1 && !this.wiederholt(ply + 1)) w = jetzt;
      else if (best === -Infinity || !hauptweg) w = -this.suche(d - 1, -beta, -alpha, ply + 1);
      else {
        w = -this.suche(d - 1, -alpha - 1, -alpha, ply + 1);
        if (w > alpha && w < beta) w = -this.suche(d - 1, -beta, -alpha, ply + 1);
      }
      br.zurueck();
      if (w > best) {
        best = w;
        bz = m;
        if (w > alpha) { alpha = w; this.pv[ply] = [m, ...(this.pv[ply + 1] ?? [])]; }
      }
      if (best >= beta) {
        if (ruhig) {
          const k = (this.killer[ply] ??= new Int32Array(2));
          if (k[0] !== m) { k[1] = k[0]; k[0] = m; }
          this.verlauf[m & 0x3fff] += d * d;
        }
        break;
      }
    }
    if (best === -Infinity) return br.schach() ? -(MATT_WERT - ply) : 0;
    t.g[i] = generation; t.h[i] = br.h2; t.t[i] = d; t.m[i] = bz; t.w[i] = best;
    t.a[i] = best >= beta ? MIND : best > alpha0 ? GENAU : HOECHST;
    return best;
  }

  /** Schlagfolgen bis zur Ruhe; im Schach alle Abwehrzüge. Aufhören ist sonst immer erlaubt. */
  private ruhe(alpha: number, beta: number, ply: number): number {
    this.knoten++;
    this.pv[ply] = [];
    const { br } = this;
    const schach = br.schach();
    let best = -Infinity;
    let hoechster = this.stellung || br.anteil() < 1 ? MATT_WERT : br.mat * br.seite;
    if (!schach) {
      best = br.wertung(alpha, beta);
      if (br.anteil() === 1) hoechster = best + (this.stellung ? RAND : 0);
      if (best >= beta) return best;
      if (best > alpha) alpha = best;
    }
    for (const m of this.ordne(br.zuege(!schach), 0, ply)) {
      const hoechstens = hoechster + WERTE[m & EP ? B : Math.abs(br.b[nach(m)])] + (umw(m) ? WERTE[umw(m)] - WERTE[B] : 0);
      if (!br.ziehe(m)) continue;
      // Reicht der Schlag selbst nicht über alpha, hört der Gegner einfach auf (außer er steht im Schach)
      const w = hoechstens <= alpha && !br.schach() && br.anteil() === 1 ? hoechstens : -this.ruhe(-beta, -alpha, ply + 1);
      br.zurueck();
      if (w > best) {
        best = w;
        if (w > alpha) { alpha = w; this.pv[ply] = [m, ...(this.pv[ply + 1] ?? [])]; }
        if (best >= beta) return best;
      }
    }
    return best === -Infinity ? -(MATT_WERT - ply) : best;
  }
}

/** Zahl der Stellungen nach d Halbzügen – prüft den Zuggenerator gegen bekannte Werte */
export function zaehleStellungen(pos: Chess, d: number): number {
  const br = new Brett(pos);
  const z = (t: number): number => {
    if (!t) return 1;
    let n = 0;
    for (const m of br.zuege(false)) if (br.ziehe(m)) { n += z(t - 1); br.zurueck(); }
    return n;
  };
  return z(d);
}
