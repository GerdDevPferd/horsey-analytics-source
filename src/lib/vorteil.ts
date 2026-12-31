// Trainer › Vorteil verwerten (Leon 25.12.): Stellungen aus eigenen Partien, in denen du klar besser standest und nicht
// gewonnen hast. Du spielst sie gegen einen Gegner zu Ende, der sich menschlich wehrt (lib/gegner.ts).
// Anders als bei Taktik und Endspielen geht es um den Weg: Die Aufgabe beginnt am Anfang der Phase, in der der Vorteil
// schon in der Hand war, nicht erst beim Fehler. Ein einzelner verpasster Schlag ist Taktik und kommt hier nicht vor.
import { Chess, type Position } from 'chessops/chess';
import { fromFen } from './stellung';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import type { Color } from 'chessops/types';
import type { GameEntry } from './games';
import type { Ev } from './endgames';
import { epd, istEndspiel, sicherGewonnen } from './endgames';
import { vermerke } from './endspielSchule';
import type { GegnerZug } from './gegner';
import { aendern, get, set } from './db';

/** ab hier stehst du klar besser */
export const KLAR = 200;
/** darunter ist der Vorteil weg */
export const WEG = 100;
/** eine Aufgabe soll noch Arbeit machen: höchstens so gut darf sie anfangen */
export const ZU_LEICHT = 900;
/** so viele eigene Züge lang muss der Vorteil gehalten haben */
export const MIN_ZUEGE = 3;
/** höchstens so viele eigene Züge vor dem Ende der Phase geht es los */
export const MAX_VORLAUF = 15;
/** Der Gegner gibt auf, wenn er bei so vielen eigenen Zügen hintereinander verloren steht … */
export const AUFGEBEN_ZUEGE = 3;
/** … und zwar so klar */
export const AUFGEBEN_CP = 900;

export interface Aufgabe {
  id: string;
  partie: string;
  link: string;
  plattform: GameEntry['plattform'];
  gegner: string;
  gegnerElo?: number;
  eigeneElo?: number;
  zeit: number;
  tempo: string;
  ergebnis: string;
  punkte: number;
  farbe: Color;
  fen: string;
  halbzug: number;
  cp: number;
  phase: 'mittelspiel' | 'endspiel';
  /** der eigene Zug, nach dem der Vorteil weg war; fehlt, wenn er bis zum Schluss hielt */
  fehler?: { halbzug: number; san: string; vorher: number; nachher: number };
  // Lernstand wie in der Endspielschule
  sterne?: number;
  versuche?: number;
  geschafft?: number;
  zuletzt?: number;
  box?: number;
  faellig?: number;
}
export interface VorteilDaten {
  /** geprüfte Partien */
  partien: Record<string, number>;
  aufgaben: Record<string, Aufgabe>;
  geloescht: string[];
  zeit?: number;
}

export async function laden(): Promise<VorteilDaten> {
  return voll(await get<VorteilDaten>('vorteil'));
}
const voll = (d: VorteilDaten = {} as VorteilDaten): VorteilDaten => {
  const geloescht = d.geloescht ?? [];
  // auf einem anderen Gerät Gelöschtes kommt beim Abgleich nicht zurück
  const aufgaben = Object.fromEntries(Object.entries(d.aufgaben ?? {}).filter(([id]) => !geloescht.includes(id)));
  return { ...d, partien: { ...d.partien }, aufgaben, geloescht };
};
/** Ändert den gespeicherten Stand in einem Zug (nicht eine Kopie von vorhin) und gibt ihn zurück */
export async function vorteilAendern(f: (d: VorteilDaten) => VorteilDaten | void): Promise<VorteilDaten> {
  let d!: VorteilDaten;
  await aendern<VorteilDaten>('vorteil', (alt) => {
    d = voll(alt);
    d = f(d) ?? d;
    return d;
  });
  return d;
}

export const fenVon = (p: Position) => makeFen(p.toSetup());

// ------------------------------------------------------------------ Suche

/** eigene Stellung vor einem eigenen Zug, Bewertung aus eigener Sicht */
export interface Punkt {
  ply: number;
  cp: number;
}
/** letzte Phase mit klarem Vorteil: wo die Aufgabe beginnt und wo der Vorteil verloren ging */
export function phaseFinden(kurve: Punkt[]): { start: Punkt; letzter: Punkt; danach: Punkt | null } | null {
  for (let bis = kurve.length; bis > 0; ) {
    // Ende der Phase: letzter Punkt, an dem der Vorteil noch da war
    let e = bis - 1;
    while (e >= 0 && kurve[e].cp < WEG) e--;
    if (e < 0) return null;
    let a = e;
    while (a > 0 && kurve[a - 1].cp >= WEG) a--;
    while (a <= e && kurve[a].cp < KLAR) a++;
    if (e - a + 1 >= MIN_ZUEGE) {
      // einen Zug später beginnen: der Vorteil soll schon in der Hand sein, nicht erst ein Schlag zu finden
      for (let i = Math.max(a + 1, e - MAX_VORLAUF + 1); i < e; i++)
        if (kurve[i].cp >= KLAR && kurve[i].cp < ZU_LEICHT) return { start: kurve[i], letzter: kurve[e], danach: kurve[e + 1] ?? null };
    }
    bis = Math.min(a, e);
  }
  return null;
}

