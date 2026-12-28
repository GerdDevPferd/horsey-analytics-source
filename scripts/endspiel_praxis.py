#!/usr/bin/env python3
"""Vorrat für Endspiele › Praxis (src/lib/endspielPraxisPool.json): Endspiele mit mehr Figuren und Bauern, je Thema
Stellungen zum Gewinnen (g, Weiß am Zug) und zum Halten (r, Schwarz am Zug und schlechter), von leicht nach schwer.

Für so viele Steine gibt es keine Tablebase. Die Stellungen entstehen zufällig nach dem Muster des Themas; behalten wird
nur, was Stockfish klar einordnet und was Stockfish danach gegen sich selbst auch wirklich gewinnt oder remis hält.

  python3 scripts/endspiel_praxis.py [Anzahl je Art] [Thema …]     (braucht python-chess und stockfish)
"""
import json, os, random, sys
from multiprocessing import Pool
import chess, chess.engine

ZIEL = os.path.join(os.path.dirname(__file__), '..', 'src', 'lib', 'endspielPraxisPool.json')
SF = os.environ.get('STOCKFISH', '/usr/games/stockfish')
W, B = chess.WHITE, chess.BLACK
ART = {
    'turm-fluegel': 'r', 'turm-mehrbauer': 'gr', 'turm-freibauer': 'gr', 'bauer-mehr': 'g',
    'laeufer-ungleich': 'gr', 'springer-laeufer': 'gr', 'qualitaet': 'gr', 'dame-freibauer': 'gr',
}


def bauern(b, z, linien_w, linien_b, vor=0):
    """Bauern auf diese Linien, meist noch nah an der Grundreihe; stehen sich zwei gegenüber, nie aneinander vorbei"""
    for f in linien_w:
        b.set_piece_at(chess.square(f, z.choices([1, 2, 3, 4], [4, 4, 3, vor])[0]), chess.Piece(chess.PAWN, W))
    for f in linien_b:
        eig = [chess.square_rank(s) for s in b.pieces(chess.PAWN, W) if chess.square_file(s) == f]
        r = z.choices([6, 5, 4, 3], [4, 4, 3, vor])[0]
        if eig and r <= eig[0]:
            return False
        b.set_piece_at(chess.square(f, r), chess.Piece(chess.PAWN, B))
    return True


def frei_feld(b, z, felder):
    l = [s for s in felder if b.piece_at(s) is None]
    return z.choice(l) if l else None


def setze(b, z, typ, farbe, felder=chess.SQUARES):
    s = frei_feld(b, z, felder)
    if s is None:
        return False
    b.set_piece_at(s, chess.Piece(typ, farbe))
    return True


def koenige(b, z, w_reihen=(0, 1, 2), s_reihen=(7, 6, 5), linien=range(3, 8)):
    ok = setze(b, z, chess.KING, W, [chess.square(f, r) for f in linien for r in w_reihen])
    return ok and setze(b, z, chess.KING, B, [chess.square(f, r) for f in linien for r in s_reihen])


def farbe(s):
    return (chess.square_file(s) + chess.square_rank(s)) % 2


def freibauer(b, s, c):
    f, r = chess.square_file(s), chess.square_rank(s)
    return not any(abs(chess.square_file(x) - f) <= 1 and (chess.square_rank(x) > r) == (c == W) and chess.square_rank(x) != r for x in b.pieces(chess.PAWN, not c))


def bauer_am(b, z, linie, reihen, c=W):
    s = chess.square(linie, z.choice(reihen))
    if b.piece_at(s):
        return False
    b.set_piece_at(s, chess.Piece(chess.PAWN, c))
    return True


def koenigsfluegel(z):
    """gleich viele Bauern am Königsflügel"""
    return z.choice([([5, 6, 7], [5, 6, 7]), ([5, 6, 7], [5, 6, 7]), ([4, 5, 6, 7], [4, 5, 6, 7]), ([5, 6, 7], [4, 5, 6]), ([5, 6], [6, 7]), ([4, 5, 6], [5, 6, 7])])


