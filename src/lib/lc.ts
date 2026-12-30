// Bausteine des Partien-Checks wie im alten Programm (lichess_check.py): Messpunkte, Bewertungen,
// Eröffnungsgruppen, Zugfolgen-Suche, Zeitraum.
import { get, set } from './db';
import type { Color, GameEntry } from './games';

export const BEWERTUNG_NACH_ZUG = 10; // Messpunkt „nach Zug 10“ = Halbzug 20
export const GENAU_ZUEGE = 5; // „Nach dem Repertoire: Bewertung 5 Züge später“
export const NEUERUNG_MIN = 5; // Standard-Schwelle der Ranglisten
export const EROEFFNUNG_UNBEKANNT = 'Übrige';
export type Messpunkt = 'rep' | 'z10' | 'li';
export const MESSPUNKTE: Messpunkt[] = ['rep', 'z10', 'li'];

export function messPly(g: GameEntry, mp: Messpunkt): number {
  if (mp === 'rep') return g.check?.halbzuege ?? 0;
  if (mp === 'z10') return 2 * BEWERTUNG_NACH_ZUG;
  return g.mittel ?? 0;
}

export function plyCount(g: GameEntry): number {
  return g.moves.split(' ').filter(Boolean).length;
}

/** Bewertung in Bauern aus DEINER Sicht am Messpunkt: Lichess-Analyse hat Vorrang, sonst dein Stockfish. */
export function bewertung(g: GameEntry, mp: Messpunkt): { w: number; lokal: boolean } | null {
  const ply = messPly(g, mp);
  if (ply <= 0) return null;
  let cp: number | null = null;
  let lokal = false;
  const k = g.evals;
  if (k && ply <= k.length && k[ply - 1] !== null && k[ply - 1] !== undefined) cp = k[ply - 1]!;
  else if (g.evals_lokal?.[ply] !== undefined) {
    cp = g.evals_lokal[ply];
    lokal = true;
  }
  if (cp === null) return null;
  return { w: (g.farbe === 'white' ? cp : -cp) / 100, lokal };
}

/** Halbzug der Stellung GENAU_ZUEGE Züge nach dem Repertoire-Ende (bei kürzeren Partien: Schlussstellung). */
export function genauEndPly(g: GameEntry): number {
  const r = g.check?.halbzuege ?? 0;
  return Math.min(r + 2 * GENAU_ZUEGE, plyCount(g));
}

/** Lichess-Eröffnungsname ohne ECO, sonst „Übrige“. */
export function eroeffnungName(g: GameEntry): string {
  const n = (g.opening ?? '').replace(/^[A-E]\d\d\s+/, '').trim();
  return n || EROEFFNUNG_UNBEKANNT;
}

/** „Familie: Variante, Untervariante“ → alle Stufen von der Familie bis zum vollen Namen */
function eroeffnungsStufen(name: string): string[] {
  const i = name.indexOf(':');
  const fam = (i >= 0 ? name.slice(0, i) : name).trim();
  const teile = i >= 0 ? name.slice(i + 1).split(',').map((x) => x.trim()) : [];
  return [fam, ...teile.map((_, j) => fam + ': ' + teile.slice(0, j + 1).join(', '))];
}
/** Liegt die Eröffnung `name` unter `ueber`? */
export const eroeffnungUnter = (name: string, ueber: string) => name.startsWith(ueber + ':') || name.startsWith(ueber + ',');

/** Jede Eröffnung je Farbe mit ALLEN ihren Partien, auch denen der Untervarianten (Leon 25.12.); die Gruppen überschneiden
 *  sich also. Hat eine Eröffnung genau die Partien einer Untervariante, bleibt nur die genauere. */
export function eroeffnungenMitUnter(games: GameEntry[], mindest: number): { farbe: Color; name: string; games: GameEntry[] }[] {
  const je = new Map<string, { farbe: Color; name: string; games: GameEntry[] }>();
  for (const g of games) {
    const voll = eroeffnungName(g);
    if (voll === EROEFFNUNG_UNBEKANNT || voll === '?') continue;
    for (const name of eroeffnungsStufen(voll)) {
      const k = `${g.farbe}|${name}`;
      const gr = je.get(k);
      if (gr) gr.games.push(g);
      else je.set(k, { farbe: g.farbe, name, games: [g] });
    }
  }
  const l = [...je.values()].filter((x) => x.games.length >= mindest);
  return l.filter((x) => !l.some((y) => y.farbe === x.farbe && y.games.length === x.games.length && eroeffnungUnter(y.name, x.name)));
}

