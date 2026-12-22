# Horsey Analytics – old desktop version (Python)

> **This is the old Windows program.** The current version is the web app in the main folder of this repository – see [README](../README.md). Deutsch: Das ist die alte Python-Fassung; die Hauptfassung ist die Web-App im Hauptordner.

**Build, check and train your chess opening repertoire – with your own games from Lichess and Chess.com, the Lichess
opening database and Stockfish.** A desktop program for Windows, written in Python. German and English.

*Deutsch: [weiter unten](#deutsch).*

![Editor](screenshots/editor.png)

## Features

- **Trainer** – your repertoire with spaced repetition, line by line. Games you actually played count as reviews.
  Plus tactics puzzles and endgames you let slip in your own games, critical positions, traps and a progress page.
- **Repertoire editor** – PGN files as a move tree, live Stockfish, the Lichess database or your own games next to the
  board, thin green arrows for your repertoire moves, transpositions marked ⇄, comments.
- **Positions** – new positions from your games that your repertoire does not cover yet, rare lines, weak moves
  (Stockfish) and traps you can set.
- **Check** – conflicts, gaps and transpositions across all files of one colour; take them over with one click.
- **Merger** – merge a foreign PGN (book, course, study) into your repertoire, decision by decision.
- **Games check** – where you or your opponent left the repertoire, how well you come out of the opening, a forecast of
  what a flawless repertoire would be worth.
- **Analysis board** with tabs and saved analyses; **export** as PDF report, PGN or Lichess study.

| Trainer | Positions |
|---|---|
| ![Trainer](screenshots/trainer.png) | ![Positions](screenshots/positions.png) |

## Installation (Windows)

1. Install [Python 3](https://www.python.org/downloads/) – tick **“Add Python to PATH”**.
2. Open a command prompt and run: `pip install chess pywebview`
3. Download `Horsey Analytics.pyw` from this repository, put it in a folder of its own and double-click it.
4. In **Settings › General** enter your Lichess name (optionally your Chess.com name) and a
   [Lichess token](https://lichess.org/account/oauth/token) (no scopes needed – used for the opening database).
5. In **Settings › Stockfish** click “Download Stockfish”.
6. Put your repertoire PGN files into the `Repertoires` folder next to the program (or choose another folder in the
   settings), or create a new repertoire in the editor.

Full manual: [MANUAL.md](MANUAL.md) (English) · [ANLEITUNG.md](ANLEITUNG.md) (Deutsch).

Your settings stay next to the program (`repertoire_tools_settings.json`), learning progress and cached data in
`%LOCALAPPDATA%\RepertoireTools`. Nothing is sent anywhere except requests to Lichess and Chess.com for your games and
database figures.

## Building from source

`Horsey Analytics.pyw` is one file built from `src/`:

```
python src/baue_einzeldatei.py "Horsey Analytics.pyw"
```

- `src/Repertoire Tools.pyw` – main program (internal file name kept from the earlier name)
- `src/lichess_check.py`, `src/repertoire_check.py`, `src/repertoire_builder.py` – games check, repertoire check, builder
- `src/i18n/` – English translations (`tr/*.py`), built into the program by `baue_tabelle.py`

## Licence

Horsey Analytics is free software under the [GNU Affero General Public License](../LICENSE), version 3 or later (it
builds on python-chess, which is GPL-3.0). Name and logo are [not covered](../NAME-AND-LOGO.md).

Third-party parts:
- [python-chess](https://github.com/niklasf/python-chess) (GPL-3.0), [pywebview](https://pywebview.flowrl.com/) (BSD-3-Clause)
- [Stockfish](https://stockfishchess.org/) is downloaded on request from its official site (GPL-3.0)
- Piece sets from [Lichess](https://github.com/lichess-org/lila): cburnett and Merida (GPLv2+), Chessnut (Apache 2.0),
  Celtic, Fantasy, Spatial (MIT, Maurizio Monge), MPChess (GPLv3+, Maxime Chupin), Papercut (CC BY 4.0, Nikolay Anzarov), Totoy (CC BY 4.0, Kosal Sen),
  RhosGFX (CC0); Maestro, Tatiana, Staunty, Fresca, Cardinal (sadsnake1) and California (Jerry S.) under CC BY-NC-SA 4.0 –
  non-commercial use only
- Opening names: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0)

Not affiliated with Lichess or Chess.com.

---

## Deutsch

**Eröffnungsrepertoire aufbauen, prüfen und trainieren – mit deinen eigenen Partien von Lichess und Chess.com, der
Lichess-Datenbank und Stockfish.** Ein Windows-Programm in Python, auf Deutsch und Englisch.

### Funktionen

- **Trainer**: Repertoire mit Spaced Repetition, Linie für Linie; echte Partien zählen als Wiederholung. Dazu
  Taktik-Aufgaben und verschenkte Endspiele aus deinen Partien, kritische Stellungen, Fallen, Fortschritt.
- **Editor**: PGN-Repertoires als Zugbaum, Stockfish, Lichess-Datenbank oder eigene Partien, grüne Pfeile für
  Repertoire-Züge, Zugumstellungen ⇄, Kommentare.
- **Stellungen**: neue, seltene und schwache Stellungen, Fallen. **Prüfen**: Konflikte, Lücken, Zugumstellungen – per
  Klick übernehmen. **Merger** für fremde PGNs. **Partien-Check** mit Prognose. **Analysebrett**, **Export** (PDF, PGN,
  Lichess-Studie).

### Installation

1. [Python 3](https://www.python.org/downloads/) installieren, dabei **„Add Python to PATH“** anhaken.
2. In der Eingabeaufforderung: `pip install chess pywebview`
3. `Horsey Analytics.pyw` in einen eigenen Ordner legen und per Doppelklick starten.
4. Unter **Optionen › Allgemein** Lichess-Namen (optional Chess.com-Namen) und ein
   [Lichess-Token](https://lichess.org/account/oauth/token) eintragen (keine Häkchen nötig).
5. Unter **Optionen › Stockfish** „Stockfish herunterladen“ klicken.
6. Repertoire-PGNs in den Ordner `Repertoires` neben dem Programm legen oder im Editor ein neues Repertoire anlegen.

Ausführlich: [ANLEITUNG.md](ANLEITUNG.md).

Lizenz: AGPL-3.0-or-later (siehe oben und [LICENSE](../LICENSE)).
