// Endspiele › Praxis (Leon 28.12.): Endspiele mit mehr Figuren und Bauern, wie sie in Partien vorkommen. Eine Tablebase
// gibt es dafür nicht; die Stellungen sind mit Stockfish geprüft und ausgespielt (scripts/endspiel_praxis.py). Gespielt wird
// gegen denselben menschlichen Gegner wie unter „Vorteil verwerten“ (lib/gegner.ts), Partie und Ende kommen aus lib/vorteil.ts.
import { vermerke, type FortschrittDaten } from './endspielSchule';
import { ausschnitt, stellung } from './endspielVorrat';
import * as V from './vorteil';

type T = { de: string; en: string };
export type Ziel = 'gewinn' | 'remis';
export interface Thema {
  id: string;
  titel: T;
  ziele: Ziel[];
  /** Faustregeln, je Zeile eine */
  regeln: T[];
}

export const THEMEN: Thema[] = [
  {
    id: 'p-turm-fluegel',
    titel: { de: 'Turmendspiel, alle Bauern an einem Flügel', en: 'Rook ending, all pawns on one wing' },
    ziele: ['remis'],
    regeln: [
      { de: 'Ein Bauer weniger ist hier meistens zu halten, etwa 3 gegen 4.', en: 'A pawn down is usually tenable here, for example 3 against 4.' },
      { de: 'Halte den Turm aktiv: von hinten oder von der Seite angreifen, Schachs aus der Entfernung geben.', en: 'Keep the rook active: attack from behind or from the side and give checks from a distance.' },
      { de: 'Tausche Bauern, wo es geht, aber nicht die Türme, bevor du das Bauernendspiel durchgerechnet hast.', en: 'Trade pawns where you can, but not the rooks before you have calculated the pawn ending.' },
    ],
  },
  {
    id: 'p-turm-mehrbauer',
    titel: { de: 'Turmendspiel mit Bauern an zwei Flügeln', en: 'Rook ending with pawns on two wings' },
    ziele: ['gewinn', 'remis'],
    regeln: [
      { de: 'Der aktivere Turm ist oft mehr wert als ein Bauer. Wer passiv deckt, verliert meistens.', en: 'The more active rook is often worth more than a pawn. Passive defence usually loses.' },
      { de: 'Mit dem Mehrbauern: erst König und Turm verbessern, dann am Flügel mit der Mehrheit einen Freibauern bilden.', en: 'With the extra pawn: improve king and rook first, then create a passed pawn on the wing with the majority.' },
      { de: 'Mit dem Minusbauern: Gegenspiel suchen, notfalls noch einen Bauern geben, damit der Turm hinter die Bauern kommt.', en: 'A pawn down: look for counterplay, even give another pawn if that gets the rook behind the pawns.' },
    ],
  },
  {
    id: 'p-turm-freibauer',
    titel: { de: 'Türme und entfernter Freibauer', en: 'Rooks and an outside passed pawn' },
    ziele: ['gewinn', 'remis'],
    regeln: [
      { de: 'Türme gehören hinter Freibauern, hinter die eigenen und hinter die gegnerischen.', en: 'Rooks belong behind passed pawns, your own as well as your opponent’s.' },
      { de: 'Steht dein Turm hinter dem Freibauern, bindet er den anderen Turm davor. Dein König gewinnt inzwischen am anderen Flügel Bauern.', en: 'If your rook is behind the passed pawn, it ties the other rook in front of it. Meanwhile your king wins pawns on the other wing.' },
      { de: 'Als Verteidiger: den Bauern von hinten angreifen und am Königsflügel nichts schwächen.', en: 'As the defender: attack the pawn from behind and do not weaken the kingside.' },
    ],
  },
  {
    id: 'p-bauer-mehr',
    titel: { de: 'Bauernendspiel mit mehreren Bauern', en: 'Pawn ending with several pawns' },
    ziele: ['gewinn'],
    regeln: [
      { de: 'Zuerst den König in die Mitte, dann die Bauern.', en: 'First bring the king to the centre, then push the pawns.' },
      { de: 'Der entfernte Freibauer ist ein Köder: Während der andere König ihn holt, nimmt deiner die übrigen Bauern.', en: 'The outside passed pawn is a decoy: while the other king collects it, yours takes the remaining pawns.' },
      { de: 'Hebe dir Bauernzüge als Reserve auf, sie entscheiden Zugzwang.', en: 'Keep spare pawn moves in reserve, they decide zugzwangs.' },
    ],
  },
  {
    id: 'p-laeufer-ungleich',
    titel: { de: 'Ungleichfarbige Läufer mit mehreren Bauern', en: 'Opposite-coloured bishops with several pawns' },
    ziele: ['gewinn', 'remis'],
    regeln: [
      { de: 'Zum Gewinnen brauchst du zwei Freibauern, die weit auseinander liegen. Ein Bauer mehr genügt oft nicht.', en: 'To win you need two passed pawns that are far apart. One extra pawn is often not enough.' },
      { de: 'Der Angreifer stellt seine Bauern auf die Farbe des gegnerischen Läufers, damit der keine Blockade errichtet.', en: 'The attacker puts pawns on the colour of the enemy bishop so that it cannot set up a blockade.' },
      { de: 'Der Verteidiger blockiert auf der Farbe seines Läufers und stellt die eigenen Bauern dorthin, wo der Läufer sie deckt.', en: 'The defender blockades on the colour of their bishop and keeps their own pawns where the bishop protects them.' },
    ],
  },
  {
    id: 'p-springer-laeufer',
    titel: { de: 'Springer gegen Läufer', en: 'Knight against bishop' },
    ziele: ['gewinn', 'remis'],
    regeln: [
      { de: 'Der Läufer mag offene Stellungen mit Bauern an beiden Flügeln, der Springer feste Bauern und sichere Felder davor.', en: 'The bishop likes open positions with pawns on both wings, the knight likes fixed pawns and safe squares in front of them.' },
      { de: 'Stehen die Bauern fest auf der Farbe des Läufers, ist er schlecht: Er deckt nur noch und greift nichts an.', en: 'If the pawns are fixed on the colour of the bishop, it is bad: it only defends and attacks nothing.' },
      { de: 'Der Springer kann kein Tempo verlieren. Mit dem Läufer kannst du auf Zugzwang spielen.', en: 'The knight cannot lose a tempo. With the bishop you can play for zugzwang.' },
    ],
  },
  {
    id: 'p-qualitaet',
    titel: { de: 'Turm gegen Leichtfigur mit Bauern', en: 'Rook against a minor piece with pawns' },
    ziele: ['gewinn', 'remis'],
    regeln: [
      { de: 'Der Turm braucht offene Linien. Tausche mit ihm Bauern so, dass Linien aufgehen, und greife Schwächen von hinten an.', en: 'The rook needs open files. Trade pawns so that files open up and attack weaknesses from behind.' },
      { de: 'Nimm den König mit: Turm und König zusammen greifen einen Bauern öfter an, als er gedeckt ist.', en: 'Bring the king: rook and king together attack a pawn more often than it is defended.' },
      { de: 'Mit der Leichtfigur: alles auf eine Seite, gut gedeckte Felder besetzen, keine neuen Schwächen.', en: 'With the minor piece: keep everything on one side, hold well-protected squares and create no new weaknesses.' },
    ],
  },
  {
    id: 'p-dame-freibauer',
    titel: { de: 'Damenendspiel mit Freibauer', en: 'Queen ending with a passed pawn' },
    ziele: ['gewinn', 'remis'],
    regeln: [
      { de: 'Der weiteste Freibauer zählt mehr als die Zahl der Bauern.', en: 'The most advanced passed pawn matters more than the number of pawns.' },
      { de: 'Stelle die Dame in die Mitte: Dort deckt sie den Freibauern und nimmt Schachfelder weg.', en: 'Centralise the queen: from there it protects the passed pawn and takes away checking squares.' },
      { de: 'Der Verteidiger lebt vom Dauerschach. Der Angreifer versteckt seinen König, oft nahe beim anderen König, um mit einem Gegenschach die Damen zu tauschen.', en: 'The defender lives off perpetual check. The attacker hides the king, often near the other king, to trade queens with a counter-check.' },
    ],
  },
];
export const thema = (id: string) => THEMEN.find((x) => x.id === id);

