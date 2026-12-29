// Buchleser: Rechenarbeit im Worker, damit Blättern und Brett flüssig bleiben. Ohne Worker (gesperrt) hier rechnen.
import type { Auftraege } from './buchRechnen';

let worker: Worker | null | undefined;
let naechste = 1;
const offen = new Map<number, { art: keyof Auftraege; wert: unknown; ok: (x: never) => void; nein: (e: unknown) => void }>();

async function hier(id: number) {
  const o = offen.get(id);
  offen.delete(id);
  if (!o) return;
  try {
    const { AUFTRAEGE } = await import('./buchRechnen');
    o.ok(AUFTRAEGE[o.art](o.wert as never) as never);
  } catch (e) {
    o.nein(e);
  }
}
function starte(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./buch.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; ergebnis?: never; fehler?: string }>) => {
      const o = offen.get(e.data.id);
      offen.delete(e.data.id);
      if (e.data.fehler !== undefined) o?.nein(new Error(e.data.fehler));
      else o?.ok(e.data.ergebnis as never);
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      for (const id of [...offen.keys()]) hier(id);
    };
  } catch {
    worker = null;
  }
  return worker;
}
export function rechnen<A extends keyof Auftraege>(art: A, wert: Parameters<Auftraege[A]>[0]): Promise<ReturnType<Auftraege[A]>> {
  return new Promise((ok, nein) => {
    const id = naechste++;
    offen.set(id, { art, wert, ok: ok as (x: never) => void, nein });
    const w = starte();
    if (w) w.postMessage({ id, art, wert });
    else hier(id);
  });
}
