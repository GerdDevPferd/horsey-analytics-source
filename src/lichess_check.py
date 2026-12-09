#!/usr/bin/env python3
"""
Partien-Check: Bin ich in meinen Partien vom Repertoire abgewichen?

Pflegt EINEN fortlaufenden Bericht (HTML), in dem alle bisher geprüften
Partien stehen – neueste oben. Bei jedem Lauf werden nur die Partien
heruntergeladen und geprüft, die seit dem letzten Lauf neu dazugekommen sind.

Wenn du dein Repertoire ergänzt hast, kannst du alle (oder die letzten X Tage)
bereits gespeicherten Partien noch einmal gegen das aktuelle Repertoire prüfen.
Partien, deren Ergebnis sich dadurch ändert, werden markiert.

Pro Partie:
  ✗ ABWEICHUNG  – du warst im Repertoire und hast einen anderen Zug gespielt
  ? LÜCKE       – der Gegner hat einen Zug gespielt, den dein Repertoire nicht behandelt
  ✓ OK          – du bist bis zum Ende deiner Vorbereitung im Repertoire geblieben

Benutzung:
  Doppelklick                 -> fragt: schnell oder vollständig (und ob alte Partien neu geprüft werden)
  python lichess_check.py --schnell  -> nur neue Partien abgleichen, ohne Stockfish und neue Auswertung
  python lichess_check.py                 -> nur neue Partien
  python lichess_check.py --neu-pruefen   -> zusätzlich alle gespeicherten Partien neu prüfen
  python lichess_check.py --neu-pruefen --tage 30   -> nur die der letzten 30 Tage neu prüfen

Voraussetzung:  pip install chess
"""

# ============================ EINSTELLUNGEN ============================
BENUTZERNAME = ""
CHESSCOM_NAME = ""          # Chess.com-Name (leer = keine Chess.com-Partien), Nutzer 2026-12-08
# Repertoires werden direkt aus En Croissant gelesen: alle Dateien, die dort als
# "Repertoire" angelegt sind. Die Farbe erkennt das Skript automatisch.
# Leer = En-Croissant-Ordner automatisch finden (sonst Pfad eintragen, siehe
# En Croissant: Einstellungen > Verzeichnisse)
EN_CROISSANT_ORDNER = r""
# Woher die Repertoires kommen: "encroissant" (Dateien vom Typ „Repertoire“ im En-Croissant-Ordner)
# oder "ordner" (jede .pgn im Ordner EN_CROISSANT_ORDNER samt Unterordnern – ohne En Croissant)
REPERTOIRE_QUELLE = "ordner"
# Nur bestimmte Repertoire-Dateien verwenden (Namen ohne .pgn), leer = alle
NUR_DATEIEN = []
# Ordner für Bericht + gespeicherte Daten
AUSGABE_ORDNER = r""
ERSTER_LAUF_ANZAHL = 100    # beim allerersten Lauf: so viele der letzten Partien holen
TEMPO = "bullet,blitz,rapid,classical,correspondence"   # ultraBullet ginge auch
NUR_GEWERTET = False        # True = nur gewertete Partien
NEUERUNG_MIN = 5            # Ranking: Neuerungen, die mindestens so oft vorkamen
ENDE_MIN = 5                # Ranking: Gegnerzüge am Ende deines Repertoires, die so oft kamen
DIAGRAMME_ANZAHL = 5        # Brett-Diagramme fest nur für die neuesten so vielen Partien, die übrigen beim Hinscrollen
RANG_ALLE_AB = 2            # Ranglisten enthalten alles ab 2×; die Schwelle blendet nur aus (ändern ohne neuen Lauf)
# Partien ohne Lichess-Analyse lokal mit Stockfish bewerten (nur die drei Messpunkte)
LOKALE_ANALYSE = True
STOCKFISH = r""             # leer = automatisch suchen (En-Croissant-Engines-Ordner, PATH)
ANALYSE_ZEIT = 1.0          # Sekunden pro Stellung
THREADS = 2
# Genauigkeit nach dem Repertoire: die ersten so vielen Züge je Seite nach dem Verlassen des Repertoires
GENAU_ZUEGE = 5
# Werte aus weniger Partien gelten als unsicher (grau bzw. ausgeblendet, Einstellung im Programm)
UNSICHER_MIN = 10
GENAU_ZEIT = 1.0            # Sekunden für die eine zusätzliche Stellung je Partie (lokal)
GENAU_MAX_PARTIEN = None    # Nachanalyse je Lauf begrenzen (None = alles, Nutzer 2026-12-06)
# Reiter „Bewertung“: wird in allen vier Varianten erzeugt, das Programm zeigt die gewählte
BEW_EINHEIT = "gewinn"      # "gewinn" (Gewinnchance) oder "cp" (Bauern / Centipawns)
BEW_MASS = "mittel"         # "mittel" (Durchschnitt) oder "median"
# =======================================================================

import argparse
import glob
import html
import io
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path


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


try:
    import chess
    import chess.pgn
    import chess.svg
    import chess.engine
except ImportError:
    print("Die Bibliothek 'chess' fehlt. Installiere sie mit:\n    pip install chess")
    input("\nEnter zum Beenden ...")
    sys.exit(1)


# ----------------------------------------------------------------------
# Repertoire
# ----------------------------------------------------------------------
def lade_repertoire(pgn_pfad, rep=None):
    """Stellungsschlüssel -> Menge der Folgezüge (alle Kapitel, alle Varianten)."""
    rep = defaultdict(set) if rep is None else rep
    with open(pgn_pfad, encoding="utf-8-sig", errors="replace") as f:
        while True:
            spiel = chess.pgn.read_game(f)
            if spiel is None:
                break
            stapel = [(spiel, spiel.board())]
            while stapel:
                knoten, brett = stapel.pop()
                schl = brett.epd()
                rep[schl]
                for var in knoten.variations:
                    rep[schl].add(var.move)
                    neu = brett.copy(stack=False)
                    neu.push(var.move)
                    stapel.append((var, neu))
    return rep


# ----------------------------------------------------------------------
# En-Croissant-Repertoires automatisch finden
# ----------------------------------------------------------------------
def _ordner_aus_local_storage():
    """
    En Croissant merkt sich einen selbst gewählten Dokumente-Ordner im Local Storage
    seiner Oberfläche. Best effort: die Rohdateien nach 'document-dir' durchsuchen.
    """
    import re
    basis = os.environ.get("LOCALAPPDATA")
    if not basis:
        return None
    ls = Path(basis) / "org.encroissant.app" / "EBWebView" / "Default" / "Local Storage" / "leveldb"
    if not ls.is_dir():
        return None
    treffer = None
    for datei in sorted(ls.glob("*.*"), key=lambda p: p.stat().st_mtime):
        if datei.suffix.lower() not in (".log", ".ldb"):
            continue
        try:
            roh = datei.read_bytes()
        except OSError:
            continue
        for kodierung, schluessel in (("latin-1", b"document-dir"),
                                      ("utf-16-le", "document-dir".encode("utf-16-le"))):
            for m in re.finditer(re.escape(schluessel), roh):
                stueck = roh[m.end():m.end() + 1200]
                try:
                    text = stueck.decode(kodierung, errors="ignore")
                except Exception:
                    continue
                w = re.search(r'"((?:[A-Za-z]:|\\\\|/)(?:[^"\\]|\\.)*)"', text)
                if w:
                    try:
                        treffer = json.loads(f'"{w.group(1)}"')
                    except ValueError:
                        pass
    if treffer and Path(treffer).is_dir():
        return Path(treffer)
    return None


def _dokumente_ordner():
    if sys.platform == "win32":
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                                r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders") as k:
                return Path(os.path.expandvars(winreg.QueryValueEx(k, "Personal")[0]))
        except OSError:
            pass
    return Path.home() / "Documents"


def frueherer_ec_ordner():
    """Nur für die einmalige Umstellung: der Dokumente-Ordner von En Croissant, falls vorhanden."""
    for kandidat in (_ordner_aus_local_storage(), _dokumente_ordner() / "EnCroissant",
                     Path.home() / "EnCroissant"):
        if kandidat and kandidat.is_dir():
            return kandidat
    return None


def en_croissant_ordner(angabe=""):
    """Ordner mit den Repertoire-Dateien (Einstellung „Repertoire-Ordner“; der Name ist historisch)."""
    if angabe:
        return Path(angabe)
    raise SystemExit("Noch kein Repertoire-Ordner gewählt – bitte unter Einstellungen › Allgemein eintragen.")


def rate_farbe(pgn):
    """
    Ohne Orientation-Tag: Farbe aus der Struktur raten. Im Repertoire verzweigt
    meist die GEGNERSEITE (mehrere Antworten), die eigene Seite hat einen Zug.
    """
    name = pgn.stem.lower()
    if any(w in name for w in ("schwarz", "black")):
        return chess.BLACK
    if any(w in name for w in ("weiß", "weiss", "white")):
        return chess.WHITE
    verzweigt = {chess.WHITE: 0, chess.BLACK: 0}
    with open(pgn, encoding="utf-8-sig", errors="replace") as f:
        while True:
            spiel = chess.pgn.read_game(f)
            if spiel is None:
                break
            stapel = [spiel]
            while stapel:
                knoten = stapel.pop()
                if len(knoten.variations) > 1:
                    verzweigt[knoten.board().turn] += len(knoten.variations) - 1
                stapel.extend(knoten.variations)
    return chess.WHITE if verzweigt[chess.BLACK] >= verzweigt[chess.WHITE] else chess.BLACK


def finde_repertoires(ordner, nur_dateien=()):
    """
    Alle Dateien, die En Croissant als 'Repertoire' kennt (.pgn mit .info-Datei
    vom Typ repertoire). Farbe aus dem PGN-Tag 'Orientation'.
    Rückgabe: Liste von (Pfad, chess.WHITE/BLACK, Name)
    """
    gefunden = []
    for pgn in sorted(Path(ordner).rglob("*.pgn")):
        # jede PGN im Repertoire-Ordner zählt – außer den Dateien des Repertoire-Builders, den Kopien
        # „(without rare)“/„(ohne seltene)“ und Dateien, die laut .info keine Repertoires sind (z. B. Partiensammlungen)
        if pgn.stem.startswith("Repertoire-Builder ") or pgn.stem.endswith((" (without rare)", " (ohne seltene)")):
            continue
        info = pgn.with_suffix(".info")
        if info.is_file():
            try:
                if json.loads(info.read_text(encoding="utf-8")).get("type", "repertoire") != "repertoire":
                    continue
            except (OSError, ValueError):
                pass
        name = pgn.stem
        if nur_dateien and name not in nur_dateien:
            continue
        with open(pgn, encoding="utf-8-sig", errors="replace") as f:
            kopf = chess.pgn.read_headers(f)
        if kopf and "Orientation" in kopf:
            farbe = chess.BLACK if kopf["Orientation"].lower() == "black" else chess.WHITE
        else:
            farbe = rate_farbe(pgn)
            print(f"Hinweis: '{name}' hat keine gespeicherte Farbe, geraten: "
                  f"{'Weiß' if farbe == chess.WHITE else 'Schwarz'}")
        gefunden.append((pgn, farbe, name))
    return gefunden



def diagnose_stellung(ec_ordner, zugfolge):
    """Sucht eine Stellung in ALLEN PGN-Dateien des En-Croissant-Ordners und zeigt,
    ob und wie das Skript die jeweilige Datei als Repertoire verwendet."""
    import re
    brett = chess.Board()
    sans = [t for t in re.split(r"\s+", zugfolge.strip()) if t and not re.fullmatch(r"\d+\.+", t)]
    try:
        for san in sans:
            brett.push_san(re.sub(r"^\d+\.+", "", san))
    except ValueError as e:
        raise SystemExit(f"Zugfolge nicht lesbar: {e}")
    ziel = brett.epd()
    print(f"\nSuche Stellung nach: {zugfolge}   ({'Weiß' if brett.turn else 'Schwarz'} am Zug)")
    print(f"En-Croissant-Ordner: {ec_ordner}\n")
    verwendet = {p: (f, n) for p, f, n in finde_repertoires(ec_ordner)}
    treffer = 0
    for pgn in sorted(Path(ec_ordner).rglob("*.pgn")):
        try:
            typ = json.loads(pgn.with_suffix(".info").read_text(encoding="utf-8")).get("type", "?")
        except (OSError, ValueError):
            typ = "keine .info-Datei"
        rep = lade_repertoire(pgn)
        if ziel not in rep:
            continue
        treffer += 1
        folge = ", ".join(sorted(chess.Board(ziel).san(m) for m in rep[ziel])) or "– (Linie endet)"
        if pgn in verwendet:
            f, _ = verwendet[pgn]
            status = f"wird verwendet als {'WEISS' if f == chess.WHITE else 'SCHWARZ'}-Repertoire"
        else:
            status = f"wird NICHT verwendet (Typ in En Croissant: {typ})"
        print(f"  {pgn.relative_to(ec_ordner)}\n     -> {status}\n     -> Fortsetzung dort: {folge}")
    if not treffer:
        print("  In keiner PGN-Datei im En-Croissant-Ordner gefunden.")
    print("\nRepertoires, die das Skript verwendet:")
    for p, (f, n) in verwendet.items():
        print(f"  {'Weiß   ' if f == chess.WHITE else 'Schwarz'}  {p.relative_to(ec_ordner)}")


# ----------------------------------------------------------------------
# Lichess
# ----------------------------------------------------------------------
def lade_lichess(user, seit_ms, anzahl, tempo, nur_gewertet, bis_ms=None):
    params = {"moves": "true", "tags": "true", "clocks": "false",
              "evals": "true", "opening": "true"}
    if seit_ms:
        params["since"] = seit_ms
    else:
        params["max"] = anzahl
    if bis_ms:
        params["until"] = bis_ms
    if tempo:
        params["perfType"] = tempo
    if nur_gewertet:
        params["rated"] = "true"

    url = (f"https://lichess.org/api/games/user/{urllib.parse.quote(user)}?"
           + urllib.parse.urlencode(params))
    req = urllib.request.Request(url, headers={
        "Accept": "application/x-chess-pgn",
        "User-Agent": "repertoire-lichess-check/2.0",
    })
    if seit_ms and bis_ms:
        print(f"Lade ältere Partien von {user} vom {datetime.fromtimestamp(seit_ms / 1000):%d.%m.%Y} "
              f"bis {datetime.fromtimestamp(bis_ms / 1000):%d.%m.%Y} nach ...")
    elif seit_ms:
        seit = datetime.fromtimestamp(seit_ms / 1000)
        print(f"Lade neue Partien von {user} seit {seit:%d.%m.%Y %H:%M} ...")
    else:
        print(f"Erster Lauf: lade die letzten {anzahl} Partien von {user} ...")
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise SystemExit(f"Lichess-Benutzer '{user}' nicht gefunden.")
        if e.code == 429:
            raise SystemExit("Lichess sagt: zu viele Anfragen. Bitte eine Minute warten.")
        raise SystemExit(f"Fehler von Lichess: HTTP {e.code}")
    except urllib.error.URLError as e:
        raise SystemExit(f"Keine Verbindung zu Lichess: {e.reason}")



CC_KLASSEN = {"bullet": "Bullet", "blitz": "Blitz", "rapid": "Rapid", "daily": "Correspondence"}


def _cc_get(url):
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "repertoire-tools/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode("utf-8", errors="replace"))


def lade_chesscom(user, seit_ms, anzahl, tempo):
    """Partien von Chess.com (öffentliche API, Monatsarchive) als PGN-Text im Lichess-Stil: Event „Rated Blitz game“,
    Site = Link der Partie. seit_ms = 0: die letzten <anzahl> Partien."""
    erlaubt = {k for k, n in CC_KLASSEN.items() if n.lower() in (tempo or "").lower()} if tempo else set(CC_KLASSEN)
    try:
        archive = _cc_get(f"https://api.chess.com/pub/player/{urllib.parse.quote(user.lower())}/games/archives").get("archives", [])
    except urllib.error.HTTPError as e:
        if e.code == 404:
            print(f"Chess.com-Benutzer '{user}' nicht gefunden.")
            return ""
        print(f"Chess.com antwortet mit Fehler {e.code} – beim nächsten Lauf wieder.")
        return ""
    except Exception as e:
        print(f"Keine Verbindung zu Chess.com ({e}) – beim nächsten Lauf wieder.")
        return ""
    if seit_ms:
        seit = datetime.fromtimestamp(seit_ms / 1000, timezone.utc)
        print(f"Lade neue Chess.com-Partien von {user} seit {seit.astimezone():%d.%m.%Y %H:%M} ...")
        archive = [a for a in archive if tuple(map(int, a.rstrip("/").split("/")[-2:])) >= (seit.year, seit.month)]
    else:
        print(f"Erster Lauf: lade die letzten {anzahl} Chess.com-Partien von {user} ...")
    spiele = []
    for url in reversed(archive):
        try:
            teil = _cc_get(url).get("games", [])
        except Exception as e:
            print(f"  Chess.com-Archiv nicht geladen ({e}) – beim nächsten Lauf wieder.")
            break
        teil = [g for g in teil if g.get("rules", "chess") == "chess" and g.get("time_class") in erlaubt and g.get("pgn")
                and (not seit_ms or (g.get("end_time") or 0) * 1000 > seit_ms)]
        spiele = teil + spiele
        if not seit_ms and len(spiele) >= anzahl:
            spiele = sorted(spiele, key=lambda g: g.get("end_time") or 0)[-anzahl:]
            break
        time.sleep(0.5)
    texte = []
    for g in sorted(spiele, key=lambda g: g.get("end_time") or 0):
        try:
            spiel = chess.pgn.read_game(io.StringIO(g["pgn"]))
        except Exception:
            continue
        if spiel is None or "FEN" in spiel.headers:
            continue
        h = spiel.headers
        h["Event"] = f"{'Rated' if g.get('rated') else 'Casual'} {CC_KLASSEN[g['time_class']]} game"
        h["Site"] = g.get("url") or h.get("Link", "")
        h["Platform"] = "chess.com"
        texte.append(spiel.accept(chess.pgn.StringExporter(headers=True, variations=False, comments=False)))
    print(f"  {len(texte)} Chess.com-Partien geladen.")
    return "\n\n".join(texte)


BEWERTUNG_NACH_ZUG = 10     # Messpunkt "nach Zug 10": nach dem 10. Zug von Schwarz (Halbzug 20)
BEWERTUNG_KAPPE = 1000      # Centipawns; Matt und Ausreißer werden auf ±10 Bauern gekappt
MESSPUNKTE = [("rep", "Ende deines Repertoires"), ("z10", f"Nach Zug {BEWERTUNG_NACH_ZUG}"),
              ("li", "Ende der Eröffnung (Lichess)")]


