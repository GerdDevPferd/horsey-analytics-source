// Fertige Bewertungen von Lichess (Leon 29.12., Idee aus ChessRat): Viele Eröffnungsstellungen hat dort schon jemand tief
// durchgerechnet. Die App fragt zuerst danach; Stockfish rechnet nur, wenn nichts Brauchbares da ist.
// Gewartet wird nie: Ist Lichess zu langsam, ausgelastet oder nicht erreichbar, rechnet das Gerät selbst.
import { Chess, normalizeMove } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeUci, parseUci } from 'chessops/util';
import { istBeispiel } from './beispiel';
import { get, set } from './db';
import { toCp, type EngineLine, type EvalResult } from './engine';
import * as TK from './lichessTakt';
import { log } from './log.svelte';
import { opt } from './options.svelte';

/** so viele Linien fragt die App immer an, damit eine Antwort für alle Stellen reicht */
export const LINIEN = 5;
/** ab dieser Tiefe ersetzt eine fertige Bewertung eine eigene Rechnung von Sekunden */
export const MIN_TIEFE = 22;
/** später in der Partie ist kaum noch etwas da */
const BIS_ZUG = 20;
const TREFFER_TAGE = 180;
const FEHLT_TAGE = 14;
/** so lange wartet eine Berechnung höchstens auf Lichess (ms) */
const FRIST = 1500;
const LS_TAKT = 'lichess-cloud-takt';
/** gemessen am 29.12.: 90 Abfragen in 21 s nacheinander gingen ohne Bremse durch */
const GRENZE = 90;

interface Pv {
  moves: string;
  cp?: number;
  mate?: number;
}
/** gespeichert unter „ce|EPD“; d = 0: Lichess hat nichts */
interface Eintrag {
  t: number;
  d: number;
  pvs: Pv[];
}

const speicher = new Map<string, Eintrag>();
const epd = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

export function lohnt(fen: string): boolean {
  // im Beispiel-Profil verlässt nichts das Gerät
  if (!opt.sf_cloud || istBeispiel) return false;
  const t = fen.split(' ');
  // bis 7 Steine gibt es die Tablebase
  return Number(t[5] ?? 1) <= BIS_ZUG && t[0].replace(/[^a-z]/gi, '').length > 7;
}

const gilt = (e: Eintrag) => Date.now() - e.t < (e.d ? TREFFER_TAGE : FEHLT_TAGE) * 86400000;

async function gemerkt(k: string): Promise<Eintrag | null> {
  const da = speicher.get(k) ?? (await get<Eintrag>('ce|' + k).catch(() => undefined));
  if (!da || !gilt(da)) return null;
  speicher.set(k, da);
  return da;
}

let taktHier: TK.Takt = { ...TK.taktNeu(), grenze: GRENZE };
function takt(): TK.Takt {
  try {
    const v = JSON.parse(localStorage.getItem(LS_TAKT) ?? 'null') as TK.Takt | null;
    if (v && Array.isArray(v.zeiten) && v.grenze > 0) return v;
  } catch { /* dann nur für dieses Fenster */ }
  return taktHier;
}
function taktMerken(t: TK.Takt) {
  taktHier = t;
  try {
    localStorage.setItem(LS_TAKT, JSON.stringify(t));
  } catch { /* egal */ }
}
/** nach einem Netzfehler eine Weile gar nicht erst versuchen */
let ausBis = 0;

const unterwegs = new Map<string, Promise<Eintrag | null>>();
async function holen(fen: string, k: string, vorrang: boolean, veraltet?: () => boolean): Promise<Eintrag | null> {
  return TK.einzeln(async () => {
    if (veraltet?.() || Date.now() < ausBis || TK.warten(takt(), Date.now(), vorrang) > 1000) return null;
    taktMerken(TK.gefragt(takt(), Date.now()));
    let e: Eintrag;
    try {
      const r = await fetch('https://lichess.org/api/cloud-eval?' + new URLSearchParams({ fen, multiPv: String(LINIEN) }), { signal: AbortSignal.timeout(4000) });
      if (r.status === 429) {
        taktMerken(TK.gebremst(takt(), Date.now()));
        log('Fertige Bewertungen von Lichess: zu viele Anfragen, eine Minute rechnet Stockfish selbst');
        return null;
      }
      if (r.status === 404) e = { t: Date.now(), d: 0, pvs: [] };
      else if (!r.ok) throw new Error(String(r.status));
      else {
        const d = (await r.json()) as { depth: number; pvs: Pv[] };
        e = { t: Date.now(), d: d.depth, pvs: d.pvs };
      }
    } catch {
      ausBis = Date.now() + 60_000;
      return null;
    }
    speicher.set(k, e);
    void set('ce|' + k, e).catch(() => {});
    return e;
  });
}

