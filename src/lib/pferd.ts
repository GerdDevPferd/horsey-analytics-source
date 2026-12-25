// Das Pferd aus dem Logo bewegt sich (Leon 25.12.). Hier nur Rechnen: Haltung → SVG-Pfad, Zeit → Haltung.
// Umriss wie public/icons/logo.svg: Kopf und Ohr bleiben starr, der Hals biegt sich. Er
// behält dabei seine Dicke (sonst wirkt er wie Gummi) und biegt sich ohne Ecke im Rücken (beides Leon 25.12.).

export interface Haltung {
  /** Hals nach vorn gebeugt (rad) */
  hals?: number;
  /** Kopf zusätzlich genickt (rad) */
  nick?: number;
  /** 1 = schaut nach links wie das Logo, -1 = nach rechts, dazwischen dreht es sich */
  richtung?: number;
  /** ganzes Pferd nach vorn gekippt (rad) */
  kipp?: number;
  /** ganzes Pferd aus dem Boden heraus geneigt (rad): der Fuß reicht dafür unter den Boden, wo er abgeschnitten ist */
  neig?: number;
  breit?: number;
  hoch?: number;
  /** Höhe über dem Boden, in Pferdehöhen */
  sprung?: number;
  /** waagerecht verschoben, in px */
  x?: number;
  /** Auge zu: 0 offen, 1 geschlossen */
  lid?: number;
  /** Grashalme im Maul, 0–1 */
  halm?: number;
}
type P = [number, number];
/** Logo: 90 hoch, steht bei y = 94, Hals um x = 66, Kopf beginnt bei y = 42 */
const LOGO_H = 90;
const HALS = 52;
const STUECKE = 26;
/** Rückenlinie des Logos (Kurve 82 94 · 86 64 · 84 34 · Ohr 70 4), je ein Punkt auf der Höhe jedes Halsstücks, dann bis zum Ohr */
const RUECKEN: P[] = Array.from({ length: 45 + 1 }, (_, i) => {
  // y fällt auf dieser Kurve gleichmäßig von 94 auf 4
  const t = Math.min(1, (i * (HALS / STUECKE)) / LOGO_H);
  return [82 * (1 - t) ** 3 + 258 * (1 - t) ** 2 * t + 252 * (1 - t) * t * t + 70 * t ** 3, 94 - LOGO_H * t];
});

export interface Bild {
  d: string;
  /** Rückenlinie (für den Test) */
  ruecken: P[];
  auge: { x: number; y: number; rx: number; ry: number; dreh: number };
  maul: P;
}

/** Pferd der Höhe h, steht mit der Mitte auf (0, 0); y nach unten */
export function zeichne(h: number, z: Haltung = {}): Bild {
  const { hals = 0, nick = 0, richtung = 1, neig = 0, breit = 1, hoch = 1, sprung = 0, x: vx = 0, lid = 0 } = z;
  const kipp = (z.kipp ?? 0) + neig;
  const s = h / LOGO_H;
  const ck = Math.cos(kipp * richtung);
  const sk = Math.sin(kipp * richtung);
  const welt = ([x, y]: P): P => {
    const u = (x - 66) * s * breit * richtung;
    const v = (y - 94) * s * hoch;
    return [vx + u * ck + v * sk, -sprung * h - u * sk + v * ck];
  };
  // Halsmitte Stück für Stück nach oben: Die Biegung setzt unten weich ein und läuft bis zum Kopf weich aus. Rücken und
  // Kehle liegen immer gleich weit neben der Mitte, der Hals behält also überall seine Dicke
  const w = hals + nick;
  const mitte: { x: number; y: number; c: number; n: number }[] = [];
  let mx = 66;
  let my = 94;
  for (let i = 0; i <= STUECKE; i++) {
    const u = i / STUECKE;
    const v = hals * weich(u) + nick * weich((u - 0.35) / 0.65);
    const c = Math.cos(v);
    const n = Math.sin(v);
    if (i) {
      const l = mitte[i - 1];
      mx -= ((HALS / STUECKE) * (n + l.n)) / 2;
      my -= ((HALS / STUECKE) * (c + l.c)) / 2;
    }
    mitte.push({ x: mx, y: my, c, n });
  }
  /** Punkt der Halsmitte Nr. i, um q nach hinten versetzt */
  const neben = (i: number, q: number): P => [mitte[i].x + q * mitte[i].c, mitte[i].y - q * mitte[i].n];
  const { x: jx, y: jy, c, n } = mitte[STUECKE];
  /** Punkt des Kopfes (Logo-Koordinaten) mit dem Halsende mitdrehen */
  const kopf = ([x, y]: P): P => [jx + (x - 66) * c + (y - 42) * n, jy - (x - 66) * n + (y - 42) * c];
  const ruecken = RUECKEN.map(([x, y], i) => welt(i <= STUECKE ? neben(i, x - 66) : kopf([x, y])));
  const f = (...p: P[]) => p.map((q) => welt(q).map((v) => v.toFixed(2)).join(' ')).join(' ');
  const kehle = Array.from({ length: STUECKE }, (_, i) => f(neben(STUECKE - 1 - i, -16)));
  const fuss = neig ? 94 + 60 * Math.abs(Math.sin(neig)) : 94;
  const d =
    `M${f([50, 94])}${neig ? `L${f([50, fuss], [82 - (fuss - 94) * 0.13, fuss])}` : ''}L${ruecken.map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L')}L${f(kopf([61, 17]), kopf([28, 26]))}` +
    `Q${f(kopf([20, 28]), kopf([20, 36]))}L${f(kopf([20, 43]))}Q${f(kopf([20, 50]), kopf([28, 48]))}L${f(kopf([50, 42]))}L${kehle.join('L')}Z`;
  const [ax, ay] = welt(kopf([44, 31]));
  return {
    d,
    ruecken,
    auge: { x: ax, y: ay, rx: 4 * s * Math.min(1, Math.abs(richtung) + 0.1), ry: 4 * s * Math.max(0.12, 1 - lid), dreh: (-(w + kipp) * richtung * 180) / Math.PI },
    maul: welt(kopf([21, 45])),
  };
}

