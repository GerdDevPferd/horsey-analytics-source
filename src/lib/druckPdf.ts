// PDF-Datei aus der Druckseite (Leon 27.12.): Apps auf dem Homebildschirm des iPhones öffnen keinen Druckdialog.
// Dort setzt der Browser die Seite in einem unsichtbaren iframe, hier wird jedes Wort an seiner Stelle in eine PDF-Datei
// geschrieben. Die Schriften Times und Helvetica bringt jeder PDF-Leser mit; ihre Breiten gleichen denen von
// Times New Roman und Arial, mit denen das iframe setzt. Diagramme und Zeichen außerhalb von WinAnsi werden Bilder.

const PT = 0.75; // CSS-Pixel → Punkt
const MM = 96 / 25.4; // Millimeter → CSS-Pixel
const RAND = { x: 17 * MM, y: 16 * MM };
const BREITE = 176 * MM;
/** Bildpunkte je CSS-Pixel, etwa 290 dpi */
const SCHAERFE = 3;

type Farbe = [number, number, number];
type Bild = { b: number; h: number; jpeg: Uint8Array };
type Teil = { x: number; y: number; b: number; h: number } & (
  | { art: 'text'; text: string; schrift: number; groesse: number; auf: number; farbe: Farbe }
  | { art: 'bild'; bild: Bild }
  | { art: 'flaeche'; farbe: Farbe; rund: boolean }
);

const SCHRIFTEN = ['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic', 'Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'];
const WIN = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
/** Text als WinAnsi-Bytes, null = ein Zeichen fehlt dort */
export function winAnsi(s: string): number[] | null {
  const out: number[] = [];
  for (const z of s) {
    const c = z.codePointAt(0)!;
    if ((c >= 32 && c < 127) || (c >= 160 && c < 256)) out.push(c);
    else {
      const i = WIN.indexOf(z);
      if (i < 0 || (c >= 128 && c < 160)) return null;
      out.push(128 + i);
    }
  }
  return out;
}

const farbeAus = (s: string): Farbe | null => {
  const m = s.match(/[\d.]+/g)?.map(Number);
  return !m || m.length < 3 || m[3] === 0 ? null : [m[0] / 255, m[1] / 255, m[2] / 255];
};

function jpeg(c: HTMLCanvasElement): Bild {
  const roh = atob(c.toDataURL('image/jpeg', 0.92).split(',')[1]);
  const bild = { b: c.width, h: c.height, jpeg: Uint8Array.from(roh, (z) => z.charCodeAt(0)) };
  c.width = c.height = 0; // Safari gibt den Speicher sonst spät frei
  return bild;
}
function leinwand(b: number, h: number, schaerfe: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b * schaerfe));
  c.height = Math.max(1, Math.round(h * schaerfe));
  const k = c.getContext('2d')!;
  k.fillStyle = '#fff';
  k.fillRect(0, 0, c.width, c.height);
  return { c, k };
}

const figuren = new Map<string, Promise<HTMLImageElement>>();
function figur(url: string): Promise<HTMLImageElement> {
  let p = figuren.get(url);
  if (!p) {
    p = new Promise((ok, nein) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => nein(new Error('Figur lässt sich nicht laden'));
      i.src = url;
    });
    figuren.set(url, p);
  }
  return p;
}

/** Zeichnet die SVGs der Druckseite (Diagramm, Review-Kurve, Roboter) selbst: Safari lässt Bilder in SVG-Bildern gern weg */
async function svgBild(svg: SVGSVGElement, b: number, h: number): Promise<Bild> {
  const { c, k } = leinwand(b, h, SCHAERFE);
  const v = svg.viewBox.baseVal;
  k.scale(c.width / v.width, c.height / v.height);
  const zeichne = async (e: Element, deckung: number) => {
    const st = e.ownerDocument.defaultView!.getComputedStyle(e);
    const n = (a: string) => Number(e.getAttribute(a) ?? 0);
    k.globalAlpha = deckung * (Number(st.opacity) || 1);
    const malen = (p: Path2D) => {
      if (st.fill !== 'none') {
        k.fillStyle = st.fill;
        k.fill(p);
      }
      if (st.stroke !== 'none') {
        k.strokeStyle = st.stroke;
        k.lineWidth = parseFloat(st.strokeWidth) || 1;
        k.lineCap = st.strokeLinecap as CanvasLineCap;
        k.lineJoin = st.strokeLinejoin as CanvasLineJoin;
        k.setLineDash((st.strokeDasharray.match(/[\d.]+/g) ?? []).map(Number));
        k.stroke(p);
      }
    };
    const p = new Path2D();
    switch (e.tagName) {
      case 'g': {
        const d = k.globalAlpha;
        for (const x of e.children) await zeichne(x, d);
        return;
      }
      case 'rect':
        p.rect(n('x'), n('y'), n('width'), n('height'));
        return malen(p);
      case 'circle':
        p.arc(n('cx'), n('cy'), n('r'), 0, 7);
        return malen(p);
      case 'line':
        p.moveTo(n('x1'), n('y1'));
        p.lineTo(n('x2'), n('y2'));
        return malen(p);
      case 'polygon':
        return malen(new Path2D('M' + e.getAttribute('points') + 'Z'));
      case 'path':
        return malen(new Path2D(e.getAttribute('d')!));
      case 'image': {
        const bild = await figur(e.getAttribute('href')!);
        k.drawImage(bild, n('x'), n('y'), n('width'), n('height'));
        return;
      }
      case 'text':
        k.fillStyle = st.fill;
        k.font = `${st.fontSize} Arial, sans-serif`;
        k.textAlign = 'center';
        k.fillText(e.textContent ?? '', n('x'), n('y'));
    }
  };
  for (const e of svg.children) await zeichne(e, 1);
  return jpeg(c);
}