/** je Thema (ohne „p-“): g = Weiß am Zug gewinnt, r = Schwarz am Zug steht schlechter und hält; leicht → schwer */
export type Vorrat = Record<string, { g?: string[]; r?: string[] }>;
let vorrat: Promise<Vorrat> | undefined;
export const ladeVorrat = () => (vorrat ??= import('./endspielPraxisPool.json').then((m) => m.default as Vorrat));

export interface Lauf extends V.Lauf {
  ziel: Ziel;
}

const zuletzt: string[] = [];
/** Neue Stellung; du bist die Seite am Zug. null, wenn es zu diesem Ziel keine gibt */
export function neuerLauf(v: Vorrat, id: string, ziel: Ziel, geschafft: number, zufall: () => number = Math.random): Lauf | null {
  const l = v[id.replace(/^p-/, '')]?.[ziel === 'gewinn' ? 'g' : 'r'];
  if (!l?.length) return null;
  const teil = l.slice(...ausschnitt(l.length, geschafft));
  const frisch = teil.filter((x) => !zuletzt.includes(x));
  const aus = frisch.length ? frisch : teil;
  const k = aus[Math.floor(zufall() * aus.length)];
  zuletzt.push(k);
  if (zuletzt.length > 20) zuletzt.shift();
  return lauf(id, stellung(k, zufall() < 0.5, zufall() < 0.5), ziel);
}
export const lauf = (id: string, fen: string, ziel: Ziel): Lauf => ({
  aufgabe: id,
  start: fen,
  zuege: [],
  ich: fen.split(' ')[1] === 'b' ? 'black' : 'white',
  hilfen: 0,
  zurueck: 0,
  ende: '',
  grund: '',
  stand: {},
  ziel,
});

