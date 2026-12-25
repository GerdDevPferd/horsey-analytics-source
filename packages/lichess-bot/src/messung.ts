// Misst, wie stark die unteren Stufen auf Lichess sind: ungewertete Partien gegen Bots in ihrer Nähe, Ergebnisse je Stufe.
import { stufe } from '../../regel-engine/src/engine';
import type { Ergebnis } from './auswertung';

/** Voreinstellung (Leon 25.12.): dazwischen liegende Stufen füllt ein Vergleich der Stufen untereinander */
export const MESS_STUFEN = '1, 3, 5, 7, 9';
export const MESS_PARTIEN = 20;
/** Erst muss die gewertete Stufe selbst so viele Partien gegen Bots haben */
export const MESS_AB = 40;

/** Steht in messung.json */
export interface MessStand {
  /** beendete Messpartien: id → Ergebnis */
  ergebnisse: Record<string, Ergebnis>;
  /** laufende Messpartien: id → Stufe, Beginn und Gegner, damit sie nach einem Neustart auf derselben Stufe weitergehen */
  laufend: Record<string, { stufe: number; zeit: number; gegner?: string }>;
  /** schon gemeldet, dass alles gespielt ist */
  gemeldet?: boolean;
}
/** Länger dauert keine Messpartie (10+0). Ältere Einträge endeten, während das Programm aus war, und zählen nicht mehr */
const VERFALL = 3 * 3_600_000;
export const leereMessung = (): MessStand => ({ ergebnisse: {}, laufend: {} });

/** „1, 3, 5“ → Stufen; '' → keine; null, wenn etwas anderes darin steht */
export function liesStufen(s: string, hoechste: number): number[] | null {
  if (!s.trim()) return [];
  const l = s.split(',').map((x) => Number(x.trim() || NaN));
  return l.every((n) => Number.isInteger(n) && n >= 1 && n <= hoechste) ? [...new Set(l)] : null;
}

/** Leistung aus Gegner-Ratings und Punkten. Die Schätzung der Stufe zählt schwach mit (± 300), damit wenige Partien nicht ins Extreme führen. */
export function leistung(schaetzung: number, l: readonly { gegnerRating: number | null; punkte: number }[]): number {
  let von = schaetzung - 1500, bis = schaetzung + 1500;
  for (let i = 0; i < 40; i++) {
    const r = (von + bis) / 2;
    let steigung = ((schaetzung - r) / 300 ** 2) * (400 / Math.LN10);
    for (const e of l) if (e.gegnerRating !== null) steigung += e.punkte - 1 / (1 + 10 ** ((e.gegnerRating - r) / 400));
    if (steigung > 0) von = r; else bis = r;
  }
  return Math.round((von + bis) / 2);
}

export interface MessOpt {
  stufen: number[];
  partien: number;
  stand: MessStand;
  speichere: () => void;
  melde: (s: string) => void;
  /** Hat die gewertete Stufe schon genug eigene Partien? */
  bereit: () => boolean;
}

export class Messung {
  /** herausgeforderte Bots, deren Partie noch nicht begonnen hat: Name → Stufe */
  private vorgemerkt = new Map<string, number>();
  constructor(private o: MessOpt) {}

  private fertige = (nr: number) => Object.values(this.o.stand.ergebnisse).filter((e) => e.stufe === nr);
  private laufende = () => Object.values(this.o.stand.laufend).filter((x) => x.zeit > Date.now() - VERFALL);
  private anzahl = (nr: number) => this.fertige(nr).length + [...this.laufende().map((x) => x.stufe), ...this.vorgemerkt.values()].filter((x) => x === nr).length;

  /** Stufen, denen noch Partien fehlen, die mit den wenigsten zuerst, je mit dem Rating, um das herum gesucht wird */
  offen(): { stufe: number; ziel: number }[] {
    if (!this.o.bereit()) return [];
    return this.o.stufen.filter((nr) => this.anzahl(nr) < this.o.partien).sort((a, b) => this.anzahl(a) - this.anzahl(b))
      .map((nr) => ({ stufe: nr, ziel: leistung(stufe(nr).elo, this.fertige(nr)) }));
  }

  /** Messpartien dieser Stufe gegen diesen Bot. Nur sie zählen für die Gegnerwahl: Jede Stufe ist wie ein eigener Spieler (Leon 25.12.) */
  gespielt(nr: number, name: string): number { return this.fertige(nr).filter((e) => e.gegner.toLowerCase() === name).length; }
  /** Läuft gerade eine Messpartie gegen diesen Bot? */
  spieltGerade(name: string): boolean { return this.laufende().some((x) => x.gegner === name); }

  merkeVor(gegner: string, nr: number) { this.vorgemerkt.set(gegner.toLowerCase(), nr); }
  vergiss(gegner: string) { this.vorgemerkt.delete(gegner.toLowerCase()); }

  /** Eine ungewertete Partie beginnt oder geht nach einem Neustart weiter: ihre Messstufe, sonst undefined */
  beginnt(id: string, gegner: string): number | undefined {
    const nr = this.o.stand.laufend[id]?.stufe ?? this.vorgemerkt.get(gegner.toLowerCase());
    if (nr === undefined) return undefined;
    this.vergiss(gegner);
    this.o.stand.laufend[id] ??= { stufe: nr, zeit: Date.now(), gegner: gegner.toLowerCase() };
    this.o.speichere();
    return nr;
  }

  /** ergebnis null = abgebrochen, zählt nicht */
  fertig(id: string, ergebnis: Ergebnis | null) {
    const { stand } = this.o;
    if (stand.laufend[id] === undefined) return;
    delete stand.laufend[id];
    if (ergebnis) stand.ergebnisse[id] = ergebnis;
    if (!stand.gemeldet && this.o.stufen.every((nr) => this.fertige(nr).length >= this.o.partien)) {
      stand.gemeldet = true;
      this.o.melde(`Die Messung der Stufen ${this.o.stufen.join(', ')} ist fertig. Die Ergebnisse stehen in messung.json.`);
    }
    this.o.speichere();
  }
}
