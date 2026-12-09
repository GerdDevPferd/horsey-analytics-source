#!/usr/bin/env python3
"""
Repertoire-Check: findet Zugumstellungen in deinen En-Croissant-Repertoires.

Liest direkt alle Dateien, die in En Croissant als "Repertoire" angelegt sind
(Farbe wird automatisch erkannt; mehrere Dateien einer Farbe werden zusammen
geprüft, weil Zugumstellungen auch zwischen Dateien vorkommen).

Meldet pro Farbe:
  1. KONFLIKTE  – dieselbe Stellung, du bist am Zug, aber über verschiedene
                  Zugfolgen sind unterschiedliche eigene Züge festgelegt.
  2. LÜCKEN     – dieselbe Stellung kommt mehrfach vor, aber in einer Linie
                  endet die Vorbereitung, während es anderswo weitergeht.
  3. SEITENVARIANTEN – mehrere eigene Züge an derselben Stelle (evtl. gewollt).
  4. VERTEILTE GEGNERZÜGE (nur mit --alle) – zur Übersicht.
  5. DEINE ZÜGE AUS DEM ANDEREN REPERTOIRE – Stellungen, in denen du mit der anderen
     Farbe selbst einen Zug spielst, den dieses Repertoire dort nicht als Gegnerzug hat.
  6. ZUGUMSTELLUNGEN AUS DEINEN PARTIEN – Gegnerzüge aus deinen Lichess-Partien
     (Daten des Partien-Checks), die direkt in eine Stellung deines Repertoires führen,
     aber über eine Zugfolge, die dein Repertoire nicht kennt. Können übernommen werden.

Ergebnis: HTML-Bericht mit Diagrammen, öffnet sich im Browser.

Benutzung:
  Doppelklick                       -> alle En-Croissant-Repertoires prüfen
  python repertoire_check.py --alle -> zusätzlich verteilte Gegnerzüge zeigen
  python repertoire_check.py --fuellen -> Lücken ohne Nachfrage automatisch füllen
  python repertoire_check.py --uebernehmen -> Zugumstellungen aus deinen Lichess-Partien übernehmen
  python repertoire_check.py --namen-entfernen -> Eröffnungsnamen am Anfang der Zugkommentare löschen
  python repertoire_check.py --ergaenzen-aus "Skandinavisch aus CPT.pgn"
                                    -> fehlende Linien aus einer PGN ins Repertoire übernehmen
  (Beim Doppelklick fragt das Skript, ob gefundene Lücken gefüllt werden sollen.)
  python repertoire_check.py datei.pgn --farbe weiss   -> eine beliebige PGN prüfen

Voraussetzung:  pip install chess
"""

# ============================ EINSTELLUNGEN ============================
# Leer = En-Croissant-Ordner automatisch finden (sonst Pfad eintragen, siehe
# En Croissant: Einstellungen > Verzeichnisse)
EN_CROISSANT_ORDNER = r""
# Woher die Repertoires kommen: "encroissant" (Dateien vom Typ „Repertoire“ im En-Croissant-Ordner)
# oder "ordner" (jede .pgn im Ordner EN_CROISSANT_ORDNER samt Unterordnern – ohne En Croissant)
REPERTOIRE_QUELLE = "ordner"
# Nur bestimmte Repertoire-Dateien prüfen (Namen ohne .pgn), leer = alle
NUR_DATEIEN = []
# Ordner für den Bericht (und Sicherungskopien vor dem Lücken-Füllen)
AUSGABE_ORDNER = r""
# Lichess-Partien aus dem Partien-Check nach Zugumstellungen durchsuchen (nur ohne eigene Abweichung)
PARTIEN_ZUGUMSTELLUNGEN = True
# (liest lichess_check_<Name>_data.json aus AUSGABE_ORDNER; leer = aus)
LICHESS_BENUTZER = ""
# =======================================================================

import argparse
import html
import json
import os
import shutil
import sys
from collections import defaultdict
from datetime import datetime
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
except ImportError:
    print("Die Bibliothek 'chess' fehlt. Installiere sie mit:\n    pip install chess")
    input("\nEnter zum Beenden ...")
    sys.exit(1)

PFEILFARBEN = ["#1565c0cc", "#e65100cc", "#6a1b9acc", "#00838fcc", "#ad1457cc", "#558b2fcc"]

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


def en_croissant_ordner(angabe=""):
    """Ordner mit den Repertoire-Dateien: der Dokumente-Ordner von En Croissant oder (REPERTOIRE_QUELLE
    = "ordner") ein frei gewählter Ordner."""
    if angabe:
        return Path(angabe)
    if REPERTOIRE_QUELLE == "ordner":
        raise SystemExit("Noch kein Repertoire-Ordner gewählt – bitte unter Einstellungen › Allgemein eintragen.")
    for kandidat in (_ordner_aus_local_storage(), _dokumente_ordner() / "EnCroissant",
                     Path.home() / "EnCroissant"):
        if kandidat and kandidat.is_dir():
            return kandidat
    raise SystemExit("Den En-Croissant-Ordner habe ich nicht gefunden. Trag ihn oben bei "
                     "EN_CROISSANT_ORDNER ein (En Croissant: Einstellungen > Verzeichnisse).")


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


# ----------------------------------------------------------------------
# Repertoire einlesen
# ----------------------------------------------------------------------
def zugfolge_text(sans, start_board):
    teile = []
    nr = start_board.fullmove_number
    weiss_am_zug = start_board.turn == chess.WHITE
    for i, san in enumerate(sans):
        if weiss_am_zug:
            teile.append(f"{nr}.{san}")
        else:
            teile.append(f"{nr}...{san}" if i == 0 else san)
            nr += 1
        weiss_am_zug = not weiss_am_zug
    return " ".join(teile) if teile else "(Ausgangsstellung)"


def sammle_stellungen(quellen):
    """
    quellen = [(pfad, name)] – alle Dateien EINER Farbe.
    Ergebnis: dict  Stellungsschlüssel -> Liste von Vorkommen
      Vorkommen = {"datei", "kapitel", "pfad", "folge": {san: move}, "fen", "am_zug"}
    """
    stellungen = defaultdict(list)
    for pgn_pfad, dateiname in quellen:
        with open(pgn_pfad, encoding="utf-8-sig", errors="replace") as f:
            nr = 0
            while True:
                spiel = chess.pgn.read_game(f)
                if spiel is None:
                    break
                nr += 1
                kapitel = spiel.headers.get("Event", "")
                if not kapitel or kapitel == "?":
                    kapitel = f"Kapitel {nr}"
                start = spiel.board()
                stapel = [(spiel, start.copy(), [])]
                while stapel:
                    knoten, brett, sans = stapel.pop()
                    folge, kinder = {}, []
                    for var in knoten.variations:
                        san = brett.san(var.move)
                        folge[san] = var.move
                        neu = brett.copy(stack=False)
                        neu.push(var.move)
                        kinder.append((var, neu, sans + [san]))
                    stellungen[brett.epd()].append({
                        "datei": dateiname, "kapitel": kapitel,
                        "pfad": zugfolge_text(sans, start), "folge": folge,
                        "fen": brett.fen(), "am_zug": brett.turn,
                    })
                    stapel.extend(reversed(kinder))
    return stellungen


