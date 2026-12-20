// Tastenbelegung (Idee aus En Croissant): jede Aktion hat eine Standardtaste, in den Optionen änderbar.
// Gespeichert werden nur Abweichungen (IndexedDB „tasten“). Format: „Ctrl+Alt+Shift+<Taste>“; Taste = e.key
// (Buchstaben klein, Leertaste = „Space“). Bei einzelnen Zeichen zählt Umschalt nicht (V = Umschalt+V, „+“ auf jeder Tastatur).
import { get, set } from './db';

export type Bereich = 'global' | 'start' | 'brett' | 'trainer' | 'endspiel' | 'merger';
export interface Aktion {
  id: string;
  b: Bereich;
  std: string;
  de: string;
  en: string;
}

export const AKTIONEN: Aktion[] = [
  { id: 'nav1', b: 'global', std: 'Ctrl+1', de: 'Reiter Trainer', en: 'Trainer tab' },
  { id: 'nav2', b: 'global', std: 'Ctrl+2', de: 'Reiter Repertoire', en: 'Repertoire tab' },
  { id: 'nav3', b: 'global', std: 'Ctrl+3', de: 'Reiter Partien', en: 'Games tab' },
  { id: 'nav4', b: 'global', std: 'Ctrl+4', de: 'Reiter Analyse', en: 'Analysis tab' },
  { id: 'nav5', b: 'global', std: 'Ctrl+5', de: 'Reiter Export', en: 'Export tab' },
  { id: 'hilfe', b: 'global', std: 'F1', de: 'Hilfe öffnen', en: 'Open help' },
  { id: 'optionen', b: 'global', std: 'Ctrl+,', de: 'Optionen öffnen', en: 'Open settings' },
  // Strg+Tab behält der Browser für sich; darum Alt+Bild↓/↑ (in den Optionen änderbar)
  { id: 'reiterVor', b: 'global', std: 'Alt+PageDown', de: 'Nächster Unterreiter bzw. Analyse-Tab', en: 'Next sub-tab or analysis tab' },
  { id: 'reiterZurueck', b: 'global', std: 'Alt+PageUp', de: 'Voriger Unterreiter bzw. Analyse-Tab', en: 'Previous sub-tab or analysis tab' },
  { id: 'verlaufZurueck', b: 'global', std: 'Alt+ArrowLeft', de: 'Zurück zur vorigen Ansicht', en: 'Back to the previous view' },
  { id: 'verlaufVor', b: 'global', std: 'Alt+ArrowRight', de: 'Vor zur nächsten Ansicht', en: 'Forward to the next view' },

  // Startseite (Leon 20.12.)
  { id: 'stTrain', b: 'start', std: 't', de: 'Startseite: Trainieren', en: 'Home: train' },
  { id: 'stRep', b: 'start', std: 'r', de: 'Startseite: Repertoire öffnen', en: 'Home: open repertoire' },
  { id: 'stNeu', b: 'start', std: 'n', de: 'Startseite: neue Stellungen', en: 'Home: new positions' },
  { id: 'stAusw', b: 'start', std: 'p', de: 'Startseite: Auswertung (Partien)', en: 'Home: games' },
  { id: 'stAnalyse', b: 'start', std: 'a', de: 'Startseite: letzte Partie analysieren (1–9: n-te Partie)', en: 'Home: analyse the latest game (1–9: n-th game)' },
  { id: 'stAkt', b: 'start', std: 'u', de: 'Startseite: alles aktualisieren', en: 'Home: update everything' },

  { id: 'zurueck', b: 'brett', std: 'ArrowLeft', de: 'Zug zurück', en: 'Move back' },
  { id: 'vor', b: 'brett', std: 'ArrowRight', de: 'Zug vor', en: 'Move forward' },
  { id: 'anfang', b: 'brett', std: 'Home', de: 'Anfang der Linie', en: 'Start of the line' },
  { id: 'ende', b: 'brett', std: 'End', de: 'Ende der Linie', en: 'End of the line' },
  { id: 'varHoch', b: 'brett', std: 'ArrowUp', de: 'Vorige Nachbarvariante', en: 'Previous neighbouring variation' },
  { id: 'varRunter', b: 'brett', std: 'ArrowDown', de: 'Nächste Nachbarvariante', en: 'Next neighbouring variation' },
  { id: 'drehen', b: 'brett', std: 'f', de: 'Brett drehen', en: 'Flip board' },
  { id: 'zugEingabe', b: 'brett', std: 'm', de: 'Zug tippen (Feld unter dem Brett)', en: 'Type a move (field below the board)' },
  { id: 'stockfish', b: 'brett', std: 'Space', de: 'Stockfish an / aus', en: 'Stockfish on / off' },
  { id: 'bedrohung', b: 'brett', std: 'x', de: 'Bedrohung zeigen (Stockfish-Kasten)', en: 'Show threat (Stockfish box)' },
  { id: 'besterZug', b: 'brett', std: 'Shift+Space', de: 'Besten Zug spielen', en: 'Play the best move' },
  { id: 'loeschen', b: 'brett', std: 'Delete', de: 'Zug löschen bzw. Aufgabe löschen', en: 'Delete move or puzzle' },
  { id: 'rueckgaengig', b: 'brett', std: 'Ctrl+z', de: 'Zug zurücknehmen', en: 'Undo move' },
  { id: 'speichern', b: 'brett', std: 'Ctrl+s', de: 'Speichern (Kommentar, Analyse)', en: 'Save (comment, analysis)' },
  { id: 'umstellung', b: 'brett', std: 't', de: 'Editor: nächste Zugumstellung', en: 'Editor: next transposition' },
  { id: 'analyse', b: 'brett', std: 'a', de: 'Im Analysebrett öffnen', en: 'Open in analysis board' },
  { id: 'editor', b: 'brett', std: 'e', de: 'Stellungen: im Editor öffnen', en: 'Positions: open in editor' },
  { id: 'listeVor', b: 'brett', std: 'PageDown', de: 'Stellungen: nächste der Liste', en: 'Positions: next in the list' },
  { id: 'listeZurueck', b: 'brett', std: 'PageUp', de: 'Stellungen: vorige der Liste', en: 'Positions: previous in the list' },
  { id: 'tabNeu', b: 'brett', std: 'Ctrl+t', de: 'Analysebrett: neuer Tab', en: 'Analysis board: new tab' },
  { id: 'tabZu', b: 'brett', std: 'Ctrl+w', de: 'Analysebrett: Tab schließen', en: 'Analysis board: close tab' },

  { id: 'loesung', b: 'trainer', std: 'v', de: 'Lösung zeigen', en: 'Show solution' },
  { id: 'ueberspringen', b: 'trainer', std: 's', de: 'Überspringen', en: 'Skip' },
  { id: 'hinweis', b: 'trainer', std: 'h', de: 'Hinweis (auch Endspiele)', en: 'Hint (also endgames)' },
  { id: 'nochmal', b: 'trainer', std: '1', de: 'Bewerten: Nochmal', en: 'Rate: Again' },
  { id: 'schwer', b: 'trainer', std: '2', de: 'Bewerten: Schwer', en: 'Rate: Hard' },
  { id: 'gut', b: 'trainer', std: '3', de: 'Bewerten: Gut', en: 'Rate: Good' },
  { id: 'leicht', b: 'trainer', std: '4', de: 'Bewerten: Leicht', en: 'Rate: Easy' },
  { id: 'weiter', b: 'trainer', std: 'Space', de: 'Gut bzw. weiter (Enter geht immer)', en: 'Good or next (Enter always works)' },

  { id: 'esNochmal', b: 'endspiel', std: 'r', de: 'Endspiel von vorn', en: 'Restart endgame' },
  { id: 'esAufgeben', b: 'endspiel', std: 'q', de: 'Aufgeben', en: 'Resign' },
  { id: 'esStockfish', b: 'endspiel', std: 'Ctrl+Space', de: 'Stockfish zieht für dich', en: 'Stockfish moves for you' },
  { id: 'esLeichter', b: 'endspiel', std: '-', de: 'Eine Stufe leichter', en: 'One level easier' },
  { id: 'esSchwerer', b: 'endspiel', std: '+', de: 'Eine Stufe schwerer', en: 'One level harder' },

  { id: 'mgMeins', b: 'merger', std: 'm', de: 'Meinen behalten (auch 1)', en: 'Keep mine (also 1)' },
  { id: 'mgNeu', b: 'merger', std: 't', de: 'Neuen nehmen (auch 2)', en: 'Take new (also 2)' },
  { id: 'mgBeide', b: 'merger', std: 'b', de: 'Beide (auch 3)', en: 'Both (also 3)' },
  { id: 'mgOffen', b: 'merger', std: 'n', de: 'Nächster offener', en: 'Next undecided' },
];

