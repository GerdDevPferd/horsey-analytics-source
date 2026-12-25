#!/usr/bin/env node
// UCI-Schnittstelle der Regel-Engine – für Schach-GUIs (Arena, Cute Chess, En Croissant …) und lichess-bot.
// Option „Skill“ (Stufe, mit Zwischenstufen) oder „Level“ (1–9), „Random“ (Zufall bei Gleichstand), „Language“ (en/de) für die Begründung in „info string“.
import { createInterface } from 'node:readline';
import { erklaere, erklaereKurz } from './texte';
import { Chess, normalizeMove } from 'chessops/chess';
import { parseFen, makeFen, INITIAL_FEN } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { zugFuerFen, PRUEF_STUFE, stellungsSchluessel, stufe, stufeVonLevel, type Level, type Sprache } from './index';

let stufeNr = stufeVonLevel(3);
let zufall = true;
let sprache: Sprache = 'en';
/** Language „both“: zusätzlich „info string de | …“ und die Kurzfassungen „info string short en|de | …“ (für den Lichess-Bot) */
let beide = false;
let fen = INITIAL_FEN;
/** bisherige Stellungen der Partie, gegen Wiederholungen auf der obersten Stufe */
let verlauf: string[] = [];

const aus = (s: string) => process.stdout.write(s + '\n');

/** „position startpos|fen <FEN> [moves …]“ */
function position(teile: string[]) {
  const i = teile.indexOf('moves') < 0 ? teile.length : teile.indexOf('moves');
  const start = teile[0] === 'fen' ? teile.slice(1, i).join(' ') : INITIAL_FEN;
  const pos = Chess.fromSetup(parseFen(start).unwrap()).unwrap();
  verlauf = [stellungsSchluessel(pos)];
  for (const u of teile.slice(i + 1)) {
    const m = parseUci(u);
    if (!m) continue;
    pos.play(normalizeMove(pos, m));
    verlauf.push(stellungsSchluessel(pos));
  }
  fen = makeFen(pos.toSetup());
}

const rl = createInterface({ input: process.stdin });
rl.on('line', (zeile) => {
  const t = zeile.trim().split(/\s+/);
  switch (t[0]) {
    case 'uci':
      aus('id name Rule-Bot (Horsey Analytics)');
      aus('id author Horsey Analytics');
      aus(`option name Skill type spin default 6 min 1 max ${PRUEF_STUFE.nr}`);
      aus('option name Level type spin default 3 min 1 max 9');
      aus('option name Random type check default true');
      aus('option name Language type combo default en var en var de var both');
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
      if (name === 'skill') stufeNr = Math.min(PRUEF_STUFE.nr, Math.max(1, Number(wert) || 6));
      else if (name === 'level') stufeNr = stufeVonLevel(Math.min(9, Math.max(1, Number(wert) || 3)) as Level);
      else if (name === 'random') zufall = wert !== 'false';
      else if (name === 'language') { sprache = wert === 'de' ? 'de' : 'en'; beide = wert === 'both'; }
      break;
    }
    case 'ucinewgame':
      fen = INITIAL_FEN;
      verlauf = [];
      break;
    case 'position':
      position(t.slice(1));
      break;
    case 'go': {
      const st = stufe(stufeNr);
      const z = zugFuerFen(fen, st.level, { zufall, sprache, aus: st.aus, pruefTiefe: st.pruefTiefe, nachsicht: st.nachsicht, verlauf });
      if (!z) { aus('bestmove 0000'); break; }
      aus(`info string skill ${stufeNr} | rule ${z.name} | ${z.begruendung}`);
      if (beide) {
        aus(`info string de | ${erklaere(z.entscheidung, 'de')}`);
        for (const l of ['en', 'de'] as const) aus(`info string short ${l} | ${erklaereKurz(z.entscheidung, l)}`);
      }
      aus(`bestmove ${z.uci}`);
      break;
    }
    case 'quit':
      process.exit(0);
  }
});
