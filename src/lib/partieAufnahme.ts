// Eigene Partien von außerhalb (Leon 28.12.): Turnierpartien aus einer PGN-Datei oder von Hand.
// Nur das Rechnen; gespeichert wird in partienAendern.ts, Löschen und Zurückholen steht in partieGeloescht.ts.
import { START, type Knoten, type Meta, type Tab } from './analysis';
import type { Color, GameEntry } from './games';
import { idAusLink } from './partieDb';

/** ChessBase und ältere Programme schreiben Umlaute nicht als UTF-8 */
export function pgnText(b: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return new TextDecoder('windows-1252').decode(b);
  }
}

// ---------- Welche Seite bist du?
/** „Müller, Leon“ und „Leon Müller“ sind derselbe Name */
export const namensKey = (n: string | undefined) =>
  (n ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}_-]+/u).filter(Boolean).sort().join(' ');
export interface NameZahl {
  key: string;
  name: string;
  n: number;
}
/** alle Spieler, die häufigsten zuerst: In einer Sammlung eigener Partien bist du das */
export function namenZaehlen(metas: (Meta | undefined)[]): NameZahl[] {
  const m = new Map<string, NameZahl>();
  for (const x of metas)
    for (const name of [x?.white, x?.black]) {
      const key = namensKey(name);
      if (!key) continue;
      const da = m.get(key);
      if (da) da.n++;
      else m.set(key, { key, name: name!, n: 1 });
    }
  return [...m.values()].sort((a, b) => b.n - a.n);
}
export function farbeVon(m: Meta | undefined, ich: ReadonlySet<string>): Color | null {
  const w = ich.has(namensKey(m?.white));
  const s = ich.has(namensKey(m?.black));
  return w === s ? null : w ? 'white' : 'black';
}

// ---------- Partie anlegen
export function hauptzuege(N: (Knoten | null)[]): string[] {
  const out: string[] = [];
  for (let i = N[0]?.k[0]; i !== undefined && N[i]; i = N[i]!.k[0]) out.push(N[i]!.s!);
  return out;
}
/** Bedenkzeit in Sekunden: „5400+30“ aus einer PGN-Datei, „90+30“ von Hand (unter 180 sind Minuten gemeint) */
export function bedenkzeit(s: string | undefined): string | undefined {
  const m = /^\s*(\d+)\D{0,12}?(?:\+\s*(\d+)\D*)?$/.exec(s ?? '');
  if (!m) return undefined;
  return `${+m[1] < 180 ? +m[1] * 60 : +m[1]}+${m[2] ?? 0}`;
}
/** Turnierpartien nach den FIDE-Grenzen (Grundzeit + 60 Züge Aufschlag): bis 10 Minuten Blitz, unter 60 Schnellschach */
export function tempoAus(m: Meta): string {
  const tc = /^(\d+)\+(\d+)$/.exec(bedenkzeit(m.timeControl) ?? '');
  if (tc) {
    const sek = +tc[1] + 60 * +tc[2];
    return sek <= 600 ? 'Blitz' : sek < 3600 ? 'Rapid' : 'Classical';
  }
  return /blitz/i.test(m.event ?? '') ? 'Blitz' : /schnell|rapid/i.test(m.event ?? '') ? 'Rapid' : 'Classical';
}
/** gleiche Partie, gleiche Kennung: Zweimal eingelesen oder auf zwei Geräten hinzugefügt, bleibt sie eine */
export function eigeneId(m: Meta, zuege: string[]): string {
  const text = [m.date ?? '', namensKey(m.white), namensKey(m.black), zuege.join(' ')].join('|');
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return 'own-' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
/** Kennung bei Lichess oder Chess.com, wenn der Link sicher zu einer Partie führt */
export function plattformId(link: string | undefined): string | null {
  if (/lichess\.org/.test(link ?? '') && !/lichess\.org\/(?!analysis|training|practice)\w{8}(\w{4})?(\/(white|black))?(#\d+)?$/.test(link!)) return null;
  return idAusLink(link);
}

const elo = (s: string | undefined) => (/^\d{3,4}$/.test(s?.trim() ?? '') ? +s!.trim() : undefined);
/** Felder, die aus den Partiedaten folgen; beim Ändern der Daten neu gebildet */
export function felderAus(m: Meta, farbe: Color) {
  const weiss = farbe === 'white';
  return {
    farbe,
    zeit_ms: m.date ? new Date(m.date + 'T12:00').getTime() || 0 : 0,
    gegner: (weiss ? m.black : m.white)?.trim() || '?',
    gegnerElo: elo(weiss ? m.blackElo : m.whiteElo),
    eigeneElo: elo(weiss ? m.whiteElo : m.blackElo),
    ergebnis: m.result ?? '*',
    tempo: tempoAus(m),
    tc: bedenkzeit(m.timeControl),
    meta: { ...m, farbe },
  };
}
/** null: keine Züge oder nicht aus der Grundstellung */
export function partieAus(t: Pick<Tab, 'knoten' | 'meta' | 'quelle'>, farbe: Color, jetzt: number): GameEntry | null {
  const zuege = hauptzuege(t.knoten);
  if (!zuege.length || t.knoten[0]!.f !== START) return null;
  const m = t.meta ?? {};
  const moves = zuege.join(' ');
  const id = plattformId(t.quelle);
  const f = felderAus(m, farbe);
  if (id) {
    // aus Lichess oder Chess.com ausgeführt: dieselbe Partie, die der Partien-Check laden würde
    const cc = id.startsWith('cc-');
    const ich = (farbe === 'white' ? m.white : m.black)?.toLowerCase() ?? '';
    const { meta: _, ...rest } = f;
    return { ...rest, id, link: t.quelle!, tempo: m.event ?? '', tc: m.timeControl, plattform: cc ? 'chesscom' : 'lichess', konto: (cc ? 'cc:' : 'li:') + ich, moves, ...(cc ? { evals: null, mittel: null } : {}) };
  }
  return { ...f, id: eigeneId(m, zuege), link: '', plattform: 'eigen', konto: 'eigen', moves, evals: null, mittel: null, uhr: null, geaendert: jetzt };
}
/** Varianten, Kommentare oder Zeichnungen, die mit der Partie aufgehoben werden sollen */
export const hatAnmerkungen = (N: (Knoten | null)[]) => N.some((n) => n && (n.k.length > 1 || n.c || n.a?.length));
