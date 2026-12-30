# Erzeugt den Vorrat der Endspielschule: geprüfte Übungsstellungen je Lektion (src/lib/endspielPool.json) und
# Paare für „Gewonnen oder remis?“ (src/lib/endspielPaare.json). Leon 28.12.: Die festen Stellungen kennt man bald auswendig.
# Jede Stellung ist mit den Syzygy-Tablebases (3–5 Steine) geprüft, der Durchbruch 3 gegen 3 (8 Steine) mit Stockfish.
#   python3 scripts/endspiel_stellungen.py [/pfad/zu/syzygy] [lektion …]     (braucht: pip install chess, Stockfish)
# Tabellen: https://tablebase.lichess.ovh/tables/standard/3-4-5-wdl/ und …-dtz/
#
# In den Dateien ist Weiß immer die stärkere Seite; die App spiegelt und tauscht die Farben beim Ziehen.
# Pool: "g" = Weiß am Zug gewinnt, "r" = Schwarz am Zug hält remis, je von leicht nach schwer sortiert.
# Paare: fast gleiche Stellungen, die erste gewonnen, die zweite remis.
import json, os, random, shutil, sys, time
from multiprocessing import Pool
import chess, chess.engine, chess.syzygy

SYZ = sys.argv[1] if len(sys.argv) > 1 else '/tmp/syzygy'
HIER = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.path.join(HIER, '..', 'src', 'lib')
JE_GRUPPE = 200
PAARE = 120
FRIST = 25  # Sekunden je Gruppe
W, B = chess.WHITE, chess.BLACK
K, D, T, L, S, P = chess.KING, chess.QUEEN, chess.ROOK, chess.BISHOP, chess.KNIGHT, chess.PAWN
f_, r_, dist = chess.square_file, chess.square_rank, chess.square_distance
sq = chess.square
_tb = None


def tb():
    global _tb
    if _tb is None:
        _tb = chess.syzygy.open_tablebase(SYZ)
    return _tb


def baue(steine, dran):
    """steine: [(Feld, Art, Farbe)]; None, wenn unmöglich"""
    if len({s for s, _, _ in steine}) != len(steine):
        return None
    b = chess.Board(None)
    for s, a, c in steine:
        if a == P and r_(s) in (0, 7):
            return None
        b.set_piece_at(s, chess.Piece(a, c))
    b.turn = dran
    return b if b.is_valid() and not b.is_game_over() else None


def nahe(rnd, s, a, e):
    """zufälliges Feld mit Abstand a bis e von s"""
    return rnd.choice([x for x in chess.SQUARES if a <= dist(x, s) <= e])


egal = lambda rnd: rnd.randrange(64)
seite = lambda rnd: rnd.random() < 0.5
nf = lambda s: sq(f_(s), 7)  # Umwandlungsfeld eines weißen Bauern


# ------------------------------------------------------------------ Würfe: Weiß ist die stärkere Seite
def w_matt(figuren):
    def wurf(rnd):
        k = egal(rnd)
        if len(figuren) == 2 and rnd.random() < 0.6:
            k = rnd.choice([x for x in chess.SQUARES if 0 < f_(x) < 7 and 0 < r_(x) < 7])
        st = [(k, K, B), (nahe(rnd, k, 2, 7), K, W)] + [(egal(rnd), a, W) for a in figuren]
        if figuren == (L, L) and (f_(st[2][0]) + r_(st[2][0])) % 2 == (f_(st[3][0]) + r_(st[3][0])) % 2:
            return None
        return baue(st, W)
    return wurf


def w_quadrat(rnd):
    p = sq(rnd.randrange(8), rnd.randrange(1, 6))
    wk = egal(rnd)
    bk = egal(rnd)
    # der weiße König steht zu weit weg, um zu helfen
    if dist(wk, nf(p)) < 5 or dist(wk, p) < 4 or dist(wk, bk) < 3:
        return None
    return baue([(wk, K, W), (p, P, W), (bk, K, B)], seite(rnd))


