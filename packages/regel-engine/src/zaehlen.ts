// Zählbare Bewertung für die Stufen, die nur die Stellung nach dem eigenen Zug ansehen (Leon 27.12.: nachvollziehbar vor stark).
// Zwölf Merkmale, die man auf dem Brett sieht, jedes mit einer runden Zahl; je Farbe gezählt und voneinander abgezogen.
// Dazu kommen nur die Figurenwerte. Mit allen zwölf ist die Stufe etwa so stark wie mit der genauen Bewertung (stellung.ts),
// ohne „felder“ viel schwächer; beim Vorausrechnen ist die genaue klar besser, deshalb nutzen die obersten Stufen sie weiter.

const B = 1, N = 2, L = 3, T = 4, D = 5, K = 6;
const WERTE = [0, 1, 3, 3, 5, 9, 50];
const SPRUNG = [-33, -31, -18, -14, 14, 18, 31, 33];
const GERADE = [-16, -1, 1, 16];
const SCHRAEG = [-17, -15, 15, 17];
const RUNDUM = [...GERADE, ...SCHRAEG];
const RICHT = [GERADE, GERADE, SPRUNG, SCHRAEG, GERADE, RUNDUM, RUNDUM];

/** Punkte in Hundertstel Bauern: solange eine Dame auf dem Brett ist, danach */
export const PUNKTE = {
  felder: [5, 5], // je Feld, auf das eine Figur ziehen kann (Bauern und König zählen nicht)
  turmlinie: [30, 30], // Turm auf einer Linie ohne eigenen Bauern
  mittelbauer: [20, 0], // Bauer auf der d- oder e-Linie, mindestens auf der 4. Reihe
  abseits: [-20, -20], // Springer am Rand, Läufer auf der Grundreihe
  angreifbar: [-50, -50], // Figur von einer billigeren angegriffen oder ungedeckt angegriffen (ungedeckter Bauer: halb)
  laeuferpaar: [50, 50],
  vorposten: [30, 30], // Springer oder Läufer, 4. bis 6. Reihe, von einem Bauern gedeckt, nicht mehr zu vertreiben
  koenigslinien: [-30, 0], // Linie am König (seine und die daneben) ohne eigenen Bauern; noch einmal, wenn er auf c bis f steht
  koenigsnaehe: [20, 0], // eigene Figur höchstens drei Felder vom gegnerischen König
  sicheresSchach: [30, 30], // ein Schach ist möglich, bei dem die Figur nicht geschlagen werden kann
  freibauer: [50, 50], // Freibauer: je Reihe über die 4. hinaus, dazu einmal, wenn das Feld vor ihm frei und nicht angegriffen ist
  abtausch: [5, 5], // wer mindestens einen Bauern vorn liegt: je Figur, die nicht mehr auf dem Brett ist (beide Farben, ohne Bauern)
} as const satisfies Record<string, readonly [number, number]>;
export type Punkt = keyof typeof PUNKTE;
export const PUNKT_IDS = Object.keys(PUNKTE) as Punkt[];
const PLATZ = Object.fromEntries(PUNKT_IDS.map((n, i) => [n, i])) as Record<Punkt, number>;

// fest angelegt, damit nichts je Stellung neu entsteht
const angriffe = [new Uint8Array(128), new Uint8Array(128)];
const billigste = [new Uint8Array(128), new Uint8Array(128)];
const linien = [new Uint8Array(8), new Uint8Array(8)];
const zahl = new Float64Array(PUNKT_IDS.length);

/** Zählt alle Merkmale, Weiß minus Schwarz. b: 0x88-Brett (Weiß 1–6, Schwarz negativ), k: Königsfelder [Weiß, Schwarz], mat: Materialbilanz.
 *  Ergebnis in `zahl`; true, wenn noch eine Dame da ist */
