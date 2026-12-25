// Bis wohin die Partien eines Kontos lückenlos geladen sind (Leon 25.12.: seit August fehlten rund 450 Partien).
// Vorher merkte sich der Partien-Check nur die neueste Partie: Ältere Chess.com-Partien kamen nie nach, und was bei
// einem Fehler oder Abbruch fehlte, blieb für immer weg.
export interface Ladestand {
  /** von `ab` bis `bis` (ms) ist alles da */
  ab: number;
  bis: number;
  /** Filter beim Laden (Zeitformate, nur gewertet); bei anderen Filtern gilt der Stand nicht */
  art: string;
}
/** Partien nach `nach` (0 = nur die neuesten) und bis einschließlich `vor` */
export interface Abschnitt {
  nach: number;
  vor?: number;
}

/** Was fehlt noch? von = Beginn des Zeitraums (0 = keiner gewählt), alt = neueste Partie aus Beständen ohne Ladestand */
export function fehlend(stand: Ladestand | undefined, von: number, alt: number, art: string): Abschnitt[] {
  if (!von) return [{ nach: stand?.bis ?? alt }];
  if (!stand || stand.art !== art) return [{ nach: von - 1 }];
  return [{ nach: stand.bis }, ...(von < stand.ab ? [{ nach: von - 1, vor: stand.ab - 1 }] : [])];
}

/** Liegt der Beginn des Zeitraums vor dem, was da ist? */
export const reichtNicht = (stand: Ladestand | undefined, von: number, art: string) => !!von && (!stand || stand.art !== art || von < stand.ab);

/** Stand, nachdem ein Abschnitt ganz geladen ist. zeiten = Zeiten der geladenen Partien */
export function geladen(stand: Ladestand | undefined, a: Abschnitt, alt: number, art: string, zeiten: number[]): Ladestand | undefined {
  const neueste = zeiten.reduce((x, z) => Math.max(x, z), 0);
  if (a.vor !== undefined) return stand && { ...stand, ab: a.nach + 1 };
  if (!a.nach) return zeiten.length ? { ab: zeiten.reduce((x, z) => Math.min(x, z)), bis: neueste, art } : undefined;
  if (stand && a.nach === stand.bis) return { ...stand, bis: Math.max(stand.bis, neueste) };
  if (a.nach === alt) return stand; // alter Bestand ohne Zeitraum: ob davor etwas fehlt, ist unbekannt
  return { ab: a.nach + 1, bis: Math.max(neueste, alt, a.nach + 1), art };
}

type Staende = Record<string, Ladestand>;
/** Abgleich zweier Geräte: Überlappen sich die Zeiträume, ist beides zusammen lückenlos, sonst gilt der neuere. */
export function staendeZusammen(a: Staende = {}, b: Staende = {}): Staende {
  const out = { ...b, ...a };
  for (const k in a) {
    const [x, y] = [a[k], b[k]];
    if (!y || x.art !== y.art) continue;
    out[k] = x.ab <= y.bis && y.ab <= x.bis ? { ...x, ab: Math.min(x.ab, y.ab), bis: Math.max(x.bis, y.bis) } : x.bis >= y.bis ? x : y;
  }
  return out;
}
