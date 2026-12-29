// Stockfish im Browser (WebAssembly, läuft in einem Web Worker).
// Mit "cross-origin isolation" die Fassung mit mehreren Threads, sonst die mit einem.
import { Chess, normalizeMove } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseUci, makeUci } from 'chessops/util';

import { opt } from './options.svelte';

/** Stockfish: CPU-Kerne aus den Optionen (0 = automatisch: alle außer einem, höchstens 8) */
export const kerne = () => {
  const hw = navigator.hardwareConcurrency || 2;
  return opt.threads > 0 ? Math.max(1, Math.min(opt.threads, hw)) : Math.max(1, Math.min(8, hw - 1));
};

export interface EngineLine {
  multipv: number;
  depth: number;
  /** Bewertung aus Sicht von Weiß, in Centipawns. */
  cp?: number;
  /** Matt in n aus Sicht von Weiß (negativ: Schwarz setzt matt). */
  mate?: number;
  /** Gewinn/Remis/Verlust in Promille aus Sicht von Weiß (UCI_ShowWDL) */
  wdl?: [number, number, number];
  pv: string[];
  /** fertige Bewertung von Lichess (lib/cloud.ts), nicht hier gerechnet */
  cloud?: boolean;
}

export interface EngineInfo {
  multiThreaded: boolean;
  threads: number;
}

type Listener = (lines: EngineLine[], fen: string) => void;

/** Instanzen, die gerade rechnen (ohne die leise im Hintergrund): Solange eine davon läuft, pausiert das Nachrechnen */
const rechnend = new Set<Engine>();
export const engineBeschaeftigt = () => rechnend.size > 0;

const beendet = () => new DOMException('Stockfish beendet', 'AbortError');

export class Engine {
  private worker: Worker;
  private ready: Promise<void>;
  private sucht = false;
  private get searching() {
    return this.sucht;
  }
  private set searching(an: boolean) {
    this.sucht = an;
    if (an && !this.leise) rechnend.add(this);
    else rechnend.delete(this);
  }
  private pending: { fen: string; go: string } | null = null;
  private currentFen = '';
  private lines: EngineLine[] = [];
  private listener: Listener | null = null;
  private fertigListener: ((fen: string) => void) | null = null;
  /** laufende Suche wurde abgebrochen (bestmove danach ist kein fertiges Ergebnis) */
  private abgebrochen = false;
  private once: { resolve: (r: EvalResult) => void; lines: EngineLine[]; jeZug: Map<string, EngineLine>; moves?: string[] } | null = null;
  private onceChain: Promise<unknown> = Promise.resolve();
  /** nach destroy(true): Wartende bekommen einen AbortError, statt auf eine Antwort zu hoffen, die nicht mehr kommt */
  private tot = false;
  private beimEnde = new Set<(e: Error) => void>();
  readonly info: EngineInfo;
  multiPv = 3;

  /** leise: für das Nachrechnen im Hintergrund, nur ein Kern und wenig Speicher */
  constructor(private readonly leise = false) {
    const multi = globalThis.crossOriginIsolated === true && typeof SharedArrayBuffer !== 'undefined';
    const file = multi ? 'stockfish-19-lite.js' : 'stockfish-19-lite-single.js';
    const threads = multi && !leise ? kerne() : 1;
    this.info = { multiThreaded: multi, threads };
    this.worker = new Worker(`${import.meta.env.BASE_URL}engine/${file}`);
    this.worker.onmessage = (e: MessageEvent) => this.onLine(String(e.data));
    this.ready = new Promise((resolve, reject) => {
      this.beimEnde.add(reject);
      const wait = (e: MessageEvent) => {
        if (String(e.data) === 'readyok') {
          this.worker.removeEventListener('message', wait);
          this.beimEnde.delete(reject);
          resolve();
        }
      };
      this.worker.addEventListener('message', wait);
    });
    this.ready.catch(() => {}); // wartet gerade niemand darauf, ist das Ende kein Fehler
    this.send('uci');
    if (multi) this.send(`setoption name Threads value ${threads}`);
    this.send(`setoption name Hash value ${leise ? 16 : 64}`);
    this.send('setoption name UCI_ShowWDL value true');
    this.send(`setoption name MultiPV value ${this.multiPv}`);
    this.send('isready');
  }

  whenReady(): Promise<void> {
    return this.ready;
  }

  onUpdate(fn: Listener | null) {
    this.listener = fn;
  }

  /** wird gerufen, wenn eine Analyse ihr Ziel (Tiefe/Zeit) ohne Abbruch erreicht hat */
  onFertig(fn: ((fen: string) => void) | null) {
    this.fertigListener = fn;
  }

  /** Startet die Analyse einer Stellung; eine laufende wird vorher beendet. */
  analyse(fen: string, depth = 40, movetime?: number) {
    this.pending = { fen, go: movetime ? `movetime ${movetime}` : `depth ${depth}` };
    if (this.searching) {
      this.abgebrochen = true;
      this.send('stop');
    }
    else this.startPending();
  }

