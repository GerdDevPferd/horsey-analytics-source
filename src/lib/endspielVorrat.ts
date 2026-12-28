// Immer neue Stellungen für die Endspielschule (Leon 28.12.: zwei feste Stellungen je Lektion kennt man bald auswendig).
// Der Vorrat liegt fertig geprüft bei (scripts/endspiel_stellungen.py, Syzygy-Tablebases). Weiß ist darin immer die
// stärkere Seite; beim Ziehen wird zufällig gespiegelt und die Farbe getauscht, damit sich keine Stellung einprägt.
import type { Uebung } from './endspielLektionen';

/** g = Weiß am Zug gewinnt, r = Schwarz am Zug hält remis; jeweils von leicht nach schwer */
export type Vorrat = Record<string, { g?: string[]; r?: string[] }>;
/** fast gleiche Stellungen: [gewonnen, remis] */
export type Paare = Record<string, [string, string][]>;

let vorrat: Promise<Vorrat> | undefined;
let paare: Promise<Paare> | undefined;
export const ladeVorrat = () => (vorrat ??= import('./endspielPool.json').then((m) => m.default as Vorrat));
export const ladePaare = () => (paare ??= import('./endspielPaare.json').then((m) => m.default as unknown as Paare));

/** „Brett w“ → FEN, wahlweise links/rechts gespiegelt und mit vertauschten Farben (dann auch oben/unten) */
export function stellung(kurz: string, spiegeln: boolean, tauschen: boolean): string {
  let [brett, dran] = kurz.split(' ');
  let reihen = brett.split('/');
  if (spiegeln) reihen = reihen.map((r) => [...r].reverse().join(''));
  if (tauschen) {
    reihen = reihen.reverse().map((r) => r.replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())));
    dran = dran === 'w' ? 'b' : 'w';
  }
  return `${reihen.join('/')} ${dran} - - 0 1`;
}

/** zuletzt gezogene Einträge: kommen in dieser Sitzung nicht gleich wieder */
const zuletzt: string[] = [];
const MERKEN = 60;
function merken(k: string) {
  zuletzt.push(k);
  if (zuletzt.length > MERKEN) zuletzt.shift();
}
const wuerfeln = <X>(l: X[], schluessel: (x: X) => string, zufall: () => number): X => {
  const frisch = l.filter((x) => !zuletzt.includes(schluessel(x)));
  const aus = frisch.length ? frisch : l;
  const x = aus[Math.floor(zufall() * aus.length)];
  merken(schluessel(x));
  return x;
};

/** Ausschnitt des Vorrats: am Anfang das leichte Drittel, mit jeder geschafften Stellung schwerer */
export function ausschnitt(laenge: number, geschafft: number): [number, number] {
  const bis = Math.min(1, 0.34 + 0.06 * geschafft);
  const von = Math.max(0, bis - 0.67);
  return [Math.floor(von * laenge), Math.max(1, Math.ceil(bis * laenge))];
}

/** neue Übungsstellung zu einer Lektion; null, wenn der Vorrat keine (mit diesem Ziel) hat */
export function neueUebung(v: Vorrat, lektion: string, geschafft: number, ziel?: Uebung['ziel'], zufall: () => number = Math.random): Uebung | null {
  const x = v[lektion];
  if (!x) return null;
  const arten = (['g', 'r'] as const).filter((a) => x[a]?.length && (!ziel || (a === 'g') === (ziel === 'gewinn')));
  if (!arten.length) return null;
  const art = arten[Math.floor(zufall() * arten.length)];
  const l = x[art]!;
  const [von, bis] = ausschnitt(l.length, geschafft);
  const k = wuerfeln(l.slice(von, bis), (s) => s, zufall);
  return { fen: stellung(k, zufall() < 0.5, zufall() < 0.5), ziel: art === 'g' ? 'gewinn' : 'remis' };
}

// ------------------------------------------------------------------ „Gewonnen oder remis?“
export interface Frage {
  lektion: string;
  fen: string;
  /** die Seite, um deren Gewinn es geht */
  stark: 'white' | 'black';
  gewonnen: boolean;
}