def lade_bewertungen(daten, alle_nochmal=False):
    """
    Lädt für gespeicherte Partien die Lichess-Analyse nach (JSON, bis 300 Partien pro
    Anfrage): komplette Bewertungskurve + wo laut Lichess das Mittelspiel beginnt.
    Partien ohne Analyse werden mit evals=None markiert (mit alle_nochmal erneut versucht).
    """
    offen = [pid for pid, e in daten["partien"].items()
             if e.get("link", "").startswith("https://lichess.org/")
             and ("evals" not in e or (alle_nochmal and e["evals"] is None))]
    if not offen:
        return 0
    print(f"Lade Stockfish-Bewertungen für {len(offen)} Partien von Lichess ...")
    gefunden = 0
    for i in range(0, len(offen), 300):
        teil = offen[i:i + 300]
        url = ("https://lichess.org/api/games/export/_ids?"
               + urllib.parse.urlencode({"moves": "false", "tags": "false", "evals": "true",
                                         "division": "true", "clocks": "false", "opening": "false"}))
        req = urllib.request.Request(url, data=",".join(teil).encode(), method="POST", headers={
            "Accept": "application/x-ndjson", "Content-Type": "text/plain",
            "User-Agent": "repertoire-lichess-check/2.0"})
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                text = r.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as err:
            print(f"  Lichess-Fehler HTTP {err.code} – Rest beim nächsten Lauf.")
            break
        except urllib.error.URLError as err:
            print(f"  Keine Verbindung ({err.reason}) – Rest beim nächsten Lauf.")
            break
        for zeile in text.splitlines():
            try:
                j = json.loads(zeile)
            except ValueError:
                continue
            e = daten["partien"].get(j.get("id"))
            if e is None:
                continue
            analyse = j.get("analysis")
            if analyse:
                kurve = []
                for a in analyse:
                    if "eval" in a:
                        kurve.append(max(-BEWERTUNG_KAPPE, min(BEWERTUNG_KAPPE, a["eval"])))
                    elif "mate" in a:
                        kurve.append(BEWERTUNG_KAPPE if a["mate"] > 0 else -BEWERTUNG_KAPPE)
                    else:
                        kurve.append(None)
                e["evals"] = kurve
                gefunden += 1
            else:
                e["evals"] = None
            e["mittelspiel_ply"] = (j.get("division") or {}).get("middle")
        for pid in teil:  # Partien, die Lichess nicht geliefert hat, nicht endlos neu anfragen
            daten["partien"][pid].setdefault("evals", None)
        print(f"  {min(i + 300, len(offen))}/{len(offen)} ...")
    print(f"  {gefunden} davon sind auf Lichess analysiert.")
    return gefunden


def messpunkt_ply(e, messpunkt):
    if messpunkt == "rep":
        return e["ergebnis_check"].get("halbzuege", 0)
    if messpunkt == "z10":
        return 2 * BEWERTUNG_NACH_ZUG
    return e.get("mittelspiel_ply") or 0


def bewertung(e, messpunkt, quelle=False):
    """Bewertung in Bauern aus DEINER Sicht am Messpunkt, oder None.
    Lichess-Analyse hat Vorrang, sonst die lokale Stockfish-Bewertung.
    Mit quelle=True: (wert, "lichess"/"lokal")."""
    ply = messpunkt_ply(e, messpunkt)
    cp, herkunft = None, None
    kurve = e.get("evals")
    if ply > 0 and kurve and ply <= len(kurve) and kurve[ply - 1] is not None:
        cp, herkunft = kurve[ply - 1], "lichess"
    elif ply > 0 and str(ply) in (e.get("evals_lokal") or {}):
        cp, herkunft = e["evals_lokal"][str(ply)], "lokal"
    if cp is None:
        return (None, None) if quelle else None
    wert_ = (cp if e["farbe"] == "Weiß" else -cp) / 100
    return (wert_, herkunft) if quelle else wert_


def finde_stockfish(angabe):
    if angabe:
        if Path(angabe).is_file():
            return angabe
        raise SystemExit(f"Stockfish nicht gefunden: {angabe}")
    kandidaten = []
    appdata = os.environ.get("APPDATA")
    if appdata:
        kandidaten += glob.glob(os.path.join(appdata, "org.encroissant.app", "engines", "**",
                                             "stockfish*.exe"), recursive=True)
    lokal = os.environ.get("LOCALAPPDATA")
    if lokal:   # vom Programm heruntergeladen (Einstellungen › Stockfish herunterladen)
        for _o in ("RepertoireTools", "SchachWerkzeuge"):
            kandidaten += glob.glob(os.path.join(lokal, _o, "stockfish", "**", "stockfish*.exe"), recursive=True)
    for name in ("stockfish", "stockfish.exe"):
        pfad = shutil.which(name)
        if pfad:
            kandidaten.append(pfad)
    if not kandidaten:
        return None
    return max(kandidaten, key=lambda p: os.path.getmtime(p))


def lokale_analyse(daten, speichern, genau=False, nur_lauf=None, grenze=None):
    """Bewertet bei Partien ohne Lichess-Analyse mit Stockfish:
    genau=False: die drei Messpunkte (vor dem Bericht);
    genau=True:  die Züge nach dem Repertoire-Ende für „Genauigkeit nach dem Repertoire“ – Nachanalyse in
                 nach dem Bericht, neueste zuerst (ohne Obergrenze, abbrechbar).
    nur_lauf: nur Partien, die in diesem Lauf neu dazukamen (vor dem Bericht); grenze: höchstens so viele Partien.
    Speichert regelmäßig, Abbruch mit Strg+C jederzeit möglich."""
    aufgaben = []
    mess_offen = 0
    genau_kandidaten, genau_offen, schnell = 0, 0, set()
    for e in sorted(daten["partien"].values(), key=lambda x: x.get("zeit_ms", 0), reverse=True):
        if e.get("evals") or e["ergebnis_check"]["status"] not in ("abweichung", "luecke", "ok"):
            continue
        if nur_lauf is not None and e.get("neu_in_lauf") != nur_lauf:
            continue
        n_zuege = e.get("n_halbzuege")
        if n_zuege is None:
            spiel = chess.pgn.read_game(io.StringIO(e["pgn"]))
            n_zuege = e["n_halbzuege"] = sum(1 for _ in spiel.mainline_moves())
        vorhanden = e.get("evals_lokal") or {}
        mess = {messpunkt_ply(e, mp) for mp, _ in MESSPUNKTE}
        if genau == "beide":
            # Nachanalyse nach dem Bericht: Messpunkte und Stellung „N Züge nach dem Repertoire“ in EINEM Durchgang
            plies = {p for p in mess if 0 < p <= n_zuege and str(p) not in vorhanden}
            if GENAU_ZUEGE:
                ende = genau_end_ply(e)
                kurve = e.get("evals")
                if (ende > messpunkt_ply(e, "rep") and str(ende) not in vorhanden and ende not in mess
                        and not (kurve and ende <= len(kurve) and kurve[ende - 1] is not None)):
                    plies.add(ende)
                    schnell.add((id(e), ende))
            if not plies:
                continue
            mess_offen += 1
            if grenze is not None and mess_offen > grenze:
                continue
        elif not genau:
            plies = mess
            if not any(0 < p <= n_zuege and str(p) not in vorhanden for p in mess):
                continue
            mess_offen += 1
            if grenze is not None and mess_offen > grenze:
                continue
        else:
            if not GENAU_ZUEGE:
                continue
            ende = genau_end_ply(e)
            kurve = e.get("evals")
            extra = {ende} if (ende > messpunkt_ply(e, "rep") and str(ende) not in vorhanden and ende not in mess
                               and not (kurve and ende <= len(kurve) and kurve[ende - 1] is not None)) else set()
            if not extra:
                continue
            genau_offen += 1
            if grenze is not None and genau_kandidaten >= grenze:
                continue
            genau_kandidaten += 1
            plies = extra
            schnell.update((id(e), p) for p in extra)
        plies = sorted(p for p in plies if 0 < p <= n_zuege and str(p) not in vorhanden)
        if plies:
            aufgaben.append((e, plies))
    if not aufgaben:
        return 0
    sf = finde_stockfish(STOCKFISH)
    if not sf:
        if genau:
            return 0
        print("Hinweis: Kein Stockfish gefunden – Partien ohne Lichess-Analyse bleiben ohne Bewertung. "
              "Stockfish unter Einstellungen herunterladen oder STOCKFISH oben eintragen.")
        return 0
    stellungen = sum(len(p) for _, p in aufgaben)
    dauer_s = sum((min(ANALYSE_ZEIT, GENAU_ZEIT) if (id(e), p) in schnell else ANALYSE_ZEIT)
                  for e, ps in aufgaben for p in ps)
    if genau == "beide":
        print(f"Nachanalyse mit Stockfish (Messpunkte und „{GENAU_ZUEGE} Züge nach dem Repertoire“): {len(aufgaben)} von {mess_offen} offenen Partien "
              f"in diesem Lauf ({stellungen} Stellungen, ca. {max(1, round(dauer_s / 60))} min). "
              + (f"Die übrigen {mess_offen - len(aufgaben)} folgen bei den nächsten Läufen. " if mess_offen > len(aufgaben) else "")
              + "Der Bericht ist schon fertig; Abbrechen schadet nicht – der Rest kommt beim nächsten Lauf dran.")
    elif genau:
        print(f"Nachanalyse „Bewertung {GENAU_ZUEGE} Züge nach dem Repertoire“ (1 Stellung je Partie): {len(aufgaben)} von {genau_offen} offenen Partien "
              f"in diesem Lauf ({stellungen} Stellungen, ca. {max(1, round(dauer_s / 60))} min). "
              + (f"Die übrigen {genau_offen - len(aufgaben)} folgen bei den nächsten Läufen. " if genau_offen > len(aufgaben) else "")
              + "Der Bericht ist schon fertig; Abbrechen schadet nicht – der Rest kommt beim nächsten Lauf dran.")
    elif nur_lauf is None:
        print(f"Nachanalyse der Messpunkte (Bewertung aus der Eröffnung): {len(aufgaben)} von {mess_offen} offenen "
              f"Partien in diesem Lauf ({stellungen} Stellungen, ca. {max(1, round(dauer_s / 60))} min). "
              + (f"Die übrigen {mess_offen - len(aufgaben)} folgen bei den nächsten Läufen. " if mess_offen > len(aufgaben) else "")
              + "Der Bericht ist schon fertig; Abbrechen schadet nicht – der Rest kommt beim nächsten Lauf dran.")
    else:
        print(f"Stockfish bewertet die neuen Partien: {stellungen} Stellungen aus {len(aufgaben)} Partien "
              f"(ca. {max(1, round(dauer_s / 60))} min) ...")
    engine = chess.engine.SimpleEngine.popen_uci(sf)
    try:
        engine.configure({"Threads": THREADS})
    except chess.engine.EngineError:
        pass
    fertig = 0
    rest_s = dauer_s
    try:
        for nr, (e, plies) in enumerate(aufgaben, 1):
            spiel = chess.pgn.read_game(io.StringIO(e["pgn"]))
            brett = spiel.board()
            lokal = e.setdefault("evals_lokal", {})
            for ply, zug in enumerate(spiel.mainline_moves(), 1):
                brett.push(zug)
                if ply in plies:
                    if brett.is_checkmate():
                        cp = -BEWERTUNG_KAPPE if brett.turn == chess.WHITE else BEWERTUNG_KAPPE
                    elif brett.is_game_over():
                        cp = 0
                    else:
                        zeit = min(ANALYSE_ZEIT, GENAU_ZEIT) if (id(e), ply) in schnell else ANALYSE_ZEIT
                        info = engine.analyse(brett, chess.engine.Limit(time=zeit))
                        cp = info["score"].white().score(mate_score=100000)
                    lokal[str(ply)] = max(-BEWERTUNG_KAPPE, min(BEWERTUNG_KAPPE, cp))
                if ply >= plies[-1]:
                    break
            fertig += 1
            rest_s = sum((min(ANALYSE_ZEIT, GENAU_ZEIT) if (id(e2), p2) in schnell else ANALYSE_ZEIT)
                         for e2, ps2 in aufgaben[nr:] for p2 in ps2) if nr % 10 == 0 or nr == len(aufgaben) else rest_s
            print(f"\r  {nr}/{len(aufgaben)} Partien · noch ca. {max(0, round(rest_s / 60))} min   ", end="", flush=True)
            if nr % 20 == 0:
                speichern()
    except KeyboardInterrupt:
        print("\n  Abgebrochen – der Rest kommt beim nächsten Lauf dran.")
    finally:
        engine.quit()
        speichern()
    print()
    return fertig

def partie_zeit_ms(h):
    """Startzeit der Partie (UTC) in Millisekunden aus den PGN-Headern."""
    try:
        d = datetime.strptime(f"{h.get('UTCDate')} {h.get('UTCTime', '00:00:00')}",
                              "%Y.%m.%d %H:%M:%S").replace(tzinfo=timezone.utc)
        return int(d.timestamp() * 1000)
    except (ValueError, TypeError):
        return 0


def partie_id(h):
    site = h.get("Site", "")
    if "lichess.org/" in site:
        return site.rstrip("/").rsplit("/", 1)[-1]
    if "chess.com/" in site:
        return "cc-" + site.rstrip("/").rsplit("/", 1)[-1]
    return h.get("GameId") or f"{h.get('UTCDate','')}-{h.get('White','')}-{h.get('Black','')}"


# ----------------------------------------------------------------------
# Prüfung
# ----------------------------------------------------------------------
def zugnr(brett):
    return f"{brett.fullmove_number}." if brett.turn == chess.WHITE else f"{brett.fullmove_number}..."


def pruefe_partie(spiel, eigene_farbe, rep):
    brett = spiel.board()
    if brett.epd() not in rep:
        return {"status": "nicht_im_rep", "halbzuege": 0, "verlauf": ""}

    gespielte = []
    for zug in spiel.mainline_moves():
        schl = brett.epd()
        erlaubt = rep.get(schl)
        if not erlaubt:
            return {"status": "ok", "halbzuege": len(gespielte),
                    "verlauf": " ".join(gespielte), "hinweis": "bis zum Ende deiner Vorbereitung"}
        if zug in erlaubt:
            san = brett.san(zug)
            gespielte.append(f"{brett.fullmove_number}.{san}" if brett.turn == chess.WHITE else san)
            brett.push(zug)
            continue
        return {
            "status": "abweichung" if brett.turn == eigene_farbe else "luecke",
            "halbzuege": len(gespielte),
            "verlauf": " ".join(gespielte),
            "zugnr": zugnr(brett),
            "gespielt": brett.san(zug),
            "erwartet": sorted(brett.san(m) for m in erlaubt),
            "fen": schl,
        }
    return {"status": "ok", "halbzuege": len(gespielte),
            "verlauf": " ".join(gespielte), "hinweis": "Partie endete im Repertoire"}


def stellen_link(link, farbe_weiss, halbzuege):
    if not link.startswith("https://lichess.org/"):
        return link
    basis = link.rstrip("/") + ("" if farbe_weiss else "/black")
    return f"{basis}#{halbzuege}"


PRUEF_VERSION = "1"     # erhöhen, wenn sich pruefe_partie ändert: dann werden alle Partien einmal neu geprüft


def pruefe_eintrag(eintrag, repertoires):
    """Prüft einen gespeicherten Partie-Eintrag (mit PGN) gegen das Repertoire."""
    farbe = chess.WHITE if eintrag["farbe"] == "Weiß" else chess.BLACK
    spiel = chess.pgn.read_game(io.StringIO(eintrag["pgn"]))
    erg = pruefe_partie(spiel, farbe, repertoires[farbe])
    erg["link_stelle"] = stellen_link(eintrag["link"], farbe == chess.WHITE, erg["halbzuege"])
    erg["geprueft_am"] = datetime.now().strftime("%d.%m.%Y")
    return erg


