// Startseite nach Wunsch (Leon 28.12.): welche Spalten zu sehen sind, was darin steht und in welcher Reihenfolge.
// Gespeichert wird nur, was ausgeblendet ist; was später dazukommt, ist dadurch von selbst zu sehen.
export const SPALTEN = {
  trainer: ['plan', 'faellig', 'fortschritt'],
  rep: ['neue', 'gesamt', 'abdeckung'],
  games: [],
  daten: ['rating', 'sicherungen'],
} as const;
export type Spalte = keyof typeof SPALTEN;
export const PARTIEN_WAHL = [3, 5, 8, 12, 20];

export interface StartWahl {
  /** Spalten von links nach rechts */
  start_folge: string[];
  /** ausgeblendet: Spalte („rep“) oder Inhalt („rep.neue“) */
  start_aus: string[];
}

/** Alle Spalten in der gewählten Reihenfolge; Unbekanntes fällt weg, Fehlendes kommt ans Ende. */
export function folge(w: StartWahl): Spalte[] {
  const alle = Object.keys(SPALTEN) as Spalte[];
  const da = [...new Set(w.start_folge)].filter((x): x is Spalte => alle.includes(x as Spalte));
  return [...da, ...alle.filter((x) => !da.includes(x))];
}

export const inhaltAn = (w: StartWahl, s: Spalte, inhalt: string) => !w.start_aus.includes(`${s}.${inhalt}`);

/** Eine Spalte ohne einen einzigen Inhalt ist auch aus. */
export const spalteAn = (w: StartWahl, s: Spalte) =>
  !w.start_aus.includes(s) && (!SPALTEN[s].length || SPALTEN[s].some((i) => inhaltAn(w, s, i)));

/** Spalte ein- oder ausblenden: gibt die neue Liste `start_aus` zurück. */
export function spalteSetzen(w: StartWahl, s: Spalte, an: boolean): string[] {
  const rest = w.start_aus.filter((x) => x !== s);
  if (!an) return [...rest, s];
  // war jeder Inhalt einzeln abgewählt, kommen alle wieder
  return spalteAn({ ...w, start_aus: rest }, s) ? rest : rest.filter((x) => !x.startsWith(s + '.'));
}

export function inhaltSetzen(w: StartWahl, s: Spalte, inhalt: string, an: boolean): string[] {
  const k = `${s}.${inhalt}`;
  const rest = w.start_aus.filter((x) => x !== k);
  return an ? rest : [...rest, k];
}

/** Spalte um einen Platz nach vorn (-1) oder hinten (1) */
export function verschieben(w: StartWahl, s: Spalte, um: -1 | 1): Spalte[] {
  const f = folge(w);
  const i = f.indexOf(s);
  const j = i + um;
  if (j < 0 || j >= f.length) return f;
  [f[i], f[j]] = [f[j], f[i]];
  return f;
}