def w_schluessel(rnd):
    p = sq(rnd.randrange(1, 7), rnd.randrange(1, 4))
    wk = nahe(rnd, p, 1, 3)
    bk = egal(rnd)
    if r_(bk) <= r_(p) or not 3 <= dist(wk, bk) <= 5:
        return None
    return baue([(wk, K, W), (p, P, W), (bk, K, B)], seite(rnd))


def w_opposition(rnd):
    p = sq(rnd.randrange(1, 7), rnd.randrange(2, 5))
    wk = nahe(rnd, p, 1, 2)
    bk = nahe(rnd, wk, 2, 3)
    if r_(bk) <= r_(wk) or r_(bk) <= r_(p) or r_(wk) < r_(p) - 1:
        return None
    return baue([(wk, K, W), (p, P, W), (bk, K, B)], seite(rnd))


def w_fern(rnd):
    f, r = rnd.randrange(8), rnd.randrange(2, 5)
    wk, bk = egal(rnd), egal(rnd)
    p = sq(f, r)
    if dist(wk, bk) < 4:
        return None
    if seite(rnd):  # blockierte Bauern, beide Könige weit weg
        if dist(wk, p) < 3 or dist(bk, p) < 3:
            return None
        return baue([(wk, K, W), (p, P, W), (sq(f, r + 1), P, B), (bk, K, B)], seite(rnd))
    if f in (0, 7) or r_(bk) <= r + 1 or dist(wk, p) > 3 or r_(wk) > r_(bk):
        return None
    return baue([(wk, K, W), (p, P, W), (bk, K, B)], seite(rnd))


def w_dreieck(rnd):
    f, r = rnd.randrange(0, 7), rnd.randrange(2, 5)
    d = rnd.choice((0, 1))
    # ein Bauernpaar ist blockiert, daneben steht der weiße Freibauer
    st = [(sq(f + d, r), P, W), (sq(f + d, r + 1), P, B), (sq(f + 1 - d, r + rnd.choice((-1, 0, 1))), P, W)]
    m = st[2][0]
    return baue(st + [(nahe(rnd, m, 1, 3), K, W), (nahe(rnd, m, 1, 2), K, B)], W)


def w_rand(rnd):
    p = sq(0, rnd.randrange(2, 6))
    wk = nahe(rnd, p, 1, 6)
    bk = egal(rnd)
    if f_(bk) > 6 or dist(wk, bk) > 5 or f_(wk) == 0 and r_(wk) < r_(p):
        return None
    return baue([(wk, K, W), (p, P, W), (bk, K, B)], seite(rnd))


def w_durchbruch(rnd):
    f, r = rnd.randrange(0, 7), rnd.randrange(3, 5)
    d = rnd.choice((0, 1))
    st = [(sq(f, r), P, W), (sq(f + 1, r), P, W), (sq(f + d, r + rnd.choice((1, 2))), P, B)]
    m = st[2][0]
    wk, bk = egal(rnd), egal(rnd)
    if dist(wk, m) < 4 or dist(bk, m) < 2:
        return None
    return baue(st + [(wk, K, W), (bk, K, B)], W)


def w_entfernt(rnd):
    fern = sq(rnd.randrange(0, 3), rnd.randrange(1, 5))
    f, r = rnd.randrange(4, 8), rnd.randrange(2, 5)
    if f - f_(fern) < 4:
        return None
    wk, bk = egal(rnd), egal(rnd)
    if not 2 <= dist(wk, bk) <= 4 or dist(wk, sq(f, r)) > 4 or r_(bk) < r_(wk) - 1:
        return None
    return baue([(fern, P, W), (sq(f, r), P, W), (sq(f, r + 1), P, B), (wk, K, W), (bk, K, B)], seite(rnd))


def w_abdraengen(rnd):
    f, r = rnd.randrange(8), rnd.randrange(2, 5)
    p = sq(f, r)
    wk, bk = egal(rnd), egal(rnd)
    if not 2 <= dist(wk, bk) <= 3 or dist(wk, p) < 3 or dist(bk, p) < 3:
        return None
    return baue([(p, P, W), (sq(f, r + 1), P, B), (wk, K, W), (bk, K, B)], W)


