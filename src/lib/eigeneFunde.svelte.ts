// Endspiele der eigenen Partien für „Für dich zuerst“, einmal für Lektionen und Praxis (Rechnung: lib/endspielEigene.ts)
import { loadEndgames } from './endgames';
import { fundDerPartie, mitAufgabe, type Fund } from './endspielEigene';
import type { GameEntry } from './games';
import { ensureLoaded, run } from './gamesRun.svelte';
import { imZeitraum } from './lc';

let liste = $state.raw<{ g: GameEntry; f: Fund }[]>([]);
export const funde = () => liste;

let nr = 0;
/** in einem $effect aufrufen: sucht neu, sobald sich Partien, Zeitraum oder Konten ändern */
export function sucheFunde() {
  const { von, bis } = run.lc;
  const daten = run.data;
  void run.version;
  void (async () => {
    const mein = ++nr;
    if (!daten) return void ensureLoaded();
    const partien = Object.values(daten.partien).filter((g) => imZeitraum(g, von, bis));
    const jeAufgabe = new Map(Object.values((await loadEndgames()).aufgaben).map((a) => [a.partie, a]));
    const l: typeof liste = [];
    for (let i = 0; i < partien.length; i++) {
      const f = fundDerPartie(partien[i]);
      if (f) l.push({ g: partien[i], f: mitAufgabe(partien[i], f, jeAufgabe.get(partien[i].id)) });
      // beim ersten Mal rund 1 ms je Partie: zwischendurch die Bedienung dranlassen
      if (i % 25 === 24) await new Promise((r) => setTimeout(r));
      if (mein !== nr) return;
    }
    liste = l;
  })();
}
