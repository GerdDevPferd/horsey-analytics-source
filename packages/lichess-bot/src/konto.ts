// Ein Bot-Konto: Herausforderungen annehmen oder ablehnen und Partien starten.
import { Lichess, LichessFehler, warte, wartezeit } from './lichess';
import { spiele, type Wunsch } from './partie';
import { Suche, type SucheStand } from './suche';
import type { Ergebnis } from './auswertung';
import type { MenschPartie } from './menschen';
import { liesStufen, Messung, MESS_PARTIEN, type MessStand } from './messung';

export interface Herausforderung {
  id: string;
  challenger: { id: string; name: string; title?: string | null } | null;
  variant: { key: string };
  rated: boolean;
  timeControl: { type: string; limit?: number; increment?: number };
}
type Ereignis =
  | { type: 'challenge' | 'challengeCanceled' | 'challengeDeclined'; challenge: Herausforderung & { declineReasonKey?: string } }
  | { type: 'gameStart' | 'gameFinish'; game: { gameId: string } };

/** Voreinstellung der Tagesgrenze (Leon 25.12.); der Abstand zu 100 lässt Platz für Neustarts und fremde Zählweise */
export const BOT_PARTIEN = 70;
/** Mehr Partien zwischen Bots lässt Lichess am Tag nicht zu */
export const LICHESS_BOT_PARTIEN = 100;
/** Schnellschach und Blitz, denn in beiden nimmt der Bot auch Menschen an */
export const BEDENKZEITEN = '10+0, 5+0';

export interface KontoEinstellung {
  name: string;
  token: string;
  /** feste Stufe für gewertete Partien; null = nur freie Partien */
  gewerteteStufe: number | null;
  /** Stufe, mit der freie Partien beginnen */
  freieStufe: number;
  /** auch in gewerteten Partien jeden Zug von selbst erklären; fehlt = nein */
  erklaereGewertet?: boolean;
  /** erklärt in gewerteten Partien im Zuschauerraum; fehlt = alle. Menschen zeigt Lichess diesen Chat
   *  während der Partie nicht, Programme von Bots bekommen ihn geschickt: dort erst nach ihrer Antwort */
  zuschauer?: 'alle' | 'menschen' | 'aus';
  /** sucht im Leerlauf selbst gewertete Partien gegen Bots; fehlt = noch nicht gefragt */
  sucheBots?: boolean;
  /** höchstens so viele Partien gegen Bots in 24 Stunden (Lichess erlaubt 100); fehlt = 70 */
  botPartienAmTag?: number;
  /** Herausforderungen anderer Bots, wenn botPartienAmTag erreicht ist; annehmen gilt bis zur Grenze von Lichess. fehlt = ablehnen */
  nachTagesgrenze?: 'ablehnen' | 'annehmen';
  /** Bedenkzeiten dieser Partien, Minuten+Sekunden, mit Komma getrennt; fehlt = 10+0 und 5+0 */
  bedenkzeit?: string;
  /** misst diese Stufen in ungewerteten Partien gegen Bots, mit Komma getrennt; '' = nein, fehlt = noch nicht gefragt */
  messStufen?: string;
  /** so viele Messpartien je Stufe; fehlt = 20 */
  messPartien?: number;
}

/** Ablehnungsgrund nach der Lichess-API oder null = annehmen. bots: nur gesetzt, wenn das Konto gewertet gegen Bots spielt */
export function ablehnen(h: Herausforderung, gewerteteStufe: number | null, voll: boolean, bots?: { voll: boolean }): string | null {
  if (h.variant.key !== 'standard' && !(h.variant.key === 'fromPosition' && !h.rated)) return 'standard';
  if (h.timeControl.type !== 'clock') return 'tooSlow';
  const { limit = 0, increment = 0 } = h.timeControl;
  // Bullet lohnt nicht: dort entscheidet die Leitung, nicht die Spielstärke
  if (limit + 40 * increment < 180) return 'tooFast';
  if (limit > 1800 || increment > 30) return 'tooSlow';
  const bot = h.challenger?.title === 'BOT';
  // Ohne Bot-Suche gegen andere Bots nur frei, damit das Rating die Stärke gegen Menschen zeigt
  if (h.rated && (gewerteteStufe === null || (bot && !bots))) return 'casual';
  // Mit Bot-Suche bleibt ein Platz für Menschen frei
  if (voll || (bot && bots?.voll)) return 'later';
  return null;
}

/** Freie Plätze, gemeinsam für alle Konten: angenommene Herausforderungen zählen schon mit */
export class Plaetze {
  private belegt = new Set<string>();
  private zuletzt = Date.now();
  /** true, sobald das Programm nach den laufenden Partien enden soll */
  schluss = false;
  constructor(readonly anzahl: number) {}
  get voll() { return this.schluss || this.belegt.size >= this.anzahl; }
  get laufend() { return this.belegt.size; }
  /** Darf noch eine Bot-Partie dazu? Einer der Plätze bleibt immer für Menschen frei; offene Herausforderungen belegen schon einen. */
  get platzFuerBot() { return !this.schluss && this.belegt.size < this.anzahl - 1; }
  /** Seit so vielen Millisekunden hat keine Partie begonnen oder geendet */
  ruheSeit(ms: number) { return Date.now() - this.zuletzt >= ms; }
  nimm(id: string) { this.belegt.add(id); this.zuletzt = Date.now(); }
  gib(id: string) { if (this.belegt.delete(id)) this.zuletzt = Date.now(); }
}

