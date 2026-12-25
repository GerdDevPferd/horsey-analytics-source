// Auswertung › Zeit (Leon 25.12.): Restzeit im Vergleich zum Gegner, Punkte nach Uhrstand, Niederlagen auf Zeit und
// Bedenkzeit im Repertoire und danach. Zeit im Repertoire steht getrennt und ohne Wertung da: Nachdenken, um sich zu
// erinnern, ist in Ordnung (Leon). Die Patzerquote nach Restzeit fehlt mit Absicht: An 2.146 Partien war sie fast gleich,
// und mit den wenigen ganz bewerteten Partien wäre sie Zufall.
import { cpNach } from './fehlerKarte';
import { ownResult, type GameEntry } from './games';
import { gewinnchance } from './lc';

/** Grundzeit und Zugabe in Sekunden; null bei Fernschach oder unbekannt */
export function bedenkzeit(g: GameEntry): { basis: number; plus: number } | null {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(g.tc ?? '');
  return m && +m[1] ? { basis: +m[1], plus: +(m[2] ?? 0) } : null;
}
export const hatUhr = (g: GameEntry): boolean => !!g.uhr?.length && !!bedenkzeit(g);

/** Restzeit nach Zug `zug`, wenn beide ihn gemacht haben */
export function uhrNach(g: GameEntry, zug: number): { ich: number; er: number } | null {
  const w = g.uhr?.[2 * zug - 2];
  const s = g.uhr?.[2 * zug - 1];
  if (w == null || s == null) return null;
  return g.farbe === 'white' ? { ich: w, er: s } : { ich: s, er: w };
}

const mittel = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;

export interface Punkt {
  zug: number;
  n: number;
  /** Sekunden */
  ich: number;
  er: number;
  /** Anteil der Grundzeit in Prozent (vergleichbar bei gemischten Bedenkzeiten) */
  ichP: number;
  erP: number;
}
/** Restzeit im Schnitt nach jedem Zug; gezählt sind nur Partien, die so lange dauerten */
export function restzeit(partien: GameEntry[], bisZug = 60): Punkt[] {
  const mind = Math.max(5, partien.length / 20);
  const out: Punkt[] = [];
  for (let zug = 1; zug <= bisZug; zug++) {
    const l = partien.flatMap((g) => {
      const u = uhrNach(g, zug);
      return u ? [{ ...u, b: bedenkzeit(g)!.basis }] : [];
    });
    if (l.length < mind) break;
    out.push({ zug, n: l.length, ich: mittel(l.map((x) => x.ich)), er: mittel(l.map((x) => x.er)), ichP: 100 * mittel(l.map((x) => x.ich / x.b)), erP: 100 * mittel(l.map((x) => x.er / x.b)) });
  }
  return out;
}

export type Uhrstand = 'weniger' | 'gleich' | 'mehr';
export const UHRSTAENDE: Uhrstand[] = ['weniger', 'gleich', 'mehr'];
/** deutlich weniger = unter zwei Drittel der Zeit des Gegners, deutlich mehr = über das Anderthalbfache */
export function uhrstand(u: { ich: number; er: number }): Uhrstand {
  const q = (u.ich + 1) / (u.er + 1);
  return q < 2 / 3 ? 'weniger' : q > 1.5 ? 'mehr' : 'gleich';
}
/** Punkte in Prozent nach dem Stand der Uhren bei Zug `zug` */
export function punkteNachUhr(partien: GameEntry[], zug: number): { stand: Uhrstand; n: number; punkte: number | null }[] {
  const w: Record<Uhrstand, number[]> = { weniger: [], gleich: [], mehr: [] };
  for (const g of partien) {
    const u = uhrNach(g, zug);
    const r = ownResult(g);
    if (u && r) w[uhrstand(u)].push(r === 'S' ? 100 : r === 'R' ? 50 : 0);
  }
  return UHRSTAENDE.map((stand) => ({ stand, n: w[stand].length, punkte: w[stand].length ? mittel(w[stand]) : null }));
}

/** Gewinnchance (0–100, eigene Sicht) nach `ply` Halbzügen, falls bewertet */
export function chance(g: GameEntry, ply: number): number | null {
  const cp = cpNach(g, ply);
  return cp === null ? null : gewinnchance(g.farbe === 'white' ? cp : -cp);
}

export const BESSER_AB = 60;
export interface Zeitende {
  g: GameEntry;
  /** Halbzüge bis zum Ende */
  ply: number;
  chance: number | null;
}
export function zeitenden(partien: GameEntry[]) {
  const zu = partien.filter((g) => g.aufZeit);
  const verloren: Zeitende[] = zu
    .filter((g) => ownResult(g) === 'N')
    .map((g) => {
      const ply = g.moves.split(' ').filter(Boolean).length;
      return { g, ply, chance: chance(g, ply) };
    });
  return {
    gewonnen: zu.filter((g) => ownResult(g) === 'S').length,
    verloren: verloren.length,
    niederlagen: partien.filter((g) => ownResult(g) === 'N').length,
    siege: partien.filter((g) => ownResult(g) === 'S').length,
    besser: verloren.filter((x) => x.chance !== null && x.chance >= BESSER_AB).sort((a, b) => b.g.zeit_ms - a.g.zeit_ms),
    offen: verloren.filter((x) => x.chance === null).length,
  };
}