/** Jede Partie genau einmal der tiefsten Stufe ihres Eröffnungsnamens („Familie: Variante, Untervariante“)
 *  zuordnen, die je Farbe mindestens `mindest` Partien hat. Seltene Äste fallen auf die Elternvariante zurück;
 *  hat diese auch tiefere eigene Gruppen, heißt sie „… (übrige)“. */
export function eroeffnungenZuordnen(games: GameEntry[], mindest = 10): Map<string, { farbe: Color; name: string; games: GameEntry[] }> {
  const out = new Map<string, { farbe: Color; name: string; games: GameEntry[] }>();
  for (const farbe of ['white', 'black'] as Color[]) {
    const liste: [string[], GameEntry][] = [];
    for (const g of games) {
      if (g.farbe !== farbe) continue;
      liste.push([eroeffnungsStufen(eroeffnungName(g)), g]);
    }
    const zahl = new Map<string, number>();
    for (const [st] of liste) for (const s of st) zahl.set(s, (zahl.get(s) ?? 0) + 1);
    const gruppen = new Map<string, GameEntry[]>();
    for (const [st, g] of liste) {
      let ziel = st[0];
      for (const s of st) if ((zahl.get(s) ?? 0) >= mindest) ziel = s;
      let l = gruppen.get(ziel);
      if (!l) gruppen.set(ziel, (l = []));
      l.push(g);
    }
    for (const [name, gl] of gruppen) {
      const tiefer = [...gruppen.keys()].some((x) => eroeffnungUnter(x, name));
      const n = name + (tiefer ? ' (übrige)' : '');
      out.set(`${farbe}|${n}`, { farbe, name: n, games: gl });
    }
  }
  return out;
}