/** eigene Punkte der Partie: 1 Sieg, 0,5 Remis, 0 Niederlage, null ohne Ergebnis */
export function punkteVon(e: GameEntry): number | null {
  const p = ({ '1-0': 1, '0-1': 0, '1/2-1/2': 0.5 } as Record<string, number>)[e.ergebnis];
  return p === undefined ? null : e.farbe === 'white' ? p : 1 - p;
}
const analysiert = (e: GameEntry) => !!e.evals && e.evals.length >= e.moves.split(' ').filter(Boolean).length - 1;

/** noch nicht geprüfte, nicht gewonnene Partien, neueste zuerst */
export function offene(partien: GameEntry[], d: VorteilDaten): { mit: GameEntry[]; ohne: GameEntry[] } {
  const l = partien.filter((e) => e.id && !(e.id in d.partien) && e.moves && (punkteVon(e) ?? 1) < 1).sort((a, b) => (b.zeit_ms || 0) - (a.zeit_ms || 0));
  return { mit: l.filter(analysiert), ohne: l.filter((e) => !analysiert(e)) };
}

/** Bewertungen vor jedem eigenen Zug aus der Lichess-Analyse */
export function kurveAus(e: GameEntry): Punkt[] {
  const s = e.farbe === 'white' ? 1 : -1;
  const n = e.moves.split(' ').filter(Boolean).length;
  const vor = [20, ...(e.evals ?? [])];
  const out: Punkt[] = [];
  for (let ply = e.farbe === 'white' ? 0 : 1; ply < n; ply += 2) if (vor[ply] != null) out.push({ ply, cp: vor[ply]! * s });
  return out;
}

/** Aufgabe aus einer Partie, null wenn sie keine hergibt */
export function aufgabeAus(e: GameEntry, kurve: Punkt[]): Aufgabe | null {
  const ph = phaseFinden(kurve);
  const punkte = punkteVon(e);
  if (!ph || punkte === null) return null;
  const p = Chess.default();
  let fen = '';
  let phase: Aufgabe['phase'] = 'mittelspiel';
  let fehler: Aufgabe['fehler'];
  const sans = e.moves.split(' ').filter(Boolean);
  for (let ply = 0; ply <= ph.letzter.ply; ply++) {
    if (ply === ph.start.ply) {
      fen = fenVon(p);
      if (istEndspiel(p)) phase = 'endspiel';
    }
    const m = sans[ply] ? parseSan(p, sans[ply]) : undefined;
    if (!m) return null;
    if (ply === ph.letzter.ply && ph.danach) fehler = { halbzug: ply, san: makeSan(p, m), vorher: ph.letzter.cp, nachher: ph.danach.cp };
    p.play(m);
  }
  return {
    id: `${e.id}:${ph.start.ply}`,
    partie: e.id,
    link: e.link ?? '',
    plattform: e.plattform,
    gegner: e.gegner ?? '',
    gegnerElo: e.gegnerElo,
    eigeneElo: e.eigeneElo,
    zeit: e.zeit_ms || 0,
    tempo: e.tempo ?? '',
    ergebnis: e.ergebnis,
    punkte,
    farbe: e.farbe,
    fen,
    halbzug: ph.start.ply,
    cp: ph.start.cp,
    phase,
    fehler,
  };
}

function eintragen(d: VorteilDaten, e: GameEntry, a: Aufgabe | null): boolean {
  d.partien[e.id] = Math.floor(Date.now() / 1000);
  if (!a || d.geloescht.includes(a.id)) return false;
  d.aufgaben[a.id] = a;
  return true;
}

/** Partien mit Lichess-Analyse: ohne Stockfish, geht sofort. Ändert d, gibt die Zahl neuer Aufgaben zurück. */
export function ausAnalysen(partien: GameEntry[], d: VorteilDaten): number {
  let neu = 0;
  for (const e of offene(partien, d).mit) if (eintragen(d, e, aufgabeAus(e, kurveAus(e)))) neu++;
  return neu;
}

