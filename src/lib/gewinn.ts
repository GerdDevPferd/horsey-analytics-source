// Gewinnchance aus der Stockfish-Bewertung (Formel von Lichess), eine Stelle für die ganze App.
/** in Prozent für die Seite, aus deren Sicht cp gilt; `grenze`: höchstens so viele Centipawns zählen */
export const gewinnchance = (cp: number, grenze = Infinity) => 100 / (1 + Math.exp(-0.00368208 * Math.max(-grenze, Math.min(grenze, cp))));