  /**
   * Bewertet eine Stellung mit fester Rechenzeit (für Rechnungen im Hintergrund, eigene Instanz verwenden).
   * moves: nur diese Züge betrachten (alle in einer Rechnung, also gleich tief).
   */
  evalOnce(fen: string, movetime: number, moves?: string[], multipv = 1, depth?: number, auchZeit = false): Promise<EvalResult> {
    return this.einmal(fen, depth ? 'depth ' + depth + (auchZeit ? ' movetime ' + movetime : '') : 'movetime ' + movetime, moves, multipv);
  }

  /** Bewertet eine Stellung mit fester Zahl an Knoten: auf jedem Gerät gleich genau, nur verschieden schnell */
  evalKnoten(fen: string, knoten: number): Promise<EvalResult> {
    return this.einmal(fen, 'nodes ' + knoten);
  }

  private einmal(fen: string, ziel: string, moves?: string[], multipv = 1): Promise<EvalResult> {
    const job = this.onceChain.then(
      () =>
        new Promise<EvalResult>((ok, reject) => {
          if (this.tot) return reject(beendet());
          this.beimEnde.add(reject);
          const resolve = (r: EvalResult) => {
            this.beimEnde.delete(reject);
            ok(r);
          };
          this.once = { resolve, lines: [], jeZug: new Map(), moves };
          this.currentFen = fen;
          this.searching = true;
          const mpv = moves?.length ? moves.length : multipv;
          this.send(`setoption name MultiPV value ${mpv}`);
          this.send(`position fen ${fen}`);
          this.send(`go ${ziel}${moves?.length ? ' searchmoves ' + moves.map((u) => toEngineUci(fen, u)).join(' ') : ''}`);
        }),
    ).then((r) => {
      // Rochade zurück in chessops-Schreibweise (König schlägt Turm), wie in den Repertoire-Zügen
      const byMove: Record<string, number> = {};
      for (const [u, cp] of Object.entries(r.byMove)) byMove[fromEngineUci(fen, u)] = cp;
      return { ...r, best: r.best ? fromEngineUci(fen, r.best) : null, byMove, lines: r.lines.map((l) => ({ ...l, u: fromEngineUci(fen, l.u) })) };
    }
    );
    this.onceChain = job.catch(() => undefined);
    return job;
  }

  /** UCI-Option setzen (z. B. Spielstärke für den Reiter „Spielen“) */
  setOption(name: string, value: string | number) {
    this.send(`setoption name ${name} value ${value}`);
  }

  stop() {
    this.pending = null;
    if (this.searching) {
      this.abgebrochen = true;
      this.send('stop');
    }
  }

  /** absagen: Wer noch auf ein Ergebnis wartet, bekommt einen AbortError (Läufe im Hintergrund). Ohne absagen bleibt es
   *  still, z. B. wenn eine Ansicht mit ihrer Engine verschwindet. */
  destroy(absagen = false) {
    this.searching = false;
    this.tot = absagen;
    this.worker.terminate();
    if (absagen) for (const f of this.beimEnde) f(beendet());
    this.beimEnde.clear();
  }

  private startPending() {
    if (!this.pending) return;
    const { fen, go } = this.pending;
    this.pending = null;
    this.currentFen = fen;
    this.lines = [];
    this.searching = true;
    this.send(`setoption name MultiPV value ${this.multiPv}`);
    this.send(`position fen ${fen}`);
    this.send(`go ${go}`);
  }

  private send(cmd: string) {
    this.worker.postMessage(cmd);
  }

  private onLine(line: string) {
    if (line.startsWith('bestmove')) {
      this.searching = false;
      if (this.once) {
        const o = this.once;
        this.once = null;
        const best = line.split(' ')[1];
        const top = o.lines[0];
        o.resolve({ cp: top ? toCp(top) : 0, best: best && best !== '(none)' ? best : null, ...linienErgebnis(o.lines, o.jeZug, !!o.moves?.length) });
        return;
      }
      const fertig = !this.abgebrochen && !this.pending;
      this.abgebrochen = false;
      if (fertig) this.fertigListener?.(this.currentFen);
      this.startPending();
      return;
    }
    if (!line.startsWith('info ') || !line.includes(' pv ') || this.pending) return;
    const parsed = parseInfo(line, this.currentFen);
    if (!parsed) return;
    if (this.once) {
      this.once.lines[parsed.multipv - 1] = parsed;
      this.once.jeZug.set(parsed.pv[0], parsed);
      return;
    }
    this.lines[parsed.multipv - 1] = parsed;
    this.listener?.(this.lines.filter(Boolean), this.currentFen);
  }
}

