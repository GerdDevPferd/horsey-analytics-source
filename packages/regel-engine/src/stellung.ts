// Stellungsmerkmale der Prüfung auf den obersten Stufen: was eine Stellung über die Figurenwerte hinaus wert ist.
// Alle Werte in Hundertstel Bauern, je Merkmal [Mittelspiel, Endspiel]; dazwischen wird nach den übrigen Figuren gemischt.
// Die Zahlen sind an 330.000 ruhige Stellungen aus Lichess-Partien (Januar 2025, beide Spieler ab 1500) angepasst, die Stockfish
// bewertet hat, und gerundet; 83.000 weitere Stellungen dienten zum Gegenprüfen.

const B = 1, N = 2, L = 3, T = 4, K = 6;
const SPRUNG = [-33, -31, -18, -14, 14, 18, 31, 33];
const GERADE = [-16, -1, 1, 16];
const SCHRAEG = [-17, -15, 15, 17];
const RUNDUM = [...GERADE, ...SCHRAEG];

/** Merkmale, die eine Begründung nennen kann (texte.ts, Schlüssel g.<name>) */
export const MERKMALE = ['figuren', 'freibauern', 'koenig', 'koenigAktiv', 'springer', 'laeufer', 'turm', 'dame', 'laeuferpaar', 'vorposten', 'angegriffen', 'bauern', 'zentrum'] as const;
export type Merkmal = (typeof MERKMALE)[number];

/** Gewichte: [Merkmal, Werte …]; die Konstanten darunter sind die Plätze in W */
const GEWICHTE: readonly (readonly [Merkmal | 'zug', readonly number[]])[] = [
  ['zentrum', [-10, 0, 10, 20]], // Bauer auf der d- oder e-Linie: Reihe 2, 3, 4, ab 5
  ['bauern', [-10, 0]], // Doppelbauer
  ['bauern', [-10, -20]], // isolierter Bauer
  ['freibauern', [0, 0, 0, 5, 75, 45]], // Freibauer auf Reihe 2 bis 7, Mittelspiel
  ['freibauern', [15, 25, 60, 95, 135, 240]], // dasselbe im Endspiel
  ['koenig', [-25]], // König zu Hause auf der d- oder e-Linie
  ['koenig', [15, 5]], // Bauer direkt vor dem König bzw. ein Feld weiter, je Linie
  ['koenig', [-25]], // Linie am König ohne eigenen Bauern
  ['koenig', [-55]], // König vor der 2. Reihe
  ['koenig', [1.2]], // Angreifer am gegnerischen König (mal KRAFT und VERBUND)
  ['koenigAktiv', [-25]], // Endspiel: je Schritt weg von der Mitte
  ['angegriffen', [-45, -35]], // Figur von einem Bauern angegriffen
  ['springer', [7, 7]], // je Feld mehr als 4
  ['springer', [-5, -15]], // je Schritt weg von der Mitte
  ['springer', [-15]], // noch auf der Grundreihe
  ['laeufer', [5, 9]], // je Feld mehr als 6
  ['laeufer', [-15]], // noch auf der Grundreihe
  ['turm', [5, 5]], // je Feld mehr als 7
  ['turm', [25, 10]], // halboffene Linie
  ['turm', [40, 20]], // offene Linie
  ['dame', [3, 8]], // je Feld mehr als 13
  ['vorposten', [45, 25]], // Springer auf einem Vorposten
  ['vorposten', [45, 0]], // Läufer auf einem Vorposten
  ['laeuferpaar', [40, 55]], // Läuferpaar
  ['figuren', [100]], // so viel mehr als 3, 3, 5 und 9 Bauern sind die Figuren im Schnitt wert
  ['figuren', [105]],
  ['figuren', [95]],
  ['figuren', [270]],
  ['zug', [25]], // am Zug sein
];
const W = GEWICHTE.flatMap(([, w]) => [...w]);
const GRUPPE = GEWICHTE.flatMap(([g, w]) => w.map(() => g));
const ZENTRUM = 0, DOPPEL = 4, ISOLIERT = 6, FREI_MITTE = 8, FREI_ENDE = 14, KOENIG_MITTE = 20, SCHILD = 21, KOENIG_OFFEN = 23, KOENIG_DRAUSSEN = 24;
const ANGRIFF = 25, KOENIG_RAND = 26, ANGEGRIFFEN = 27, SPRINGER = 29, SPRINGER_RAND = 31, SPRINGER_HAUS = 33, LAEUFER = 34, LAEUFER_HAUS = 36, TURM = 37;
const HALBOFFEN = 39, OFFEN = 41, DAME = 43, POSTEN_SPRINGER = 45, POSTEN_LAEUFER = 47, PAAR = 49, WERT_SPRINGER = 51, WERT_LAEUFER = 52, WERT_TURM = 53;
const WERT_DAME = 54, ZUG = 55;