function zaehle(b: Int8Array, k: readonly number[], mat: number): boolean {
  zahl.fill(0);
  let figuren = 0;
  let dame = false;
  for (const c of [0, 1]) { angriffe[c].fill(0); billigste[c].fill(99); linien[c].fill(0); }
  for (let f = 0; f < 120; f++) {
    if (f & 0x88) { f += 7; continue; }
    if (!b[f]) continue;
    const c = b[f] > 0 ? 0 : 1, s = c ? -1 : 1, p = b[f] * s, A = angriffe[c], M = billigste[c], w = WERTE[p];
    if (p === B) {
      linien[c][f & 7]++;
      for (const x of [f + 16 * s - 1, f + 16 * s + 1]) if (!(x & 0x88)) { A[x]++; M[x] = 1; }
      continue;
    }
    let felder = 0;
    for (const d of RICHT[p]) for (let x = f + d; !(x & 0x88); x += d) {
      A[x]++;
      if (M[x] > w) M[x] = w;
      if (b[x] * s <= 0) felder++;
      if (b[x] || p === N || p === K) break;
    }
    if (p === K) continue;
    figuren++;
    if (p === D) dame = true;
    zahl[PLATZ.felder] += s * felder;
  }
  for (const c of [0, 1]) {
    const s = c ? -1 : 1, A = angriffe[c], G = angriffe[1 - c], M = billigste[1 - c], kg = k[1 - c], v = 16 * s;
    const plus = (id: Punkt, n: number) => { zahl[PLATZ[id]] += s * n; };
    /** Steht auf Linie l ein gegnerischer Bauer weiter vorn als Reihe r? */
    const davor = (l: number, r: number) => {
      if (l < 0 || l > 7) return false;
      for (let y = r + 1; y < 7; y++) if (b[(c ? 7 - y : y) * 16 + l] === -s * B) return true;
      return false;
    };
    let laeufer = 0;
    for (let f = 0; f < 120; f++) {
      if (f & 0x88) { f += 7; continue; }
      const p = b[f] * s;
      if (p <= 0 || p === K) continue;
      const l = f & 7, r = c ? 7 - (f >> 4) : f >> 4;
      if ((G[f] && !A[f]) || (p !== B && M[f] < WERTE[p])) plus('angreifbar', p === B ? 0.5 : 1);
      if (p === B) {
        if ((l === 3 || l === 4) && r >= 3) plus('mittelbauer', 1);
        if (r >= 3 && !davor(l, r) && !davor(l - 1, r) && !davor(l + 1, r)) plus('freibauer', r - 3 + (b[f + v] || G[f + v] ? 0 : 1));
        continue;
      }
      if (Math.max(Math.abs(l - (kg & 7)), Math.abs((f >> 4) - (kg >> 4))) <= 3) plus('koenigsnaehe', 1);
      if (p === T && !linien[c][l]) plus('turmlinie', 1);
      if (p === L) laeufer++;
      if (p === N ? l === 0 || l === 7 || r === 0 || r === 7 : p === L && r === 0) plus('abseits', 1);
      if ((p === N || p === L) && r >= 3 && r <= 5 && billigste[c][f] === 1 && !davor(l - 1, r) && !davor(l + 1, r)) plus('vorposten', 1);
    }
    if (laeufer > 1) plus('laeuferpaar', 1);
    const kl = k[c] & 7;
    let offen = kl > 1 && kl < 6 ? 1 : 0;
    for (let l = Math.max(0, kl - 1); l <= Math.min(7, kl + 1); l++) if (!linien[c][l]) offen++;
    plus('koenigslinien', offen);
    if (sicheresSchach(b, kg, s, G)) plus('sicheresSchach', 1);
  }
  if (Math.abs(mat) >= 100) zahl[PLATZ.abtausch] = Math.sign(mat) * (14 - figuren);
  return dame;
}

/** Kann die Seite s dem König auf kg von einem Feld aus Schach geben, das der Gegner (Angriffe G) nicht angreift? */
function sicheresSchach(b: Int8Array, kg: number, s: number, G: Uint8Array): boolean {
  const steht = (x: number, d: number, passt: (p: number) => boolean) => {
    for (let y = x + d; !(y & 0x88); y += d) if (b[y]) return passt(b[y] * s);
    return false;
  };
  for (const d of SPRUNG) {
    const x = kg + d;
    if ((x & 0x88) || G[x] || b[x] * s > 0) continue;
    for (const e of SPRUNG) if (!((x + e) & 0x88) && b[x + e] === s * N) return true;
  }
  for (const d of RUNDUM) {
    const gerade = GERADE.includes(d);
    for (let x = kg + d; !(x & 0x88); x += d) {
      if (!G[x] && b[x] * s <= 0) for (const e of RUNDUM) {
        const e2 = GERADE.includes(e);
        if (steht(x, e, (p) => p === D || (p === T && gerade && e2) || (p === L && !gerade && !e2))) return true;
      }
      if (b[x]) break;
    }
  }
  return false;
}

const summe = (id: Punkt, dame: boolean) => zahl[PLATZ[id]] * PUNKTE[id][dame ? 0 : 1];
/** Punkte der Stellung ohne Figurenwerte, aus Sicht der Seite `seite` */
export function punkteWert(b: Int8Array, k: readonly number[], seite: number, mat: number, ids: readonly Punkt[]): number {
  const dame = zaehle(b, k, mat);
  let n = 0;
  for (const id of ids) n += summe(id, dame);
  return n * seite;
}
/** Dasselbe je Merkmal */
export function punkteJe(b: Int8Array, k: readonly number[], seite: number, mat: number, ids: readonly Punkt[]): Record<string, number> {
  const dame = zaehle(b, k, mat);
  return Object.fromEntries(ids.map((id) => [id, summe(id, dame) * seite || 0]));
}