/** Bilanz je Lektion (IDB 'es-blitz') */
export interface Bilanz {
  n: number;
  richtig: number;
  /** Bedenkzeit aller richtigen Antworten in ms */
  zeit: number;
  zuletzt: number;
}
export type BlitzDaten = Record<string, Bilanz>;

/** Gewicht beim Ziehen des Themas: Neues und oft Falsches kommt häufiger */
export const gewicht = (b?: Bilanz) => 1 - (0.75 * ((b?.richtig ?? 0) + 1)) / ((b?.n ?? 0) + 2);

export function neueFrage(p: Paare, daten: BlitzDaten, auswahl: string[] = [], vorige = '', zufall: () => number = Math.random): Frage | null {
  const themen = Object.keys(p).filter((l) => p[l].length && (!auswahl.length || auswahl.includes(l)));
  if (!themen.length) return null;
  // nicht zweimal hintereinander dasselbe Thema, wenn es mehrere gibt
  const wahl = themen.length > 1 ? themen.filter((l) => l !== vorige) : themen;
  let x = zufall() * wahl.reduce((a, l) => a + gewicht(daten[l]), 0);
  const lektion = wahl.find((l) => (x -= gewicht(daten[l])) < 0) ?? wahl[wahl.length - 1];
  const paar = wuerfeln(p[lektion], (y) => y[0], zufall);
  const gewonnen = zufall() < 0.5;
  const tauschen = zufall() < 0.5;
  return { lektion, fen: stellung(paar[gewonnen ? 0 : 1], zufall() < 0.5, tauschen), stark: tauschen ? 'black' : 'white', gewonnen };
}

export function eintragen(d: BlitzDaten, lektion: string, richtig: boolean, ms: number, jetzt = Date.now()): BlitzDaten {
  const a = d[lektion] ?? { n: 0, richtig: 0, zeit: 0, zuletzt: 0 };
  return { ...d, [lektion]: { n: a.n + 1, richtig: a.richtig + (richtig ? 1 : 0), zeit: a.zeit + (richtig ? Math.round(ms) : 0), zuletzt: jetzt } };
}

