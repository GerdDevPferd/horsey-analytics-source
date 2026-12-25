// Regelblatt des Rule-Bots als Druckseite (Leon 25.12.). Regeln, Reihenfolge und Stufen kommen aus der Regel-Engine;
// hier stehen nur Gestaltung, Überschriften und die fett gesetzten Stellen. PDFs erzeugen: node scripts/regelblatt_pdf.mjs
import fs from 'node:fs';
import { BLATT, blattFuerStufe, STUFEN, STUFEN_MIT_PRUEFUNG, type BlattTeil } from '../packages/regel-engine/src/engine';
import { blattTeil, blattText, stufeName, type Sprache } from '../packages/regel-engine/src/texte';

const cburnett = fs.readFileSync('node_modules/@lichess-org/chessground/assets/chessground.cburnett.css', 'utf8');
const logo = fs.readFileSync('public/icons/logo.svg', 'utf8');

export type Fassung = 'einfach' | 'voll';
/** Dateinamen unter public/rulesheets/, verlinkt in lib/regelErklaerung.ts */
export const DATEI: Record<Sprache, Record<Fassung, string>> = {
  de: { einfach: 'Regelblatt-Einstieg.pdf', voll: 'Regelblatt-alle-Stufen.pdf' },
  en: { einfach: 'Rule-sheet-beginners.pdf', voll: 'Rule-sheet-all-levels.pdf' },
};
const OBEN = STUFEN.length;
/** Letzte Stufe des einfachen Blatts: danach müssen Schlagfolgen über das ganze Brett gerechnet werden */
export const EINFACH_BIS = Math.max(...STUFEN.filter((s) => s.blatt?.schlagen2 === 'schlagen2a').map((s) => s.nr));
const PRUEF_AB = STUFEN_MIT_PRUEFUNG[0].nr;
/** Drei Bereiche: am Brett zu sehen, vorauszurechnen, nur mit Prüfung */
export const BEREICHE = [
  { von: 1, bis: EINFACH_BIS },
  { von: EINFACH_BIS + 1, bis: PRUEF_AB - 1 },
  { von: PRUEF_AB, bis: OBEN },
];

export interface Zeile { id: string; teil: BlattTeil; stufen: number[]; bereich: number }
/** Alle Zeilen in Spielreihenfolge, abweichende Fassungen niedriger Stufen direkt an der Stelle der Zeile, die sie ersetzen */
export function zeilen(bis = OBEN): Zeile[] {
  const jeStufe = STUFEN.map((s) => blattFuerStufe(s.nr));
  const out: Zeile[] = [];
  for (const b of BLATT) {
    const ids = STUFEN.map((s) => (b.id === 'allgemein' && s.pruefTiefe ? 'allgemeinPruefung' : b.id === 'pruefung' && s.nachsicht !== undefined ? 'pruefungStellung' : s.blatt?.[b.id] ?? b.id));
    for (const id of [...new Set(ids)]) {
      const stufen = STUFEN.filter((_, i) => jeStufe[i].some((z) => z.id === id)).map((s) => s.nr);
      if (!stufen.length || stufen[0] > bis || out.some((z) => z.id === id)) continue;
      out.push({ id, teil: b.teil, stufen, bereich: BEREICHE.findIndex((x) => stufen[0] <= x.bis) });
    }
  }
  // Fassungen derselben Zeile: die für niedrigere Stufen zuerst
  const platz = (z: Zeile) => BLATT.findIndex((b) => b.id === z.id || (b.id === 'pruefung' && z.id === 'pruefungStellung') || STUFEN.some((s) => s.blatt?.[b.id] === z.id));
  return out.filter((z) => !z.id.startsWith('allgemein')).sort((a, b) => platz(a) - platz(b) || a.stufen[0] - b.stufen[0]);
}