def analysiere(stellungen, eigene_farbe, alle=False):
    """Jede Repertoire-Datei wird für sich geprüft: Verschiedene Dateien derselben Farbe (z. B. „Sizilianisch“
    mit 1...c5 und ein anderes Schwarz-Repertoire mit 1...e5) sind getrennte Repertoires und keine Konflikte."""
    konflikte, varianten, luecken, verteilt = [], [], [], []
    gruppen = []
    for vorkommen in stellungen.values():
        pro_datei = defaultdict(list)
        for v in vorkommen:
            pro_datei[v["datei"]].append(v)
        gruppen.extend(pro_datei.values())
    for vorkommen in gruppen:
        am_zug = vorkommen[0]["am_zug"]
        alle_zuege = set().union(*(v["folge"].keys() for v in vorkommen))
        if am_zug == eigene_farbe and len(alle_zuege) > 1:
            (varianten if len(vorkommen) == 1 else konflikte).append(vorkommen)
            continue
        if len(vorkommen) < 2:
            continue
        mit = [v for v in vorkommen if v["folge"]]
        ohne = [v for v in vorkommen if not v["folge"]]
        if mit and ohne:
            luecken.append(vorkommen)
            continue
        if alle and am_zug != eigene_farbe and len({frozenset(v["folge"]) for v in mit}) > 1:
            verteilt.append(vorkommen)
    return konflikte, varianten, luecken, verteilt



# ----------------------------------------------------------------------
# Lücken automatisch füllen
# ----------------------------------------------------------------------
def lade_spiele(pfad):
    spiele = []
    with open(pfad, encoding="utf-8-sig", errors="replace") as f:
        while True:
            spiel = chess.pgn.read_game(f)
            if spiel is None:
                break
            spiele.append(spiel)
    return spiele


def knoten_liste(spiele_pro_datei):
    """Alle Knoten mit Stellungsschlüssel: epd -> [(knoten, dateiname)]."""
    index = defaultdict(list)
    for name, spiele in spiele_pro_datei.items():
        for spiel in spiele:
            stapel = [(spiel, spiel.board())]
            while stapel:
                knoten, brett = stapel.pop()
                index[brett.epd()].append((knoten, name))
                for var in knoten.variations:
                    neu = brett.copy(stack=False)
                    neu.push(var.move)
                    stapel.append((var, neu))
    return index


def teilbaum_groesse(knoten):
    n, stapel = 0, list(knoten.variations)
    while stapel:
        k = stapel.pop()
        n += 1
        stapel.extend(k.variations)
    return n


def kopiere_teilbaum(quelle, ziel):
    """Fortsetzungen (mit Kommentaren, Symbolen, Reihenfolge) von quelle an ziel anhängen."""
    stapel = [(quelle, ziel)]
    while stapel:
        q, z = stapel.pop()
        for var in q.variations:
            neu = z.add_variation(var.move, comment=var.comment, starting_comment=var.starting_comment,
                                  nags=set(var.nags))
            stapel.append((var, neu))


def ist_vorfahr(a, b):
    k = b
    while k is not None:
        if k is a:
            return True
        k = k.parent
    return False


def pfad_text(knoten):
    sans, k = [], knoten
    while k.parent is not None:
        sans.append(k.san())
        k = k.parent
    return zugfolge_text(list(reversed(sans)), k.board())


def fuelle_luecken(spiele_pro_datei, farbe, max_runden=20):
    """
    Füllt Linienenden, deren Stellung anderswo weitergeht. Mehrere Runden, weil
    kopierte Teile selbst wieder in Lücken enden können.
    Rückgabe: Liste von Änderungen (datei, pfad, anzahl_zuege, quelle_datei, quelle_pfad)
    """
    aenderungen = []
    for _ in range(max_runden):
        index = knoten_liste(spiele_pro_datei)
        diese_runde = 0
        # nur innerhalb derselben Datei füllen – verschiedene Dateien sind getrennte Repertoires
        gruppen = []
        for vork in index.values():
            pro_datei = defaultdict(list)
            for k, n in vork:
                pro_datei[n].append((k, n))
            gruppen.extend(pro_datei.values())
        for vorkommen in gruppen:
            mit = [(k, n) for k, n in vorkommen if k.variations]
            if not mit:
                continue
            # Konflikt (verschiedene eigene Züge)? Dann nicht raten, sondern auslassen.
            if mit[0][0].turn() == farbe and \
                    len({v.move for k, _ in mit for v in k.variations}) > 1 and len(mit) > 1:
                continue
            quelle, q_datei = max(mit, key=lambda kn: teilbaum_groesse(kn[0]))
            for knoten, datei in vorkommen:
                if knoten.variations or ist_vorfahr(knoten, quelle) or ist_vorfahr(quelle, knoten):
                    continue
                kopiere_teilbaum(quelle, knoten)
                aenderungen.append((datei, pfad_text(knoten), teilbaum_groesse(knoten),
                                    q_datei, pfad_text(quelle)))
                diese_runde += 1
        if not diese_runde:
            break
    return aenderungen



def ergaenze_aus(quelle_pfad, spiele_pro_datei):
    """
    Übernimmt alles aus quelle_pfad, was im Repertoire noch fehlt: An jeder Stelle,
    an der die Quelle einen Zug hat, den das Repertoire dort nicht hat, wird die
    ganze Fortsetzung (mit Kommentaren) angehängt. Vorhandene Züge bleiben, leere
    Kommentare werden aus der Quelle ergänzt.
    Rückgabe: Liste von (datei, pfad, anzahl_halbzuege)
    """
    index = knoten_liste(spiele_pro_datei)
    aenderungen = []
    for quelle in lade_spiele(quelle_pfad):
        start = quelle.board().epd()
        if start not in index:
            print(f"  Startstellung von '{quelle.headers.get('Event', '?')}' nicht im Repertoire – übersprungen.")
            continue
        ziel, datei = max(index[start], key=lambda kn: teilbaum_groesse(kn[0]))
        stapel = [(quelle, ziel)]
        while stapel:
            q, z = stapel.pop()
            if not z.comment and q.comment and q.parent is not None:
                z.comment = q.comment
            vorhanden = {v.move: v for v in z.variations}
            for var in q.variations:
                if var.move in vorhanden:
                    stapel.append((var, vorhanden[var.move]))
                else:
                    neu = z.add_variation(var.move, comment=var.comment,
                                          starting_comment=var.starting_comment, nags=set(var.nags))
                    kopiere_teilbaum(var, neu)
                    aenderungen.append((datei, pfad_text(neu), 1 + teilbaum_groesse(neu)))
    return aenderungen


def speichere_spiele(pfad, spiele, sicherungsordner):
    sicherungsordner.mkdir(parents=True, exist_ok=True)
    sicherung = sicherungsordner / f"{pfad.stem} {datetime.now():%Y-%m-%d %H-%M-%S}.pgn.bak"
    shutil.copy2(pfad, sicherung)
    tmp = pfad.with_name(pfad.name + ".tmp")
    tmp.write_text("\n\n".join(str(s) for s in spiele) + "\n", encoding="utf-8")
    tmp.replace(pfad)
    return sicherung



