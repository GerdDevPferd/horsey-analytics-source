// Prüfung vom 31.12.: Ohne Internet beim ersten Mal stand „Stockfish wird geladen …“ für immer da.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { Engine } from '../src/lib/engine';

let netz = false;
const gesendet: string[] = [];
class WorkerAttrappe {
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  hoerer = new Set<(e: { data: string }) => void>();
  constructor() {
    if (!netz) setTimeout(() => this.onerror?.({ message: 'Failed to fetch' }), 5);
  }
  addEventListener(_: string, f: (e: { data: string }) => void) {
    this.hoerer.add(f);
  }
  removeEventListener(_: string, f: (e: { data: string }) => void) {
    this.hoerer.delete(f);
  }
  antwort(data: string) {
    this.onmessage?.({ data });
    for (const f of [...this.hoerer]) f({ data });
  }
  postMessage(m: string) {
    gesendet.push(m);
    if (!netz) return;
    if (m === 'isready') setTimeout(() => this.antwort('readyok'), 1);
    if (m.startsWith('go')) setTimeout(() => (this.antwort('info depth 5 multipv 1 score cp 20 pv e2e4'), this.antwort('bestmove e2e4')), 1);
  }
  terminate() {}
}
afterEach(() => vi.useRealTimers());

it('die Stockfish-Dateien melden einen Ladefehler (nach einem Update wieder einfügen)', () => {
  for (const f of ['stockfish-19-lite.js', 'stockfish-19-lite-single.js']) expect(readFileSync('public/engine/' + f, 'utf8')).toContain('addEventListener("unhandledrejection"');
});
describe('Stockfish lässt sich nicht laden', () => {
  it('sagt es, statt ewig zu warten, und läuft danach wieder', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('Worker', WorkerAttrappe);
    const e = new Engine();
    e.setOption('Skill Level', 7);
    const warten = [e.whenReady(), e.evalOnce('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 100)].map((p) => (p as Promise<unknown>).then(() => 'gut', (x) => x.name));
    await vi.advanceTimersByTimeAsync(10);
    expect(await Promise.all(warten)).toEqual(['NetzFehler', 'NetzFehler']);
    netz = true;
    gesendet.length = 0;
    await vi.advanceTimersByTimeAsync(2500);
    const r = e.whenReady().then(() => e.evalOnce('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 100));
    await vi.advanceTimersByTimeAsync(20);
    expect((await r).best).toBe('e2e4');
    expect(gesendet).toContain('setoption name Skill Level value 7');
  });
});
