// Aufbau der Endspiellektionen (Leon 30.12.: didaktisch neu, mit Vorübungen und gleichmäßiger Steigerung).
export type T = { de: string; en: string };
export const t = (de: string, en: string): T => ({ de, en });

/** Markierungen auf dem Brett */
export interface Marken {
  /** Pfeile als Zugpaare, z. B. 'f4d5' (grün) */
  pfeile?: string[];
  /** hervorgehobene Felder (grüne Kreise) */
  felder?: string[];
  /** rote Kreise: dort darf der König nicht hin / Felder, die verloren gehen */
  rot?: string[];
}
export interface Bild extends Marken {
  fen: string;
}

/** ein Zug einer geführten Zugfolge: Aufgabe dazu, dein Zug, Antwort des Gegners (beides SAN) */
export interface Zugschritt {
  t?: T;
  z: string;
  a?: string;
}

/**
 * Ein Schritt einer Lektion. Am Zug ist immer die Seite, die du spielst.
 * spiel: gegen die Tablebase ausspielen · folge: vorgegebene Zugfolge Zug für Zug mitspielen ·
 * felder: Felder auf dem Brett anklicken · wahl: Frage mit Antworten
 */
export interface Uebung {
  /** fest, denn darunter liegt der Fortschritt; Ziffern = Stellungen aus der Zeit vor den Stufen. Fehlt bei neuen Stellungen */
  id?: string;
  art?: 'spiel' | 'folge' | 'felder' | 'wahl';
  /** 1 verstehen, 2 üben, 3 meistern */
  stufe?: 1 | 2 | 3;
  fen: string;
  ziel: 'gewinn' | 'remis';
  /** Erklärung zu diesem Schritt (einfaches HTML), steht über der Aufgabe */
  text?: T;
  /** kurzer Auftrag */
  auftrag?: T;
  /** Hilfslinien auf dem Brett, nur bis zum ersten Zug */
  marken?: Marken;
  /** nach dem Lösen: was man mitnimmt */
  schluss?: T;

  /** spiel: matt in höchstens so vielen Zügen */
  matt?: number;
  /** spiel: geschafft, sobald der gegnerische König nach deinem Zug auf einem dieser Felder steht */
  koenigAuf?: string[];
  /** spiel: geschafft, sobald dein König eines dieser Felder erreicht */
  ichAuf?: string[];
  /** spiel, remis: so viele Züge halten (sonst HALTEN) */
  halten?: number;

  folge?: Zugschritt[];
  /** felder: alle diese Felder anklicken */
  richtig?: string[];
  antworten?: T[];
  /** wahl: Nummer der richtigen Antwort */
  loesung?: number;
}

export interface Lektion {
  id: string;
  titel: T;
  /** das Prinzip kurz, in einfachem HTML (<p>, <b>, <ul>); Einzelheiten stehen bei den Schritten */
  prinzip: T;
  bild?: Bild;
  /** wann ein Gewinn als geschafft gilt: Matt setzen oder sicher umwandeln */
  bis: 'matt' | 'umwandlung';
  /** nach Stufe sortiert, innerhalb der Stufe von leicht nach schwer */
  uebungen: Uebung[];
}

export interface Kapitel {
  id: string;
  titel: T;
  einleitung: T;
  /** passender Abschnitt bei Lichess Practice (nur Link, Inhalte dort gehören Lichess) */
  lichess?: string;
  lektionen: Lektion[];
}
