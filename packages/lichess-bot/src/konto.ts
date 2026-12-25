// Ein Bot-Konto: Herausforderungen annehmen oder ablehnen und Partien starten.
import { Lichess, LichessFehler, warte, wartezeit } from './lichess';
import { spiele, type Wunsch } from './partie';

export interface Herausforderung {
  id: string;
  challenger: { id: string; name: string; title?: string | null } | null;
  variant: { key: string };
  rated: boolean;
  timeControl: { type: string; limit?: number; increment?: number };
}
type Ereignis =
  | { type: 'challenge' | 'challengeCanceled' | 'challengeDeclined'; challenge: Herausforderung }
  | { type: 'gameStart' | 'gameFinish'; game: { gameId: string } };

export interface KontoEinstellung {
  name: string;
  token: string;
  /** feste Stufe für gewertete Partien; null = nur freie Partien */
  gewerteteStufe: number | null;
  /** Stufe, mit der freie Partien beginnen */
  freieStufe: number;
  /** auch in gewerteten Partien jeden Zug von selbst erklären; fehlt = nein */
  erklaereGewertet?: boolean;
}

/** Ablehnungsgrund nach der Lichess-API oder null = annehmen */
export function ablehnen(h: Herausforderung, gewerteteStufe: number | null, voll: boolean): string | null {
  if (h.variant.key !== 'standard' && !(h.variant.key === 'fromPosition' && !h.rated)) return 'standard';
  if (h.timeControl.type !== 'clock') return 'tooSlow';
  const { limit = 0, increment = 0 } = h.timeControl;
  // Bullet lohnt nicht: dort entscheidet die Leitung, nicht die Spielstärke
  if (limit + 40 * increment < 180) return 'tooFast';
  if (limit > 1800 || increment > 30) return 'tooSlow';
  // Gegen andere Bots nur frei, damit das Rating die Stärke gegen Menschen zeigt
  if (h.rated && (gewerteteStufe === null || h.challenger?.title === 'BOT')) return 'casual';
  if (voll) return 'later';
  return null;
}

/** Freie Plätze, gemeinsam für alle Konten: angenommene Herausforderungen zählen schon mit */
export class Plaetze {
  private belegt = new Set<string>();
  /** true, sobald das Programm nach den laufenden Partien enden soll */
  schluss = false;
  constructor(readonly anzahl: number) {}
  get voll() { return this.schluss || this.belegt.size >= this.anzahl; }
  get laufend() { return this.belegt.size; }
  nimm(id: string) { this.belegt.add(id); }
  gib(id: string) { this.belegt.delete(id); }
}

export interface KontoOpt {
  konto: KontoEinstellung;
  lichess: Lichess;
  engine: string;
  hoechste: number;
  plaetze: Plaetze;
  wuensche: { lies: (gegner: string) => Wunsch; merke: (gegner: string, neu: Wunsch) => void };
  melde: (s: string) => void;
  ende: AbortSignal;
}

/** Läuft, bis `ende` ausgelöst wird oder Lichess den Token ablehnt. */
export async function bediene(o: KontoOpt): Promise<void> {
  const { konto, lichess, plaetze } = o;
  const partien = new Map<string, Promise<void>>();

  const starte = (id: string) => {
    if (partien.has(id)) return;
    plaetze.nimm(id);
    partien.set(id, spiele({
      lichess, id, engine: o.engine, ich: konto.name, hoechste: o.hoechste,
      gewertet: Math.min(konto.gewerteteStufe ?? konto.freieStufe, o.hoechste),
      frei: konto.freieStufe, erklaereGewertet: konto.erklaereGewertet ?? false,
      wunsch: o.wuensche.lies, merke: o.wuensche.merke, melde: o.melde,
    }).catch((e) => o.melde(`Fehler in Partie ${id}: ${(e as Error).message}`)).finally(() => { partien.delete(id); plaetze.gib(id); }));
  };

  const pruefe = async (h: Herausforderung) => {
    if (h.challenger?.id === konto.name.toLowerCase()) return;
    const grund = ablehnen(h, konto.gewerteteStufe, plaetze.voll);
    const von = h.challenger?.name ?? 'Unbekannt';
    try {
      if (grund) {
        o.melde(`Herausforderung von ${von} abgelehnt (${grund})`);
        await lichess.anfrage('POST', `/api/challenge/${h.id}/decline`, { reason: grund });
        return;
      }
      plaetze.nimm(h.id);
      // Kommt die Partie nicht zustande, wird der Platz wieder frei
      setTimeout(() => { if (!partien.has(h.id)) plaetze.gib(h.id); }, 60_000).unref();
      await lichess.anfrage('POST', `/api/challenge/${h.id}/accept`);
    } catch (e) {
      if (!partien.has(h.id)) plaetze.gib(h.id);
      o.melde(`Herausforderung von ${von}: ${(e as Error).message}`);
    }
  };

  let kurz = 0;
  for (let versuch = 0; !o.ende.aborted; versuch++) {
    const seit = Date.now();
    let fehler: unknown;
    try {
      let verbunden = false;
      for await (const e of lichess.stream<Ereignis>('/api/stream/event', o.ende)) {
        if (!verbunden) { verbunden = true; versuch = 0; }
        if (e.type === 'gameStart') starte(e.game.gameId);
        else if (e.type === 'challenge') void pruefe(e.challenge);
        else if (e.type === 'challengeCanceled' && !partien.has(e.challenge.id)) plaetze.gib(e.challenge.id);
      }
    } catch (e) { fehler = e; }
    if (o.ende.aborted) break;
    if (fehler instanceof LichessFehler && (fehler.status === 401 || fehler.status === 403)) {
      o.melde(fehler.status === 401 ? 'Lichess kennt den Token nicht mehr. Bitte einen neuen anlegen und das Konto noch einmal hinzufügen.' : 'Dem Token fehlt das Recht „Play games with the bot API“ (bot:play), oder das Konto ist kein Bot-Konto.');
      break;
    }
    kurz = Date.now() - seit < 10_000 ? kurz + 1 : 0;
    if (kurz === 4) o.melde('Die Verbindung bricht ständig ab. Läuft das Programm vielleicht zweimal?');
    o.melde(`Verbindung unterbrochen, verbinde neu${fehler ? ` (${(fehler as Error).message})` : ''}`);
    await warte(wartezeit(lichess, fehler, versuch));
  }
  await Promise.all(partien.values());
}