async function eintrag(fen: string, vorrang: boolean, veraltet?: () => boolean): Promise<Eintrag | null> {
  const k = epd(fen);
  const da = await gemerkt(k);
  if (da) return da;
  if (veraltet?.()) return null;
  let p = unterwegs.get(k);
  if (!p) {
    p = holen(fen, k, vorrang, veraltet).finally(() => unterwegs.delete(k));
    unterwegs.set(k, p);
  }
  return p;
}

/** Antwort von Lichess als Linien wie von Stockfish (Rochade e1g1, Sicht von Weiß); leer, wenn etwas nicht passt */
export function alsLinien(fen: string, pvs: Pv[], tiefe: number): EngineLine[] {
  const setup = parseFen(fen);
  const start = setup.isOk ? Chess.fromSetup(setup.value) : null;
  if (!start?.isOk) return [];
  const out: EngineLine[] = [];
  for (const pv of pvs) {
    const p = start.value.clone();
    const zuege: string[] = [];
    for (const u of pv.moves.split(' ')) {
      const m = parseUci(u);
      if (!m) break;
      const n = normalizeMove(p, m);
      if (!p.isLegal(n)) break;
      const uci = makeUci(n);
      const koenig = 'from' in n && p.board.king.has(n.from) && p.board[p.turn].has(n.to);
      zuege.push(koenig ? uci.slice(0, 2) + (n.to > n.from ? 'g' : 'c') + uci[1] : uci);
      p.play(n);
    }
    if (!zuege.length) return [];
    out.push({ multipv: out.length + 1, depth: tiefe, cp: pv.mate === undefined ? pv.cp : undefined, mate: pv.mate, pv: zuege, cloud: true });
  }
  return out;
}

const legale = (fen: string) => {
  const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  return [...p.allDests().values()].reduce((s, d) => s + d.size(), 0);
};

/** Für das Brett: mindestens n Linien (oder alle legalen Züge), sonst null */
export async function cloudLinien(fen: string, n: number, veraltet?: () => boolean): Promise<EngineLine[] | null> {
  if (!lohnt(fen)) return null;
  const e = await eintrag(fen, true, veraltet);
  if (!e?.d) return null;
  const l = alsLinien(fen, e.pvs, e.d);
  return l.length >= Math.min(n, legale(fen)) && l.length ? l.slice(0, n) : null;
}

type Ev = (fen: string, movetime: number, moves?: string[], multipv?: number, depth?: number, auchZeit?: boolean) => Promise<EvalResult>;

/** Eine Bewertung wie Engine.evalOnce, oder null. moves: nur, wenn Lichess jeden dieser Züge bewertet hat */
export async function cloudBewertung(fen: string, multipv = 1, moves?: string[]): Promise<EvalResult | null> {
  if (!lohnt(fen)) return null;
  // hängt gerade eine andere Abfrage, rechnet Stockfish; die Antwort hilft dann beim nächsten Mal
  const e = await Promise.race([eintrag(fen, false), new Promise<null>((ok) => setTimeout(() => ok(null), FRIST))]);
  if (!e || e.d < MIN_TIEFE) return null;
  const alle = alsLinien(fen, e.pvs, e.d);
  if (!alle.length || (!moves && alle.length < Math.min(multipv, legale(fen)))) return null;
  // chessops-Schreibweise der Rochade (König schlägt Turm) wie bei evalOnce
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  let lines = alle.map((l) => ({ u: makeUci(normalizeMove(pos, parseUci(l.pv[0])!)), cp: toCp(l), mate: l.mate }));
  if (moves) {
    if (!moves.every((u) => lines.some((l) => l.u === u))) return null;
    lines = lines.filter((l) => moves.includes(l.u));
  } else lines = lines.slice(0, multipv);
  return { cp: lines[0].cp, best: lines[0].u, byMove: Object.fromEntries(lines.map((l) => [l.u, l.cp])), lines };
}

/** evalOnce, das zuerst bei Lichess nachsieht (nur für Rechnungen mit fester Zeit) */
export const mitCloud =
  (ev: Ev): Ev =>
  async (fen, ms, moves, multipv = 1, depth, auchZeit) =>
    (await cloudBewertung(fen, multipv, moves)) ?? ev(fen, ms, moves, multipv, depth, auchZeit);
