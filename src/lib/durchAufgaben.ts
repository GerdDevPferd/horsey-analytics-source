// „Partie durcharbeiten“, Schritte 4 und 5: Taktiken und Endspiele einer einzelnen Partie. Gesucht wird wie in den
// Trainer-Tabs und gespeichert in deren Datenbank; schon durchsuchte Partien werden nur nachgeschlagen.
import * as ES from './endgames';
import * as TK from './tactics';
import type { GameEntry } from './games';

export interface PartieAufgaben {
  taktik: TK.Aufgabe[];
  endspiel: ES.EsAufgabe[];
  /** Es wurde gesucht, die Trainer-Tabs müssen neu laden */
  neu: boolean;
}
/** Die beim Review gerechneten Werte wie eine Lichess-Analyse mitgeben, sonst bewertet die Suche alles noch einmal */
export function mitWerten(g: GameEntry, n: number): GameEntry {
  if (g.evals?.length) return g;
  const evals = Array.from({ length: n }, (_, i) => g.evals_lokal?.[i + 1]);
  return evals.every((x) => x !== undefined) ? { ...g, evals: evals as number[] } : g;
}

/** Taktiken der Partie nach den Einstellungen des Taktik-Tabs. „Streng“ ließe höchstens eine je Partie übrig, hier gilt
 *  dann „Mittel“. Einzügige Taktiken an Stellen, die schon Blunder oder besserer Zug waren, wären doppelt. */
export function taktikenWaehlen(d: TK.TacticsData, s: TK.TkSettings, id: string, schonDran: ReadonlySet<number>): TK.Aufgabe[] {
  const eigene: TK.TacticsData = { ...d, aufgaben: Object.fromEntries(Object.entries(d.aufgaben).filter(([, a]) => a.partie === id)) };
  return TK.visible(eigene, { ...s, stufe: s.stufe === 'streng' ? 'mittel' : s.stufe })
    .filter((a) => s.arten.includes(a.art) && !(a.loesung.length === 1 && schonDran.has(a.halbzug)))
    .sort((a, b) => a.halbzug - b.halbzug);
}

/** null = abgebrochen */
export async function aufgabenHolen(g: GameEntry, n: number, schonDran: ReadonlySet<number>, ev: ES.Ev, abbruch: () => boolean): Promise<PartieAufgaben | null> {
  const p = mitWerten(g, n);
  const deps = { ev, aborted: abbruch, progress: () => {}, save: async () => {} };
  let neu = false;
  let tk = await TK.loadTactics();
  if (!(g.id in tk.partien)) {
    const d: TK.TacticsData = { partien: {}, aufgaben: {}, geloescht: tk.geloescht };
    await TK.search([p], d, deps);
    if (abbruch()) return null;
    // Während der Suche kann im Taktik-Tab etwas gelöscht oder importiert worden sein
    tk = await TK.loadTactics();
    for (const id of Object.keys(d.aufgaben)) if (id in tk.geloescht) delete d.aufgaben[id];
    tk = { ...tk, partien: { ...tk.partien, ...d.partien }, aufgaben: { ...tk.aufgaben, ...d.aufgaben } };
    await TK.saveTactics(tk);
    neu = true;
  }
  let es = await ES.loadEndgames();
  if (!(g.id in es.partien)) {
    const d: ES.EsData = { partien: {}, aufgaben: {}, geloescht: es.geloescht };
    await ES.search([p], d, deps);
    if (abbruch()) return null;
    es = await ES.loadEndgames();
    for (const id of es.geloescht) delete d.aufgaben[id];
    es = { ...es, partien: { ...es.partien, ...d.partien }, aufgaben: { ...es.aufgaben, ...d.aufgaben } };
    await ES.saveEndgames(es);
    neu = true;
  }
  return {
    taktik: taktikenWaehlen(tk, await TK.loadTkSettings(), g.id, schonDran),
    endspiel: Object.values(es.aufgaben).filter((a) => a.partie === g.id).sort((a, b) => a.halbzug - b.halbzug),
    neu,
  };
}