/** Beim Halten bietet der Gegner Remis an, wenn du so viele Züge gespielt hast … */
export const HALTEN_AB = 15;
/** … und so viele Züge lang nicht schlechter standst als das; nach doppelt so vielen Zügen genügt RUHIG_SPAET */
export const RUHIG_ZUEGE = 6;
const RUHIG_CP = -60;
const RUHIG_SPAET = -150;
/** so schlecht zu stehen gilt beim Halten als verloren */
export const VERLOREN_CP = -300;

export function pruefeEnde(l: Lauf): Pick<V.Lauf, 'ende' | 'grund'> {
  const e = V.pruefeEnde(l, l.ziel === 'gewinn');
  if (e.ende || l.ziel === 'gewinn') return e;
  const k = Object.keys(l.stand).map(Number).filter((x) => x > 0).sort((a, b) => b - a);
  const grenze = k.length >= 2 * HALTEN_AB ? RUHIG_SPAET : RUHIG_CP;
  if (k.length >= HALTEN_AB && k.slice(0, RUHIG_ZUEGE).every((x) => l.stand[x] >= grenze)) return { ende: 'remis', grund: 'angebot' };
  return e;
}

export const geschafft = (l: Lauf) => l.ende === 'gewonnen' || (l.ende === 'remis' && l.ziel === 'remis');

/** Der eigene Zug, mit dem das Ziel zuletzt verloren ging (Index in zuege), null solange es erreichbar ist */
export function verschenkt(l: Lauf): number | null {
  if (l.ziel === 'gewinn') return V.verschenkt(l);
  const k = Object.keys(l.stand).map(Number).filter((x) => x > 0).sort((a, b) => a - b);
  let i = k.length;
  while (i > 0 && l.stand[k[i - 1]] <= VERLOREN_CP) i--;
  return i < k.length ? k[i] - 1 : null;
}

export const sterne = (l: Lauf) => (geschafft(l) ? Math.max(1, 3 - l.hilfen - l.zurueck) : 0);

/** Zählung im Lernstand der Endspielschule, je Thema und Ziel; ohne Termin zur Wiederholung, es kommen immer neue */
export const zaehlId = (id: string, ziel: Ziel) => `${id}-${ziel}#neu`;
export function abschluss(d: FortschrittDaten, l: Lauf): FortschrittDaten {
  const id = zaehlId(l.aufgabe, l.ziel);
  const z = vermerke(d, id, geschafft(l), sterne(l));
  delete z[id].faellig;
  return z;
}
/** geschaffte neue Stellungen eines Themas, beide Ziele zusammen */
export const geuebt = (d: FortschrittDaten, id: string) => (['gewinn', 'remis'] as Ziel[]).reduce((n, z) => n + (d[zaehlId(id, z)]?.geschafft ?? 0), 0);