# ----------------------------------------------------------------------
# Speicher
# ----------------------------------------------------------------------
def lade_daten(pfad):
    if pfad.is_file():
        try:
            return json.loads(pfad.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            sicherung = pfad.with_suffix(".defekt.json")
            pfad.replace(sicherung)
            print(f"Datendatei war beschädigt und wurde nach {sicherung.name} verschoben.")
    return {"letzte_partie_ms": 0, "partien": {}}


def speichere_daten(pfad, daten):
    tmp = pfad.with_suffix(".tmp")
    tmp.write_text(json.dumps(daten, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(pfad)


# ----------------------------------------------------------------------
# HTML
# ----------------------------------------------------------------------
def stellung_svg(eintrag, check, groesse=280):
    """
    Diagramm wie auf Lichess:
      Abweichung: Stellung VOR deinem Zug, roter Pfeil = gespielt, grüne Pfeile = Repertoire
      Lücke:      Stellung NACH dem neuen Gegnerzug, gelbe Felder = dieser Zug
      OK:         Stellung nach dem letzten Repertoire-Zug, gelbe Felder = dieser Zug
    """
    try:
        spiel = chess.pgn.read_game(io.StringIO(eintrag["pgn"]))
        brett = spiel.board()
        zuege = list(spiel.mainline_moves())
        n = check["halbzuege"]
        status = check["status"]
        farbe = chess.WHITE if eintrag["farbe"] == "Weiß" else chess.BLACK
        gelb = {"square light lastmove": "#cdd26a", "square dark lastmove": "#aaa23a"}

        if status == "abweichung":
            for zug in zuege[:n]:
                brett.push(zug)
            gespielt = zuege[n]
            pfeile = [chess.svg.Arrow(m.from_square, m.to_square, color="#15781Bcc")
                      for m in (brett.parse_san(san) for san in check["erwartet"])]
            pfeile.append(chess.svg.Arrow(gespielt.from_square, gespielt.to_square,
                                          color="#c62828cc"))
            return chess.svg.board(brett, orientation=farbe, arrows=pfeile,
                                   size=groesse, coordinates=False)

        if status == "luecke":
            bis = n + 1          # inklusive des neuen Gegnerzugs
        elif status == "ok":
            bis = n              # letzter Repertoire-Zug
        else:
            return ""
        for zug in zuege[:bis]:
            brett.push(zug)
        letzter = zuege[bis - 1] if bis > 0 else None
        return chess.svg.board(brett, orientation=farbe, lastmove=letzter, size=groesse,
                               coordinates=False, colors=gelb)
    except Exception:
        return ""



# ----------------------------------------------------------------------
# Auswertung (Statistik)
# ----------------------------------------------------------------------
MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"]


def eigenes_ergebnis(e):
    """'S', 'R' oder 'N' aus deiner Sicht, None bei laufender/unbekannter Partie."""
    erg = e.get("ergebnis", "*")
    if erg == "1/2-1/2":
        return "R"
    if erg in ("1-0", "0-1"):
        weiss_gewinnt = erg == "1-0"
        return "S" if weiss_gewinnt == (e["farbe"] == "Weiß") else "N"
    return None


def balken_svg(werte, max_wert, farben, format_wert, breite=640, hoehe=180, y_titel=""):
    """Einfaches Säulendiagramm. werte = [(beschriftung, wert, tooltip)]."""
    if not werte:
        return ""
    links, unten, oben = 40, 28, 14
    plot_h = hoehe - unten - oben
    slot = (breite - links - 8) / len(werte)
    b = min(36, slot * 0.6)
    teile = [f'<svg viewBox="0 0 {breite} {hoehe}" class="chart" role="img">']
    # Raster (zurückhaltend)
    for i in range(5):
        y = oben + plot_h * i / 4
        v = max_wert * (1 - i / 4)
        teile.append(f'<line x1="{links}" x2="{breite-8}" y1="{y:.1f}" y2="{y:.1f}" class="grid"/>'
                     f'<text x="{links-6}" y="{y+4:.1f}" class="ax" text-anchor="end">{format_wert(v)}</text>')
    if y_titel:
        teile.append(f'<text x="{links}" y="9" class="ax">{html.escape(y_titel)}</text>')
    for i, (label, wert, tip) in enumerate(werte):
        x = links + slot * i + (slot - b) / 2
        h = 0 if max_wert == 0 else plot_h * wert / max_wert
        y = oben + plot_h - h
        farbe = farben[i] if isinstance(farben, list) else farben
        r = min(4, h / 2, b / 2)
        # oben abgerundet, unten an der Grundlinie gerade
        pfad = (f"M{x:.1f},{oben+plot_h:.1f} V{y+r:.1f} Q{x:.1f},{y:.1f} {x+r:.1f},{y:.1f} "
                f"H{x+b-r:.1f} Q{x+b:.1f},{y:.1f} {x+b:.1f},{y+r:.1f} V{oben+plot_h:.1f} Z")
        teile.append(f'<g class="bar"><title>{html.escape(tip)}</title>'
                     f'<rect x="{x-(slot-b)/2:.1f}" y="{oben}" width="{slot:.1f}" height="{plot_h}" fill="transparent"/>'
                     f'<path d="{pfad}" fill="{farbe}"/>'
                     f'<text x="{x+b/2:.1f}" y="{y-4:.1f}" class="val" text-anchor="middle">{format_wert(wert)}</text></g>'
                     f'<text x="{x+b/2:.1f}" y="{hoehe-10}" class="ax" text-anchor="middle">{html.escape(label)}</text>')
    teile.append(f'<line x1="{links}" x2="{breite-8}" y1="{oben+plot_h}" y2="{oben+plot_h}" class="base"/></svg>')
    return "".join(teile)



ZEITFORMATE = [("ultrabullet", "UltraBullet"), ("bullet", "Bullet"), ("blitz", "Blitz"),
               ("rapid", "Rapid"), ("classical", "Classical"), ("correspondence", "Fernschach")]


def zeitformat(e):
    t = (e.get("tempo") or "").lower()
    for schluessel, name in ZEITFORMATE:
        if schluessel in t:
            return name
    return "Sonstige"


def gestapelt_svg(zeilen, farben, breite=640):
    """100-%-Balken pro Zeile. zeilen = [(name, [anteil1, anteil2, ...], [tooltip1, ...])]."""
    links, zeile_h, b = 96, 30, 18
    hoehe = len(zeilen) * zeile_h + 22
    plot_b = breite - links - 24
    teile = [f'<svg viewBox="0 0 {breite} {hoehe}" class="chart" role="img">']
    for i in range(5):
        x = links + plot_b * i / 4
        teile.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="0" y2="{hoehe-18}" class="grid"/>'
                     f'<text x="{x:.1f}" y="{hoehe-4}" class="ax" text-anchor="middle">{i*25} %</text>')
    for z, (name, anteile, tips) in enumerate(zeilen):
        y = z * zeile_h + 6
        teile.append(f'<text x="{links-8}" y="{y+b/2+4:.1f}" class="ax" text-anchor="end">{html.escape(name)}</text>')
        x = links
        for anteil, farbe, tip in zip(anteile, farben, tips):
            w = plot_b * anteil
            if w <= 0:
                continue
            breite_seg = max(w - 2, 1)  # 2px Lücke zwischen Segmenten
            textfarbe = "#fff"
            text = (f'<text x="{x+breite_seg/2:.1f}" y="{y+b/2+4:.1f}" class="seg" fill="{textfarbe}" '
                    f'text-anchor="middle">'
                    f'{anteil*100:.0f} %</text>') if breite_seg > 34 else ""
            teile.append(f'<g class="bar"><title>{html.escape(tip)}</title>'
                         f'<rect x="{x:.1f}" y="{y}" width="{breite_seg:.1f}" height="{b}" rx="3" fill="{farbe}"/>'
                         f'{text}</g>')
            x += w
    teile.append("</svg>")
    return "".join(teile)



# Bei jeder Partie steht, das wievielte Mal es diese Stelle gab – gezählt genau wie in den Ranglisten
# „Häufigste Neuerungen“ und „Häufige Gegnerzüge am Ende deines Repertoires“ (gleiche Gruppen, Aufgenommenes fällt weg)
WDH = {"daten": None, "l": {}, "o": {}}


def _wdh_eintragen(daten, art, listen):
    if WDH["daten"] is not daten:
        WDH.update(daten=daten, l={}, o={})
    WDH[art] = {}
    for liste in listen:
        for i, e in enumerate(sorted(liste, key=lambda x: x["zeit_ms"]), 1):
            WDH[art][id(e)] = (i, len(liste))


def _rang_bild(g, sichtbar):
    """Diagramm einer Ranglisten-Stellung; unter der Schwelle erst beim Einblenden vom Programm holen."""
    u = ",".join(m.uci() for m in g["brett"].move_stack)
    f = "w" if g["farbe"] == chess.WHITE else "b"
    if not sichtbar:
        return f'<div class="rangbild spaeter" data-u="{u}" data-f="{f}" title="Im Editor öffnen"></div>'
    svg = chess.svg.board(g["brett"], orientation=g["farbe"], lastmove=g["zug"], size=220,
                          coordinates=False,
                          colors={"square light lastmove": "#cdd26a", "square dark lastmove": "#aaa23a"})
    return f'<div class="rangbild" data-u="{u}" data-f="{f}" title="Im Editor öffnen">{svg}</div>'


def _rang_leer(text, liste, schwelle):
    """Hinweis „noch keine …“ – vom Bericht ein-/ausgeblendet, wenn die Schwelle sich ändert."""
    return (f'<div class="rang-leer"{"" if not any(len(g["partien"]) >= schwelle for g in liste) else " hidden"}>'
            f"<p class='hinweis'><i>{text}</i></p></div>")


def neuerungen_ranking(daten, repertoires):
    """
    Häufigste Neuerungen: Stellungen NACH einem Gegnerzug, den dein Repertoire nicht
    kennt, gruppiert nach Stellung (Zugumstellungen zählen zusammen). Stellungen, die
    inzwischen in deinem Repertoire stehen, werden ausgelassen.
    """
    gruppen = {}
    for e in daten["partien"].values():
        c = e["ergebnis_check"]
        if c["status"] != "luecke":
            continue
        try:
            spiel = chess.pgn.read_game(io.StringIO(e["pgn"]))
            brett = spiel.board()
            zuege = list(spiel.mainline_moves())
            for zug in zuege[:c["halbzuege"]]:
                brett.push(zug)
            vorher = brett.copy()
            neu_zug = zuege[c["halbzuege"]]
            brett.push(neu_zug)
            antwort_idx = c["halbzuege"] + 1
            dein_zug = brett.san(zuege[antwort_idx]) if antwort_idx < len(zuege) else None
        except Exception:
            continue
        farbe = chess.WHITE if e["farbe"] == "Weiß" else chess.BLACK
        schl = (farbe, brett.epd())
        if brett.epd() in repertoires.get(farbe, {}):
            continue  # inzwischen aufgenommen
        g = gruppen.setdefault(schl, {"partien": [], "brett": brett, "zug": neu_zug,
                                      "vorher": vorher, "farbe": farbe,
                                      "pfad": (f'{c["verlauf"]} {c["gespielt"]}' if c["zugnr"].endswith("...") and c["verlauf"]
                                               else f'{c["verlauf"]} {c["zugnr"]}{c["gespielt"]}').strip(),
                                      "antworten": defaultdict(int)})
        g["partien"].append(e)
        if dein_zug:
            g["antworten"][dein_zug] += 1

    _wdh_eintragen(daten, "l", [g["partien"] for g in gruppen.values()])
    liste = sorted((g for g in gruppen.values() if len(g["partien"]) >= min(RANG_ALLE_AB, NEUERUNG_MIN)),
                   key=lambda g: (-len(g["partien"]), g["pfad"]))
    kopf = (f"<h3>Häufigste Neuerungen (mind. <span class=sw-n>{NEUERUNG_MIN}</span>×)</h3>"
            "<p class='hinweis'>Stellungen nach einem Gegnerzug, der nicht in deinem Repertoire steht – "
            "sortiert nach Häufigkeit. Zugumstellungen werden zusammengezählt; was du inzwischen "
            "aufgenommen hast, verschwindet aus der Liste.</p>")
    kopf += _rang_leer(f"Noch keine Neuerung kam <span class=sw-n>{NEUERUNG_MIN}</span>× oder öfter vor.", liste, NEUERUNG_MIN)

    zeilen = []
    schwelle, rang_sichtbar = NEUERUNG_MIN, 0
    for g in liste:
        ps = sorted(g["partien"], key=lambda e: e["zeit_ms"], reverse=True)
        erg = [eigenes_ergebnis(e) for e in ps]
        gewertet = sum(1 for x in erg if x)
        punkte = (erg.count("S") + 0.5 * erg.count("R")) / gewertet * 100 if gewertet else 0
        sichtbar = len(ps) >= schwelle
        rang_sichtbar += sichtbar
        beispiele = " · ".join(
            f'<a href="{html.escape(stellen_link(e["link"], g["farbe"] == chess.WHITE, e["ergebnis_check"]["halbzuege"] + 1))}"'
            f' target="_blank">{datetime.fromtimestamp(e["zeit_ms"] / 1000):%d.%m.%y}</a>'
            for e in ps[:6] if e.get("link"))
        zuletzt = datetime.fromtimestamp(ps[0]["zeit_ms"] / 1000).strftime("%d.%m.%Y") if ps[0]["zeit_ms"] else "?"
        nr = g["brett"].fullmove_number
        prefix = f"{nr}." if g["brett"].turn == chess.WHITE else f"{nr}..."
        antworten = ", ".join(f"{prefix}{z} ({k}×)" for z, k in
                              sorted(g["antworten"].items(), key=lambda kv: -kv[1])[:5])
        zeilen.append(f"""
<div class="rang" data-n="{len(ps)}"{"" if sichtbar else " hidden"}>
  <div class="rangnr">{rang_sichtbar if sichtbar else ""}.</div>
  {_rang_bild(g, sichtbar)}
  <div class="rangtext">
    <div class="rangkopf"><b>{len(ps)}×</b> · {"Weiß" if g["farbe"] == chess.WHITE else "Schwarz"}
      · deine Punkte: <b>{punkte:.0f} %</b> · zuletzt {zuletzt}</div>
    <div class="detail">{html.escape(g["pfad"])}</div>
    <div class="weiter">{"Deine Antworten bisher: " + html.escape(antworten) if antworten else ""}</div>
    <div class="meta">Partien: {beispiele}{" …" if len(ps) > 6 else ""}</div>
  </div>
  <div style="clear:both"></div>
</div>""")
    return kopf + "".join(zeilen)


def ende_ranking(daten, repertoires):
    """
    Häufige Gegnerzüge am Ende deines Repertoires: Deine Linie endet, und der Gegner
    spielt danach einen bestimmten Zug. Gruppiert nach der Stellung NACH diesem Gegnerzug
    (Zugumstellungen zählen zusammen). Endet deine Linie schon mit einem Gegnerzug (du
    hast dort keine Antwort vorbereitet), zählt diese Stellung selbst.
    Was du inzwischen vorbereitet hast, fällt heraus.
    """
    gruppen = {}
    for e in daten["partien"].values():
        c = e["ergebnis_check"]
        if c["status"] != "ok" or c["halbzuege"] == 0:
            continue
        farbe = chess.WHITE if e["farbe"] == "Weiß" else chess.BLACK
        try:
            spiel = chess.pgn.read_game(io.StringIO(e["pgn"]))
            brett = spiel.board()
            zuege = list(spiel.mainline_moves())
            n = c["halbzuege"]
            for zug in zuege[:n]:
                brett.push(zug)
            pfad = c["verlauf"]
            if brett.turn != farbe:
                # Linie endet nach deinem Zug -> der folgende Gegnerzug ist entscheidend
                if n >= len(zuege):
                    continue
                gegnerzug = zuege[n]
                nr = brett.fullmove_number
                san = brett.san(gegnerzug)
                pfad = f"{pfad} {nr}.{san}" if brett.turn == chess.WHITE else f"{pfad} {san}"
                brett.push(gegnerzug)
                halbzug_link = n + 1
            else:
                # Linie endet schon nach einem Gegnerzug: du hattest keine Antwort vorbereitet
                gegnerzug = zuege[n - 1]
                halbzug_link = n
            dein_zug = brett.san(zuege[halbzug_link]) if halbzug_link < len(zuege) else None
        except Exception:
            continue
        if repertoires.get(farbe, {}).get(brett.epd()):
            continue  # inzwischen vorbereitet
        g = gruppen.setdefault((farbe, brett.epd()), {
            "partien": [], "brett": brett.copy(), "zug": gegnerzug, "farbe": farbe,
            "pfad": pfad.strip(), "antworten": defaultdict(int)})
        g["partien"].append((e, halbzug_link))
        if dein_zug:
            g["antworten"][dein_zug] += 1

    _wdh_eintragen(daten, "o", [[x[0] for x in g["partien"]] for g in gruppen.values()])
    liste = sorted((g for g in gruppen.values() if len(g["partien"]) >= min(RANG_ALLE_AB, ENDE_MIN)),
                   key=lambda g: (-len(g["partien"]), g["pfad"]))
    kopf = (f"<h3>Häufige Gegnerzüge am Ende deines Repertoires (mind. <span class=sw-n>{ENDE_MIN}</span>×)</h3>"
            "<p class='hinweis'>Deine Vorbereitung war zu Ende, und der Gegner spielte danach "
            "diesen Zug – die Kandidaten zum Verlängern. Zugumstellungen werden zusammengezählt; "
            "was du inzwischen vorbereitet hast, verschwindet aus der Liste.</p>")
    kopf += _rang_leer(f"Noch kein Gegnerzug kam <span class=sw-n>{ENDE_MIN}</span>× oder öfter vor.", liste, ENDE_MIN)

    zeilen = []
    schwelle, rang_sichtbar = ENDE_MIN, 0
    for g in liste:
        ps = sorted(g["partien"], key=lambda x: x[0]["zeit_ms"], reverse=True)
        erg = [eigenes_ergebnis(e) for e, _ in ps]
        gewertet = sum(1 for x in erg if x)
        punkte = (erg.count("S") + 0.5 * erg.count("R")) / gewertet * 100 if gewertet else 0
        sichtbar = len(ps) >= schwelle
        rang_sichtbar += sichtbar
        nr = g["brett"].fullmove_number
        prefix = f"{nr}." if g["brett"].turn == chess.WHITE else f"{nr}..."
        antworten = ", ".join(f"{prefix}{z} ({k}×)" for z, k in
                              sorted(g["antworten"].items(), key=lambda kv: -kv[1])[:5])
        beispiele = " · ".join(
            f'<a href="{html.escape(stellen_link(e["link"], g["farbe"] == chess.WHITE, hz))}"'
            f' target="_blank">{datetime.fromtimestamp(e["zeit_ms"] / 1000):%d.%m.%y}</a>'
            for e, hz in ps[:6] if e.get("link"))
        zuletzt = datetime.fromtimestamp(ps[0][0]["zeit_ms"] / 1000).strftime("%d.%m.%Y") \
            if ps[0][0]["zeit_ms"] else "?"
        zeilen.append(f"""
<div class="rang" data-n="{len(ps)}"{"" if sichtbar else " hidden"}>
  <div class="rangnr ende">{rang_sichtbar if sichtbar else ""}.</div>
  {_rang_bild(g, sichtbar)}
  <div class="rangtext">
    <div class="rangkopf"><b>{len(ps)}×</b> · {"Weiß" if g["farbe"] == chess.WHITE else "Schwarz"}
      · deine Punkte: <b>{punkte:.0f} %</b> · zuletzt {zuletzt}</div>
    <div class="detail">{html.escape(g["pfad"])}</div>
    <div class="weiter">{"Deine Antworten bisher: " + html.escape(antworten) if antworten else ""}</div>
    <div class="meta">Partien: {beispiele}{" …" if len(ps) > 6 else ""}</div>
  </div>
  <div style="clear:both"></div>
</div>""")
    return kopf + "".join(zeilen)


def divergierend_svg(zeilen, max_abs, breite=640, links=150):
    """Waagerechte Balken um eine Nulllinie. zeilen = [(name, wert_bauern, tooltip)]."""
    zeile_h, b = 26, 16
    hoehe = len(zeilen) * zeile_h + 22
    plot_b = breite - links - 40
    mitte = links + plot_b / 2
    skala = (plot_b / 2) / max_abs
    teile = [f'<svg viewBox="0 0 {breite} {hoehe}" class="chart" role="img"'
             + (f' style="max-width:{breite}px"' if breite != 640 else "") + '>']
    for v in (-max_abs, -max_abs / 2, 0, max_abs / 2, max_abs):
        x = mitte + v * skala
        teile.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="0" y2="{hoehe-18}" '
                     f'class="{"base" if v == 0 else "grid"}"/>'
                     f'<text x="{x:.1f}" y="{hoehe-4}" class="ax" text-anchor="middle">'
                     f'{f"{v:+.1f}" if BEW_EINHEIT == "cp" else f"{v:+.0f} %"}</text>')
    for i, (name, wert_, tip) in enumerate(zeilen):
        y = i * zeile_h + 5
        w = abs(wert_) * skala
        x = mitte if wert_ >= 0 else mitte - w
        farbe = "#00897b" if wert_ >= 0 else "#e65100"
        tx = mitte + w + 4 if wert_ >= 0 else mitte - w - 4
        teile.append(f'<text x="{links-8}" y="{y+b/2+4:.1f}" class="ax" text-anchor="end">{html.escape(name)}</text>'
                     f'<g class="bar"><title>{html.escape(tip)}</title>'
                     f'<rect x="{x:.1f}" y="{y}" width="{max(w, 1):.1f}" height="{b}" rx="3" fill="{farbe}"/></g>'
                     f'<text x="{tx:.1f}" y="{y+b/2+4:.1f}" class="val" '
                     f'text-anchor="{"start" if wert_ >= 0 else "end"}">{einheit_text(wert_)}</text>')
    teile.append("</svg>")
    return "".join(teile)


# ----------------------------------------------------------------------
# Eröffnungsnamen: Lichess schreibt sie als [Opening] in die PGN; Chess.com-Partien (und ältere ohne
# den Tag) bekommen sie aus der freien Lichess-Liste (github.com/lichess-org/chess-openings, CC0) – über die Stellung,
# also auch bei Zugumstellungen. Partien ganz ohne Namen heißen „Übrige“ und zählen in keiner Rangliste.
# ----------------------------------------------------------------------
EROEFFNUNG_UNBEKANNT = "Übrige"
# Symbol „in neuem Fenster öffnen“ statt ausgeschriebenem „lichess“/„chess.com“
LINK_SVG = ("<svg viewBox='0 0 16 16' width='13' height='13' fill='none' stroke='currentColor' stroke-width='1.6' "
            "stroke-linecap='round' stroke-linejoin='round' style='vertical-align:-2px'><path d='M9 2.5h4.5V7M13.5 2.5 7.5 8.5"
            "M12 9.5v3.5a.5.5 0 0 1-.5.5h-8a.5.5 0 0 1-.5-.5v-8a.5.5 0 0 1 .5-.5H7'/></svg>")
_EROEFF_TAB = {"epd": None}


def eroeffnungs_tabelle(ordner=None):
    """{epd: Name} aus den Lichess-Eröffnungsdateien a–e.tsv; einmal geladen und im Ausgabeordner zwischengespeichert."""
    if _EROEFF_TAB["epd"] is not None:
        return _EROEFF_TAB["epd"]
    cache = Path(ordner or AUSGABE_ORDNER) / "lichess_openings_positions.json"
    tab = {}
    try:
        tab = json.loads(cache.read_text(encoding="utf-8"))
    except Exception:
        try:
            print("Lade die Liste der Eröffnungsnamen von Lichess (einmalig) ...")
            for b_ in "abcde":
                url = f"https://raw.githubusercontent.com/lichess-org/chess-openings/master/{b_}.tsv"
                with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "repertoire-lichess-check/2.0"}),
                                            timeout=60) as r_:
                    text = r_.read().decode("utf-8")
                for zeile in text.splitlines()[1:]:
                    teile = zeile.split("\t")
                    if len(teile) < 3:
                        continue
                    brett = chess.Board()
                    try:
                        for san in re.sub(r"\d+\.(\.\.)?", " ", teile[2]).split():
                            brett.push_san(san)
                    except ValueError:
                        continue
                    alt = tab.get(brett.epd())
                    if alt is None or len(teile[1]) < len(alt):      # kürzester Name je Stellung (wie Lichess)
                        tab[brett.epd()] = teile[1].strip()
            if tab:
                cache.parent.mkdir(parents=True, exist_ok=True)
                cache.write_text(json.dumps(tab, ensure_ascii=False), encoding="utf-8")
        except Exception as ex:
            print(f"Eröffnungsnamen nicht geladen ({ex}) – Partien ohne Namen heißen „{EROEFFNUNG_UNBEKANNT}“.")
            tab = {}
    _EROEFF_TAB["epd"] = tab
    return tab