// ---------- Bewegungen: Zeit in Sekunden → Haltung
const klemm = (x: number) => Math.min(1, Math.max(0, x));
const weich = (x: number) => ((x = klemm(x)), x * x * (3 - 2 * x));
/** weicher Übergang 0 → 1 ab Zeitpunkt a in d Sekunden */
const ab = (t: number, a: number, d: number) => weich((t - a) / d);
const zwinker = (t: number, ...wann: number[]) => Math.max(0, ...wann.map((q) => 1 - Math.abs(t - q) / 0.09));

export type Auftritt = 'sprung' | 'grasen' | 'trab' | 'schauen' | 'haengt';
/** danach steht es still (kein Rechnen mehr); der Trab läuft, solange gerechnet wird */
export const DAUER: Record<Auftritt, number> = { sprung: 1.9, grasen: 9.2, trab: Infinity, schauen: 3, haengt: 5.2 };

/** Tagesziel: taucht links auf, springt im Bogen nach rechts, federt ab und verschwindet */
export function sprung(t: number, x0: number, x1: number): Haltung {
  const rein = ab(t, 0, 0.26);
  const duck = ab(t, 0.24, 0.17) * (1 - ab(t, 0.41, 0.08));
  const m = klemm((t - 0.43) / 0.62);
  const luft = Math.sin(m * Math.PI);
  const land = ab(t, 1.05, 0.09) * (1 - ab(t, 1.16, 0.24));
  const raus = ab(t, 1.55, 0.3);
  return {
    richtung: -1,
    x: x0 + (x1 - x0) * m,
    sprung: 4 * m * (1 - m) * 1.35 - 1.1 * (1 - rein) - 1.1 * raus,
    hoch: 1 - 0.2 * duck - 0.22 * land + 0.08 * luft,
    breit: 1 + 0.14 * duck + 0.15 * land - 0.05 * luft,
    kipp: m > 0 && m < 1 ? luft ** 0.5 * (-0.34 + 0.68 * weich(m)) : 0,
    hals: 0.12 * duck + 0.3 * land + 0.18 * luft,
    lid: zwinker(t, 1.45),
  };
}
/** nichts mehr fällig: frisst, hebt den Kopf, kaut; 4,6 s je Runde */
export function grasen(t: number): Haltung {
  const u = t % 4.6;
  const unten = ab(u, 0.35, 0.85) * (1 - ab(u, 2.75, 0.8));
  const frisst = u > 1.15 && u < 2.75 ? Math.sin((u - 1.15) * Math.PI * 2 * 1.875) * 0.07 : 0;
  const kaut = u > 3.5 ? Math.sin((u - 3.5) * Math.PI * 2 * 2.1) * 0.035 * (1 - klemm((u - 4.3) / 0.3)) : 0;
  return { neig: 0.58 * unten, hals: 0.32 * unten, nick: 0.2 * unten + frisst + kaut, lid: Math.max(0.35 * unten, zwinker(u, 3.9)), halm: ab(u, 2.7, 0.3) * (1 - ab(u, 3.6, 0.6)) };
}
/** Berechnung läuft: trabt auf der Stelle, die Anzeige schiebt es weiter */
export function trab(t: number): Haltung {
  const p = t * Math.PI * 2 * 1.35;
  const auf = Math.abs(Math.sin(p));
  return { richtung: -1, sprung: 0.13 * auf, kipp: 0.09 * Math.sin(p * 2 + 0.6), hals: 0.16 + 0.1 * Math.cos(p * 2), nick: -0.06 * Math.cos(p * 2), hoch: 0.95 + 0.05 * auf, breit: 1.04 - 0.04 * auf, lid: zwinker(t % 2.3, 1.2) };
}
/** leere Ansicht: taucht auf, dreht sich zu dir, legt den Kopf schief */
export function schauen(t: number): Haltung {
  const d = 1 - 2 * ab(t, 0.7, 0.4);
  const schief = ab(t, 1.05, 0.35) * (1 - ab(t, 2.5, 0.35));
  return { sprung: -1.1 * (1 - ab(t, 0.05, 0.45)), richtung: Math.abs(d) < 0.08 ? 0.08 * Math.sign(d || 1) : d, neig: -0.12 * schief, hals: 0, nick: -0.12 * schief, lid: zwinker(t, 1.5, 1.75) };
}
/** Fehler: bleibt stehen, lässt den Kopf hängen, atmet zweimal */
export function haengt(t: number): Haltung {
  const s = ab(t, 0.15, 1.1);
  const atem = Math.sin(Math.max(0, t - 1.25) * Math.PI * 2 * 0.5) * (1 - ab(t, 4.2, 1));
  return { richtung: -1, neig: (0.26 + 0.02 * atem) * s, hals: (0.36 + 0.02 * atem) * s, nick: 0.3 * s, lid: Math.max(0.5 * s, zwinker(t, 2.4)) };
}

/** Anteil aus dem Text eines Laufs: „Partie 3/20“, „Stellung 3 von 20“, „50 von bis zu 200“. null: keiner genannt */
export function anteilAus(text: string): number | null {
  const m = /(\d+)\s*(?:\/|von(?: bis zu)?|of(?: up to)?)\s*(\d+)/.exec(text);
  return m && +m[2] > 0 ? klemm(+m[1] / +m[2]) : null;
}
