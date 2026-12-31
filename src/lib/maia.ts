// Maia 3 (CSSLab, Universität Toronto, AGPL-3.0): sagt voraus, welche Züge Menschen einer bestimmten
// Spielstärke in einer Stellung spielen. Läuft komplett im Browser (onnxruntime-web, WebAssembly);
// das Modell (5M, fp16, ~11 MB) kommt einmal von Hugging Face und bleibt im Browser-Cache.
// Kodierung wie maia3/dataset.py (tokenize_board) und maia3/utils.py (get_all_possible_moves, mirror_move).
import type { Position } from 'chessops/chess';
import type { InferenceSession } from 'onnxruntime-web';
import { makeUci } from 'chessops/util';
import { holen } from './netz';
import type { Move, NormalMove } from 'chessops/types';

export const MODELL_URL = 'https://huggingface.co/bqrio/maia3-onnx/resolve/main/maia3-5m.fp16.onnx';
const CACHE = 'maia3-v1';

const ROLLE: Record<string, number> = { pawn: 1, knight: 2, bishop: 3, rook: 4, queen: 5, king: 6 };
const PROMO = ['q', 'r', 'b', 'n'];

let sitzung: Promise<InferenceSession> | null = null;

/** Modell laden (einmal je Sitzung); fortschritt 0..1 beim ersten Herunterladen */
export function laden(fortschritt?: (x: number) => void): Promise<InferenceSession> {
  sitzung ??= (async () => {
    const ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.numThreads = crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    const bytes = await modellBytes(fortschritt);
    return ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' });
  })();
  sitzung.catch(() => (sitzung = null));
  return sitzung;
}

/** liegt das Modell schon auf dem Gerät? */
export const geladen = async () => !!sitzung || ('caches' in globalThis && !!(await (await caches.open(CACHE)).match(MODELL_URL)));

async function modellBytes(fortschritt?: (x: number) => void): Promise<Uint8Array> {
  const cache = 'caches' in globalThis ? await caches.open(CACHE) : null;
  const alt = await cache?.match(MODELL_URL);
  if (alt) return new Uint8Array(await alt.arrayBuffer());
  const r = await holen(MODELL_URL, {}, 'Hugging Face', 60_000);
  if (!r.ok || !r.body) throw new Error(`Maia-Modell: HTTP ${r.status}`);
  const gesamt = Number(r.headers.get('content-length')) || 11_000_000;
  const teile: Uint8Array[] = [];
  let n = 0;
  const leser = r.body.getReader();
  for (;;) {
    const { done, value } = await leser.read();
    if (done) break;
    teile.push(value);
    n += value.length;
    fortschritt?.(Math.min(1, n / gesamt));
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const t of teile) out.set(t, o), (o += t.length);
  await cache?.put(MODELL_URL, new Response(out, { headers: { 'content-type': 'application/octet-stream' } }));
  return out;
}

/** 64×12 One-Hot, Brett gespiegelt, wenn Schwarz am Zug ist (dann sind „eigene“ Figuren die ersten 6 Kanäle) */
function tokens(pos: Position): Float32Array {
  const t = new Float32Array(64 * 12);
  const schwarz = pos.turn === 'black';
  for (let s = 0; s < 64; s++) {
    const p = pos.board.get(schwarz ? s ^ 56 : s);
    if (!p) continue;
    const k = ROLLE[p.role] - 1 + (p.color === pos.turn ? 0 : 6);
    t[s * 12 + k] = 1;
  }
  return t;
}

/** chessops schreibt Rochaden als König-schlägt-Turm (e1h1); Maia erwartet e1g1/e1c1 */
function uciStandard(pos: Position, m: NormalMove): string {
  const p = pos.board.get(m.from);
  if (p?.role === 'king' && pos.board.get(m.to)?.color === p.color) {
    const rank = m.from >> 3;
    const to = rank * 8 + ((m.to & 7) > (m.from & 7) ? 6 : 2);
    return makeUci({ from: m.from, to });
  }
  return makeUci(m);
}

