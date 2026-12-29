# Horsey Analytics

**Build, check and train your chess opening repertoire – with your own games from Lichess and Chess.com, the Lichess
opening database and Stockfish.** A web app that runs entirely in your browser: no installation, no account, your
data stays on your computer. Installable as an app (PWA) in Edge or Chrome. German and English.

**Try it: [horsey-analytics.pages.dev](https://horsey-analytics.pages.dev)** (beta)

Source code: [GerdDevPferd/horsey-analytics-source](https://github.com/GerdDevPferd/horsey-analytics-source) – bug reports and ideas welcome as issues.

*Deutsch: [weiter unten](#deutsch).*

## Features

- **Repertoire editor** – your PGN files as a move tree, live Stockfish, the Lichess database or your own games next
  to the board, repertoire arrows, transpositions marked ⇄, comments, opening explanations from Wikibooks.
- **Trainer** – your repertoire with spaced repetition, line by line; games you actually played count as reviews.
  Plus critical positions, traps, tactics, endgames and unconverted advantages from your own games, and a progress page.
- **Positions** – new positions from your games that your repertoire does not cover yet, rare lines, weak moves
  (Stockfish) and traps you can set.
- **Check** – conflicts, gaps and transpositions across all files of one colour; take them over with one click.
- **Merger** and **Derive** – merge a foreign PGN into your repertoire, or build a repertoire from a player's games.
- **Opponent** – what a Lichess player plays against your repertoire.
- **Games** – load your games from Lichess and Chess.com, see where you or your opponent left the repertoire, how
  well you come out of the opening, and a forecast of what a flawless repertoire would be worth.
- **Analysis board** with Stockfish 19 (WebAssembly, multi-threaded), game review, Maia 3 (which moves
  humans of a given rating play) and a visual evaluation (square control, strong squares,
  hanging pieces); **export** as PDF report, PGN or Lichess study.
- **Full backup** of all app data in one file, restorable in any browser.

## How it works

- Your repertoire PGN files stay in a folder on your computer; the app reads and writes them via the File System
  Access API (Edge/Chrome). Before the first change of a session it saves a backup to `Web-Backups/`. In Firefox
  the files live in the browser's private storage instead (load PGNs, download all as ZIP).
- Learning progress, games and cached database figures are stored in the browser (IndexedDB).
- Network requests go only to Lichess (games, opening database, ready-made evaluations, tablebase, login via OAuth with PKCE), Chess.com
  (games), Wikibooks (opening explanations), GitHub (opening names from lichess-org/chess-openings) and, once when
  Maia is switched on, Hugging Face (Maia 3 model). If you switch on the sync between PC and phone, Google
  (login and one file in the hidden app folder of your own Google Drive). A small Cloudflare function
  (`functions/api/google-token.ts`) exchanges the Google sign-in for access tokens and stores nothing. A second one
  (`functions/api/feedback.ts`, needs the secret `RESEND_API_KEY`) mails the feedback form to the developer via Resend.
  Cloudflare Web Analytics counts page views without cookies. There is no account.

## Development

```
npm install
npm run dev      # http://localhost:5173
npm run check    # type check
npm run build    # output in dist/
```

Svelte 5 + TypeScript, Vite, [Chessground](https://github.com/lichess-org/chessground) (board),
[chessops](https://github.com/niklasf/chessops) (rules), [Stockfish.js](https://github.com/nmrugg/stockfish.js)
(engine), [idb](https://github.com/jakearchibald/idb) (storage), vite-plugin-pwa.

Multi-threaded Stockfish needs the headers `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp`. Vite sets them locally; on Cloudflare Pages they come from
`public/_headers`. Without them the app falls back to single-threaded Stockfish.

Deployment: Cloudflare Pages – build command `npm run build`, output directory `dist`, root directory empty (repository root).

## Old desktop version

The earlier Windows program written in Python (`Horsey Analytics.pyw`) is in [legacy/](legacy/).

## Licence

Copyright (C) 2026 Leon Alscher.

Horsey Analytics is free software under the [GNU Affero General Public License](LICENSE), version 3 or later (like
Lichess): if you offer a changed version, also as a website, you must publish its source code under the same licence.
Versions before 22 December 2026 were published under the GPL-3.0-or-later.

**The name "Horsey Analytics" and the logo are not covered by the licence.** Changed versions that you publish need
their own name and logo, see [NAME-AND-LOGO.md](NAME-AND-LOGO.md).

Third-party parts:
- [Chessground](https://github.com/lichess-org/chessground), [chessops](https://github.com/niklasf/chessops),
  [Stockfish](https://stockfishchess.org/) (GPL-3.0)
- [Maia 3](https://github.com/CSSLab/maia3) (CSSLab, University of Toronto, AGPL-3.0), ONNX export
  [bqrio/maia3-onnx](https://huggingface.co/bqrio/maia3-onnx), run with
  [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT)
- [Tabler Icons](https://tabler.io/icons) (MIT), sounds from [Lichess](https://github.com/lichess-org/lila) (AGPL-3.0), the Lichess logo (sadsnake1, used only to link to lichess.org) – see
  [public/licenses/](public/licenses/)
- Piece sets from Lichess: cburnett and Merida (GPLv2+), Chessnut (Apache 2.0), Celtic, Fantasy, Spatial (MIT,
  Maurizio Monge), MPChess (GPLv3+, Maxime Chupin), Papercut (CC BY 4.0, Nikolay Anzarov), Totoy (CC BY 4.0, Kosal
  Sen), kiwen-suwi (CC BY 4.0, neverRare), RhosGFX (CC0); Maestro, Tatiana, Staunty, Fresca, Cardinal (sadsnake1)
  and California (Jerry S.) under CC BY-NC-SA 4.0 – non-commercial use only
- Opening names: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0)

Not affiliated with Lichess or Chess.com.

---

## Deutsch

**Eröffnungsrepertoire aufbauen, prüfen und trainieren – mit deinen eigenen Partien von Lichess und Chess.com, der
Lichess-Datenbank und Stockfish.** Eine Web-App, die komplett im Browser läuft: keine Installation, kein Server, deine
Daten bleiben auf deinem Rechner. In Edge oder Chrome als App installierbar. Deutsch und Englisch.

- **Editor**: PGN-Repertoires als Zugbaum mit Stockfish, Lichess-Datenbank oder eigenen Partien, Zugumstellungen ⇄,
  Kommentare, Erklärungen aus Wikibooks.
- **Trainer**: Spaced Repetition Linie für Linie, echte Partien zählen als Wiederholung; kritische Stellungen, Fallen,
  Taktik, Endspiele und verschenkte Vorteile aus deinen Partien, Fortschritt.
- **Stellungen** (neu, selten, schwach, Fallen), **Prüfen**, **Merger**, **Ableiten**, **Gegner**.
- **Partien** von Lichess und Chess.com mit Abgleich gegen das Repertoire und Prognose.
- **Analysebrett** mit Stockfish 19, Partie-Review, praktischen Zügen, Maia 3 und sichtbarer Bewertung; **Export** als
  PDF, PGN oder Lichess-Studie; **Komplett-Sicherung** aller Daten.

Die Repertoire-Dateien bleiben in einem Ordner auf deinem Rechner (Freigabe einmal in Edge/Chrome; in Firefox im
Speicher des Browsers), Lernstände und Partien im Browser. Die alte Python-Fassung liegt in [legacy/](legacy/).

Lizenz: AGPL-3.0-or-later (siehe oben und [LICENSE](LICENSE)). Name und Logo fallen nicht darunter: Veröffentlichte
veränderte Fassungen brauchen eigene, siehe [NAME-AND-LOGO.md](NAME-AND-LOGO.md#deutsch).