# ----------------------------------------------------------------------
# Zugumstellungen aus deinen Lichess-Partien
# ----------------------------------------------------------------------
def partie_zugumstellungen(stellungen, farbe, daten):
    """
    Sucht in deinen Partien Zugumstellungen, bei denen DU nicht vom Repertoire abgewichen bist: Der Gegner hat
    eine andere Zugfolge gewählt, und die Partie landete wieder in einer Stellung deines Repertoires – auf einem
    Weg, den dein Repertoire nicht kennt. Partien, in denen du an einer vorbereiteten Stelle einen anderen Zug
    gespielt hast, werden ab dort nicht mehr betrachtet.
    Rückgabe: Liste von Funden, häufigste zuerst.
    """
    import io
    funde = {}
    for e in daten.get("partien", {}).values():
        if (e.get("farbe") == "Weiß") != (farbe == chess.WHITE):
            continue
        try:
            spiel = chess.pgn.read_game(io.StringIO(e["pgn"]))
        except Exception:
            continue
        brett = spiel.board()
        sans = []
        for ply, zug in enumerate(spiel.mainline_moves()):
            p_schl = brett.epd()
            san = brett.san(zug)
            p_vork = stellungen.get(p_schl, [])
            vorbereitet = set().union(*(v["folge"].keys() for v in p_vork)) if p_vork else set()
            if brett.turn == farbe and vorbereitet and san not in vorbereitet:
                break           # du bist selbst abgewichen – ab hier zählt die Partie nicht mehr
            nach = brett.copy(stack=False)
            nach.push(zug)
            q_schl = nach.epd()
            if brett.turn == farbe and p_vork and q_schl not in stellungen:
                break           # Nutzer (2026-12-08): du hast das Repertoire selbst verlassen (auch am Linien-Ende)
            if san not in vorbereitet and q_schl in stellungen and brett.turn != farbe:   # nur Gegnerzüge
                f = funde.setdefault((p_schl, zug.uci()), {
                    "fen": brett.fen(), "zug": zug, "san": san,
                    "uci": ",".join(m.uci() for m in brett.move_stack),
                    "anschliessbar": bool(p_vork) and brett.turn != farbe,
                    "pfad_partie": zugfolge_text(sans, spiel.board()),
                    "pfad_rep": min((v["pfad"] for v in stellungen[q_schl]), key=len),
                    "partien": []})
                f["partien"].append((e, ply + 1))
            sans.append(san)
            brett.push(zug)
    return sorted(funde.values(), key=lambda f: (-len(f["partien"]), f["pfad_partie"]))


def lichess_link(link, farbe, halbzug):
    if not link.startswith("https://lichess.org/"):
        return link
    return link.rstrip("/") + ("" if farbe == chess.WHITE else "/black") + f"#{halbzug}"


def uebernehme_zugumstellungen(spiele_pro_datei, funde):
    """Hängt die Gegnerzüge an die passende Stelle des Repertoires an (als Linienende);
    die Fortsetzung kommt danach über das Lücken-Füllen dazu."""
    index = knoten_liste(spiele_pro_datei)
    neu = []
    for f in funde:
        if not f["anschliessbar"]:
            continue
        p_schl = chess.Board(f["fen"]).epd()
        if p_schl not in index:
            continue
        knoten, datei = max(index[p_schl], key=lambda kn: teilbaum_groesse(kn[0]))
        if any(v.move == f["zug"] for v in knoten.variations):
            continue
        knoten.add_variation(f["zug"])
        neu.append((datei, f["pfad_partie"], f["san"]))
    return neu


IGNORIERT_AKTUELL = {}     # wird von main() vor dem Bericht gesetzt (lade_ignoriert)


def zug_ign_schl(f, farbe):
    """Ignorier-Schlüssel einer Zugumstellung: ZW/ZS | Stellung vor dem Gegnerzug | Zug (SAN) | Zugfolge."""
    return "|".join(["ZW" if farbe == chess.WHITE else "ZS", chess.Board(f["fen"]).epd(), f["san"],
                     f["pfad_partie"].replace("|", " ")])


def zugumstellungen_html(funde, farbe):
    esc = html.escape
    fa = "ZW" if farbe == chess.WHITE else "ZS"
    ign = [f for f in funde if (fa, chess.Board(f["fen"]).epd(), f["san"]) in IGNORIERT_AKTUELL]
    funde = [f for f in funde if f not in ign]
    if not funde and not ign:
        return ('<details class="abschnitt"><summary>Zugumstellungen aus deinen Partien '
                '<span class="anz ok">0</span></summary></details>')

    def fund_html(f, ignoriert=False):
        brett = chess.Board(f["fen"])
        svg = chess.svg.board(brett, orientation=farbe, size=260, coordinates=False,
                              arrows=[chess.svg.Arrow(f["zug"].from_square, f["zug"].to_square,
                                                      color="#15781Bcc")])
        ps = sorted(f["partien"], key=lambda x: x[0].get("zeit_ms", 0), reverse=True)
        links = " · ".join(
            f'<a href="{esc(lichess_link(e.get("link", ""), farbe, hz))}" target="_blank">'
            f'{datetime.fromtimestamp(e["zeit_ms"] / 1000):%d.%m.%y}</a>'
            for e, hz in ps[:6] if e.get("link") and e.get("zeit_ms"))
        nr = brett.fullmove_number
        zug_txt = f"{nr}.{f['san']}" if brett.turn == chess.WHITE else f"{nr}...{f['san']}"
        ansch = f.get("anschliessbar_vorher", f["anschliessbar"])
        hinweis = ("" if ansch else
                   '<div class="quelle">Die Stellung davor steht nicht in deinem Repertoire '
                   '(die Partie hatte es vorher schon verlassen) – kann nicht automatisch '
                   'übernommen werden.</div>')
        knopf = (f'<button class="rc-ign rc-zurueck" title="Wieder anzeigen">↺</button>' if ignoriert else
                 f'<button class="rc-ign" title="Diese Zugumstellung dauerhaft ignorieren (steht dann unten unter „ignoriert“)">×</button>')
        return (
            f'<div class="fund {"z" if ansch else "v"}" data-ign="{esc(zug_ign_schl(f, farbe))}"'
            f' data-fen0="{esc(f["fen"])}" data-zug="{esc(f["zug"].uci())}" data-ans="{1 if ansch else 0}">'
            f'<div class="bild" data-u="{esc(f.get("uci", ""))}" '
            f'data-f="{"w" if farbe == chess.WHITE else "b"}">{svg}</div>'
            f'<div class="text"><div class="art">{len(ps)}× · Gegner spielte {esc(zug_txt)}{knopf}</div>'
            f'<ul><li><span class="pfad">{esc(f["pfad_partie"])} <b>{esc(zug_txt)}</b></span>'
            f'<span class="quelle">so in deinen Partien</span></li>'
            f'<li><span class="pfad">{esc(f["pfad_rep"])}</span>'
            f'<span class="quelle">dieselbe Stellung in deinem Repertoire</span></li></ul>'
            f'{hinweis}<div class="quelle">Partien: {links}{" …" if len(ps) > 6 else ""}</div>'
            f'</div><div style="clear:both"></div></div>')
    teile = [fund_html(f) for f in funde]
    if ign:
        teile.append(f'<details class="ign"><summary>{len(ign)} ignoriert</summary>'
                     + "".join(fund_html(f, True) for f in ign) + '</details>')
    anschliessbar = sum(1 for f in funde if f["anschliessbar"])
    return (f'<details class="abschnitt" open><summary>Zugumstellungen aus deinen Partien '
            f'<span class="anz {"z" if funde else "ok"}">{len(funde)}</span></summary>'
            f'<p class="hinweis">Partien, in denen du nicht vom Repertoire abgewichen bist, der Gegner aber eine '
            f'andere Zugfolge wählte und die Partie wieder in einer Stellung deines Repertoires landete – über einen '
            f'Weg, den dein Repertoire nicht kennt. Grüner Pfeil = der Zug, der zurück ins Repertoire führte. {anschliessbar} davon können automatisch als Zugfolge '
            f'übernommen werden (die Fortsetzung wird dann aus deinem Repertoire kopiert).</p>'
            + "".join(teile) + "</details>")



