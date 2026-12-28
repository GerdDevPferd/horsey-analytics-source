// Liste aller Partien gegen Menschen (partien-gegen-menschen.json): oben gezählt, darunter jede Partie, die neueste zuerst.
import type { Lichess } from './lichess';
import { TAG } from './suche';

export interface MenschPartie {
  /** Beginn, ISO */
  zeit: string;
  gegner: string;
  gegnerRating: number | null;
  gewertet: boolean;
  ergebnis: 'gewonnen' | 'remis' | 'verloren';
  farbe: 'weiß' | 'schwarz';
  /** Minuten + Sekunden pro Zug */
  bedenkzeit: string | null;
  tempo: string;
  /** null = vor dieser Liste gespielt, Lichess zeigt die Stufe nicht an */
  stufe: number | null;
  link: string;
}
interface Zahl { partien: number; gewonnen: number; remis: number; verloren: number }
export interface MenschListe { gesamt: Zahl; gewertet: Zahl; ungewertet: Zahl; partien: MenschPartie[] }

/** So liefert Lichess beendete Partien (/api/games/user) */
interface Seite { user?: { id: string; name: string; title?: string }; rating?: number; aiLevel?: number }
interface Fertige { id: string; rated: boolean; speed: string; createdAt: number; status: string; winner?: 'white' | 'black'; players: { white: Seite; black: Seite }; clock?: { initial: number; increment: number } }

/** Partien mit diesem Ende zählen nicht */
export const ABGEBROCHEN: ReadonlySet<string> = new Set(['aborted', 'noStart', 'unknownFinish']);
export const bedenkzeit = (sekunden: number, plus: number) => `${sekunden / 60}+${plus}`;

const zaehle = (l: MenschPartie[]): Zahl => {
  const n = (e: MenschPartie['ergebnis']) => l.filter((x) => x.ergebnis === e).length;
  return { partien: l.length, gewonnen: n('gewonnen'), remis: n('remis'), verloren: n('verloren') };
};

/** Nimmt Partien auf, jede nur einmal (am Link erkannt); eine schon bekannte Stufe bleibt */
export function ergaenze(l: MenschListe | undefined, neu: MenschPartie[]): MenschListe {
  const alle = new Map((l?.partien ?? []).map((p) => [p.link, p]));
  for (const p of neu) alle.set(p.link, { ...p, stufe: p.stufe ?? alle.get(p.link)?.stufe ?? null });
  const partien = [...alle.values()].sort((a, b) => b.zeit.localeCompare(a.zeit));
  return { gesamt: zaehle(partien), gewertet: zaehle(partien.filter((p) => p.gewertet)), ungewertet: zaehle(partien.filter((p) => !p.gewertet)), partien };
}

/** null = gegen einen Bot, abgebrochen oder noch nicht zu Ende */
export function ausLichess(g: Fertige, ich: string, basis: string, stufe: number | null): MenschPartie | null {
  const weiss = g.players.white.user?.id === ich.toLowerCase();
  const er = weiss ? g.players.black : g.players.white;
  if (er.user?.title === 'BOT' || er.aiLevel || ABGEBROCHEN.has(g.status) || ['created', 'started'].includes(g.status)) return null;
  return {
    zeit: new Date(g.createdAt).toISOString(), gegner: er.user?.name ?? 'Anonym', gegnerRating: er.rating ?? null, gewertet: g.rated,
    ergebnis: !g.winner ? 'remis' : (g.winner === 'white') === weiss ? 'gewonnen' : 'verloren', farbe: weiss ? 'weiß' : 'schwarz',
    bedenkzeit: g.clock ? bedenkzeit(g.clock.initial, g.clock.increment) : null, tempo: g.speed, stufe, link: `${basis}/${g.id}`,
  };
}

/** Holt von Lichess, was in der Liste fehlt: beim ersten Mal alle Partien des Kontos, danach die seit der letzten eingetragenen */
export async function holeNach(lichess: Lichess, ich: string, basis: string, liste: MenschListe | undefined, stufe: (id: string) => number | null): Promise<MenschPartie[]> {
  const letzte = liste?.partien[0]?.zeit;
  const seit = letzte ? `&since=${Date.parse(letzte) - TAG}` : '';
  const neu: MenschPartie[] = [];
  for await (const g of lichess.stream<Fertige>(`/api/games/user/${ich}?moves=false${seit}`)) {
    const p = ausLichess(g, ich, basis, stufe(g.id));
    if (p) neu.push(p);
  }
  return neu;
}