/** Wörter aus dem Regeltext, die fett stehen. Ohne Eintrag: der Anfang bis zum Doppelpunkt oder Fragezeichen.
 *  Zeilen mit '' gehören zur Regel darüber und stehen eingerückt. tests/regelblattPdf.test.ts prüft, dass die Stellen vorkommen. */
export const FETT: Record<Sprache, Record<string, string>> = {
  de: {
    matt: 'Matt in einem Zug', mattTurm: '', drohtAbzug: '', schlagen1: 'Wenn du schlagen kannst, tu es.', gabel: '', spiessFesselungAbzug: '',
    ueberlastungHinlenkung: '', bauerKombi: '', schlagen2a: 'Schlagen, aber nur ohne Verlust', schlagen2: 'Schlagen, aber nur ohne Verlust',
    schlagenBauern: '', umwandeln: 'Bauern umwandeln', sicher: 'Kein Zug, nach dem der Gegner Material gewinnt oder matt setzt.',
    gegnerKombi: 'der Gegner eine Kombination spielen kann', ungedeckt: 'mehr eigene Figuren ungedeckt', bauernSchonen: 'Keine neuen Doppel- oder isolierten Bauern',
    koenig: 'zieht der König nur zur Rochade', zentrumFrei: 'keine Figur direkt vor den eigenen d- oder e-Bauern', dame: 'Die Dame zieht erst',
    geschlossen: 'die Stellung geschlossen halten', freibauerVor: 'Freibauer', freibauerSchutz: 'Eigenen Freibauern schützen',
    freibauerBlockade: 'Freibauern mit einem Springer blockieren', bauernAngreifen: 'Bauern angreifen', schwacherBauer: 'Isolierten Bauern angreifen',
    tauschAnbieten: 'Tausch anbieten', mehrheit: 'die Bauernmehrheit vorziehen', laeuferSpringer: 'die Stellung öffnen',
    figurVerbessern: 'Der Figur mit den wenigsten Feldern', bauerKoenig: '', bauerMitte: 'Bauernzug in der Mitte', bauer: 'Irgendein anderer Bauernzug.',
    bauernHolen: 'Bauern holen', koenigMitte: 'König zur Mitte', mitte: 'am meisten vom Rand zur Mitte', zufall: 'irgendein Zug',
    l6aktiv: 'Aktiv spielen', l6drohung: 'Extrapunkte', l6bauern: 'Keine Doppel- oder isolierten Bauern', l6tuerme: 'Türme', mitteTie: 'am weitesten vom Rand zur Mitte',
  },
  en: {
    matt: 'mate in one', mattTurm: '', drohtAbzug: '', schlagen1: 'If you can capture, do it.', gabel: '', spiessFesselungAbzug: '',
    ueberlastungHinlenkung: '', bauerKombi: '', schlagen2a: 'Capture, but only without losing material', schlagen2: 'Capture, but only without losing material',
    schlagenBauern: '', bauerKoenig: '', schwacherBauer: 'Attack an isolated pawn', falscherLaeufer: 'don’t steer into the wrong-bishop endgame',
    umwandeln: 'Promote a pawn', sicher: 'No move after which the opponent wins material or mates.', gegnerKombi: 'the opponent can play a combination',
    ungedeckt: 'more of your pieces stand undefended', bauernSchonen: 'No new doubled or isolated pawns', koenig: 'the king moves only to castle',
    zentrumFrei: 'no piece right in front of your own d- or e-pawn', dame: 'The queen moves only once', geschlossen: 'keep the position closed',
    freibauerVor: 'Passed pawn', freibauerSchutz: 'Protect your passed pawn', freibauerBlockade: 'Blockade an enemy passed pawn', bauernAngreifen: 'attack pawns',
    bauernHolen: 'grab pawns', tauschAnbieten: 'offer trades', mehrheit: 'push the pawn majority', laeuferSpringer: 'open the position',
    figurVerbessern: 'Give the piece with the fewest squares', koenigMitte: 'king to the center', bauerMitte: 'Pawn move in the center', bauer: 'Any other pawn move.',
    zufall: 'any move', l6bauern: 'No doubled or isolated pawns', mitte: 'furthest from the edge toward the center',
    l6aktiv: 'Play actively', l6tuerme: 'Rooks', l6drohung: 'Extra points', mitteTie: 'furthest from the edge toward the center',
  },
};