# ----------------------------------------------------------------------
# Eigene Züge aus dem andersfarbigen Repertoire
# ----------------------------------------------------------------------
def andersfarbige_zuege(st_dieses, farbe_dieses, st_anderes):
    """
    Stellungen, in denen dein ANDERES Repertoire einen eigenen Zug vorsieht, dieses
    Repertoire dort aber nur andere Gegnerzüge kennt. Beispiel: Als Schwarz spielst du
    1.e4 c5 2.Sf3 d6 – im Weiß-Repertoire ist nach 1.e4 c5 2.Sf3 aber nur 2...Sc6 vorbereitet.
    """
    andere_farbe = not farbe_dieses
    funde = []
    for schl, vork_anders in st_anderes.items():
        if vork_anders[0]["am_zug"] != andere_farbe:
            continue
        eigene = {}
        for v in vork_anders:
            eigene.update(v["folge"])
        vork_dieses = st_dieses.get(schl)
        if not eigene or not vork_dieses:
            continue
        bekannt = {}
        for v in vork_dieses:
            bekannt.update(v["folge"])
        if not bekannt:
            continue  # Linie endet hier ohnehin
        fehlend = {san: m for san, m in eigene.items() if san not in bekannt}
        if fehlend:
            funde.append({
                "fen": vork_dieses[0]["fen"], "fehlend": fehlend, "bekannt": bekannt,
                "pfad_dieses": min((v["pfad"] for v in vork_dieses), key=len),
                "pfad_anders": min((v["pfad"] for v in vork_anders), key=len),
                "datei": vork_dieses[0]["datei"],
            })
    return sorted(funde, key=lambda f: (len(f["pfad_dieses"]), f["pfad_dieses"]))


IGNORIER_DATEI_NAME = "repertoire_check_ignore.txt"
IGNORIER_DATEI_ALT = "repertoire_check_ignorieren.txt"


def lade_ignoriert(ordner):
    """Ignorierliste: eine Zeile pro Eintrag  'W|S | Stellung (EPD) | Zug | Zugfolge (nur zur Info)'."""
    pfad = neu_name(ordner, IGNORIER_DATEI_NAME, IGNORIER_DATEI_ALT)
    ignoriert = {}
    if pfad.is_file():
        for zeile in pfad.read_text(encoding="utf-8").splitlines():
            if not zeile.strip() or zeile.lstrip().startswith("#"):
                continue
            teile = [t.strip() for t in zeile.split("|")]
            if len(teile) >= 3:
                ignoriert[(teile[0], teile[1], teile[2])] = teile[3] if len(teile) > 3 else ""
    return ignoriert


def schreibe_ignoriert(ordner, neue):
    pfad = neu_name(ordner, IGNORIER_DATEI_NAME, IGNORIER_DATEI_ALT)
    kopf = "" if pfad.is_file() else (
        "# Repertoire-Check: ignorierte eigene Züge aus dem anderen Repertoire\n"
        "# Eine Zeile pro Eintrag. Zum Wiederherstellen die Zeile einfach löschen.\n"
        "# Farbe des Repertoires | Stellung | fehlender Zug | Zugfolge\n")
    with open(pfad, "a", encoding="utf-8") as f:
        f.write(kopf + "".join(f"{fa} | {epd} | {san} | {pfad_}\n" for fa, epd, san, pfad_ in neue))


def entferne_ignoriert(ordner, fa, epd, sans):
    """↺ im Bericht: Einträge (Farbe, Stellung, Zug) wieder aus der Ignorierliste nehmen."""
    pfad = neu_name(ordner, IGNORIER_DATEI_NAME, IGNORIER_DATEI_ALT)
    if not pfad.is_file():
        return 0
    behalten, weg = [], 0
    for zeile in pfad.read_text(encoding="utf-8").splitlines():
        t = [x.strip() for x in zeile.split("|")]
        if not zeile.lstrip().startswith("#") and len(t) >= 3 and t[0] == fa and t[1] == epd and t[2] in sans:
            weg += 1
            continue
        behalten.append(zeile)
    pfad.write_text("\n".join(behalten) + "\n", encoding="utf-8")
    return weg


def filtere_ignoriert(funde, farbe, ignoriert):
    """Entfernt ignorierte Züge; gibt (übrige Funde, ignorierte Einträge) zurück."""
    fa = "W" if farbe == chess.WHITE else "S"
    uebrig, weg = [], []
    for f in funde:
        epd = chess.Board(f["fen"]).epd()
        fehlend, aus = {}, {}
        for san, m in f["fehlend"].items():
            (aus if (fa, epd, san) in ignoriert else fehlend)[san] = m
        if fehlend:
            uebrig.append(dict(f, fehlend=fehlend, epd=epd))
        if aus:
            weg.append(dict(f, fehlend=aus, epd=epd, nr=""))
    return uebrig, weg


def ign_schl(f, farbe):
    """Schlüssel für das ×-Ignorieren im Bericht: Farbe|EPD|Züge (kommagetrennt)|Zugfolge."""
    return "|".join(["W" if farbe == chess.WHITE else "S", f["epd"], ",".join(sorted(f["fehlend"])),
                     f["pfad_dieses"].replace("|", " ")])


