// Zugliste in Spalten wie auf Lichess (Leon 21.12.): Hauptlinie Zeile für Zeile (Nummer | Weiß | Schwarz),
// Kommentare und Varianten als Einschub über die ganze Breite dazwischen. Für Analyse und Editor.
export type SpZeile<T> = { art: 'z'; nr: number; w: T | null; b: T | null } | { art: 'e'; nach: T; vars: T[]; kom: string };

export interface SpZugriff<T> {
  kids: (n: T) => T[];
  /** in dieser Stellung (vor dem nächsten Zug) ist Weiß am Zug */
  weissAmZug: (n: T) => boolean;
  /** Zugnummer des nächsten Zugs */
  nummer: (n: T) => number;
  /** Kommentar nach dem Zug, der zu n führte ('' = keiner oder ausgeblendet) */
  kom: (n: T) => string;
}

export function spaltenZeilen<T>(start: T, z: SpZugriff<T>, max = 3000): SpZeile<T>[] {
  const out: SpZeile<T>[] = [];
  let offen: { art: 'z'; nr: number; w: T | null; b: T | null } | null = null;
  let cur = start;
  for (let i = 0; i < max; i++) {
    const k = z.kids(cur);
    if (!k.length) break;
    const [main, ...alts] = k;
    const weiss = z.weissAmZug(cur);
    if (weiss || !offen) {
      offen = { art: 'z', nr: z.nummer(cur), w: weiss ? main : null, b: weiss ? null : main };
      out.push(offen);
    } else offen.b = main;
    if (!weiss) offen = null;
    const kom = z.kom(main);
    if (alts.length || kom) {
      out.push({ art: 'e', nach: main, vars: alts, kom });
      offen = null;
    }
    cur = main;
  }
  return out;
}