/** alles, was auf der gesetzten Seite zu sehen ist, mit Ort in CSS-Pixeln */
async function sammeln(d: Document): Promise<Teil[]> {
  const w = d.defaultView!;
  const teile: Teil[] = [];
  const mess = document.createElement('canvas').getContext('2d')!;
  const gang = d.createTreeWalker(d.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n: Node | null = gang.currentNode; n; n = gang.nextNode()) {
    if (n.nodeType === 1) {
      const e = n as Element;
      if (e.tagName !== 'svg' && e.closest('svg')) continue;
      const r = e.getBoundingClientRect();
      const st = w.getComputedStyle(e);
      if (e.tagName === 'svg') teile.push({ art: 'bild', x: r.x, y: r.y, b: r.width, h: r.height, bild: await svgBild(e as SVGSVGElement, r.width, r.height) });
      const grund = farbeAus(st.backgroundColor);
      if (grund && e !== d.body) teile.push({ art: 'flaeche', x: r.x, y: r.y, b: r.width, h: r.height, farbe: grund, rund: st.borderTopLeftRadius === '50%' });
      const linie = (breite: string, stil: string, farbe: string, x: number, y: number, b: number, h: number) => {
        const f = farbeAus(farbe);
        if (parseFloat(breite) > 0 && stil !== 'none' && f) teile.push({ art: 'flaeche', x, y, b, h, farbe: f, rund: false });
      };
      const [o, u, l, re] = [st.borderTopWidth, st.borderBottomWidth, st.borderLeftWidth, st.borderRightWidth].map(parseFloat);
      linie(st.borderTopWidth, st.borderTopStyle, st.borderTopColor, r.x, r.y, r.width, o);
      linie(st.borderBottomWidth, st.borderBottomStyle, st.borderBottomColor, r.x, r.bottom - u, r.width, u);
      linie(st.borderLeftWidth, st.borderLeftStyle, st.borderLeftColor, r.x, r.y, l, r.height);
      linie(st.borderRightWidth, st.borderRightStyle, st.borderRightColor, r.right - re, r.y, re, r.height);
      continue;
    }
    const text = n.nodeValue ?? '';
    const e = n.parentElement!;
    if (!text.trim() || e.closest('svg')) continue;
    const st = w.getComputedStyle(e);
    const fett = Number(st.fontWeight) >= 600;
    const kursiv = st.fontStyle !== 'normal';
    const schrift = (/Times/.test(st.fontFamily) ? 0 : 4) + (fett ? 1 : 0) + (kursiv ? 2 : 0);
    const groesse = parseFloat(st.fontSize);
    const farbe = farbeAus(st.color) ?? [0, 0, 0];
    const css = `${kursiv ? 'italic ' : ''}${fett ? 'bold ' : ''}${groesse}px ${st.fontFamily}`;
    mess.font = css;
    const auf = mess.measureText('H').fontBoundingBoxAscent;
    const stueck = (von: number, bis: number) => {
      const bereich = d.createRange();
      bereich.setStart(n!, von);
      bereich.setEnd(n!, bis);
      const rs = [...bereich.getClientRects()].filter((r) => r.width > 0);
      if (!rs.length) return;
      if (rs.length > 1 && bis - von > 1) {
        // mitten im Wort umbrochen: Zeichen für Zeichen
        for (let i = von; i < bis; i++) stueck(i, i + 1);
        return;
      }
      const r = rs[0];
      const wort = text.slice(von, bis);
      const ort = { x: r.x, y: r.y, b: r.width, h: r.height };
      if (winAnsi(wort)) teile.push({ art: 'text', ...ort, text: wort, schrift, groesse, auf, farbe });
      else {
        const { c, k } = leinwand(r.width, r.height, 6);
        k.scale(6, 6);
        k.font = css;
        k.fillStyle = st.color;
        k.fillText(wort, 0, auf);
        teile.push({ art: 'bild', ...ort, bild: jpeg(c) });
      }
    };
    for (const m of text.matchAll(/\S+/g)) stueck(m.index, m.index + m[0].length);
  }
  return teile;
}