def andersfarbig_html(funde, farbe, ignoriert_liste=()):
    esc = html.escape
    andere = "Schwarz" if farbe == chess.WHITE else "Weiß"
    titel = f"Deine {andere}-Züge, die hier fehlen"
    ignoriert_liste = [x for x in ignoriert_liste if isinstance(x, dict)]

    def fund_html(f, ignoriert=False):
        brett = chess.Board(f["fen"])
        pfeile = [chess.svg.Arrow(m.from_square, m.to_square, color="#15781Bcc") for m in f["bekannt"].values()]
        pfeile += [chess.svg.Arrow(m.from_square, m.to_square, color="#e65100dd") for m in f["fehlend"].values()]
        svg = chess.svg.board(brett, orientation=farbe, arrows=pfeile, size=260, coordinates=False)
        nr = brett.fullmove_number
        fmt = (lambda san: f"{nr}.{san}") if brett.turn == chess.WHITE else (lambda san: f"{nr}...{san}")
        fehlend = ", ".join(fmt(x) for x in sorted(f["fehlend"]))
        bekannt = ", ".join(fmt(x) for x in sorted(f["bekannt"]))
        knopf = ('<button class="rc-ign rc-zurueck" title="Wieder anzeigen">↺</button>' if ignoriert else
                 '<button class="rc-ign" title="Bewusst nicht vorbereiten: diesen Fund dauerhaft ignorieren">×</button>')
        return (
            f'<div class="fund a" data-ign="{esc(ign_schl(f, farbe))}"><div class="bild" data-fen="{esc(f["fen"])}" '
            f'data-f="{"w" if farbe == chess.WHITE else "b"}">{svg}</div><div class="text">'
            f'<div class="art">Fehlt: {esc(fehlend)}{knopf}</div><ul>'
            f'<li><span class="pfad">{esc(f["pfad_anders"])}</span> → <b style="color:#e65100">{esc(fehlend)}</b>'
            f'<span class="quelle">so spielst du es selbst als {andere}</span></li>'
            f'<li><span class="pfad">{esc(f["pfad_dieses"])}</span> → <b style="color:#15781B">{esc(bekannt)}</b>'
            f'<span class="quelle">bisher vorbereitet ({esc(f["datei"])})</span></li></ul>'
            f'</div><div style="clear:both"></div></div>')
    ign_html = (f'<details class="ign"><summary>{len(ignoriert_liste)} ignoriert</summary>'
                + "".join(fund_html(f, True) for f in ignoriert_liste) + '</details>') if ignoriert_liste else ""
    if not funde:
        return (f'<details class="abschnitt"{" open" if ign_html else ""}><summary>{titel} <span class="anz ok">0</span>'
                f'</summary>{ign_html}</details>')
    teile = [fund_html(f) for f in funde]
    return (f'<details class="abschnitt" open><summary>{titel} '
            f'<span class="anz a">{len(funde)}</span></summary>'
            f'<p class="hinweis">Stellungen, in denen du als {andere} selbst einen Zug spielst, den '
            f'dieses Repertoire dort noch nicht als Gegnerzug vorbereitet hat. Oranger Pfeil = dein '
            f'eigener Zug (fehlt hier), grüne Pfeile = bisher vorbereitete Gegnerzüge. '
            f'Bewusst nicht vorbereiten? Mit × am Fund ignorieren – dann taucht er nicht mehr auf.</p>'
            + "".join(teile) + ign_html + "</details>")



# ----------------------------------------------------------------------
# Eröffnungsnamen aus Zugkommentaren entfernen
# ----------------------------------------------------------------------
NAMEN_CACHE = "lichess_opening_names.txt"


def lade_eroeffnungsnamen(ordner):
    """Liste der Lichess-Eröffnungsnamen (inkl. Familien wie 'Sicilian Defense' und
    Zwischenstufen wie 'Sicilian Defense: Najdorf Variation'). Wird einmal von GitHub
    geladen und im Ausgabeordner zwischengespeichert."""
    import urllib.request
    cache = neu_name(ordner, NAMEN_CACHE, "eroeffnungsnamen_lichess.txt")
    if cache.is_file():
        namen = set(cache.read_text(encoding="utf-8").splitlines())
    else:
        print("Lade die Liste der Eröffnungsnamen von Lichess (einmalig) ...")
        namen = set()
        for buchstabe in "abcde":
            url = f"https://raw.githubusercontent.com/lichess-org/chess-openings/master/{buchstabe}.tsv"
            try:
                with urllib.request.urlopen(url, timeout=60) as r:
                    text = r.read().decode("utf-8")
            except Exception as e:
                raise SystemExit(f"Konnte die Eröffnungsnamen nicht laden ({e}). Internetverbindung prüfen.")
            for zeile in text.splitlines()[1:]:
                teile = zeile.split("\t")
                if len(teile) < 2:
                    continue
                name = teile[1].strip()
                namen.add(name)
                stufen = name.split(": ")
                for i in range(1, len(stufen)):
                    namen.add(": ".join(stufen[:i]))
                for i, z in enumerate(name):
                    if z == ",":
                        namen.add(name[:i])
        Path(ordner).mkdir(parents=True, exist_ok=True)
        cache.write_text("\n".join(sorted(namen)), encoding="utf-8")
    return sorted((n for n in namen if n), key=len, reverse=True)


def ohne_eroeffnungsnamen(kommentar, namen):
    """Entfernt einen Eröffnungsnamen am Anfang des Kommentars (nach evtl. [%eval]/[%cal]-Befehlen)."""
    import re
    m = re.match(r"^((?:\s*\[%[^\]]*\])*)\s*(.*)$", kommentar, re.S)
    befehle, text = m.group(1).strip(), m.group(2)
    for name in namen:
        if text.startswith(name) and (len(text) == len(name) or text[len(name)] in " :,.;-"):
            rest = text[len(name):].lstrip(" :,;\n")
            return " ".join(t for t in (befehle, rest) if t), True
    return kommentar, False


def entferne_namen(spiele_pro_datei, namen):
    """Geht durch alle Kommentare; gibt Anzahl geänderter Kommentare pro Datei zurück."""
    geaendert = {}
    for datei, spiele in spiele_pro_datei.items():
        n = 0
        for spiel in spiele:
            stapel = list(spiel.variations)
            while stapel:
                k = stapel.pop()
                for attr in ("comment", "starting_comment"):
                    alt = getattr(k, attr)
                    if alt:
                        neu, treffer = ohne_eroeffnungsnamen(alt, namen)
                        if treffer:
                            setattr(k, attr, neu)
                            n += 1
                stapel.extend(k.variations)
        if n:
            geaendert[datei] = n
    return geaendert


# ----------------------------------------------------------------------
# HTML
# ----------------------------------------------------------------------
def diagramm(vorkommen, farbe, groesse=260):
    brett = chess.Board(vorkommen[0]["fen"])
    zuege = {}
    for v in vorkommen:
        zuege.update(v["folge"])
    pfeile, legende = [], {}
    for i, (san, zug) in enumerate(sorted(zuege.items())):
        f = PFEILFARBEN[i % len(PFEILFARBEN)]
        pfeile.append(chess.svg.Arrow(zug.from_square, zug.to_square, color=f))
        legende[san] = f[:7]
    svg = chess.svg.board(brett, orientation=farbe, arrows=pfeile, size=groesse, coordinates=False)
    return svg, legende


def block_html(vorkommen, farbe, art, klasse, extra=""):
    esc = html.escape
    svg, legende = diagramm(vorkommen, farbe)
    zeilen = []
    for v in vorkommen:
        if v["folge"]:
            zug = " / ".join(f'<b style="color:{legende[s]}">{esc(s)}</b>' for s in sorted(v["folge"]))
        else:
            zug = '<span class="endet">Linie endet hier</span>'
        zeilen.append(f'<li><span class="pfad">{esc(v["pfad"])}</span> → {zug}'
                      f'<span class="quelle">{esc(v["datei"])} · {esc(v["kapitel"])}</span></li>')
    if callable(extra):
        extra = extra(vorkommen)
    return (f'<div class="fund {klasse}"{extra}><div class="bild" data-fen="{esc(vorkommen[0]["fen"])}" '
            f'data-f="{"w" if farbe == chess.WHITE else "b"}">{svg}</div>'
            f'<div class="text"><div class="art">{art}</div><ul>{"".join(zeilen)}</ul>'
            f'<div class="fen">FEN: {esc(vorkommen[0]["fen"])}</div></div>'
            f'<div style="clear:both"></div></div>')


