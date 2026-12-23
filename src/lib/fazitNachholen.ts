// Fazitsätze aus gespeicherten Analysen aufnehmen, auch wenn sie in keinem Tab offen sind (Leon 23.12.).
// Bis dahin stand der Satz nur als Kommentar vor dem ersten Zug, und die gespeicherte Analyse kannte ihre Partie nicht:
// Sie wird an den Zügen wiedererkannt, unter den Partien, die schon durchgearbeitet wurden.
import { loadSaved, type Saved } from './analysis';
import { nachspielen, staendeLaden } from './durcharbeiten';
import * as FZ from './fazit.svelte';
import type { GameEntry } from './games';
import { ensureLoaded } from './gamesRun.svelte';
import { hauptlinie } from './review';

export interface Fund {
  a: Saved;
  g: GameEntry;
}
/** Analysen ohne Partie, aber mit Kommentar vor dem ersten Zug, und die Partie dazu; die neueste zuerst */
export function zuordnen(saved: Saved[], partien: GameEntry[]): Fund[] {
  const offen = saved.filter((a) => !a.partie && a.knoten[0]?.c?.trim()).sort((a, b) => b.zeit - a.zeit);
  if (!offen.length) return [];
  const zuege = partien.map((g) => ({ g, v: nachspielen(g.moves) })).filter((x) => x.v.uci.length);
  return offen.flatMap((a) => {
    const linie = hauptlinie(a.knoten).slice(1).map((id) => a.knoten[id].u);
    const x = zuege.find(({ v }) => a.knoten[0].f === v.fens[0] && v.uci.every((u, i) => u === linie[i]));
    return x ? [{ a, g: x.g }] : [];
  });
}

/** trägt fehlende Sätze nach; vorhandene und gelöschte bleiben, wie sie sind */
export async function fazitNachholen(saved?: Saved[]): Promise<Fund[]> {
  const liste = saved ?? (await loadSaved());
  if (!liste.some((a) => !a.partie && a.knoten[0]?.c?.trim())) return [];
  const partien = (await ensureLoaded()).partien;
  const funde = zuordnen(liste, Object.keys(await staendeLaden()).flatMap((id) => partien[id] ?? []));
  for (const { a, g } of funde) await FZ.satzNachtragen(g.id, a.knoten[0].c!, a.zeit * 1000, a.id);
  return funde;
}
