// Erzeugt src/lib/beispiel/partien.json: erfundene Partien für „Mit Beispiel ausprobieren“ (keine echten Spieler).
// Eröffnungen von Hand, danach spielt Stockfish bewusst ungenau gegen sich selbst; Bewertungen aus derselben Rechnung.
// Aufruf: node scripts/beispiel_erzeugen.mjs   (dauert etwa eine Minute)
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { parseSan, makeSan } from 'chessops/san';
import { makeFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';

// f = eigene Farbe, t = vor wie vielen Tagen, z = Eröffnungszüge
const E = `
w 0.3 e4 e5 Nf3 Nc6 Bc4 Nd4
b 0.4 e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d6 h3 Na5
w 1.3 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6
b 1.5 d4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 Qb6 Qb3
w 2.4 e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 c4
b 3.2 e4 e5 Bc4 Nf6 d3 c6 Nf3 d5
w 4.1 e4 e5 Nf3 Nc6 Bc4 Nf6 d3 h6
w 5.5 e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 cxd4
b 6.2 e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5
w 8.4 e4 e5 Nf3 Nc6 Bc4 Nd4
b 9.1 d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5
w 11.3 e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6
b 12.6 c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2
w 14.2 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5
b 15.5 e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5
w 17.4 e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 a4 h6
b 19.3 d4 d5 Nf3 Nf6 Bf4 c5 e3 Nc6 c3 Qb6
w 21.1 e4 g6 d4 Bg7 Nc3 d6
b 23.6 e4 e5 f4 exf4 Nf3 g5 h4
w 26.2 e4 e6 d4 d5 e5 c5 c3 Bd7 Nf3
b 28.4 e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4
w 31.5 e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7
b 34.1 d4 d5 c4 e6 Nc3 Nf6 Nf3 Be7 Bf4 O-O e3
w 37.7 e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7 O-O Nf6 Re1 Nc6 c3 e6
b 41.2 e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O a6 Re1
w 45.3 e4 e5 Nf3 Nc6 Bc4 h6 O-O Nf6
b 49.4 e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4
w 53.1 e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6
b 57.8 d4 d5 e3 Nf6 Bd3 c5
w 62.2 e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 O-O O-O d5 exd5 Nxd5 Re1
b 67.5 e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O
w 72.3 e4 Nf6 e5 Nd5 d4 d6
b 78.6 d4 d5 Bf4 c5 e3 Nc6 c3 Nf6
w 84.4 e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5
b 90.2 e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 d3 b5 Bb3 Bc5 O-O
w 96.7 e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3 Nf6
b 103.3 c4 e5 g3 Nf6 Bg2 d5
w 111.5 e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7
b 119.1 e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7
w 127.6 e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Nh6
`.trim().split('\n').map((l) => { const [f, t, ...z] = l.split(' '); return { f, t: +t, z }; });

// Zufall mit festem Start, damit ein neuer Lauf dieselben Partien ergibt
const zufall = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const SF = new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url).pathname;

function engine() {
  const p = spawn(process.execPath, [SF], { stdio: ['pipe', 'pipe', 'ignore'] });
  let puffer = '', zeile = () => {};
  p.stdout.on('data', (d) => { puffer += d; let i; while ((i = puffer.indexOf('\n')) >= 0) { zeile(puffer.slice(0, i).trim()); puffer = puffer.slice(i + 1); } });
  const los = (s) => p.stdin.write(s + '\n');
  los('uci'); los('setoption name MultiPV value 5'); los('setoption name Hash value 16');
  return {
    ende: () => p.kill(),
    frage: (fen, knoten) => new Promise((ok) => {
      const l = [];
      zeile = (s) => {
        const m = /multipv (\d+) score (cp|mate) (-?\d+).* pv (\S+)/.exec(s);
        if (m) l[m[1] - 1] = { cp: m[2] === 'mate' ? (m[3] > 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, +m[3])), uci: m[4] };
        if (s.startsWith('bestmove')) ok(l.filter(Boolean));
      };
      los('position fen ' + fen); los('go nodes ' + knoten);
    }),
  };
}

async function partie(e, x, nr) {
  const r = zufall(1000 + nr * 77);
  const pos = Chess.default(), zuege = [], evals = [];
  let ergebnis = '*', klar = 0;
  for (let ply = 0; ply < 150; ply++) {
    if (pos.isEnd()) { const o = pos.outcome(); ergebnis = o?.winner ? (o.winner === 'white' ? '1-0' : '0-1') : '1/2-1/2'; if (ply) evals.push(o?.winner ? (o.winner === 'white' ? 1000 : -1000) : 0); break; }
    const l = await e.frage(makeFen(pos.toSetup()), 12000);
    const weiss = pos.turn === 'white' ? l[0].cp : -l[0].cp;
    if (ply) evals.push(weiss);
    // aufgeben bzw. Remis, wenn es länger klar ist
    klar = Math.abs(weiss) > 620 ? klar + 1 : 0;
    if (ply > x.z.length + 12 && klar >= 5) { ergebnis = weiss > 0 ? '1-0' : '0-1'; break; }
    if (ply > 100 && Math.abs(weiss) < 60) { ergebnis = '1/2-1/2'; break; }
    let m;
    if (ply < x.z.length) { m = parseSan(pos, x.z[ply]); if (!m) throw new Error(`Partie ${nr}: ${x.z[ply]} geht nicht`); }
    else {
      // Vereinsspieler: meist gut, ab und zu ungenau, selten ein Patzer (nie der schlechteste Zug bei Matt)
      const breit = r() < 0.09 ? 260 : 38;
      const g = l.map((k) => Math.exp((k.cp - l[0].cp) / breit));
      let w = r() * g.reduce((a, b) => a + b, 0), i = 0;
      while ((w -= g[i]) > 0 && i < g.length - 1) i++;
      m = parseUci(l[i].uci);
    }
    zuege.push(makeSan(pos, m)); pos.play(m);
  }
  if (ergebnis === '*') ergebnis = '1/2-1/2';
  while (evals.length > zuege.length) evals.pop();
  return { f: x.f, t: x.t, e: ergebnis, m: zuege.join(' '), v: evals };
}

// Eröffnungsnamen gleich mitgeben (Lichess-Liste, CC0), damit das Beispiel nichts nachladen muss
const epd = (p) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');
const namen = {};
for (const b of 'abcde') {
  const r = await fetch(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${b}.tsv`);
  if (!r.ok) throw new Error('Eröffnungsnamen: HTTP ' + r.status);
  for (const l of (await r.text()).split('\n').slice(1)) {
    const [, name, pgn] = l.split('\t');
    if (!pgn) continue;
    const p = Chess.default();
    for (const san of pgn.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean)) p.play(parseSan(p, san));
    const k = epd(p);
    if (!namen[k] || name.length < namen[k].length) namen[k] = name.trim();
  }
}
function eroeffnung(m) {
  const p = Chess.default();
  let n = '';
  for (const san of m.split(' ').slice(0, 40)) { p.play(parseSan(p, san)); n = namen[epd(p)] ?? n; }
  return n;
}

const aus = []; let naechste = 0;
await Promise.all([0, 1, 2, 3].map(async () => { const e = engine(); while (naechste < E.length) { const i = naechste++; aus[i] = await partie(e, E[i], i); aus[i].o = eroeffnung(aus[i].m); } e.ende(); }));
writeFileSync(new URL('../src/lib/beispiel/partien.json', import.meta.url), '[\n' + aus.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n');
for (const x of aus) console.log(x.f, x.e, x.m.split(' ').length, x.m.slice(0, 60));
process.exit(0);
