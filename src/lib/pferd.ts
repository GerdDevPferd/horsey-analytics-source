// Das Pferd aus dem Logo bewegt sich (Leon 25.12.). Hier nur Rechnen: Haltung → SVG-Pfad, Zeit → Haltung.
// Umriss wie public/icons/logo.svg: Kopf und Ohr bleiben starr, der Hals biegt sich. Rücken und Kehle sind je EINE
// Kurve zwischen Boden und Kopf; stückweise gebogen wanderte sonst beim Beugen eine Ecke über den Rücken (Leon 25.12.).

export interface Haltung {
  /** Hals nach vorn gebeugt (rad) */
  hals?: number;
  /** Kopf zusätzlich genickt (rad) */
  nick?: number;
  /** 1 = schaut nach links wie das Logo, -1 = nach rechts, dazwischen dreht es sich */
  richtung?: number;
  /** ganzes Pferd nach vorn gekippt (rad) */
  kipp?: number;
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

export interface Bild {
  d: string;
  /** Rücken als Kurve (für den Test) */
  ruecken: [P, P, P, P];
  auge: { x: number; y: number; rx: number; ry: number; dreh: number };
  maul: P;
}

/** Pferd der Höhe h, steht mit der Mitte auf (0, 0); y nach unten */
export function zeichne(h: number, z: Haltung = {}): Bild {
  const { hals = 0, nick = 0, richtung = 1, kipp = 0, breit = 1, hoch = 1, sprung = 0, x: vx = 0, lid = 0 } = z;
  const s = h / LOGO_H;
  const ck = Math.cos(kipp * richtung);
  const sk = Math.sin(kipp * richtung);
  const welt = ([x, y]: P): P => {
    const u = (x - 66) * s * breit * richtung;
    const v = (y - 94) * s * hoch;
    return [vx + u * ck + v * sk, -sprung * h - u * sk + v * ck];
  };
  // Ende der Halsmitte: Kreisbogen fester Länge
  const klein = Math.abs(hals) < 1e-4;
  const jx = 66 - (klein ? 0 : (HALS / hals) * (1 - Math.cos(hals)));
  const jy = 94 - (klein ? HALS : (HALS / hals) * Math.sin(hals));
  const w = hals + nick;
  const c = Math.cos(w);
  const n = Math.sin(w);
  /** Punkt des Kopfes (Logo-Koordinaten) mit dem Hals mitdrehen */
  const kopf = ([x, y]: P): P => [jx + (x - 66) * c + (y - 42) * n, jy - (x - 66) * n + (y - 42) * c];
  const weg = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const ohr = kopf([70, 4]);
  const kehle = kopf([50, 42]);
  // Griffe der Kurven kürzer, wenn Anfang und Ende näher zusammenrücken
  const kr = weg([82, 94], ohr) / weg([82, 94], [70, 4]);
  const kk = weg([50, 94], kehle) / HALS;
  const ruecken = ([[82, 94], [82 + 4 * kr, 94 - 30 * kr], kopf([70 + 14 * kr, 4 + 30 * kr]), ohr] as P[]).map(welt) as [P, P, P, P];
  const f = (...p: P[]) => p.map((q) => welt(q).map((v) => v.toFixed(2)).join(' ')).join(' ');
  const r = (...p: P[]) => p.map((q) => q.map((v) => v.toFixed(2)).join(' ')).join(' ');
  const d =
    `M${f([50, 94])}L${r(ruecken[0])}C${r(ruecken[1], ruecken[2], ruecken[3])}L${f(kopf([61, 17]), kopf([28, 26]))}` +
    `Q${f(kopf([20, 28]), kopf([20, 36]))}L${f(kopf([20, 43]))}Q${f(kopf([20, 50]), kopf([28, 48]))}L${f(kehle)}` +
    `C${f(kopf([50, 42 + 17 * kk]), [50, 94 - 17 * kk], [50, 94])}Z`;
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
  return { hals: 0.76 * unten, kipp: 0.05 * unten, nick: 0.45 * unten + frisst + kaut, lid: Math.max(0.35 * unten, zwinker(u, 3.9)), halm: ab(u, 2.7, 0.3) * (1 - ab(u, 3.6, 0.6)) };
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
  return { sprung: -1.1 * (1 - ab(t, 0.05, 0.45)), richtung: Math.abs(d) < 0.08 ? 0.08 * Math.sign(d || 1) : d, hals: -0.1 * schief, nick: -0.2 * schief, lid: zwinker(t, 1.5, 1.75) };
}
/** Fehler: bleibt stehen, lässt den Kopf hängen, atmet zweimal */
export function haengt(t: number): Haltung {
  const s = ab(t, 0.15, 1.1);
  const atem = Math.sin(Math.max(0, t - 1.25) * Math.PI * 2 * 0.5) * (1 - ab(t, 4.2, 1));
  return { richtung: -1, hals: (0.62 + 0.04 * atem) * s, nick: 0.42 * s, hoch: 1 - 0.05 * s + 0.012 * atem * s, lid: Math.max(0.5 * s, zwinker(t, 2.4)) };
}

/** Anteil aus dem Text eines Laufs: „Partie 3/20“, „Stellung 3 von 20“, „50 von bis zu 200“. null: keiner genannt */
export function anteilAus(text: string): number | null {
  const m = /(\d+)\s*(?:\/|von(?: bis zu)?|of(?: up to)?)\s*(\d+)/.exec(text);
  return m && +m[2] > 0 ? klemm(+m[1] / +m[2]) : null;
}
