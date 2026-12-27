// Stellungsmerkmale der Prüfung: was eine Stellung über die Figurenwerte hinaus wert ist.
// Alle Werte in Hundertstel Bauern, je Merkmal Mittelspiel und Endspiel; dazwischen wird nach den übrigen Figuren gemischt.
// Die Merkmale folgen zum Teil Stockfish 11 (Drohungen, sichere Schachs, Freibauern nach Lage, Raum). Die Zahlen sind an 330.000
// ruhige Stellungen aus Lichess-Partien (Januar 2025, beide Spieler ab 1500) angepasst, die Stockfish bewertet hat, und gerundet;
// 80.000 weitere Stellungen dienten zum Gegenprüfen.

const B = 1, N = 2, L = 3, T = 4, D = 5, K = 6;
const SPRUNG = Int8Array.of(-33, -31, -18, -14, 14, 18, 31, 33);
const GERADE = Int8Array.of(-16, -1, 1, 16);
const SCHRAEG = Int8Array.of(-17, -15, 15, 17);
const RUNDUM = Int8Array.of(...GERADE, ...SCHRAEG);
const RICHT = [GERADE, GERADE, SPRUNG, SCHRAEG, GERADE, RUNDUM, RUNDUM];

/** Merkmale, die eine Begründung nennen kann (texte.ts, Schlüssel g.<name>) */
export const MERKMALE = [
  'figuren', 'freibauern', 'koenig', 'koenigAktiv', 'springer', 'laeufer', 'turm', 'dame',
  'laeuferpaar', 'vorposten', 'angegriffen', 'drohungen', 'bauern', 'zentrum', 'raum', 'vorsprung',
] as const;
export type Merkmal = (typeof MERKMALE)[number];

