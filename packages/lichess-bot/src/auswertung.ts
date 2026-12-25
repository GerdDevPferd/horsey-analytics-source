// Ergebnisse der gewerteten Partien, getrennt nach Menschen und Bots.

export interface Ergebnis {
  zeit: string;
  konto: string;
  gegner: string;
  bot: boolean;
  /** blitz, rapid oder classical: Lichess führt dafür getrennte Ratings */
  tempo: string;
  stufe: number;
  gegnerRating: number | null;
  /** 1 gewonnen, 0,5 remis, 0 verloren */
  punkte: number;
}

const erwartet = (r: number, gegner: number) => 1 / (1 + 10 ** ((gegner - r) / 400));

/** Rating, bei dem genau diese Punktzahl zu erwarten war, mit 95-%-Bereich; null bei zu wenigen oder nur gleichen Ergebnissen */
export function leistung(l: { gegnerRating: number | null; punkte: number }[]): { rating: number; plusMinus: number } | null {
  const mit = l.filter((x): x is { gegnerRating: number; punkte: number } => x.gegnerRating !== null);
  const summe = mit.reduce((s, x) => s + x.punkte, 0);
  if (mit.length < 5 || summe === 0 || summe === mit.length) return null;
  let a = 0, b = 4000;
  while (b - a > 0.5) {
    const m = (a + b) / 2;
    if (mit.reduce((s, x) => s + erwartet(m, x.gegnerRating), 0) < summe) a = m; else b = m;
  }
  const info = mit.reduce((s, x) => { const p = erwartet(a, x.gegnerRating); return s + p * (1 - p); }, 0);
  return { rating: Math.round(a), plusMinus: Math.round((1.96 * 400) / Math.LN10 / Math.sqrt(info)) };
}

const TEMPO: Record<string, string> = { blitz: 'Blitz', rapid: 'Schnellschach', classical: 'Klassisch' };

/** Eine Zeile je Tempo und Gegnerart, nur Partien der angegebenen Stufe */
export function bericht(alle: Ergebnis[], konto: string, stufe: number): string[] {
  const zeilen: string[] = [];
  for (const tempo of ['rapid', 'blitz', 'classical']) for (const bot of [false, true]) {
    const l = alle.filter((e) => e.konto === konto && e.stufe === stufe && e.tempo === tempo && e.bot === bot);
    if (!l.length) continue;
    const z = (p: number) => l.filter((e) => e.punkte === p).length;
    const r = leistung(l);
    zeilen.push(`${TEMPO[tempo]}, Stufe ${stufe}, gegen ${bot ? 'Bots' : 'Menschen'}: ${l.length} ${l.length === 1 ? 'Partie' : 'Partien'}, ${z(1)} gewonnen, ${z(0.5)} remis, ${z(0)} verloren${r ? `, Leistung etwa ${r.rating} ± ${r.plusMinus}` : ''}`);
  }
  return zeilen;
}
