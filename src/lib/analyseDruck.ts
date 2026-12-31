// Analyse als PDF (Leon 14.12.): druckfertige Seite mit Partiedaten, Zügen, Kommentaren, Stellungsdiagrammen
// und auf Wunsch der Review-Grafik. Der Browser macht daraus über „Drucken › Als PDF speichern“ die Datei.
// Das Layout ist einspaltig mit festen Millimetermaßen, damit es auf A4 und US-Letter gleich gut passt.
import cburnett from '@lichess-org/chessground/assets/chessground.cburnett.css?raw';
import { fehlerText } from './netz';
import type { Knoten, Meta } from './analysis';
import * as RV from './review';
import { t, zeigeSan } from './i18n.svelte';
import { weitergeben } from './abgleich';
import { ask, message } from './dialog.svelte';
import { pdfDatei } from './druckPdf';

export interface DruckOptionen {
  kommentare: boolean;
  varianten: boolean;
  /** Diagramm an Stellungen, die in der Kommentar-Kachel markiert sind */
  markiert: boolean;
  /** Diagramm nach jedem kommentierten Hauptzug */
  nachKommentar: boolean;
  /** Diagramm alle n Züge der Hauptlinie (0 = aus) */
  alleN: number;
  /** Diagramm der gerade gezeigten Stellung */
  aktuell: boolean;
  /** Diagramm der Schlussstellung */
  ende: boolean;
  review: boolean;
  papier: 'A4' | 'Letter';
  /** Diagramme aus der Sicht von Schwarz */
  dreh: boolean;
  /** Zeichen ?! ? ?? aus dem Partie-Review hinter den Zügen (Leon 15.12.) */
  zeichen: boolean;
  /** gezeichnete Pfeile und Kreise in den Diagrammen */
  pfeile: boolean;
  /** Figurinen (♘) statt Buchstaben */
  figurinen: boolean;
  /** zweispaltiger Satz */
  zweispaltig: boolean;
  /** Erklärungen des Rule-Bots */
  regel: boolean;
}

export const STANDARD: DruckOptionen = { kommentare: true, varianten: true, markiert: true, nachKommentar: false, alleN: 0, aktuell: false, ende: true, review: true, papier: 'A4', dreh: false, zeichen: true, pfeile: true, figurinen: false, zweispaltig: false, regel: true };