/** Mehr als das machen alle Merkmale zusammen praktisch nie aus; damit spart die Suche aussichtslose Bewertungen */
export const STELLUNG_HOECHSTENS = 800;

/** Abstand zur Brettmitte: 0 (d4, e4, d5, e5) bis 3 (Rand) */
const RAND = Int8Array.from({ length: 128 }, (_, f) => Math.max(Math.abs((f & 7) - 3.5), Math.abs((f >> 4) - 3.5)) - 0.5);
/** Angriff auf den König: Gewicht je Figur, die an seine Nachbarfelder reicht, und Verstärkung (%) nach Zahl der Angreifer */
const KRAFT = [0, 0, 20, 20, 40, 80, 0], VERBUND = [0, 0, 50, 75, 88, 94, 97];
/** Anteil am Mittelspiel: volle Besetzung = 24 */
const PHASE = [0, 0, 1, 1, 2, 4, 0];

// Zwischenspeicher, damit die Suche keine Listen anlegt: Bauern je Linie, ihr hinterster, Angriff auf den König
const zahl = [new Int8Array(8), new Int8Array(8)], hinten = [new Int8Array(8), new Int8Array(8)];
const kraft = [0, 0], angreifer = [0, 0], laeufer = [0, 0];

/** Stellungswert ohne Material aus Sicht der Seite am Zug. b: 0x88-Brett (Weiß 1–6, Schwarz negativ), k: Königsfelder [Weiß, Schwarz] */
export function stellungswert(b: Int8Array, k: readonly number[], seite: number, w: readonly number[] = W): number {
  zahl[0].fill(0);
  zahl[1].fill(0);
  kraft[0] = kraft[1] = angreifer[0] = angreifer[1] = laeufer[0] = laeufer[1] = 0;
  for (let f = 0; f < 120; f++) {
    if (f & 0x88) { f += 7; continue; }
    const p = b[f];
    if (p !== B && p !== -B) continue;
    const c = p > 0 ? 0 : 1, l = f & 7, q = p > 0 ? f >> 4 : 7 - (f >> 4);
    if (!zahl[c][l]++ || q < hinten[c][l]) hinten[c][l] = q;
  }
  let mitte = 0, ende = 0, phase = 0;
  for (let f = 0; f < 120; f++) {
    if (f & 0x88) { f += 7; continue; }
    const p0 = b[f];
    if (!p0) continue;
    // s: Farbe, c und g: eigener und gegnerischer Platz in den Listen, q: Reihe von der eigenen Seite aus (0–7), vor: Schritt nach vorn
    const s = p0 > 0 ? 1 : -1, c = s > 0 ? 0 : 1, g = 1 - c, p = p0 * s, l = f & 7, q = s > 0 ? f >> 4 : 7 - (f >> 4), vor = 16 * s;
    let m = 0, e = 0;
    if (p === B) {
      if (l === 3 || l === 4) m += w[ZENTRUM - 1 + Math.min(4, q)];
      if (zahl[c][l] > 1) { m += w[DOPPEL]; e += w[DOPPEL + 1]; }
      if (!(l > 0 && zahl[c][l - 1]) && !(l < 7 && zahl[c][l + 1])) { m += w[ISOLIERT]; e += w[ISOLIERT + 1]; }
      let frei = true;
      for (let x = l - 1; x <= l + 1; x++) if (x >= 0 && x < 8 && zahl[g][x] && 7 - hinten[g][x] > q) { frei = false; break; }
      if (frei) { m += w[FREI_MITTE - 1 + q]; e += w[FREI_ENDE - 1 + q]; }
    } else if (p === K) {
      if (q < 2) {
        if (l === 3 || l === 4) m += w[KOENIG_MITTE];
        for (let x = l - 1; x <= l + 1; x++) {
          if (x < 0 || x > 7) continue;
          const v = f - l + x + vor;
          if (b[v] === s * B) m += w[SCHILD]; else if (b[v + vor] === s * B) m += w[SCHILD + 1];
          if (!zahl[c][x]) m += w[KOENIG_OFFEN];
        }
      } else m += w[KOENIG_DRAUSSEN];
      e += w[KOENIG_RAND] * RAND[f];
    } else {
      phase += PHASE[p];
      const kl = k[g] & 7, kq = k[g] >> 4;
      // Felder, die kein gegnerischer Bauer deckt
      let felder = 0, amKoenig = false;
      for (const d of p === N ? SPRUNG : p === L ? SCHRAEG : p === T ? GERADE : RUNDUM) {
        for (let x = f + d; !(x & 0x88); x += d) {
          const z = b[x] * s;
          if (Math.abs((x & 7) - kl) <= 1 && Math.abs((x >> 4) - kq) <= 1) amKoenig = true;
          if (z > 0) break;
          if (!vonBauer(b, x + vor, -s)) felder++;
          if (z || p === N) break;
        }
      }
      if (amKoenig) { angreifer[c]++; kraft[c] += KRAFT[p]; }
      if (vonBauer(b, f + vor, -s)) { m += w[ANGEGRIFFEN]; e += w[ANGEGRIFFEN + 1]; }
      if (p === N) {
        m += w[SPRINGER] * (felder - 4) + w[SPRINGER_RAND] * RAND[f] + w[WERT_SPRINGER];
        e += w[SPRINGER + 1] * (felder - 4) + w[SPRINGER_RAND + 1] * RAND[f] + w[WERT_SPRINGER];
        if (!q) m += w[SPRINGER_HAUS];
      } else if (p === L) {
        laeufer[c]++;
        m += w[LAEUFER] * (felder - 6) + w[WERT_LAEUFER];
        e += w[LAEUFER + 1] * (felder - 6) + w[WERT_LAEUFER];
        if (!q) m += w[LAEUFER_HAUS];
      } else if (p === T) {
        m += w[TURM] * (felder - 7) + w[WERT_TURM];
        e += w[TURM + 1] * (felder - 7) + w[WERT_TURM];
        if (!zahl[c][l]) { const o = zahl[g][l] ? HALBOFFEN : OFFEN; m += w[o]; e += w[o + 1]; }
      } else {
        m += w[DAME] * (felder - 13) + w[WERT_DAME];
        e += w[DAME + 1] * (felder - 13) + w[WERT_DAME];
      }
      // Vorposten: 4. bis 6. Reihe, vom Bauern gedeckt, und kein gegnerischer Bauer kann die Figur noch vertreiben
      if ((p === N || p === L) && q >= 3 && q <= 5 && vonBauer(b, f - vor, s)
        && !(l > 0 && zahl[g][l - 1] && 7 - hinten[g][l - 1] > q) && !(l < 7 && zahl[g][l + 1] && 7 - hinten[g][l + 1] > q)) {
        const o = p === N ? POSTEN_SPRINGER : POSTEN_LAEUFER;
        m += w[o];
        e += w[o + 1];
      }
    }
    mitte += s * m;
    ende += s * e;
  }
  for (const c of [0, 1]) {
    const s = c ? -1 : 1;
    if (laeufer[c] > 1) { mitte += s * w[PAAR]; ende += s * w[PAAR + 1]; }
    mitte += (s * w[ANGRIFF] * kraft[c] * VERBUND[Math.min(6, angreifer[c])]) / 100;
  }
  phase = Math.min(24, phase);
  return ((mitte * phase + ende * (24 - phase)) / 24) * seite + w[ZUG];
}

/** Steht links oder rechts neben Feld v ein Bauer der Farbe s? */
const vonBauer = (b: Int8Array, v: number, s: number) => (!((v + 1) & 0x88) && b[v + 1] === s * B) || (!((v - 1) & 0x88) && b[v - 1] === s * B);

const nurGruppe = MERKMALE.map((g) => W.map((x, i) => (GRUPPE[i] === g ? x : 0)));
/** Beitrag jedes Merkmals, aus Sicht der Seite `seite` */
export const beitraege = (b: Int8Array, k: readonly number[], seite: number): Record<Merkmal, number> =>
  Object.fromEntries(MERKMALE.map((g, i) => [g, stellungswert(b, k, seite, nurGruppe[i])])) as Record<Merkmal, number>;