def w_zugzwang(rnd):
    f, r = rnd.randrange(1, 7), rnd.randrange(2, 5)
    p, q = sq(f, r), sq(f, r + 1)
    wk, bk = nahe(rnd, q, 2, 3), nahe(rnd, p, 2, 3)
    if (f_(wk) - f) * (f_(bk) - f) >= 0:  # die Könige kommen von verschiedenen Seiten
        return None
    return baue([(p, P, W), (q, P, B), (wk, K, W), (bk, K, B)], seite(rnd))


def turmbauer(rnd, files, reihen):
    return sq(rnd.choice(files), rnd.choice(reihen))


def w_philidor(rnd):
    p = turmbauer(rnd, range(1, 7), (3, 4))
    wk = nahe(rnd, p, 1, 2)
    bk = sq(min(7, max(0, f_(p) + rnd.choice((-1, 0, 0, 0, 1)))), 7)
    if r_(wk) > 4 or r_(wk) < r_(p) - 1:
        return None
    return baue([(p, P, W), (wk, K, W), (bk, K, B), (egal(rnd), T, W), (egal(rnd), T, B)], seite(rnd))


def w_lucena(rnd):
    f = rnd.randrange(1, 7)
    p = sq(f, 6)
    bk = sq(rnd.randrange(8), rnd.randrange(3, 8))
    if not 1 < abs(f_(bk) - f) < 4:
        return None
    tw = egal(rnd)
    ts = egal(rnd)
    if r_(tw) > 5 or r_(ts) > 4 or f_(ts) == f:
        return None
    return baue([(p, P, W), (sq(f, 7), K, W), (bk, K, B), (tw, T, W), (ts, T, B)], W)


def w_vancura(rnd):
    p = sq(0, rnd.choice((4, 5)))
    bk = sq(rnd.choice((5, 6, 7)), rnd.choice((5, 6)))
    wk = sq(rnd.randrange(8), rnd.randrange(0, 5))
    if dist(wk, bk) < 2:
        return None
    ts = egal(rnd)
    if r_(ts) > 5:
        return None
    return baue([(p, P, W), (sq(0, 7), T, W), (wk, K, W), (bk, K, B), (ts, T, B)], seite(rnd))


def w_turm_bauer(rnd):
    p = sq(rnd.randrange(8), rnd.randrange(1, 5))
    bk = nahe(rnd, p, 1, 1)
    wk = egal(rnd)
    if dist(wk, p) < 2 or r_(bk) < r_(p) - 1:
        return None
    return baue([(p, P, B), (bk, K, B), (wk, K, W), (egal(rnd), T, W)], seite(rnd))


def w_kurze_seite(rnd):
    f = rnd.choice((4, 5))
    p = sq(f, rnd.choice((4, 5)))
    bk = sq(rnd.randrange(f + 1, 8), rnd.choice((6, 7)))
    wk = nahe(rnd, p, 1, 2)
    ts = sq(rnd.randrange(0, 4), rnd.randrange(8))
    if r_(wk) < r_(p) or dist(wk, bk) < 2:
        return None
    return baue([(p, P, W), (wk, K, W), (bk, K, B), (egal(rnd), T, W), (ts, T, B)], seite(rnd))


def w_abschneiden(rnd):
    p = turmbauer(rnd, range(1, 6), (2, 3, 4))
    tf = f_(p) + rnd.choice((1, 2))
    bf = tf + rnd.choice((1, 1, 2))
    if tf > 7 or bf > 7:
        return None
    ts = sq(f_(p), 7) if seite(rnd) else egal(rnd)
    if f_(ts) >= tf:
        return None
    return baue([(p, P, W), (nahe(rnd, p, 1, 2), K, W), (sq(tf, rnd.randrange(0, 3)), T, W), (sq(bf, rnd.randrange(3, 8)), K, B), (ts, T, B)], seite(rnd))


