"""Baut die Woodpecker-Sammlungen (public/puzzles/) aus der Lichess-Puzzle-Datenbank (CC0).

Quelle: https://database.lichess.org/#puzzles bzw. https://huggingface.co/datasets/Lichess/chess-puzzles
Aufruf: python scripts/woodpecker_sammlungen.py <puzzles.parquet|.csv> public/puzzles

Je Thema und Stufe eine feste Sammlung (gleich für alle Nutzer, wie es die Woodpecker-Methode braucht):
nur bewährte Aufgaben (beliebt, oft gespielt, sichere Wertung), Auswahl deterministisch per Hash der PuzzleId.
"""
import hashlib
import json
import os
import sys

import pyarrow.parquet as pq

STUFEN = {
    "leicht": (1000, 1450),
    "mittel": (1450, 1900),
    "schwer": (1900, 2400),
}
# Thema (Lichess-Tag) -> Größe je Stufe; "mix" = alle Themen gemischt (klassisches Woodpecker)
THEMEN = {
    "mix": 500,
    "fork": 200,
    "pin": 200,
    "skewer": 150,
    "discoveredAttack": 200,
    "doubleCheck": 120,
    "deflection": 200,
    "attraction": 200,
    "hangingPiece": 200,
    "trappedPiece": 150,
    "sacrifice": 200,
    "intermezzo": 150,
    "clearance": 120,
    "xRayAttack": 120,
    "quietMove": 200,
    "defensiveMove": 200,
    "mateIn1": 200,
    "mateIn2": 200,
    "mateIn3": 150,
    "backRankMate": 150,
    "promotion": 150,
    "endgame": 200,
}


def h(s: str) -> str:
    return hashlib.sha1(s.encode()).hexdigest()


def main(quelle: str, ziel: str) -> None:
    t = pq.read_table(quelle, columns=["PuzzleId", "FEN", "Moves", "Rating", "RatingDeviation", "Popularity", "NbPlays", "Themes"])
    d = t.to_pydict()
    n = len(d["PuzzleId"])
    kand: dict[tuple[str, str], list] = {}
    for i in range(n):
        if d["Popularity"][i] < 85 or d["NbPlays"][i] < 1000 or d["RatingDeviation"][i] > 80:
            continue
        r = d["Rating"][i]
        stufe = next((s for s, (a, b) in STUFEN.items() if a <= r < b), None)
        if not stufe:
            continue
        themen = list(d["Themes"][i] or [])
        zuege = d["Moves"][i].split()
        if len(zuege) < 2 or len(zuege) > 12:
            continue
        eintrag = [d["PuzzleId"][i], d["FEN"][i], d["Moves"][i], r, " ".join(themen)]
        for th in ["mix", *themen]:
            if th in THEMEN:
                kand.setdefault((th, stufe), []).append(eintrag)
    os.makedirs(ziel, exist_ok=True)
    index = []
    for th, groesse in THEMEN.items():
        for stufe in STUFEN:
            l = kand.get((th, stufe), [])
            l.sort(key=lambda e: h(th + e[0]))
            wahl = sorted(l[:groesse], key=lambda e: e[3])  # leichtere zuerst
            if len(wahl) < 50:
                continue
            sid = f"{th}-{stufe}"
            with open(os.path.join(ziel, sid + ".json"), "w") as f:
                json.dump({"id": sid, "thema": th, "stufe": stufe, "p": wahl}, f, separators=(",", ":"))
            rs = [e[3] for e in wahl]
            index.append({"id": sid, "thema": th, "stufe": stufe, "n": len(wahl), "von": min(rs), "bis": max(rs)})
            print(sid, len(wahl))
    with open(os.path.join(ziel, "index.json"), "w") as f:
        json.dump({"quelle": "Lichess puzzle database (CC0), https://database.lichess.org/#puzzles", "sammlungen": index}, f, separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
