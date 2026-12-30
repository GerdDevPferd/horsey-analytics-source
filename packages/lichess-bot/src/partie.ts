// Eine Partie von Anfang bis Ende: Stand mitlesen, ziehen, auf den Chat antworten.
import { Lichess, LichessFehler, warte, wartezeit } from './lichess';
import { Maschine, type Antwort } from './maschine';
import { Chess, normalizeMove } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { lies, teile, TEXT, type Sprache } from './chat';
import { ABGEBROCHEN, bedenkzeit } from './menschen';

interface Spieler { id?: string; name?: string; title?: string | null; rating?: number; aiLevel?: number }
interface Stand { type: 'gameState'; moves: string; status: string; winner?: string; /** Restzeit in Millisekunden */ wtime?: number; btime?: number }
interface Voll { type: 'gameFull'; rated: boolean; speed?: string; clock?: { initial: number; increment: number } | null; createdAt?: number; white: Spieler; black: Spieler; initialFen: string; state: Stand }
interface Zeile { type: 'chatLine'; room: string; username: string; text: string }
type Ereignis = Voll | Stand | Zeile | { type: 'opponentGone' };

/** Was ein Gegner im Chat eingestellt hat; gilt auch für seine nächsten Partien */
export interface Wunsch { stufe?: number; ruhig?: boolean }

export interface PartieOpt {
  lichess: Lichess;
  engine: string;
  id: string;
  /** eigener Kontoname */
  ich: string;
  hoechste: number;
  /** Stufe für gewertete Partien */
  gewertet: number;
  /** Stufe, mit der freie Partien beginnen, wenn der Gegner noch keine gewählt hat */
  frei: number;
  /** auch in gewerteten Partien jeden Zug von selbst erklären */
  erklaereGewertet: boolean;
  /** wo gewertete Partien im Zuschauerraum erklärt werden */
  zuschauer: 'alle' | 'menschen' | 'aus';
  /** was der Gegner früher eingestellt hat, und Merken einer neuen Wahl */
  wunsch: (gegner: string) => Wunsch;
  merke: (gegner: string, neu: Wunsch) => void;
  melde: (s: string) => void;
  /** Stufe, falls diese ungewertete Partie eine Messpartie ist; dann gilt sie fest */
  messStufe?: (gegner: string) => number | undefined;
  /** Gegner steht fest */
  beginnt: (gegner: string, bot: boolean, tempo: string) => void;
  /** Partie zu Ende; punkte null = abgebrochen */
  fertig: (e: { gegner: string; bot: boolean; gewertet: boolean; tempo: string; stufe: number; gegnerRating: number | null; punkte: number | null; weiss: boolean; bedenkzeit: string | null; beginn: number }) => void;
}

/** In Zeitnot rechnet er weniger Züge voraus: unter 30 s wie Stufe 12, unter 10 s wie Stufe 11. Sonst verlöre er im Bullet oder auf einem
 *  gerade ausgelasteten PC durch die Uhr (3 von 182 Partien der Stufe 13 hätten vom 27. bis 30.12. bei 2+1 zu viel Zeit gebraucht) */
export const stufeNachUhr = (stufe: number, rest: number | undefined) => rest === undefined ? stufe : Math.min(stufe, rest < 10_000 ? 11 : rest < 30_000 ? 12 : stufe);

const LAEUFT = new Set(['created', 'started']);

/** Bremst Lichess den Chat, schweigen alle Partien eine Weile */
let chatPauseBis = 0;
/** Lichess verwirft mehr als 5 Nachrichten in 10 s je Konto, über alle Partien und beide Räume zusammen */
let letzteNachricht = 0;
const ALLE_PARTIEN = 2_500;
type Raum = 'player' | 'spectator';

/** Kurzschrift des Zugs nach dieser Zugfolge, z. B. „Nf3“ bzw. „Sf3“ */
export function kurzschrift(startFen: string, zuege: string[], zug: string, sprache: Sprache): string {
  const pos = startFen === 'startpos' ? Chess.default() : Chess.fromSetup(parseFen(startFen).unwrap()).unwrap();
  for (const u of zuege) pos.play(normalizeMove(pos, parseUci(u)!));
  const san = makeSan(pos, normalizeMove(pos, parseUci(zug)!));
  return sprache === 'en' ? san : san.replace(/[NBRQ]/g, (x) => ({ N: 'S', B: 'L', R: 'T', Q: 'D' })[x]!);
}

