// Partien ohne Computeranalyse im Hintergrund durchrechnen: Auswahl, Bewertung, Zusammenführen
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { eintragZusammen } from '../src/lib/abgleich';
import { bewertungenEintragen, type GameEntry, type GamesData } from '../src/lib/games';
import { durchrechnen, offenePartien } from '../src/lib/nachrechnen.svelte';
import { auswerten, ganzBewertet } from '../src/lib/phasen';

const partie = (x: Partial<GameEntry> = {}): GameEntry => ({ id: 'a', link: '', zeit_ms: Date.UTC(2026, 5, 15), farbe: 'white', gegner: 'x', ergebnis: '1-0', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#', evals: null, ...x });
const daten = (g: GameEntry): GamesData => ({ partien: { [g.id]: g }, letzte_partie_ms: 0, letzte_cc_ms: 0 });

describe('Nachrechnen', () => {
  it('nimmt nur Partien, denen Bewertungen fehlen, die neuesten zuerst', () => {
    const l = [
      partie({ id: 'alt' }),
      partie({ id: 'neu', zeit_ms: Date.UTC(2026, 8, 15), evals_lokal: { 3: 10 } }),
      partie({ id: 'ungefragt', evals: undefined }),
      partie({ id: 'cc', evals: undefined, plattform: 'chesscom', zeit_ms: Date.UTC(2026, 6, 15) }),
      partie({ id: 'analysiert', evals: [0, 0, 0, 0, 0, 0] }),
      partie({ id: 'laeuft', ergebnis: '*' }),
    ];
    expect(offenePartien(l).map((g) => g.id)).toEqual(['neu', 'cc', 'alt']);
    expect(offenePartien(l, '2026-07').map((g) => g.id)).toEqual(['neu', 'cc']);
  });
  it('bewertet nur, was fehlt, und kennt das Matt ohne Stockfish', async () => {
    const g = partie({ evals_lokal: { 2: 33 } });
    const werten = vi.fn(async () => 5000);
    const w = (await durchrechnen(g, werten))!;
    expect(werten).toHaveBeenCalledTimes(5);
    expect(w).toEqual({ 1: 1000, 3: 1000, 4: 1000, 5: 1000, 6: 1000, 7: 1000 });
    const vorher = auswerten([g]);
    bewertungenEintragen(daten(g), { a: { ...w, 2: 0 } });
    expect(g.evals_lokal![2]).toBe(33);
    expect(ganzBewertet(g)).toBe(true);
    // das gemerkte Ergebnis der Partie gilt nicht weiter
    expect([vorher.length, auswerten([g]).length]).toEqual([0, 1]);
  });
  it('gibt bei Abbruch und unlesbaren Zügen nichts zurück', async () => {
    expect(await durchrechnen(partie(), async () => null)).toBeNull();
    expect(await durchrechnen(partie({ moves: 'e4 Ke4' }), async () => 0)).toBeNull();
  });
  it('kommt vom anderen Gerät, ohne als Änderung gemeldet zu werden', () => {
    const [neu, n, nurBew] = eintragZusammen('games', daten(partie()), daten(partie({ evals_lokal: { 1: 7 } }))) as [GamesData, number, number];
    expect([neu.partien.a.evals_lokal, n, nurBew]).toEqual([{ 1: 7 }, 0, 1]);
    expect(eintragZusammen('games', daten(partie()), daten(partie({ evals: [1], evals_lokal: { 1: 7 } }))).slice(1)).toEqual([1, 0]);
  });
});