def muster(thema, art, z):
    b = chess.Board(None)
    if thema == 'turm-fluegel':  # Mehrbauer, alle an einem Flügel
        lw, ls = z.choice([([4, 5, 6, 7], [5, 6, 7])] * 3 + [([5, 6, 7], [6, 7]), ([4, 5, 6], [5, 6]), ([4, 6, 7], [6, 7])])
        ok = bauern(b, z, lw, ls) and koenige(b, z, linien=range(5, 8)) and setze(b, z, chess.ROOK, W) and setze(b, z, chess.ROOK, B)
    elif thema == 'turm-mehrbauer':  # Bauern an beiden Flügeln, einer mehr
        lw, ls = koenigsfluegel(z)
        dw, ds = z.choice([([0, 1], [0]), ([0, 1], [1]), ([1, 2], [1]), ([0, 1, 2], [0, 1]), ([0, 2], [0]), ([1, 2], [2])])
        ok = bauern(b, z, dw + lw, ds + ls) and koenige(b, z) and setze(b, z, chess.ROOK, W) and setze(b, z, chess.ROOK, B)
    elif thema == 'turm-freibauer':  # entfernter Freibauer mit Türmen
        lw, ls = koenigsfluegel(z)
        f = z.choice([0, 0, 1, 2])
        ok = bauern(b, z, lw, ls) and bauer_am(b, z, f, [3, 4, 5]) and koenige(b, z)
        # Turm hinter oder vor dem Bauern, der andere irgendwo
        linie = [chess.square(f, r) for r in range(8)]
        ok = ok and setze(b, z, chess.ROOK, W, linie if z.random() < .6 else chess.SQUARES) and setze(b, z, chess.ROOK, B, linie if z.random() < .6 else chess.SQUARES)
    elif thema == 'bauer-mehr':  # reines Bauernendspiel mit Mehrbauer oder entferntem Freibauern
        lw, ls = koenigsfluegel(z)
        dw, ds = z.choice([([0], []), ([1], []), ([0, 1], [0]), ([1, 2], [1]), ([0, 1], [1]), ([0], [2]), ([0], [3])])
        ok = bauern(b, z, dw + lw, ds + ls) and koenige(b, z, linien=range(2, 8))
    elif thema == 'laeufer-ungleich':
        lw, ls = koenigsfluegel(z)
        dw, ds = z.choice([([0], []), ([1], []), ([0, 1], [0]), ([1, 2], [1]), ([2], []), ([0, 1], [])])
        ok = bauern(b, z, dw + lw, ds + ls, 1) and koenige(b, z, linien=range(2, 8))
        c = z.randrange(2)
        ok = ok and setze(b, z, chess.BISHOP, W, [s for s in chess.SQUARES if farbe(s) == c]) and setze(b, z, chess.BISHOP, B, [s for s in chess.SQUARES if farbe(s) != c])
    elif thema == 'springer-laeufer':  # guter Springer gegen schlechten Läufer oder Läufer gegen Springer bei offener Stellung
        lw, ls = koenigsfluegel(z)
        dw, ds = z.choice([([0, 1], [0, 1]), ([0, 1, 2], [0, 1, 2]), ([1, 2], [0, 1]), ([0, 1], [0]), ([0, 1], [1, 2])])
        ok = bauern(b, z, dw + lw, ds + ls, 1) and koenige(b, z, linien=range(2, 8))
        if ok:
            t = z.choice([chess.KNIGHT, chess.BISHOP])
            ok = setze(b, z, t, W)
            if t == chess.KNIGHT:  # Läufer auf der Farbe der meisten eigenen Bauern
                n = [farbe(s) for s in b.pieces(chess.PAWN, B)]
                c = 1 if 2 * sum(n) > len(n) else 0
                ok = ok and setze(b, z, chess.BISHOP, B, [s for s in chess.SQUARES if farbe(s) == c])
            else:
                ok = ok and setze(b, z, chess.KNIGHT, B)
    elif thema == 'qualitaet':  # Turm gegen Leichtfigur, dafür höchstens zwei Bauern
        lw, ls = koenigsfluegel(z)
        dw, ds = z.choice([([0], [0]), ([1], [0, 1]), ([], [0]), ([0], [0, 1]), ([], []), ([1, 2], [1, 2]), ([], [1])])
        ok = bauern(b, z, dw + lw, ds + ls) and koenige(b, z) and setze(b, z, chess.ROOK, W) and setze(b, z, z.choice([chess.KNIGHT, chess.BISHOP]), B)
    else:  # dame-freibauer
        lw, ls = koenigsfluegel(z)
        ok = bauern(b, z, lw, ls) and bauer_am(b, z, z.choice([0, 1, 2]), [3, 4, 5]) and koenige(b, z, (0, 1), (7, 6), range(5, 8))
        ok = ok and setze(b, z, chess.QUEEN, W) and setze(b, z, chess.QUEEN, B)
    if not ok:
        return None
    b.turn = W if art == 'g' else B
    if not b.is_valid() or b.is_check():
        return None
    # ruhig: nichts hängt, kein Schlagen im ersten Zug
    if any(b.is_capture(m) for m in b.legal_moves):
        return None
    b.turn = not b.turn
    if b.is_check() or any(b.is_capture(m) for m in b.legal_moves):
        return None
    b.turn = not b.turn
    if thema == 'turm-freibauer' or thema == 'dame-freibauer':
        if not any(freibauer(b, s, W) and chess.square_file(s) <= 2 for s in b.pieces(chess.PAWN, W)):
            return None
    return b


