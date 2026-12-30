// Auswertung › Zeit: Ergebnisse nach Uhrzeit und Wochentag (Leon 29.12.). Ortszeit des Geräts, Beginn der Partie.
// Fernschach zählt nicht, selbst hinzugefügte Partien auch nicht: Bei ihnen ist nur das Datum bekannt.
// Ob sich eine Zeile abhebt, entscheidet dieselbe vorsichtige Rechnung wie im Überblick: Punkte gegenüber der Erwartung
// aus beiden Ratings, Partien desselben Tages zählen als zusammengehörig, und bei vielen Zeilen gilt Benjamini-Hochberg.
import { bh, MIN_GRUPPE, MINDEST, QUOTE, ueberErwartung, vergleich } from './kernpunkte';
import { ownResult, type GameEntry } from './games';
import { partieDauer, tempoVon } from './lc';
import { bedenkzeit } from './zeitnutzung';

export const STUNDEN = 3;
export type Art = 'uhrzeit' | 'tag';
export interface Zeile {
  art: Art;
  /** Uhrzeit: erste Stunde; Tag: 0 = Sonntag */
  k: number;
  n: number;
  s: number;
  r: number;
  v: number;
  /** Punkte in Prozent */
  punkte: number;
  /** Punkte je 100 Partien mehr oder weniger als in den übrigen Partien, Gegnerstärke eingerechnet; null = zu wenige Partien */
  diff: number | null;
  auffaellig: boolean;
}
export interface Spielzeiten {
  n: number;
  uhrzeit: Zeile[];
  tag: Zeile[];
  /** so viele Zeilen hatten genug Partien für einen Vergleich */
  geprueft: number;
}

export const zaehlt = (g: GameEntry): boolean => !!g.zeit_ms && !!ownResult(g) && g.plattform !== 'eigen' && tempoVon(g) !== 'Correspondence';
const TAG = 86_400_000;

/** Beginn der Partie. Chess.com nennt nur das Ende: Die Dauer ergibt sich aus den Uhren am Schluss, ohne Uhren geschätzt. */
export function beginn(g: GameEntry): number {
  if (g.plattform !== 'chesscom') return g.zeit_ms;
  const b = bedenkzeit(g);
  const letzte = (seite: number) => (g.uhr ?? []).filter((x, i) => i % 2 === seite && x !== null).pop();
  const [w, s] = [letzte(0), letzte(1)];
  const n = g.moves.split(' ').filter(Boolean).length;
  const sek = b && w != null && s != null ? 2 * b.basis + n * b.plus - w - s : partieDauer(g)[0];
  return g.zeit_ms - Math.max(0, sek ?? 0) * 1000;
}

export function spielzeiten(alle: GameEntry[], wochenStart: 'montag' | 'sonntag' = 'montag'): Spielzeiten {
  const partien = alle.filter(zaehlt).map((g) => {
    const d = new Date(beginn(g));
    const e = ueberErwartung(g);
    return { erg: ownResult(g), uhrzeit: Math.floor(d.getHours() / STUNDEN) * STUNDEN, tag: d.getDay(), wert: e === null ? null : { v: e, t: g.zeit_ms } };
  });
  /** Zeile gegen die übrigen Partien; `ohne` lässt Zeilen weg, die sich schon abheben */
  const vergleichen = (art: Art, k: number, ohne: number[]) => {
    const a = partien.flatMap((x) => (x[art] === k && x.wert) || []);
    const b = partien.flatMap((x) => (x[art] !== k && !ohne.includes(x[art]) && x.wert) || []);
    return a.length < MIN_GRUPPE || b.length < MIN_GRUPPE ? null : vergleich(a, b, TAG);
  };
  const zeile = (art: Art, k: number): Zeile => {
    const l = partien.filter((x) => x[art] === k);
    const zahl = (e: string) => l.filter((x) => x.erg === e).length;
    const [s, r, v] = [zahl('S'), zahl('R'), zahl('N')];
    return { art, k, n: l.length, s, r, v, punkte: l.length ? (100 * (s + r / 2)) / l.length : 0, diff: null, auffaellig: false };
  };
  const uhrzeit = Array.from({ length: 24 / STUNDEN }, (_, i) => zeile('uhrzeit', i * STUNDEN));
  const tag = Array.from({ length: 7 }, (_, i) => zeile('tag', (i + (wochenStart === 'montag' ? 1 : 0)) % 7));
  const alleZeilen = [...uhrzeit, ...tag];
  // Eine schlechte Uhrzeit lässt alle anderen besser aussehen. Deshalb gilt immer nur die deutlichste Zeile, danach wird
  // der Rest ohne sie neu verglichen.
  let geprueft = 0;
  for (let runde = 0; ; runde++) {
    const tests = alleZeilen.flatMap((z) => {
      const v = z.auffaellig ? null : vergleichen(z.art, z.k, alleZeilen.filter((y) => y.auffaellig && y.art === z.art).map((y) => y.k));
      return v ? [{ z, ...v }] : [];
    });
    if (!runde) {
      geprueft = tests.length;
      for (const x of tests) x.z.diff = x.diff;
    }
    const best = bh(tests, QUOTE.stand).find((x) => Math.abs(x.diff) >= MINDEST.farbe);
    if (!best) break;
    best.z.auffaellig = true;
    best.z.diff = best.diff;
  }
  return { n: partien.length, uhrzeit, tag, geprueft };
}