function index(uci: string, schwarz: boolean): number {
  const sq = (s: string) => (s.charCodeAt(0) - 97) + 8 * (Number(s[1]) - 1);
  let u = uci;
  if (schwarz) u = u[0] + (9 - Number(u[1])) + u[2] + (9 - Number(u[3])) + u.slice(4);
  if (u.length > 4) return 4096 + ((u.charCodeAt(0) - 97) * 8 + (u.charCodeAt(2) - 97)) * 4 + PROMO.indexOf(u[4]);
  return sq(u.slice(0, 2)) * 64 + sq(u.slice(2, 4));
}

export interface MaiaZug {
  move: Move;
  /** UCI wie chessops (für Pfeile/Spielen) */
  uci: string;
  p: number;
}
export interface MaiaErgebnis {
  zuege: MaiaZug[];
  /** Erwartung für den Spieler am Zug: [Verlust, Remis, Gewinn] */
  wdl: [number, number, number];
}

/** Wahrscheinlichkeit jedes legalen Zugs für Spieler mit eloSelf (am Zug) gegen eloOppo */
export async function vorhersage(pos: Position, eloSelf: number, eloOppo = eloSelf): Promise<MaiaErgebnis> {
  const s = await laden();
  const ort = await import('onnxruntime-web/wasm');
  const feeds = {
    tokens: new ort.Tensor('float32', tokens(pos), [1, 64, 12]),
    elo_self: new ort.Tensor('float32', new Float32Array([eloSelf]), [1]),
    elo_oppo: new ort.Tensor('float32', new Float32Array([eloOppo]), [1]),
  };
  const out = await s.run(feeds);
  const logits = out.logits_move.data as Float32Array;
  const vl = out.logits_value.data as Float32Array;
  const schwarz = pos.turn === 'black';
  const kand: { move: Move; uci: string; l: number }[] = [];
  const ctx = pos.ctx();
  for (const [from, ziele] of pos.allDests(ctx)) {
    for (const to of ziele) {
      const istPromo = pos.board.get(from)?.role === 'pawn' && (to >> 3 === 7 || to >> 3 === 0);
      for (const promotion of istPromo ? (['queen', 'rook', 'bishop', 'knight'] as const) : [undefined]) {
        const m: NormalMove = { from, to, promotion };
        const i = index(uciStandard(pos, m), schwarz);
        if (i >= 0 && i < logits.length) kand.push({ move: m, uci: makeUci(m), l: logits[i] });
      }
    }
  }
  const max = Math.max(...kand.map((k) => k.l));
  const ex = kand.map((k) => Math.exp(k.l - max));
  const sum = ex.reduce((a, b) => a + b, 0) || 1;
  const zuege = kand.map((k, i) => ({ move: k.move, uci: k.uci, p: ex[i] / sum })).sort((a, b) => b.p - a.p);
  const vm = Math.max(vl[0], vl[1], vl[2]);
  const ve = [Math.exp(vl[0] - vm), Math.exp(vl[1] - vm), Math.exp(vl[2] - vm)];
  const vs = ve[0] + ve[1] + ve[2];
  return { zuege, wdl: [ve[0] / vs, ve[1] / vs, ve[2] / vs] };
}

/** „Weniger Ausrutscher“: jede Wahrscheinlichkeit quadrieren und neu normieren. Seltene Züge fallen fast weg, trotzdem
 *  ist nicht jede Partie gleich. Das ist dann kein echtes Maia der gewählten Stärke mehr, sondern etwas stärker. */
export function geschaerft<Z extends { p: number }>(zuege: Z[]): Z[] {
  const summe = zuege.reduce((a, z) => a + z.p * z.p, 0);
  return summe > 0 ? zuege.map((z) => ({ ...z, p: (z.p * z.p) / summe })) : zuege;
}

/** Einen Zug nach seiner Wahrscheinlichkeit auslosen (die Summe muss nicht 1 sein) */
export function auslosen<Z extends { p: number }>(zuege: Z[], zufall: () => number = Math.random): Z | undefined {
  let x = zufall() * zuege.reduce((a, z) => a + z.p, 0);
  for (const z of zuege) {
    x -= z.p;
    if (x <= 0) return z;
  }
  return zuege[0];
}