/** Gewichte: Merkmal, Mittelspiel, Endspiel */
const GEWICHTE = {
  zentrum1: ['zentrum', -13, 0], // Bauer auf der d- oder e-Linie: Reihe 2, 3, 4, ab 5
  zentrum2: ['zentrum', -4, 0],
  zentrum3: ['zentrum', 3.3, 0],
  zentrum4: ['zentrum', 2.4, 0],
  doppel: ['bauern', 2.6, -13], // Doppelbauer
  isoliert: ['bauern', -0.7, -5.7], // isolierter Bauer
  frei1: ['freibauern', -9.7, 17], // Freibauer auf Reihe 2 bis 7
  frei2: ['freibauern', -16, 22],
  frei3: ['freibauern', -14, 45],
  frei4: ['freibauern', 15, 65],
  frei5: ['freibauern', 100, 120],
  frei6: ['freibauern', 115, 210],
  kMitte: ['koenig', -12, 0], // König zu Hause auf der d- oder e-Linie
  schild1: ['koenig', 21, 0], // Bauer direkt vor dem König, je Linie
  schild2: ['koenig', 6.1, 0], // Bauer ein Feld weiter
  kOffen: ['koenig', -16, 0], // Linie am König ohne eigenen Bauern
  kDraussen: ['koenig', -45, 0], // König vor der 2. Reihe
  angriff: ['koenig', 0.5, 0], // Angreifer am gegnerischen König (mal KRAFT und VERBUND)
  kRand: ['koenigAktiv', 0, -23], // Endspiel: König je Schritt weg von der Mitte
  angegriffen: ['angegriffen', -55, -50], // Figur von einem Bauern angegriffen
  springer: ['springer', 4.2, 4.5], // je Feld mehr als 4
  springerRand: ['springer', -5.4, -18], // je Schritt weg von der Mitte
  springerHaus: ['springer', -24, 0], // noch auf der Grundreihe
  laeufer: ['laeufer', 3.3, 6.6], // je Feld mehr als 6
  laeuferHaus: ['laeufer', -21, 0], // noch auf der Grundreihe
  turm: ['turm', 2.6, 5.2], // je Feld mehr als 7
  halboffen: ['turm', 17, 19], // Turm auf halboffener Linie
  offen: ['turm', 40, 9.2], // Turm auf offener Linie
  dame: ['dame', 0.6, 6.3], // je Feld mehr als 13
  postenN: ['vorposten', 30, 8.6], // Springer auf einem Vorposten
  postenL: ['vorposten', 35, -0.8], // Läufer auf einem Vorposten
  paar: ['laeuferpaar', 35, 45], // Läuferpaar
  wertN: ['figuren', 14, 14], // so viel mehr als 3, 3, 5, 9 und 1 Bauern sind die Figuren im Schnitt wert
  wertL: ['figuren', 22, 22],
  wertT: ['figuren', -50, -50],
  wertD: ['figuren', -5.8, -5.8],
  bauer: ['figuren', -40, -40],
  lfBlock: ['laeufer', -0.7, -5.3], // schlechter Läufer: je eigenem Bauern auf seiner Farbe, mal festgelegte Bauern auf der c- bis f-Linie
  lAufT: ['drohungen', 50, 40], // Springer oder Läufer greift einen Turm an
  lAufD: ['drohungen', 55, 60], // … die Dame
  lAufL: ['drohungen', 15, 40], // … eine schlecht gedeckte Leichtfigur
  tAufD: ['drohungen', 95, 18], // Turm greift die schlecht gedeckte Dame an
  tAufL: ['drohungen', 21, 50], // … eine schlecht gedeckte Leichtfigur
  hangB: ['drohungen', 0.7, 40], // ungedeckter gegnerischer Bauer wird angegriffen
  koenigAn: ['drohungen', 2.2, 40], // König greift etwas schlecht Gedecktes an
  schub: ['drohungen', 11, 16], // Bauernzug, der danach eine Figur angreift
  schachN: ['koenig', 95, 10], // sicheres Schach möglich: mit dem Springer
  schachL: ['koenig', 8.8, 40], // … mit dem Läufer
  schachT: ['koenig', 90, 24], // … mit dem Turm
  schachD: ['koenig', 14, 135], // … mit der Dame
  ring: ['koenig', 14, -4], // angegriffenes, höchstens einmal gedecktes Feld neben dem gegnerischen König
  flanke: ['koenig', -4.8, 0], // Feld am eigenen Königsflügel, das der Gegner angreift (doppelt zählt zweimal); aus Sicht des Angreifers
  fessel: ['koenig', 9.1, 25], // gegnerische Figur an den König gefesselt (oder eigene, die ein Abzugsschach freigibt)
  fVor: ['freibauern', 3.9, 35], // Freibauer ab Reihe 4 (mal VORAN): Feld davor frei
  fSicher: ['freibauern', -100, 70], // … Weg bis zur Umwandlung frei und nicht angegriffen
  fEigen: ['freibauern', 45, 30], // … Feld davor selbst gedeckt
  fKfern: ['freibauern', -0.1, 35], // … je Schritt, den der gegnerische König davon entfernt ist
  fKnah: ['freibauern', -2, -30], // … je Schritt, den der eigene König davon entfernt ist
  verb: ['bauern', 5, 3.7], // Bauern nebeneinander oder gedeckt (mal KETTE)
  stuetz: ['bauern', 7.8, 1.5], // je deckendem Bauern
  rueck: ['bauern', -8.8, -11], // rückständiger Bauer
  schwOffen: ['bauern', -12, -5.3], // schwacher Bauer ohne gegnerischen Bauern auf der Linie davor
  raum: ['raum', 9.2, 19], // sichere Felder in der eigenen Mitte, mal Figurenzahl
  eng: ['raum', 5.2, -1.7], // umkämpftes Feld, das der Gegner nicht sicher beherrscht
  hinterB: ['raum', 7.7, 10], // Springer oder Läufer direkt hinter einem Bauern
  diagonale: ['laeufer', 20, -4.1], // Läufer sieht auf der langen Diagonale beide Mittelfelder
  tausch: ['vorsprung', 40, 175], // Vorsprung in Bauern, je weniger Figuren noch da sind
  wenigB: ['vorsprung', 21, -165], // Vorsprung in Bauern, je weniger eigene Bauern noch da sind
  ungleichRein: ['vorsprung', -7.6, -85], // Vorsprung bei ungleichfarbigen Läufern ohne andere Figuren
  ungleich: ['vorsprung', 1.3, -25], // … mit weiteren Figuren
  naehe: ['koenig', 13, -3.8], // eigene Figuren höchstens drei Felder vom gegnerischen König, zum Quadrat
} satisfies Record<string, readonly [Merkmal, number, number]>;
/** am Zug sein */
const ZUG = 30;

