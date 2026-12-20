// FIDE-Schätzung aus Online-Ratings (Leon 19.12., Punkt 46): Stützpunkte nach den Vergleichstabellen von
// ChessGoals.com (Stand Juli 2026, ±75 umfasst etwa die Hälfte der Spieler). Zwischen den Stützpunkten linear,
// außerhalb keine Schätzung (unter etwa FIDE 1550 sind die Daten dort unzuverlässig).

type Tabelle = [number, number][];

const TABELLEN: Record<string, Tabelle> = {
  'chesscom|blitz': [
    [1100, 1660], [1200, 1670], [1300, 1685], [1400, 1710], [1500, 1740], [1600, 1780], [1700, 1820], [1800, 1865],
    [1900, 1915], [2000, 1965], [2100, 2020], [2200, 2075], [2300, 2135], [2400, 2190], [2500, 2245],
  ],
  'chesscom|rapid': [[1500, 1685], [1800, 1820], [2100, 2065]],
  'lichess|blitz': [[1500, 1660], [1800, 1770], [2100, 1980], [2400, 2235]],
  'lichess|rapid': [[1800, 1680], [2100, 1900], [2400, 2245]],
  'lichess|classical': [[1800, 1680], [2100, 1940]],
};

export const QUELLE = 'https://chessgoals.com/rating-comparison/';
export const STREUUNG = 75;

export interface Schaetzung {
  /** gerundet auf 5 */
  wert: number | null;
  /** zu niedrig für die Tabelle (unter ihrem ersten Stützpunkt) */
  zuNiedrig: boolean;
}

export function hatTabelle(pf: 'lichess' | 'chesscom', tempo: string): boolean {
  return !!TABELLEN[`${pf}|${tempo.toLowerCase()}`];
}

export function fideAus(pf: 'lichess' | 'chesscom', tempo: string, rating: number): Schaetzung | null {
  const t = TABELLEN[`${pf}|${tempo.toLowerCase()}`];
  if (!t) return null;
  if (rating < t[0][0]) return { wert: null, zuNiedrig: true };
  if (rating > t[t.length - 1][0]) return { wert: null, zuNiedrig: false };
  for (let i = 1; i < t.length; i++) {
    const [x0, y0] = t[i - 1];
    const [x1, y1] = t[i];
    if (rating <= x1) return { wert: Math.round((y0 + ((rating - x0) / (x1 - x0)) * (y1 - y0)) / 5) * 5, zuNiedrig: false };
  }
  return null;
}

/** Gesamtschätzung aus allen Reihen mit Tabelle: Mittel der Einzelwerte (Blitz zählt doppelt, die Tabelle ist dort am dichtesten). */
export function gesamt(reihen: { pf: 'lichess' | 'chesscom'; tempo: string; wert: number }[]) {
  const einzeln = reihen
    .map((r) => ({ ...r, s: fideAus(r.pf, r.tempo, r.wert) }))
    .filter((r): r is typeof r & { s: Schaetzung } => r.s !== null);
  const mitWert = einzeln.filter((r) => r.s.wert !== null);
  if (!mitWert.length) return { wert: null as number | null, zuNiedrig: einzeln.some((r) => r.s.zuNiedrig), einzeln };
  const gew = (r: (typeof mitWert)[number]) => (r.tempo.toLowerCase() === 'blitz' ? 2 : 1);
  const sw = mitWert.reduce((a, r) => a + gew(r), 0);
  const wert = Math.round(mitWert.reduce((a, r) => a + gew(r) * r.s.wert!, 0) / sw / 5) * 5;
  return { wert, zuNiedrig: false, einzeln };
}
