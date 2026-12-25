// Rule-Bot für die Oberfläche: rechnet in einem Worker, damit Brett und Knöpfe auch während der Prüfsuche reagieren.
import type { Entscheidung, Pruefung } from '../../packages/regel-engine/src/engine';
import { rechne, type Auftrag } from './regelRechnen';

type Ergebnis = Entscheidung | Pruefung | null;
let worker: Worker | null | undefined;
let naechste = 1;
const offen = new Map<number, { auftrag: Auftrag; fertig: (e: Ergebnis) => void; fehler: (e: unknown) => void }>();

/** ohne Worker (gesperrt oder abgestürzt) hier rechnen */
function hierRechnen(id: number) {
  const o = offen.get(id);
  offen.delete(id);
  if (!o) return;
  try {
    o.fertig(rechne(o.auftrag));
  } catch (e) {
    o.fehler(e);
  }
}

function starte(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./regelBot.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; ergebnis: Ergebnis }>) => {
      offen.get(e.data.id)?.fertig(e.data.ergebnis);
      offen.delete(e.data.id);
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      for (const id of [...offen.keys()]) hierRechnen(id);
    };
  } catch {
    worker = null;
  }
  return worker;
}

function rechnen(auftrag: Auftrag): Promise<Ergebnis> {
  return new Promise((fertig, fehler) => {
    const id = naechste++;
    offen.set(id, { auftrag, fertig, fehler });
    const w = starte();
    if (w) w.postMessage({ id, auftrag });
    else hierRechnen(id);
  });
}

/** Zug des Rule-Bots mit Begründung; null, wenn es keinen legalen Zug gibt */
export const regelZug = (fen: string, stufe: number, verlauf: string[], zufall: boolean) => rechnen({ fen, stufe, verlauf, zufall }) as Promise<Entscheidung | null>;
/** Regel-Check für den eigenen Zug */
export const regelCheck = (fen: string, stufe: number, verlauf: string[], uci: string) => rechnen({ fen, stufe, verlauf, uci }) as Promise<Pruefung>;