type Platz = keyof typeof GEWICHTE;
const PLAETZE = Object.keys(GEWICHTE) as Platz[];
const W = Float64Array.from(PLAETZE.flatMap((n) => [GEWICHTE[n][1], GEWICHTE[n][2]]));
// Platz des Mittelspielwerts in W, der Endspielwert steht dahinter
const P = Object.fromEntries(PLAETZE.map((n, i) => [n, 2 * i])) as Record<Platz, number>;
const { zentrum1: ZEN, doppel: DOP, isoliert: ISO, frei1: FREI, kMitte: KMI, schild1: SCH1, kOffen: KOF, kDraussen: KDR, angriff: ANG, kRand: KRA, angegriffen: AGR, springer: SPR, springerRand: SPRR, springerHaus: SPRH, laeufer: LAE, laeuferHaus: LAEH, turm: TUR, halboffen: HOF, offen: OFF, dame: DAM, postenN: PON, postenL: POL, paar: PAA, wertN: WEN, bauer: BAU, lfBlock: LFB, lAufT: LAT, lAufD: LAD, lAufL: LAL, tAufD: TAD, tAufL: TAL, hangB: HAB, koenigAn: KAN, schub: SCHU, schachN: SN, schachL: SL, schachT: ST, schachD: SD, ring: RIN, flanke: FLA, fessel: FES, fVor: FVO, fSicher: FSI, fEigen: FEI, fKfern: FKF, fKnah: FKN, verb: VER, stuetz: STU, rueck: RUE, schwOffen: SOF, raum: RAU, eng: ENG, hinterB: HIB, diagonale: DIA, tausch: TAU, wenigB: WEB, ungleichRein: URE, ungleich: UNG, naehe: NAE } = P;

/** Mehr als das machen alle Merkmale zusammen praktisch nie aus; damit spart die Suche aussichtslose Bewertungen */
export const STELLUNG_HOECHSTENS = 1000;

/** Abstand zur Brettmitte: 0 (d4, e4, d5, e5) bis 3 (Rand) */
const RAND = Float64Array.from({ length: 128 }, (_, f) => Math.max(Math.abs((f & 7) - 3.5), Math.abs((f >> 4) - 3.5)) - 0.5);
/** Angriff auf den König: Gewicht je Figur, die an seine Nachbarfelder reicht, und Verstärkung (%) nach Zahl der Angreifer */
const KRAFT = [0, 0, 20, 20, 40, 80, 0];
const VERBUND = [0, 0, 50, 75, 88, 94, 97, 97, 97, 97, 97, 97, 97, 97, 97, 97];
/** Anteil am Mittelspiel: volle Besetzung = 24 */
const PHASE = [0, 0, 1, 1, 2, 4, 0];
/** Bauernkette und Freibauer zählen nach Reihe */
const KETTE = [0, 0.7, 0.8, 1.2, 2.9, 4.8, 8.6, 0];
const VORAN = [0, 0, 0, 0.2, 0.7, 1.2, 1.7, 0];
/** Königsflügel: erste und letzte Linie je Linie des Königs */
const FLVON = [0, 0, 0, 2, 2, 4, 4, 4], FLBIS = [3, 3, 3, 5, 5, 7, 7, 7];
/** Schrittweite von einem Feld zum anderen (Unterschied + 128), 0 = keine gemeinsame Linie */
const STRAHL = new Int8Array(256);
for (const d of RUNDUM) for (let i = 1; i < 8; i++) if (Math.abs(d * i) < 128) STRAHL[128 + d * i] = d;

// Listen je Farbe (Weiß 0, Schwarz 1), fest angelegt, damit die Suche nichts neu anlegt
const zahl = new Int8Array(16), hinten = new Int8Array(16), vorn = new Int8Array(16);
const at = [new Int8Array(136), new Int8Array(136)], by = [new Uint8Array(136), new Uint8Array(136)];
const bauern = new Uint8Array(16), figuren = new Uint8Array(32), nB = [0, 0], nF = [0, 0], kraft = [0, 0], angreifer = [0, 0], paar = [0, 0], dame = [-1, -1], nT = [0, 0], nN = [0, 0], lf = [0, 0];
const dist = (a: number, b: number) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 4) - (b >> 4)));