export interface KontoOpt {
  konto: KontoEinstellung;
  lichess: Lichess;
  engine: string;
  hoechste: number;
  plaetze: Plaetze;
  wuensche: { lies: (gegner: string) => Wunsch; merke: (gegner: string, neu: Wunsch) => void };
  /** eigene Konten, gegen die nie gespielt wird */
  eigene: string[];
  suche: { stand: SucheStand; speichere: () => void };
  messung: { stand: MessStand; speichere: () => void; bereit: () => boolean };
  ergebnisNeu: (id: string, e: Ergebnis) => void;
  /** eine Partie gegen einen Menschen ist zu Ende */
  menschNeu?: (id: string, p: Omit<MenschPartie, 'link'>) => void;
  melde: (s: string) => void;
  ende: AbortSignal;
}

/** Läuft, bis `ende` ausgelöst wird oder Lichess den Token ablehnt. */
export async function bediene(o: KontoOpt): Promise<void> {
  const { konto, lichess, plaetze } = o;
  const partien = new Map<string, Promise<void>>();

  // Auch ohne Suche, damit eine laufende Messpartie nach einem Neustart auf ihrer Stufe weitergeht
  const messung = new Messung({ ...o.messung, stufen: liesStufen(konto.messStufen ?? '', o.hoechste) ?? [], partien: konto.messPartien ?? MESS_PARTIEN, melde: o.melde });
  const suche = konto.sucheBots && konto.gewerteteStufe !== null && plaetze.anzahl > 1
    ? new Suche({ ich: konto.name, eigene: o.eigene, lichess, plaetze, stufe: konto.gewerteteStufe, bedenkzeit: konto.bedenkzeit ?? BEDENKZEITEN, amTag: konto.botPartienAmTag ?? BOT_PARTIEN, stand: o.suche.stand, messung, speichere: o.suche.speichere, melde: o.melde })
    : null;
  if (konto.sucheBots && !suche) o.melde(konto.gewerteteStufe === null ? 'Er sucht keine Bots, weil gewerteteStufe auf null steht.' : 'Er sucht keine Bots, weil gleichzeitigePartien auf 1 steht: Der einzige Platz bleibt für Menschen frei.');

  const starte = (id: string) => {
    if (partien.has(id)) return;
    plaetze.nimm(id);
    partien.set(id, spiele({
      lichess, id, engine: o.engine, ich: konto.name, hoechste: o.hoechste,
      gewertet: Math.min(konto.gewerteteStufe ?? konto.freieStufe, o.hoechste),
      frei: konto.freieStufe, erklaereGewertet: konto.erklaereGewertet ?? false, zuschauer: konto.zuschauer ?? 'alle',
      wunsch: o.wuensche.lies, merke: o.wuensche.merke, melde: o.melde,
      messStufe: (gegner) => messung.beginnt(id, gegner),
      beginnt: (gegner, bot) => { if (bot) suche?.beginnt(id, gegner); },
      fertig: (e) => {
        if (e.punkte === null) { messung.fertig(id, null); if (e.bot) suche?.abgebrochen(e.gegner); return; }
        const ergebnis: Ergebnis = { zeit: new Date().toISOString(), konto: konto.name, gegner: e.gegner, bot: e.bot, tempo: e.tempo, stufe: e.stufe, gegnerRating: e.gegnerRating, punkte: e.punkte };
        if (!e.bot) o.menschNeu?.(id, {
          zeit: new Date(e.beginn).toISOString(), gegner: e.gegner, gegnerRating: e.gegnerRating, gewertet: e.gewertet,
          ergebnis: e.punkte === 1 ? 'gewonnen' : e.punkte === 0 ? 'verloren' : 'remis', farbe: e.weiss ? 'weiß' : 'schwarz', bedenkzeit: e.bedenkzeit, tempo: e.tempo, stufe: e.stufe,
        });
        if (e.gewertet) o.ergebnisNeu(id, ergebnis); else messung.fertig(id, ergebnis);
      },
    }).catch((e) => o.melde(`Fehler in Partie ${id}: ${(e as Error).message}`)).finally(() => { partien.delete(id); plaetze.gib(id); }));
  };

  const pruefe = async (h: Herausforderung) => {
    if (h.challenger?.id === konto.name.toLowerCase()) return;
    const tagVoll = !!suche && suche.heute() >= (konto.nachTagesgrenze === 'annehmen' ? LICHESS_BOT_PARTIEN : konto.botPartienAmTag ?? BOT_PARTIEN);
    const grund = ablehnen(h, konto.gewerteteStufe, plaetze.voll, suche ? { voll: !plaetze.platzFuerBot || tagVoll } : undefined);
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

  let online = false;
  const takt = suche && setInterval(() => { if (online && !o.ende.aborted) void suche.schritt((id) => partien.has(id)); }, Math.min(1000, lichess.zeiten.leerlauf));

  let kurz = 0;
  for (let versuch = 0; !o.ende.aborted; versuch++) {
    const seit = Date.now();
    let fehler: unknown;
    try {
      for await (const e of lichess.stream<Ereignis>('/api/stream/event', o.ende, () => { online = true; versuch = 0; })) {
        if (e.type === 'gameStart') starte(e.game.gameId);
        else if (e.type === 'challenge') void pruefe(e.challenge);
        else if (e.type === 'challengeDeclined') suche?.abgelehnt(e.challenge.id, e.challenge.declineReasonKey);
        else if (e.type === 'challengeCanceled' && !partien.has(e.challenge.id)) plaetze.gib(e.challenge.id);
      }
    } catch (e) { fehler = e; }
    online = false;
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
  if (takt) clearInterval(takt);
  await Promise.all(partien.values());
}
