import { beforeAll, describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { ChildNode, Node, PgnNodeData } from 'chessops/pgn';

const g = globalThis as Record<string, unknown>;
g.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
g.matchMedia ??= () => ({ matches: false, addEventListener: () => {} });

type B = typeof import('../src/lib/beispiel');
let b: B;
let G: typeof import('../src/lib/games');
let T: typeof import('../src/lib/pgntree');
let TR: typeof import('../src/lib/trainer');
let roh: import('../src/lib/beispiel').RohPartie[];
beforeAll(async () => {
  b = await import('../src/lib/beispiel');
  G = await import('../src/lib/games');
  T = await import('../src/lib/pgntree');
  TR = await import('../src/lib/trainer');
  roh = (await import('../src/lib/beispiel/partien.json')).default as typeof roh;
});
const reps = (en = false) => b.beispielDateien(en).map((f) => ({ ...f, file: { path: f.name + '.pgn' }, games: T.parseFile(f.text) }));

describe('Beispieldaten', () => {
  it('Repertoires: alle Züge spielbar, Farbe erkannt, keine Platzhalter übrig', () => {
    for (const en of [false, true])
      for (const r of reps(en)) {
        expect(T.colorOf(r.games, r.name)).toBe(r.color);
        expect(r.text).not.toMatch(/\|/);
        let n = 0;
        const geh = (k: Node<PgnNodeData>, pos: Chess) => {
          for (const c of k.children as ChildNode<PgnNodeData>[]) {
            const m = parseSan(pos, c.data.san);
            expect(m, `${r.name}: ${c.data.san}`).toBeTruthy();
            const p = pos.clone();
            p.play(m!);
            n++;
            geh(c, p);
          }
        };
        geh(r.games[0].moves, Chess.default());
        expect(n).toBeGreaterThan(80);
      }
  });
  it('Partien: legal, mit Bewertung, und sie verlassen das Repertoire auf alle drei Arten', () => {
    const d = b.beispielPartien(roh, 1.78e12, true);
    const index = G.buildIndex(reps() as never);
    const status = new Map<string, number>();
    for (const x of Object.values(d.partien)) {
      const p = Chess.default();
      const z = x.moves.split(' ');
      for (const s of z) p.play(parseSan(p, s)!);
      expect(x.evals!.length).toBeLessThanOrEqual(z.length);
      expect(x.opening).toBeTruthy();
      const s = G.checkGame(x, index).status;
      status.set(s, (status.get(s) ?? 0) + 1);
    }
    for (const s of ['abweichung', 'neuerung', 'ende']) expect(status.get(s) ?? 0, s).toBeGreaterThan(2);
  });
  it('Rundgang: die neueste Partie ist die mit 3…Sd4, und dort fehlt noch eine Antwort', () => {
    const d = b.beispielPartien(roh, 1.78e12, false);
    const neu = Object.values(d.partien).sort((x, y) => y.zeit_ms - x.zeit_ms)[0];
    expect(neu.id).toBe(b.RUNDGANG_PARTIE);
    expect(neu.moves.split(' ').slice(0, 6)).toEqual(b.RUNDGANG_ZUEGE);
    const c = G.checkGame(neu, G.buildIndex(reps() as never));
    expect([c.status, c.halbzuege]).toEqual(['neuerung', 5]);
    const karten = TR.buildCards(reps());
    expect(karten.has(b.RUNDGANG_KARTE)).toBe(false);
    const l = b.beispielLernstand(karten, Date.now());
    const z = TR.counts(l, karten, 20);
    expect(z.due).toBeGreaterThan(3);
    expect(z.newToday).toBeGreaterThan(3);
    expect(z.learned).toBeLessThan(z.total);
  });
});