def abschnitt(titel, erklaerung, liste, farbe, klasse, offen=True, art=lambda v: "", extra=""):
    if not liste:
        return (f'<details class="abschnitt"><summary>{titel} <span class="anz ok">0</span>'
                f'</summary></details>')
    return (f'<details class="abschnitt" {"open" if offen else ""}><summary>{titel} '
            f'<span class="anz {klasse}">{len(liste)}</span></summary>'
            f'<p class="hinweis">{erklaerung}</p>'
            + "".join(block_html(v, farbe, art(v), klasse, extra) for v in liste) + "</details>")


def baue_html(ergebnisse, ordner, alle, gefuellt=(), zugumstellungen=None, uebernommen=(),
              andersfarbig=None):
    teile = []
    if gefuellt:
        esc = html.escape
        zeilen = "".join(
            f'<li><span class="pfad">{esc(pf)}</span> <span class="plus">+{n} Halbzüge</span>'
            f'<span class="quelle">{esc(d)} · übernommen aus: {esc(qp)}'
            f'{"" if qd == d else " (" + esc(qd) + ")"}</span></li>'
            for d, pf, n, qd, qp in gefuellt)
        teile.append(f'<details class="abschnitt gefuellt" open><summary>Gerade gefüllte Lücken '
                     f'<span class="anz ok">{len(gefuellt)}</span></summary>'
                     f'<p class="hinweis">Diese Linien wurden um die Fortsetzung aus der '
                     f'Zugumstellung ergänzt. Sicherungskopien liegen im Ordner „Sicherungen“.</p>'
                     f'<ul>{zeilen}</ul></details>')
    if uebernommen:
        esc = html.escape
        zeilen = "".join(f'<li><span class="pfad">{esc(pf)} <b>{esc(z)}</b></span>'
                         f'<span class="quelle">{esc(d)}</span></li>' for d, pf, z in uebernommen)
        teile.append(f'<details class="abschnitt gefuellt" open><summary>Gerade übernommene '
                     f'Zugumstellungen <span class="anz ok">{len(uebernommen)}</span></summary>'
                     f'<p class="hinweis">Diese Gegnerzüge stehen jetzt in deinem Repertoire, '
                     f'mit der Fortsetzung aus der bekannten Stellung.</p><ul>{zeilen}</ul></details>')
    for farbe, dateien, n_stellungen, (konflikte, varianten, luecken, verteilt) in ergebnisse:
        fname = "Weiß" if farbe == chess.WHITE else "Schwarz"
        ok = not konflikte and not luecken
        teile.append(f'<h2>{fname} <span class="dateien">{html.escape(", ".join(dateien))} · '
                     f'{n_stellungen} Stellungen</span></h2>')
        if ok:
            teile.append('<p class="allesgut">✓ Keine Konflikte und keine Lücken.</p>')
        teile.append(abschnitt(
            "Konflikte", "Dieselbe Stellung über verschiedene Zugfolgen – aber du hast "
            "unterschiedliche Züge festgelegt. Entscheide dich für einen und gleiche die Linien an.",
            konflikte, farbe, "x",
            art=lambda v: "Festgelegt: " + ", ".join(sorted(set().union(*(x["folge"] for x in v))))))
        teile.append(abschnitt(
            "Lücken", "Dieselbe Stellung kommt mehrfach vor, aber in einer Linie endet deine "
            "Vorbereitung. Du kannst sie dort mit der Fortsetzung aus der anderen Linie ergänzen.",
            luecken, farbe, "q"))
        teile.append(abschnitt(
            "Seitenvarianten", "Mehrere eigene Züge an derselben Stelle einer Linie – "
            "meist gewollt (Alternativen), nur zur Kontrolle.",
            varianten, farbe, "v", offen=False))
        if andersfarbig is not None:
            teile.append(andersfarbig_html(andersfarbig.get(farbe, []), farbe,
                                           andersfarbig.get(("ign", farbe), [])))
        if zugumstellungen is not None:
            teile.append(zugumstellungen_html(zugumstellungen.get(farbe, []), farbe))
        if alle:
            teile.append(abschnitt(
                "Verteilte Gegnerzüge", "Dieselbe Stellung entsteht über verschiedene Zugfolgen, der Gegner ist am Zug, "
                "und in den Linien sind verschiedene Gegnerzüge ausgearbeitet (z. B. in der einen 5...Sf6, in der anderen "
                "5...d5). Kein Fehler – die Vorbereitung für diese Stellung ist nur auf mehrere Linien verteilt.",
                verteilt, farbe, "v", offen=False,
                extra=lambda v: f' data-vt="1" data-datei="{html.escape(v[0]["datei"])}"'))

    return f"""<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><!--rc-bericht-version:2--><title>Repertoire-Check</title>
<style>
 body {{ font-family: system-ui, Segoe UI, sans-serif; background:#f5f5f5; color:#222;
        max-width: 1000px; margin: 1.5rem auto; padding: 0 1rem; }}
 h1 {{ font-size:1.4rem; margin-bottom:.2rem; }}
 h2 {{ font-size:1.2rem; margin:1.6rem 0 .4rem; }}
 .dateien {{ font-size:.8rem; font-weight:normal; color:#777; margin-left:.5rem; }}
 .stand {{ color:#666; }}
 .allesgut {{ color:#2e7d32; font-weight:600; }}
 .abschnitt {{ background:#fff; border-radius:6px; padding:.5rem .9rem; margin:.5rem 0; }}
 .abschnitt > summary {{ font-weight:600; cursor:pointer; }}
 .anz {{ display:inline-block; min-width:1.4em; text-align:center; border-radius:8px;
        padding:0 6px; font-size:.8rem; color:#fff; background:#999; margin-left:.3rem; }}
 .anz.z {{ background:#15781B; }}
 .anz.a {{ background:#e65100; }}
 .nr {{ background:#eee; border-radius:4px; padding:0 5px; margin-right:.3rem; font-size:.85rem; }}
 .ign {{ margin:.6rem 0; color:#777; font-size:.85rem; }}
 .fund.a {{ border-color:#e65100; }}
 .fund.z {{ border-color:#15781B; }}
 .anz.x {{ background:#c62828; }} .anz.q {{ background:#c9a000; }} .anz.ok {{ background:#2e7d32; }}
 .hinweis {{ color:#777; font-size:.85rem; margin:.3rem 0 .6rem; }}
 .fund {{ border-left:5px solid #bbb; padding:.6rem .8rem; margin:.6rem 0; background:#fafafa; border-radius:4px; }}
 .fund.x {{ border-color:#c62828; }} .fund.q {{ border-color:#f2c300; }}
 .bild {{ float:left; margin-right:1rem; line-height:0; }}
 .bild svg {{ width:260px; height:260px; }}
 .art {{ font-weight:600; margin-bottom:.3rem; }}
 ul {{ margin:.2rem 0; padding-left:1.1rem; }}
 li {{ margin:.35rem 0; }}
 .pfad {{ font-family: Consolas, Menlo, monospace; font-size:.9rem; }}
 .quelle {{ display:block; color:#888; font-size:.78rem; }}
 .endet {{ color:#c62828; font-style:italic; }}
 .plus {{ color:#2e7d32; font-weight:600; margin-left:.4rem; }}
 .fen {{ color:#aaa; font-size:.72rem; margin-top:.4rem; font-family: Consolas, monospace; }}
</style></head><body>
<h1>Repertoire-Check</h1>
<div class="stand">{datetime.now():%d.%m.%Y %H:%M} · Quelle: {html.escape(str(ordner))}</div>
{''.join(teile)}
</body></html>
"""


