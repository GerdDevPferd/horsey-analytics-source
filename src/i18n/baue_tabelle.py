"""Baut en.json aus items.json (Original-Fragmente) und tr/*.py (Übersetzungen).
Format: [[deutsch, englisch, nur_text], ...]  nur_text=1: nicht in <script>-Blöcken anwenden."""
import json, runpy, sys
from pathlib import Path
hier = Path(__file__).parent
items = json.load(open(hier / "items.json", encoding="utf-8"))
tab = {}
ns_e_alle = {}
for f in sorted((hier / "tr").glob("t*.py")):
    ns_e_alle.update(runpy.run_path(str(f)).get("E", {}))
for f in sorted((hier / "tr").glob("t*.py")):
    ns = runpy.run_path(str(f))
    for i, en in ns.get("E", {}).items():
        de = items[i][2]
        if de != en:
            tab[de] = [en, 1]
    for de, en in ns.get("T", []):          # nur außerhalb von <script>
        if de != en:
            tab[de] = [en, 1]
    for i, de_ers, en_ers in ns.get("D", []):     # abgewandelte Fassung eines Eintrags
        de, en = items[i][2], tab.get(items[i][2], [None])[0] or ns_e_alle.get(i)
        if en is None:
            continue
        for a, b in de_ers:
            assert a in de, (i, a)
            de = de.replace(a, b)
        for a, b in en_ers:
            assert a in en, (i, a)
            en = en.replace(a, b)
        tab[de] = [en, 1]
    for de, en in ns.get("S", []):
        if de != en:
            tab[de] = [en, 0]
# Dateinamen, die im deutschen Text seit Dezember 2026 englisch sind: Schlüssel zusätzlich in neuer Form
UMBENANNT = [("„Repertoire-Sicherungen“", "„Repertoire Backups“"), ("Weiss/Schwarz.pgn", "White/Black.pgn"),
             ("„Name (ohne seltene).pgn“", "„Name (without rare).pgn“"),
             ("eine schon vorhandene „(ohne seltene)“-Datei wird überschrieben",
              "eine schon vorhandene „(without rare)“-Datei (bzw. ältere „(ohne seltene)“-Datei) wird überschrieben"),
             ("schach_werkzeuge_einstellungen.json", "repertoire_tools_settings.json"),
             ("schach_werkzeuge_protokoll.txt", "repertoire_tools_log.txt"),
             ("repertoire_check_ignorieren.txt", "repertoire_check_ignore.txt"),
             ("%LOCALAPPDATA%\\SchachWerkzeuge", "%LOCALAPPDATA%\\RepertoireTools")]
for de, (en, nt) in list(tab.items()):
    neu = de
    for a, b in UMBENANNT:
        neu = neu.replace(a, b)
    if neu != de:
        tab.setdefault(neu, [en.replace("an existing “(without rare)” file is overwritten",
                                         "an existing “(without rare)” file (or older “(ohne seltene)” file) is overwritten"), nt])
# Reiter „Builder“ heißt seit 2026-12-08 „Repertoire“: Schlüssel zusätzlich in neuer Form
R_BUILDER = runpy.run_path(str(hier / "umbenennen_builder.py"))["R"]
for de, (en, nt) in list(tab.items()):
    neu, en_neu = de, en
    for a, b, ea, eb in R_BUILDER:
        if a in neu:
            neu = neu.replace(a, b)
            en_neu = en_neu.replace(ea, eb)
    if neu != de:
        tab.setdefault(neu, [en_neu, nt])
liste = [[de, en, nt] for de, (en, nt) in tab.items()]
ziel = Path(sys.argv[1]) if len(sys.argv) > 1 else hier / "en.json"
ziel.write_text(json.dumps(liste, ensure_ascii=False), encoding="utf-8")
print(ziel, len(liste))
