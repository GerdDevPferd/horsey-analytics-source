// Buchleser: Text und Bilder aus einer PDF-Seite holen (Leon 28./29.12.). Alle Lagen in Punkten der Seite (Maßstab 1),
// unabhängig vom Zoom. Gerechnet wird damit in buchRechnen.ts.
import type { PDFPageProxy } from 'pdfjs-dist';
import type { Brett } from './brettSuche';
import { UMGEBUNG } from './amZug';
import type { Fluss, Kasten, Stueck } from './buchText';
import type { BuchZug } from './buchZuege';

export async function textLesen(page: PDFPageProxy): Promise<Stueck[]> {
  const vp = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  return items.flatMap((i) => {
    if (!('str' in i) || !i.str) return [];
    const [x, y] = vp.convertToViewportPoint(i.transform[4], i.transform[5]);
    return [{ s: i.str, x, y, w: i.width, h: Math.hypot(i.transform[2], i.transform[3]), f: i.fontName }];
  });
}

/** Ausschnitt der Seite zeichnen; k = Lage in Punkten, s = Bildpunkte je Punkt */
export async function ausschnitt(page: PDFPageProxy, k: Kasten, s: number): Promise<ImageData> {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(k.w * s));
  c.height = Math.max(1, Math.round(k.h * s));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, canvasContext: ctx, viewport: page.getViewport({ scale: s, offsetX: -k.x * s, offsetY: -k.y * s }) }).promise;
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** Bild der ganzen Seite für die Brettsuche; s = Bildpunkte je Punkt */
export async function seitenBild(page: PDFPageProxy): Promise<{ img: ImageData; s: number }> {
  const vp = page.getViewport({ scale: 1 });
  const s = Math.min(3, 1000 / vp.width);
  return { img: await ausschnitt(page, { x: 0, y: 0, w: vp.width, h: vp.height }, s), s };
}

/** Rand um das Brett im zweiten Bild (Anteil der Brettkante) */
export const UM = UMGEBUNG + 0.03;
export const ENG = 0.05;
export interface BrettBilder {
  /** Brett mit etwa 45 Pixeln je Feld, unabhängig vom Zoom */
  nah: ImageData;
  /** Brett mit Umgebung (Zeichen für die Seite am Zug, Reihenziffern) */
  um: ImageData;
}
export async function brettBilder(page: PDFPageProxy, b: Brett): Promise<BrettBilder> {
  const kante = Math.min(b.w, b.h);
  const bild = (px: number, rand: number) => {
    const m = kante * rand;
    return ausschnitt(page, { x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m }, px / kante);
  };
  return { nah: await bild(360, ENG), um: await bild(420, UM) };
}

/** Ein Zug (oder ein Stück davon, bei Zeilenumbruch) auf der Seite, in Punkten */
export interface Flaeche extends Kasten {
  id: number;
  unsicher: boolean;
}
let messen: CanvasRenderingContext2D | null = null;
/** Wo die Züge der Seite stehen; die Breite der Zeichen ist geschätzt, das PDF kennt nur die Breite ganzer Textstücke */
export function flaechen(seite: number, zuege: BuchZug[], fl: Fluss, st: Stueck[]): Flaeche[] {
  messen ??= document.createElement('canvas').getContext('2d')!;
  messen.font = '100px serif';
  const breit = (x: string) => messen!.measureText(x).width;
  const aus: Flaeche[] = [];
  for (const z of zuege) {
    if (z.seite !== seite) continue;
    const teile: Flaeche[] = [];
    for (let i = z.von; i < z.bis; ) {
      const n = fl.st[i];
      let j = i + 1;
      while (j < z.bis && fl.st[j] === n) j++;
      if (n >= 0) {
        const t = st[n];
        const f = t.w / Math.max(1e-6, breit(t.s));
        const x = t.x + breit(t.s.slice(0, fl.zi[i])) * f;
        const w = breit(t.s.slice(fl.zi[i], fl.zi[j - 1] + 1)) * f;
        const v = teile.at(-1);
        if (v && Math.abs(v.y + t.h * 0.85 - t.y) < t.h * 0.4 && x - v.x - v.w < t.h * 0.6 && x > v.x) v.w = x + w - v.x;
        else teile.push({ x, y: t.y - t.h * 0.85, w, h: t.h * 1.15, id: z.id, unsicher: z.unsicher });
      }
      i = j;
    }
    aus.push(...teile.filter((t) => t.w > 1));
  }
  return aus;
}