/** Die ersten n Halbzüge als „e4 c5 Nf3 …“ ohne x, +, #, !, ?, = – für die Zugfolgen-Suche. */
export function zugKette(g: GameEntry, n = 30): string[] {
  return g.moves
    .split(' ')
    .filter(Boolean)
    .slice(0, n)
    .map((t) => t.replace(/[x+#!?=]/g, '').replace(/0/g, 'O'));
}

/** Eingabe der Zugfolgen-Suche normalisieren (Zugnummern weg, deutsche Figurenbuchstaben). */
export function zfNorm(v: string): string[] {
  const m: Record<string, string> = { S: 'N', L: 'B', T: 'R', D: 'Q' };
  return v
    .replace(/[0-9]+[.]+/g, ' ')
    .trim()
    .split(/ +/)
    .filter(Boolean)
    .map((t) => {
      t = t.replace(/[x+#!?=]/g, '').replace(/0/g, 'O');
      if (m[t[0]]) t = m[t[0]] + t.slice(1);
      if (t.length > 2 && m[t[t.length - 1]]) t = t.slice(0, -1) + m[t[t.length - 1]];
      return t;
    });
}

export function zfMatch(kette: string[], t: string[]): boolean {
  return t.every((x, i) => (i < t.length - 1 ? kette[i] === x : (kette[i] ?? '').startsWith(x)));
}

// ------------------------------------------------------------------ Einstellungen des Reiters

export interface LcSettings {
  /** gewählte Repertoire-Dateien (Pfade); leer = alle */
  repertoires: string[];
  /** Zeitraum der Statistiken als „JJJJ-MM“, leer = ohne Grenze */
  von: string;
  bis: string;
  /** Schwelle der Ranglisten und der roten Zähler */
  schwelle: number;
  bewEinheit: 'gewinn' | 'cp';
  bewMass: 'mittel' | 'median';
  ohneStockfish: boolean;
  bewertungenNeu: boolean;
  offline: boolean;
  /** Konten-Filter der Partien-Berichte (Schlüssel „li:name“/„cc:name“), leer = alle */
  konten?: string[];
  /** Filter nach Gegner-Rating (Openingtree, Leon 13.12.); 0 = ohne Grenze */
  ratingVon?: number;
  ratingBis?: number;
}

export const lcDefaults = (): LcSettings => ({
  repertoires: [],
  von: '',
  bis: '',
  schwelle: NEUERUNG_MIN,
  bewEinheit: 'gewinn',
  bewMass: 'mittel',
  ohneStockfish: false,
  bewertungenNeu: false,
  offline: false,
});

export async function loadLc(): Promise<LcSettings> {
  return { ...lcDefaults(), ...((await get<Partial<LcSettings>>('lc-settings')) ?? {}) };
}
export async function saveLc(s: LcSettings) {
  await set('lc-settings', { ...s, repertoires: [...s.repertoires] });
}

/** Liegt die Partie im Statistik-Zeitraum (von/bis als „JJJJ-MM“, Monate einschließlich)? */
/** Konten-Filter (Partien › Konten ▾): gesetzt von gamesRun, damit alle Berichte ihn über imZeitraum beachten */
export const kontoFilter: { an: Set<string>; erste: Record<string, string>; ratingVon: number; ratingBis: number } = { an: new Set(), erste: {}, ratingVon: 0, ratingBis: 0 };
/** Gegner-Rating im gewählten Bereich? Partien ohne Rating fallen bei aktivem Filter heraus. */
export function imRating(g: GameEntry): boolean {
  const { ratingVon: v, ratingBis: b } = kontoFilter;
  if (!v && !b) return true;
  const r = g.gegnerElo;
  if (!r) return false;
  return (!v || r >= v) && (!b || r <= b);
}
export const kontoVon = (g: GameEntry) => g.konto ?? kontoFilter.erste[g.plattform] ?? (g.plattform === 'chesscom' ? 'cc:' : 'li:');
export function imZeitraum(g: GameEntry, von: string, bis: string): boolean {
  if (kontoFilter.an.size && !kontoFilter.an.has(kontoVon(g))) return false;
  if (!imRating(g)) return false;
  if (!g.zeit_ms && g.plattform === 'eigen') return false; // ohne Datum: nur in der Datenbank, sonst stünde sie im Jahr 1970
  if (!von && !bis) return true;
  const d = new Date(g.zeit_ms);
  const m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  return (!von || m >= von) && (!bis || m <= bis);
}

export function monatText(m: string, lang = 'de'): string {
  if (!m) return '';
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString(lang, { month: 'short', year: 'numeric' });
}

// ------------------------------------------------------------------ Bewertung (Reiter Bewertung, Eröffnungen)

export const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const ZEITFORMATE: [string, string][] = [
  ['ultrabullet', 'UltraBullet'],
  ['bullet', 'Bullet'],
  ['blitz', 'Blitz'],
  ['rapid', 'Rapid'],
  ['classical', 'Classical'],
  ['correspondence', 'Fernschach'],
];
export function zeitformat(g: GameEntry): string {
  const t = (g.tempo ?? '').toLowerCase();
  for (const [k, n] of ZEITFORMATE) if (t.includes(k)) return n;
  return 'Sonstige';
}

/** Gewinnchance in % (Lichess-Formel) aus Centipawns */
export const gewinnchance = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

export function mitte(werte: number[], mass: 'mittel' | 'median'): number | null {
  if (!werte.length) return null;
  if (mass === 'median') {
    const w = [...werte].sort((a, b) => a - b);
    const m = w.length >> 1;
    return w.length % 2 ? w[m] : (w[m - 1] + w[m]) / 2;
  }
  return werte.reduce((a, b) => a + b, 0) / werte.length;
}

/** Bewertung (Bauern, deine Sicht) in der gewählten Einheit: Bauern oder Gewinnchance über/unter 50 % */
export const einheitWert = (bauern: number, einheit: 'gewinn' | 'cp') => (einheit === 'cp' ? bauern : gewinnchance(bauern * 100) - 50);
export const einheitText = (w: number, einheit: 'gewinn' | 'cp', stellen = 2) =>
  einheit === 'cp' ? (w >= 0 ? '+' : '') + fx(w, stellen) : (w >= 0 ? '+' : '') + fx(w, 1) + ' %';

/** Wie Pythons f"{v:.{d}f}": genau auf der Hälfte zur geraden Ziffer runden (JS toFixed rundet auf). */
export function fx(v: number, d: number): string {
  const s = Math.abs(v).toFixed(d + 25);
  const dot = s.indexOf('.');
  const head = s.slice(0, d ? dot + d + 1 : dot);
  const tail = s.slice(dot + d + 1);
  if (/^50*$/.test(tail) && +head[head.length - 1] % 2 === 0) return (v < 0 ? '-' : '') + head;
  return v.toFixed(d);
}

/** Wie hat sich die Stellung in den GENAU_ZUEGE Zügen nach dem Repertoire-Ende für dich verändert? */
export function genauigkeitNachRep(g: GameEntry): { delta: number; deltaCp: number } | null {
  const c = g.check;
  if (!c || c.status === 'nicht_im_rep') return null;
  const r = c.halbzuege;
  const ende = genauEndPly(g);
  if (ende <= r) return null;
  const cpAt = (ply: number): number | null => {
    if (ply === 0) return 15;
    const k = g.evals;
    if (k && ply <= k.length && k[ply - 1] !== null && k[ply - 1] !== undefined) return k[ply - 1]!;
    return g.evals_lokal?.[ply] ?? null;
  };
  let c0 = cpAt(r);
  let c1 = cpAt(ende);
  if (c0 === null || c1 === null) return null;
  const vz = g.farbe === 'white' ? 1 : -1;
  c0 = Math.max(-1000, Math.min(1000, c0));
  c1 = Math.max(-1000, Math.min(1000, c1));
  return { delta: (gewinnchance(c1) - gewinnchance(c0)) * vz, deltaCp: (vz * (c1 - c0)) / 100 };
}

/** Skala der Balken-/Liniengrafiken wie im alten Programm */
export function maxAbs(werte: number[], einheit: 'gewinn' | 'cp', cpMin = 1): number {
  if (!werte.length) return einheit === 'cp' ? cpMin : 5;
  const m = Math.max(...werte.map(Math.abs));
  return einheit === 'cp' ? Math.max(cpMin, Math.min(10, Math.ceil(m * 2) / 2)) : Math.max(5, Math.min(50, Math.ceil(m / 5) * 5));
}

/** Partien mit Ergebnis des Abgleichs (für die Statistiken), nach Monat gruppiert */
export function monate(games: GameEntry[]): [string, GameEntry[]][] {
  const m = new Map<string, GameEntry[]>();
  for (const g of games) {
    if (!g.zeit_ms) continue;
    const d = new Date(g.zeit_ms);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    let l = m.get(k);
    if (!l) m.set(k, (l = []));
    l.push(g);
  }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
export function monatKurz(k: string, en: boolean, langesJahr = false): string {
  const [y, mo] = k.split('-');
  return `${(en ? MONTHS_EN : MONATE)[+mo - 1]} ${langesJahr ? y : y.slice(2)}`;
}

// ------------------------------------------------------------------ Spielvolumen (spielvolumen_abschnitt im alten Programm)

const TEMPI: [string, string][] = [
  ['ultrabullet', 'UltraBullet'],
  ['bullet', 'Bullet'],
  ['blitz', 'Blitz'],
  ['rapid', 'Rapid'],
  ['classical', 'Classical'],
  ['correspondence', 'Correspondence'],
];
export const TEMPO_REIHE: Record<string, number> = { UltraBullet: -1, Bullet: 0, Blitz: 1, Rapid: 2, Classical: 3, Correspondence: 4 };

/** Tempo, wie die Plattform die Partie benannt hat; sonst aus der Bedenkzeit (Grundzeit + 40 × Inkrement) */
export function tempoVon(g: GameEntry): string {
  const t = (g.tempo ?? '').toLowerCase();
  for (const [k, n] of TEMPI) if (t.includes(k)) return n;
  const m = /^(\d+)\+(\d+)$/.exec(g.tc ?? '');
  if (m) {
    const d = +m[1] + 40 * +m[2];
    return d < 30 ? 'UltraBullet' : d < 180 ? 'Bullet' : d < 480 ? 'Blitz' : d < 1500 ? 'Rapid' : 'Classical';
  }
  return g.tc === '-' ? 'Correspondence' : '?';
}

/** [Sekunden, geschätzt?]: echte Dauer von Lichess, sonst je Seite Grundzeit + Züge × Inkrement, davon 70 % */
export function partieDauer(g: GameEntry): [number | null, boolean] {
  if (g.dauer !== undefined) return [g.dauer, false];
  const m = /^(\d+)\+(\d+)$/.exec(g.tc ?? '-');
  if (!m) return [null, true];
  const zuege = Math.max(1, Math.floor(plyCount(g) / 2));
  return [2 * (+m[1] + zuege * +m[2]) * 0.7, true];
}

/** Die letzten n Kalenderwochen (älteste zuerst, die letzte ist die laufende): Beginn und Beschriftung „TT.MM.“ */
export function wochenFenster(n: number, start: 'montag' | 'sonntag' = 'montag', heute = new Date()): { ts: number; label: string }[] {
  const wd = (heute.getDay() + 6) % 7; // Montag = 0 wie Pythons weekday()
  const versatz = start === 'sonntag' ? (wd + 1) % 7 : wd;
  const out: { ts: number; label: string }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() - versatz - 7 * i);
    out.push({ ts: d.getTime(), label: `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.` });
  }
  return out;
}

/** Wochen des gewählten Zeitraums (von/bis als „JJJJ-MM“), höchstens die letzten 52 davon; ohne Zeitraum die letzten 52 */
export function wochenImZeitraum(von: string, bis: string, start: 'montag' | 'sonntag' = 'montag', jetzt = new Date(), max = 52): { ts: number; label: string }[] {
  const [bj, bm] = bis.split('-').map(Number);
  const ende = bis && new Date(bj, bm, 0) < jetzt ? new Date(bj, bm, 0) : jetzt;
  const alle = wochenFenster(max, start, ende);
  if (!von) return alle;
  const [vj, vm] = von.split('-').map(Number);
  const ab = new Date(vj, vm - 1, 1).getTime();
  // die Woche, in der der Zeitraum beginnt, gehört dazu
  const i = alle.filter((w) => w.ts <= ab).length - 1;
  return i > 0 ? alle.slice(i) : alle;
}

/** Tausenderpunkt wie tsd_() im alten Programm */
export const tsd = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Startseite „Stärkste/Schwächste Eröffnungen“ (eroeffnungen_bewertung_ranking): Bewertung am Ende des Repertoires
 *  je Eröffnung (Gruppen aus allen Partien, gezählt nur Partien ab abMs), gezeigt ab 5 bewerteten Partien.
 *  Rangwert = (Kennzahl·n + k·Schnitt der Farbe) / (n + k). Sortiert absteigend nach Rangwert. */
export function eroeffnungenRanking(
  games: GameEntry[],
  einheit: 'gewinn' | 'cp',
  mass: 'mittel' | 'median',
  abMs: number,
  mindest = 10,
  k = 10,
): { farbe: Color; name: string; n: number; anzeige: number; wert: number }[] {
  const gruppen: { farbe: Color; name: string; w: number[] }[] = [];
  for (const gr of eroeffnungenZuordnen(games, mindest).values()) {
    if (gr.name === EROEFFNUNG_UNBEKANNT || gr.name === '?') continue;
    const w: number[] = [];
    for (const g of gr.games) {
      if ((g.zeit_ms || 0) < abMs) continue;
      const b = bewertung(g, 'rep');
      if (b) w.push(einheitWert(b.w, einheit));
    }
    if (w.length >= 5) gruppen.push({ farbe: gr.farbe, name: gr.name, w });
  }
  const out = gruppen.map((gr) => {
    const alle = gruppen.filter((x) => x.farbe === gr.farbe).flatMap((x) => x.w);
    const schnitt = mitte(alle, mass)!;
    const anzeige = mitte(gr.w, mass)!;
    return { farbe: gr.farbe, name: gr.name, n: gr.w.length, anzeige, wert: (anzeige * gr.w.length + k * schnitt) / (gr.w.length + k) };
  });
  return out.sort((a, b) => b.wert - a.wert);
}