/** Halbzug, ab dem das Repertoire vorbei ist. Beim eigenen Abweichen suchte man noch nach dem Repertoire-Zug,
 *  der gehört deshalb dazu. Partien ohne passendes Repertoire zählen erst ab Zug 9. */
export function abPly(g: GameEntry): number {
  if (!g.check || g.check.status === 'nicht_im_rep') return 16;
  return g.check.halbzuege + (g.check.status === 'abweichung' ? 1 : 0);
}

export interface Pause {
  g: GameEntry;
  /** Halbzüge vor dem Zug: die Stellung, in der du überlegt hast */
  ply: number;
  san: string;
  sek: number;
  /** Anteil der Grundzeit in Prozent */
  anteil: number;
  /** Verlust an Gewinnchance in Prozentpunkten, wenn bewertet */
  verlust: number | null;
}
export type Teil = 'rep' | 'danach';
const mitRep = (g: GameEntry) => !!g.check && g.check.status !== 'nicht_im_rep';
/** Bedenkzeit des Zugs `ply` in Sekunden; der jeweils erste Zug zählt nicht (die Uhr läuft noch nicht) */
export function sekunden(g: GameEntry, ply: number): number | null {
  const vor = ply >= 2 ? g.uhr?.[ply - 2] : null;
  const nach = g.uhr?.[ply];
  if (vor == null || nach == null) return null;
  return Math.max(0, vor - nach + (bedenkzeit(g)?.plus ?? 0));
}

export interface TeilZeit {
  teil: Teil;
  /** Partien mit mindestens einem eigenen Zug in diesem Teil */
  n: number;
  /** Sekunden je Zug und je Partie */
  ich: number;
  er: number;
  ichPartie: number;
  erPartie: number;
}
/** Bedenkzeit im Repertoire und danach, du und deine Gegner in denselben Partien (nur Partien mit Repertoire) */
export function zeitTeile(partien: GameEntry[]): TeilZeit[] {
  const w = { rep: { n: 0, s: [0, 0], z: [0, 0] }, danach: { n: 0, s: [0, 0], z: [0, 0] } };
  for (const g of partien) {
    if (!mitRep(g)) continue;
    const ab = abPly(g);
    const da = new Set<Teil>();
    const ende = Math.min(g.moves.split(' ').filter(Boolean).length, g.uhr?.length ?? 0);
    for (let ply = 2; ply < ende; ply++) {
      const s = sekunden(g, ply);
      if (s === null) continue;
      const teil: Teil = ply < ab ? 'rep' : 'danach';
      const wer = (ply % 2 === 0) === (g.farbe === 'white') ? 0 : 1;
      w[teil].s[wer] += s;
      w[teil].z[wer]++;
      if (!wer) da.add(teil);
    }
    for (const teil of da) w[teil].n++;
  }
  return (['rep', 'danach'] as const)
    .filter((teil) => w[teil].n && w[teil].z[1])
    .map((teil) => {
      const { n, s, z } = w[teil];
      return { teil, n, ich: s[0] / z[0], er: s[1] / z[1], ichPartie: s[0] / n, erPartie: s[1] / n };
    });
}

/** Eigene Denkpausen im Repertoire oder danach, ab `mind` Prozent der Grundzeit, längste zuerst */
export function pausen(partien: GameEntry[], teil: Teil = 'danach', mind = 10): Pause[] {
  const out: Pause[] = [];
  for (const g of partien) {
    const z = bedenkzeit(g);
    if (!z || !g.uhr || (teil === 'rep' && !mitRep(g))) continue;
    const sans = g.moves.split(' ').filter(Boolean);
    const [von, bis] = teil === 'rep' ? [2, abPly(g)] : [Math.max(2, abPly(g)), Infinity];
    for (let ply = von; ply < Math.min(sans.length, g.uhr.length, bis); ply++) {
      if ((ply % 2 === 0) !== (g.farbe === 'white')) continue;
      const sek = sekunden(g, ply);
      if (sek === null) continue;
      const anteil = (100 * sek) / z.basis;
      if (anteil < mind) continue;
      const a = chance(g, ply);
      const b = chance(g, ply + 1);
      out.push({ g, ply, san: sans[ply], sek, anteil, verlust: a === null || b === null ? null : Math.max(0, a - b) });
    }
  }
  return out.sort((a, b) => b.anteil - a.anteil || b.g.zeit_ms - a.g.zeit_ms);
}
