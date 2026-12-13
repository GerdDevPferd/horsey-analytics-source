// Taktik und Endspiele aus fremden Partien (Leons Liste 22): PGN-Dateien (z. B. Partie-Datenbanken, Partien anderer
// Spieler) einlesen und wie eigene Partien durchsuchen. Die Partien werden nicht gespeichert, nur die gefundenen
// Aufgaben; welche Partien schon geprüft sind, merken sich Taktik/Endspiele über die id (Hash der Partie).
import { parsePgn } from 'chessops/pgn';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { GameEntry } from './games';

export interface FremdePartie {
  id: string;
  weiss: string;
  schwarz: string;
  ergebnis: string;
  moves: string;
  link: string;
  zeit: number;
  tempo: string;
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** Alle Partien einer PGN-Datei (nur Standardschach ab der Grundstellung, mindestens 10 Halbzüge). */
export function lesePgn(text: string): FremdePartie[] {
  const out: FremdePartie[] = [];
  for (const g of parsePgn(text)) {
    const h = g.headers;
    if (h.get('FEN') || (h.get('Variant') && !/standard/i.test(h.get('Variant')!))) continue;
    const pos = Chess.default();
    const sans: string[] = [];
    for (const n of g.moves.mainline()) {
      const m = parseSan(pos, n.san);
      if (!m) break;
      sans.push(n.san);
      pos.play(m);
    }
    if (sans.length < 10) continue;
    const weiss = h.get('White') ?? '?';
    const schwarz = h.get('Black') ?? '?';
    const datum = (h.get('UTCDate') ?? h.get('Date') ?? '').replace(/\?/g, '1');
    const [y, mo, d] = datum.split('.').map(Number);
    const zeit = y ? Date.UTC(y, (mo || 1) - 1, d || 1) : 0;
    const site = h.get('Site') ?? '';
    const moves = sans.join(' ');
    out.push({
      id: 'pgn-' + hash(`${weiss}|${schwarz}|${datum}|${moves}`),
      weiss,
      schwarz,
      ergebnis: h.get('Result') ?? '*',
      moves,
      link: /^https?:\/\//.test(site) ? site : '',
      zeit,
      tempo: h.get('TimeControl') ?? h.get('Event') ?? '',
    });
  }
  return out;
}

/** Als GameEntry aus Sicht einer Seite (für die Suche nach Taktik bzw. Endspielen). */
export function alsEintrag(p: FremdePartie, farbe: 'white' | 'black'): GameEntry {
  return {
    id: farbe === 'white' ? p.id : p.id + '-b',
    link: p.link,
    zeit_ms: p.zeit,
    farbe,
    gegner: farbe === 'white' ? p.schwarz : p.weiss,
    ergebnis: p.ergebnis,
    tempo: p.tempo,
    plattform: 'lichess',
    moves: p.moves,
  };
}

/** Lichess-Rätsel-CSV (database.lichess.org: PuzzleId,FEN,Moves,Rating,…,Themes,GameUrl,…) */
export interface Raetsel {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
  link: string;
}
export function leseRaetselCsv(text: string): Raetsel[] {
  const out: Raetsel[] = [];
  for (const zeile of text.split(/\r?\n/)) {
    const f = zeile.split(',');
    if (f.length < 3 || f[0] === 'PuzzleId' || !f[1].includes('/')) continue;
    const moves = f[2].trim().split(/\s+/).filter(Boolean);
    if (moves.length < 2) continue;
    out.push({ id: f[0], fen: f[1], moves, rating: +f[3] || 0, themes: (f[7] ?? '').split(/\s+/).filter(Boolean), link: /^https?:\/\//.test(f[8] ?? '') ? f[8] : `https://lichess.org/training/${encodeURIComponent(f[0])}` });
  }
  return out;
}