def w_grundreihe(rnd):
    f = rnd.randrange(8)
    p = sq(f, 5)
    wk = nahe(rnd, p, 1, 2)
    bk = sq(min(7, max(0, f + rnd.choice((0, 0, 1, -1)))), 7)
    ts = sq(rnd.randrange(8), 7)
    if r_(wk) < 4:
        return None
    return baue([(p, P, W), (wk, K, W), (bk, K, B), (egal(rnd), T, W), (ts, T, B)], seite(rnd))


def w_siebte(rnd):
    bk = sq(rnd.randrange(2, 8), rnd.randrange(3, 7))
    wk = sq(rnd.randrange(1, 8), rnd.randrange(0, 6))
    if dist(wk, bk) < 2:
        return None
    return baue([(sq(0, 6), P, W), (sq(0, 7), T, W), (wk, K, W), (bk, K, B), (sq(0, rnd.randrange(0, 5)), T, B)], seite(rnd))


def w_dame_bauer(rnd):
    p = sq(rnd.randrange(8), 1)
    bk = nahe(rnd, p, 1, 1)
    wk = egal(rnd)
    if dist(wk, p) < 2:
        return None
    return baue([(p, P, B), (bk, K, B), (wk, K, W), (egal(rnd), D, W)], seite(rnd))


def w_dame_turm(rnd):
    bk = egal(rnd)
    return baue([(bk, K, B), (nahe(rnd, bk, 1, 3), T, B), (nahe(rnd, bk, 2, 5), K, W), (egal(rnd), D, W)], W)


def w_falscher(rnd):
    p = sq(0, rnd.randrange(2, 6))
    bk = egal(rnd)
    if dist(bk, nf(p)) > 5:
        return None
    return baue([(p, P, W), (egal(rnd), L, W), (egal(rnd), K, W), (bk, K, B)], seite(rnd))


def farbe(s):
    return (f_(s) + r_(s)) % 2


def w_laeufer(gleich):
    def wurf(rnd):
        p = sq(rnd.randrange(0, 8), rnd.randrange(3, 6))
        lw, ls = egal(rnd), egal(rnd)
        if (farbe(lw) == farbe(ls)) != gleich:
            return None
        bk = nahe(rnd, p, 1, 3)
        return baue([(p, P, W), (nahe(rnd, p, 1, 3), K, W), (lw, L, W), (ls, L, B), (bk, K, B)], seite(rnd))
    return wurf


def w_springer(rnd):
    p = sq(rnd.randrange(8), rnd.randrange(3, 7))
    wk = nahe(rnd, p, 1, 3)
    bk = egal(rnd)
    if dist(bk, p) < 3:
        return None
    return baue([(p, P, W), (wk, K, W), (nahe(rnd, p, 1, 5), S, B), (bk, K, B)], seite(rnd))


def w_turm_figur(rnd):
    bk = egal(rnd)
    a = rnd.choice((L, S))
    return baue([(bk, K, B), (nahe(rnd, bk, 1, 3), a, B), (nahe(rnd, bk, 2, 3), K, W), (egal(rnd), T, W)], seite(rnd))


def w_turm_laeufer(rnd):
    bk = rnd.choice([s for s in chess.SQUARES if f_(s) in (0, 7) or r_(s) in (0, 7)]) if rnd.random() < 0.7 else egal(rnd)
    wk = nahe(rnd, bk, 2, 3)
    return baue([(bk, K, B), (egal(rnd), T, B), (wk, K, W), (nahe(rnd, wk, 1, 3), L, W), (egal(rnd), T, W)], seite(rnd))


# ------------------------------------------------------------------ Filter
def wdl(b):
    return tb().probe_wdl(b)


def gute(b, w):
    """Züge, die das Ergebnis w halten"""
    out = []
    for m in b.legal_moves:
        b.push(m)
        if b.is_checkmate():
            x = 2
        elif b.is_stalemate() or b.is_insufficient_material():
            x = 0
        else:
            x = -wdl(b)
        b.pop()
        if x >= w:
            out.append(m)
    return out


def dtz(b):
    return abs(tb().probe_dtz(b))


