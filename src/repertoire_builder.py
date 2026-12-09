#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Repertoire-Builder
================
Baut dein Eröffnungsrepertoire Stellung für Stellung auf.

So funktioniert es:
  * Deine Lichess-Partien werden geladen (beim ersten Start alle, danach nur neue).
  * Das Skript folgt jeder Partie, solange du deinem Repertoire gefolgt bist.
    Die erste Stellung danach, in der du am Zug bist, ist eine Repertoire-Lücke.
    Hast du eine solche Stellung mindestens SCHWELLE-mal gesehen, wird sie dir
    vorgelegt und du wählst einen Antwortzug.
  * Vorausschau: Mit den Zughäufigkeiten der Lichess-Datenbank wird berechnet,
    wie wahrscheinlich jede Stellung am Ende deines Repertoires ist. Wirst du sie
    in den nächsten HORIZONT Partien voraussichtlich mindestens SCHWELLE-mal sehen,
    wird sie schon jetzt vorgelegt.
  * Zugumstellungen werden erkannt, weil alles über die Stellung (FEN) läuft.
  * Deine Entscheidungen landen in "Repertoire-Builder White.pgn" und
    "Repertoire-Builder Black.pgn" neben diesem Skript, zum Übernehmen in En Croissant.

Start: Doppelklick. Im Browser öffnet sich http://127.0.0.1:8765
Beenden: Konsolenfenster schließen.

