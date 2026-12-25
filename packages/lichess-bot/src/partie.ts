// Eine Partie von Anfang bis Ende: Stand mitlesen, ziehen, auf den Chat antworten.
import { Lichess, LichessFehler, warte, wartezeit } from './lichess';
import { Maschine, type Antwort } from './maschine';
import { lies, teile, TEXT, type Sprache } from './chat';

interface Spieler { id?: string; name?: string; title?: string | null; aiLevel?: number }
interface Stand { type: 'gameState'; moves: string; status: string; winner?: string }
interface Voll { type: 'gameFull'; rated: boolean; white: Spieler; black: Spieler; initialFen: string; state: Stand }
interface Zeile { type: 'chatLine'; room: string; username: string; text: string }
type Ereignis = Voll | Stand | Zeile | { type: 'opponentGone' };

export interface PartieOpt {
  lichess: Lichess;
  engine: string;
  id: string;
  /** eigener Kontoname */
  ich: string;
  hoechste: number;
  /** Stufe für gewertete Partien */
  gewertet: number;
  /** Stufe in freien Partien gegen diesen Gegner und Merken einer neuen Wahl */
  frei: (gegner: string) => number;
  merke: (gegner: string, stufe: number) => void;
  melde: (s: string) => void;
}

const LAEUFT = new Set(['created', 'started']);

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

  const sage = async (texte: readonly string[]) => {
    for (const text of texte) {
      // Der Chat ist Beiwerk: ein Fehler dort darf die Partie nicht stören
      try { await lichess.anfrage('POST', `/api/bot/game/${id}/chat`, { room: 'player', text }); } catch (e) { o.melde(`Chat ging nicht: ${(e as Error).message}`); return; }
    }
  };

  const ziehe = async (moves: string) => {
    if (!voll || bearbeitet === moves) return;
    const zuege = moves ? moves.split(' ') : [];
    const schwarzBeginnt = voll.initialFen !== 'startpos' && voll.initialFen.split(' ')[1] === 'b';
    const weissAmZug = (zuege.length % 2 === 0) !== schwarzBeginnt;
    if (weissAmZug !== (voll.white.name?.toLowerCase() === o.ich.toLowerCase())) return;
    bearbeitet = moves;
    try {
      if (!maschine?.lebt) maschine = new Maschine(o.engine);
      const a = await maschine.denke(voll.initialFen, zuege, stufe);
      if (zuEnde) return;
      await lichess.anfrage('POST', `/api/bot/game/${id}/move/${a.zug}`);
      zuletzt = a;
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
      if (voll.rated) return sage([t.fest(stufe)]);
      if (b.nr < 1 || b.nr > o.hoechste) return sage([t.grenze(o.hoechste)]);
      stufe = b.nr;
      o.merke(gegner, stufe);
      o.melde(`${gegner} wählt Stufe ${stufe}`);
      return sage([t.stufe(stufe, o.hoechste)]);
    }
    if (b.art === 'warum') return sage(zuletzt ? teile(zuletzt[sprache]) : [t.nochKeinZug]);
    if (b.art === 'hilfe') return sage(voll.rated ? t.grussGewertet(stufe) : t.grussFrei(stufe, o.hoechste));
    return sage([t.sprache]);
  };

  const stand = (s: Stand) => {
    if (LAEUFT.has(s.status)) { void ziehe(s.moves); return; }
    zuEnde = true;
    o.melde(`Partie ${id} gegen ${gegner} beendet: ${s.status}${s.winner ? (((s.winner === 'white') === (voll?.white.name?.toLowerCase() === o.ich.toLowerCase())) ? ', gewonnen' : ', verloren') : ''}`);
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
              stufe = e.rated ? o.gewertet : o.frei(gegner);
              if (LAEUFT.has(e.state.status)) o.melde(`Partie ${id} gegen ${gegner}, ${e.rated ? 'gewertet' : 'frei'}, Stufe ${stufe}`);
            }
            stand(e.state);
            if (erstes && !zuEnde && e.state.moves.split(' ').filter(Boolean).length < 2 && g.title !== 'BOT') void sage(e.rated ? TEXT.en.grussGewertet(stufe) : TEXT.en.grussFrei(stufe, o.hoechste));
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