def dreieck(b, gut):
    """Schwarz am Zug wäre verloren, Weiß am Zug hat nur einen Königszug, und der geht nicht nach vorn: Tempo verlieren"""
    m = gut[0]
    if len(gut) != 1 or b.piece_type_at(m.from_square) != K or r_(m.to_square) > r_(m.from_square):
        return False
    if dist(b.king(W), b.king(B)) != 2:
        return False
    b.turn = B
    try:
        return b.is_valid() and wdl(b) == -2
    finally:
        b.turn = W


def abdraengen(b, gut):
    """der einzige gute Zug stellt sich dem anderen König in den Weg; ein gleich schneller Königszug reicht nicht"""
    m = gut[0]
    if len(gut) != 1 or b.piece_type_at(m.from_square) != K:
        return False
    ziel = next(iter(b.pieces(P, B)))
    bk = b.king(B)
    andere = [x for x in b.legal_moves if x != m and b.piece_type_at(x.from_square) == K and dist(x.to_square, ziel) <= dist(m.to_square, ziel)]
    return dist(m.to_square, bk) == 2 and dist(m.to_square, ziel) < dist(m.from_square, ziel) and bool(andere)


def grundreihe(b, gut):
    """Springer- und Randbauer: Der Turm hält das Remis, indem er auf der Grundreihe bleibt"""
    return (f_(next(iter(b.pieces(P, W)))) in (0, 1, 6, 7) and anteil(0.4)(b, gut)
            and all(r_(m.to_square) == 7 for m in gut) and any(b.piece_type_at(m.from_square) == T for m in gut))


bauernzug = lambda b, gut: len(gut) <= 2 and all(b.piece_type_at(m.from_square) == P for m in gut)
hoechstens = lambda n: lambda b, gut: len(gut) <= n
anteil = lambda x: lambda b, gut: len(gut) <= max(1, x * b.legal_moves.count())
jeder = lambda b, gut: True

# Lektion: (Wurf, Filter für „g“ oder None, Filter für „r“ oder None, Blitzfrage?)
LEKTIONEN = {
    'matt-treppe': (w_matt((T, T)), jeder, None, False),
    'matt-dame': (w_matt((D,)), jeder, None, False),
    'matt-turm': (w_matt((T,)), jeder, None, False),
    'matt-laeufer': (w_matt((L, L)), jeder, None, False),
    'matt-ls': (w_matt((L, S)), jeder, None, False),
    'bauer-quadrat': (w_quadrat, hoechstens(2), hoechstens(3), True),
    'bauer-schluessel': (w_schluessel, hoechstens(2), None, True),
    'bauer-opposition': (w_opposition, hoechstens(2), hoechstens(2), True),
    'bauer-fernopposition': (w_fern, hoechstens(1), hoechstens(1), True),
    'bauer-dreieck': (w_dreieck, dreieck, None, False),
    'bauer-rand': (w_rand, hoechstens(2), hoechstens(2), True),
    'bauer-abdraengen': (w_abdraengen, abdraengen, None, False),
    'bauer-zugzwang': (w_zugzwang, hoechstens(1), hoechstens(1), True),
    'bauer-durchbruch': (w_durchbruch, bauernzug, None, True),
    'bauer-entfernt': (w_entfernt, hoechstens(3), None, True),
    'turm-philidor': (w_philidor, None, anteil(0.35), True),
    'turm-lucena': (w_lucena, anteil(0.4), None, True),
    'turm-abschneiden': (w_abschneiden, anteil(0.3), None, True),
    'turm-kurze-seite': (w_kurze_seite, None, anteil(0.3), True),
    'turm-grundreihe': (w_grundreihe, None, grundreihe, True),
    'turm-siebte': (w_siebte, hoechstens(2), anteil(0.35), True),
    'turm-vancura': (w_vancura, None, anteil(0.35), True),
    'turm-bauer': (w_turm_bauer, anteil(0.25), None, True),
    'dame-bauer': (w_dame_bauer, anteil(0.4), hoechstens(2), True),
    'dame-turm': (w_dame_turm, anteil(0.6), None, False),
    'figur-falscher-laeufer': (w_falscher, anteil(0.3), hoechstens(3), True),
    'figur-ungleich': (w_laeufer(False), None, anteil(0.35), True),
    'figur-gleich': (w_laeufer(True), anteil(0.3), anteil(0.35), True),
    'figur-springer-bauer': (w_springer, None, hoechstens(2), True),
    'figur-turm': (w_turm_figur, None, anteil(0.35), True),
    'figur-turm-laeufer': (w_turm_laeufer, None, anteil(0.35), True),
}
# so oft darf dasselbe Bauernbild vorkommen, wo es nur wenige gibt (sonst 25)
WENIG = {l: 500 for l in ('turm-siebte', 'bauer-dreieck', 'turm-vancura', 'bauer-rand', 'figur-falscher-laeufer', 'turm-grundreihe', 'turm-kurze-seite', 'turm-lucena', 'dame-bauer')}
MATT = ('matt-treppe', 'matt-dame', 'matt-turm', 'matt-laeufer', 'matt-ls')