const STD = new Map(AKTIONEN.map((a) => [a.id, a.std]));
export const tasten = $state<{ eigene: Record<string, string> }>({ eigene: {} });

export async function loadTasten() {
  tasten.eigene = (await get<Record<string, string>>('tasten')) ?? {};
}
export async function saveTasten(eigene: Record<string, string>) {
  const nur: Record<string, string> = {};
  for (const [id, k] of Object.entries(eigene)) if (STD.has(id) && k !== STD.get(id)) nur[id] = k;
  tasten.eigene = nur;
  await set('tasten', nur);
}

export const belegung = (id: string): string => tasten.eigene[id] ?? STD.get(id) ?? '';

/** Tastenkombination eines Ereignisses im Speicherformat; null bei reinen Umschalttasten. */
export function kombi(e: KeyboardEvent): string | null {
  let k = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead', 'Unidentified'].includes(k)) return null;
  if (k === ' ') k = 'Space';
  const einzeln = k.length === 1;
  if (einzeln) k = k.toLowerCase();
  const m = [];
  if (e.ctrlKey || e.metaKey) m.push('Ctrl');
  if (e.altKey && !e.getModifierState?.('AltGraph')) m.push('Alt');
  if (e.shiftKey && !einzeln) m.push('Shift');
  return [...m, k].join('+');
}