export interface EvalResult {
  /** Bewertung aus Sicht von Weiß in Centipawns (Matt in n = ±(10000 − n)) */
  cp: number;
  best: string | null;
  /** bei moves: Bewertung je Zug (UCI), Sicht von Weiß */
  byMove: Record<string, number>;
  /** alle Linien (MultiPV), beste zuerst: erster Zug, Bewertung (Sicht Weiß), Matt, WDL (Sicht Weiß) */
  lines: { u: string; cp: number; mate?: number; wdl?: [number, number, number] }[];
}

/**
 * Endstand einer Rechnung mit mehreren Linien. Endet sie mitten in einer Tiefe (oder kam ein Zug dort nur als
 * Teilergebnis), steht nach einem Platztausch derselbe Zug auf zwei Plätzen und ein anderer fehlt. Der fehlende
 * bekommt dann seinen letzten vollständigen Wert.
 * alle: auch Züge nennen, die auf keinem Platz mehr stehen (wenn nach bestimmten Zügen gefragt war)
 */
export function linienErgebnis(plaetze: (EngineLine | undefined)[], jeZug: Map<string, EngineLine>, alle: boolean): Pick<EvalResult, 'byMove' | 'lines'> {
  const da = plaetze.filter((l): l is EngineLine => !!l?.pv[0]);
  const je = new Map<string, EngineLine>();
  for (const l of da) if (!je.has(l.pv[0])) je.set(l.pv[0], l);
  const fehlend = [...jeZug].filter(([u]) => !je.has(u)).sort((a, b) => b[1].depth - a[1].depth || a[1].multipv - b[1].multipv);
  for (const [u, l] of alle ? fehlend : fehlend.slice(0, da.length - je.size)) je.set(u, l);
  return {
    byMove: Object.fromEntries([...je].map(([u, l]) => [u, toCp(l)])),
    lines: [...je].map(([u, l]) => ({ u, cp: toCp(l), mate: l.mate, wdl: l.wdl })),
  };
}

export function toCp(l: EngineLine): number {
  // Matt in n: ±(10000 − n), damit kürzere Matts besser sind (wie score(mate_score=…) in python-chess)
  return l.mate !== undefined ? (l.mate >= 0 ? 10000 - l.mate : -10000 - l.mate) : (l.cp ?? 0);
}

function parseInfo(line: string, fen: string): EngineLine | null {
  const tok = line.split(' ');
  const at = (name: string) => tok.indexOf(name);
  const num = (name: string) => {
    const i = at(name);
    return i >= 0 ? Number(tok[i + 1]) : undefined;
  };
  const depth = num('depth');
  const scoreAt = at('score');
  const pvAt = at('pv');
  if (depth === undefined || scoreAt < 0 || pvAt < 0) return null;
  // Teilergebnisse (lowerbound/upperbound) überspringen, sie springen hin und her.
  if (tok[scoreAt + 3] === 'lowerbound' || tok[scoreAt + 3] === 'upperbound') return null;
  const whiteToMove = fen.split(' ')[1] !== 'b';
  const sign = whiteToMove ? 1 : -1;
  const kind = tok[scoreAt + 1];
  const value = Number(tok[scoreAt + 2]) * sign;
  const wi = at('wdl');
  let wdl: [number, number, number] | undefined;
  if (wi >= 0) {
    const [a, b, c] = [Number(tok[wi + 1]), Number(tok[wi + 2]), Number(tok[wi + 3])];
    wdl = whiteToMove ? [a, b, c] : [c, b, a];
  }
  return {
    wdl,
    multipv: num('multipv') ?? 1,
    depth,
    cp: kind === 'cp' ? value : undefined,
    mate: kind === 'mate' ? value : undefined,
    pv: tok.slice(pvAt + 1),
  };
}

/** "+0.35", "−1.20", "#3", "#−2" */
export function formatScore(l: EngineLine): string {
  if (l.mate !== undefined) return l.mate >= 0 ? `#${l.mate}` : `#−${-l.mate}`;
  const v = (l.cp ?? 0) / 100;
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
}

/** chessops schreibt Rochaden als „König schlägt Turm“ (e1h1), Stockfish als e1g1. */
function castleInfo(fen: string, u: string): { from: number; to: number; rook: boolean } | null {
  const pos = Chess.fromSetup(parseFen(fen).unwrap());
  if (pos.isErr) return null;
  const m = parseUci(u);
  if (!m || !('from' in m)) return null;
  const p = pos.value.board.get(m.from);
  if (p?.role !== 'king') return null;
  const target = pos.value.board.get(m.to);
  return { from: m.from, to: m.to, rook: target?.role === 'rook' && target.color === p.color };
}
export function toEngineUci(fen: string, u: string): string {
  const c = castleInfo(fen, u);
  if (!c || !c.rook) return u;
  const rank = u[1];
  return u.slice(0, 2) + (c.to > c.from ? 'g' : 'c') + rank;
}
export function fromEngineUci(fen: string, u: string): string {
  const c = castleInfo(fen, u);
  if (!c || c.rook || Math.abs(c.to - c.from) !== 2) return u;
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const m = parseUci(u)!;
  return makeUci(normalizeMove(pos, m));
}