def kurz(b):
    return b.board_fen() + (' w' if b.turn else ' b')


def ruhig(b):
    """nicht im Schach und genug Auswahl, damit die Aufgabe etwas fragt"""
    return not b.is_check() and b.legal_moves.count() >= 4


def bauernbild(b):
    return tuple(sorted((s, b.color_at(s)) for s in chess.SquareSet(b.pawns)))


def gruppe(auftrag):
    lek, ziel = auftrag
    wurf, fg, fr, _ = LEKTIONEN[lek]
    filt = fg if ziel == 'g' else fr
    rnd = random.Random(lek + ziel)
    soll = 2 if ziel == 'g' else 0
    gut_da, bilder = {}, {}
    ende = time.time() + FRIST
    while len(gut_da) < JE_GRUPPE and time.time() < ende:
        b = wurf(rnd)
        if not b or b.turn != (W if ziel == 'g' else B) or not ruhig(b):
            continue
        k = kurz(b)
        bild = bauernbild(b)
        if k in gut_da or (bild and bilder.get(bild, 0) >= WENIG.get(lek, 25)):
            continue
        if wdl(b) != soll:
            continue
        gut = gute(b, soll)
        # gleich etwas schlagen und fertig: keine Übung
        if lek not in MATT and any(b.is_capture(m) for m in gut):
            continue
        if not gut or not filt(b, gut):
            continue
        d = dtz(b)
        gut_da[k] = (len(gut) / b.legal_moves.count() if lek not in MATT else 0, -d)
        bilder[bild] = bilder.get(bild, 0) + 1
    # leicht = viele Züge halten das Ergebnis; bei den Grundmatts: das Matt ist nah
    l = sorted(gut_da, key=lambda k: gut_da[k], reverse=True)
    return lek, ziel, l


def nachbarn(b):
    """fast gleiche Stellungen: anderer am Zug, eine Figur ein Feld weiter, alles eine Linie weiter"""
    x = b.copy()
    x.turn = not x.turn
    yield x
    for d in (-1, 1):
        st = [(s, p) for s, p in b.piece_map().items()]
        if all(0 <= f_(s) + d <= 7 for s, _ in st):
            y = chess.Board(None)
            for s, p in st:
                y.set_piece_at(s + d, p)
            y.turn = b.turn
            yield y
    for s, p in b.piece_map().items():
        if p.piece_type == P:
            continue
        for z in chess.SquareSet(chess.BB_KING_ATTACKS[s]):
            if not b.piece_at(z):
                y = b.copy()
                y.remove_piece_at(s)
                y.set_piece_at(z, p)
                yield y


def taugt(b):
    """für die Blitzfrage: erlaubt, ruhig, kein Schlagzug entscheidet sofort"""
    if not b.is_valid() or b.is_game_over() or b.is_check():
        return None
    w = wdl(b) * (1 if b.turn else -1)
    if w not in (2, 0):
        return None
    if any(b.is_capture(m) for m in gute(b, 2 if w and b.turn else 0 if not w else -2) if b.is_capture(m)) and (w == 2) == b.turn:
        return None
    return w