const FIG: Record<string, string> = {};
for (const m of cburnett.matchAll(/piece\.(\w+)\.(white|black)\s*\{\s*background-image:\s*url\('([^']+)'\)/g)) FIG[m[1] + m[2]] = m[3];
const ROLLE: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Stellungsdiagramm als SVG (Brett 8 × 45 Einheiten, Koordinaten am Rand), druckfreundliche Farben */
const PFEILFARBE: Record<string, string> = { G: '#15781b', R: '#882020', B: '#003088', Y: '#c28a00' };

export function diagrammSvg(fen: string, dreh: boolean, zuletzt?: string, pfeile?: string[]): string {
  const S = 45;
  const R = 12; // Rand für Koordinaten
  const brett = fen.split(' ')[0].split('/');
  const teile: string[] = [];
  const von = zuletzt ? [zuletzt.charCodeAt(0) - 97, +zuletzt[1] - 1] : null;
  const nach = zuletzt ? [zuletzt.charCodeAt(2) - 97, +zuletzt[3] - 1] : null;
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      const x = (dreh ? 7 - f : f) * S + R;
      const y = (dreh ? r : 7 - r) * S;
      const hell = (f + r) % 2 === 1;
      const markiert = (von && von[0] === f && von[1] === r) || (nach && nach[0] === f && nach[1] === r);
      teile.push(`<rect x="${x}" y="${y}" width="${S}" height="${S}" fill="${markiert ? (hell ? '#e6e29a' : '#b9b46a') : hell ? '#f0e4cf' : '#b8987a'}"/>`);
    }
  brett.forEach((zeile, i) => {
    let f = 0;
    for (const ch of zeile) {
      if (/\d/.test(ch)) {
        f += +ch;
        continue;
      }
      const r = 7 - i;
      const url = FIG[ROLLE[ch.toLowerCase()] + (ch === ch.toUpperCase() ? 'white' : 'black')];
      const x = (dreh ? 7 - f : f) * S + R;
      const y = (dreh ? r : 7 - r) * S;
      if (url) teile.push(`<image href="${url}" x="${x}" y="${y}" width="${S}" height="${S}"/>`);
      f++;
    }
  });
  for (let i = 0; i < 8; i++) {
    const rang = dreh ? i + 1 : 8 - i;
    const linie = String.fromCharCode(97 + (dreh ? 7 - i : i));
    teile.push(`<text x="${R / 2}" y="${i * S + S / 2 + 4}" class="k">${rang}</text>`);
    teile.push(`<text x="${R + i * S + S / 2}" y="${8 * S + 10}" class="k">${linie}</text>`);
  }
  // Pfeile und Kreise (wie auf dem Brett gezeichnet)
  const mitte = (q: string) => {
    const f = q.charCodeAt(0) - 97;
    const r = +q[1] - 1;
    return [((dreh ? 7 - f : f) + 0.5) * S + R, ((dreh ? r : 7 - r) + 0.5) * S];
  };
  for (const p of pfeile ?? []) {
    const farbe = PFEILFARBE[p[0]] ?? PFEILFARBE.G;
    const [x1, y1] = mitte(p.slice(1, 3));
    if (p.length === 3) {
      teile.push(`<circle cx="${x1}" cy="${y1}" r="${S / 2 - 3}" fill="none" stroke="${farbe}" stroke-width="3.5" opacity="0.8"/>`);
      continue;
    }
    const [x2, y2] = mitte(p.slice(3, 5));
    const l = Math.hypot(x2 - x1, y2 - y1);
    const kx = x2 - ((x2 - x1) / l) * 13;
    const ky = y2 - ((y2 - y1) / l) * 13;
    const nx = (-(y2 - y1) / l) * 8;
    const ny = ((x2 - x1) / l) * 8;
    teile.push(`<g opacity="0.8"><line x1="${x1}" y1="${y1}" x2="${kx}" y2="${ky}" stroke="${farbe}" stroke-width="6" stroke-linecap="round"/><polygon points="${x2},${y2} ${kx + nx},${ky + ny} ${kx - nx},${ky - ny}" fill="${farbe}"/></g>`);
  }
  const amZug = fen.split(' ')[1] === 'w';
  teile.push(`<rect x="${R}" y="0" width="${8 * S}" height="${8 * S}" fill="none" stroke="#444" stroke-width="1.2"/>`);
  // kleiner Punkt: wer am Zug ist
  const yPunkt = amZug !== dreh ? 8 * S - 6 : 6;
  teile.push(`<circle cx="${R + 8 * S + 7}" cy="${yPunkt}" r="4" fill="${amZug ? '#fff' : '#222'}" stroke="#222" stroke-width="1"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${R + 8 * S + 14} ${8 * S + 14}" class="dia">${teile.join('')}</svg>`;
}

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function reviewSvg(N: (Knoten | null)[], review: RV.ReviewDaten | undefined, texte: Texte): string {
  const erg = RV.auswerten(N, review);
  if (!erg.kurve.some((x) => x !== null)) return '';
  const B = 600;
  const H = 110;
  const xs = erg.kurve.length > 1 ? B / (erg.kurve.length - 1) : B;
  const pkt: string[] = [];
  erg.kurve.forEach((w, i) => {
    if (w !== null) pkt.push(`${(i * xs).toFixed(1)},${(H - (w / 100) * H).toFixed(1)}`);
  });
  const fl = `0,${H} ${pkt.join(' ')} ${pkt[pkt.length - 1].split(',')[0]},${H}`;
  const FARBE: Record<string, string> = { ungenau: '#56b4e9', fehler: '#e69f00', patzer: '#df5353' };
  const punkte = erg.zuege
    .filter((z) => z.urteil)
    .map((z) => {
      const i = erg.ids.indexOf(z.id);
      return `<circle cx="${i * xs}" cy="${H - ((erg.kurve[i] ?? 50) / 100) * H}" r="3.5" fill="${FARBE[z.urteil!]}"/>`;
    })
    .join('');
  const pz = (x: number | null) => (x === null ? '–' : x.toFixed(1) + ' %');
  const zeile = (u: 'ungenau' | 'fehler' | 'patzer') =>
    `<tr><td><span class="pkt" style="background:${FARBE[u]}"></span>${esc(texte[u])} ${RV.URTEIL_ZEICHEN[u]}</td><td>${erg.zaehl.weiss[u]}</td><td>${erg.zaehl.schwarz[u]}</td></tr>`;
  return `<div class="review"><svg viewBox="0 0 ${B} ${H}" preserveAspectRatio="none" class="kurve"><rect width="${B}" height="${H}" fill="#555"/><polygon points="${fl}" fill="#f4f4f4"/><line x1="0" x2="${B}" y1="${H / 2}" y2="${H / 2}" stroke="#999" stroke-dasharray="4 3"/>${punkte}</svg>
<table class="gn"><thead><tr><th></th><th>${esc(texte.weiss)}</th><th>${esc(texte.schwarz)}</th></tr></thead><tbody>
<tr><td>${esc(texte.genau)}</td><td><b>${pz(erg.genauigkeit.weiss)}</b></td><td><b>${pz(erg.genauigkeit.schwarz)}</b></td></tr>${zeile('ungenau')}${zeile('fehler')}${zeile('patzer')}</tbody></table></div>`;
}

export interface Texte {
  titel: string;
  weiss: string;
  schwarz: string;
  genau: string;
  ungenau: string;
  fehler: string;
  patzer: string;
  erstellt: string;
}

export const druckTexte = (): Texte & { inhalt: string } => ({
  titel: t('an.start'),
  weiss: t('rv.weiss'),
  schwarz: t('rv.schwarz'),
  genau: t('rv.genau'),
  ungenau: t('rv.ungenau'),
  fehler: t('rv.fehler'),
  patzer: t('rv.patzer'),
  erstellt: t('ax.fuss', { d: new Date().toLocaleDateString() }),
  inhalt: t('ax.heftInhalt'),
});

const FIGURINE: Record<string, string> = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
/** SAN für den Druck: Figurinen (unabhängig von der Sprache) oder Buchstaben der Sprache */
const sanDruck = (san: string, fig: boolean) => (fig ? esc(san).replace(/[KQRBN]/g, (x) => `<span class="fig">${FIGURINE[x]}</span>`) : esc(zeigeSan(san)));

export type DruckAnalyse = { name: string; knoten: (Knoten | null)[]; akt: number; meta?: Meta; review?: RV.ReviewDaten; /** Erklärungen des Rule-Bots je Knoten */ regel?: Record<number, string> };

/** Ganze Druckseite als HTML */
export function druckHtml(a: DruckAnalyse, o: DruckOptionen, texte: Texte): string {
  return seite(a.name?.trim() || texte.titel, o, partieHtml(a, o, texte, 'h1'), texte);
}

/** Turnierheft (Leon 15.12.): mehrere gespeicherte Analysen in einem PDF, vorne ein Inhaltsverzeichnis */
export function heftHtml(liste: DruckAnalyse[], titel: string, o: DruckOptionen, texte: Texte & { inhalt: string }): string {
  const ergebnis = (m?: Meta) => (m?.result && m.result !== '*' ? m.result.replace(/1\/2/g, '½') : '');
  const zeile = (a: DruckAnalyse, i: number) => {
    const m = a.meta ?? {};
    const sp = m.white || m.black ? `${esc(m.white?.trim() || '?')} – ${esc(m.black?.trim() || '?')}` : esc(a.name || '');
    return `<tr><td>${i + 1}.</td><td>${m.round ? esc('R ' + m.round) : ''}</td><td>${sp}</td><td>${ergebnis(m)}</td></tr>`;
  };
  const inhalt = `<h1>${esc(titel)}</h1><h2 class="ihv">${esc(texte.inhalt)}</h2><table class="toc">${liste.map(zeile).join('')}</table>`;
  const partien = liste.map((a, i) => `<section class="partie${i ? ' neu' : ''}">${partieHtml(a, o, texte, 'h2', i + 1)}</section>`).join('\n');
  return seite(titel, o, inhalt + `<div class="heft">${partien}</div>`, texte);
}

/** Roboter wie der Knopf in der Notation (lib/Icon.svelte) */
const ROBOTER = '<svg class="robi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -4"/><path d="M12 2v2M9 12v9M15 12v9M5 16l4 -2M15 14l4 2M9 18h6M10 8v.01M14 8v.01"/></svg>';

function partieHtml(a: DruckAnalyse, o: DruckOptionen, texte: Texte, h: 'h1' | 'h2', nummer?: number): string {
  const N = a.knoten;
  const m = a.meta ?? {};
  const haupt = RV.hauptlinie(N);
  // ?! ? ?? aus dem Review hinter den Zügen der Hauptlinie
  const urteil = new Map<number, string>();
  if (o.zeichen && a.review) for (const z of RV.auswerten(N, a.review).zuege) if (z.urteil) urteil.set(z.id, RV.URTEIL_ZEICHEN[z.urteil]);
  const inHaupt = new Set(haupt);
  const diaBei = new Set<number>();
  haupt.forEach((id, i) => {
    const n = N[id]!;
    if (o.markiert && n.d) diaBei.add(id);
    if (o.nachKommentar && i > 0 && n.c?.trim()) diaBei.add(id);
    if (o.alleN > 0 && i > 0 && i % (o.alleN * 2) === 0) diaBei.add(id);
  });
  if (o.aktuell && N[a.akt]) diaBei.add(a.akt);
  if (o.ende && haupt.length > 1) diaBei.add(haupt[haupt.length - 1]);
  // markierte oder aktuelle Stellungen in Varianten: Diagramm nach dem Hauptzug, an dem die Variante abzweigt
  const nachVariante = new Map<number, number[]>();
  for (const id of diaBei) {
    if (inHaupt.has(id)) continue;
    let c = id;
    while (!inHaupt.has(N[c]!.p!)) c = N[c]!.p!;
    const hauptKind = N[N[c]!.p!]!.k[0];
    nachVariante.set(hauptKind, [...(nachVariante.get(hauptKind) ?? []), id]);
  }

  const zugText = (id: number, nr: boolean) => {
    const n = N[id]!;
    const p = N[n.p!]!;
    const w = p.f.split(' ')[1] === 'w';
    const z = +p.f.split(' ')[5];
    return (w ? z + '.' : nr ? z + '…' : '') + ' ' + sanDruck(n.s ?? '', o.figurinen) + (urteil.get(id) ?? '');
  };
  const regel = (id: number) => (o.regel && a.regel?.[id] ? `<span class="rb">${ROBOTER}${esc(a.regel[id])}</span>` : '');
  const kom = (id: number) => [o.kommentare && N[id]!.c?.trim() ? `<span class="kom">${esc(N[id]!.c!.trim())}</span>` : '', regel(id)].filter(Boolean).join(' ');
  /** Variante als Text (rekursiv, in Klammern) */
  const variante = (start: number): string => {
    const teile: string[] = [];
    let cur: number | undefined = start;
    let nr = true;
    while (cur !== undefined) {
      const n: Knoten = N[cur]!;
      teile.push(zugText(cur, nr) + (kom(cur) ? ' ' + kom(cur) : ''));
      nr = !!kom(cur);
      const kinder: number[] = n.k;
      if (o.varianten) for (const v of kinder.slice(1)) teile.push('(' + variante(v) + ')');
      if (kinder.length > 1) nr = true;
      cur = kinder[0];
    }
    return teile.join(' ');
  };

  const bloecke: string[] = [];
  let absatz: string[] = [];
  const absatzZu = () => {
    if (absatz.length) bloecke.push(`<p class="zuege">${absatz.join(' ')}</p>`);
    absatz = [];
  };
  const dia = (id: number, unter: string) => {
    absatzZu();
    const n = N[id]!;
    bloecke.push(`<figure>${diagrammSvg(n.f, o.dreh, n.u, o.pfeile ? n.a : undefined)}<figcaption>${unter}</figcaption></figure>`);
  };
  if (o.kommentare && N[0]!.c?.trim()) bloecke.push(`<p class="kom vorweg">${esc(N[0]!.c!.trim())}</p>`);
  if (diaBei.has(0) || (haupt.length === 1 && o.ende)) dia(0, '');
  let nr = true;
  for (let i = 1; i < haupt.length; i++) {
    const id = haupt[i];
    const n = N[id]!;
    const vater = N[n.p!]!;
    absatz.push(`<b>${zugText(id, nr)}</b>`);
    nr = false;
    if (kom(id)) {
      absatz.push(kom(id));
      nr = true;
    }
    if (o.varianten && vater.k.length > 1) {
      for (const v of vater.k.slice(1)) absatz.push(`<span class="var">(${variante(v)})</span>`);
      nr = true;
    }
    if (diaBei.has(id)) {
      dia(id, zugText(id, true));
      nr = true;
    }
    for (const v of nachVariante.get(id) ?? []) {
      dia(v, zugText(v, true));
      nr = true;
    }
    // Mit Erklärung des Rule-Bots steht jeder Zug für sich, sonst wird daraus ein einziger langer Absatz
    if (regel(id)) absatzZu();
  }
  const ergebnis = m.result && m.result !== '*' ? m.result.replace('1/2', '½').replace('1/2', '½') : '';
  if (ergebnis) absatz.push(`<b>${ergebnis}</b>`);
  absatzZu();

  const spieler = (name?: string, elo?: string) => (name?.trim() ? esc(name.trim()) + (elo?.trim() ? ` <span class="elo">(${esc(elo.trim())})</span>` : '') : '');
  const kopfSpieler = m.white || m.black ? `<div class="spieler">${spieler(m.white, m.whiteElo) || '?'} – ${spieler(m.black, m.blackElo) || '?'}${ergebnis ? ` <b>${ergebnis}</b>` : ''}</div>` : '';
  const kopfZeile = [m.event, m.round ? 'R ' + m.round : '', m.site, m.date ? new Date(m.date).toLocaleDateString() : '', m.timeControl].filter((x) => x?.trim()).map((x) => esc(x!.trim())).join(' · ');
  const titel = (nummer ? nummer + '. ' : '') + (a.name?.trim() || texte.titel);
  return `<${h}>${esc(titel)}</${h}>
${kopfSpieler}
${kopfZeile ? `<div class="meta">${kopfZeile}</div>` : '<div class="meta"></div>'}
${o.review ? reviewSvg(N, a.review, texte) : ''}
<div class="text">${bloecke.join('\n')}</div>`;
}

function seite(titel: string, o: DruckOptionen, inhalt: string, texte: Texte): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(titel)}</title><style>
@page { size: ${o.papier === 'Letter' ? 'letter' : 'A4'} portrait; margin: 16mm 17mm 16mm 17mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font: 10.5pt/1.5 Georgia, 'Times New Roman', serif; color: #111; width: 176mm; max-width: 100%; }
h1 { font: 600 15pt/1.25 system-ui, -apple-system, 'Segoe UI', sans-serif; margin: 0 0 1mm; }
.spieler { font: 12pt/1.3 system-ui, -apple-system, 'Segoe UI', sans-serif; margin: 0 0 1mm; }
.elo { color: #555; font-size: 10pt; }
.meta { font: 9pt/1.3 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #555; margin: 0 0 4mm; padding-bottom: 2mm; border-bottom: 0.3mm solid #999; }
.zuege { margin: 0 0 2.5mm; text-align: left; orphans: 2; widows: 2; }
.zuege b { font-weight: 700; }
.var { color: #444; font-size: 9.5pt; }
.var .kom, .kom { font-style: italic; color: #222; }
.rb { font: 9pt/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #444; }
.robi { width: 3.2mm; height: 3.2mm; vertical-align: -0.5mm; margin-right: 0.8mm; }
.vorweg { margin: 0 0 3mm; }
figure { margin: 2mm auto 4mm; width: 68mm; break-inside: avoid; page-break-inside: avoid; text-align: center; }
figure .dia { width: 68mm; height: auto; display: block; }
figure .k { font: 9px system-ui, sans-serif; fill: #444; text-anchor: middle; }
figcaption { font: 9pt system-ui, sans-serif; color: #444; margin-top: 1mm; }
.review { display: flex; gap: 5mm; align-items: center; margin: 0 0 5mm; break-inside: avoid; page-break-inside: avoid; }
.review .kurve { width: 110mm; height: 22mm; border: 0.3mm solid #777; flex: none; }
.gn { font: 8.5pt/1.35 system-ui, sans-serif; border-collapse: collapse; }
.gn td, .gn th { padding: 0 2mm; text-align: right; }
.gn td:first-child, .gn th:first-child { text-align: left; padding-left: 0; }
.pkt { display: inline-block; width: 2mm; height: 2mm; border-radius: 50%; margin-right: 1mm; }
.fuss { font: 8pt system-ui, sans-serif; color: #888; margin-top: 6mm; }
@media screen { body { margin: 10mm auto; } }
h2 { font: 600 12.5pt/1.25 system-ui, -apple-system, 'Segoe UI', sans-serif; margin: 0 0 1mm; break-after: avoid; page-break-after: avoid; }
.fig { font-family: 'Segoe UI Symbol', 'DejaVu Sans', 'Noto Sans Symbols 2', 'Apple Symbols', sans-serif; font-weight: normal; }
.zwei .text { column-count: 2; column-gap: 7mm; }
.zwei figure, .zwei figure .dia { width: 60mm; }
.partie.neu { margin-top: 8mm; padding-top: 4mm; border-top: 0.4mm solid #333; }
.toc { font: 10pt/1.5 system-ui, sans-serif; border-collapse: collapse; margin-bottom: 6mm; }
.toc td { padding: 0 3mm 0 0; }
.ihv { margin-top: 4mm; }
.heft { break-before: page; page-break-before: always; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style></head><body${o.zweispaltig ? ' class="zwei"' : ''}>
${inhalt}
<div class="fuss">${esc(texte.erstellt)}</div>
</body></html>`;
}

/** iPhone und iPad: In Apps vom Homebildschirm öffnet sich kein Druckdialog (Leon 27.12.), darum dort eine fertige
 *  PDF-Datei fürs Teilen-Menü. In dem stehen auch „Drucken“ und „In Dateien sichern“. */
export const alsDatei = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));

/** Druckt die Seite über ein unsichtbares iframe (der Druckdialog bietet „Als PDF speichern“) */
export async function drucken(html: string) {
  if (alsDatei()) {
    try {
      const datei = await pdfDatei(html);
      // Das Teilen-Menü öffnet sich nur direkt nach einem Tippen, darum die Rückfrage
      if (await ask(t('ax.pdfFertig'), t('ax.pdfTeilen'))) await weitergeben(datei);
    } catch (e) {
      void message(t('ax.pdfFehler', { fehler: fehlerText(e) }));
    }
    return;
  }
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(f);
  const d = f.contentDocument!;
  d.open();
  d.write(html);
  d.close();
  const los = () => {
    f.contentWindow!.focus();
    f.contentWindow!.print();
    setTimeout(() => f.remove(), 60_000);
  };
  // Bilder (Figuren als data-URL) sind sofort da; kurz warten, damit Safari das Layout fertig hat
  setTimeout(los, 250);
}