export interface Block {
  oben: number;
  unten: number;
  /** so viel muss darunter noch auf die Seite passen (Überschriften) */
  danach?: number;
  /** beginnt immer eine neue Seite */
  neu?: boolean;
}
/** Oberkanten der Seiten: Kein Block wird zerschnitten, solange er auf eine Seite passt */
export function umbruch(bloecke: Block[], hoehe: number): number[] {
  const seiten: number[] = [];
  for (const b of [...bloecke].sort((a, z) => a.oben - z.oben)) {
    const start = seiten[seiten.length - 1];
    if (start === undefined || (b.oben > start && (b.neu || b.unten + (b.danach ?? 0) - start > hoehe))) seiten.push(b.oben);
  }
  return seiten.length ? seiten : [0];
}

function bloecke(d: Document, teile: Teil[]): Block[] {
  const fest: Block[] = [...d.querySelectorAll('figure, .review, tr, h1, h2')].map((e) => {
    const r = e.getBoundingClientRect();
    return { oben: r.top, unten: r.bottom, danach: /^H/.test(e.tagName) ? 40 * MM : 0 };
  });
  // alles Übrige zeilenweise
  const zeilen: Block[] = [];
  for (const t of [...teile].sort((a, z) => a.y - z.y)) {
    if (fest.some((b) => t.y >= b.oben - 1 && t.y + t.h <= b.unten + 1)) continue;
    const z = zeilen[zeilen.length - 1];
    if (z && t.y < z.unten - 2) z.unten = Math.max(z.unten, t.y + t.h);
    else zeilen.push({ oben: t.y, unten: t.y + t.h });
  }
  const alle = [...fest, ...zeilen].sort((a, z) => a.oben - z.oben);
  const heft = d.querySelector('.heft')?.getBoundingClientRect().top;
  const erster = heft === undefined ? undefined : alle.find((b) => b.oben >= heft - 1);
  if (erster) erster.neu = true;
  return alle;
}

const z = (x: number) => String(Math.round(x * 100) / 100);

