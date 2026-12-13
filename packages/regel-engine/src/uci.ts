#!/usr/bin/env node
// UCI-Schnittstelle der Regel-Engine – für Schach-GUIs (Arena, Cute Chess, En Croissant …) und lichess-bot.
// Option „Level“ (1–6), „Random“ (Zufall bei Gleichstand), „Language“ (en/de) für die Begründung in „info string“.
import { createInterface } from 'node:readline';
import { Chess, normalizeMove } from 'chessops/chess';
import { parseFen, makeFen, INITIAL_FEN } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { zugFuerFen, type Level, type Sprache } from './index';

let level: Level = 3;
let zufall = true;
let sprache: Sprache = 'en';
let fen = INITIAL_FEN;

const aus = (s: string) => process.stdout.write(s + '\n');

/** „position startpos|fen <FEN> [moves …]“ */
function position(teile: string[]) {
  const i = teile.indexOf('moves') < 0 ? teile.length : teile.indexOf('moves');
  const start = teile[0] === 'fen' ? teile.slice(1, i).join(' ') : INITIAL_FEN;
  const pos = Chess.fromSetup(parseFen(start).unwrap()).unwrap();
  for (const u of teile.slice(i + 1)) {
    const m = parseUci(u);
    if (m) pos.play(normalizeMove(pos, m));
  }
  fen = makeFen(pos.toSetup());
}

const rl = createInterface({ input: process.stdin });
rl.on('line', (zeile) => {
  const t = zeile.trim().split(/\s+/);
  switch (t[0]) {
    case 'uci':
      aus('id name Regel-Engine (Horsey Analytics)');
      aus('id author Horsey Analytics');
      aus('option name Level type spin default 3 min 1 max 6');
      aus('option name Random type check default true');
      aus('option name Language type combo default en var en var de');
      aus('uciok');
      break;
    case 'isready':
      aus('readyok');
      break;
    case 'setoption': {
      const n = t.indexOf('name');
      const v = t.indexOf('value');
      const name = t.slice(n + 1, v < 0 ? undefined : v).join(' ').toLowerCase();
      const wert = v < 0 ? '' : t.slice(v + 1).join(' ');
      if (name === 'level') level = Math.min(6, Math.max(1, Number(wert) || 3)) as Level;
      else if (name === 'random') zufall = wert !== 'false';
      else if (name === 'language') sprache = wert === 'de' ? 'de' : 'en';
      break;
    }
    case 'ucinewgame':
      fen = INITIAL_FEN;
      break;
    case 'position':
      position(t.slice(1));
      break;
    case 'go': {
      const z = zugFuerFen(fen, level, { zufall, sprache });
      if (!z) { aus('bestmove 0000'); break; }
      aus(`info string level ${level} | rule ${z.name} | ${z.begruendung}`);
      aus(`bestmove ${z.uci}`);
      break;
    }
    case 'quit':
      process.exit(0);
  }
});