def paare(lek):
    wurf = LEKTIONEN[lek][0]
    rnd = random.Random(lek + 'paar')
    out, bilder = {}, {}
    ende = time.time() + FRIST
    while len(out) < PAARE and time.time() < ende:
        b = wurf(rnd)
        if not b:
            continue
        w = taugt(b)
        if w is None:
            continue
        bild = bauernbild(b)
        if bild and bilder.get(bild, 0) >= WENIG.get(lek, 20) // 2:
            continue
        n = list(nachbarn(b))
        rnd.shuffle(n)
        for c in n:
            x = taugt(c)
            if x is not None and x != w:
                a, r = (b, c) if w == 2 else (c, b)
                out[kurz(a)] = kurz(r)
                bilder[bild] = bilder.get(bild, 0) + 1
                break
    return lek, [[a, r] for a, r in out.items()]


def durchbruch3(_):
    """drei gegen drei: hier reicht die Tablebase nicht, Stockfish rechnet"""
    e = chess.engine.SimpleEngine.popen_uci(shutil.which('stockfish') or '/usr/games/stockfish')
    rnd = random.Random('drei')
    out = []
    ende = time.time() + 2 * FRIST
    while len(out) < 60 and time.time() < ende:
        f = rnd.randrange(0, 6)
        st = [(sq(f + i, 4), P, W) for i in range(3)] + [(sq(f + i, 6), P, B) for i in range(3)]
        wk, bk = sq(rnd.randrange(8), rnd.randrange(0, 4)), egal(rnd)
        b = baue(st + [(wk, K, W), (bk, K, B)], W)
        if not b or dist(bk, sq(f + 1, 6)) < 3 or dist(wk, sq(f + 1, 4)) < 3 or not ruhig(b) or kurz(b) in out:
            continue
        i = e.analyse(b, chess.engine.Limit(depth=22, time=1), multipv=1)
        s = [x['score'].white().score(mate_score=10000) for x in i]
        if s[0] >= 500 and i[0]['pv'][0] == chess.Move(sq(f + 1, 4), sq(f + 1, 5)):
            out.append(kurz(b))
    e.quit()
    return 'bauer-durchbruch', 'drei', out


def arbeit(x):
    art, a = x
    return (art, gruppe(a) if art == 'gruppe' else paare(a) if art == 'paare' else durchbruch3(a))


if __name__ == '__main__':
    nur = sys.argv[2:]
    leks = [l for l in LEKTIONEN if not nur or l in nur]
    pf, qf = os.path.join(ZIEL, 'endspielPool.json'), os.path.join(ZIEL, 'endspielPaare.json')
    lies = lambda f: json.load(open(f)) if nur and os.path.exists(f) else {}
    pool, pa = lies(pf), lies(qf)
    auf = [('gruppe', (l, z)) for l in leks for z, i in (('g', 1), ('r', 2)) if LEKTIONEN[l][i]]
    auf += [('paare', l) for l in leks if LEKTIONEN[l][3]]
    if 'bauer-durchbruch' in leks:
        auf.append(('drei', 0))
    for l in leks:
        pool[l] = {}
    with Pool(os.cpu_count()) as p:
        for art, erg in p.imap_unordered(arbeit, auf):
            if art == 'paare':
                pa[erg[0]] = erg[1]
                print(f'{erg[0]:24} Paare {len(erg[1])}')
            else:
                l, z, x = erg
                pool[l][z] = x
                print(f'{l:24} {z:5} {len(x)}  {x[0] if x else ""}  …  {x[-1] if x else ""}', flush=True)
    d = pool.get('bauer-durchbruch', {})
    if 'drei' in d:  # die klassischen drei gegen drei unter die mittelschweren mischen
        drei = d.pop('drei')
        g = d['g']
        schritt = max(1, len(g) // (len(drei) + 1))
        for i, x in enumerate(drei):
            g.insert(min(len(g), (i + 1) * (schritt + 1)), x)
    ordnung = lambda m: {l: m[l] for l in LEKTIONEN if l in m}
    json.dump(ordnung(pool), open(pf, 'w'), separators=(',', ':'))
    json.dump(ordnung(pa), open(qf, 'w'), separators=(',', ':'))
    print('Bytes', os.path.getsize(pf), os.path.getsize(qf))