export interface SuchDeps {
  ev: Ev;
  aborted: () => boolean;
  progress: (x: { i: number; n: number; neu: number }) => void;
  save: (d: VorteilDaten) => Promise<void>;
}
/** Übrige Partien: Stockfish bewertet jede eigene Stellung kurz. */
export async function suchen(partien: GameEntry[], d: VorteilDaten, deps: SuchDeps): Promise<number> {
  let neu = ausAnalysen(partien, d);
  const liste = offene(partien, d).ohne;
  for (let i = 0; i < liste.length && !deps.aborted(); i++) {
    const e = liste[i];
    deps.progress({ i: i + 1, n: liste.length, neu });
    const p = Chess.default();
    const kurve: Punkt[] = [];
    for (const [ply, san] of e.moves.split(' ').filter(Boolean).entries()) {
      if (deps.aborted()) break;
      if (p.turn === e.farbe) {
        const { cp } = await deps.ev(fenVon(p), 150, undefined, 1, 14, true);
        kurve.push({ ply, cp: e.farbe === 'white' ? cp : -cp });
      }
      const m = parseSan(p, san);
      if (!m) break;
      p.play(m);
    }
    if (deps.aborted()) break;
    if (eintragen(d, e, aufgabeAus(e, kurve))) neu++;
    if (i % 10 === 9) await deps.save(d);
  }
  return neu;
}

const LERNSTAND = ['sterne', 'versuche', 'geschafft', 'zuletzt', 'box', 'faellig'] as const;
/** Während der Suche kann geübt oder gelöscht worden sein: das behält den Vorrang. */
export function zusammenfuehren(d: VorteilDaten, gespeichert: VorteilDaten) {
  d.geloescht = [...new Set([...d.geloescht, ...gespeichert.geloescht])];
  for (const id of d.geloescht) delete d.aufgaben[id];
  for (const a of Object.values(gespeichert.aufgaben)) {
    if (d.geloescht.includes(a.id)) continue;
    const hier = (d.aufgaben[a.id] ??= a);
    if ((a.zuletzt ?? 0) >= (hier.zuletzt ?? 0)) for (const k of LERNSTAND) if (a[k] !== undefined) hier[k] = a[k];
  }
}

// ------------------------------------------------------------------ Reihenfolge

/** Fällige zuerst (am längsten fällige vorn), dann neue (jüngste Partie zuerst), dann der Rest nach Fälligkeit */
export function reihenfolge(l: Aufgabe[], jetzt = Date.now()): Aufgabe[] {
  const rang = (a: Aufgabe) => (!a.versuche ? 1 : (a.faellig ?? 0) <= jetzt ? 0 : 2);
  return [...l].sort((a, b) => rang(a) - rang(b) || (rang(a) === 1 ? b.zeit - a.zeit : (a.faellig ?? 0) - (b.faellig ?? 0)));
}

// ------------------------------------------------------------------ Partie

export interface Lauf {
  aufgabe: string;
  start: string;
  zuege: string[];
  ich: Color;
  hilfen: number;
  zurueck: number;
  ende: '' | 'gewonnen' | 'remis' | 'verloren';
  grund: string;
  /** Stand aus deiner Sicht, nach deinen Zügen gemessen: Zahl der Züge → Centipawns (0 = Anfangsstellung) */
  stand: Record<number, number>;
  /** Bewertung nach dem letzten Zug des Gegners, aus seiner Sicht; fehlt nach dem Zurücknehmen und in Tablebase-Stellungen */
  gegnerStand?: number;
}
/** Stand, wenn die Tablebase „verloren für dich“ sagt */
export const TB_CP = 1000;
/** Stand aus deiner Sicht aus der Antwort des Gegners. Ist es laut Tablebase gewonnen, zählt Stockfishs Wert nur für die
 *  Frage, ob der Gegner aufgibt: Ein knapp gewonnenes Bauernendspiel soll man zu Ende spielen. */
export function standAus(z: Pick<GegnerZug, 'tb' | 'cp'>): number {
  if (z.tb === 'gewinn') return -TB_CP;
  if (z.tb === 'remis') return 0;
  const cp = -(z.cp ?? 0);
  return z.tb === 'verlust' ? Math.max(KLAR, cp) : cp;
}
export const neuerLauf = (a: Aufgabe): Lauf => ({ aufgabe: a.id, start: a.fen, zuege: [], ich: a.farbe, hilfen: 0, zurueck: 0, ende: '', grund: '', stand: {}, gegnerStand: -a.cp });

export function brett(l: Lauf): { pos: Position; hist: string[]; sans: string[] } {
  const pos = fromFen(l.start);
  const hist = [epd(pos)];
  const sans: string[] = [];
  for (const u of l.zuege) {
    const m = parseUci(u)!;
    sans.push(makeSan(pos, m));
    pos.play(m);
    hist.push(epd(pos));
  }
  return { pos, hist, sans };
}