type T = { de: string; en: string };
/** ein Satz je Lektion für die Auflösung */
export const MERKSATZ: Record<string, T> = {
  'bauer-quadrat': { de: 'Steht der König im Quadrat des Bauern oder kommt er mit seinem Zug hinein, holt er ihn ein.', en: 'If the king is inside the square of the pawn, or steps into it with his move, he catches it.' },
  'bauer-schluessel': { de: 'Erreicht der eigene König ein Schlüsselfeld vor dem Bauern, ist es gewonnen.', en: 'If your king reaches a key square in front of the pawn, it is won.' },
  'bauer-opposition': { de: 'Stehen sich die Könige gegenüber, ist der im Nachteil, der ziehen muss.', en: 'When the kings face each other, the side that has to move is worse off.' },
  'bauer-fernopposition': { de: 'Auch von weitem zählt die Opposition: Ungerade Felderzahl zwischen den Königen, und wer ziehen muss, gibt nach.', en: 'The opposition counts from afar too: with an odd number of squares between the kings, whoever has to move gives way.' },
  'bauer-rand': { de: 'Beim Randbauern genügt dem Verteidiger die Ecke vor dem Bauern.', en: 'Against a rook pawn the defender only needs the corner in front of the pawn.' },
  'bauer-zugzwang': { de: 'Greifen beide Könige die blockierten Bauern an, verliert, wer am Zug ist.', en: 'If both kings attack the blocked pawns, whoever is to move loses.' },
  'bauer-durchbruch': { de: 'Zwei Bauern gegen einen: Mit einem Opfer läuft einer durch, wenn der König zu weit weg ist.', en: 'Two pawns against one: a sacrifice lets one run through if the king is too far away.' },
  'bauer-entfernt': { de: 'Der entfernte Freibauer lockt den König weg, der eigene holt inzwischen die übrigen Bauern. Das klappt nur, wenn er näher dran ist.', en: 'The outside passed pawn lures the king away while your own collects the other pawns. That only works if yours is closer.' },
  'turm-philidor': { de: 'König vor dem Bauern und Turm auf der dritten Reihe des Verteidigers: remis. Kommt der gegnerische König vorher auf die 6. Reihe, wird es gefährlich.', en: 'King in front of the pawn and rook on the defender’s third rank: a draw. If the enemy king reaches the 6th rank first, it gets dangerous.' },
  'turm-kurze-seite': { de: 'Der König gehört auf die kurze Seite, der Turm mit Abstand auf die lange, damit er von der Seite Schach geben kann.', en: 'The king belongs on the short side, the rook at a distance on the long side so that it can check from the side.' },
  'turm-grundreihe': { de: 'Der passive Turm auf der Grundreihe hält nur gegen Rand- und Springerbauern.', en: 'The passive rook on the back rank only holds against rook and knight pawns.' },
  'turm-lucena': { de: 'Ist der König mindestens eine Linie weit abgeschnitten, baut der Turm auf der 4. Reihe die Brücke.', en: 'If the king is cut off by at least one file, the rook builds the bridge on the 4th rank.' },
  'turm-abschneiden': { de: 'Je weiter der Bauer und je mehr Linien der König abgeschnitten ist, desto eher ist es gewonnen. Faustregel: Reihe plus Linien mehr als 5.', en: 'The further the pawn and the more files the king is cut off, the more likely it is won. Rule of thumb: rank plus files more than 5.' },
  'turm-siebte': { de: 'Turm vor dem Bauern auf der 7. Reihe: Sicher ist der König nur ganz am anderen Flügel (beim a-Bauern: g7, h7) oder direkt beim Bauern.', en: 'Rook in front of the pawn on the 7th: the king is only safe far away on the other wing (against the a-pawn: g7, h7) or right next to the pawn.' },
  'turm-vancura': { de: 'Der Turm greift den Randbauern von der Seite an, der König wartet auf der anderen Seite.', en: 'The rook attacks the rook pawn from the side while the king waits on the other wing.' },
  'turm-bauer': { de: 'Der Turm gewinnt, wenn der eigene König rechtzeitig kommt oder der andere abgeschnitten ist.', en: 'The rook wins if its own king arrives in time or the other one is cut off.' },
  'dame-bauer': { de: 'Gegen Läufer- und Randbauern auf der 7. Reihe rettet das Patt, wenn der König der Dame zu weit weg ist.', en: 'With a bishop or rook pawn on the 7th, stalemate saves the defender if the king of the queen’s side is too far away.' },
  'figur-falscher-laeufer': { de: 'Randbauer und Läufer gewinnen nur, wenn der Läufer das Umwandlungsfeld beherrscht oder der König nicht mehr in die Ecke kommt.', en: 'Rook pawn and bishop only win if the bishop controls the promotion square or the king no longer reaches the corner.' },
  'figur-ungleich': { de: 'Mit ungleichen Läufern genügt es, den Bauern auf der eigenen Läuferfarbe zu blockieren.', en: 'With opposite-coloured bishops it is enough to blockade the pawn on your own bishop’s colour.' },
  'figur-gleich': { de: 'Steht der König vor dem Bauern auf der Farbe, die der Läufer nicht erreicht, ist es remis. Sonst zählt die Länge der Diagonale.', en: 'With the king in front of the pawn on the colour the bishop cannot reach, it is a draw. Otherwise the length of the diagonal counts.' },
  'figur-springer-bauer': { de: 'Der Springer hält den Bauern, wenn er das Feld davor oder das Umwandlungsfeld rechtzeitig deckt.', en: 'The knight holds the pawn if it covers the square in front of it or the promotion square in time.' },
  'figur-turm': { de: 'Turm gegen Leichtfigur ist meistens remis. Verloren geht es am Rand oder wenn König und Springer getrennt sind.', en: 'Rook against a minor piece is usually a draw. It is lost on the edge or when king and knight are separated.' },
  'figur-turm-laeufer': { de: 'Turm und Läufer gegen Turm ist meistens remis. Verloren geht es, wenn der König am Rand dem anderen gegenübersteht.', en: 'Rook and bishop against rook is usually a draw. It is lost when the king on the edge faces the other king.' },
};