def cp(info):
    return info['score'].white().score(mate_score=10000)


def ausspielen(e, b):
    """Stockfish gegen sich selbst: 'g' Weiß gewinnt, 'r' remis, '' sonst"""
    b = b.copy()
    ruhig = 0
    for i in range(160):
        if b.is_repetition(3) or b.halfmove_clock >= 100:
            return 'r'
        if b.is_game_over():
            r = b.result()
            return 'g' if r == '1-0' else 'r' if r == '1/2-1/2' else ''
        x = e.play(b, chess.engine.Limit(nodes=15000), info=chess.engine.INFO_SCORE)
        w = cp(x.info)
        if w > 900:
            return 'g'
        if w < -500:
            return ''
        ruhig = ruhig + 1 if abs(w) <= 15 else 0
        if i > 20 and ruhig >= 10:
            return 'r'
        b.push(x.move)
    return 'r' if w < 150 else ''


def arbeit(a):
    thema, art, ziel, saat = a
    z = random.Random(f'{thema}{art}{saat}')
    e = chess.engine.SimpleEngine.popen_uci(SF)
    e.configure({'Hash': 32, 'Threads': 1})
    out, versuche = [], 0
    von, bis = (230, 650) if art == 'g' else (15 if thema == 'turm-fluegel' else 45, 190)
    while len(out) < ziel and versuche < 60000:
        b = muster(thema, art, z)
        if not b:
            continue
        versuche += 1
        if not von - 80 <= cp(e.analyse(b, chess.engine.Limit(nodes=5000))) <= bis + 100:
            continue
        w = cp(e.analyse(b, chess.engine.Limit(nodes=150000)))
        if not von <= w <= bis:
            continue
        if ausspielen(e, b) != art or ausspielen(e, b) != art:
            continue
        out.append((w, b.board_fen() + (' w' if b.turn else ' b')))
    e.quit()
    return thema, art, out, versuche


if __name__ == '__main__':
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 40
    themen = sys.argv[2:] or list(ART)
    teile = os.cpu_count() or 4
    auftraege = [(t, a, -(-n // teile), s) for t in themen for a in ART[t] for s in range(teile)]
    alles = json.load(open(ZIEL)) if os.path.exists(ZIEL) else {}
    neu = {}
    with Pool(teile) as p:
        for t, a, l, v in p.imap_unordered(arbeit, auftraege):
            print(t, a, len(l), 'aus', v, flush=True)
            neu.setdefault(t, {}).setdefault(a, []).extend(l)
            # leicht zuerst: großer Vorteil beim Gewinnen, kleiner Nachteil beim Halten; nach jedem Teil gespeichert
            alles.setdefault(t, {})[a] = [f for _, f in sorted(set(neu[t][a]), key=lambda x: -x[0] if a == 'g' else x[0])]
            with open(ZIEL, 'w') as f:
                json.dump({k: alles[k] for k in ART if k in alles}, f, separators=(',', ':'))