const T = {
  de: {
    titelEinfach: 'Regelblatt für den Einstieg', titelVoll: 'Regelblatt für alle Stufen',
    stufe: 'Stufe', stufen: 'Stufen',
    soEinfach: ['Such dir eine Stufe aus. Es gelten nur die Zeilen mit einem Punkt in ihrer Spalte.', 'Geh sie vor jedem Zug von oben nach unten durch.', 'Spiel den ersten Zug, den eine Zeile vorgibt.'],
    soVoll: ['Such dir eine Stufe aus. Zeilen mit einer höheren Zahl überspringst du, umrandete gelten nur für die genannten Stufen.', 'Geh die übrigen vor jedem Zug von oben nach unten durch.', 'Spiel den ersten Zug, den eine Zeile vorgibt.'],
    bereiche: ['Am Brett zu sehen', 'Einige Züge vorausrechnen', 'Planen und jeden Zug prüfen'],
    werte: 'Was die Figuren wert sind', brett: 'Zur Mitte: Welcher Zug ist besser?',
    brettText: 'Zahl des Zielfelds minus Zahl des Startfelds: Der größte Gewinn zählt. Bei Gleichstand gewinnt das Zielfeld mit der höheren Zahl, danach wählst du frei. Beispiel: Springer von b1 nach c3 bringt 2, nach a3 bringt 0.',
    zufall1: 'Auf Stufe 1 wählst du bei Gleichstand immer frei.',
    hand: 'Von Hand:', handText: 'So viele Zugfolgen rechnet kein Mensch durch. Frag dich stattdessen: Verliert mein Zug etwas, oder übersehe ich einen Gewinn? Dann nimm den nächsten Zug nach den Regeln.',
    seite: (n: number) => `Seite ${n} von 2`, weiter: 'Noch kein Zug gefunden? Weiter auf der Rückseite.',
    elo: 'Die Stufen und ihr vorläufig geschätztes Lichess-Rating im Schnellschach', ausBlatt: 'Rule-Bot · Horsey Analytics',
    lichess: ['Gegen ihn spielen: ', ' (nicht immer online, Zahl im Chat = Stufe)'],
    vonBis: (a: number, b: number) => `Stufe ${a} bis ${b}`,
    tiefe: 'Halbzüge je Stufe:', nachsicht: 'Erlaubter Rückstand je Stufe:',
  },
  en: {
    titelEinfach: 'Rule sheet for beginners', titelVoll: 'Rule sheet for all levels',
    stufe: 'Level', stufen: 'Levels',
    soEinfach: ['Pick a level. Only the lines with a dot in its column apply.', 'Before every move, go through them from top to bottom.', 'Play the first move a line gives you.'],
    soVoll: ['Pick a level. Skip every line with a higher number; outlined ones apply only on the levels named.', 'Before every move, go through the others from top to bottom.', 'Play the first move a line gives you.'],
    bereiche: ['Visible on the board', 'Calculate a few moves', 'Plan and verify every move'],
    werte: 'What the pieces are worth', brett: 'Toward the center: which move is better?',
    brettText: 'Number of the target square minus number of the starting square: the biggest gain wins. If tied, the target square with the higher number wins, then choose freely. Example: knight from b1 to c3 gains 2, to a3 gains 0.',
    zufall1: 'On level 1, always choose freely between equal moves.',
    hand: 'By hand:', handText: 'No human calculates that many lines. Ask yourself instead: does my move lose something, or am I missing a win? Then take the next move the rules give.',
    seite: (n: number) => `Page ${n} of 2`, weiter: 'No move found yet? Continue overleaf.',
    elo: 'The levels and their provisional estimated Lichess rapid rating', ausBlatt: 'Rule-Bot · Horsey Analytics',
    lichess: ['Play against it: ', ' (not always online, number in chat = level)'],
    vonBis: (a: number, b: number) => `Levels ${a} to ${b}`,
    tiefe: 'Plies per level:', nachsicht: 'Allowed shortfall per level:',
  },
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function regelHtml(z: Zeile, l: Sprache): string {
  const s = blattText(z.id, z.stufen.at(-1)!, l);
  const f = FETT[l][z.id] ?? /^.{3,46}?[:?](?= )/.exec(s)?.[0] ?? '';
  const i = f ? s.indexOf(f) : -1;
  return i < 0 ? esc(s) : `${esc(s.slice(0, i))}<b>${esc(f)}</b>${esc(s.slice(i + f.length))}`;
}
const unter = (id: string, l: Sprache) => FETT[l][id] === '' || /^l6(mitte|tuerme|koenig|bauern|drohung)$/.test(id);

const figur = (rolle: string) => new RegExp(`\\.${rolle}\\.white[^{]*\\{[^}]*?(data:image[^'")]+)`).exec(cburnett)![1];
const werte = () => ([['pawn', 1], ['knight', 3], ['bishop', 3], ['rook', 5], ['queen', 9]] as const).map(([r, n]) => `<span><img src="${figur(r)}">${n}</span>`).join('');
const ringe = () => {
  let s = '';
  for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) {
    const n = Math.min(f, 7 - f, r, 7 - r);
    s += `<i class="r${n}">${n}</i>`;
  }
  return `<div class="ringe">${s}</div>`;
};