/** Gewichte einer Auswahl von Merkmalen: Eine Stufe zählt nur, was sie kennt */
export type Gewichte = Float64Array;
const auswahl = new Map<string, Gewichte>();
export function gewichteFuer(merkmale: readonly Merkmal[]): Gewichte {
  const k = merkmale.join();
  let w = auswahl.get(k);
  if (!w) auswahl.set(k, (w = Float64Array.from(W, (x, i) => (merkmale.includes(GEWICHTE[PLAETZE[i >> 1]][0]) ? x : 0))));
  return w;
}

/** Stellungswert ohne Material aus Sicht der Seite am Zug. b: 0x88-Brett (Weiß 1–6, Schwarz negativ), k: Königsfelder [Weiß, Schwarz],
 *  mat: Materialbilanz aus Sicht von Weiß in Hundertstel Bauern */
export function stellungswert(b: Int8Array, k: readonly number[], seite: number, mat: number, W: Gewichte): number {
  return rechne(b, k, seite, mat, W, ZUG);
}

const VOLL = gewichteFuer(MERKMALE);
/** … mit allen Merkmalen */
export const stellungswertGenau = (b: Int8Array, k: readonly number[], seite: number, mat: number) => rechne(b, k, seite, mat, VOLL, ZUG);

function rechne(b: Int8Array, k: readonly number[], seite: number, mat: number, W: Float64Array, zug: number): number {
  let sm = 0, se = 0, phase = 0;
  zahl.fill(0); at[0].fill(0); at[1].fill(0); by[0].fill(0); by[1].fill(0);
  nB[0] = nB[1] = nF[0] = nF[1] = kraft[0] = kraft[1] = angreifer[0] = angreifer[1] = paar[0] = paar[1] = nT[0] = nT[1] = nN[0] = nN[1] = 0; dame[0] = dame[1] = -1;
  for (let f = 0; f < 120; f++) {
    if (f & 0x88) { f += 7; continue; }
    const p = b[f];
    if (!p) continue;
    const c = p > 0 ? 0 : 1;
    if (p === B || p === -B) {
      const l = (f & 7) + 8 * c, q = c ? 7 - (f >> 4) : f >> 4, v = f + (c ? -16 : 16), A = at[c], Y = by[c];
      if (!zahl[l]++) { hinten[l] = q; vorn[l] = q; } else { if (q < hinten[l]) hinten[l] = q; if (q > vorn[l]) vorn[l] = q; }
      bauern[8 * c + nB[c]++] = f;
      if (!((v - 1) & 0x88)) { A[v - 1]++; Y[v - 1] |= 1 << B; }
      if (!((v + 1) & 0x88)) { A[v + 1]++; Y[v + 1] |= 1 << B; }
    } else if (p !== K && p !== -K) { figuren[16 * c + nF[c]++] = f; phase += PHASE[c ? -p : p]; }
  }
  if (phase > 24) phase = 24;
  // 1. Figuren: Beweglichkeit und wohin sie wirken
  for (let c = 0; c < 2; c++) {
    const s = c ? -1 : 1, A = at[c], Y = by[c], YG = by[1 - c], kg = k[1 - c], kl = kg & 7, kq = kg >> 4, cl = 8 * c, gl = 8 - cl;
    let m = 0, e = 0, nah = 0;
    for (let i = 0; i < nF[c]; i++) {
      const f = figuren[16 * c + i], p = b[f] * s, l = f & 7, q = c ? 7 - (f >> 4) : f >> 4, R = RICHT[p], bit = 1 << p;
      let felder = 0, amK = false;
      for (let j = 0; j < R.length; j++) {
        const d = R[j];
        for (let x = f + d; !(x & 0x88); x += d) {
          A[x]++; Y[x] |= bit;
          const dl = (x & 7) - kl, dq = (x >> 4) - kq;
          if (dl <= 1 && dl >= -1 && dq <= 1 && dq >= -1) amK = true;
          const z = b[x] * s;
          if (z <= 0 && !(YG[x] & 2)) felder++;
          if (z || p === N) break;
        }
      }
      if (dist(f, kg) <= 3) nah++;
      if (amK) { angreifer[c]++; kraft[c] += KRAFT[p]; }
      if (YG[f] & 2) { m += W[AGR]; e += W[AGR + 1]; }
      const we = WEN + 2 * (p - 2);
      m += W[we]; e += W[we + 1];
      if (p === N) {
        nN[c]++;
        m += W[SPR] * (felder - 4) + W[SPRR] * RAND[f]; e += W[SPR + 1] * (felder - 4) + W[SPRR + 1] * RAND[f];
        if (!q) m += W[SPRH];
      } else if (p === L) {
        paar[c]++; lf[c] = f;
        m += W[LAE] * (felder - 6); e += W[LAE + 1] * (felder - 6);
        if (!q) m += W[LAEH];
        if (l === f >> 4 || l + (f >> 4) === 7) {
          let zs = 0;
          for (let j = 0; j < 4; j++) for (let x = f + SCHRAEG[j]; !(x & 0x88); x += SCHRAEG[j]) { if (x === 0x33 || x === 0x34 || x === 0x43 || x === 0x44) zs++; if (b[x] === B || b[x] === -B) break; }
          if (zs > 1) { m += W[DIA]; e += W[DIA + 1]; }
        }
      } else if (p === T) {
        nT[c]++;
        m += W[TUR] * (felder - 7); e += W[TUR + 1] * (felder - 7);
        if (!zahl[cl + l]) { const o = zahl[gl + l] ? HOF : OFF; m += W[o]; e += W[o + 1]; }
      } else { dame[c] = f; m += W[DAM] * (felder - 13); e += W[DAM + 1] * (felder - 13); }
      if (p === N || p === L) {
        const v = b[f + 16 * s];
        if ((v === B || v === -B)) { m += W[HIB]; e += W[HIB + 1]; }
        if (q >= 3 && q <= 5 && Y[f] & 2 && !(l > 0 && zahl[gl + l - 1] && 7 - hinten[gl + l - 1] > q) && !(l < 7 && zahl[gl + l + 1] && 7 - hinten[gl + l + 1] > q)) { const o = p === N ? PON : POL; m += W[o]; e += W[o + 1]; }
      }
    }
    m += nah * nah * W[NAE]; e += nah * nah * W[NAE + 1];
    const kf = k[c];
    for (let j = 0; j < 8; j++) { const x = kf + RUNDUM[j]; if (!(x & 0x88)) { A[x]++; Y[x] |= 64; } }
    sm += s * m; se += s * e;
  }
  // 2. alles, was beide Seiten braucht
  for (let c = 0; c < 2; c++) {
    const g = 1 - c, s = c ? -1 : 1, v = 16 * s, A = at[c], G = at[g], Y = by[c], YG = by[g], kE = k[g], kI = k[c], cl = 8 * c, gl = 8 - cl, kf = kI & 7, kr = c ? 7 - (kI >> 4) : kI >> 4;
    let m = 0, e = 0;
    // Bauern
    let block = 0, hell = 0;
    for (let i = 0; i < nB[c]; i++) {
      const f = bauern[cl + i], l = f & 7, q = c ? 7 - (f >> 4) : f >> 4, vf = f + v;
      m += W[BAU]; e += W[BAU + 1];
      if (((f >> 4) + l) & 1) hell++;
      if (l >= 2 && l <= 5 && b[vf]) block++;
      if (l === 3 || l === 4) m += W[ZEN + 2 * (q > 4 ? 3 : q - 1)];
      if (zahl[cl + l] > 1) { m += W[DOP]; e += W[DOP + 1]; }
      const li = l > 0 && zahl[cl + l - 1] > 0, re = l < 7 && zahl[cl + l + 1] > 0, iso = !li && !re;
      if (iso) { m += W[ISO]; e += W[ISO + 1]; }
      const stz = (!((f - v - 1) & 0x88) && b[f - v - 1] === s ? 1 : 0) + (!((f - v + 1) & 0x88) && b[f - v + 1] === s ? 1 : 0), neben = (l > 0 && b[f - 1] === s) || (l < 7 && b[f + 1] === s);
      const gegen = zahl[gl + l] > 0 && 7 - hinten[gl + l] > q;
      if (stz || neben) { const x = (KETTE[q] * (neben ? 3 : 2)) / (gegen ? 2 : 1); m += x * W[VER]; e += x * W[VER + 1]; if (stz) { m += stz * W[STU]; e += stz * W[STU + 1]; } }
      let rs = false;
      if (!iso && !stz && !neben && !(li && hinten[cl + l - 1] < q) && !(re && hinten[cl + l + 1] < q) && (YG[vf] & 2 || b[vf] === -s)) { rs = true; m += W[RUE]; e += W[RUE + 1]; }
      if ((iso || rs) && !gegen) { m += W[SOF]; e += W[SOF + 1]; }
      // Bauernzug mit Drohung
      if (!b[vf]) for (let x = vf, n = q === 1 && !b[vf + v] ? 2 : 1; n--; x += v) if (!(YG[x] & 2) && (!G[x] || A[x])) {
        const u = x + v;
        if (!((u - 1) & 0x88)) { const z = -b[u - 1] * s; if (z > B && z < K) { m += W[SCHU]; e += W[SCHU + 1]; } }
        if (!((u + 1) & 0x88)) { const z = -b[u + 1] * s; if (z > B && z < K) { m += W[SCHU]; e += W[SCHU + 1]; } }
      }
      if (!gegen && !(l > 0 && zahl[gl + l - 1] && 7 - hinten[gl + l - 1] > q) && !(l < 7 && zahl[gl + l + 1] && 7 - hinten[gl + l + 1] > q)) {
        const o = FREI + 2 * (q - 1); m += W[o]; e += W[o + 1];
        const w = VORAN[q];
        if (w) {
          let zm = 0, ze = 0;
          if (!b[vf]) { zm += W[FVO]; ze += W[FVO + 1]; }
          let x = vf; while (!(x & 0x88) && !G[x] && b[x] * s >= 0) x += v;
          if (x & 0x88) { zm += W[FSI]; ze += W[FSI + 1]; }
          if (A[vf]) { zm += W[FEI]; ze += W[FEI + 1]; }
          const dE = Math.min(5, dist(kE, vf)), dI = Math.min(5, dist(kI, vf));
          m += w * (zm + dE * W[FKF] + dI * W[FKN]); e += w * (ze + dE * W[FKF + 1] + dI * W[FKN + 1]);
        }
      }
    }
    // schlechter Läufer: eigene Bauern auf seiner Farbe, mal festgelegte Mittelbauern
    if (block) for (let i = 0; i < nF[c]; i++) { const f = figuren[16 * c + i]; if (b[f] === s * L) { const n = ((f >> 4) + f) & 1 ? hell : nB[c] - hell; m += n * block * W[LFB]; e += n * block * W[LFB + 1]; } }
    // König
    if (kr < 2) {
      if (kf === 3 || kf === 4) m += W[KMI];
      for (let x = kf > 0 ? kf - 1 : 0; x <= kf + 1 && x < 8; x++) {
        const y = (kI & 0x70) + x + v;
        if (b[y] === s) m += W[SCH1]; else if (b[y + v] === s) m += W[SCH1 + 2];
        if (!zahl[cl + x]) m += W[KOF];
      }
    } else m += W[KDR];
    e += W[KRA + 1] * RAND[kI];
    m += (W[ANG] * kraft[c] * VERBUND[angreifer[c]]) / 100;
    if (paar[c] > 1) { m += W[PAA]; e += W[PAA + 1]; }
    // Schachs, die der Gegner nicht einfach schlägt; Fesselungen
    let sn = 0, sl = 0, st = 0, sd = 0;
    if (nN[c]) for (let j = 0; j < 8; j++) { const x = kE + SPRUNG[j]; if (!(x & 0x88) && Y[x] & 4 && b[x] * s <= 0 && (!G[x] || (G[x] === 1 && YG[x] & 96 && A[x] > 1))) sn = 1; }
    const kY = Y;
    if (nT[c] || paar[c] || dame[c] >= 0) for (let j = 0; j < 8; j++) {
      const d = RUNDUM[j], grad = j < 4;
      for (let x = kE + d; !(x & 0x88); x += d) {
        const o = b[x], y = kY[x];
        if (y & 56 && o * s <= 0 && (!G[x] || (G[x] === 1 && YG[x] & 96 && A[x] > 1))) {
          if (grad) { if (y & 16) st = 1; else if (y & 32 && !(YG[x] & 32)) sd = 1; } else if (y & 32 && !(YG[x] & 32)) sd = 1; else if (y & 8) sl = 1;
        }
        if (o && o !== -s * D) break;
      }
      const u = kE + d;
      if (!(u & 0x88) && A[u] && G[u] < 2) { m += W[RIN]; e += W[RIN + 1]; }
    }
    if (sn) { m += W[SN]; e += W[SN + 1]; } if (sl) { m += W[SL]; e += W[SL + 1]; } if (st) { m += W[ST]; e += W[ST + 1]; } if (sd) { m += W[SD]; e += W[SD + 1]; }
    for (let i = 0; i < nF[c]; i++) {
      const f = figuren[16 * c + i], p = b[f] * s;
      if (p === N) continue;
      const d = STRAHL[128 + kE - f];
      if (!d) continue;
      const gerade = d === 1 || d === -1 || d === 16 || d === -16;
      if (p === L ? gerade : p === T && !gerade) continue;
      let zwischen = 0;
      for (let x = f + d; x !== kE; x += d) if (b[x] && ++zwischen > 1) break;
      if (zwischen === 1) { m += W[FES]; e += W[FES + 1]; }
    }
    // angegriffene Figuren
    for (let i = 0; i < nF[g]; i++) {
      const f = figuren[16 * g + i], a = A[f];
      if (!a) continue;
      const p = -b[f] * s, y = Y[f], fest = (YG[f] & 2) !== 0 || (G[f] > 1 && a < 2);
      if (y & 12) { if (p === T) { m += W[LAT]; e += W[LAT + 1]; } else if (p === D) { m += W[LAD]; e += W[LAD + 1]; } else if (!fest) { m += W[LAL]; e += W[LAL + 1]; } }
      if (!fest) {
        if (y & 16) { if (p === D) { m += W[TAD]; e += W[TAD + 1]; } else if (p !== T) { m += W[TAL]; e += W[TAL + 1]; } }
        if (y & 64) { m += W[KAN]; e += W[KAN + 1]; }
      }
    }
    for (let i = 0; i < nB[g]; i++) { const f = bauern[8 * g + i], a = A[f]; if (!a || YG[f] & 2 || (G[f] > 1 && a < 2)) continue; if (Y[f] & 64) { m += W[KAN]; e += W[KAN + 1]; } if (!G[f]) { m += W[HAB]; e += W[HAB + 1]; } }
    // Felder: einengen, Druck auf den Königsflügel, Raum
    let eng = 0, fl = 0, raum = 0;
    const lv = FLVON[kf], lb = FLBIS[kf];
    for (let f = 0; f < 120; f++) {
      if (f & 0x88) { f += 7; continue; }
      const h = G[f];
      if (!h) continue;
      const a = A[f];
      if (a && !(YG[f] & 2) && !(h > 1 && a < 2)) eng++;
      const l = f & 7;
      if (l >= lv && l <= lb && (c ? f >= 0x30 : f < 0x50)) fl += h > 1 ? 2 : 1;
    }
    if (nF[c] > 1) for (let l = 2; l <= 5; l++) for (let q = 1; q <= 3; q++) { const f = (c ? 7 - q : q) * 16 + l; if (b[f] === s || YG[f] & 2) continue; raum++; if (!G[f] && (b[f + v] === s || b[f + 2 * v] === s || b[f + 3 * v] === s)) raum++; }
    const r = (raum * (nF[c] - 1) * (nF[c] - 1)) / 64;
    m += eng * W[ENG] + fl * W[FLA] + r * W[RAU]; e += eng * W[ENG + 1] + fl * W[FLA + 1] + r * W[RAU + 1];
    sm += s * m; se += s * e;
  }
  // Vorsprung: mehr wert, je weniger Figuren und je mehr eigene Bauern noch da sind; ungleichfarbige Läufer
  const v = (mat > 500 ? 500 : mat < -500 ? -500 : mat) / 100;
  if (v) {
    const t = (v * (24 - phase)) / 24, w = (v * (8 - nB[v > 0 ? 0 : 1])) / 8;
    sm += t * W[TAU] + w * W[WEB]; se += t * W[TAU + 1] + w * W[WEB + 1];
    if (paar[0] === 1 && paar[1] === 1 && (((lf[0] >> 4) + lf[0]) & 1) !== (((lf[1] >> 4) + lf[1]) & 1)) { const o = nF[0] + nF[1] === 2 ? URE : UNG; sm += v * W[o]; se += v * W[o + 1]; }
  }
  return ((sm * phase + se * (24 - phase)) / 24) * seite + zug;
}

/** Beitrag jedes Merkmals, aus Sicht der Seite `seite` */
export const beitraege = (b: Int8Array, k: readonly number[], seite: number, mat: number): Record<Merkmal, number> =>
  Object.fromEntries(MERKMALE.map((g) => [g, rechne(b, k, seite, mat, gewichteFuer([g]), 0)])) as Record<Merkmal, number>;
