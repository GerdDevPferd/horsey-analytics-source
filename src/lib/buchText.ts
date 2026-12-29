// Buchleser: Text einer PDF-Seite in Lesereihenfolge (Leon 29.12., Züge im Buchtext antippen). Ein PDF kennt nur einzelne
// Textstücke mit ihrer Lage. Hier werden daraus Zeilen, Spalten und ein durchgehender Text; zu jedem Zeichen bleibt bekannt,
// aus welchem Textstück es stammt, damit ein erkannter Zug auf der Seite markiert werden kann.

/** Textstück; Lage in Punkten der Seite (Maßstab 1), y = Grundlinie, nach unten wachsend */
export interface Stueck {
  s: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Schrift (Name im PDF) */
  f: string;
}
/** Rechteck eines Diagramms auf der Seite */
export interface Kasten {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Fluss {
  text: string;
  /** je Zeichen: Nummer des Textstücks (−1 = eingefügter Zwischenraum) */
  st: Int32Array;
  /** je Zeichen: Stelle im Textstück */
  zi: Int32Array;
  /** Stellen im Text, an denen ein Diagramm steht: [Stelle, Nummer des Kastens] */
  bretter: [number, number][];
}

interface Teil {
  x0: number;
  x1: number;
  y: number;
  h: number;
  st: number[];
  /** ≥ 0: kein Text, sondern dieses Diagramm */
  brett: number;
}

/** Spaltenrinnen: Stellen, an denen die meisten Zeilen eine Lücke haben. Schmale Rinnen sind kaum breiter als ein Wortabstand,
 *  aber Wortabstände liegen nicht untereinander. */
function rinnenFinden(zeilen: { h: number; m: { s: Stueck }[] }[]): number[] {
  const alle = zeilen.flatMap((z) => z.m.map((d) => d.s));
  if (zeilen.length < 8) return [];
  const x0 = Math.min(...alle.map((s) => s.x));
  const x1 = Math.max(...alle.map((s) => s.x + s.w));
  const treffer: { x: number; q: number }[] = [];
  for (let i = 15; i <= 85; i += 0.5) {
    const x = x0 + ((x1 - x0) * i) / 100;
    let l = 0;
    let quer = 0;
    for (const z of zeilen) {
      let a = -Infinity;
      let b = Infinity;
      for (const { s } of z.m) {
        if (s.x + s.w <= x + 0.5) a = Math.max(a, s.x + s.w);
        else if (s.x >= x - 0.5) b = Math.min(b, s.x);
        else a = b = x;
      }
      if (a === -Infinity || b === Infinity) continue;
      if (b - a > z.h * 0.8) l++;
      else quer++;
    }
    if (l >= 6 && l > (l + quer) * 0.62) treffer.push({ x, q: l / (l + quer) });
  }
  const aus: number[] = [];
  for (const t of treffer.sort((a, b) => b.q - a.q)) if (aus.every((x) => Math.abs(x - t.x) > (x1 - x0) * 0.12)) aus.push(t.x);
  return aus;
}

/** Zeilenteile: Stücke auf einer Grundlinie ohne große Lücke */
function teile(stuecke: Stueck[], kaesten: Kasten[]): Teil[] {
  const imBrett = (s: Stueck) => {
    const x = s.x + s.w / 2;
    const y = s.y - s.h * 0.35;
    return kaesten.some((k) => x > k.x - 1 && x < k.x + k.w + 1 && y > k.y - 1 && y < k.y + k.h + 1);
  };
  const da = stuecke.map((s, i) => ({ s, i })).filter(({ s }) => s.s.trim() && s.h > 0 && !imBrett(s));
  da.sort((a, b) => a.s.y - b.s.y || a.s.x - b.s.x);
  const zeilen: { y: number; h: number; m: typeof da }[] = [];
  for (const d of da) {
    let z = null;
    for (let i = zeilen.length - 1; i >= 0 && i > zeilen.length - 8; i--)
      if (Math.abs(zeilen[i].y - d.s.y) < Math.min(zeilen[i].h, d.s.h) * 0.45) {
        z = zeilen[i];
        break;
      }
    if (z) z.m.push(d);
    else zeilen.push({ y: d.s.y, h: d.s.h, m: [d] });
  }
  const aus: Teil[] = [];
  for (const z of zeilen) z.m.sort((a, b) => a.s.x - b.s.x);
  const rinnen = rinnenFinden(zeilen);
  for (const z of zeilen) {
    let t: Teil | null = null;
    for (const { s, i } of z.m) {
      const luecke = t ? s.x - t.x1 : 0;
      if (t && luecke < Math.max(s.h, t.h) * 1.7 && !(luecke > s.h * 0.8 && rinnen.some((x) => x > t!.x1 - 1 && x < s.x + 1))) {
        t.st.push(i);
        t.x1 = Math.max(t.x1, s.x + s.w);
        t.h = Math.max(t.h, s.h);
      } else {
        t = { x0: s.x, x1: s.x + s.w, y: s.y, h: s.h, st: [i], brett: -1 };
        aus.push(t);
      }
    }
  }
  kaesten.forEach((k, i) => aus.push({ x0: k.x, x1: k.x + k.w, y: k.y + k.h, h: k.h, st: [], brett: i }));
  return aus;
}

const oben = (t: Teil) => t.y - t.h;
/** Ein Zug oder Zugpaar am Anfang eines Zeilenteils (für Zugtabellen „1. P—K4   P—K4“) */
const ZUGARTIG = /^\W*(?:\d{1,3}\W+)?(?:[^\s]{0,7}[a-h][1-8]|(?:[KQRBNP]|Kt|[KQ]?R?[KQRB]?Kt?P?)\s?[-–—x×]|[O0]\s?[-–—])/;

/** Spalten: Die Seite wird an senkrechten Lücken geteilt, durch die höchstens wenige Zeilen (Überschriften) laufen */
function ordnen(t: Teil[], s: Stueck[], tiefe = 0): Teil[] {
  const nachY = () => [...t].sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.45 ? a.x0 - b.x0 : oben(a) - oben(b) || a.x0 - b.x0));
  if (t.length < 6 || tiefe > 3) return nachY();
  const x0 = Math.min(...t.map((a) => a.x0));
  const x1 = Math.max(...t.map((a) => a.x1));
  let best: { x: number; quer: number } | null = null;
  for (let i = 12; i <= 88; i++) {
    const x = x0 + ((x1 - x0) * i) / 100;
    let quer = 0;
    let l = 0;
    let r = 0;
    for (const a of t) {
      const gewicht = a.brett >= 0 ? 4 : 1;
      if (a.x1 <= x) l += gewicht;
      else if (a.x0 >= x) r += gewicht;
      else quer += gewicht;
    }
    if (l < 4 || r < 4 || quer > Math.min(l, r) * 0.45) continue;
    // bei Gleichstand die Mitte der Lücke
    if (!best || quer < best.quer || (quer === best.quer && Math.abs(i - 50) < Math.abs(((best.x - x0) / (x1 - x0)) * 100 - 50))) best = { x, quer };
  }
  if (!best) return nachY();
  const { x } = best;
  const links = t.filter((a) => a.x1 <= x);
  const rechts = t.filter((a) => a.x0 >= x);
  // Zugtabelle: links Weiß, rechts Schwarz auf derselben Zeile – die Zeilen nicht auseinanderreißen
  const str = (a: Teil) => a.st.map((i) => s[i].s).join('').trim();
  const paare = rechts.filter((r) => r.brett < 0 && ZUGARTIG.test(str(r)) && links.some((l) => l.brett < 0 && Math.abs(l.y - r.y) < l.h * 0.45 && /^\W*\d/.test(str(l)) && str(l).length < 24));
  if (paare.length >= 3 && paare.length > rechts.length * 0.5) return nachY();
  // durchlaufende Zeilen teilen die Seite in Bänder
  const quer = t.filter((a) => a.x0 < x && a.x1 > x).sort((a, b) => a.y - b.y);
  const aus: Teil[] = [];
  let rest = [links, rechts];
  for (const q of [...quer, null]) {
    const im = rest.map((r) => (q ? r.filter((a) => a.y - a.h / 2 < q.y - q.h / 2) : r));
    rest = rest.map((r, i) => r.filter((a) => !im[i].includes(a)));
    for (const b of im) aus.push(...ordnen(b, s, tiefe + 1));
    if (q) aus.push(q);
  }
  return aus;
}

/** Durchgehender Text einer Seite */
export function fluss(stuecke: Stueck[], kaesten: Kasten[] = []): Fluss {
  let text = '';
  const st: number[] = [];
  const zi: number[] = [];
  const bretter: [number, number][] = [];
  const dazu = (c: string) => {
    text += c;
    st.push(-1);
    zi.push(0);
  };
  for (const t of ordnen(teile(stuecke, kaesten), stuecke)) {
    if (t.brett >= 0) {
      bretter.push([text.length, t.brett]);
      dazu('\n');
      continue;
    }
    let ende = NaN;
    for (const i of t.st) {
      const s = stuecke[i];
      if (s.x - ende > s.h * 0.14 && !/\s$/.test(text)) dazu(' ');
      for (let k = 0; k < s.s.length; k++) {
        const c = s.s[k];
        text += /\s/.test(c) ? ' ' : c;
        st.push(i);
        zi.push(k);
      }
      ende = s.x + s.w;
    }
    dazu('\n');
  }
  return { text, st: Int32Array.from(st), zi: Int32Array.from(zi), bretter };
}