def eroeffnung_bestimmen(e, tab):
    """Name aus der tiefsten bekannten Stellung der ersten 40 Halbzüge (wie Lichess)."""
    try:
        spiel = chess.pgn.read_game(io.StringIO(e.get("pgn", "")))
        brett = spiel.board()
        name = None
        for i, m in enumerate(spiel.mainline_moves()):
            if i >= 40:
                break
            brett.push(m)
            name = tab.get(brett.epd(), name)
        return name
    except Exception:
        return None


def eroeffnungen_ergaenzen(daten, ordner=None):
    """Partien ohne [Opening]-Tag bekommen e["eroeffnung"] (einmal, bleibt gespeichert)."""
    offen = [e for e in daten["partien"].values() if "eroeffnung" not in e and '[Opening "' not in e.get("pgn", "")]
    if not offen:
        return 0
    tab = eroeffnungs_tabelle(ordner)
    if not tab:
        return 0
    for e in offen:
        e["eroeffnung"] = eroeffnung_bestimmen(e, tab)
    print(f"Eröffnungsnamen für {len(offen)} Partien ohne Lichess-Namen bestimmt.")
    return len(offen)


def eroeffnung_name(e):
    m = re.search(r'\[Opening "([^"]+)"\]', e.get("pgn", ""))
    return m.group(1) if m else (e.get("eroeffnung") or EROEFFNUNG_UNBEKANNT)


def eroeffnungen_zuordnen(partien, mindest=10):
    """{(farbe, name): [partien]} – jede Partie genau einmal, bei der tiefsten Stufe ihres Lichess-Eröffnungsnamens
    („Familie: Variante, Untervariante“), die je Farbe mindestens `mindest` Partien hat. Seltene Äste fallen auf die
    Elternvariante zurück; hat diese auch tiefere eigene Zeilen, heißt sie „… (übrige)“."""
    import collections
    erg = {}
    for farbe in ("Weiß", "Schwarz"):
        liste = []
        for e in partien:
            if e.get("farbe") != farbe:
                continue
            name = eroeffnung_name(e)
            fam, _, rest = name.partition(":")
            stufen = [fam.strip()]
            if rest:
                teile = [x.strip() for x in rest.split(",")]
                for j in range(len(teile)):
                    stufen.append(fam.strip() + ": " + ", ".join(teile[:j + 1]))
            liste.append((stufen, e))
        zahl = collections.Counter(s_ for stufen, _ in liste for s_ in stufen)
        gruppen = {}
        for stufen, e in liste:
            ziel = stufen[0]
            for s_ in stufen:
                if zahl[s_] >= mindest:
                    ziel = s_
            gruppen.setdefault(ziel, []).append(e)
        for name, gl in gruppen.items():
            tiefer = any(g != name and (g.startswith(name + ":") or g.startswith(name + ",")) for g in gruppen)
            erg[(farbe, name + (" (übrige)" if tiefer else ""))] = gl
    return erg


def kurve_cp(e, ply):
    """Bewertung (Centipawns, aus Sicht von Weiß) nach Halbzug ply – Lichess-Analyse, sonst lokal."""
    if ply == 0:
        return 15                                   # Grundstellung
    kurve = e.get("evals")
    if kurve and ply <= len(kurve) and kurve[ply - 1] is not None:
        return kurve[ply - 1]
    w = (e.get("evals_lokal") or {}).get(str(ply))
    return w


def gewinnchance(cp):
    """Gewinnchance in % (Lichess-Formel) aus Centipawns."""
    import math
    return 50 + 50 * (2 / (1 + math.exp(-0.00368208 * cp)) - 1)


def zug_genauigkeit(verlust):
    """Genauigkeit eines Zugs in % (Lichess-Formel) aus dem Verlust an Gewinnchance (Prozentpunkte)."""
    import math
    return max(0.0, min(100.0, 103.1668100711649 * math.exp(-0.04354415386753951 * verlust) - 3.166924740191411))


def genau_end_ply(e):
    """Halbzug der Stellung GENAU_ZUEGE Züge nach dem Repertoire-Ende (bei kürzeren Partien: Schlussstellung)."""
    r = e["ergebnis_check"].get("halbzuege", 0)
    n = e.get("n_halbzuege") or (len(e["evals"]) if e.get("evals") else None)
    ziel = r + 2 * GENAU_ZUEGE
    return min(ziel, n) if n else ziel


def genauigkeit_nach_repertoire(e):
    """Wie hat sich die Stellung in den ersten GENAU_ZUEGE Zügen nach dem Repertoire-Ende für dich verändert?
    Braucht nur zwei Bewertungen: am Repertoire-Ende (Messpunkt) und GENAU_ZUEGE Züge später.
    """
    if e["ergebnis_check"].get("status") not in ("abweichung", "luecke", "ok"):
        return None
    r = e["ergebnis_check"].get("halbzuege", 0)
    ende = genau_end_ply(e)
    if ende <= r:
        return None
    c0, c1 = kurve_cp(e, r), kurve_cp(e, ende)
    if c0 is None or c1 is None:
        return None
    weiss = e["farbe"] == "Weiß"
    vz = 1 if weiss else -1
    c0, c1 = max(-BEWERTUNG_KAPPE, min(BEWERTUNG_KAPPE, c0)), max(-BEWERTUNG_KAPPE, min(BEWERTUNG_KAPPE, c1))
    g0, g1 = gewinnchance(c0), gewinnchance(c1)
    return {"delta": (g1 - g0) * vz, "delta_cp": vz * (c1 - c0) / 100}


def genauigkeit_auswertung(partien):
    werte = [(e, genauigkeit_nach_repertoire(e)) for e in partien]
    werte = [(e, g) for e, g in werte if g]
    cp = BEW_EINHEIT == "cp"
    mass = "Median" if BEW_MASS == "median" else "Durchschnitt"
    kopf = (f"<h3>Nach dem Repertoire: Bewertung {GENAU_ZUEGE} Züge später</h3>"
            "<p class='hinweis'>Wie gut kommst du zurecht, wenn dein Repertoire zu Ende ist? Verglichen wird die "
            f"Bewertung am Ende deines Repertoires mit der Bewertung {GENAU_ZUEGE} Züge später "
            + ("(in Bauern, aus deiner Sicht). " if cp else "(als Gewinnchance aus deiner Sicht; + = du hast die "
               "Stellung verbessert). ")
            + f"Kennzahl: {mass} über die Partien. Grundlage: Lichess-Analyse, sonst dein Stockfish – der rechnet dafür "
            "nur diese eine zusätzliche Stellung je Partie. Tabellen lassen sich per Klick auf die Spaltenüberschrift "
            "sortieren.</p>")
    if not werte:
        return kopf + "<p class='hinweis'><i>Noch keine Partien mit Bewertungen nach dem Repertoire.</i></p>"
    f = lambda x: "#00897b" if x >= 0 else "#e65100"
    schluessel = "delta_cp" if cp else "delta"

    def zeile(name, liste):
        if not liste:
            return ""
        d = kennzahl([g[schluessel] for _, g in liste])
        dt = f"{d:+.2f}" if cp else f"{d:+.1f} %"
        return (f"<tr><td>{html.escape(name)}</td><td>{len(liste)}</td>"
                f"<td><b style='color:{f(d)}'>{dt}</b></td></tr>")
    kopfzeile = ("<table><tr><th></th><th>Partien</th><th>" + ("Δ Bewertung (Bauern)" if cp else "Δ Gewinnchance")
                 + "</th></tr>")
    t = [kopfzeile, zeile("Alle", werte),
         zeile("Weiß", [x for x in werte if x[0]["farbe"] == "Weiß"]),
         zeile("Schwarz", [x for x in werte if x[0]["farbe"] == "Schwarz"])]
    for fmt in ("Classical", "Rapid", "Blitz", "Bullet"):
        t.append(zeile(fmt, [x for x in werte if zeitformat(x[0]) == fmt]))
    for name, st in (("du bist abgewichen", "abweichung"), ("Gegner-Neuerung", "luecke"), ("Repertoire zu Ende", "ok")):
        t.append(zeile(name, [x for x in werte if x[0]["ergebnis_check"]["status"] == st]))
    t.append("</table>")
    return kopf + "".join(t)


# Alle Tabellen im Bericht: Klick auf eine Spaltenüberschrift sortiert ab-/aufsteigend (Pfeil zeigt die Richtung).
# Zeilen „Alle“/„Gesamt“ bleiben oben bzw. unten stehen.
TABELLEN_SORT_SKRIPT = """<style>th.sortierbar{cursor:pointer;user-select:none;white-space:nowrap}
th.sortierbar:hover{text-decoration:underline}th .pfeil{display:inline-block;width:.9em;color:#1565c0;font-size:.8em}</style>
<script>(function(){
function wert(td){if(!td)return null;var t=(td.getAttribute('data-s')||td.innerText||td.textContent||'').trim();
  if(!t||/^[–—-]$/.test(t))return null;
  if(/^[+−-]?\\s*\\d/.test(t)&&!/^\\d{4}-\\d\\d/.test(t)){var m=t.replace('−','-').match(/[+-]?\\s*\\d+(?:[.,]\\d+)?/);
    if(m)return parseFloat(m[0].replace(/\\s/g,'').replace(',','.'));}
  return t.replace(/^[♔♚]\\s*/,'');}
function fest(tr){var c=tr.cells[0];var t=c?c.textContent.trim():'';return t==='Alle'||t==='Gesamt';}
// Klick 1: sortieren, Klick 2: umgekehrt, Klick 3: wieder die ursprüngliche Reihenfolge
function einrichten(tab){var kopf=tab.rows[0];if(!kopf||kopf.querySelector('td'))return;
  var ths=[].slice.call(kopf.cells);
  [].slice.call(tab.rows,1).forEach(function(r,j){r.dataset.o=j;});
  function pfeile(th,txt){ths.forEach(function(x){var q=x.querySelector('.pfeil');if(q)q.textContent='';});
    var q=th&&th.querySelector('.pfeil');if(q)q.textContent=txt;}
  ths.forEach(function(th,i){if(!th.textContent.trim())return;th.classList.add('sortierbar');
    th.title=(th.title?th.title+'\\n\\n':'')+'Klicken zum Sortieren, dritter Klick: ursprüngliche Reihenfolge';var p=document.createElement('span');p.className='pfeil';th.appendChild(p);
    if(th.dataset.sortiert){th.dataset.richtung=th.dataset.sortiert;th.dataset.stufe='1';th.dataset.ursprung='1';p.textContent=th.dataset.sortiert==='ab'?'▼':'▲';}
    th.addEventListener('click',function(){
      var rows=[].slice.call(tab.rows,1);if(!rows.length)return;var korpus=rows[0].parentNode;
      var stufe=+(th.dataset.stufe||0);
      ths.forEach(function(x){if(x!==th){delete x.dataset.stufe;delete x.dataset.richtung;}});
      if(stufe>=2||(stufe===1&&th.dataset.ursprung&&th.dataset.richtung!==th.dataset.sortiert)){
        rows.sort(function(a,b){return a.dataset.o-b.dataset.o;}).forEach(function(r){korpus.appendChild(r);});
        delete th.dataset.stufe;delete th.dataset.richtung;
        var u=ths.filter(function(x){return x.dataset.ursprung;})[0];
        if(u){u.dataset.stufe='1';u.dataset.richtung=u.dataset.sortiert;pfeile(u,u.dataset.sortiert==='ab'?'▼':'▲');}else pfeile(null,'');
        return;}
      var oben=[],unten=[],mitte=[];
      rows.forEach(function(r,j){if(fest(r)){(mitte.length?unten:oben).push(r);}else mitte.push(r);});
      var zahl=mitte.some(function(r){return typeof wert(r.cells[i])==='number';});
      var ab=th.dataset.richtung?th.dataset.richtung!=='ab':zahl;
      th.dataset.stufe=stufe+1;th.dataset.richtung=ab?'ab':'auf';pfeile(th,ab?'▼':'▲');
      mitte.sort(function(a,b){var x=wert(a.cells[i]),y=wert(b.cells[i]);
        if(x===null&&y===null)return 0;if(x===null)return 1;if(y===null)return -1;
        var c=(typeof x==='number'&&typeof y==='number')?x-y:String(x).localeCompare(String(y),'de',{numeric:true});
        return ab?-c:c;});
      oben.concat(mitte,unten).forEach(function(r){korpus.appendChild(r);});});});}
document.querySelectorAll('table').forEach(einrichten);
})();</script>"""


def _mitte(werte, mass):
    if not werte:
        return None
    if mass == "median":
        w = sorted(werte)
        m = len(w) // 2
        return w[m] if len(w) % 2 else (w[m - 1] + w[m]) / 2
    return sum(werte) / len(werte)


def beide(werte, fmt=lambda v: f"{v:.1f}", leer="–"):
    """Durchschnitt und Median als zwei Spans – der Schalter „Bewertung“ (Durchschnitt/Median) blendet einen aus."""
    if not werte:
        return leer
    return (f"<span class='bm-mittel'>{fmt(_mitte(werte, 'mittel'))}</span>"
            f"<span class='bm-median'>{fmt(_mitte(werte, 'median'))}</span>")


def beide_titel(text_mittel, text_median):
    return f"<span class='bm-mittel'>{text_mittel}</span><span class='bm-median'>{text_median}</span>"


def kennzahl(werte):
    """Durchschnitt oder Median (BEW_MASS)."""
    if not werte:
        return None
    if BEW_MASS == "median":
        w = sorted(werte)
        m = len(w) // 2
        return w[m] if len(w) % 2 else (w[m - 1] + w[m]) / 2
    return sum(werte) / len(werte)


def einheit_wert(bauern):
    """Bewertung aus deiner Sicht in der gewählten Einheit: Bauern oder Gewinnchance über/unter 50 %."""
    return bauern if BEW_EINHEIT == "cp" else gewinnchance(bauern * 100) - 50


def einheit_text(w, stellen=2):
    return f"{w:+.{stellen}f}" if BEW_EINHEIT == "cp" else f"{w:+.1f} %"


LINIEN_FARBEN = {"Alle": "#455a64", "Classical": "#6a1b9a", "Rapid": "#1565c0", "Blitz": "#ef6c00", "Bullet": "#c62828"}