export async function spiele(o: PartieOpt): Promise<void> {
  const { lichess, id } = o;
  let maschine: Maschine | null = null;
  let voll: Voll | null = null;
  let gegner = '?';
  let stufe = 1;
  let sprache: Sprache = 'en';
  let zuletzt: Antwort | null = null;
  /** Zugfolge, für die schon gerechnet wird oder ein Zug geschickt ist */
  let bearbeitet: string | null = null;
  let zuEnde = false;
  let ruhig = false;
  let gemessen = false;
  let gegnerIstBot = false;
  let gegnerRating: number | null = null;
  let zuletztGesagt = 0;
  let letzterGrund = '';
  let geplant: ReturnType<typeof setTimeout> | undefined;
  /** Erklärung, die erst nach der Antwort des Gegners kommt */
  let danach: (() => void) | null = null;

  const sage = async (texte: readonly string[], room: Raum = 'player') => {
    // Mehrere Nachrichten gehen auf einmal hinaus; die nächste Erklärung wartet dafür entsprechend länger
    letzteNachricht = Date.now() + (texte.length - 1) * ALLE_PARTIEN;
    for (const text of texte) {
      if (Date.now() < chatPauseBis) return;
      zuletztGesagt = Date.now();
      // Der Chat ist Beiwerk: ein Fehler dort darf die Partie nicht stören
      try { await lichess.anfrage('POST', `/api/bot/game/${id}/chat`, { room, text }, true); } catch (e) {
        if (e instanceof LichessFehler && e.status === 429) chatPauseBis = Date.now() + lichess.zeiten.pause429;
        o.melde(`Chat ging nicht: ${(e as Error).message}`);
        return;
      }
    }
  };

  const erklaertSelbst = () => !!voll && !ruhig && !gegnerIstBot && (!voll.rated || o.erklaereGewertet);
  /** Wohin die Erklärung von selbst geht; null = nirgends */
  const raum = (): Raum | null => erklaertSelbst() ? 'player'
    : voll?.rated && (o.zuschauer === 'alle' || (o.zuschauer === 'menschen' && !gegnerIstBot)) ? 'spectator' : null;

  /** Erklärt den eigenen Zug von selbst. Folgen Züge schneller als der Mindestabstand, kommt nur der neueste dran,
   *  und derselbe Grund wird nicht zweimal nacheinander gesagt: So bleibt der Bot unter dem Spamschutz von Lichess. */
  const erklaere = (zuege: string[], a: Antwort) => {
    clearTimeout(geplant);
    const rest = () => Math.max(zuletztGesagt + lichess.zeiten.chat, letzteNachricht + ALLE_PARTIEN) - Date.now();
    const versuche = () => {
      const wo = raum();
      if (!wo || a.kurz.en === letzterGrund) return;
      // Inzwischen kann eine andere Partie geschrieben haben
      if (rest() > 0) { geplant = setTimeout(versuche, rest()); return; }
      letzterGrund = a.kurz.en;
      // Zuschauer kennen die Sprachwahl des Gegners nicht
      const s = wo === 'player' ? sprache : 'en';
      void sage(teile(`${kurzschrift(voll!.initialFen, zuege, a.zug, s)}: ${a.kurz[s]}`, 2), wo);
    };
    geplant = setTimeout(versuche, Math.max(0, rest()));
  };

  const ziehe = async ({ moves, wtime, btime }: Stand) => {
    if (!voll || bearbeitet === moves) return;
    const zuege = moves ? moves.split(' ') : [];
    const schwarzBeginnt = voll.initialFen !== 'startpos' && voll.initialFen.split(' ')[1] === 'b';
    const weissAmZug = (zuege.length % 2 === 0) !== schwarzBeginnt;
    if (weissAmZug !== (voll.white.name?.toLowerCase() === o.ich.toLowerCase())) return;
    bearbeitet = moves;
    danach?.();
    danach = null;
    try {
      if (!maschine?.lebt) maschine = new Maschine(o.engine);
      const a = await maschine.denke(voll.initialFen, zuege, stufeNachUhr(stufe, weissAmZug ? wtime : btime));
      if (zuEnde) return;
      await lichess.anfrage('POST', `/api/bot/game/${id}/move/${a.zug}`);
      zuletzt = a;
      if (raum()) {
        // Programme von Bots bekommen auch den Zuschauerraum geschickt, darum dort erst nach ihrer Antwort
        if (gegnerIstBot) danach = () => erklaere(zuege, a); else erklaere(zuege, a);
      }
    } catch (e) {
      if (zuEnde) return;
      // Partie gerade vorbei (400) meldet gleich der Stream; sonst beim nächsten Verbinden noch einmal versuchen
      o.melde(`Zug in ${id} ging nicht: ${(e as Error).message}`);
      if (!(e instanceof LichessFehler && e.status === 400)) { bearbeitet = null; neuVerbinden.abort(); }
    }
  };

  const chat = async (z: Zeile) => {
    if (z.room !== 'player' || !voll || z.username.toLowerCase() !== gegner.toLowerCase()) return;
    const b = lies(z.text);
    if (!b) return;
    if (b.sprache) sprache = b.sprache;
    const t = TEXT[sprache];
    if (b.art === 'stufe') {
      if (voll.rated || gemessen) return sage([t.fest(stufe)]);
      if (b.nr < 1 || b.nr > o.hoechste) return sage([t.grenze(o.hoechste)]);
      stufe = b.nr;
      o.merke(gegner, { stufe });
      o.melde(`${gegner} wählt Stufe ${stufe}`);
      return sage([t.stufe(stufe, o.hoechste)]);
    }
    if (b.art === 'ruhig' || b.art === 'reden') {
      ruhig = b.art === 'ruhig';
      o.merke(gegner, { ruhig });
      return sage([ruhig ? t.ruhig : erklaertSelbst() ? t.reden : t.redenGewertet]);
    }
    if (b.art === 'warum') return sage(zuletzt ? teile(zuletzt[sprache]) : [t.nochKeinZug]);
    if (b.art === 'hilfe') return sage(voll.rated ? t.grussGewertet(stufe) : t.grussFrei(stufe, o.hoechste, ruhig));
    return sage([t.sprache]);
  };

  const stand = (s: Stand) => {
    if (LAEUFT.has(s.status)) { void ziehe(s); return; }
    zuEnde = true;
    danach?.();
    danach = null;
    const weiss = voll?.white.name?.toLowerCase() === o.ich.toLowerCase();
    const gewonnen = (s.winner === 'white') === weiss;
    o.melde(`Partie ${id} gegen ${gegner} beendet: ${s.status}${s.winner ? (gewonnen ? ', gewonnen' : ', verloren') : ''}`);
    const punkte = s.winner ? (gewonnen ? 1 : 0) : ABGEBROCHEN.has(s.status) ? null : 0.5;
    o.fertig({ gegner, bot: gegnerIstBot, gewertet: voll?.rated ?? false, tempo: voll?.speed ?? '?', stufe, gegnerRating, punkte, weiss,
      // hier in Millisekunden, in der Liste der Partien dagegen in Sekunden
      bedenkzeit: voll?.clock ? bedenkzeit(voll.clock.initial / 1000, voll.clock.increment / 1000) : null, beginn: voll?.createdAt ?? Date.now() });
  };

  let neuVerbinden = new AbortController();
  try {
    for (let versuch = 0; !zuEnde; versuch++) {
      let fehler: unknown;
      neuVerbinden = new AbortController();
      try {
        for await (const e of lichess.stream<Ereignis>(`/api/bot/game/stream/${id}`, neuVerbinden.signal)) {
          versuch = 0;
          if (e.type === 'gameFull') {
            const erstes = !voll;
            voll = e;
            const g = e.white.name?.toLowerCase() === o.ich.toLowerCase() ? e.black : e.white;
            gegner = g.name ?? '?';
            if (erstes) {
              const w = o.wunsch(gegner);
              const mess = e.rated ? undefined : o.messStufe?.(gegner);
              gemessen = mess !== undefined;
              stufe = e.rated ? o.gewertet : Math.min(mess ?? w.stufe ?? o.frei, o.hoechste);
              ruhig = w.ruhig ?? false;
              gegnerIstBot = g.title === 'BOT';
              gegnerRating = g.rating ?? null;
              o.beginnt(gegner, gegnerIstBot, e.speed ?? '?');
              if (LAEUFT.has(e.state.status)) o.melde(`Partie ${id} gegen ${gegner}, ${e.rated ? 'gewertet' : gemessen ? 'Messung' : 'frei'}, Stufe ${stufe}`);
            }
            stand(e.state);
            if (erstes && !zuEnde && e.state.moves.split(' ').filter(Boolean).length < 2 && !gegnerIstBot) void sage(e.rated ? TEXT.en.grussGewertet(stufe) : TEXT.en.grussFrei(stufe, o.hoechste, ruhig));
          } else if (e.type === 'gameState') stand(e);
          else if (e.type === 'chatLine') void chat(e);
          if (zuEnde) break;
        }
      } catch (e) { fehler = e; }
      if (zuEnde) break;
      if (fehler instanceof LichessFehler && [401, 403, 404].includes(fehler.status)) { o.melde(`Partie ${id} nicht erreichbar: ${fehler.message}`); break; }
      await warte(wartezeit(lichess, fehler, versuch));
    }
  } finally {
    zuEnde = true;
    (maschine as Maschine | null)?.ende();
  }
}
