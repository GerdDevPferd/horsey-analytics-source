// Auswertung › Zeit: Sieges- und Niederlagenserien (Leon 29.12.). Ein Remis beendet beide. Fernschach zählt nicht: Dort laufen
// viele Partien nebeneinander, eine Reihenfolge gibt es nicht. Bei gleich langen Serien gilt die neueste.
import { ownResult, type GameEntry } from './games';
import { tempoVon } from './lc';

export interface Serie {
  /** S = Siege, N = Niederlagen, R = Remis (nur als aktuelle Serie) */
  art: 'S' | 'R' | 'N';
  n: number;
  erste: GameEntry;
  letzte: GameEntry;
}
export interface Serien {
  aktuell: Serie;
  siege: Serie | null;
  niederlagen: Serie | null;
}
export function serien(alle: GameEntry[]): Serien | null {
  const l = alle.filter((g) => g.zeit_ms && ownResult(g) && tempoVon(g) !== 'Correspondence').sort((a, b) => a.zeit_ms - b.zeit_ms);
  let jetzt = null as Serie | null;
  const best: Record<'S' | 'R' | 'N', Serie | null> = { S: null, R: null, N: null };
  for (const g of l) {
    const art = ownResult(g) as Serie['art'];
    jetzt = jetzt?.art === art ? { ...jetzt, n: jetzt.n + 1, letzte: g } : { art, n: 1, erste: g, letzte: g };
    if (jetzt.n >= (best[art]?.n ?? 0)) best[art] = jetzt;
  }
  return jetzt && { aktuell: jetzt, siege: best.S, niederlagen: best.N };
}