def linien_svg(serien, beschriftungen, max_abs, breite=640, hoehe=230):
    """Linien über die Messpunkte, Nulllinie in der Mitte. serien = [(name, farbe, [wert|None], [n])]."""
    links, rechts, oben, unten = 60, 120, 12, 34
    plot_b, plot_h = breite - links - rechts, hoehe - oben - unten
    k = len(beschriftungen)
    xs = [links + (plot_b * i / (k - 1) if k > 1 else plot_b / 2) for i in range(k)]
    y_von = lambda v: oben + plot_h / 2 - (v / max_abs) * (plot_h / 2)
    fmt = (lambda v: f"{v:+.1f}") if BEW_EINHEIT == "cp" else (lambda v: f"{v:+g} %".replace(".", ","))
    t = [f'<svg viewBox="0 0 {breite} {hoehe}" class="chart" role="img">']
    for v in (-max_abs, -max_abs / 2, 0, max_abs / 2, max_abs):
        y = y_von(v)
        t.append(f'<line x1="{links}" x2="{links + plot_b}" y1="{y:.1f}" y2="{y:.1f}" class="{"base" if v == 0 else "grid"}"/>'
                 f'<text x="{links - 6}" y="{y + 4:.1f}" class="ax" text-anchor="end">{fmt(v)}</text>')
    for i, (x, b) in enumerate(zip(xs, beschriftungen)):
        anker = "start" if i == 0 and k > 1 else "end" if i == k - 1 and k > 1 else "middle"
        x_ = x - 10 if anker == "start" else x + 10 if anker == "end" else x
        t.append(f'<text x="{x_:.1f}" y="{hoehe - 14}" class="ax" text-anchor="{anker}">{html.escape(b)}</text>')
    belegt = []
    for name, farbe, werte, ns in serien:
        punkte = [(x, y_von(max(-max_abs, min(max_abs, w))), w, n) for x, w, n in zip(xs, werte, ns) if w is not None]
        if not punkte:
            continue
        dicke = 3 if name == "Alle" else 2
        t.append(f'<polyline points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _, _ in punkte)}" fill="none" '
                 f'stroke="{farbe}" stroke-width="{dicke}" stroke-linejoin="round"'
                 + (' stroke-dasharray="5 3"' if name == "Alle" else "") + '/>')
        for x, y, w, n in punkte:
            t.append(f'<g class="bar"><title>{html.escape(name)}: {einheit_text(w)} ({n} Partien)</title>'
                     f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4.5" fill="{farbe}"/></g>')
        x, y, w, _ = punkte[-1]
        while any(abs(y - b) < 12 for b in belegt):       # Beschriftungen nicht übereinander
            y += 12
        belegt.append(y)
        t.append(f'<text x="{x + 9:.1f}" y="{y + 4:.1f}" class="val" fill="{farbe}" style="fill:{farbe}">'
                 f'{html.escape(name)} {einheit_text(w)}</text>')
    t.append("</svg>")
    return "".join(t)


def streu_svg(punkte, max_abs, fk, breite=640, hoehe=330):
    """Streudiagramm je Eröffnung: x = Bewertung am Repertoire-Ende, y = deine Punkte, Kreisgröße = Partien.
    punkte = [(name, x, y_anteil, n)]. Klick auf einen Kreis filtert die Partien wie die Tabellenzeile."""
    links, rechts, oben, unten = 44, 16, 30, 40
    plot_b, plot_h = breite - links - rechts, hoehe - oben - unten
    x_von = lambda v: links + plot_b / 2 + (max(-max_abs, min(max_abs, v)) / max_abs) * (plot_b / 2)
    y_von = lambda p: oben + plot_h * (1 - p)
    fmt = (lambda v: f"{v:+.1f}") if BEW_EINHEIT == "cp" else (lambda v: f"{v:+.0f} %")
    t = [f'<svg viewBox="0 0 {breite} {hoehe}" class="chart streu" role="img" style="max-width:{breite}px">']
    for p in (0, .25, .5, .75, 1):
        y = y_von(p)
        t.append(f'<line x1="{links}" x2="{links + plot_b}" y1="{y:.1f}" y2="{y:.1f}" class="{"base" if p == .5 else "grid"}"/>'
                 f'<text x="{links - 6}" y="{y + 4:.1f}" class="ax" text-anchor="end">{p * 100:.0f} %</text>')
    for v in (-max_abs, -max_abs / 2, 0, max_abs / 2, max_abs):
        x = x_von(v)
        t.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="{oben}" y2="{oben + plot_h}" class="{"base" if v == 0 else "grid"}"/>'
                 f'<text x="{x:.1f}" y="{oben + plot_h + 14}" class="ax" text-anchor="middle">{fmt(v)}</text>')
    t.append(f'<text x="{links + plot_b / 2:.1f}" y="{hoehe - 4}" class="ax" text-anchor="middle">'
             'Bewertung am Ende deines Repertoires →</text>'
             f'<text x="{links - 30}" y="{oben - 14}" class="ax">↑ deine Punkte</text>'
             f'<text x="{links + plot_b - 4}" y="{oben + 10}" class="ax ecke" text-anchor="end">gute Stellung, gute Punkte</text>'
             f'<text x="{links + 4}" y="{oben + plot_h - 6}" class="ax ecke">schlechte Stellung, wenig Punkte</text>')
    groesste = sorted(punkte, key=lambda p: -p[3])[:8]
    for name, x, y, n in sorted(punkte, key=lambda p: -p[3]):       # große Kreise zuerst, kleine obenauf
        r = min(18.0, 3.5 + 1.6 * n ** 0.5)
        farbe = "#00897b" if y >= .5 else "#e65100"
        cx, cy = x_von(x), y_von(y)
        t.append(f'<g class="bar erpunkt{' unsicher' if n < UNSICHER_MIN else ''}" data-f="{fk}" data-er="{html.escape(name)}" style="cursor:pointer">'
                 f'<title>{html.escape(name)}: {n} Partien · {einheit_text(x)} · {y * 100:.0f} % Punkte</title>'
                 f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{farbe}" fill-opacity=".45" stroke="{farbe}"/></g>')
    boxen = []                                               # Beschriftungen ohne Überlappung
    for name, x, y, n in groesste:
        uns = ' unsicher' if n < UNSICHER_MIN else ''
        kurz = name.split(":")[-1].strip()
        rest = " (übrige)" if kurz.endswith(" (übrige)") else ""     # Zusatz ganz lassen (wird übersetzt)
        kurz = kurz[:len(kurz) - len(rest)]
        kurz = (kurz if len(kurz) <= 24 else kurz[:23] + "…") + rest
        r = min(18.0, 3.5 + 1.6 * n ** 0.5)
        b_ = len(kurz) * 5.6
        cx = min(links + plot_b - b_ / 2, max(links + b_ / 2, x_von(x)))
        for ty in (y_von(y) - r - 4, y_von(y) + r + 11, y_von(y) - r - 16, y_von(y) + r + 23):
            if oben - 4 < ty < oben + plot_h + 2 and not any(abs(cx - bx) < (b_ + bb) / 2 and abs(ty - by) < 12
                                                             for bx, by, bb in boxen):
                boxen.append((cx, ty, b_))
                t.append(f'<text x="{cx:.1f}" y="{ty:.1f}" class="ax{uns}" text-anchor="middle" '
                         f'style="pointer-events:none">{html.escape(kurz)}</text>')
                break
    t.append("</svg>")
    return "".join(t)


def bewertung_auswertung(partien, monate, schluessel, zusatz=""):
    analysiert = [e for e in partien if any(bewertung(e, mp) is not None for mp, _ in MESSPUNKTE)]
    von_lichess = sum(1 for e in analysiert if e.get("evals"))
    kopf = ("<h3>Bewertung aus der Eröffnung</h3>"
            "<p class='hinweis'>Stockfish-Bewertung aus deiner Sicht (+ = du stehst besser), "
            + ("in Bauern. " if BEW_EINHEIT == "cp" else "als Gewinnchance über (+) bzw. unter (−) 50 % "
               "(Lichess-Formel; große Vorteile zählen so nicht übermäßig). ")
            + ("Kennzahl: Median (mittlerer Wert, unempfindlich gegen Ausreißer). " if BEW_MASS == "median"
               else "Kennzahl: Durchschnitt. ") +
            f"Partien mit Bewertung: <b>{len(analysiert)}</b> von {len(partien)} "
            f"({von_lichess} aus der Lichess-Analyse, {len(analysiert) - von_lichess} von deinem Stockfish "
            f"mit {ANALYSE_ZEIT:g} s pro Stellung). Matt und Ausreißer sind bei ±10 gekappt. Messpunkte: "
            "<b>Ende deines Repertoires</b> = Stellung, in der die Partie dein Repertoire verließ; "
            f"<b>Nach Zug {BEWERTUNG_NACH_ZUG}</b> = nach dem {BEWERTUNG_NACH_ZUG}. Zug von Schwarz; "
            "<b>Ende der Eröffnung (Lichess)</b> = wo Lichess den Beginn des Mittelspiels erkennt. "
            "In den Tabellen in Klammern: Anzahl Partien mit Bewertung an diesem Messpunkt.</p>")
    if not analysiert:
        return kopf + ("<p class='hinweis'><i>Noch keine Bewertungen. Sie kommen beim nächsten Lauf "
                       "(Lichess-Analysen und lokaler Stockfish).</i></p>")

    def schnitt(liste, mp):
        werte = [einheit_wert(w) for w in (bewertung(e, mp) for e in liste) if w is not None]
        if not werte:
            return None, 0
        w = round(kennzahl(werte), 2)
        return (0.0 if w == 0 else w), len(werte)  # kein "-0.00"

    gruppen = [("Alle", partien),
               ("Weiß", [e for e in partien if e["farbe"] == "Weiß"]),
               ("Schwarz", [e for e in partien if e["farbe"] == "Schwarz"]),
               ("du bist abgewichen", [e for e in partien if e["ergebnis_check"]["status"] == "abweichung"]),
               ("Gegner-Neuerung", [e for e in partien if e["ergebnis_check"]["status"] == "luecke"]),
               ("Repertoire zu Ende", [e for e in partien if e["ergebnis_check"]["status"] == "ok"])]

    # Übersichtstabelle: alle drei Messpunkte nebeneinander
    def zelle(w, n):
        if not n:
            return "<td>–</td>"
        farbe = "#00897b" if w >= 0 else "#e65100"
        return f"<td><b style='color:{farbe}'>{einheit_text(w)}</b> <span class='n'>({n})</span></td>"
    def gruppen_von(liste_):
        return [("Alle", liste_),
                ("Weiß", [e for e in liste_ if e["farbe"] == "Weiß"]),
                ("Schwarz", [e for e in liste_ if e["farbe"] == "Schwarz"]),
                ("du bist abgewichen", [e for e in liste_ if e["ergebnis_check"]["status"] == "abweichung"]),
                ("Gegner-Neuerung", [e for e in liste_ if e["ergebnis_check"]["status"] == "luecke"]),
                ("Repertoire zu Ende", [e for e in liste_ if e["ergebnis_check"]["status"] == "ok"])]

    def tabelle(titel, liste_):
        zeilen_ = [f"<h4 class='tab-titel'>{titel}</h4>",
                   "<table><tr><th></th>" + "".join(f"<th>{n}</th>" for _, n in MESSPUNKTE) + "</tr>"]
        for name, gl in gruppen_von(liste_):
            zeilen_.append(f"<tr><td>{name}</td>"
                           + "".join(zelle(*schnitt(gl, mp)) for mp, _ in MESSPUNKTE) + "</tr>")
        return "".join(zeilen_) + "</table>"

    tab = [tabelle("Alle Zeitformate", partien)]
    serien = []
    for fmt in ("Classical", "Rapid", "Blitz", "Bullet"):
        liste_fmt = [e for e in partien if zeitformat(e) == fmt]
        if liste_fmt:                          # nur Zeitformate, die du gespielt hast
            tab.append(tabelle(fmt, liste_fmt))
            s_ = [schnitt(liste_fmt, mp) for mp, _ in MESSPUNKTE]
            if sum(1 for _, n in s_ if n) >= 2:
                serien.append((fmt, LINIEN_FARBEN[fmt], [w if n else None for w, n in s_], [n for _, n in s_]))
    if serien:
        s_ = [schnitt(partien, mp) for mp, _ in MESSPUNKTE]
        serien.insert(0, ("Alle", LINIEN_FARBEN["Alle"], [w if n else None for w, n in s_], [n for _, n in s_]))
        alle_w = [abs(w) for _, _, ws, _ in serien for w in ws if w is not None]
        if BEW_EINHEIT == "cp":
            m_abs = max(0.5, min(10.0, -(-max(alle_w) * 2 // 1) / 2)) if alle_w else 1.0
        else:
            m_abs = max(5.0, min(50.0, -(-max(alle_w) // 5) * 5)) if alle_w else 5.0
        tab.insert(1, "<h4 class='tab-titel'>Verlauf über die Messpunkte je Zeitformat</h4>"
                      "<p class='hinweis'>Jede Linie zeigt, wie sich deine Stellung von Messpunkt zu Messpunkt "
                      "entwickelt (gleiche Werte wie in den Tabellen darunter). Fällt eine Linie nach rechts ab, "
                      "verlierst du in diesem Zeitformat nach der Eröffnung Boden.</p>"
                      + linien_svg(serien, [n for _, n in MESSPUNKTE], m_abs))

    mz = "Median" if BEW_MASS == "median" else "Ø"
    v = f"{BEW_EINHEIT}-{BEW_MASS}"
    bloecke, auswahl = [], []
    for i, (mp, mp_name) in enumerate(MESSPUNKTE):
        zeilen = []
        for name, liste in gruppen:
            w, n = schnitt(liste, mp)
            if n:
                zeilen.append((f"{name} ({n})", w, f"{name}: {mz} {einheit_text(w)} aus {n} Partien"))
        m_zeilen = []
        for (j, m) in reversed(schluessel[-24:]):
            w, n = schnitt(monate[(j, m)], mp)
            if n:
                name = f"{MONATE[m-1]} {str(j)[2:]}"
                m_zeilen.append((f"{name} ({n})", w, f"{name}: {mz} {einheit_text(w)} aus {n} Partien"))
        werte = [abs(z[1]) for z in zeilen + m_zeilen]
        if BEW_EINHEIT == "cp":
            max_abs = max(1.0, min(10.0, -(-max(werte) * 2 // 1) / 2)) if werte else 1.0
        else:                                    # Gewinnchance: in 5-%-Schritten, höchstens ±50
            max_abs = max(5.0, min(50.0, -(-max(werte) // 5) * 5)) if werte else 5.0
        inhalt = [divergierend_svg(zeilen, max_abs)] if zeilen else []
        if m_zeilen:
            inhalt += ["<h4 class='tab-titel'>Pro Monat <span class='n'>(neueste oben)</span></h4>",
                       divergierend_svg(m_zeilen, max_abs)]
        bloecke.append(f"<div class='mp-block' data-mp='{mp}' style='display:{'block' if i == 0 else 'none'}'>"
                       + "".join(inhalt) + "</div>")
        auswahl.append(f"<label><input type='radio' name='mp-{v}' value='{mp}' {'checked' if i == 0 else ''}> "
                       f"{mp_name}</label>")
    umschalter = ("<div class='filter'>Diagramme für: " + " ".join(auswahl) + "</div>"
                  f"<script>document.querySelectorAll('input[name=\"mp-{v}\"]').forEach(r => r.addEventListener("
                  "'change', () => r.closest('.bewv').querySelectorAll('.mp-block').forEach(b => "
                  "b.style.display = b.dataset.mp === r.value ? 'block' : 'none')));</script>")
    return kopf + "".join(tab) + zusatz + umschalter + "".join(bloecke)


def eroeffnungen_tabelle(partien):
    """Eigener Reiter: Bewertung je Eröffnung an allen Messpunkten, je Farbe (Umschalter), sortierbar;
    Klick auf eine Eröffnung → Partienübersicht mit diesem Filter."""
    cp = BEW_EINHEIT == "cp"
    mass = "Median" if BEW_MASS == "median" else "Durchschnitt"
    kopf = ("<h3>Bewertung je Eröffnung</h3>"
            "<p class='hinweis'>Stockfish-Bewertung aus deiner Sicht an den Messpunkten "
            + ("in Bauern" if cp else "als Gewinnchance über (+) bzw. unter (−) 50 %")
            + f", Kennzahl: {mass} (Menü „Bewertung“). <b>Δ {GENAU_ZUEGE} Züge danach</b> = wie sich die Stellung "
            f"in den {GENAU_ZUEGE} Zügen nach dem Repertoire-Ende für dich verändert hat. In Klammern: Partien mit "
            "Bewertung an diesem Punkt. Jede Partie zählt genau einmal, bei der tiefsten Stufe ihres "
            "Lichess-Eröffnungsnamens mit mindestens 10 Partien (seltene Äste fallen auf die Elternvariante zurück, "
            "„übrige“). Spaltenüberschrift anklicken zum Sortieren, Zeile anklicken für die Partien dieser Eröffnung. "
            "Die Bewertungsspalten sortieren gewichtet, damit häufiger gespielte Eröffnungen stärker zählen: "
            "(Wert × n + 10 × Schnitt der Spalte) ÷ (n + 10), n = Partien mit Bewertung an diesem Punkt, Schnitt über "
            "alle Partien der Farbe – wie auf der Startseite. Angezeigt wird der echte Wert, der Sortierwert steht "
            "im Tooltip. Standard: nach „Ende deines Repertoires“.</p>")
    gruppen = eroeffnungen_zuordnen(partien)
    if not gruppen:
        return kopf + "<p class='hinweis'><i>Noch keine Partien.</i></p>"
    def zelle(werte, text, sortwert):
        if not werte:
            return "<td>–</td>"
        w = kennzahl(werte)
        w = 0.0 if abs(w) < 0.005 else w
        farbe = "#00897b" if w >= 0 else "#e65100"
        return (f"<td data-s='{sortwert:.4f}' title='Sortierwert (gewichtet nach Partienzahl): {text(sortwert)}'>"
                f"<b style='color:{farbe}'>{text(w)}</b> <span class='n'>({len(werte)})</span></td>")
    delta_text = (lambda w: f"{w:+.2f}") if cp else (lambda w: f"{w:+.1f} %")
    tabellen = []
    for farbe, fk in (("Weiß", "w"), ("Schwarz", "s")):
        reihen = []                                    # (name, partien, [werte je Spalte])
        for (f_, name), liste in gruppen.items():
            if f_ != farbe:
                continue
            spalten = [[einheit_wert(w) for w in (bewertung(e, mp) for e in liste) if w is not None]
                       for mp, _ in MESSPUNKTE]
            spalten.append([g["delta_cp" if cp else "delta"] for g in map(genauigkeit_nach_repertoire, liste) if g])
            pk = [x for x in (eigenes_ergebnis(e) for e in liste) if x]
            reihen.append((name, len(liste), spalten,
                           sum({"S": 1, "R": .5, "N": 0}[x] for x in pk) / len(pk) if pk else None))
        # Sortierwert je Spalte: zum Schnitt der Spalte (diese Farbe) hin ausgeglichen – häufige Eröffnungen zählen mehr
        schnitte = []
        for i in range(len(MESSPUNKTE) + 1):
            alle_w = [x for _, _, sp, _ in reihen for x in sp[i]]
            schnitte.append(kennzahl(alle_w) if alle_w else 0.0)
        def gewichtet(werte, i):
            return (kennzahl(werte) * len(werte) + 10 * schnitte[i]) / (len(werte) + 10)
        zeilen = []
        for name, anzahl, spalten, _ in reihen:
            zellen = "".join(zelle(sp, einheit_text if i < len(MESSPUNKTE) else delta_text,
                                   gewichtet(sp, i) if sp else None)
                             for i, sp in enumerate(spalten))
            sortwert = gewichtet(spalten[0], 0) if spalten[0] else -10 ** 9
            zeilen.append((-sortwert, -anzahl,
                           f"<tr class='erzeile' data-f='{fk}' data-er=\"{html.escape(name)}\" "
                           f"title='Partien dieser Eröffnung zeigen'>"
                           f"<td>{html.escape(name)}</td><td>{anzahl}</td>{zellen}</tr>"))
        zeilen.sort(key=lambda z: (z[0], z[1]))
        kopfzeile = ("<tr><th>Eröffnung</th><th>Partien</th>"
                     + "".join(("<th data-sortiert='ab'>" if i == 0 else "<th>") + n + "</th>"
                               for i, (_, n) in enumerate(MESSPUNKTE))
                     + f"<th>Δ {GENAU_ZUEGE} Züge danach</th></tr>")
        streu = [(name, kennzahl(sp[0]), quote, len(sp[0])) for name, _, sp, quote in reihen
                 if quote is not None and len(sp[0]) >= 3]
        bild = ""
        if len(streu) >= 2:
            m_ = max(abs(p[1]) for p in streu)
            m_abs = (max(0.5, min(10.0, -(-m_ * 2 // 1) / 2)) if cp else max(5.0, min(50.0, -(-m_ // 5) * 5)))
            bild = ("<p class='hinweis'>Jeder Kreis eine Eröffnung (ab 3 bewerteten Partien): waagrecht die Bewertung "
                    "am Ende deines Repertoires, senkrecht deine Punkte, Größe = Zahl der Partien. Rechts oben stehen "
                    "deine Stärken, links unten die Baustellen; links oben rettest du schlechte Stellungen, rechts unten "
                    "verschenkst du gute. Klick auf einen Kreis zeigt die Partien.</p>" + streu_svg(streu, m_abs, fk))
        tabellen.append(f"<div class='ertab' data-f='{fk}'"
                        + (" hidden" if fk == "s" else "") + f">{bild}<table>{kopfzeile}"
                        + ("".join(z for _, _, z in zeilen) or "<tr><td>keine Partien</td></tr>")
                        + "</table></div>")
    umschalter = ("<div class='filter erfarbe'>Farbe: <span class='seg'>"
                  "<button type='button' data-f='w' class='akt'>♔ Weiß</button>"
                  "<button type='button' data-f='s'>♚ Schwarz</button></span></div>")
    return kopf + umschalter + "".join(tabellen)


def stellungs_haeufigkeit(daten, repertoires):
    """Wie oft wurde jede Stellung deines Repertoires in deinen Partien erreicht?
    (pro Partie einmal gezählt, Zugumstellungen eingeschlossen)"""
    def tiefen(rep):
        # kürzester Weg (Halbzüge) zu jeder Stellung des Repertoires
        start = chess.Board()
        tiefe = {start.epd(): 0}
        welle = [start]
        while welle:
            neu = []
            for b in welle:
                for zug in rep.get(b.epd(), ()):
                    nb = b.copy(stack=False)
                    nb.push(zug)
                    if nb.epd() in rep and nb.epd() not in tiefe:
                        tiefe[nb.epd()] = tiefe[b.epd()] + 1
                        neu.append(nb)
            welle = neu
        return tiefe

    stufen = [("nie", 0, 0), ("1×", 1, 1), ("2–4×", 2, 4), ("5–9×", 5, 9), ("10–19×", 10, 19),
              ("20–49×", 20, 49), ("50× und öfter", 50, 10 ** 9)]
    bereiche = [("Zug 1–5", 1, 10), ("Zug 6–10", 11, 20), ("Zug 11–15", 21, 30),
                ("Zug 16–20", 31, 40), ("ab Zug 21", 41, 10 ** 9)]
    teile = ["<h3>Wie oft du die Stellungen deines Repertoires in Partien erreicht hast</h3>"
             "<p class='hinweis'>Gezählt werden – wie die Karten im Trainer – nur Stellungen, in "
             "denen du am Zug bist und einen Zug vorbereitet hast. Jede Stellung zählt pro Partie "
             "höchstens einmal, auch wenn sie über eine andere Zugfolge erreicht wurde. "
             "Gezählt werden die ersten 40 Züge jeder Partie mit der passenden Farbe.</p>"]
    for farbe in (chess.WHITE, chess.BLACK):
        rep = repertoires.get(farbe)
        if not rep:
            continue
        zaehler = defaultdict(int)
        n_partien = 0
        for e in daten["partien"].values():
            if (e["farbe"] == "Weiß") != (farbe == chess.WHITE):
                continue
            try:
                spiel = chess.pgn.read_game(io.StringIO(e["pgn"]))
            except Exception:
                continue
            n_partien += 1
            brett = spiel.board()
            gesehen = set()
            for i, zug in enumerate(spiel.mainline_moves()):
                if i >= 80:
                    break
                brett.push(zug)
                schl = brett.epd()
                if schl in rep:
                    gesehen.add(schl)
            for schl in gesehen:
                zaehler[schl] += 1
        tiefe = tiefen(rep)
        # Wie in En Croissant: nur Stellungen, in denen DU am Zug bist und einen Zug vorbereitet hast
        am_zug = "w" if farbe == chess.WHITE else "b"
        stellungen = [k for k in tiefe if tiefe[k] > 0 and k.split()[1] == am_zug and rep.get(k)]
        alle_stellungen = sum(1 for k in tiefe if tiefe[k] > 0)
        gesamt = len(stellungen)
        if not gesamt:
            continue
        fname = "Weiß" if farbe == chess.WHITE else "Schwarz"
        zeilen = []
        for name, lo, hi in stufen:
            anz = sum(1 for k in stellungen if lo <= zaehler.get(k, 0) <= hi)
            anteil = anz / gesamt * 100
            zeilen.append(f"<tr><td>{name}</td><td>{anz}</td><td>{anteil:.0f} %</td>"
                          f"<td><div class='mini' style='width:{anteil * 2:.0f}px'></div></td></tr>")
        t_zeilen = []
        for name, lo, hi in bereiche:
            ks = [k for k in stellungen if lo <= tiefe[k] <= hi]
            if not ks:
                continue
            ein = sum(1 for k in ks if zaehler.get(k, 0) >= 1)
            fuenf = sum(1 for k in ks if zaehler.get(k, 0) >= 5)
            t_zeilen.append(f"<tr><td>{name}</td><td>{len(ks)}</td>"
                            f"<td>{ein} <span class='n'>({ein / len(ks) * 100:.0f} %)</span></td>"
                            f"<td>{fuenf} <span class='n'>({fuenf / len(ks) * 100:.0f} %)</span></td></tr>")
        nie = sum(1 for k in stellungen if not zaehler.get(k))
        teile.append(
            # Nutzer (2026-12-09): als p.hinweis wurde der Absatz zum „?“ – mit ihm verschwand die Beschriftung Weiß/Schwarz
            f"<h4 style='margin:1rem 0 .2rem'>{fname}</h4><p style='margin:0 0 .5rem;opacity:.8'>{gesamt} Stellungen, in denen du "
            f"am Zug bist ({alle_stellungen} Stellungen insgesamt), {n_partien} Partien; {gesamt - nie} "
            f"davon ({(gesamt - nie) / gesamt * 100:.0f} %) mindestens einmal erreicht</p>"
            "<div style='display:flex;gap:2rem;flex-wrap:wrap'>"
            "<table><tr><th>erreicht</th><th>Stellungen</th><th>Anteil</th><th></th></tr>"
            + "".join(zeilen) + "</table>"
            "<table><tr><th>Tiefe</th><th>Stellungen</th><th>mind. 1× erreicht</th><th>mind. 5×</th></tr>"
            + "".join(t_zeilen) + "</table></div>")
    return "".join(teile)


def baue_auswertung(daten, repertoires=None):
    partien = [e for e in daten["partien"].values()
               if e["ergebnis_check"]["status"] in ("abweichung", "luecke", "ok")]
    if not partien:
        return ""

    def tiefe(e):  # Repertoire-Tiefe in Zügen (ein Zug = Weiß + Schwarz)
        return e["ergebnis_check"]["halbzuege"] / 2

    def quote_zeile(name, liste, farbe=None, gesamt_n=None):
        erg = [eigenes_ergebnis(e) for e in liste]
        s_, r_, n_ = erg.count("S"), erg.count("R"), erg.count("N")
        anz = s_ + r_ + n_
        punkte = (s_ + 0.5 * r_) / anz * 100 if anz else 0
        punkt = f'<i class="dot" style="background:{farbe}"></i>' if farbe else ""
        if gesamt_n is not None:     # Spalte „Anteil“ statt „Ø Tiefe“
            ant = len(liste) / gesamt_n * 100 if gesamt_n else 0
            return (anz, punkte,
                    f"<tr><td>{name}</td><td>{len(liste)}</td><td data-s='{ant:.3f}'>{ant:.0f} %</td>"
                    f"<td>{s_}</td><td>{r_}</td><td>{n_}</td><td><b>{punkte:.0f} %</b></td></tr>")
        return (anz, punkte,
                f"<tr><td>{punkt}{name}</td><td>{anz}</td><td>{s_}</td><td>{r_}</td><td>{n_}</td>"
                f"<td><b>{punkte:.0f} %</b></td>"
                f"<td>{beide([tiefe(e) for e in liste], leer='0.0')}</td></tr>")

    if repertoires is not None:
        teile_vorne = [neuerungen_ranking(daten, repertoires), ende_ranking(daten, repertoires),
                       stellungs_haeufigkeit(daten, repertoires)]
    else:
        teile_vorne = []

    kopf_quote = ("<tr><th></th><th>Partien</th><th>Siege</th><th>Remis</th><th>Niederl.</th>"
                  "<th>Punkte</th><th>" + beide_titel("Ø Tiefe", "Median Tiefe") + "</th></tr>")
    teile = []

    # --- 1. Tiefe pro Monat ---
    monate = {}
    for e in partien:
        if not e["zeit_ms"]:
            continue
        d = datetime.fromtimestamp(e["zeit_ms"] / 1000)
        monate.setdefault((d.year, d.month), []).append(e)
    schluessel = sorted(monate)
    zeilen, balken, balken_med = [], [], []
    for (j, m) in schluessel:
        liste = monate[(j, m)]
        w = [tiefe(e) for e in liste if e["farbe"] == "Weiß"]
        sw = [tiefe(e) for e in liste if e["farbe"] == "Schwarz"]
        alle = [tiefe(e) for e in liste]
        schnitt = sum(alle) / len(alle)
        label = f"{MONATE[m-1]} {str(j)[2:]}"
        balken.append((label, schnitt, f"{label}: Ø {schnitt:.1f} Züge ({len(alle)} Partien)"))
        balken_med.append((label, _mitte(alle, "median"), f"{label}: Median {_mitte(alle, 'median'):.1f} Züge ({len(alle)} Partien)"))
        fmt = lambda xs: f"{beide(xs)} <span class='n'>({len(xs)})</span>" if xs else "–"
        zeilen.append(f"<tr><td>{MONATE[m-1]} {j}</td><td>{fmt(w)}</td><td>{fmt(sw)}</td>"
                      f"<td><b>{beide(alle)}</b> <span class='n'>({len(alle)})</span></td></tr>")
    max_t = max((b[1] for b in balken + balken_med), default=1)
    max_t = max(1, -(-max_t // 2) * 2)  # auf gerade Zahl aufrunden
    teile.append("<h3>" + beide_titel("Ø Repertoire-Tiefe pro Monat", "Median der Repertoire-Tiefe pro Monat") + "</h3>"
                 "<p class='hinweis'>Wie viele Züge deine Partien im Schnitt im Repertoire blieben "
                 "(bis zur Abweichung, Neuerung oder zum Ende deiner Vorbereitung).</p>")
    fz = lambda v: f"{v:.1f}".rstrip("0").rstrip(".")
    teile.append("<div class='bm-mittel'>" + balken_svg(balken[-24:], max_t, "#607d8b", fz, y_titel="Züge") + "</div>"
                 "<div class='bm-median'>" + balken_svg(balken_med[-24:], max_t, "#607d8b", fz, y_titel="Züge") + "</div>")
    teile.append("<details><summary>Tabelle</summary><table><tr><th>Monat</th><th>Weiß</th>"
                 "<th>Schwarz</th><th>Gesamt</th></tr>" + "".join(reversed(zeilen)) +
                 "</table><p class='hinweis'>In Klammern: Anzahl Partien.</p></details>")

    # --- 1b. Verlauf der Eröffnung pro Monat (Anteile) ---
    st_liste = [("abweichung", "abgewichen", "#c62828"), ("luecke", "Neuerung", "#2e7d32"),
                ("ok", "zu Ende gespielt", "#1565c0")]
    zeilen_m, tab_m = [], []
    for (j, m) in schluessel[-24:]:
        liste = monate[(j, m)]
        anz = len(liste)
        zahlen = [sum(1 for e in liste if e["ergebnis_check"]["status"] == st) for st, _, _ in st_liste]
        name = f"{MONATE[m-1]} {str(j)[2:]}"
        zeilen_m.append((f"{name} ({anz})", [z / anz for z in zahlen],
                         [f"{name}: {lab} {z} von {anz} ({z/anz*100:.0f} %)"
                          for z, (_, lab, _) in zip(zahlen, st_liste)]))
        tab_m.append(f"<tr><td>{MONATE[m-1]} {j}</td><td>{anz}</td>"
                     + "".join(f"<td>{z} <span class='n'>({z/anz*100:.0f} %)</span></td>" for z in zahlen)
                     + "</tr>")
    teile.append("<h3>Verlauf der Eröffnung pro Monat</h3>"
                 "<p class='hinweis'>Anteil der Partien, in denen du abgewichen bist, der Gegner eine "
                 "Neuerung spielte oder du dein Repertoire zu Ende gespielt hast. In Klammern: Anzahl Partien.</p>"
                 "<div class='legende'>" + "".join(f"<i style='background:{f}'></i>{lab}"
                                                  for _, lab, f in st_liste) + "</div>")
    teile.append(gestapelt_svg(list(reversed(zeilen_m)), [f for _, _, f in st_liste]))  # neueste oben
    teile.append("<details><summary>Tabelle</summary><table><tr><th>Monat</th><th>Partien</th>"
                 "<th>abgewichen</th><th>Neuerung</th><th>zu Ende</th></tr>"
                 + "".join(reversed(tab_m)) + "</table></details>")

    # --- 1c. Bewertung aus der Eröffnung (drei Messpunkte) ---
    # vier Fassungen (Einheit × Kennzahl); das Programm blendet die gewählte ein (Kopfleiste „Bewertung in“)
    global BEW_EINHEIT, BEW_MASS
    alt = (BEW_EINHEIT, BEW_MASS)
    try:
        for einheit in ("gewinn", "cp"):
            for mass in ("mittel", "median"):
                BEW_EINHEIT, BEW_MASS = einheit, mass
                teile.append(f"<div class='bewv' data-v='{einheit}-{mass}'>"
                             + bewertung_auswertung(partien, monate, schluessel,
                                                    zusatz=genauigkeit_auswertung(partien)) + "</div>")
        for einheit in ("gewinn", "cp"):
            for mass in ("mittel", "median"):
                BEW_EINHEIT, BEW_MASS = einheit, mass
                teile.append(f"<div class='bewv' data-v='{einheit}-{mass}'>" + eroeffnungen_tabelle(partien) + "</div>")
    finally:
        BEW_EINHEIT, BEW_MASS = alt
    teile.append(f"<style>.bewv{{display:none}}.bewv[data-v='{alt[0]}-{alt[1]}']{{display:block}}"
                 + "".join(f"body[data-bew='{v}'] .bewv{{display:none}}body[data-bew='{v}'] .bewv[data-v='{v}']{{display:block}}"
                           for v in ("gewinn-mittel", "gewinn-median", "cp-mittel", "cp-median"))
                 + (".bm-median{display:none}" if alt[1] != "median" else ".bm-mittel{display:none}")
                 + "body[data-bew$='-mittel'] .bm-median{display:none!important}body[data-bew$='-mittel'] .bm-mittel{display:revert!important}"
                 + "body[data-bew$='-median'] .bm-mittel{display:none!important}body[data-bew$='-median'] .bm-median{display:revert!important}"
                 + "</style>")

    # --- 2. Quote nach Ergebnis des Checks ---
    gruppen = [("✗ Du bist abgewichen", "abweichung", "#c62828"),
               ("? Gegner spielte Neuerung", "luecke", "#2e7d32"),
               ("✓ Repertoire zu Ende gespielt", "ok", "#1565c0")]
    zeilen, balken, farben = [], [], []
    for name, st, farbe in gruppen:
        liste = [e for e in partien if e["ergebnis_check"]["status"] == st]
        anz, punkte, zeile = quote_zeile(name, liste, farbe)
        zeilen.append(zeile)
        if anz:
            balken.append((name[2:], punkte, f"{name[2:]}: {punkte:.0f} % aus {anz} Partien"))
            farben.append(farbe)
    _, _, gesamt = quote_zeile("Alle", partien)
    teile.append("<h3>Punkteausbeute nach Verlauf der Eröffnung</h3>"
                 "<p class='hinweis'>Punkte = Siege + ½ Remis, in Prozent.</p>")
    teile.append(balken_svg(balken, 100, farben, lambda v: f"{v:.0f} %"))
    teile.append(f"<table>{kopf_quote}{''.join(zeilen)}{gesamt}</table>")

    # --- 3. Quote nach Tiefe ---
    stufen = [(0, 2, "0–2"), (3, 4, "3–4"), (5, 6, "5–6"), (7, 8, "7–8"),
              (9, 10, "9–10"), (11, 12, "11–12"), (13, 999, "13+")]
    zeilen, balken = [], []
    for von, bis, name in stufen:
        liste = [e for e in partien if von <= int(tiefe(e)) <= bis]
        if not liste:
            continue
        anz, punkte, zeile = quote_zeile(f"{name} Züge", liste, gesamt_n=len(partien))
        zeilen.append(zeile)
        if anz:
            balken.append((name, punkte, f"{name} Züge: {punkte:.0f} % aus {anz} Partien"))
    teile.append("<h3>Punkteausbeute nach Repertoire-Tiefe</h3>"
                 "<p class='hinweis'>Gruppiert danach, wie viele Züge die Partie im Repertoire blieb. "
                 "Kleine Gruppen (wenige Partien) schwanken stark.</p>")
    teile.append(balken_svg(balken, 100, "#607d8b", lambda v: f"{v:.0f} %", y_titel="Punkte"))
    teile.append("<table><tr><th></th><th>Partien</th><th>Anteil</th><th>Siege</th><th>Remis</th><th>Niederl.</th>"
                 f"<th>Punkte</th></tr>{''.join(zeilen)}</table>")

    # --- 4. Verlauf der Eröffnung nach Zeitformat ---
    reihenfolge = [n for _, n in ZEITFORMATE] + ["Sonstige"]
    nach_format = {}
    for e in partien:
        nach_format.setdefault(zeitformat(e), []).append(e)
    status_liste = [("abweichung", "abgewichen", "#c62828"), ("luecke", "Neuerung", "#2e7d32"),
                    ("ok", "zu Ende gespielt", "#1565c0")]
    balken, tab = [], []
    for fmt_name in reihenfolge:
        liste = nach_format.get(fmt_name)
        if not liste:
            continue
        anz = len(liste)
        zahlen = [sum(1 for e in liste if e["ergebnis_check"]["status"] == st) for st, _, _ in status_liste]
        balken.append((f"{fmt_name} ({anz})", [z / anz for z in zahlen],
                       [f"{fmt_name}: {lab} {z} von {anz} ({z/anz*100:.0f} %)"
                        for z, (_, lab, _) in zip(zahlen, status_liste)]))
        erg = [eigenes_ergebnis(e) for e in liste]
        gewertet = sum(1 for x in erg if x)
        punkte = (erg.count("S") + 0.5 * erg.count("R")) / gewertet * 100 if gewertet else 0
        tab.append(f"<tr><td>{fmt_name}</td><td>{anz}</td>"
                   + "".join(f"<td>{z} <span class='n'>({z/anz*100:.0f} %)</span></td>" for z in zahlen)
                   + f"<td>{beide([tiefe(e) for e in liste])}</td><td><b>{punkte:.0f} %</b></td></tr>")
    teile.append("<h3>Verlauf der Eröffnung nach Zeitformat</h3>"
                 "<p class='hinweis'>Anteil der Partien, in denen du abgewichen bist, der Gegner eine "
                 "Neuerung spielte oder du dein Repertoire zu Ende gespielt hast. In Klammern: Anzahl Partien.</p>"
                 "<div class='legende'>" + "".join(f"<i style='background:{f}'></i>{lab}"
                                                  for _, lab, f in status_liste) + "</div>")
    teile.append(gestapelt_svg(balken, [f for _, _, f in status_liste]))
    teile.append("<table><tr><th>Zeitformat</th><th>Partien</th><th>abgewichen</th><th>Neuerung</th>"
                 "<th>zu Ende</th><th>" + beide_titel("Ø Tiefe", "Median Tiefe") + "</th><th>Punkte</th></tr>"
                 + "".join(tab) + "</table>")

    return ('<details class="auswertung" open><summary>Auswertung</summary>'
            + "".join(teile_vorne + teile) + "</details>")


def bewertung_html(e):
    """Zeile mit den Bewertungen an den drei Messpunkten (aus deiner Sicht)."""
    teile = []
    for mp, name in MESSPUNKTE:
        w, herkunft = bewertung(e, mp, quelle=True)
        ply = messpunkt_ply(e, mp)
        kurz = {"rep": "Ende Repertoire", "z10": f"Zug {BEWERTUNG_NACH_ZUG}", "li": "Ende Eröffnung"}[mp]
        if ply > 0:
            kurz += f" ({(ply + 1) // 2}.)" if mp != "z10" else ""
        if w is None:
            teile.append(f'<span class="bw leer">{kurz}: –</span>')
        else:
            w = 0.0 if round(w, 2) == 0 else w
            klasse = "plus" if w >= 0 else "minus"
            quelle_txt = "Lichess-Analyse" if herkunft == "lichess" else f"dein Stockfish ({ANALYSE_ZEIT:g} s)"
            teile.append(f'<span class="bw" title="{quelle_txt}">{kurz}: '
                         f'<b class="{klasse}">{w:+.2f}</b>{"" if herkunft == "lichess" else "*"}</span>')
    return '<div class="bewertungen">' + " · ".join(teile) + "</div>"


_ZK_RX = [re.compile(r"\[[^\]]*\]"), re.compile(r"\{[^}]*\}"), re.compile(r"\$\d+")]


def zug_kette(pgn, n=30):
    """Die ersten n Halbzüge als „e4 c5 Nf3 …“ (ohne Nummern, x, +, #) – für die Zugfolgen-Suche im Bericht."""
    t = pgn
    for rx in _ZK_RX:
        t = rx.sub(" ", t)
    while "(" in t:                                  # Varianten (auch verschachtelt) entfernen
        neu = re.sub(r"\([^()]*\)", " ", t)
        if neu == t:
            break
        t = neu
    zuege = []
    for tok in t.split():
        tok = re.sub(r"^\d+\.+", "", tok)
        if not tok or tok in ("1-0", "0-1", "1/2-1/2", "*") or tok[0].isdigit() and "." in tok:
            continue
        tok = re.sub(r"[x+#!?=]", "", tok).replace("0", "O")
        if tok:
            zuege.append(tok)
        if len(zuege) >= n:
            break
    return " ".join(zuege)


def baue_html(user, daten, lauf_info, repertoires=None, auswertung=None, eingeklappt=False):
    partien = sorted(daten["partien"].values(), key=lambda e: e["zeit_ms"], reverse=True)
    zaehl = defaultdict(int)
    for e in partien:
        zaehl[e["ergebnis_check"]["status"]] += 1

    def esc(x):
        return html.escape(str(x))

    # Eröffnungsvariante je Partie (wie Startseite/Bewertung: tiefste Namensstufe mit ≥ 10 Partien je Farbe)
    gruppe_von, gruppen_n = {}, defaultdict(int)
    for (farbe_, name_), gl in eroeffnungen_zuordnen(partien).items():
        for e_ in gl:
            gruppe_von[id(e_)] = name_
        gruppen_n[(farbe_, name_)] = len(gl)

    def op_name(e_):
        return eroeffnung_name(e_)

    schluessel_von = {id(e_): k_ for k_, e_ in daten["partien"].items()}

    # Zähler je Partie (siehe WDH): Neuerung und Repertoire-Ende wie in den Ranglisten, Abweichung je Stellung
    if WDH["daten"] is not daten and repertoires is not None:
        neuerungen_ranking(daten, repertoires)
        ende_ranking(daten, repertoires)
    abw_listen = defaultdict(list)
    for e_ in partien:
        c_ = e_["ergebnis_check"]
        if c_["status"] == "abweichung" and c_.get("fen"):
            abw_listen[(e_["farbe"], c_["fen"])].append(e_)
    abw = {}
    for liste_ in abw_listen.values():
        for i_, e_ in enumerate(sorted(liste_, key=lambda x: x["zeit_ms"]), 1):
            abw[id(e_)] = (i_, len(liste_))

    def wiederholung_html(e_):
        st_ = e_["ergebnis_check"]["status"]
        quelle_ = {"luecke": ("l", WDH["l"] if WDH["daten"] is daten else {}, NEUERUNG_MIN),
                   "ok": ("o", WDH["o"] if WDH["daten"] is daten else {}, ENDE_MIN),
                   "abweichung": ("a", abw, NEUERUNG_MIN)}.get(st_)
        if not quelle_ or id(e_) not in quelle_[1]:
            return ""
        art_, tab_, schwelle_ = quelle_
        n_, ges_ = tab_[id(e_)]
        text_ = {"l": "Neuerung:", "a": "Abweichung:", "o": "Repertoire-Ende:"}[art_]
        titel_ = {"l": "Das wievielte Mal ein Gegner hier diese Neuerung gespielt hat (bis einschließlich dieser Partie). "
                       "Hervorgehoben, wenn sie so oft vorkommt, dass sie unter „Neuerungen & Repertoire-Ende“ steht.",
                  "a": "Das wievielte Mal du in dieser Stellung vom Repertoire abgewichen bist (bis einschließlich dieser Partie). "
                       "Hervorgehoben ab derselben Schwelle wie die Neuerungen.",
                  "o": "Das wievielte Mal der Gegner nach dem Ende deines Repertoires diesen Zug gespielt hat (bis einschließlich "
                       "dieser Partie). Hervorgehoben, wenn er unter „Neuerungen & Repertoire-Ende“ steht."}[art_]
        return (f'<div class="wdh{" oft" if ges_ >= schwelle_ else ""}" data-g="{ges_}" title="{titel_}">{text_} {n_}×</div>')
    zeilen = []
    for nr, e in enumerate(partien):
        c = e["ergebnis_check"]
        st = c["status"]
        datum = datetime.fromtimestamp(e["zeit_ms"] / 1000).strftime("%d.%m.%Y %H:%M") if e["zeit_ms"] else "?"
        badges = ""
        if e.get("neu_in_lauf") == lauf_info["lauf_id"]:
            badges += '<span class="badge neu">neu</span>'
        if e.get("geaendert_in_lauf") == lauf_info["lauf_id"]:
            badges += f'<span class="badge geaendert">geändert (vorher: {esc(e.get("vorheriger_status",""))})</span>'

        if st == "abweichung":
            symbol, klasse = "✗", "x"
            detail = (f'{esc(c["verlauf"])} → <b>{esc(c["zugnr"])} {esc(c["gespielt"])}</b> gespielt '
                      f'<span class="soll">(Repertoire: {esc(", ".join(c["erwartet"]))})</span>')
            link = c["link_stelle"]
        elif st == "luecke":
            symbol, klasse = "?", "q"
            detail = (f'{esc(c["verlauf"])} → Gegner spielte <b>{esc(c["zugnr"])} {esc(c["gespielt"])}</b> '
                      f'<span class="soll">(Repertoire kennt: {esc(", ".join(c["erwartet"]))})</span>')
            link = c["link_stelle"]
        elif st == "ok":
            symbol, klasse = "✓", "ok"
            detail = f'{c["halbzuege"]} Halbzüge im Repertoire – {esc(c.get("hinweis",""))}'
            link = c.get("link_stelle") or e["link"]   # Stellung am Ende deiner Vorbereitung
        else:
            symbol, klasse = "–", "na"
            detail = "Startstellung nicht im Repertoire"
            link = e["link"]

        if st == "luecke":
            # Link zur Stellung NACH dem neuen Gegnerzug (wie im Diagramm)
            link = stellen_link(e["link"], e["farbe"] == "Weiß", c["halbzuege"] + 1)
        # Bis zu welchem Zug ging es im Repertoire?
        n = c.get("halbzuege", 0)
        if st in ("abweichung", "luecke"):
            zug_info = f'<span class="zugnr">Zug {n // 2 + 1}</span>'
        elif st == "ok" and n > 0:
            zug_info = f'<span class="zugnr">bis Zug {(n - 1) // 2 + 1}</span>'
        else:
            zug_info = ""

        plattform = "Chess.com" if e.get("plattform") == "chesscom" else "Lichess"
        bild = ""
        if st in ("abweichung", "luecke", "ok") and nr < DIAGRAMME_ANZAHL:
            svg = stellung_svg(e, c)
            if svg:
                bild = f'<a class="bild" href="{esc(link)}" target="_blank" title="auf {plattform} ansehen">{svg}</a>'
        elif st in ("abweichung", "luecke", "ok") and id(e) in schluessel_von:
            # ältere Partien: Diagramm erst beim Hinscrollen vom Programm holen (hält die HTML klein)
            bild = (f'<a class="bild spaeter" href="{esc(link)}" target="_blank" title="auf {plattform} ansehen" '
                    f'data-id="{esc(schluessel_von[id(e)])}"></a>')

        zeilen.append(f"""
<div class="partie {klasse}" data-k="{esc(e.get("id") or schluessel_von.get(id(e), ""))}" data-f="{'w' if e["farbe"] == "Weiß" else 's'}" data-er="{esc(gruppe_von.get(id(e), "?"))}" data-op="{esc(op_name(e))}" data-z="{esc(zug_kette(e.get("pgn", "")))}">{bild}
  <div class="kopf"><span class="sym" title="geprüft am {esc(c.get("geprueft_am",""))}">{symbol}</span> {zug_info} {esc(datum)} · {esc(e["farbe"])} vs <b>{esc(e["gegner"])}</b>
    · {esc(e["ergebnis"])} · {esc(e.get("tempo",""))} {badges}
    {"" if bild else f'<a class="li" href="{esc(link)}" target="_blank" title="auf {plattform} ansehen">{LINK_SVG}</a>'}</div>
  {wiederholung_html(e)}
  <div class="oplabel"><span class="op" data-f="{'w' if e["farbe"] == "Weiß" else 's'}" data-er="{esc(gruppe_von.get(id(e), "?"))}" title="Alle Partien dieser Eröffnungsvariante in dieser Farbe zeigen">{esc(op_name(e))}</span></div>
  <div class="detail">{detail}</div>
  {bewertung_html(e) if bild else ""}
  <div style="clear:both"></div>
</div>""")

    auswertung_html = auswertung if auswertung is not None else baue_auswertung(daten, repertoires)
    if eingeklappt:
        auswertung_html = auswertung_html.replace('<details class="auswertung" open>',
                                                  '<details class="auswertung">', 1)
    return f"""<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8">
<title>Partien-Check {esc(user)}</title>
<style>
 body {{ font-family: system-ui, Segoe UI, sans-serif; background:#f5f5f5; color:#222;
        max-width: 1000px; margin: 1.5rem auto; padding: 0 1rem; }}
 h1 {{ font-size: 1.4rem; margin-bottom: .2rem; }}
 .stand {{ color:#666; margin-bottom: 1rem; }}
 .summe span {{ display:inline-block; margin-right:1.2rem; font-weight:600; }}
 .filter {{ margin: 1rem 0; padding:.6rem; background:#fff; border-radius:6px; }}
 .filter label {{ margin-right: 1rem; cursor:pointer; }}
 .pfilter {{ display:flex; align-items:center; gap:.4rem; flex-wrap:wrap; }}
 .pfilter select {{ max-width: 420px; padding:3px; }}
 .seg {{ display:inline-flex; border:1px solid #ccc; border-radius:6px; overflow:hidden; }}
 .seg button {{ border:0; background:#fff; color:#222; padding:3px 10px; cursor:pointer; font:inherit; }}
 .seg button + button {{ border-left:1px solid #ccc; }}
 .seg button.akt {{ background:#1565c0; color:#fff; }}
 tr.erzeile {{ cursor:pointer; }}  tr.erzeile:hover td {{ background:#e8eef9; }}
 .oplabel {{ margin:.25rem 0 .1rem; }}
 .op {{ font-size:.85rem; color:#666; cursor:pointer; border-bottom:1px dotted #aaa; }}
 .op:hover {{ color:#1565c0; border-bottom-color:#1565c0; }}
 .partie {{ background:#fff; border-left: 5px solid #bbb; border-radius:4px;
           padding:.6rem .8rem; margin:.5rem 0; }}
 .partie.x  {{ border-color:#c62828; }}  .partie.x .sym  {{ color:#c62828; }}
 .partie.q  {{ border-color:#2e7d32; }}  .partie.q .sym  {{ color:#2e7d32; }}
 .partie.ok {{ border-color:#1565c0; }}  .partie.ok .sym {{ color:#1565c0; }}
 .sym {{ font-weight:bold; font-size:1.1rem; }}
 .auswertung {{ background:#fff; border-radius:6px; padding:.6rem 1rem 1rem; margin:1rem 0; }}
 .auswertung > summary {{ font-weight:600; font-size:1.1rem; cursor:pointer; }}
 h2 {{ font-size:1.15rem; margin:1.5rem 0 .3rem; }}
 h3 {{ font-size:1rem; margin:1.4rem 0 .2rem; }}
 .hinweis {{ color:#777; font-size:.8rem; margin:.1rem 0 .5rem; }}
 .chart {{ width:100%; max-width:640px; display:block; }}
 h4.tab-titel {{ margin:1rem 0 .3rem; font-size:.95rem; }} h4.tab-titel .n {{ font-weight:400; color:#777; }}
 .chart .grid {{ stroke:#eee; }}  .chart .base {{ stroke:#999; }}
 .chart .ax {{ font-size:11px; fill:#777; }}  .chart .val {{ font-size:11px; fill:#333; }}
 .chart .bar:hover path, .chart .bar:hover rect {{ opacity:.8; }}
 .chart .seg {{ font-size:11px; font-weight:600; }}
 table {{ border-collapse:collapse; font-size:.85rem; margin:.4rem 0; }}
 th, td {{ padding:3px 10px; text-align:right; border-bottom:1px solid #eee; }}
 th:first-child, td:first-child {{ text-align:left; }}
 .n {{ color:#999; font-size:.75rem; }}
 .dot {{ display:inline-block; width:10px; height:10px; border-radius:2px; margin-right:6px; }}
 .rang {{ border-top:1px solid #eee; padding:.6rem 0; }}
 .rangnr {{ float:left; width:2.2rem; font-size:1.3rem; font-weight:700; color:#2e7d32; }}
 .rangnr.ende {{ color:#1565c0; }}
 .weiter {{ font-size:.85rem; color:#444; margin:.2rem 0; }}
 .rangbild {{ float:left; margin-right:1rem; line-height:0; }}
 .rangbild svg {{ width:220px; height:220px; }}
 .rangkopf {{ margin-bottom:.3rem; }}
 .bewertungen {{ font-size:.85rem; margin-top:.35rem; color:#555; }}
 .bewertungen .plus {{ color:#00897b; }}  .bewertungen .minus {{ color:#e65100; }}
 .bewertungen .leer {{ color:#aaa; }}
 .mini {{ height:10px; background:#607d8b; border-radius:2px; }}
 .zugnr {{ font-weight:600; margin:0 .2rem; }}
 .partie .kopf a.li {{ float:right; font-size:.85rem; }}
 .wdh {{ font-size:.85rem; color:#666; margin-top:.25rem; }}
 .wdh.oft {{ color:#c62828; font-weight:600; }}
 .kopf a {{ float:right; color:#1565c0; }}
 .bild {{ float:left; margin:0 1rem .3rem 0; line-height:0; }}
 .bild svg {{ width:340px; height:340px; border-radius:4px; }}
 .bild.spaeter:empty {{ width:340px; height:340px; border-radius:4px; background:#e8e8e8; }}
 .legende {{ font-size:.8rem; color:#666; margin:.3rem 0 1rem; }}
 .legende i {{ display:inline-block; width:12px; height:12px; vertical-align:middle; margin:0 .2rem 0 .8rem; }}
 .detail {{ font-size:.9rem; margin-top:.25rem; }}
 .partie.zf-aus {{ display:none!important; }}
 .soll {{ color:#555; }}
 .meta {{ color:#999; font-size:.75rem; margin-top:.2rem; }}
 .badge {{ font-size:.85rem; font-weight:600; margin-left:.3rem; }}
 .badge.neu {{ color:#1565c0; }}
 .badge.geaendert {{ color:#6a1b9a; }}
</style></head><body>
<h1>Partien-Check – {esc(user)}</h1>
<div class="stand">Letzter Lauf: {esc(lauf_info["zeit"])} · {esc(lauf_info["text"])}</div>
<div class="summe">
  <span>{len(partien)} Partien</span>
  <span style="color:#c62828">✗ {zaehl["abweichung"]} Abweichungen</span>
  <span style="color:#2e7d32">? {zaehl["luecke"]} Neuerungen</span>
  <span style="color:#1565c0">✓ {zaehl["ok"]} Repertoire zu Ende</span>
</div>
{auswertung_html}
<h2>Partien</h2>
<div class="legende">Diagramme:<i style="background:#c62828"></i>dein abweichender Zug
  <i style="background:#15781B"></i>Zug laut Repertoire
  <i style="background:#cdd26a"></i>neuer Gegnerzug bzw. letzter Repertoire-Zug
  · „Zug X“ = Zugnummer der Abweichung/Neuerung bzw. letzter Repertoire-Zug
  · Bewertungen aus deiner Sicht in Bauern, * = von deinem Stockfish statt Lichess-Analyse
  (Zahl in Klammern = Zugnummer des Messpunkts)</div>
<div class="filter">
  Anzeigen:
  <label><input type="checkbox" data-k="x" checked> ✗ Abweichungen</label>
  <label><input type="checkbox" data-k="q" checked> ? Neuerungen</label>
  <label><input type="checkbox" data-k="ok" checked> ✓ Repertoire zu Ende</label>
  <label><input type="checkbox" data-k="na" checked> – nicht im Repertoire</label>
</div>
<div class="filter pfilter">
  Farbe: <span class="seg"><button type="button" data-f="" class="akt">beide</button><button type="button" data-f="w">♔ Weiß</button><button type="button" data-f="s">♚ Schwarz</button></span>
  &nbsp; Eröffnung: <select id="erwahl"><option value="">alle</option></select>
  <span id="pzahl" class="n"></span>
</div>
{''.join(zeilen) if zeilen else '<p>Noch keine Partien geprüft.</p>'}
<script>
 (function(){{
   const N = {json.dumps({f"{'w' if f == 'Weiß' else 's'}|{n}": z for (f, n), z in gruppen_n.items()}, ensure_ascii=False)};
   let farbe = '', wahl = '';
   const UEB = ' (übrige)';
   const UEBRIGE = 'Übrige';                     // Anzeige (Wert bleibt deutsch)
   const sel = document.getElementById('erwahl');
   function optionen() {{
     const summe = {{}};
     for (const k in N) {{ const i = k.indexOf('|'), f = k.slice(0, i), n = k.slice(i + 1);
       if (!farbe || f === farbe) summe[n] = (summe[n] || 0) + N[k]; }}
     const liste = Object.keys(summe).sort((a, b) => summe[b] - summe[a] || a.localeCompare(b));
     if (wahl && !(wahl in summe)) wahl = '';      // gibt es in dieser Farbe nicht -> Filter aufheben
     sel.innerHTML = '';
     const o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'alle Eröffnungen'; sel.appendChild(o0);
     liste.forEach(n => {{ const o = document.createElement('option'); o.value = n;
       o.textContent = (n === 'Übrige' ? UEBRIGE : n.replace(/ [(]übrige[)]$/, UEB)) + (summe[n] ? ' (' + summe[n] + ')' : ''); sel.appendChild(o); }});
     sel.value = wahl;
   }}
   function passt(el) {{
     if (farbe && el.dataset.f !== farbe) return false;
     if (!wahl) return true;
     if (el.dataset.er === wahl) return true;
     const basis = wahl.replace(/ [(]übrige[)]$/, '');          // Rückfall: Name beginnt so
     return !N[(el.dataset.f) + '|' + wahl] && (el.dataset.op === basis || el.dataset.op.startsWith(basis + ':')
            || el.dataset.op.startsWith(basis + ','));
   }}
   function anwenden() {{
     const an = {{}}; document.querySelectorAll('.filter input[data-k]').forEach(cb => an[cb.dataset.k] = cb.checked);
     let n = 0, alle = 0;
     document.querySelectorAll('.partie').forEach(el => {{
       const k = ['x', 'q', 'ok', 'na'].find(c => el.classList.contains(c));
       const zeigen = (k === undefined || an[k] !== false) && passt(el);
       el.style.display = zeigen ? '' : 'none'; alle++; if (zeigen) n++; }});
     document.getElementById('pzahl').textContent = (farbe || wahl) ? n + ' von ' + alle + ' Partien' : '';
   }}
   document.querySelectorAll('.filter input[data-k]').forEach(cb => cb.addEventListener('change', anwenden));
   document.querySelectorAll('.pfilter .seg button').forEach(b => b.addEventListener('click', () => {{
     farbe = b.dataset.f; document.querySelectorAll('.pfilter .seg button').forEach(x => x.classList.toggle('akt', x === b));
     optionen(); anwenden(); }}));
   sel.addEventListener('change', () => {{ wahl = sel.value; anwenden(); }});
   window.lcFilter = function (f, name) {{
     farbe = f || ''; wahl = name || '';
     document.querySelectorAll('.pfilter .seg button').forEach(x => x.classList.toggle('akt', x.dataset.f === farbe));
     optionen(); anwenden();
     const pf = document.querySelector('.pfilter'); if (pf) {{ pf.scrollIntoView({{block: 'start'}}); window.scrollBy(0, -60); }}
   }};
   document.querySelectorAll('.op').forEach(o => o.addEventListener('click', () => window.lcFilter(o.dataset.f, o.dataset.er)));
   document.querySelectorAll('tr.erzeile, g.erpunkt').forEach(a => a.addEventListener('click', ev => {{ ev.preventDefault();
     (window.lcZuFilter || window.lcFilter)(a.dataset.f, a.dataset.er); }}));
   function erFarbe(f) {{
     document.querySelectorAll('.erfarbe .seg button').forEach(b => b.classList.toggle('akt', b.dataset.f === f));
     document.querySelectorAll('.ertab').forEach(t => t.hidden = t.dataset.f !== f);
     try {{ localStorage.setItem('eroeff-farbe', f); }} catch (e) {{}}
   }}
   document.querySelectorAll('.erfarbe .seg button').forEach(b => b.addEventListener('click', () => erFarbe(b.dataset.f)));
   try {{ const gf = localStorage.getItem('eroeff-farbe'); if (gf === 'w' || gf === 's') erFarbe(gf); }} catch (e) {{}}
   optionen(); anwenden();
 }})();
</script>
{TABELLEN_SORT_SKRIPT}
</body></html>
"""


# ----------------------------------------------------------------------
def _bericht_signatur(rep_sig, args):
    """Fingerabdruck aller Eingaben des Berichts außer den Partien selbst."""
    import hashlib
    h = hashlib.sha1(f"{rep_sig}|{datetime.now():%Y-%m-%d}|{PRUEF_VERSION}".encode())
    for k in sorted(globals()):
        v = globals()[k]
        # nur einfache Einstellungen; Wörterbücher sind hier Zwischenspeicher, die sich im Lauf ändern (z. B. WDH)
        if k.isupper() and isinstance(v, (str, int, float, bool, list, tuple, type(None))):
            try:
                h.update(f"{k}={json.dumps(v, sort_keys=True, default=str)}\n".encode())
            except Exception:
                h.update(f"{k}={v!r}\n".encode())
    h.update(repr(sorted((k, str(v)) for k, v in vars(args).items())).encode())
    try:
        # Im gebauten Programm ist das Modul eingebettet (keine Datei) – dann der Quelltext aus linecache
        import linecache
        zeilen = linecache.cache.get(__file__, (0, None, None))[2]
        h.update("".join(zeilen).encode("utf-8") if zeilen else Path(__file__).read_bytes())
    except Exception:
        pass
    return h.hexdigest()


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

    p = argparse.ArgumentParser(description="Prüft Lichess-Partien gegen dein Repertoire.")
    p.add_argument("--user", "-u", default=BENUTZERNAME)
    p.add_argument("--chesscom", default=CHESSCOM_NAME, help="Chess.com-Name (zusätzlich dessen Partien prüfen)")
    p.add_argument("--en-croissant", default=EN_CROISSANT_ORDNER,
                   help="Dokumente-Ordner von En Croissant")
    p.add_argument("--weiss", "-w", help="statt En Croissant: PGN mit Weiß-Repertoire")
    p.add_argument("--schwarz", "-s", help="statt En Croissant: PGN mit Schwarz-Repertoire")
    p.add_argument("--ordner", default=AUSGABE_ORDNER, help="Ordner für Bericht und Daten")
    p.add_argument("--neu-pruefen", "-r", action="store_true",
                   help="bereits gespeicherte Partien gegen das aktuelle Repertoire neu prüfen")
    p.add_argument("--tage", type=int, default=0,
                   help="mit --neu-pruefen: nur Partien der letzten X Tage neu prüfen")
    p.add_argument("--offline", action="store_true", help="keine neuen Partien laden")
    p.add_argument("--ab-ms", type=int, default=0,
                   help="ältere Partien ab diesem Zeitpunkt (ms) nachladen, falls noch nicht geladen")
    p.add_argument("--schnell", "-q", action="store_true",
                   help="nur neue Partien laden und abgleichen – ohne Stockfish, Lichess-Bewertungen "
                        "und neue Auswertung (Auswertung eingeklappt)")
    p.add_argument("--ohne-stockfish", action="store_true",
                   help="diesmal keine lokale Stockfish-Bewertung")
    p.add_argument("--bewertungen-neu", action="store_true",
                   help="Bewertungen für bisher nicht analysierte Partien erneut von Lichess holen "
                        "(z. B. nachdem du dort Analysen angefordert hast)")
    p.add_argument("--partien", help="(zum Testen) neue Partien aus lokaler PGN statt Lichess")
    p.add_argument("--nicht-oeffnen", action="store_true", help="Bericht nicht im Browser öffnen")
    p.add_argument("--suche", help='Stellung in allen En-Croissant-Dateien suchen, z. B. --suche "1.e4 d5"')
    args = p.parse_args()

    interaktiv = len(sys.argv) == 1

    def ende(code=0):
        if interaktiv:
            input("\nEnter zum Beenden ...")
        sys.exit(code)

    try:
        user = args.user
        if args.suche:
            diagnose_stellung(en_croissant_ordner(args.en_croissant), args.suche)
            return
        if interaktiv:
            antwort = input("Schnell (nur neue Partien abgleichen, ohne Stockfish und Auswertung) "
                            "oder vollständig? (s = schnell, Enter = vollständig): ").strip().lower()
            args.schnell = antwort in ("s", "schnell")
            if not args.schnell:
                antwort = input("Bereits gespeicherte Partien gegen das aktuelle Repertoire "
                                "neu prüfen? (j/N): ").strip().lower()
                args.neu_pruefen = antwort in ("j", "ja", "y")

        # Repertoires laden
        repertoires = {}
        if args.weiss or args.schwarz:
            quellen = [(Path(p.strip().strip('"')), f, Path(p).stem)
                       for f, p in ((chess.WHITE, args.weiss), (chess.BLACK, args.schwarz)) if p]
        else:
            ec = en_croissant_ordner(args.en_croissant)
            quellen = finde_repertoires(ec, NUR_DATEIEN)
            if not quellen:
                raise SystemExit(f"In {ec} gibt es keine Dateien vom Typ 'Repertoire'.")
        for pfad, farbe, name in quellen:
            if not pfad.is_file():
                raise SystemExit(f"Repertoire-Datei nicht gefunden: {pfad}")
            repertoires[farbe] = lade_repertoire(pfad, repertoires.get(farbe))
            print(f"Repertoire ({'Weiß' if farbe == chess.WHITE else 'Schwarz'}): {name}")

        ordner = Path(args.ordner.strip('"')) if args.ordner else Path.cwd()
        ordner.mkdir(parents=True, exist_ok=True)
        daten_pfad = neu_name(ordner, f"lichess_check_{user}_data.json", f"lichess_check_{user}_daten.json")
        html_pfad = ordner / f"lichess_check_{user}.html"
        daten = lade_daten(daten_pfad)
        lauf_id = datetime.now().strftime("%Y%m%d%H%M%S%f")

        # --- 1. Alte Partien neu prüfen ---
        # Nutzer (2026-12-08): nur nötig, wenn sich das Repertoire (oder die Auswahl) geändert hat – dann aber automatisch.
        import hashlib
        sig_h = hashlib.sha1(PRUEF_VERSION.encode())
        for f_ in sorted(repertoires):
            for schl in sorted(repertoires[f_]):
                sig_h.update(f"{int(f_)}|{schl}|{','.join(sorted(m.uci() for m in repertoires[f_][schl]))}\n".encode())
        rep_sig = sig_h.hexdigest()
        rep_geaendert = daten.get("rep_sig") != rep_sig
        if daten["partien"] and not args.partien:
            if rep_geaendert and not args.neu_pruefen:
                print("Repertoire geändert – gespeicherte Partien werden neu geprüft.")
                args.neu_pruefen, args.tage = True, 0
            elif args.neu_pruefen and not rep_geaendert:
                print("Repertoire unverändert – gespeicherte Partien müssen nicht neu geprüft werden.")
                args.neu_pruefen = False
        daten["rep_sig"] = rep_sig
        anzahl_neu_geprueft = anzahl_geaendert = 0
        if args.neu_pruefen and daten["partien"]:
            grenze = 0
            if args.tage:
                grenze = int((datetime.now(timezone.utc) - timedelta(days=args.tage)).timestamp() * 1000)
            for e in daten["partien"].values():
                if e.get("zeit_ms", 0) < grenze or e.get("farbe_code") not in repertoires:
                    continue
                alt = e["ergebnis_check"]["status"]
                e["ergebnis_check"] = pruefe_eintrag(e, repertoires)
                anzahl_neu_geprueft += 1
                if e["ergebnis_check"]["status"] != alt:
                    e["geaendert_in_lauf"] = lauf_id
                    e["vorheriger_status"] = {"abweichung": "Abweichung", "luecke": "Lücke",
                                              "ok": "OK", "nicht_im_rep": "nicht im Rep."}.get(alt, alt)
                    anzahl_geaendert += 1
            print(f"{anzahl_neu_geprueft} gespeicherte Partien neu geprüft, "
                  f"{anzahl_geaendert} mit geändertem Ergebnis.")

        # --- 2. Neue Partien holen und prüfen ---
        anzahl_neue = 0
        if not args.offline:
            if args.partien:
                pgn_text = Path(args.partien).read_text(encoding="utf-8-sig", errors="replace")
            else:
                seit = daten["letzte_partie_ms"] + 1000 if daten["letzte_partie_ms"] else 0
                pgn_text = lade_lichess(user, seit, ERSTER_LAUF_ANZAHL, TEMPO, NUR_GEWERTET)
            # ältere Partien nachladen, wenn der gewählte Zeitraum vor der ältesten geladenen Partie beginnt
            texte = [(pgn_text, lauf_id)]
            cc = (args.chesscom or "").strip()
            if cc and not args.partien:
                texte.append((lade_chesscom(cc, daten.get("letzte_cc_ms") or 0, ERSTER_LAUF_ANZAHL, TEMPO), lauf_id))
            aeltestes = daten.get("aeltestes_ms") or min((e["zeit_ms"] for e in daten["partien"].values()
                                                          if e.get("zeit_ms")), default=0)
            if args.ab_ms and aeltestes and args.ab_ms < aeltestes - 1000 and not args.partien:
                texte.append((lade_lichess(user, args.ab_ms, 0, TEMPO, NUR_GEWERTET, bis_ms=aeltestes - 1), 0))
                daten["aeltestes_ms"] = args.ab_ms
            for pgn_text, lauf_marke in texte:
              f = io.StringIO(pgn_text)
              while True:
                  spiel = chess.pgn.read_game(f)
                  if spiel is None:
                      break
                  h = spiel.headers
                  if h.get("Variant", "Standard") != "Standard" or "FEN" in h:
                      continue
                  ist_cc = "chess.com/" in h.get("Site", "")
                  ich = (cc if ist_cc else user).lower()
                  if h.get("White", "").lower() == ich:
                      farbe, gegner = chess.WHITE, h.get("Black", "?")
                  elif h.get("Black", "").lower() == ich:
                      farbe, gegner = chess.BLACK, h.get("White", "?")
                  else:
                      continue
                  zeit = partie_zeit_ms(h)
                  if ist_cc:
                      daten["letzte_cc_ms"] = max(daten.get("letzte_cc_ms") or 0, zeit)
                  else:
                      daten["letzte_partie_ms"] = max(daten["letzte_partie_ms"], zeit)
                  pid = partie_id(h)
                  if pid in daten["partien"] or farbe not in repertoires:
                      continue

                  exporter = chess.pgn.StringExporter(headers=True, variations=False, comments=False)
                  eintrag = {
                      "id": pid,
                      "link": h.get("Site", ""),
                      "zeit_ms": zeit,
                      "farbe": "Weiß" if farbe == chess.WHITE else "Schwarz",
                      "farbe_code": farbe,
                      "gegner": gegner,
                      "ergebnis": h.get("Result", "*"),
                      "tempo": h.get("Event", "").replace("Rated ", "").replace(" game", ""),
                      "pgn": spiel.accept(exporter),
                      "neu_in_lauf": lauf_marke,     # nachgeladene ältere Partien gelten nicht als neu
                  }
                  if ist_cc:
                      eintrag["plattform"] = "chesscom"
                  eintrag["ergebnis_check"] = pruefe_eintrag(eintrag, repertoires)
                  daten["partien"][pid] = eintrag
                  anzahl_neue += 1
            print(f"{anzahl_neue} Partien neu geladen und geprüft.")

        neu_bew = 0
        if not args.offline and not args.partien and not args.schnell:
            neu_bew += lade_bewertungen(daten) or 0
        if args.bewertungen_neu and not args.offline:
            neu_bew += lade_bewertungen(daten, alle_nochmal=True) or 0
        neu_lokal = 0
        if LOKALE_ANALYSE and not args.ohne_stockfish and not args.schnell:
            # vor dem Bericht nur die neuen Partien dieses Laufs (höchstens 30); alles Ältere danach in Portionen
            neu_lokal = lokale_analyse(daten, lambda: speichere_daten(daten_pfad, daten), nur_lauf=lauf_id, grenze=30) or 0

        try:
            eroeffnungen_ergaenzen(daten, ordner)
        except Exception as ex_:
            print(f"Eröffnungsnamen: {ex_}")
        speichere_daten(daten_pfad, daten)

        text = f"{anzahl_neue} neue Partien"
        if args.neu_pruefen:
            text += f", {anzahl_neu_geprueft} neu geprüft ({anzahl_geaendert} geändert)"
        # Auswertung: im Schnellmodus die zuletzt berechnete wiederverwenden
        aw_cache = neu_name(ordner, f"lichess_check_{user}_analysis.cache", f"lichess_check_{user}_auswertung.cache")
        if args.schnell:
            text += " (Schnellmodus)"
            if aw_cache.is_file():
                aw_stand = datetime.fromtimestamp(aw_cache.stat().st_mtime).strftime("%d.%m.%Y %H:%M")
                auswertung = aw_cache.read_text(encoding="utf-8").replace(
                    "<summary>Auswertung</summary>",
                    f"<summary>Auswertung <span class='hinweis'>(Stand {aw_stand} – im Schnellmodus "
                    f"nicht aktualisiert)</span></summary>", 1)
            else:
                auswertung = ('<details class="auswertung"><summary>Auswertung</summary><p class="hinweis">'
                              'Wird beim nächsten vollständigen Lauf berechnet.</p></details>')
        # Nutzer (2026-12-08): Bericht nur neu bauen, wenn sich etwas geändert haben kann – neue Partien, neue
        # Bewertungen, Repertoire, Einstellungen, Programmfassung oder ein neuer Tag (Wochen-/Zeitraumgrafiken).
        bericht_sig = _bericht_signatur(rep_sig, args)
        unveraendert = (not args.schnell and anzahl_neue == 0 and not neu_bew and not neu_lokal
                        and not anzahl_geaendert and not args.neu_pruefen and html_pfad.is_file() and aw_cache.is_file()
                        and daten.get("bericht_sig") == bericht_sig)
        if unveraendert:
            print("Nichts Neues (keine neuen Partien oder Bewertungen, Repertoire unverändert) – der Bericht bleibt.")
        else:
            if not args.schnell:
                auswertung = baue_auswertung(daten, repertoires)
                aw_cache.write_text(auswertung, encoding="utf-8")
            html_pfad.write_text(baue_html(user, daten, {
                "lauf_id": lauf_id, "zeit": datetime.now().strftime("%d.%m.%Y %H:%M"), "text": text,
            }, repertoires, auswertung=auswertung, eingeklappt=args.schnell), encoding="utf-8")
            print(f"Bericht aktualisiert: {html_pfad}")
            if not args.schnell:
                daten["bericht_sig"] = bericht_sig
                speichere_daten(daten_pfad, daten)

        # Nachanalyse für „Genauigkeit nach dem Repertoire“ erst nach dem Bericht (blockiert ihn nicht)
        if LOKALE_ANALYSE and not args.ohne_stockfish and not args.schnell:
            sp = lambda: speichere_daten(daten_pfad, daten)
            g = GENAU_MAX_PARTIEN
            n = lokale_analyse(daten, sp, genau="beide", grenze=g)            # ein Durchgang, eine Fortschrittszeile
            if n:
                speichere_daten(daten_pfad, daten)
                auswertung = baue_auswertung(daten, repertoires)
                aw_cache.write_text(auswertung, encoding="utf-8")
                html_pfad.write_text(baue_html(user, daten, {
                    "lauf_id": lauf_id, "zeit": datetime.now().strftime("%d.%m.%Y %H:%M"), "text": text,
                }, repertoires, auswertung=auswertung), encoding="utf-8")
                print("Bericht mit der Nachanalyse ergänzt.")

        if not args.nicht_oeffnen:
            import webbrowser
            webbrowser.open(html_pfad.resolve().as_uri())

    except SystemExit as e:
        if e.code not in (None, 0):
            print(e.code if isinstance(e.code, str) else "Abbruch.")
            ende(1)
        raise
    ende(0)


if __name__ == "__main__":
    main()