/** Passt das Ereignis zur Aktion? */
export function ist(e: KeyboardEvent, id: string): boolean {
  const b = belegung(id);
  return !!b && kombi(e) === b;
}

/** Erste passende Aktion aus der Liste (Reihenfolge = Vorrang). */
export function welche(e: KeyboardEvent, ids: string[]): string | null {
  const k = kombi(e);
  if (!k) return null;
  for (const id of ids) if (belegung(id) === k) return id;
  return null;
}

const NAMEN_DE: Record<string, string> = { Ctrl: 'Strg', Shift: 'Umschalt', Space: 'Leertaste', Delete: 'Entf', Home: 'Pos1', End: 'Ende', PageUp: 'Bild↑', PageDown: 'Bild↓', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', Backspace: '⌫', Insert: 'Einfg' };
const NAMEN_EN: Record<string, string> = { Space: 'Space', Delete: 'Del', PageUp: 'PgUp', PageDown: 'PgDn', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', Backspace: '⌫', Insert: 'Ins' };

/** Anzeige einer Kombination, z. B. „Strg+Z“ bzw. „Ctrl+Z“. */
export function zeige(k: string, en = false): string {
  const N = en ? NAMEN_EN : NAMEN_DE;
  return k
    .split('+')
    .map((t, i, l) => (t === '' && i === l.length - 1 ? '+' : N[t] ?? (t.length === 1 ? t.toUpperCase() : t)))
    .filter((t, i, l) => t !== '' || i === l.length - 1)
    .join('+')
    .replace(/\+\+$/, '++');
}

/** Bereiche, deren Tasten gleichzeitig gelten (für die Warnung bei doppelter Belegung). */
const MERGER_BRETT = new Set(['zurueck', 'vor', 'varHoch', 'varRunter', 'drehen']);
const TRAINER_BRETT = new Set(['zurueck', 'vor', 'anfang', 'ende', 'drehen', 'analyse', 'loeschen', 'zugEingabe', 'rueckgaengig']);
function zusammen(a: Aktion, b: Aktion): boolean {
  if (a.b === 'global' || b.b === 'global') return true;
  if (a.b === 'start' || b.b === 'start') return a.b === b.b;
  const mg = (x: Aktion) => x.b === 'merger';
  if (mg(a) && mg(b)) return true;
  if (mg(a) || mg(b)) {
    const andere = mg(a) ? b : a;
    return MERGER_BRETT.has(andere.id);
  }
  const tr = (x: Aktion) => x.b === 'trainer' || x.b === 'endspiel';
  if (tr(a) !== tr(b)) return TRAINER_BRETT.has((tr(a) ? b : a).id);
  return true;
}
/** Doppelt belegte Aktionen: id → ids der anderen Aktionen mit derselben Taste. */
export function konflikte(eigene: Record<string, string>): Map<string, string[]> {
  const b = (a: Aktion) => eigene[a.id] ?? a.std;
  const out = new Map<string, string[]>();
  for (const a of AKTIONEN)
    for (const c of AKTIONEN)
      if (a !== c && b(a) && b(a) === b(c) && zusammen(a, c)) out.set(a.id, [...(out.get(a.id) ?? []), c.id]);
  return out;
}