# ----------------------------------------------------------------------
def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    ap = argparse.ArgumentParser(description="Findet Zugumstellungen in deinen Repertoires.")
    ap.add_argument("pgn", nargs="?", help="statt En Croissant: eine bestimmte PGN prüfen")
    ap.add_argument("--farbe", "-f", help="mit pgn: weiss oder schwarz")
    ap.add_argument("--en-croissant", default=EN_CROISSANT_ORDNER)
    ap.add_argument("--ordner", default=AUSGABE_ORDNER, help="Ordner für den Bericht")
    ap.add_argument("--alle", "-a", action="store_true", help="auch verteilte Gegnerzüge zeigen")
    ap.add_argument("--nicht-oeffnen", action="store_true")
    ap.add_argument("--ergaenzen-aus", metavar="PGN",
                    help="fehlende Linien aus dieser PGN (z. B. CPT-Export) ins Repertoire übernehmen")
    ap.add_argument("--namen-entfernen", action="store_true",
                    help="Eröffnungsnamen am Anfang der Zugkommentare aus allen Repertoires entfernen")
    ap.add_argument("--ignorieren", metavar="NR",
                    help="Funde 'eigene Züge aus dem anderen Repertoire' dauerhaft ignorieren, z. B. 1,3")
    ap.add_argument("--uebernehmen", action="store_true",
                    help="Zugumstellungen aus deinen Lichess-Partien ohne Nachfrage ins Repertoire übernehmen")
    ap.add_argument("--fuellen", action="store_true",
                    help="Lücken automatisch füllen (Fortsetzung aus der Zugumstellung kopieren)")
    args = ap.parse_args()
    interaktiv = len(sys.argv) == 1

    def ende(code=0):
        if interaktiv:
            input("\nEnter zum Beenden ...")
        sys.exit(code)

    try:
        if args.pgn:
            if not args.farbe or args.farbe.lower() not in ("weiss", "weiß", "w", "schwarz", "s"):
                raise SystemExit("Mit einer PGN-Datei bitte --farbe weiss oder --farbe schwarz angeben.")
            farbe = chess.WHITE if args.farbe.lower().startswith("w") else chess.BLACK
            quelle = Path(args.pgn)
            dateien = [(quelle, farbe, quelle.stem)]
        else:
            quelle = en_croissant_ordner(args.en_croissant)
            dateien = finde_repertoires(quelle, NUR_DATEIEN)
            if not dateien:
                raise SystemExit(f"In {quelle} gibt es keine Dateien vom Typ 'Repertoire'.")

        def pruefen():
            ergebnisse = []
            for farbe in (chess.WHITE, chess.BLACK):
                eigene = [(p, n) for p, f, n in dateien if f == farbe]
                if not eigene:
                    continue
                stellungen = sammle_stellungen(eigene)
                res = analysiere(stellungen, farbe, args.alle)
                ergebnisse.append((farbe, [n for _, n in eigene], len(stellungen), res))
                print(f"{'Weiß' if farbe == chess.WHITE else 'Schwarz'} ({', '.join(n for _, n in eigene)}): "
                      f"{len(res[0])} Konflikte, {len(res[2])} Lücken, {len(res[1])} Seitenvarianten")
            return ergebnisse

        # --- Eröffnungsnamen aus den Kommentaren entfernen ---
        if args.namen_entfernen:
            ordner_n = Path(args.ordner) if args.ordner else Path(__file__).resolve().parent
            namen = lade_eroeffnungsnamen(ordner_n)
            print("Entferne Eröffnungsnamen am Anfang der Zugkommentare ...\n"
                  "WICHTIG: Die Repertoires müssen in En Croissant geschlossen sein.")
            for pfad_r, _, name_r in dateien:
                spiele = {name_r: lade_spiele(pfad_r)}
                geaendert = entferne_namen(spiele, namen)
                if geaendert:
                    sicherung = speichere_spiele(pfad_r, spiele[name_r], neu_name(ordner_n, "Backups", "Sicherungen"))
                    print(f"  {name_r}: {geaendert[name_r]} Kommentare bereinigt (Sicherung: {sicherung.name})")
                else:
                    print(f"  {name_r}: keine Eröffnungsnamen gefunden")

        # --- Linien aus einer PGN ergänzen ---
        ordner = Path(args.ordner) if args.ordner else Path.cwd()
        if args.ergaenzen_aus:
            qpfad = Path(args.ergaenzen_aus.strip('"'))
            if not qpfad.is_file():
                raise SystemExit(f"Datei nicht gefunden: {qpfad}")
            with open(qpfad, encoding="utf-8-sig", errors="replace") as f:
                kopf = chess.pgn.read_headers(f)
            if args.farbe:
                qfarbe = chess.WHITE if args.farbe.lower().startswith("w") else chess.BLACK
            elif kopf and "Orientation" in kopf:
                qfarbe = chess.BLACK if kopf["Orientation"].lower() == "black" else chess.WHITE
            else:
                raise SystemExit("Bitte mit --farbe weiss oder --farbe schwarz angeben, "
                                 "in welches Repertoire die Linien sollen.")
            eigene = [(p, n) for p, f, n in dateien if f == qfarbe]
            if not eigene:
                raise SystemExit("Kein Repertoire dieser Farbe gefunden.")
            print(f"Übernehme fehlende Linien aus '{qpfad.name}' ins "
                  f"{'Weiß' if qfarbe == chess.WHITE else 'Schwarz'}-Repertoire ...\n"
                  "WICHTIG: Das Repertoire muss in En Croissant geschlossen sein.")
            spiele = {n: lade_spiele(p) for p, n in eigene}
            neu = ergaenze_aus(qpfad, spiele)
            for d, pf, n in neu:
                print(f"  + {pf}  ({n} Halbzüge)  -> {d}")
            for p, n in eigene:
                if n in {a[0] for a in neu}:
                    sicherung = speichere_spiele(p, spiele[n], neu_name(ordner, "Backups", "Sicherungen"))
                    print(f"Gespeichert: {n}  (Sicherung: {sicherung.name})")
            if not neu:
                print("  Nichts zu ergänzen – alles schon im Repertoire.")

        ergebnisse = pruefen()
        anzahl_luecken = sum(len(r[3][2]) for r in ergebnisse)

        # --- Lücken füllen ---
        fuellen = args.fuellen
        if anzahl_luecken and not fuellen and interaktiv:
            print("\nLücken können automatisch gefüllt werden: Die Fortsetzung aus der Linie, "
                  "in der die Stellung weitergeht, wird (mit Kommentaren) in die Linie kopiert, "
                  "die dort endet. Vorher wird eine Sicherungskopie angelegt.\n"
                  "WICHTIG: Schließe die Repertoire-Dateien in En Croissant vorher, sonst "
                  "überschreibt En Croissant die Änderungen beim nächsten Speichern.")
            fuellen = input("Lücken jetzt füllen? (j/N): ").strip().lower() in ("j", "ja", "y")
        gefuellt = []
        if fuellen and anzahl_luecken:
            for farbe in (chess.WHITE, chess.BLACK):
                eigene = [(p, n) for p, f, n in dateien if f == farbe]
                if not eigene:
                    continue
                spiele = {n: lade_spiele(p) for p, n in eigene}
                aenderungen = fuelle_luecken(spiele, farbe)
                if not aenderungen:
                    continue
                geaendert = {a[0] for a in aenderungen}
                for p, n in eigene:
                    if n in geaendert:
                        sicherung = speichere_spiele(p, spiele[n], neu_name(ordner, "Backups", "Sicherungen"))
                        print(f"Gespeichert: {n}  (Sicherung: {sicherung.name})")
                gefuellt += aenderungen
            print(f"{len(gefuellt)} Lücken gefüllt. Prüfe erneut ...")
            ergebnisse = pruefen()

        # --- Zugumstellungen aus deinen Lichess-Partien ---
        zugumstellungen, uebernommen = None, []
        daten_pfad = neu_name(ordner, f"lichess_check_{LICHESS_BENUTZER}_data.json", f"lichess_check_{LICHESS_BENUTZER}_daten.json")
        if PARTIEN_ZUGUMSTELLUNGEN and LICHESS_BENUTZER and not args.pgn:
            if not daten_pfad.is_file():
                print(f"Hinweis: {daten_pfad.name} nicht gefunden – Partien werden nicht durchsucht.")
            else:
                daten = json.loads(daten_pfad.read_text(encoding="utf-8"))

                def suche():
                    erg = {}
                    for farbe in (chess.WHITE, chess.BLACK):
                        eigene = [(p, n) for p, f, n in dateien if f == farbe]
                        if eigene:
                            erg[farbe] = partie_zugumstellungen(sammle_stellungen(eigene), farbe, daten)
                    return erg

                global IGNORIERT_AKTUELL
                IGNORIERT_AKTUELL = lade_ignoriert(ordner)
                zugumstellungen = suche()
                for farbe_, l_ in zugumstellungen.items():     # ignorierte werden nicht übernommen
                    for f_ in l_:
                        if (("ZW" if farbe_ == chess.WHITE else "ZS"), chess.Board(f_["fen"]).epd(), f_["san"]) in IGNORIERT_AKTUELL:
                            f_["anschliessbar_vorher"], f_["anschliessbar"] = f_["anschliessbar"], False
                            f_["ignoriert"] = True
                anschliessbar = sum(1 for l in zugumstellungen.values() for f in l if f["anschliessbar"])
                print(f"Zugumstellungen aus deinen Partien: "
                      f"{sum(len(l) for l in zugumstellungen.values())} gefunden, "
                      f"{anschliessbar} davon übernehmbar.")
                uebern = args.uebernehmen
                if anschliessbar and not uebern and interaktiv:
                    print("\nDiese Gegnerzüge können als zusätzliche Zugfolge ins Repertoire "
                          "übernommen werden; die Fortsetzung wird aus der bekannten Stellung kopiert. "
                          "Vorher wird eine Sicherungskopie angelegt (Repertoire in En Croissant schließen!).")
                    uebern = input("Zugumstellungen jetzt übernehmen? (j/N): ").strip().lower() in ("j", "ja", "y")
                if uebern and anschliessbar:
                    for farbe in (chess.WHITE, chess.BLACK):
                        eigene = [(p, n) for p, f, n in dateien if f == farbe]
                        if not eigene or not zugumstellungen.get(farbe):
                            continue
                        spiele = {n: lade_spiele(p) for p, n in eigene}
                        neu = uebernehme_zugumstellungen(spiele, zugumstellungen[farbe])
                        if not neu:
                            continue
                        fuelle_luecken(spiele, farbe)  # Fortsetzung an die neuen Züge hängen
                        for p, n in eigene:
                            if n in {a[0] for a in neu}:
                                sicherung = speichere_spiele(p, spiele[n], neu_name(ordner, "Backups", "Sicherungen"))
                                print(f"Gespeichert: {n}  (Sicherung: {sicherung.name})")
                        uebernommen += neu
                    print(f"{len(uebernommen)} Zugumstellungen übernommen. Prüfe erneut ...")
                    ergebnisse = pruefen()
                    zugumstellungen = suche()

        ordner.mkdir(parents=True, exist_ok=True)
        ziel = ordner / "repertoire_check.html"
        # --- Eigene Züge aus dem andersfarbigen Repertoire ---
        andersfarbig = None
        weiss = [(p, n) for p, f, n in dateien if f == chess.WHITE]
        schwarz = [(p, n) for p, f, n in dateien if f == chess.BLACK]
        if weiss and schwarz:
            st_w, st_s = sammle_stellungen(weiss), sammle_stellungen(schwarz)
            roh = {chess.WHITE: andersfarbige_zuege(st_w, chess.WHITE, st_s),
                   chess.BLACK: andersfarbige_zuege(st_s, chess.BLACK, st_w)}

            def filtern():
                ign = lade_ignoriert(ordner)
                erg = {}
                nr = 1
                for farbe in (chess.WHITE, chess.BLACK):
                    uebrig, weg = filtere_ignoriert(roh[farbe], farbe, ign)
                    for f in uebrig:
                        f["nr"], f["farbe"] = nr, farbe
                        nr += 1
                    erg[farbe], erg[("ign", farbe)] = uebrig, weg
                return erg

            andersfarbig = filtern()
            alle_funde = andersfarbig[chess.WHITE] + andersfarbig[chess.BLACK]
            print(f"Eigene Züge aus dem anderen Repertoire, die fehlen: "
                  f"{len(andersfarbig[chess.WHITE])} im Weiß-, {len(andersfarbig[chess.BLACK])} im Schwarz-Repertoire")
            auswahl = args.ignorieren or ""
            if alle_funde and not auswahl and interaktiv:
                for f in alle_funde:
                    seite = "Weiß" if f["farbe"] == chess.WHITE else "Schwarz"
                    print(f"  #{f['nr']}  {seite}-Repertoire: nach {f['pfad_dieses']} fehlt "
                          f"{', '.join(sorted(f['fehlend']))}")
                auswahl = input("Nummern, die du dauerhaft ignorieren willst (z. B. 1,3 – Enter = keine): ")
            nummern = {int(x) for x in auswahl.replace(" ", ",").split(",") if x.strip().isdigit()}
            if nummern:
                neue = [("W" if f["farbe"] == chess.WHITE else "S", f["epd"], san, f["pfad_dieses"])
                        for f in alle_funde if f["nr"] in nummern for san in sorted(f["fehlend"])]
                schreibe_ignoriert(ordner, neue)
                print(f"{len(neue)} Einträge zur Ignorierliste ({IGNORIER_DATEI_NAME}) hinzugefügt.")
                andersfarbig = filtern()

        ziel.write_text(baue_html(ergebnisse, quelle, args.alle, gefuellt, zugumstellungen, uebernommen,
                                  andersfarbig), encoding="utf-8")
        print(f"Bericht: {ziel}")
        if not args.nicht_oeffnen:
            import webbrowser
            webbrowser.open(ziel.resolve().as_uri())
    except SystemExit as e:
        if e.code not in (None, 0):
            print(e.code if isinstance(e.code, str) else "Abbruch.")
            ende(1)
        raise
    ende(0)


if __name__ == "__main__":
    main()
