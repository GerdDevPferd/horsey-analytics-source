# Prüft die Stellungen der Endspielschule (src/lib/endspielLektionen.ts): bis 5 Steine mit Syzygy-Tablebases
# (Verzeichnis als 2. Argument, Standard /tmp/syzygy), darüber mit Stockfish. Aufruf:
#   python3 scripts/pruefe_endspiele.py src/lib/endspielLektionen.ts [/pfad/zu/syzygy]
# Ausgabe je Stellung: OK/FALSCH, Tablebase-Ergebnis und welche Züge das Ziel halten.
import chess, chess.syzygy, chess.engine, sys, re, shutil
tb = chess.syzygy.open_tablebase(sys.argv[2] if len(sys.argv) > 2 else '/tmp/syzygy')
sf = chess.engine.SimpleEngine.popen_uci(shutil.which('stockfish') or '/usr/games/stockfish')
src = open(sys.argv[1]).read()
items = re.findall(r"fen: '([^']+)',\s*ziel: '(\w+)'", src)
for fen, ziel in items:
    b = chess.Board(fen)
    if not b.is_valid(): print('UNGUELTIG', fen); continue
    n = len(b.piece_map())
    if n <= 5:
        w = tb.probe_wdl(b); dtz = tb.probe_dtz(b)
        gut = []
        for m in b.legal_moves:
            b.push(m)
            ww = -tb.probe_wdl(b) if not b.is_checkmate() else 2
            b.pop()
            if (ww >= 1 if ziel=='gewinn' else ww >= 0): gut.append(b.san(m))
        res = {2:'gewinn',1:'gewinn(cursed)',0:'remis',-1:'remis(blessed)',-2:'verlust'}[w]
        ok = (w==2) if ziel=='gewinn' else (w in (0,-1,1))
        print(('OK ' if ok else 'FALSCH ') + f'{ziel:6} tb={res} dtz={dtz} gute={len(gut)}/{b.legal_moves.count()} {gut[:6]}  {fen}')
    else:
        info = sf.analyse(b, chess.engine.Limit(time=3), multipv=3)
        s = [(b.san(i['pv'][0]), i['score'].relative.score(mate_score=10000)) for i in info]
        best = s[0][1]
        ok = best > 300 if ziel=='gewinn' else -80 < best < 300
        print(('OK?' if ok else 'FALSCH? ') + f' {ziel:6} sf={s}  {fen}')
sf.quit()