const CSS = `
@page { size: A4; margin: 0 }
* { box-sizing: border-box; margin: 0 }
body { font: 10pt/1.25 Carlito, Calibri, sans-serif; color: #1b1b1b; -webkit-print-color-adjust: exact }
.seite { width: 210mm; height: 297mm; padding: 10mm 12mm 8mm; display: flex; flex-direction: column; break-after: page; overflow: hidden }
.seite:last-child { break-after: auto }
header { display: flex; align-items: center; gap: 3mm; margin-bottom: 3.5mm }
header svg { width: 9mm; height: 9mm }
h1 { font-size: 17pt; line-height: 1.1; letter-spacing: -.01em; flex: 1 }
header small { color: #666; font-size: 8pt }
ol.so { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin-bottom: 3mm; counter-reset: a }
ol.so li { counter-increment: a; display: flex; gap: 2mm }
ol.so li::before { content: counter(a); font-weight: 700; font-size: 15pt; line-height: 1; color: #3b6ea5 }
h2 { font-size: 10pt; margin: 3mm 0 .8mm }
.z { border-top: .2mm solid #dcdcdc; break-inside: avoid }
footer { margin-top: auto; padding-top: 2mm; display: flex; justify-content: space-between; color: #666; font-size: 7.5pt }
footer a { color: inherit } footer span { white-space: nowrap }
.b0 { --f: #1f6b49 } .b1 { --f: #2f62a0 } .b2 { --f: #9c3f27 }

.voll { font-size: 9.2pt; line-height: 1.17 }
.voll h2 { margin: .6em 0 .15em; font-size: 1.1em }
.voll.rueck header { margin-bottom: 0 } .voll.rueck h1 { font-size: 12pt } .voll.rueck header svg { width: 6mm; height: 6mm }
.voll .z { display: grid; grid-template-columns: 9mm 9mm 9mm 1fr; padding: .17em 0 }
.voll .z p { padding-left: 2mm }
.voll .z.u p { padding-left: 6mm }
.pille { grid-row: 1; justify-self: start; align-self: start; min-width: 7.4mm; padding: 0 1mm; text-align: center; border-radius: 1mm; background: var(--f); color: #fff; font-weight: 700; font-size: .87em; line-height: 1.3 }
.pille.nur { background: #fff; color: var(--f); box-shadow: inset 0 0 0 .3mm var(--f) }
.b0 .pille { grid-column: 1 } .b1 .pille { grid-column: 2 } .b2 .pille { grid-column: 3 }
.voll .z p { grid-column: 4; grid-row: 1 }
.leg { display: flex; gap: 5mm; align-items: center; font-size: 8pt }
.leg span { display: flex; gap: 1.5mm; align-items: center }
.weiter { text-align: right; font-weight: 700; padding-top: 2mm }
.stufen { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; font-size: .87em }
.stufen h3 { font-size: 1em; color: var(--f); border-bottom: .4mm solid var(--f); margin-bottom: .6mm }
.stufen div div { display: flex; gap: 1.5mm } .stufen b { width: 4mm; text-align: right } .stufen i { font-style: normal; margin-left: auto; color: #555 }

.einfach { font-size: 12.5pt; line-height: 1.22 }
.einfach ol.so { font-size: 10pt; margin-bottom: 4mm }
.einfach .kopf, .einfach .z { display: grid; grid-template-columns: repeat(var(--n), 9mm) 1fr }
.einfach .kopf { align-items: end } .einfach .kopf b { text-align: center; font-size: 14pt; line-height: 1.1; color: var(--f) }
.einfach .kopf span { padding-left: 4mm; font-size: 9pt; color: #555 }
.einfach h2 { font-size: 11pt; margin: 2.6mm 0 .8mm; padding-left: calc(var(--n) * 9mm + 4mm) }
.einfach .z { padding: 1.05mm 0; align-items: start }
.einfach .z p { grid-column: auto; padding-left: 4mm }
.punkt { height: 4.8mm; display: grid; place-items: center }
.punkt::after { content: ''; width: 3.4mm; height: 3.4mm; border-radius: 50%; background: var(--f) }
.punkt.leer::after { width: 1mm; height: 1mm; background: #c9c9c9 }
.unten { display: grid; grid-template-columns: 38mm 1fr; gap: 7mm; margin-top: 5mm; font-size: 9pt; align-items: center }
.unten h3 { font-size: 11pt; margin-bottom: 1mm } .unten h3:not(:first-child) { margin-top: 4mm }
.ringe { display: grid; grid-template-columns: repeat(8, 1fr); width: 38mm; height: 38mm; border: .3mm solid #888 }
.ringe i { font-style: normal; font-size: 8pt; display: grid; place-items: center }
.r0 { background: #fff } .r1 { background: #dcebe2 } .r2 { background: #a6cdb7 } .r3 { background: #1f6b49; color: #fff; font-weight: 700 }
.werte { display: flex; gap: 6mm; font-size: 14pt; font-weight: 700 } .werte span { display: flex; align-items: center; gap: 1mm } .werte img { width: 8mm; height: 8mm }
`;