/** Uhr (Leon 25.12.): [Minuten, Sekunden je Zug], nur für dich; „“ = ohne */
export const UHREN = ['', '1+2', '3+2', '5+3'];
export function uhrAus(wahl: string): { start: number; plus: number } | null {
  const [m, s] = wahl.split('+').map(Number);
  return m > 0 ? { start: m * 60000, plus: (s || 0) * 1000 } : null;
}
/** Zeit abgelaufen: verloren, gegen den König allein remis */
export function zeitAus(l: Lauf): Pick<Lauf, 'ende' | 'grund'> {
  const er = brett(l).pos.board[l.ich === 'white' ? 'black' : 'white'];
  return { ende: er.size() === 1 ? 'remis' : 'verloren', grund: 'zeit' };
}

/** Ende nach den Regeln (dreifache Wiederholung und 50 Züge sofort), danach: Gegner gibt auf */
export function pruefeEnde(l: Lauf, gibtAuf: boolean): Pick<Lauf, 'ende' | 'grund'> {
  const { pos, hist } = brett(l);
  if (pos.isCheckmate()) return { ende: pos.turn === l.ich ? 'verloren' : 'gewonnen', grund: 'matt' };
  if (pos.isStalemate()) return { ende: 'remis', grund: 'patt' };
  if (pos.isInsufficientMaterial()) return { ende: 'remis', grund: 'material' };
  if (hist.filter((x) => x === hist[hist.length - 1]).length >= 3) return { ende: 'remis', grund: 'wiederholung' };
  if (pos.halfmoves >= 100) return { ende: 'remis', grund: '50' };
  if (gibtAuf) {
    if (l.zuege.length && sicherGewonnen(pos, hist, l.ich === 'white' ? 'w' : 'b')) return { ende: 'gewonnen', grund: 'koenig_allein' };
    const letzte = Object.keys(l.stand).map(Number).filter((k) => k > 0).sort((a, b) => b - a).slice(0, AUFGEBEN_ZUEGE);
    if (letzte.length === AUFGEBEN_ZUEGE && letzte.every((k) => l.stand[k] >= AUFGEBEN_CP)) return { ende: 'gewonnen', grund: 'gegner_auf' };
  }
  return { ende: '', grund: '' };
}

/** Der eigene Zug, nach dem der Vorteil zuletzt verloren ging (Index in zuege), null solange er da ist */
export function verschenkt(l: Lauf): number | null {
  const k = Object.keys(l.stand).map(Number).sort((a, b) => a - b);
  if (!k.length || l.stand[k[k.length - 1]] >= WEG) return null;
  let i = k.length - 1;
  while (i > 0 && l.stand[k[i - 1]] < WEG) i--;
  // stand es bei genauerem Hinsehen schon am Anfang nicht klar besser, war es kein Zug von dir
  return k[i] === 0 ? null : k[i] - 1;
}

/** zurück vor den eigenen Zug mit diesem Index */
export function zurueckVor(l: Lauf, index: number): Lauf {
  const stand = Object.fromEntries(Object.entries(l.stand).filter(([k]) => Number(k) <= index));
  return { ...l, zuege: l.zuege.slice(0, index), stand, ende: '', grund: '', zurueck: l.zurueck + 1, gegnerStand: undefined };
}
/** Index des letzten eigenen Zugs, −1 wenn noch keiner gespielt ist */
export function letzterEigener(l: Lauf): number {
  const n = l.zuege.length;
  if (!n) return -1;
  return (fromFen(l.start).turn === l.ich) === (n % 2 === 1) ? n - 1 : n - 2;
}

/** ohne Hilfe gewonnen = 3, je Hinweis oder Rücknahme einer weniger */
export const sterne = (l: Lauf) => (l.ende === 'gewonnen' ? Math.max(1, 3 - l.hilfen - l.zurueck) : 0);

/** Ergebnis vermerken: Abstände bis zur Wiederholung wie in der Endspielschule */
export function abschluss(d: VorteilDaten, l: Lauf): VorteilDaten {
  const a = d.aufgaben[l.aufgabe];
  if (!a || !l.ende) return d;
  const alt = { sterne: a.sterne ?? 0, versuche: a.versuche ?? 0, geschafft: a.geschafft ?? 0, zuletzt: a.zuletzt ?? 0, box: a.box, faellig: a.faellig };
  const neu = vermerke({ [a.id]: alt }, a.id, l.ende === 'gewonnen', sterne(l))[a.id];
  return { ...d, aufgaben: { ...d.aufgaben, [a.id]: { ...a, ...neu } } };
}

/** Maia-Stärke: „wie in der Partie“ nimmt das Rating des Gegners, auf den Bereich begrenzt, in dem Maia gelernt hat */
export const MAIA_VON = 800;
export const MAIA_BIS = 2400;
export const maiaElo = (a: Aufgabe, wahl: number) => wahl || Math.max(MAIA_VON, Math.min(MAIA_BIS, Math.round((a.gegnerElo || 1500) / 100) * 100));