/** Seiten zu einer PDF-Datei zusammensetzen */
export function pdfBytes(teile: Teil[], seiten: number[], papier: { b: number; h: number }, titel: string): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const stuecke: Uint8Array[] = [];
  let laenge = 0;
  const stellen: number[] = [];
  const dazu = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    stuecke.push(b);
    laenge += b.length;
  };
  const objekt = (nr: number, kopf: string, strom?: Uint8Array) => {
    stellen[nr] = laenge;
    dazu(`${nr} 0 obj\n${strom ? kopf.replace(/>>$/, `/Length ${strom.length}>>\nstream\n`) : kopf}`);
    if (strom) {
      dazu(strom);
      dazu('\nendstream');
    }
    dazu('\nendobj\n');
  };
  const utf16 = 'FEFF' + [...Array(titel.length).keys()].map((i) => titel.charCodeAt(i).toString(16).padStart(4, '0')).join('');
  dazu('%PDF-1.4\n');
  dazu(new Uint8Array([37, 226, 227, 207, 211, 10]));
  const bilder = teile.flatMap((t) => (t.art === 'bild' ? [t.bild] : []));
  const S0 = 4; // Schriften
  const B0 = S0 + SCHRIFTEN.length;
  const P0 = B0 + bilder.length;
  objekt(1, '<</Type/Catalog/Pages 2 0 R>>');
  objekt(2, `<</Type/Pages/Count ${seiten.length}/Kids[${seiten.map((_, i) => `${P0 + 2 * i} 0 R`).join(' ')}]>>`);
  objekt(3, `<</Title<${utf16}>/Producer(Horsey Analytics)>>`);
  SCHRIFTEN.forEach((s, i) => objekt(S0 + i, `<</Type/Font/Subtype/Type1/BaseFont/${s}/Encoding/WinAnsiEncoding>>`));
  bilder.forEach((b, i) => objekt(B0 + i, `<</Type/XObject/Subtype/Image/Width ${b.b}/Height ${b.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode>>`, b.jpeg));
  const H = papier.h * PT;
  let bildNr = 0;
  const nummer = new Map(teile.flatMap((t) => (t.art === 'bild' ? [[t, bildNr++] as const] : [])));
  seiten.forEach((oben, i) => {
    const ende = seiten[i + 1] ?? Infinity;
    const auf = teile.filter((t) => t.y >= oben - 0.5 && t.y < ende - 0.5);
    const zeilen: string[] = [];
    for (const t of auf) {
      const x = (t.x + RAND.x) * PT;
      const y = H - (t.y - oben + RAND.y) * PT; // Oberkante, PDF zählt von unten
      if (t.art === 'text') {
        const hex = winAnsi(t.text)!.map((c) => c.toString(16).padStart(2, '0')).join('');
        zeilen.push(`BT /F${t.schrift} ${z(t.groesse * PT)} Tf ${t.farbe.map(z).join(' ')} rg ${z(x)} ${z(y - t.auf * PT)} Td <${hex}> Tj ET`);
      } else if (t.art === 'bild') zeilen.push(`q ${z(t.b * PT)} 0 0 ${z(t.h * PT)} ${z(x)} ${z(y - t.h * PT)} cm /B${nummer.get(t)} Do Q`);
      else if (t.rund) {
        const r = (t.b * PT) / 2;
        const [mx, my] = [x + r, y - r];
        // Punkt als sehr kurze Linie mit runden Enden
        zeilen.push(`q ${t.farbe.map(z).join(' ')} RG ${z(2 * r)} w 1 J ${z(mx)} ${z(my)} m ${z(mx + 0.01)} ${z(my)} l S Q`);
      } else zeilen.push(`${t.farbe.map(z).join(' ')} rg ${z(x)} ${z(y - t.h * PT)} ${z(t.b * PT)} ${z(t.h * PT)} re f`);
    }
    const mittel = auf.flatMap((t) => (t.art === 'bild' ? [`/B${nummer.get(t)} ${B0 + nummer.get(t)!} 0 R`] : [])).join(' ');
    objekt(P0 + 2 * i, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${z(papier.b * PT)} ${z(H)}]/Contents ${P0 + 2 * i + 1} 0 R/Resources<</Font<<${SCHRIFTEN.map((_, n) => `/F${n} ${S0 + n} 0 R`).join(' ')}>>/XObject<<${mittel}>>>>>>`);
    objekt(P0 + 2 * i + 1, '<<>>', enc.encode(zeilen.join('\n')));
  });
  const start = laenge;
  dazu(`xref\n0 ${stellen.length}\n0000000000 65535 f \n${stellen.slice(1).map((s) => String(s).padStart(10, '0') + ' 00000 n \n').join('')}`);
  dazu(`trailer\n<</Size ${stellen.length}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${start}\n%%EOF\n`);
  const out = new Uint8Array(laenge);
  let i = 0;
  for (const s of stuecke) {
    out.set(s, i);
    i += s.length;
  }
  return out;
}

/** Druckseite (analyseDruck.ts) → PDF-Datei; immer einspaltig */
export async function pdfDatei(html: string): Promise<File> {
  const f = document.createElement('iframe');
  f.style.cssText = `position:fixed;left:-9999px;top:0;width:${BREITE}px;height:1000px;border:0;visibility:hidden`;
  document.body.appendChild(f);
  try {
    const d = f.contentDocument!;
    d.open();
    d.write(html.replace(/Georgia, 'Times New Roman', serif/g, "'Times New Roman', Times, serif").replace(/system-ui[^;}"]*sans-serif/g, 'Arial, Helvetica, sans-serif'));
    d.close();
    const st = d.createElement('style');
    st.textContent = `body{margin:0!important;width:${BREITE}px!important;max-width:none!important;font-kerning:none;font-variant-ligatures:none;-webkit-text-size-adjust:100%;text-size-adjust:100%}.zwei .text{column-count:auto!important}`;
    d.head.appendChild(st);
    d.documentElement.style.overflow = 'hidden';
    const teile = await sammeln(d);
    const papier = /size: letter/.test(html) ? { b: 215.9 * MM, h: 279.4 * MM } : { b: 210 * MM, h: 297 * MM };
    const seiten = umbruch(bloecke(d, teile), papier.h - 2 * RAND.y);
    const titel = d.title || 'Horsey Analytics';
    return new File([pdfBytes(teile, seiten, papier, titel)], titel.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 80) + '.pdf', { type: 'application/pdf' });
  } finally {
    f.remove();
  }
}
