// Stockfish im Browser (WebAssembly, läuft in einem Web Worker).
// Mit "cross-origin isolation" die Fassung mit mehreren Threads, sonst die mit einem.

export interface EngineLine {
  multipv: number;
  depth: number;
  /** Bewertung aus Sicht von Weiß, in Centipawns. */
  cp?: number;
  /** Matt in n aus Sicht von Weiß (negativ: Schwarz setzt matt). */
  mate?: number;
  pv: string[];
}

export interface EngineInfo {
  multiThreaded: boolean;
  threads: number;
}

type Listener = (lines: EngineLine[], fen: string) => void;

export class Engine {
  private worker: Worker;
  private ready: Promise<void>;
  private searching = false;
  private pending: { fen: string; depth: number } | null = null;
  private currentFen = '';
  private lines: EngineLine[] = [];
  private listener: Listener | null = null;
  private once: { resolve: (r: EvalResult) => void; lines: EngineLine[] } | null = null;
  private onceChain: Promise<unknown> = Promise.resolve();
  readonly info: EngineInfo;
  multiPv = 3;

  constructor() {
    const multi = globalThis.crossOriginIsolated === true && typeof SharedArrayBuffer !== 'undefined';
    const file = multi ? 'stockfish-19-lite.js' : 'stockfish-19-lite-single.js';
    const threads = multi ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    this.info = { multiThreaded: multi, threads };
    this.worker = new Worker(`${import.meta.env.BASE_URL}engine/${file}`);
    this.worker.onmessage = (e: MessageEvent) => this.onLine(String(e.data));
    this.ready = new Promise((resolve) => {
      const wait = (e: MessageEvent) => {
        if (String(e.data) === 'readyok') {
          this.worker.removeEventListener('message', wait);
          resolve();
        }
      };
      this.worker.addEventListener('message', wait);
    });
    this.send('uci');
    if (multi) this.send(`setoption name Threads value ${threads}`);
    this.send('setoption name Hash value 64');
    this.send(`setoption name MultiPV value ${this.multiPv}`);
    this.send('isready');
  }

  whenReady(): Promise<void> {
    return this.ready;
  }

  onUpdate(fn: Listener | null) {
    this.listener = fn;
  }

  /** Startet die Analyse einer Stellung; eine laufende wird vorher beendet. */
  analyse(fen: string, depth = 40) {
    this.pending = { fen, depth };
    if (this.searching) this.send('stop');
    else this.startPending();
  }

  /**
   * Bewertet eine Stellung mit fester Rechenzeit (für Rechnungen im Hintergrund, eigene Instanz verwenden).
   * moves: nur diese Züge betrachten (alle in einer Rechnung, also gleich tief).
   */
  evalOnce(fen: string, movetime: number, moves?: string[], multipv = 1): Promise<EvalResult> {
    const job = this.onceChain.then(
      () =>
        new Promise<EvalResult>((resolve) => {
          this.once = { resolve, lines: [] };
          this.currentFen = fen;
          this.searching = true;
          const mpv = moves?.length ? moves.length : multipv;
          this.send(`setoption name MultiPV value ${mpv}`);
          this.send(`position fen ${fen}`);
          this.send(`go movetime ${movetime}${moves?.length ? ' searchmoves ' + moves.join(' ') : ''}`);
        }),
    );
    this.onceChain = job.catch(() => undefined);
    return job;
  }

  stop() {
    this.pending = null;
    if (this.searching) this.send('stop');
  }

  destroy() {
    this.worker.terminate();
  }

  private startPending() {
    if (!this.pending) return;
    const { fen, depth } = this.pending;
    this.pending = null;
    this.currentFen = fen;
    this.lines = [];
    this.searching = true;
    this.send(`setoption name MultiPV value ${this.multiPv}`);
    this.send(`position fen ${fen}`);
    this.send(`go depth ${depth}`);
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
        const byMove: Record<string, number> = {};
        for (const l of o.lines) if (l?.pv[0]) byMove[l.pv[0]] = toCp(l);
        const top = o.lines[0];
        o.resolve({ cp: top ? toCp(top) : 0, best: best && best !== '(none)' ? best : null, byMove });
        return;
      }
      this.startPending();
      return;
    }
    if (!line.startsWith('info ') || !line.includes(' pv ') || this.pending) return;
    const parsed = parseInfo(line, this.currentFen);
    if (!parsed) return;
    if (this.once) {
      this.once.lines[parsed.multipv - 1] = parsed;
      return;
    }
    this.lines[parsed.multipv - 1] = parsed;
    this.listener?.(this.lines.filter(Boolean), this.currentFen);
  }
}

export interface EvalResult {
  /** Bewertung aus Sicht von Weiß in Centipawns (Matt = ±10000) */
  cp: number;
  best: string | null;
  /** bei moves: Bewertung je Zug (UCI), Sicht von Weiß */
  byMove: Record<string, number>;
}

function toCp(l: EngineLine): number {
  return l.mate !== undefined ? (l.mate >= 0 ? 10000 : -10000) : (l.cp ?? 0);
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
  return {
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