Benötigt: Python 3.9+ und python-chess  (pip install chess)
"""

# ============================ EINSTELLUNGEN ============================

LICHESS_NAME = ""

# Für die Lichess-Statistik (Vorausschau und Zugtabelle) braucht Lichess
# inzwischen ein Token: https://lichess.org/account/oauth/token
# -> "Neues Token", Name z. B. "Repertoire-Builder", KEINE Häkchen nötig.
# Ohne Token funktioniert nur die Zählung in deinen eigenen Partien.
LICHESS_TOKEN = ""

# Ab dem wievielten Sehen soll eine Stellung ins Repertoire? (im Browser änderbar)
SCHWELLE = 5
# Vorausschau: für wie viele künftige Partien (insgesamt, je Farbe die Hälfte)?
HORIZONT = 1000

# Welche eigenen Partien zählen?
PARTIEN_TEMPO = "blitz,rapid,classical"

# Grundlage der Zughäufigkeiten (Vorausschau und Zugtabelle).
# Das sind nur die Startwerte – im Browser lassen sich alle Filter umstellen.
STAT_DB = "lichess"                       # "lichess" oder "masters" (Meisterpartien)
STAT_TEMPO = "blitz,rapid,classical,correspondence"  # ultraBullet,bullet,blitz,rapid,classical,correspondence
STAT_ELO = "0,1000,1200,1400,1600,1800,2000,2200,2500"  # 0,1000,1200,1400,1600,1800,2000,2200,2500
STAT_VON = ""                             # z. B. "2023-01" (leer = alle)
STAT_BIS = ""                             # z. B. "2026-11" (leer = bis heute)

# Vorhandenes Repertoire als Ausgangspunkt (leer lassen = bei null anfangen).
# Nur Startwert – im Browser unter "Repertoire-Dateien" änderbar.
# Mehrere Dateien pro Farbe gehen auch: [r"...A.pgn", r"...B.pgn"]. Im Browser lassen sich außerdem
# alle Repertoires aus En Croissant per Häkchen auswählen.
# Leer = du wählst die Repertoires selbst im Browser aus.
REPERTOIRE_PGN = {"white": [], "black": []}

# Bis zu welchem Halbzug werden deine Partien ausgewertet?
MAX_HALBZUEGE = 40
# Mindestzahl Datenbank-Partien, damit eine Stellung für die Vorausschau zählt
MIN_PARTIEN_STAT = 30
# Link zu lichess.org/opening: höchstens so viele Halbzüge nach der letzten
# benannten Eröffnungsstellung
OPENING_MAX_ZUSATZZUEGE = 2

# Stockfish für die Bewertung der Antwortzüge. Leer = automatisch suchen
# (Engines-Ordner von En Croissant, dann PATH).
STOCKFISH = r""
BEWERTUNG_MODUS = "zeit"    # "zeit" = Sekunden pro Analyse, "tiefe" = feste Rechentiefe
BEWERTUNG_ZEIT = 1.5        # Sekunden pro Analyse (je Stellung zwei Analysen)
BEWERTUNG_TIEFE = 22        # Halbzüge Rechentiefe, wenn BEWERTUNG_MODUS = "tiefe"
# Ergebnisse werden dauerhaft gespeichert und nur durch tiefere Rechnungen ersetzt.
STOCKFISH_THREADS = 2

# En Croissant: Pfad zur en-croissant.exe. Leer = automatisch suchen
# (sonst wird die PGN-Datei mit dem Programm geöffnet, das Windows dafür kennt).
EN_CROISSANT_EXE = ""

PORT = 8765

# =======================================================================

import sys

try:
    import chess
    import chess.engine
    import chess.pgn
    import chess.svg
except ImportError:
    print("python-chess fehlt. Bitte in einer Konsole ausführen:  pip install chess")
    input("Enter zum Beenden ...")
    sys.exit(1)

import datetime as dt
import hashlib
import glob
import heapq
import shutil
import itertools
import html
import io
import json
import os
import subprocess
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASIS = Path(__file__).resolve().parent


def neu_name(ordner, neu, alt):
    """Englischer Datei-/Ordnername (seit Dezember 2026). Liegt nur der alte deutsche Name vor, wird er
    umbenannt; klappt das nicht (Datei gerade offen), wird der alte Pfad weiterbenutzt."""
    p, q = Path(ordner) / neu, Path(ordner) / alt
    if not p.exists() and q.exists():
        try:
            q.rename(p)
        except OSError:
            return q
    return p


neu_name(BASIS, "repertoire_builder_daten", "repertoire_bauer_daten")     # Name bis Anfang Dezember 2026
DATEN = neu_name(BASIS, "repertoire_builder_data", "repertoire_builder_daten")
DATEN.mkdir(exist_ok=True)

DATEI_PARTIEN = neu_name(DATEN, "games.pgn", "partien.pgn")
DATEI_PARTIEN_STAND = neu_name(DATEN, "games_state.json", "partien_stand.json")
DATEI_REPERTOIRE = DATEN / "repertoire.json"
DATEI_EXPLORER = DATEN / "explorer_cache.json"
DATEI_EROEFFNUNGEN = neu_name(DATEN, "openings.json", "eroeffnungen.json")
DATEI_BEWERTUNG = DATEN / "stockfish_cache.json"
ORDNER_EC = DATEN / "en_croissant"
ORDNER_EC.mkdir(exist_ok=True)

FARBEN = ("white", "black")
FARB_NAME = {"white": "Weiß", "black": "Schwarz"}
FARB_DATEI = {"white": "White", "black": "Black"}
FARB_DATEI_ALT = {"white": "Weiss", "black": "Schwarz"}
TEMPI = [("ultraBullet", "UltraBullet"), ("bullet", "Bullet"), ("blitz", "Blitz"), ("rapid", "Schnellschach"),
         ("classical", "Klassisch"), ("correspondence", "Fernschach")]
ELOS = ["0", "1000", "1200", "1400", "1600", "1800", "2000", "2200", "2500"]
USER_AGENT = f"Repertoire-Builder (lichess user {LICHESS_NAME})"


# ------------------------------------------------------------------ Hilfen

def farbe_bool(f):
    return chess.WHITE if f == "white" else chess.BLACK


_DE = str.maketrans("NBRQ", "SLTD")
_EN = str.maketrans("SLTD", "NBRQ")


def de(san):
    """Englische SAN -> deutsche Figurenbuchstaben."""
    return san.translate(_DE)


def zug_lesen(board, text):
    """Liest einen Zug in deutscher oder englischer Notation oder UCI."""
    t = text.strip().replace("0-0-0", "O-O-O").replace("0-0", "O-O")
    if not t:
        return None
    versuche = [t, t.translate(_EN)]
    for v in versuche:
        try:
            return board.parse_san(v)
        except ValueError:
            pass
    try:
        m = chess.Move.from_uci(t.lower())
        if m in board.legal_moves:
            return m
    except ValueError:
        pass
    return None


def pfad_boards(ucis):
    """Liste der Stellungen entlang eines Pfads (inkl. Start) und SAN-Liste."""
    b = chess.Board()
    boards = [b.copy()]
    sans = []
    for u in ucis:
        m = chess.Move.from_uci(u)
        sans.append(b.san(m))
        b.push(m)
        boards.append(b.copy())
    return boards, sans


def pfad_text(sans):
    if not sans:
        return "Grundstellung"
    teile = []
    for i, s in enumerate(sans):
        if i % 2 == 0:
            teile.append(f"{i // 2 + 1}.{de(s)}")
        else:
            teile.append(de(s))
    return " ".join(teile)


def url_zuege(sans):
    return "_".join(s.rstrip("+#") for s in sans)


def kid(farbe, epd):
    return hashlib.sha1((farbe + "|" + epd).encode()).hexdigest()[:12]


def http_get(url, token=None, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def json_laden(pfad, standard):
    try:
        return json.loads(Path(pfad).read_text(encoding="utf-8"))
    except Exception:
        return standard


def json_speichern(pfad, daten):
    tmp = Path(str(pfad) + ".tmp")
    tmp.write_text(json.dumps(daten, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(pfad)


# ------------------------------------------------------------ Eigene Partien

def partien_herunterladen():
    stand = json_laden(DATEI_PARTIEN_STAND, {})
    since = stand.get("since", 0)
    params = {
        "perfType": PARTIEN_TEMPO, "moves": "true", "tags": "true", "clocks": "false",
        "evals": "false", "opening": "false", "sort": "dateAsc",
    }
    if since:
        params["since"] = since
    url = f"https://lichess.org/api/games/user/{LICHESS_NAME}?" + urllib.parse.urlencode(params)
    print("Lade neue Partien von Lichess ..." if since else "Lade alle Partien von Lichess (beim ersten Mal dauert das) ...")
    try:
        text = http_get(url, token=LICHESS_TOKEN or None, timeout=600).decode("utf-8", "replace")
    except Exception as e:
        print(f"  Download nicht möglich ({e}). Ich arbeite mit den bisher gespeicherten Partien.")
        return
    if not text.strip():
        print("  Keine neuen Partien.")
        return
    # neuesten Zeitpunkt bestimmen
    neu = 0
    letzter = since
    f = io.StringIO(text)
    while True:
        h = chess.pgn.read_headers(f)
        if h is None:
            break
        neu += 1
        try:
            t = dt.datetime.strptime(h.get("UTCDate", "") + " " + h.get("UTCTime", ""), "%Y.%m.%d %H:%M:%S")
            ms = int(t.replace(tzinfo=dt.timezone.utc).timestamp() * 1000) + 1000
            letzter = max(letzter, ms)
        except ValueError:
            pass
    with open(DATEI_PARTIEN, "a", encoding="utf-8") as out:
        out.write(text.strip() + "\n\n")
    json_speichern(DATEI_PARTIEN_STAND, {"since": letzter})
    print(f"  {neu} neue Partien gespeichert.")


DATEI_PARTIEN_CACHE = neu_name(DATEN, "games_cache.json", "partien_cache.json")
DATEI_REP_CACHE = DATEN / "repertoire_cache.json"


def _partien_parsen(text, name, gesehen, partien):
    f = io.StringIO(text)
    while True:
        g = chess.pgn.read_game(f)
        if g is None:
            break
        h = g.headers
        site = h.get("Site", "")
        if site in gesehen:
            continue
        gesehen.add(site)
        if h.get("Variant", "Standard") not in ("Standard", "") or "FEN" in h:
            continue
        if h.get("White", "").lower() == name:
            farbe = "white"
        elif h.get("Black", "").lower() == name:
            farbe = "black"
        else:
            continue
        b = g.board()
        ucis, epds = [], []
        for m in g.mainline_moves():
            if len(ucis) >= MAX_HALBZUEGE:
                break
            epds.append(b.epd())
            ucis.append(m.uci())
            b.push(m)
        partien.append({"farbe": farbe, "site": site, "datum": h.get("UTCDate", "?").replace(".", "-"),
                        "ucis": ucis, "epds": epds})


def partien_einlesen():
    """Liest die gespeicherten Partien und bereitet sie für die Zählung vor.
    Zwischengespeichert: beim nächsten Start werden nur die neu angehängten Partien gelesen."""
    if not DATEI_PARTIEN.exists():
        return []
    name = LICHESS_NAME.lower()
    groesse = DATEI_PARTIEN.stat().st_size
    cache = json_laden(DATEI_PARTIEN_CACHE, {})
    passt = (cache.get("name") == name and cache.get("max") == MAX_HALBZUEGE
             and 0 < cache.get("offset", 0) <= groesse and isinstance(cache.get("partien"), list))
    if passt:
        partien, offset = cache["partien"], cache["offset"]
    else:
        partien, offset = [], 0
    if offset < groesse:
        with open(DATEI_PARTIEN, "rb") as f:
            f.seek(offset)
            text = f.read().decode("utf-8", "replace")
        gesehen = {p["site"] for p in partien}
        vorher = len(partien)
        _partien_parsen(text, name, gesehen, partien)
        if passt:
            print(f"  {len(partien) - vorher} neue Partien eingelesen, {vorher} aus dem Zwischenspeicher.")
        try:
            json_speichern(DATEI_PARTIEN_CACHE, {"name": name, "max": MAX_HALBZUEGE, "offset": groesse,
                                                 "partien": partien})
        except OSError as e:
            print(f"  Zwischenspeicher nicht schreibbar ({e}).")
    return partien


# --------------------------------------------------- Vorhandenes Repertoire

def repertoire_pgn_einlesen(pfad, farbe, antworten=None, extra=None):
    """Liest eine PGN-Datei ein und ergänzt antworten (EPD -> eigene Züge). Gibt eine Kurzinfo zurück.
    extra bekommt 'stellungen' (alle Stellungen der Datei) und 'stamm' (Züge, die alle Linien gemeinsam haben)."""
    antworten = {} if antworten is None else antworten
    extra = {} if extra is None else extra
    stellungen = extra.setdefault("stellungen", set())
    staemme = []
    p = Path(pfad)
    if not p.is_file():
        print(f"  Repertoire-Datei nicht gefunden: {pfad}")
        return f"{p.name}: nicht gefunden"
    seite = farbe_bool(farbe)
    n = 0
    vorher = len(antworten)
    with open(p, encoding="utf-8-sig", errors="replace") as f:
        while True:
            try:
                g = chess.pgn.read_game(f)
            except Exception:
                continue
            if g is None:
                break
            n += 1
            # Stamm dieses Kapitels: so weit, wie es nur eine Fortsetzung gibt
            stamm, node_s, b_s = [], g, g.board()
            if g.board() == chess.Board():
                # (nur bis zum ersten eigenen Zug: „1.e4 c5“ macht eine Datei zur Sizilianisch-Datei)
                while len(node_s.variations) == 1 and node_s.variations[0].move in b_s.legal_moves:
                    eigener = b_s.turn == seite
                    stamm.append(node_s.variations[0].move.uci())
                    b_s.push(node_s.variations[0].move)
                    node_s = node_s.variations[0]
                    if eigener:
                        break
            staemme.append(stamm)
            stapel = [(g, g.board())]
            stellungen.add(g.board().epd())
            while stapel:
                node, b = stapel.pop()
                for kind in node.variations:
                    m = kind.move
                    if m not in b.legal_moves:
                        continue
                    nb0 = b.copy(stack=False)
                    nb0.push(m)
                    stellungen.add(nb0.epd())
                    if b.turn == seite:
                        antworten.setdefault(b.epd(), set()).add(m.uci())
                    nb = b.copy(stack=False)
                    nb.push(m)
                    stapel.append((kind, nb))
    gemeinsam = []
    if staemme:
        for zuege in zip(*staemme):
            if len(set(zuege)) != 1:
                break
            gemeinsam.append(zuege[0])
    extra["stamm"] = gemeinsam
    print(f"  {FARB_NAME[farbe]}: {p.name}: {n} Kapitel")
    return f"{p.stem}: {n} Kapitel"


def pgn_liste(farbe):
    """Gewählte Repertoire-Dateien einer Farbe (früher genau eine, jetzt beliebig viele)."""
    pgn = Z.rep["einstellungen"]["pgn"]
    w = pgn.get(farbe) or []
    if isinstance(w, str):
        w = [w] if w else []
    pgn[farbe] = w          # immer dieselbe Liste zurückgeben, damit Änderungen gespeichert werden
    return w


def repertoire_einlesen(farbe):
    antworten, infos, pro_datei = {}, [], []
    cache = json_laden(DATEI_REP_CACHE, {})
    geaendert = False
    for pfad in pgn_liste(farbe):
        eigene, extra = {}, {}
        try:
            st = Path(pfad).stat()
            schl = f"v2|{farbe}|{pfad}|{st.st_size}|{st.st_mtime_ns}"
        except OSError:
            schl = None
        if schl and schl in cache:
            eigene = {e: set(z) for e, z in cache[schl]["antworten"].items()}
            extra = {"stellungen": set(cache[schl]["stellungen"]), "stamm": cache[schl]["stamm"]}
            infos.append(cache[schl]["info"])
        else:
            infos.append(repertoire_pgn_einlesen(pfad, farbe, eigene, extra))
            if schl:
                # alte Einträge derselben Datei entfernen
                for k in [k for k in cache if f"|{farbe}|{pfad}|" in "|" + k]:
                    del cache[k]
                cache[schl] = {"info": infos[-1], "antworten": {e: sorted(z) for e, z in eigene.items()},
                               "stellungen": sorted(extra["stellungen"]), "stamm": extra["stamm"]}
                geaendert = True
        stamm_boards, stamm_sans = pfad_boards(extra.get("stamm", []))
        pro_datei.append({"name": Path(pfad).stem, "antworten": eigene, "stellungen": extra.get("stellungen", set()),
                          "stamm_epd": stamm_boards[-1].epd(), "stamm_text": pfad_text(stamm_sans),
                          "stamm_len": len(stamm_sans)})
        for e, zuege in eigene.items():
            antworten.setdefault(e, set()).update(zuege)
    if geaendert:
        try:
            json_speichern(DATEI_REP_CACHE, cache)
        except OSError:
            pass
    Z.importiert[farbe] = antworten
    Z.pro_datei[farbe] = pro_datei
    if infos:
        stamm = "; ".join(f"{d['name']} ab {d['stamm_text']}" for d in pro_datei if d["stamm_len"])
        Z.import_info[farbe] = (f"{'; '.join(infos)} – zusammen {len(antworten)} Stellungen mit deinem Zug"
                                + (f" · Zuordnung: {stamm}" if stamm else ""))
    else:
        Z.import_info[farbe] = "keine Datei – Repertoire beginnt bei null"
    print(f"  {FARB_NAME[farbe]}: {Z.import_info[farbe]}")


_EC_CACHE = {"zeit": 0.0, "wert": None}


def en_croissant_repertoires(neu=False):
    """Zwischengespeichert für 10 Minuten: Das Durchsuchen des En-Croissant-Ordners kann dauern."""
    if not neu and _EC_CACHE["wert"] is not None and time.time() - _EC_CACHE["zeit"] < 600:
        return _mit_farbwahl(_EC_CACHE["wert"])
    t0 = time.time()
    wert = _en_croissant_repertoires()
    if time.time() - t0 > 2:
        print(f"  En-Croissant-Ordner durchsucht ({time.time() - t0:.0f} s).")
    _EC_CACHE.update(zeit=time.time(), wert=wert)
    return _mit_farbwahl(wert)


def _mit_farbwahl(wert):
    """Von Hand geänderte Farben (Knopf ⇄) anwenden – für Dateien, deren Farbe En Croissant nicht gespeichert hat."""
    liste, info = wert
    if liste is None:
        return wert
    ueber = Z.rep["einstellungen"].get("farbe_von_hand", {})
    return [(p, ueber.get(p, f), n) for p, f, n in liste], info


def _en_croissant_repertoires():
    """Alle Dateien, die in En Croissant als 'Repertoire' angelegt sind: [(pfad, farbe, name)].
    Nutzt die Suche des Partien-Checks (gleicher Ordner, gleiche Einstellung EN_CROISSANT_ORDNER)."""
    try:
        import lichess_check as lc
    except BaseException:
        return None, "lichess_check.py liegt nicht im selben Ordner – En-Croissant-Liste nicht verfügbar."
    try:
        ordner = lc.en_croissant_ordner(lc.EN_CROISSANT_ORDNER)
        liste = lc.finde_repertoires(ordner)
    except SystemExit as e:
        return None, str(e.code)
    except Exception as e:
        return None, f"En-Croissant-Ordner nicht lesbar ({e})"
    return [(str(p), "white" if f == chess.WHITE else "black", n) for p, f, n in liste], str(ordner)


_dialog_lock = threading.Lock()


def datei_dialog(farbe, alt):
    """Öffnet den Windows-Dateidialog. Gibt (pfad, fehler) zurück."""
    try:
        import tkinter
        from tkinter import filedialog
    except ImportError:
        return None, "Kein Dateidialog verfügbar (tkinter fehlt) – bitte den Pfad ins Feld kopieren."
    with _dialog_lock:
        try:
            root = tkinter.Tk()
            root.withdraw()
            root.attributes("-topmost", True)
            start = str(Path(alt).parent) if alt and Path(alt).parent.exists() else str(Path.home())
            pfad = filedialog.askopenfilename(parent=root, title=f"Repertoire-Datei für {FARB_NAME[farbe]}",
                                              initialdir=start,
                                              filetypes=[("PGN-Dateien", "*.pgn"), ("Alle Dateien", "*.*")])
            root.destroy()
        except Exception as e:
            return None, f"Dateidialog nicht möglich ({e}) – bitte den Pfad ins Feld kopieren."
    return (str(Path(pfad)) if pfad else None), ""


# ------------------------------------------------------- Eröffnungsnamen

def eroeffnungen_laden():
    daten = json_laden(DATEI_EROEFFNUNGEN, None)
    if daten:
        return daten
    print("Lade Lichess-Eröffnungsnamen ...")
    daten = {}
    try:
        for buchstabe in "abcde":
            tsv = http_get(f"https://raw.githubusercontent.com/lichess-org/chess-openings/master/{buchstabe}.tsv").decode("utf-8")
            for zeile in tsv.splitlines()[1:]:
                teile = zeile.split("\t")
                if len(teile) < 3:
                    continue
                eco, name, pgn = teile[0], teile[1], teile[2]
                b = chess.Board()
                try:
                    for tok in pgn.split():
                        if tok[0].isdigit():
                            continue
                        b.push_san(tok)
                except ValueError:
                    continue
                daten.setdefault(b.epd(), [eco, name])
        json_speichern(DATEI_EROEFFNUNGEN, daten)
    except Exception as e:
        print(f"  Nicht möglich ({e}) – Links zu lichess.org/opening entfallen.")
        return {}
    return daten


def opening_schluessel(name):
    k = name.replace(":", "").replace(",", "").replace("'", "").replace(".", "")
    return k.replace(" ", "_")


# ------------------------------------------------------------- Explorer

class Abbruch(Exception):
    pass


_ROCHADE = {"e1h1": "e1g1", "e1a1": "e1c1", "e8h8": "e8g8", "e8a8": "e8c8"}


def rochade_fix(knapp):
    """Lichess schreibt Rochaden im Explorer als „König schlägt Turm“ (e1h1); das Programm nutzt e1g1 wie python-chess.
    (O-O stand in der Auswertung als <1 %, obwohl es der häufigste Zug war.)"""
    if knapp:
        for z in knapp.get("zuege", []):
            if z[1].startswith("O-O") and z[0] in _ROCHADE:
                z[0] = _ROCHADE[z[0]]
    return knapp


class Explorer:
    # gemeinsam für alle Zugänge (Repertoire-Builder und „Seltene Stellungen“)
    _letzte = 0.0
    _verb = None                # offen gehaltene HTTPS-Verbindung zum Explorer (Keep-alive)
    WARTEN_NETZ = (3, 10, 30, 60)   # Sekunden vor dem 2., 3., 4., 5. Versuch nach einem Verbindungsfehler

    @staticmethod
    def _abfrage(url, timeout=20):
        """GET über eine offen gehaltene Verbindung (spart den Verbindungsaufbau je Abfrage). Mit Proxy wie bisher
        über urllib. Bei einem Fehler wird die Verbindung geschlossen; der nächste Versuch baut sie neu auf."""
        if urllib.request.getproxies().get("https"):
            return http_get(url, token=LICHESS_TOKEN, timeout=timeout)
        import http.client
        teile = urllib.parse.urlsplit(url)
        v = Explorer._verb
        if v is None or v.host != teile.hostname:
            v = Explorer._verb = http.client.HTTPSConnection(teile.hostname, timeout=timeout)
        kopf = {"User-Agent": USER_AGENT, "Accept": "application/json"}
        if LICHESS_TOKEN:
            kopf["Authorization"] = f"Bearer {LICHESS_TOKEN}"
        try:
            v.request("GET", teile.path + ("?" + teile.query if teile.query else ""), headers=kopf)
            r = v.getresponse()
            daten = r.read()
        except Exception:
            try:
                v.close()
            except Exception:
                pass
            Explorer._verb = None
            raise
        if r.status >= 400:
            raise urllib.error.HTTPError(url, r.status, r.reason, r.headers, None)
        return daten
    pause = 0.1                 # Sekunden zwischen zwei Abfragen; wird nach einer Bremse von Lichess größer

    def __init__(self):
        self.cache = json_laden(DATEI_EXPLORER, {})
        self.lock = threading.RLock()   # RLock: speichern() wird auch mit gehaltenem Lock aufgerufen
        self.netz = threading.Lock()
        self.letzte = 0.0
        self.neu = 0
        self.anfragen = 0
        self.fehler = ""
        self.filter = lambda: {"db": STAT_DB, "tempo": STAT_TEMPO.split(","), "elo": STAT_ELO.split(","),
                               "von": STAT_VON, "bis": STAT_BIS}

    def schluessel(self, board):
        f = self.filter()
        if f["db"] == "masters":
            return f"masters|{f['von'][:4]}|{f['bis'][:4]}|{board.epd()}"
        return f"{','.join(f['tempo'])}|{','.join(f['elo'])}|{f['von']}|{f['bis']}|{board.epd()}"

    def hat(self, board):
        return self.schluessel(board) in self.cache

    def get(self, board, abbruch=None):
        k = self.schluessel(board)
        with self.lock:
            if k in self.cache:
                return rochade_fix(self.cache[k])
        if not LICHESS_TOKEN:
            return None
        f = self.filter()
        if f["db"] == "masters":
            params = {"fen": board.fen(), "moves": 20, "topGames": 0}
            if f["von"]:
                params["since"] = f["von"][:4]
            if f["bis"]:
                params["until"] = f["bis"][:4]
            url = "https://explorer.lichess.ovh/masters?" + urllib.parse.urlencode(params)
        else:
            params = {"variant": "standard", "fen": board.fen(), "speeds": ",".join(f["tempo"]),
                      "ratings": ",".join(f["elo"]), "moves": 20, "topGames": 0, "recentGames": 0}
            if f["von"]:
                params["since"] = f["von"]
            if f["bis"]:
                params["until"] = f["bis"]
            url = "https://explorer.lichess.ovh/lichess?" + urllib.parse.urlencode(params)
        with self.netz:
            for versuch in range(len(Explorer.WARTEN_NETZ) + 1):
                if abbruch and abbruch():
                    return None
                warte = Explorer._letzte + Explorer.pause - time.time()
                if warte > 0:
                    time.sleep(warte)
                Explorer._letzte = time.time()
                try:
                    daten = json.loads(Explorer._abfrage(url, timeout=20))
                    break
                except urllib.error.HTTPError as e:
                    if e.code == 429:
                        Explorer.pause = min(3.0, max(0.5, Explorer.pause * 2))
                        self.fehler = (f"Lichess bremst (zu viele Anfragen) – warte 60 s, danach geht es "
                                       f"automatisch langsamer weiter ({Explorer.pause:g} s pro Abfrage) ...")
                        for _ in range(61):
                            if abbruch and abbruch():
                                return None
                            time.sleep(1)
                        continue
                    if e.code == 401:
                        self.fehler = "Lichess lehnt das Token ab (401). Bitte LICHESS_TOKEN prüfen."
                    elif e.code >= 500 and versuch < 2:
                        print(f"  Lichess-Statistik: HTTP {e.code}, neuer Versuch ...")
                        time.sleep(3)
                        continue
                    else:
                        self.fehler = f"Lichess-Statistik: HTTP {e.code}"
                    print("  " + self.fehler)
                    return None
                except Exception as e:
                    if versuch < len(Explorer.WARTEN_NETZ):
                        w = Explorer.WARTEN_NETZ[versuch]
                        Explorer.pause = min(3.0, max(0.5, Explorer.pause * 1.5))
                        print(f"  Lichess-Statistik: keine Antwort ({e}), neuer Versuch in {w} s "
                              f"(danach {Explorer.pause:g} s pro Abfrage) ...")
                        self.fehler = f"Lichess antwortet nicht – neuer Versuch in {w} s ..."
                        for _ in range(w):
                            if abbruch and abbruch():
                                return None
                            time.sleep(1)
                        self.fehler = ""
                        continue
                    self.fehler = f"Lichess-Statistik nicht erreichbar ({e})"
                    print("  " + self.fehler)
                    return None
            else:
                return None
        self.fehler = ""
        self.anfragen += 1
        knapp = {
            "summe": daten.get("white", 0) + daten.get("draws", 0) + daten.get("black", 0),
            "zuege": [[m["uci"], m["san"], m.get("white", 0), m.get("draws", 0), m.get("black", 0),
                       m.get("averageRating", 0)] for m in daten.get("moves", [])],
        }
        rochade_fix(knapp)
        with self.lock:
            self.cache[k] = knapp
            self.neu += 1
            if self.neu >= 20:
                self.speichern()
        return knapp

    def speichern(self):
        with self.lock:
            if self.neu:
                json_speichern(DATEI_EXPLORER, self.cache)
                self.neu = 0


# ------------------------------------------------------------- Stockfish

def finde_stockfish():
    if STOCKFISH:
        return STOCKFISH if Path(STOCKFISH).is_file() else None
    kandidaten = []
    appdata = os.environ.get("APPDATA")
    if appdata:
        kandidaten += glob.glob(os.path.join(appdata, "org.encroissant.app", "engines", "**", "stockfish*.exe"),
                                recursive=True)
    lokal = os.environ.get("LOCALAPPDATA")
    if lokal:   # vom Programm heruntergeladen (Einstellungen › Stockfish herunterladen)
        for _o in ("RepertoireTools", "SchachWerkzeuge"):
            kandidaten += glob.glob(os.path.join(lokal, _o, "stockfish", "**", "stockfish*.exe"),
                                recursive=True)
    for name in ("stockfish", "stockfish.exe"):
        pfad = shutil.which(name)
        if pfad:
            kandidaten.append(pfad)
    return sorted(kandidaten)[-1] if kandidaten else None


def sf_tiefe_text(e):
    """Wie gründlich gerechnet wurde, für Überschriften: " (1,5 s)" oder " (22)"."""
    zeit, tiefe = e.get("zeit"), e.get("tiefe_soll")
    if tiefe and (BEWERTUNG_MODUS == "tiefe" or not zeit):
        return f" ({tiefe})"
    if zeit:
        return f" ({komma(zeit) if zeit != int(zeit) else int(zeit)} s)"
    if e.get("beste"):
        return " (1,5 s)"          # ältere Bewertungen ohne Angabe: damaliger Standard
    return ""


def wert_text(w):
    """w = [centipawns, matt] aus Sicht des Spielers am Zug."""
    cp, matt = w[0], w[1]
    if matt is not None:
        return f"#{matt}" if matt > 0 else f"#−{-matt}"
    return f"{cp / 100:+.2f}".replace(".", ",").replace("-", "−")


class Bewerter:
    """Bewertet Stellungen im Hintergrund mit Stockfish; Ergebnisse werden gespeichert."""

    def __init__(self):
        self.cache = json_laden(DATEI_BEWERTUNG, {})
        self.lock = threading.Lock()
        self.auftraege = []          # Liste von FEN, vorne = zuerst
        self.signal = threading.Event()
        self.engine = None
        self.fehler = ""
        self.pfad = None
        self.alle = {"aktiv": False, "liste": [], "fertig": 0, "gesamt": 0}
        threading.Thread(target=self._arbeiten, daemon=True).start()

    @staticmethod
    def _genug(e):
        """Reicht die gespeicherte Rechnung für die aktuelle Einstellung?"""
        if BEWERTUNG_MODUS == "tiefe":
            return max(e.get("tiefe", 0), e.get("tiefe_soll", 0)) >= BEWERTUNG_TIEFE
        return e.get("zeit", 1.5) >= BEWERTUNG_ZEIT - 1e-9 or e.get("tiefe", 0) >= 30

    def fertig(self, board):
        e = self.cache.get(board.epd())
        if not e or "beste" not in e or not self._genug(e):
            return False
        return all(u in e["zuege"] for u in self.gewuenscht(board))

    def gewuenscht(self, board):
        """Welche Züge bewertet werden sollen: Statistik-Züge + in eigenen Partien gespielte."""
        ucis = []
        st = rochade_fix(Z.explorer.cache.get(Z.explorer.schluessel(board)))
        if st:
            ucis += [z[0] for z in st["zuege"][:10]]
        k = Z.gezaehlt.get(("white" if board.turn else "black", board.epd()))
        if k:
            ucis += list(k["zuege"])
        return list(dict.fromkeys(ucis))

    def anfordern(self, board, vorne=True):
        if self.fehler or self.fertig(board):
            return
        fen = board.fen()
        with self.lock:
            if fen in self.auftraege:
                self.auftraege.remove(fen)
            if vorne:
                self.auftraege.insert(0, fen)
            else:
                self.auftraege.append(fen)
        self.signal.set()

    def werte(self, board):
        return self.cache.get(board.epd(), {})

    def ausreichend(self, board):
        e = self.cache.get(board.epd())
        return bool(e and "beste" in e and self._genug(e))

    def fehlende(self):
        """Stellungen der Liste ohne (ausreichend tiefe) Stockfish-Bewertung, wichtigste zuerst."""
        alle = sorted(Z.kandidaten().values(), key=lambda k: (-k["wert"], len(k["pfad"])))
        boards = (pfad_boards(k["pfad"])[0][-1] for k in alle)
        return [b.fen() for b in boards if not self.ausreichend(b)]

    def alle_starten(self):
        liste = self.fehlende()
        with self.lock:
            self.alle = {"aktiv": bool(liste), "liste": liste, "fertig": 0, "gesamt": len(liste)}
        if liste:
            print(f"Stockfish rechnet {len(liste)} fehlende Stellungen durch ...")
        self.signal.set()

    def alle_stoppen(self):
        with self.lock:
            if self.alle["aktiv"]:
                print(f"Stockfish-Durchlauf abgebrochen ({self.alle['fertig']} von {self.alle['gesamt']}).")
            self.alle["aktiv"], self.alle["liste"] = False, []

    def _arbeiten(self):
        while True:
            self.signal.wait()
            aus_liste = False
            with self.lock:
                if self.auftraege:
                    fen = self.auftraege.pop(0)
                elif self.alle["aktiv"] and self.alle["liste"]:
                    fen, aus_liste = self.alle["liste"].pop(0), True
                else:
                    if self.alle["aktiv"]:
                        self.alle["aktiv"] = False
                        print(f"Stockfish-Durchlauf fertig: {self.alle['fertig']} Stellungen bewertet.")
                    self.signal.clear()
                    continue
            try:
                self._bewerten(chess.Board(fen))
            except Exception as e:
                self.fehler = f"Stockfish-Fehler: {e}"
                traceback.print_exc()
                try:
                    self.engine.quit()
                except Exception:
                    pass
                self.engine = None
                self.alle_stoppen()
            if aus_liste:
                with self.lock:
                    self.alle["fertig"] += 1
            if self.fehler:
                self.alle_stoppen()

    def _bewerten(self, b):
        if self.engine is None:
            self.pfad = finde_stockfish()
            if not self.pfad:
                self.fehler = ("Kein Stockfish gefunden. Unter Einstellungen › Stockfish „Stockfish herunterladen“ "
                               "klicken oder den Pfad zu einer stockfish.exe eintragen.")
                return
            self.engine = chess.engine.SimpleEngine.popen_uci(self.pfad)
            self.engine.configure({"Threads": STOCKFISH_THREADS, "Hash": 128})
        e = self.cache.setdefault(b.epd(), {"zuege": {}})
        if BEWERTUNG_MODUS == "tiefe":
            limit = chess.engine.Limit(depth=max(1, int(BEWERTUNG_TIEFE)))
        else:
            limit = chess.engine.Limit(time=BEWERTUNG_ZEIT)

        def eintragen(infos):
            """Je Zug: [cp, matt, tiefe]. Ein gespeicherter Wert wird nur durch einen tieferen ersetzt."""
            for info in infos:
                if "pv" not in info or "score" not in info:
                    continue
                sc = info["score"].pov(b.turn)
                tiefe = info.get("depth", 0)
                u = info["pv"][0].uci()
                alt = e["zuege"].get(u)
                alt_tiefe = alt[2] if alt and len(alt) > 2 else 0
                if alt is None or tiefe > alt_tiefe:
                    e["zuege"][u] = [sc.score(), sc.mate(), tiefe]

        if "beste" not in e or not self._genug(e):
            infos = self.engine.analyse(b, limit, multipv=3)
            tiefe = min((i.get("depth", 0) for i in infos if "pv" in i), default=0)
            if "beste" not in e or tiefe > e.get("tiefe", 0):
                eintragen(infos)
                e["beste"] = [i["pv"][0].uci() for i in infos if "pv" in i]
                e["tiefe"] = tiefe
            # merken, mit welcher Einstellung gerechnet wurde (sonst rechnet er beim nächsten Öffnen wieder)
            if BEWERTUNG_MODUS == "tiefe":
                e["tiefe_soll"] = max(e.get("tiefe_soll", 0), int(BEWERTUNG_TIEFE))
            else:
                e["zeit"] = max(e.get("zeit", 0), BEWERTUNG_ZEIT)
        rest = [chess.Move.from_uci(u) for u in self.gewuenscht(b) if u not in e["zuege"]]
        rest = [m for m in rest if m in b.legal_moves]
        if rest:
            eintragen(self.engine.analyse(b, limit, multipv=len(rest), root_moves=rest))
        with self.lock:
            json_speichern(DATEI_BEWERTUNG, self.cache)


# ------------------------------------------------------------- Zustand

class Zustand:
    def __init__(self):
        self.lock = threading.RLock()
        self.rep = json_laden(DATEI_REPERTOIRE, {})
        self.rep.setdefault("entscheidungen", [])
        self.rep.setdefault("uebersprungen", {"white": [], "black": []})
        self.rep.setdefault("einstellungen", {"schwelle": SCHWELLE, "horizont": HORIZONT})
        self.rep["einstellungen"].setdefault("stat", {
            "db": STAT_DB, "tempo": STAT_TEMPO.split(","), "elo": STAT_ELO.split(","),
            "von": STAT_VON, "bis": STAT_BIS})
        # einmalig: alter Standardfilter (Blitz/Schnell/Klassisch, Elo 1400–1800) -> alle Tempi und Elo-Gruppen
        st = self.rep["einstellungen"]["stat"]
        if not self.rep["einstellungen"].get("filter_alle_v2"):
            if st.get("tempo") == ["blitz", "rapid", "classical"] and st.get("elo") == ["1400", "1600", "1800"]:
                st["tempo"], st["elo"] = STAT_TEMPO.split(","), STAT_ELO.split(",")
            self.rep["einstellungen"]["filter_alle_v2"] = True
        # einmalig: Bullet und UltraBullet standardmäßig aus
        if not self.rep["einstellungen"].get("ohne_bullet_v4"):
            st["tempo"] = [t for t in st.get("tempo", []) if t not in ("ultraBullet", "bullet")] or ["blitz"]
            self.rep["einstellungen"]["ohne_bullet_v4"] = True
        self.importiert = {}
        self.pro_datei = {}         # farbe -> [{name, antworten, stellungen, stamm_epd, stamm_text, stamm_len}]
        self.meldung = ""           # letzte Meldung „in Datei geschrieben“ (ohne En Croissant)
        self.import_info = {}
        self.rep["einstellungen"].setdefault("pgn", {f: list(v) for f, v in REPERTOIRE_PGN.items()})
        # einmalig: frühere Vorauswahl entfernen – die Repertoires wählst du selbst aus
        if not self.rep["einstellungen"].get("auswahl_selbst_v3"):
            self.rep["einstellungen"]["pgn"] = {"white": [], "black": []}
            self.rep["einstellungen"]["auswahl_selbst_v3"] = True
        self.partien = []
        self.eroeffnungen = {}
        self.explorer = Explorer()
        self.explorer.filter = lambda: self.rep["einstellungen"]["stat"]
        self.bewerter = None
        self.gezaehlt = {}          # (farbe, epd) -> Infos aus eigenen Partien
        self.vorausschau = {}       # (farbe, epd) -> Infos aus der Statistik
        self.v_laeuft = False
        self.gen = 0
        self.v_stand = ""
        self.version = 0

    # --- Repertoire
    @property
    def schwelle(self):
        return int(self.rep["einstellungen"]["schwelle"])

    @property
    def horizont(self):
        return int(self.rep["einstellungen"]["horizont"])

    def antworten(self, farbe):
        a = {k: set(v) for k, v in self.importiert.get(farbe, {}).items()}
        for e in self.rep["entscheidungen"]:
            if e["farbe"] == farbe:
                a.setdefault(e["epd"], set()).add(e["uci"])
        return a

    def speichern(self):
        self.version += 1
        json_speichern(DATEI_REPERTOIRE, self.rep)
        pgn_export(self.rep["entscheidungen"])

    # --- Zählung in eigenen Partien
    def zaehlen(self):
        ergebnis = {}
        for farbe in FARBEN:
            ant = self.antworten(farbe)
            skip = set(self.rep["uebersprungen"][farbe])
            start = 0 if farbe == "white" else 1
            for g in self.partien:
                if g["farbe"] != farbe:
                    continue
                for i in range(start, len(g["ucis"]), 2):
                    e, u = g["epds"][i], g["ucis"][i]
                    if e in ant:
                        if u in ant[e]:
                            continue
                        break           # Abweichung vom Repertoire
                    if e in skip:
                        break
                    k = ergebnis.setdefault((farbe, e), {"anzahl": 0, "zuege": Counter(), "partien": [],
                                                         "pfad": g["ucis"][:i]})
                    k["anzahl"] += 1
                    k["zuege"][u] += 1
                    k["partien"].append((g["datum"], g["site"], i))
                    break
        with self.lock:
            self.gezaehlt = ergebnis

    # --- Vorausschau mit der Lichess-Statistik
    def vorausschau_starten(self):
        """Startet die Vorausschau – oder lässt eine laufende sofort neu beginnen."""
        if not LICHESS_TOKEN:
            return
        with self.lock:
            self.gen += 1
            if self.v_laeuft:
                return          # der laufende Durchgang merkt die Änderung und beginnt neu
            self.v_laeuft = True
        threading.Thread(target=self._vorausschau_schleife, daemon=True).start()

    def _vorausschau_schleife(self):
        while True:
            with self.lock:
                gen = self.gen
            try:
                self._vorausschau_berechnen(gen)
            except Abbruch:
                pass
            except Exception:
                print("Fehler in der Vorausschau:")
                traceback.print_exc()
            self.explorer.speichern()
            with self.lock:
                if self.gen == gen:
                    print(f"Vorausschau fertig ({self.explorer.anfragen} Lichess-Abfragen).")
                    self.v_laeuft = False
                    self.v_stand = ""
                    return

    def _vorausschau_berechnen(self, gen):
        """Wahrscheinlichste Stellungen zuerst. Ergebnisse erscheinen sofort, nicht erst am Ende.

        Wahrscheinlichkeit fließt von der Grundstellung durch dein Repertoire (deine Züge: sicher,
        Gegnerzüge: Häufigkeit laut Statistik). Kommt über eine Zugumstellung neue Wahrscheinlichkeit
        in eine schon bearbeitete Stellung, wird nur dieser Zuwachs weitergereicht."""
        schwelle, H = self.schwelle, self.horizont / 2
        ergebnis = {}
        with self.lock:
            self.vorausschau = ergebnis
        ant = {f: self.antworten(f) for f in FARBEN}
        skip = {f: set(self.rep["uebersprungen"][f]) for f in FARBEN}
        abgebrochen = lambda: self.gen != gen
        knoten, heap, nr = {}, [], itertools.count()

        def zufluss(farbe, b, p, pfad):
            if len(pfad) > MAX_HALBZUEGE:
                return
            key = (farbe, b.epd())
            n = knoten.get(key)
            if n is None:
                n = knoten[key] = {"b": b, "summe": 0.0, "erledigt": 0.0, "pfad": pfad}
            n["summe"] += p
            if n["summe"] * H >= schwelle:
                heapq.heappush(heap, (-n["summe"], next(nr), key))

        for f in FARBEN:
            zufluss(f, chess.Board(), 1.0, [])
        while heap:
            if abgebrochen():
                raise Abbruch
            _, _, key = heapq.heappop(heap)
            n = knoten[key]
            zuwachs = n["summe"] - n["erledigt"]
            if zuwachs <= 1e-12:
                continue
            n["erledigt"] = n["summe"]
            farbe, e = key
            b, pfad = n["b"], n["pfad"]
            if b.turn == farbe_bool(farbe):
                if e not in ant[farbe]:
                    if e not in skip[farbe]:
                        with self.lock:
                            ergebnis[key] = {"p": n["summe"], "erwartet": n["summe"] * H, "pfad": pfad}
                    continue
                zuege = [m for m in (chess.Move.from_uci(u) for u in ant[farbe][e]) if m in b.legal_moves]
                for m in zuege:
                    nb = b.copy(stack=False)
                    nb.push(m)
                    zufluss(farbe, nb, zuwachs / len(zuege), pfad + [m.uci()])
            else:
                if not self.explorer.hat(b):
                    with self.lock:
                        self.v_stand = (f"{self.explorer.anfragen} Abfragen, gerade {FARB_NAME[farbe]}: "
                                        f"{pfad_text(pfad_boards(pfad)[1])} (≈{n['summe'] * H:.0f}× erwartet)")
                st = self.explorer.get(b, abgebrochen)
                if abgebrochen():
                    raise Abbruch
                if not st or st["summe"] < MIN_PARTIEN_STAT:
                    continue
                for uci, san, w, d, s_, elo in st["zuege"]:
                    m = chess.Move.from_uci(uci)
                    if m not in b.legal_moves:
                        continue
                    nb = b.copy(stack=False)
                    nb.push(m)
                    zufluss(farbe, nb, zuwachs * (w + d + s_) / st["summe"], pfad + [uci])

    def aufnehmen(self, k, m):
        with self.lock:
            self.rep["entscheidungen"].append({"farbe": k["farbe"], "epd": k["epd"], "uci": m.uci(),
                                               "pfad": k["pfad"], "datum": dt.date.today().isoformat()})
            self.speichern()
        if ohne_en_croissant():
            try:
                self.meldung = in_datei_schreiben(k, m)
            except Exception as e:
                traceback.print_exc()
                self.meldung = f"Konnte den Zug nicht in die Repertoire-Datei schreiben ({e}). Er ist im Programm gespeichert."
            print(f"  {self.meldung}")
            repertoire_einlesen(k["farbe"])
        self.neu_berechnen()

    def neu_berechnen(self):
        self.zaehlen()
        self.vorausschau_starten()

    # --- Kandidatenliste
    def kandidaten(self):
        with self.lock:
            gez, vor = dict(self.gezaehlt), dict(self.vorausschau)
        schwelle = self.schwelle
        alle = {}
        for farbe in FARBEN:
            ant = self.antworten(farbe)
            skip = set(self.rep["uebersprungen"][farbe])
            for (f, e) in set(gez) | set(vor):
                if f != farbe or e in ant or e in skip:
                    continue
                g, v = gez.get((f, e)), vor.get((f, e))
                anzahl = g["anzahl"] if g else 0
                erwartet = v["erwartet"] if v else 0.0
                if anzahl < schwelle and erwartet < schwelle:
                    continue
                pfad = g["pfad"] if g else v["pfad"]
                alle[kid(f, e)] = {"id": kid(f, e), "farbe": f, "epd": e, "anzahl": anzahl,
                                   "erwartet": erwartet, "p": v["p"] if v else None, "pfad": pfad,
                                   "zuege": g["zuege"] if g else Counter(),
                                   "partien": sorted(g["partien"], reverse=True) if g else [],
                                   "wert": max(anzahl, erwartet)}
        return alle


Z = Zustand()


# ------------------------------------------------------------- PGN-Export

def pgn_export(entscheidungen):
    for farbe in FARBEN:
        game = chess.pgn.Game()
        game.headers["Event"] = f"Repertoire-Builder {FARB_NAME[farbe]}"
        game.headers["Site"] = "?"
        game.headers["Date"] = dt.date.today().strftime("%Y.%m.%d")
        game.headers["White"] = LICHESS_NAME if farbe == "white" else "?"
        game.headers["Black"] = LICHESS_NAME if farbe == "black" else "?"
        game.headers["Result"] = "*"
        anzahl = 0
        for e in entscheidungen:
            if e["farbe"] != farbe:
                continue
            node, b = game, chess.Board()
            ok = True
            for u in e["pfad"] + [e["uci"]]:
                m = chess.Move.from_uci(u)
                if m not in b.legal_moves:
                    ok = False
                    break
                node = node.variation(m) if node.has_variation(m) else node.add_variation(m)
                b.push(m)
            if ok:
                anzahl += 1
                node.comment = f"neu (Repertoire-Builder, {e.get('datum', '')})".replace(", )", ")")
        ziel = neu_name(BASIS, f"Repertoire-Builder {FARB_DATEI[farbe]}.pgn", f"Repertoire-Builder {FARB_DATEI_ALT[farbe]}.pgn")
        if anzahl:
            ziel.write_text(str(game) + "\n", encoding="utf-8")
        elif ziel.exists():
            ziel.unlink()


# ------------------------------------------------------------- HTML

CSS = """
body{font-family:Segoe UI,system-ui,sans-serif;margin:0;background:#f4f3ef;color:#222}
a{color:#1a5fb4}
.kopf{background:#2b2b2b;color:#eee;padding:10px 18px;display:flex;gap:20px;align-items:center;flex-wrap:wrap}
.kopf b{font-size:18px}.kopf form{display:flex;gap:8px;align-items:center;margin:0}
.kopf input{width:70px;padding:3px}
.wrap{display:flex;gap:18px;padding:16px;align-items:flex-start}
.liste{width:260px;flex:none;background:#fff;border-radius:8px;padding:10px;max-height:85vh;overflow:auto}
.liste h3{margin:8px 4px 4px;font-size:14px;color:#666}
.liste a{display:block;padding:6px 8px;border-radius:6px;text-decoration:none;color:#222;font-size:13px}
.liste a:hover{background:#eef}.liste a.akt{background:#dde6ff}
.liste small{color:#777}
details.rep{margin:0 0 2px 4px}details.rep>summary{cursor:pointer;font-size:13px;font-weight:600;color:#444;padding:4px 4px}
details.rep>a{margin-left:8px}
.haupt{flex:1;background:#fff;border-radius:8px;padding:16px 20px;min-width:0}
.oben{display:flex;gap:24px;flex-wrap:wrap}
.pfad{font-size:17px;margin:4px 0 12px}
.info p{margin:6px 0}
.links a,button.ec{display:inline-block;margin:4px 8px 4px 0;padding:6px 10px;background:#eef2fb;border-radius:6px;text-decoration:none;border:0;font:inherit;color:#1a5fb4}
table{border-collapse:collapse;margin-top:6px;font-size:14px}
td,th{padding:4px 8px;border-bottom:1px solid #eee;text-align:right}
td:first-child,th:first-child{text-align:left}
.balken{display:flex;width:70px;height:12px;border-radius:3px;overflow:hidden;border:1px solid #ccc}
.balken span{display:block;height:100%}
button{cursor:pointer;padding:4px 10px;border-radius:5px;border:1px solid #aaa;background:#f7f7f7}
button.haupt-btn{background:#2e7d32;color:#fff;border-color:#2e7d32}
.hinweis{background:#fff4d6;border:1px solid #e8c66a;padding:8px 12px;border-radius:6px;margin-bottom:12px}
.chips button{margin:3px}
.klein{font-size:13px;color:#666}
.ev{font-variant-numeric:tabular-nums;font-size:13px;color:#444;margin:0 8px 0 2px}
td .ev{margin:0}
html,body{height:100%}
body{display:flex;flex-direction:column;overflow:hidden}
.wrap{flex:1;min-height:0}
.liste{max-height:100%!important;box-sizing:border-box}
.haupt{max-height:100%;overflow:auto;box-sizing:border-box}
.oben{flex-wrap:nowrap}
.brett{flex:none}.brett svg{width:max(280px,min(560px,calc(100vh - 196px),calc(100vw - 860px)));height:auto;display:block}
.info{flex:1;min-width:0}
details.filter{position:relative;color:#eee}
details.filter summary{cursor:pointer;font-size:14px;list-style:none;padding:2px 8px;border:1px solid #666;border-radius:5px}
details.filter[open] summary{background:#555}
.kopf .panel form{display:block}
.info{font-size:14px}.info p.kurz{margin:4px 0 6px;line-height:1.35}.info .zeile{margin:6px 0 2px}
.info .zeile.chips button{margin:1px 2px}.info .pfad{font-size:16px;margin:0 0 4px}
.info .links a,.info button.ec{padding:3px 8px;font-size:13px;margin:2px 4px 2px 0}
.info table{font-size:13px}.haupt{overflow-x:hidden}
.info table td,.info table th{padding:2px 6px;white-space:nowrap}.info table button{padding:1px 8px}.kopf .panel input{width:auto}.kopf .panel .klein{color:#bbb}
details.filter .panel{position:absolute;top:calc(100% + 4px);left:0;z-index:20;background:#3a3a3a;padding:8px 14px;
  border-radius:6px;box-shadow:0 4px 18px rgba(0,0,0,.35);width:max-content;max-width:calc(100vw - 40px);
  max-height:75vh;overflow:auto}
details.filter form div{margin:8px 0}details.filter label{margin-right:10px;white-space:nowrap}
details.filter .klein{color:#bbb}
"""


def repertoire_von(k, boards):
    """Zu welcher Repertoire-Datei gehört eine offene Stellung?
    Eine Datei ist nur für Stellungen hinter ihrem Stamm zuständig (z. B. „Sizilianisch“ erst ab 1.e4 c5).
    Unter den zuständigen gewinnt die, die auf dem Weg am längsten mitgeht; bei Gleichstand die allgemeinere."""
    farbe = k["farbe"]
    epds = [b.epd() for b in boards[:-1]]
    bester, bestwert = None, None
    for d in Z.pro_datei.get(farbe, []):
        if d["stamm_epd"] not in epds and d["stamm_epd"] != boards[-1].epd():
            continue
        tiefe = max((i for i, e in enumerate(epds) if e in d["stellungen"]), default=-1)
        wert = (tiefe, -d["stamm_len"])
        if bestwert is None or wert > bestwert:
            bester, bestwert = d["name"], wert
    if bester:
        return bester
    eigene = {e["epd"] for e in Z.rep["entscheidungen"] if e["farbe"] == farbe}
    if any(e in eigene for e in epds):
        return "Im Repertoire-Builder aufgenommen"
    return "Ohne Repertoire-Datei"


def tsd(n):
    return f"{n:,}".replace(",", ".")


def komma(x):
    return f"{x:.1f}".replace(".", ",")


def esc(s):
    return html.escape(str(s))


def seite(ausgewaehlt=None, ec=None):
    kand = Z.kandidaten()
    schwelle, horizont = Z.schwelle, Z.horizont
    teile = [f"<!doctype html><html lang=de><head><meta charset=utf-8><title>Repertoire-Builder</title>"]
    with Z.lock:
        laeuft, stand = Z.v_laeuft, Z.v_stand
    teile.append(f"<style>{CSS}</style></head><body>")
    teile.append(f"""<div class=kopf><b>Repertoire-Builder</b>
<form method=post action=/einstellungen>Aufnehmen ab <input type=number min=1 name=schwelle value={schwelle}>× gesehen,
Vorausschau für <input type=number min=0 step=100 name=horizont value={horizont} style="width:80px"> Partien
<button>Übernehmen</button></form>
{dateien_formular()}{filter_formular()}
<span style="margin-left:auto"></span><!--SF--><span class=klein style="color:#bbb" title="eigene Partien geladen">{len(Z.partien)} Partien</span></div>""")
    teile.append("<div class=wrap><div class=liste>")
    sortiert = sorted(kand.values(), key=lambda k: (-k["wert"], len(k["pfad"])))
    if not ausgewaehlt or ausgewaehlt not in kand:
        ausgewaehlt = sortiert[0]["id"] if sortiert else None
    for farbe in FARBEN:
        eintraege = [k for k in sortiert if k["farbe"] == farbe]
        teile.append(f"<h3>{FARB_NAME[farbe]} ({len(eintraege)})</h3>")
        gruppen = {}
        for k in eintraege:
            boards, sans = pfad_boards(k["pfad"])
            gruppen.setdefault(repertoire_von(k, boards), []).append((k, sans))
        reihenfolge = [d["name"] for d in Z.pro_datei.get(farbe, [])]
        namen = sorted(gruppen, key=lambda n: (reihenfolge.index(n) if n in reihenfolge else len(reihenfolge), n))
        for name in namen:
            liste = gruppen[name]
            offen = " open" if len(namen) == 1 or any(k["id"] == ausgewaehlt for k, _ in liste) else ""
            teile.append(f"<details class=rep{offen}><summary>{esc(name)} ({len(liste)})</summary>")
            for k, sans in liste:
                zahl = f"{k['anzahl']}× gesehen" if k["anzahl"] else ""
                if k["erwartet"]:
                    zahl += (" · " if zahl else "") + f"≈{k['erwartet']:.0f}× erwartet"
                cls = " class=akt" if k["id"] == ausgewaehlt else ""
                teile.append(f"<a href='/?k={k['id']}'{cls}>{esc(pfad_text(sans))}<br><small>{zahl}</small></a>")
            teile.append("</details>")
    entsch = Z.rep["entscheidungen"]
    if entsch:
        teile.append(f"<h3>Neu aufgenommen ({len(entsch)})</h3>")
        for i, e in reversed(list(enumerate(entsch))):
            _, sans = pfad_boards(e["pfad"] + [e["uci"]])
            teile.append(f"<form method=post action=/rueckgaengig style='margin:0 4px 4px'>"
                         f"<input type=hidden name=i value={i}><small>{FARB_NAME[e['farbe']]}: "
                         f"{esc(pfad_text(sans))}</small> <button title='Rückgängig'>↶</button></form>")
    if any(Z.rep["uebersprungen"].values()):
        n = sum(len(v) for v in Z.rep["uebersprungen"].values())
        teile.append(f"<form method=post action=/uebersprungene style='margin:10px 4px'>"
                     f"<button>{n} übersprungene wieder anzeigen</button></form>")
    teile.append("</div><div class=haupt>")

    if not LICHESS_TOKEN:
        teile.append("<div class=hinweis>Kein Lichess-Token eingetragen: Vorausschau und Zugstatistik sind aus. "
                     "Token anlegen unter <a href='https://lichess.org/account/oauth/token' target=_blank>"
                     "lichess.org/account/oauth/token</a> (keine Häkchen nötig) und oben im Skript bei "
                     "LICHESS_TOKEN eintragen.</div>")
    if Z.explorer.fehler:
        teile.append(f"<div class=hinweis>{esc(Z.explorer.fehler)}</div>")
    teile.append(f"<div class=hinweis id=status{'' if laeuft else ' hidden'}>Vorausschau läuft – die "
                 f"wahrscheinlichsten Stellungen kommen zuerst. <span id=stand>{esc(stand)}</span> "
                 f"<a href='' id=neuladen hidden>Liste aktualisieren</a></div>")

    bw = Z.bewerter
    sf_kopf = ""
    if bw and not bw.fehler:
        with bw.lock:
            a = dict(bw.alle)
        if a["aktiv"]:
            teile.append(f"<div class=hinweis>Stockfish rechnet alle fehlenden Stellungen durch: <span id=sfstand>"
                         f"{a['fertig']} von {a['gesamt']}</span> "
                         f"<form method=post action=/stockfish_stopp style='display:inline'><button title='Du kannst "
                         f"währenddessen weiterarbeiten. Fertige Bewertungen sind gespeichert, auch wenn du abbrichst.'>"
                         f"Abbrechen</button></form></div>"
                         f"<script>const sfAlle=setInterval(async()=>{{try{{const r=await (await fetch('/stockfish_stand')).json();"
                         f"document.getElementById('sfstand').textContent=r.fertig+' von '+r.gesamt;"
                         f"if(!r.aktiv){{clearInterval(sfAlle);if(!tippt())location.reload();}}}}catch(e){{}}}},2000);</script>")
        else:
            n = len(bw.fehlende())
            if n:
                grenze = (f"Tiefe {BEWERTUNG_TIEFE}" if BEWERTUNG_MODUS == "tiefe"
                          else f"{str(BEWERTUNG_ZEIT).replace('.', ',')} s pro Analyse")
                sf_kopf = (f"<form method=post action=/stockfish_alle title='{n} Stellungen ohne Stockfish-Bewertung "
                           f"({esc(grenze)})'><button>Stockfish: {n} fehlen · durchrechnen</button></form>")

    if Z.meldung:
        teile.append(f"<div class=hinweis>{esc(Z.meldung)}</div>")
        Z.meldung = ""
    if ec == "ok" and ausgewaehlt in kand:
        teile.append("<div class=hinweis>In En Croissant geöffnet. Spiel dort deinen Zug und speichere mit "
                     "<b>Strg+S</b> – er wird hier automatisch übernommen.</div>")
    elif ec and ec != "ok":
        teile.append(f"<div class=hinweis>En Croissant ließ sich nicht öffnen: {esc(ec)}</div>")
    if not any(pgn_liste(f) for f in FARBEN):
        teile.append("<div class=hinweis><b>Noch keine Repertoires gewählt.</b> Hake oben unter „Repertoire-Dateien“ "
                     "deine Repertoires " + ("aus deinem Repertoire-Ordner" if ohne_en_croissant() else "aus En Croissant")
                     + " an und klicke „Auswahl übernehmen“.</div>")
    if not ausgewaehlt:
        teile.append(f"<h2>Keine offene Stellung</h2><p>Keine Stellung außerhalb deines Repertoires hast du "
                     f"{schwelle}-mal gesehen{' oder wirst du in ' + str(horizont) + ' Partien so oft sehen' if LICHESS_TOKEN else ''}."
                     f" Spiel weiter, senk die Schwelle oder erhöh den Horizont.</p>")
    else:
        teile.append(detail(kand[ausgewaehlt], horizont))
    teile.append(f"""</div></div><script>
const V='{Z.version}', N={len(kand)};let lief={'true' if laeuft else 'false'};
const tippt=()=>{{const a=document.activeElement;return a&&a.tagName==='INPUT'&&a.type!=='hidden'||
  [...document.querySelectorAll('input[name=zug]')].some(i=>i.value)}};
setInterval(async()=>{{try{{const s=await (await fetch('/status')).json();
if(s.version!==V){{location.href='/';return;}}
document.getElementById('status').hidden=!s.laeuft;document.getElementById('stand').textContent=s.stand;
const l=document.getElementById('neuladen');l.hidden=s.anzahl===N;
l.textContent='Liste aktualisieren ('+s.anzahl+' offene Stellungen)';
if(lief&&!s.laeuft&&!tippt())location.reload();lief=s.laeuft;}}catch(e){{}}}},2000);
</script></body></html>""")
    return "".join(teile).replace("<!--SF-->", sf_kopf, 1)


def detail(k, horizont):
    farbe = k["farbe"]
    boards, sans = pfad_boards(k["pfad"])
    b = boards[-1]
    letzter = chess.Move.from_uci(k["pfad"][-1]) if k["pfad"] else None
    svg = chess.svg.board(b, orientation=farbe_bool(farbe), lastmove=letzter, size=440, coordinates=False)
    t = []
    # Aufbau wie im Editor – Brett ohne Rand, rechts Kästen (Stellung, Stockfish, deine Züge, Datenbank)
    t.append(f"<div class=oben><div class=brett>{svg}</div><div class=info><div class=kasten>")
    t.append(f"<div class=pfad><b>{esc(pfad_text(sans))}</b> <span class=klein>· du spielst "
             f"{FARB_NAME[farbe]}</span></div>")
    if k["anzahl"]:
        zeile = f"In deinen Partien <b>{k['anzahl']}×</b> erreicht (zuletzt {esc(k['partien'][0][0])})"
    else:
        zeile = "In deinen Partien noch nicht erreicht"
    if k["p"] is not None:
        zeile += (f" · laut Statistik in <b>{komma(k['p'] * 100)} %</b> deiner {FARB_NAME[farbe]}-Partien, "
                  f"also ≈<b>{k['erwartet']:.0f}×</b> in {horizont}")
    t.append(f"<p class=kurz>{zeile}</p>")

    # Links
    farbe_param = "white" if farbe == "white" else "black"
    if sans:
        analyse = f"https://lichess.org/analysis/pgn/{url_zuege(sans)}?color={farbe_param}#explorer"
    else:
        analyse = f"https://lichess.org/analysis?color={farbe_param}#explorer"
    t.append(f"<div class=links><a href='{esc(analyse)}' target=_blank>Lichess-Analysebrett</a>")
    op = opening_link(boards, sans)
    if op:
        t.append(f"<a href='{esc(op[0])}' target=_blank title='lichess.org/opening'>Eröffnung: {esc(op[1])}</a>")
    if not ohne_en_croissant():
        t.append(f"<form method=post action=/encroissant style='display:inline'><input type=hidden name=k "
                 f"value={k['id']}><button class=ec>In En Croissant öffnen</button></form>")
    t.append("</div></div>")

    # Statistik vorab holen, damit Stockfish dieselben Züge bewertet
    st = Z.explorer.get(b) if LICHESS_TOKEN else None
    bw = Z.bewerter
    bw.anfordern(b)
    werte = bw.werte(b).get("zuege", {})

    def ev(u):
        w = werte.get(u)
        return f"<span class=ev data-u={u}>{wert_text(w) if w else ''}</span>"

    # Stockfish-Vorschläge
    beste = bw.werte(b).get("beste")
    t.append("<div class='kasten'><div class='zeile chips'><b>Stockfish:</b> ")
    if bw.fehler:
        t.append(f"<span class=klein>{esc(bw.fehler)}</span></div></div>")
    elif beste:
        for u in beste:
            t.append(waehl_button(k["id"], u, de(b.san(chess.Move.from_uci(u)))) + ev(u))
        t.append("</div></div>")
    else:
        t.append("<span class=klein id=sf-laeuft>rechnet …</span></div></div>")

    # eigene Züge
    t.append("<div class=kasten>")
    if k["zuege"]:
        t.append("<div class='zeile chips'><b>Du hast gespielt:</b> ")
        for u, n in k["zuege"].most_common():
            m = chess.Move.from_uci(u)
            t.append(waehl_button(k["id"], u, f"{de(b.san(m))} ({n}×)") + ev(u))
        t.append("</div>")
        lks = []
        for datum, site, ply in k["partien"][:4]:
            if site.startswith("http"):
                lks.append(f"<a href='{esc(site)}/{farbe_param}#{ply}' target=_blank>{esc(datum)}</a>")
        if lks:
            t.append(f"<div class=klein>Deine Partien: {' · '.join(lks)}</div>")

    # eigener Zug
    t.append(f"""<form method=post action=/waehlen style='margin-top:8px;display:inline-block'>
<input type=hidden name=k value={k['id']}>
<b>Dein Repertoirezug:</b> <input name=zug placeholder="z. B. Sf3 oder Nf3" style="width:140px;padding:4px">
<button class=haupt-btn>Aufnehmen</button></form> <form method=post action=/ueberspringen style='display:inline'><input type=hidden name=k value={k['id']}>
<button title='Kommt nicht mehr, bis du Übersprungene wieder anzeigst'>Überspringen</button></form></div>""")
    # Statistik (rechte Spalte, unter den Zügen)
    if st and st["zuege"]:
        t.append(f"<div class=kasten><h3 style='margin:0 0 4px;font-size:14px' title='{esc(filter_text())}'>{tsd(st['summe'])} Partien</h3>")
        t.append("<table><tr><th>Zug</th><th>Partien</th><th>Anteil</th><th>Weiß / Remis / Schwarz</th>"
                 f"<th>Ø Elo</th><th>Stockfish{sf_tiefe_text(bw.werte(b))}</th><th></th></tr>")
        for uci, san, w, d, s, elo in st["zuege"][:10]:
            n = w + d + s
            if not n:
                continue
            pw, pd, ps = (100 * w / n, 100 * d / n, 100 * s / n)
            balken = (f"<div class=balken title='{pw:.0f} / {pd:.0f} / {ps:.0f}'>"
                      f"<span style='width:{pw}%;background:#fafafa'></span>"
                      f"<span style='width:{pd}%;background:#aaa'></span>"
                      f"<span style='width:{ps}%;background:#333'></span></div>")
            t.append(f"<tr><td><b>{esc(de(san))}</b></td><td>{tsd(n)}</td><td>{100 * n / max(st['summe'], 1):.0f} %</td>"
                     f"<td><div style='display:flex;gap:6px;align-items:center'>{balken}"
                     f"<span class=klein>{pw:.0f}/{pd:.0f}/{ps:.0f}</span></div></td><td>{elo}</td><td>{ev(uci)}</td>"
                     f"<td>{waehl_button(k['id'], uci, 'Wählen')}</td></tr>")
        t.append("</table></div>")
    t.append("<p class=klein>Stockfish-Werte aus deiner Sicht: + ist gut für dich, #3 = Matt in 3.</p>")
    t.append("</div></div>")
    if not bw.fertig(b) and not bw.fehler:
        t.append(f"""<script>
const sfTimer=setInterval(async()=>{{try{{const r=await (await fetch('/bewertung?k={k['id']}')).json();
for(const [u,w] of Object.entries(r.werte)){{document.querySelectorAll('.ev[data-u="'+u+'"]').forEach(x=>x.textContent=w);}}
if(r.fertig||r.fehler){{clearInterval(sfTimer);if(document.getElementById('sf-laeuft')&&!tippt())location.reload();}}
}}catch(e){{}}}},1500);</script>""")
    return "".join(t)


def filter_text():
    f = Z.rep["einstellungen"]["stat"]
    if f["db"] == "masters":
        t = "Meisterpartien"
    else:
        namen = dict(TEMPI)
        t = f"Lichess, {', '.join(namen[x] for x in f['tempo'])}; Elo {', '.join(f['elo'])}"
    if f["von"] or f["bis"]:
        t += f"; {f['von'] or 'Anfang'} bis {f['bis'] or 'heute'}"
    return t


def dateien_formular():
    gewaehlt = {f: pgn_liste(f) for f in FARBEN}
    kurz = " · ".join(f"{FARB_NAME[f]}: {', '.join(Path(x).stem for x in gewaehlt[f]) or '–'}" for f in FARBEN)
    ec, ec_info = en_croissant_repertoires()
    teile = []
    ec_pfade = set()
    if ec is None:
        teile.append(f"<div class=klein>{esc(ec_info)}</div>")
    else:
        ec_pfade = {os.path.normcase(p) for p, _, _ in ec}
        zeilen = []
        for f in FARBEN:
            norm = {os.path.normcase(x) for x in gewaehlt[f]}
            boxen = " ".join(
                f"<label><input type=checkbox name=pfad_{f} value=\"{esc(p)}\"{' checked' if os.path.normcase(p) in norm else ''}> "
                f"{esc(n)}</label><button formaction=/farbe_tauschen name=tauschen value=\"{esc(p)}\" "
                f"title='Farbe wechseln (falls falsch erkannt)' style='padding:0 5px;margin:0 10px 0 2px'>⇄</button>"
                for p, ff, n in ec if ff == f) or "<span class=klein>keine</span>"
            zeilen.append(f"<div><b style='display:inline-block;width:70px'>{FARB_NAME[f]}</b> {boxen}</div>")
        quelle = ("Repertoires aus deinem Repertoire-Ordner" if ohne_en_croissant() else "Repertoires aus En Croissant")
        teile.append(f"""<form method=post action=/dateien_ec><div class=klein>{quelle}
({esc(ec_info)}) – Farbe aus dem PGN-Tag „Orientation“, sonst geraten; mit ⇄ korrigierst du sie.
Mehrere pro Farbe werden zusammengelegt.</div>
{''.join(zeilen)}<div><button class=haupt-btn>Auswahl übernehmen</button></div></form>""")
    # weitere Dateien außerhalb von En Croissant
    for f in FARBEN:
        extra = [x for x in gewaehlt[f] if os.path.normcase(x) not in ec_pfade]
        liste = "".join(
            f"<form method=post action=/datei_weg style='display:inline'><input type=hidden name=farbe value={f}>"
            f"<input type=hidden name=pfad value=\"{esc(x)}\"><span class=klein>{esc(x)}</span> "
            f"<button title='Entfernen'>✕</button></form> " for x in extra)
        teile.append(f"""<div><b style="display:inline-block;width:70px">{FARB_NAME[f]}</b> {liste}
<form method=post action=/datei style="display:inline"><input type=hidden name=farbe value={f}>
<input name=pfad placeholder="weitere PGN-Datei (Pfad)" style="width:360px;padding:3px">
<button>Hinzufügen</button></form>
<form method=post action=/datei_dialog style="display:inline"><input type=hidden name=farbe value={f}>
<button>Durchsuchen …</button></form>
<div class=klein style="margin-left:74px">{esc(Z.import_info.get(f, ''))}</div></div>""")
    offen = "" if any(gewaehlt.values()) else " open"
    return f"""<details class=filter{offen}><summary title="{esc(kurz)}">Repertoire-Dateien ▾</summary><div class=panel>
{''.join(teile)}
<div class=klein>„Durchsuchen …“ öffnet den Dateidialog von Windows – er kann hinter dem Browserfenster
auftauchen. Deine im Repertoire-Builder gewählten Züge bleiben beim Wechsel der Dateien erhalten.</div></div></details>"""


def filter_formular():
    f = Z.rep["einstellungen"]["stat"]
    def box(name, wert, text, an):
        return (f"<label><input type=checkbox name={name} value={wert}{' checked' if an else ''}> "
                f"{esc(text)}</label>")
    def radio(wert, text):
        return (f"<label><input type=radio name=db value={wert}{' checked' if f['db'] == wert else ''}> "
                f"{text}</label>")
    def alle_knopf(name):
        return (f"<button type=button onclick=\"this.form.querySelectorAll('input[name={name}]')"
                f".forEach(i=>i.checked=true)\">alle</button>")
    tempi = " ".join(box("tempo", w, t, w in f["tempo"]) for w, t in TEMPI)
    elos = " ".join(box("elo", e, e if e != "0" else "<1000", e in f["elo"]) for e in ELOS)
    return f"""<details class=filter><summary title="{esc(filter_text())}">Statistik-Grundlage ▾</summary><div class=panel>
<form method=post action=/filter>
<div><b>Datenbank</b> {radio("lichess", "Lichess-Partien")} {radio("masters", "Meisterpartien")}</div>
<div><b title="Nur Lichess">Tempo</b> {tempi} {alle_knopf("tempo")}</div>
<div><b title="Nur Lichess; Durchschnitt beider Spieler, Gruppe ab dieser Zahl">Elo</b> {elos} {alle_knopf("elo")}</div>
<div><b title="Leer = alles; Meister: nur das Jahr zählt">Zeitraum</b> von <input type=month name=von value="{esc(f['von'])}"> bis
<input type=month name=bis value="{esc(f['bis'])}"></div>
<div><button class=haupt-btn title="Neue Filter brauchen neue Abfragen bei Lichess; frühere Ergebnisse bleiben gespeichert.">Filter übernehmen</button></div>
</form></div></details>"""


def waehl_button(k, uci, text):
    return (f"<form method=post action=/waehlen style='display:inline'><input type=hidden name=k value={k}>"
            f"<input type=hidden name=zug value={uci}><button>{esc(text)}</button></form>")


def opening_link(boards, sans):
    if not sans:
        return "https://lichess.org/opening", "Übersicht"
    letzte = None
    for i in range(len(boards) - 1, 0, -1):
        if boards[i].epd() in Z.eroeffnungen:
            letzte = i
            break
    if letzte is None or len(sans) - letzte > OPENING_MAX_ZUSATZZUEGE:
        return None
    name = Z.eroeffnungen[boards[letzte].epd()][1]
    zusatz = len(sans) - letzte
    text = name if not zusatz else f"{name} (+{zusatz} Halbz.)"
    return f"https://lichess.org/opening/{opening_schluessel(name)}/{url_zuege(sans)}", text


# ------------------------------------------------------------- ohne En Croissant

def ohne_en_croissant():
    """True, wenn die Repertoires aus einem eigenen Ordner kommen (Einstellung „Repertoire-Quelle“)."""
    try:
        import lichess_check as lc
        return getattr(lc, "REPERTOIRE_QUELLE", "encroissant") == "ordner"
    except BaseException:
        return False


def in_datei_schreiben(k, m):
    """Schreibt den gewählten Zug (samt Weg dorthin) direkt in die zuständige Repertoire-Datei.
    Angehängt wird an der letzten Stellung des Wegs, die die Datei schon kennt (auch über Zugumstellung).
    Vorher wird eine Sicherungskopie angelegt. Gibt eine Meldung für die Oberfläche zurück."""
    boards, sans = pfad_boards(k["pfad"])
    name = repertoire_von(k, boards)
    pfad = next((p for p in pgn_liste(k["farbe"]) if Path(p).stem == name), None)
    if not pfad:
        # z. B. über Zugumstellung erreicht: die Datei, die am spätesten auf dem Weg mitgeht
        epds = [b_.epd() for b_ in boards]
        bester = max(((max((i for i, e in enumerate(epds) if e in d["stellungen"]), default=-1), d["name"])
                      for d in Z.pro_datei.get(k["farbe"], [])), default=(-1, None))
        if bester[0] >= 0:
            pfad = next((p for p in pgn_liste(k["farbe"]) if Path(p).stem == bester[1]), None)
    if not pfad:
        return ("Keine passende Repertoire-Datei – der Zug ist nur im Programm gespeichert "
                f"(„Repertoire-Builder {FARB_DATEI[k['farbe']]}.pgn“).")
    pfad = Path(pfad)
    spiele = []
    with open(pfad, encoding="utf-8-sig", errors="replace") as f:
        while True:
            g = chess.pgn.read_game(f)
            if g is None:
                break
            spiele.append(g)
    knoten = {}
    for g in spiele:
        stapel = [g]
        while stapel:
            n = stapel.pop()
            knoten.setdefault(n.board().epd(), n)
            stapel.extend(n.variations)
    ab, start = None, 0
    for i in range(len(boards) - 1, -1, -1):
        if boards[i].epd() in knoten:
            ab, start = knoten[boards[i].epd()], i
            break
    if ab is None:
        if not spiele:
            g = chess.pgn.Game()
            g.headers["Orientation"] = k["farbe"]
            spiele.append(g)
            ab, start = g, 0
        else:
            return f"„{name}“ enthält keine Stellung dieses Wegs – der Zug ist nur im Programm gespeichert."
    for g in spiele:            # Farbe festhalten (En Croissant und dieses Programm lesen sie von dort)
        if "Orientation" not in g.headers:
            g.headers["Orientation"] = k["farbe"]
    n = ab
    for u in k["pfad"][start:] + [m.uci()]:
        zug = chess.Move.from_uci(u)
        n = n.variation(zug) if n.has_variation(zug) else n.add_variation(zug)
    n.comment = (n.comment + " " if n.comment else "") + f"neu (Repertoire-Builder, {dt.date.today().isoformat()})"
    ordner = neu_name(DATEN, "backups", "sicherungen")
    ordner.mkdir(exist_ok=True)
    shutil.copy2(pfad, ordner / f"{pfad.stem} {dt.datetime.now():%Y-%m-%d %H-%M-%S}.pgn.bak")
    tmp = pfad.with_name(pfad.name + ".tmp")
    tmp.write_text("\n\n".join(str(g) for g in spiele) + "\n", encoding="utf-8")
    tmp.replace(pfad)
    b = boards[-1]
    return f"{de(b.san(m))} in „{pfad.name}“ geschrieben (Sicherung im Programm-Datenordner)."


# ------------------------------------------------------------- En Croissant

def ec_programm():
    if EN_CROISSANT_EXE:
        return EN_CROISSANT_EXE if Path(EN_CROISSANT_EXE).exists() else None
    orte = [os.environ.get("LOCALAPPDATA", ""), os.environ.get("ProgramFiles", ""),
            os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs")]
    for ort in orte:
        if not ort:
            continue
        for ordner in ("en-croissant", "En Croissant", "EnCroissant"):
            exe = Path(ort) / ordner / "en-croissant.exe"
            if exe.exists():
                return str(exe)
    return None


def ec_oeffnen(k):
    """Schreibt die Stellung als PGN und öffnet sie in En Croissant. Gibt Fehlertext oder '' zurück."""
    boards, sans = pfad_boards(k["pfad"])
    game = chess.pgn.Game()
    game.setup(boards[-1])
    game.headers["Event"] = f"Repertoire-Builder: {pfad_text(sans)}"
    game.headers["Site"] = "?"
    game.headers["White"] = "?"
    game.headers["Black"] = "?"
    game.headers["Result"] = "*"
    wo = f"nach {pfad_text(sans)}" if sans else "in der Grundstellung"
    game.comment = (f"{FARB_NAME[k['farbe']]} am Zug {wo}. Spiel deinen Repertoirezug "
                    f"(als Hauptvariante) und speichere mit Strg+S.")
    datei = ORDNER_EC / f"{k['id']}.pgn"
    datei.write_text(str(game) + "\n", encoding="utf-8")
    exe = ec_programm()
    try:
        if exe:
            subprocess.Popen([exe, str(datei)])
        elif hasattr(os, "startfile"):
            os.startfile(str(datei))
        else:
            return "en-croissant.exe nicht gefunden – bitte EN_CROISSANT_EXE oben im Skript eintragen."
    except OSError as e:
        return f"{e} – bitte EN_CROISSANT_EXE oben im Skript prüfen."
    return ""


def ec_beobachten():
    """Übernimmt Züge, die in En Croissant gespielt und gespeichert wurden."""
    while True:
        time.sleep(2)
        try:
            dateien = list(ORDNER_EC.glob("*.pgn"))
            if not dateien:
                continue
            kand = Z.kandidaten()
            for datei in dateien:
                k = kand.get(datei.stem)
                if not k:
                    if time.time() - datei.stat().st_mtime > 3600:
                        datei.unlink(missing_ok=True)   # Stellung ist erledigt
                    continue
                try:
                    with open(datei, encoding="utf-8-sig", errors="replace") as f:
                        g = chess.pgn.read_game(f)
                except Exception:
                    continue                            # wird evtl. gerade geschrieben
                if g is None or not g.variations:
                    continue
                b = g.board()
                m = g.variations[0].move
                if b.epd() != k["epd"] or m not in b.legal_moves:
                    continue
                print(f"Aus En Croissant übernommen: {pfad_text(pfad_boards(k['pfad'])[1])} -> {de(b.san(m))}")
                Z.aufnehmen(k, m)
                datei.unlink(missing_ok=True)
        except Exception:
            traceback.print_exc()


# ------------------------------------------------------------- Server

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def antwort(self, code, text, typ="text/html; charset=utf-8"):
        daten = text.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", typ)
        self.send_header("Content-Length", str(len(daten)))
        self.end_headers()
        self.wfile.write(daten)

    def weiter(self, ziel="/"):
        self.send_response(303)
        self.send_header("Location", ziel)
        self.end_headers()

    def do_GET(self):
        try:
            u = urllib.parse.urlparse(self.path)
            if u.path == "/bewertung":
                q = urllib.parse.parse_qs(u.query)
                k = Z.kandidaten().get(q.get("k", [""])[0])
                if not k:
                    return self.antwort(200, json.dumps({"fertig": True, "werte": {}}), "application/json")
                b = pfad_boards(k["pfad"])[0][-1]
                bw = Z.bewerter
                werte = {u_: wert_text(w) for u_, w in bw.werte(b).get("zuege", {}).items()}
                return self.antwort(200, json.dumps({"fertig": bw.fertig(b), "fehler": bw.fehler,
                                                     "werte": werte}), "application/json")
            if u.path == "/stockfish_stand":
                with Z.bewerter.lock:
                    a = dict(Z.bewerter.alle, liste=None)
                return self.antwort(200, json.dumps(a), "application/json")
            if u.path == "/status":
                with Z.lock:
                    st = {"version": str(Z.version), "laeuft": Z.v_laeuft, "stand": Z.v_stand}
                st["anzahl"] = len(Z.kandidaten())
                return self.antwort(200, json.dumps(st), "application/json")
            if u.path != "/":
                return self.antwort(404, "nicht gefunden")
            q = urllib.parse.parse_qs(u.query)
            t0 = time.time()
            inhalt = seite(q.get("k", [None])[0], q.get("ec", [None])[0])
            if time.time() - t0 > 3:
                print(f"  Seite aufgebaut in {time.time() - t0:.1f} s.")
            self.antwort(200, inhalt)
        except Exception:
            self.antwort(500, "<pre>" + esc(traceback.format_exc()) + "</pre>")

    def do_POST(self):
        try:
            laenge = int(self.headers.get("Content-Length", 0))
            roh = urllib.parse.parse_qs(self.rfile.read(laenge).decode("utf-8"))
            form = {k: v[0] for k, v in roh.items()}
            pfad = urllib.parse.urlparse(self.path).path
            if pfad == "/waehlen":
                k = Z.kandidaten().get(form.get("k"))
                if not k:
                    return self.weiter()
                boards, _ = pfad_boards(k["pfad"])
                m = zug_lesen(boards[-1], form.get("zug", ""))
                if not m:
                    return self.antwort(400, f"<p>„{esc(form.get('zug', ''))}“ ist hier kein legaler Zug. "
                                             f"<a href='/?k={k['id']}'>Zurück</a></p>")
                Z.aufnehmen(k, m)
            elif pfad == "/encroissant":
                k = Z.kandidaten().get(form.get("k"))
                if not k:
                    return self.weiter()
                fehler = ec_oeffnen(k)
                ziel = f"/?k={k['id']}&ec=" + ("ok" if not fehler else urllib.parse.quote(fehler))
                return self.weiter(ziel)
            elif pfad == "/stockfish_alle":
                Z.bewerter.alle_starten()
            elif pfad == "/stockfish_stopp":
                Z.bewerter.alle_stoppen()
            elif pfad == "/ueberspringen":
                k = Z.kandidaten().get(form.get("k"))
                if k:
                    with Z.lock:
                        Z.rep["uebersprungen"][k["farbe"]].append(k["epd"])
                        Z.speichern()
                    Z.neu_berechnen()
            elif pfad == "/rueckgaengig":
                i = int(form.get("i", -1))
                with Z.lock:
                    if 0 <= i < len(Z.rep["entscheidungen"]):
                        e = Z.rep["entscheidungen"].pop(i)
                        Z.speichern()
                        ziel = "/?k=" + kid(e["farbe"], e["epd"])
                    else:
                        ziel = "/"
                Z.neu_berechnen()
                return self.weiter(ziel)
            elif pfad == "/uebersprungene":
                with Z.lock:
                    Z.rep["uebersprungen"] = {"white": [], "black": []}
                    Z.speichern()
                Z.neu_berechnen()
            elif pfad in ("/datei", "/datei_dialog", "/datei_weg"):
                farbe = form.get("farbe")
                if farbe not in FARBEN:
                    return self.weiter()
                liste = pgn_liste(farbe)
                if pfad == "/datei_dialog":
                    neu, fehler = datei_dialog(farbe, liste[-1] if liste else "")
                    if fehler:
                        return self.antwort(200, f"<p>{esc(fehler)}</p><p><a href='/'>Zurück</a></p>")
                    if neu is None:
                        return self.weiter()            # abgebrochen
                else:
                    neu = form.get("pfad", "").strip().strip('"')
                if not neu:
                    return self.weiter()
                with Z.lock:
                    norm = os.path.normcase(neu)
                    liste[:] = [x for x in liste if os.path.normcase(x) != norm]
                    if pfad != "/datei_weg":
                        liste.append(neu)
                    repertoire_einlesen(farbe)
                    Z.speichern()
                Z.neu_berechnen()
            elif pfad == "/farbe_tauschen":
                ziel = form.get("tauschen", "")
                ec, _ = en_croissant_repertoires()
                alt = next((f for p_, f, _ in (ec or []) if p_ == ziel), None)
                if alt:
                    neu_f = "black" if alt == "white" else "white"
                    with Z.lock:
                        Z.rep["einstellungen"].setdefault("farbe_von_hand", {})[ziel] = neu_f
                        norm = os.path.normcase(ziel)
                        if any(os.path.normcase(x) == norm for x in pgn_liste(alt)):
                            Z.rep["einstellungen"]["pgn"][alt] = [x for x in pgn_liste(alt)
                                                                  if os.path.normcase(x) != norm]
                            pgn_liste(neu_f).append(ziel)
                        for f in FARBEN:
                            repertoire_einlesen(f)
                        Z.speichern()
                    Z.neu_berechnen()
            elif pfad == "/dateien_ec":
                ec, _ = en_croissant_repertoires(neu=True)
                if ec is not None:
                    ec_pfade = {os.path.normcase(p) for p, _, _ in ec}
                    with Z.lock:
                        for f in FARBEN:
                            extra = [x for x in pgn_liste(f) if os.path.normcase(x) not in ec_pfade]
                            gewaehlt = [p for p, ff, _ in ec if ff == f and p in roh.get(f"pfad_{f}", [])]
                            Z.rep["einstellungen"]["pgn"][f] = gewaehlt + extra
                            repertoire_einlesen(f)
                        Z.speichern()
                    Z.neu_berechnen()
            elif pfad == "/filter":
                with Z.lock:
                    alt = Z.rep["einstellungen"]["stat"]
                    neu = {
                        "db": "masters" if form.get("db") == "masters" else "lichess",
                        "tempo": [w for w, _ in TEMPI if w in roh.get("tempo", [])] or alt["tempo"],
                        "elo": [e for e in ELOS if e in roh.get("elo", [])] or alt["elo"],
                        "von": form.get("von", "")[:7], "bis": form.get("bis", "")[:7],
                    }
                    Z.rep["einstellungen"]["stat"] = neu
                    Z.speichern()
                Z.neu_berechnen()
            elif pfad == "/einstellungen":
                with Z.lock:
                    s = Z.rep["einstellungen"]
                    s["schwelle"] = max(1, int(form.get("schwelle", s["schwelle"])))
                    s["horizont"] = max(0, int(form.get("horizont", s["horizont"])))
                    Z.speichern()
                Z.neu_berechnen()
            self.weiter()
        except Exception:
            self.antwort(500, "<pre>" + esc(traceback.format_exc()) + "</pre>")


def main():
    print("Repertoire-Builder\n================")
    partien_herunterladen()
    Z.partien = partien_einlesen()
    print(f"{len(Z.partien)} Partien eingelesen.")
    print("Lese vorhandenes Repertoire ...")
    for farbe in FARBEN:
        repertoire_einlesen(farbe)
    Z.eroeffnungen = eroeffnungen_laden()
    Z.neu_berechnen()
    if LICHESS_TOKEN:
        print("Vorausschau läuft im Hintergrund (Fortschritt im Browser).")
    else:
        print("Hinweis: Ohne LICHESS_TOKEN keine Vorausschau und keine Zugstatistik.")
    threading.Thread(target=ec_beobachten, daemon=True).start()
    Z.bewerter = Bewerter()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    url = f"http://127.0.0.1:{PORT}/"
    print(f"\nGeöffnet im Browser: {url}\nZum Beenden dieses Fenster schließen.")
    if "--kein-browser" not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        Z.explorer.speichern()


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        input("\nFehler – Enter zum Beenden ...")
