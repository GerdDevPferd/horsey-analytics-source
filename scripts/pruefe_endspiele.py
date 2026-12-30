# Prüft die Lektionen der Endspielschule (src/lib/endspiel/*.ts): Ergebnis jeder Stellung, Zugfolgen, Matt in n, Aufbau.
# Bis 5 Steine mit Syzygy-Tablebases (Argument, Standard /tmp/syzygy), darüber mit Stockfish.
#   node scripts/endspiel_lektionen.mjs > /tmp/lektionen.json && python3 scripts/pruefe_endspiele.py /tmp/lektionen.json [/pfad/zu/syzygy]
# Ausgabe: je Lektion die Schritte mit Schwierigkeit (Summe log2(erlaubte/richtige Züge) bei bester Gegenwehr), Fehler mit „!!“.
import atexit, json, math, shutil, sys
from multiprocessing import Pool
import chess, chess.engine, chess.syzygy
tb = sf = None


def start(pfad):
    global tb, sf
    tb = chess.syzygy.open_tablebase(pfad)
    sf = chess.engine.SimpleEngine.popen_uci(shutil.which('stockfish') or '/usr/games/stockfish')
    atexit.register(sf.close)


def wdl(b):
    if b.is_checkmate(): return -2
    if b.is_stalemate() or b.is_insufficient_material(): return 0
    if len(b.piece_map()) <= 5:
        w = tb.probe_wdl(b)
        return 0 if abs(w) == 1 else w
    s = sf.analyse(b, chess.engine.Limit(time=0.25))['score'].relative.score(mate_score=10000)
    return 2 if s > 300 else -2 if s < -300 else 0


def nach(b, m):
    b.push(m)
    w = -wdl(b)
    b.pop()
    return w


gute = lambda b, z: [m for m in b.legal_moves if nach(b, m) >= z]
dtz = lambda b: abs(tb.probe_dtz(b)) if not b.is_game_over() else 0


def schwer(b, z, n=10):
    b, me, t, einzig = b.copy(), b.turn, 0, 0
    if len(b.piece_map()) > 5: return None
    damen = len(b.pieces(chess.QUEEN, me))
    for _ in range(n):
        g = gute(b, z)
        if not g: break
        t += math.log2(b.legal_moves.count() / len(g))
        einzig += len(g) == 1 < b.legal_moves.count()
        def lang(m):
            b.push(m); x = (dtz(b) if z > 0 else 0, str(m)); b.pop(); return x
        b.push(min(g, key=lang))
        if b.is_game_over() or z > 0 and len(b.pieces(chess.QUEEN, me)) > damen: break
        def last(m):
            b.push(m)
            x = -1 if b.is_game_over() else math.log2(b.legal_moves.count() / max(1, len(gute(b, z)))) + (dtz(b) / 50 if z > 0 else 0)
            b.pop()
            return x
        b.push(max(b.legal_moves, key=last))
        if b.is_game_over(): break
    return round(t, 1), einzig


def matt_in(b, n):
    """erzwungenes Matt in höchstens n Zügen (Stockfish reicht: Mattsuche)"""
    s = sf.analyse(b, chess.engine.Limit(depth=30, time=2))['score'].relative
    return s.is_mate() and 0 < s.mate() <= n


def nein(was):
    return '  !! ' + was


def pruefe(l):
    aus = [f"\n## {l['id']}"]
    ids = [u.get('id') for u in l['uebungen']]
    if None in ids or len(set(ids)) < len(ids): aus.append(nein('Ids fehlen oder doppelt'))
    st = [u.get('stufe', 0) for u in l['uebungen']]
    if st != sorted(st) or 0 in st or 1 not in st or 2 not in st: aus.append(nein(f'Stufen {st}'))
    if 'bild' in l and not chess.Board(l['bild']['fen']).is_valid(): aus.append(nein('Bild ungültig'))
    for u in l['uebungen']:
        b, art, m = chess.Board(u['fen']), u.get('art', 'spiel'), []
        soll = 2 if u['ziel'] == 'gewinn' else 0
        kopf = f"  {u.get('stufe')} {u.get('id', '-'):12} {art:6} {u['ziel']:7} {u['fen'].split(' - ')[0]:36} "
        if not b.is_valid():
            aus.append(kopf + nein('ungültig'))
            continue
        w = wdl(b)
        if art == 'spiel':
            if w != soll: m.append(nein(f'Ergebnis {w}'))
            s, g = schwer(b, soll), gute(b, soll)
            m.append(f"schwer={s[0] if s else '?'} einzig={s[1] if s else '?'} gute={[b.san(x) for x in g][:4]}/{b.legal_moves.count()}")
            if u.get('matt') and not matt_in(b, u['matt']): m.append(nein('kein Matt in ' + str(u['matt'])))
        elif art == 'folge':
            m.append(f"{len(u['folge'])} Züge")
            if not u['folge'][0].get('t'): m.append(nein('erster Zug ohne Aufgabe'))
            for i, f in enumerate(u['folge']):
                try:
                    z = b.parse_san(f['z'])
                    if nach(b, z) < soll: m.append(nein(f"{f['z']} verschenkt es in {b.fen()}"))
                    b.push(z)
                    if 'a' in f: b.push_san(f['a'])
                    elif i + 1 < len(u['folge']): m.append(nein('Antwort fehlt'))
                except ValueError as e:
                    m.append(nein(str(e)))
                    break
        elif art == 'felder': m.append(f"{u['auftrag']['de']} → {' '.join(u['richtig'])}")
        else: m.append(f"wdl={w} am Zug={'w' if b.turn else 's'}: {u['auftrag']['de']} → {u['antworten'][u['loesung']]['de']}")
        aus.append(kopf + ' '.join(m))
    return '\n'.join(aus)


if __name__ == '__main__':
    leks = [l for k in json.load(open(sys.argv[1])) for l in k['lektionen']]
    with Pool(initializer=start, initargs=(sys.argv[2] if len(sys.argv) > 2 else '/tmp/syzygy',)) as p:
        text = '\n'.join(p.map(pruefe, leks, chunksize=1))
    print(text, f"\n\n{text.count('!!')} Fehler")
    sys.exit(1 if '!!' in text else 0)