export function regelblattHtml(fassung: Fassung, l: Sprache): string {
  const t = T[l];
  const einfach = fassung === 'einfach';
  const kopf = (n: number) => `<header>${logo}<h1>${einfach ? t.titelEinfach : t.titelVoll}</h1><small>${einfach ? t.vonBis(1, EINFACH_BIS) : t.seite(n)}</small></header>`;
  const so = `<ol class="so">${(einfach ? t.soEinfach : t.soVoll).map((s) => `<li><span>${s}</span></li>`).join('')}</ol>`;
  const fuss = `<footer><span>${t.ausBlatt}</span><span>${t.lichess[0]}<a href="https://lichess.org/@/Rule-Bot">lichess.org/@/Rule-Bot</a>${t.lichess[1]}</span><span>horsey-analytics.pages.dev</span></footer>`;
  const alle = zeilen(einfach ? EINFACH_BIS : OBEN);
  const mitTiteln = (l0: Zeile[], f: (z: Zeile) => string) => l0.map((z, i) => (z.teil !== l0[i - 1]?.teil ? `<h2>${blattTeil(z.teil, l)}</h2>` : '') + f(z)).join('');
  let seiten: string;
  if (einfach) {
    const st = STUFEN.slice(0, EINFACH_BIS);
    const zeile = (z: Zeile) => `<div class="z">${st.map((s) => `<span class="punkt${z.stufen.includes(s.nr) ? '' : ' leer'}"></span>`).join('')}<p>${regelHtml(z, l)}</p></div>`;
    seiten = `<section class="seite einfach b0" style="--n:${EINFACH_BIS}">${kopf(1)}${so}
      <div class="kopf">${st.map((s) => `<b>${s.nr}</b>`).join('')}<span>${st.map((s) => `${s.nr} ${stufeName(s.nr, l)}`).join(' · ')}</span></div>
      ${mitTiteln(alle, zeile)}
      <div class="unten">${ringe()}<div><h3>${t.brett}</h3><p>${t.brettText} ${t.zufall1}</p><h3>${t.werte}</h3><div class="werte">${werte()}</div></div></div>
      ${fuss}</section>`;
  } else {
    const pille = (z: Zeile) => (z.stufen.at(-1) === OBEN ? `<span class="pille">${z.stufen[0]}</span>` : `<span class="pille nur">${z.stufen.length > 1 ? `${z.stufen[0]}–${z.stufen.at(-1)}` : z.stufen[0]}</span>`);
    const zeile = (z: Zeile) => `<div class="z b${z.bereich}${unter(z.id, l) ? ' u' : ''}">${pille(z)}<p>${regelHtml(z, l)}${z.teil === 'pruefung' ? jeStufe(z) : ''}${z === alle.at(-1) ? `<br><b>${t.hand}</b> ${t.handText}` : ''}</p></div>`;
    /** Werte, die sich innerhalb der Zeile je Stufe unterscheiden; im Text steht nur der der höchsten Stufe */
    const jeStufe = (z: Zeile) => {
      const s = STUFEN.filter((x) => z.stufen.includes(x.nr));
      const teil = (name: string, f: (x: (typeof s)[number]) => string) => (new Set(s.map(f)).size > 1 ? ` ${name} ${s.map((x) => `${x.nr}: ${f(x)}`).join('; ')}.` : '');
      const komma = (n: number) => (l === 'de' ? n.toFixed(1).replace('.', ',') : n.toFixed(1));
      return teil(t.tiefe, (x) => String(x.pruefTiefe)) + teil(t.nachsicht, (x) => komma((x.nachsicht ?? 0) / 100));
    };
    const vorn = (z: Zeile) => z.teil === 'zuerst' || z.teil === 'aussortieren';
    const legende = `<div class="leg">${BEREICHE.map((b, i) => `<span class="b${i}"><i class="pille" style="font-style:normal">${b.von}–${b.bis}</i>${t.bereiche[i]}</span>`).join('')}</div>`;
    const stufen = `<h2>${t.elo}</h2><div class="stufen">${BEREICHE.map((b, i) => `<div class="b${i}"><h3>${t.bereiche[i]}</h3>${STUFEN.slice(b.von - 1, b.bis).map((s) => `<div><b>${s.nr}</b>${stufeName(s.nr, l)}<i>≈ ${s.elo}</i></div>`).join('')}</div>`).join('')}</div>`;
    seiten = `<section class="seite voll">${kopf(1)}${so}${legende}${mitTiteln(alle.filter(vorn), zeile)}<p class="weiter">${t.weiter}</p>${fuss}</section>
      <section class="seite voll rueck">${kopf(2)}${mitTiteln(alle.filter((z) => !vorn(z)), zeile)}${stufen}${fuss}</section>`;
  }
  return `<!doctype html><html lang="${l}"><meta charset="utf-8"><title>${einfach ? t.titelEinfach : t.titelVoll} · Rule-Bot</title><style>${CSS}</style><body>${seiten}</body></html>`;
}
