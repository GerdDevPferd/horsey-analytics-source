// Rechnet die Züge des Rule-Bots neben der Oberfläche: Die Prüfung auf der obersten Stufe dauert bis zu einigen Sekunden (Handy).
import { rechne, type Auftrag } from './regelRechnen';

onmessage = (e: MessageEvent<{ id: number; auftrag: Auftrag }>) => {
  const { id, auftrag } = e.data;
  postMessage({ id, ergebnis: rechne(auftrag) });
};
