// Was Gegner dem Bot im Chat schreiben können, und seine Antworten (Englisch, auf Wunsch Deutsch).
import { stufeName } from '../../regel-engine/src/texte';

export type Sprache = 'en' | 'de';
export type Befehl = { art: 'stufe'; nr: number; sprache?: Sprache } | { art: 'warum' | 'hilfe' | 'sprache' | 'ruhig' | 'reden'; sprache?: Sprache };

/** Lichess schneidet längere Nachrichten ab */
export const MAX_LAENGE = 140;

/** Erkennt nur Nachrichten, die ganz aus einem Befehl bestehen; alles andere ist normale Unterhaltung. */
export function lies(text: string): Befehl | null {
  const t = text.trim().toLowerCase().replace(/^[!/]/, '').replace(/[.!?]+$/, '').replace(/\s+/g, ' ').trim();
  const s = t.match(/^(level|lvl|skill|stufe)?[ :=]*(\d{1,3})$/);
  if (s) return { art: 'stufe', nr: Number(s[2]), ...(s[1] === 'stufe' ? { sprache: 'de' as const } : {}) };
  if (/^(why|explain)$/.test(t)) return { art: 'warum' };
  if (/^(warum|wieso|erkl(ä|ae)re?)$/.test(t)) return { art: 'warum', sprache: 'de' };
  if (/^(help|levels?|commands)$/.test(t)) return { art: 'hilfe' };
  if (/^(hilfe|stufen?|befehle)$/.test(t)) return { art: 'hilfe', sprache: 'de' };
  if (/^(quiet|silent|silence|mute|stop|shut up)$/.test(t)) return { art: 'ruhig' };
  if (/^(ruhig|ruhe|still|stopp|leise)$/.test(t)) return { art: 'ruhig', sprache: 'de' };
  if (/^(talk|speak|unmute)$/.test(t)) return { art: 'reden' };
  if (/^(rede|reden|sprich)$/.test(t)) return { art: 'reden', sprache: 'de' };
  if (/^(deutsch|german)$/.test(t)) return { art: 'sprache', sprache: 'de' };
  if (/^(englisch|english)$/.test(t)) return { art: 'sprache', sprache: 'en' };
  return null;
}

/** Teilt einen Text an Wortgrenzen in höchstens `anzahl` Nachrichten */
export function teile(text: string, anzahl = 3): string[] {
  const aus: string[] = [];
  let zeile = '';
  for (const wort of text.split(/\s+/).filter(Boolean)) {
    if (zeile && zeile.length + 1 + wort.length > MAX_LAENGE) { aus.push(zeile); zeile = wort; } else zeile = zeile ? zeile + ' ' + wort : wort;
  }
  if (zeile) aus.push(zeile);
  if (aus.length > anzahl) {
    aus.length = anzahl;
    aus[anzahl - 1] = aus[anzahl - 1].slice(0, MAX_LAENGE - 2) + ' …';
  }
  return aus;
}

export const TEXT = {
  en: {
    grussFrei: (nr: number, max: number, ruhig = false) => [
      `Hi! I play by simple rules, now on level ${nr} of ${max} (${stufeName(nr, 'en')}).`,
      `Type a number from 1 to ${max} to change my level. ${ruhig ? '"why" explains my last move, "talk" every move' : 'I explain each move: "why" tells you more, "quiet" stops it'}.`,
    ],
    grussGewertet: (nr: number) => [
      `Hi! I play by simple rules. Rated games are always on level ${nr}; in casual games you can choose it.`,
      'Type "why" to hear the reason for my last move.',
    ],
    stufe: (nr: number, max: number) => `Okay, level ${nr} of ${max} from my next move on: ${stufeName(nr, 'en')}.`,
    grenze: (max: number) => `I have levels 1 to ${max}.`,
    fest: (nr: number) => `Rated games are always on level ${nr}. Challenge me to a casual game to choose the level.`,
    ruhig: 'Okay, I will be quiet. "why" still explains my last move, "talk" every move again.',
    reden: 'Okay, I will explain every move. "quiet" stops it.',
    redenGewertet: 'In rated games I only explain a move when you ask: "why".',
    nochKeinZug: 'I have not made a move yet.',
    sprache: 'Okay, English from now on.',
  },
  de: {
    grussFrei: (nr: number, max: number, ruhig = false) => [
      `Ich spiele nach einfachen Regeln, jetzt auf Stufe ${nr} von ${max} (${stufeName(nr, 'de')}).`,
      `Eine Zahl von 1 bis ${max} ändert die Stufe. ${ruhig ? '„warum“ erklärt meinen letzten Zug, „rede“ jeden Zug' : 'Ich erkläre jeden Zug: „warum“ sagt mehr, „ruhig“ schaltet es ab'}.`,
    ],
    grussGewertet: (nr: number) => [
      `Ich spiele nach einfachen Regeln. Gewertet immer auf Stufe ${nr}, in freien Partien kannst du sie wählen.`,
      'Schreib „warum“ für den Grund meines letzten Zugs.',
    ],
    stufe: (nr: number, max: number) => `Gut, ab meinem nächsten Zug Stufe ${nr} von ${max}: ${stufeName(nr, 'de')}.`,
    grenze: (max: number) => `Ich habe die Stufen 1 bis ${max}.`,
    fest: (nr: number) => `Gewertete Partien spiele ich immer auf Stufe ${nr}. In einer freien Partie kannst du die Stufe wählen.`,
    ruhig: 'Gut, ich bin still. „warum“ erklärt weiter meinen letzten Zug, „rede“ wieder jeden Zug.',
    reden: 'Gut, ich erkläre jeden Zug. „ruhig“ schaltet es ab.',
    redenGewertet: 'In gewerteten Partien erkläre ich einen Zug nur auf Nachfrage: „warum“.',
    nochKeinZug: 'Ich habe noch keinen Zug gemacht.',
    sprache: 'Gut, ab jetzt auf Deutsch.',
  },
} as const;
