# Horsey Analytics – Manual

A program with its own window for the **Trainer**, **Repertoire** (tab, called “Builder” until 8 Dec: editor, positions (new, rare, bad, traps), check, merger, statistics, derive, opponent), **Games Check**, **Export**. En Croissant is no longer needed.
No browser tab, no console window, and no settings to edit in a text editor.

## Setup (once)

1. Copy `Horsey Analytics.pyw` into your scripts folder and replace the old version. **This is the only program
   file.** Games Check, Repertoire Check and Repertoire Builder are packed inside it. You can delete the earlier single
   files `lichess_check.py`, `repertoire_check.py`, `repertoire_builder.py` (and, if still there, `repertoire_bauer.py`
   and `Schach-Werkzeuge.pyw`).

   In the same folder the program finds your settings, saved games, evaluations, reports, its data folder and your
   ignore list again. Since December 2026 the files and folders the program creates have English names; existing ones
   are renamed automatically at the first start (see "Language and file names").
2. For a **real program window**, enter this once in the command prompt:
   ```
   pip install pywebview
   ```
   This is optional. Without pywebview the program opens its own Edge window in app mode, without tabs and address bar,
   which looks almost the same. If Smart App Control blocks pywebview, the program uses Edge automatically.
3. **Icon:** on start the program creates a shortcut "Horsey Analytics" with the knight icon next to the `.pyw` and in
   the Start menu. A `.pyw` file itself always shows the Python icon in Explorer – that cannot be changed. Best start via
   the shortcut and pin the running program to the taskbar (unpin an earlier pinned version first); then the taskbar
   shows the knight too.
   **Python from the Microsoft Store:** Windows then redirects everything Python writes under AppData into a private
   package folder. The Start menu does not see shortcuts created that way – so right-click the shortcut next to the
   `.pyw` and choose "Pin to Start" or "Pin to taskbar". The local data then lives under
   `%LOCALAPPDATA%\Packages\PythonSoftwareFoundation…\LocalCache\Local\RepertoireTools`; the exact path is shown in
   the log on start ("Local data"). Python from python.org has no such redirection; when you switch, the program copies
   the data from the package folder to the normal place once (reinstall pywebview and chess then).
4. **Repertoire folder** (Settings › General) **and Stockfish** (Settings › Stockfish):
   - *Repertoire folder*: the folder with your repertoire PGNs. If you used En Croissant so far, the program enters its
     folder here on first start, so nothing changes.
   - *Download Stockfish* fetches the official Windows version from stockfishchess.org to
     `%LOCALAPPDATA%\RepertoireTools\stockfish` (about 100 MB). An existing Stockfish (e.g. in En Croissant's engine
     folder) is still found.

## Language and file names

- **Language:** Settings › Display › "Sprache / Language": *Automatic* (follows the Windows language), *Deutsch* or
  *English*. It applies to the whole interface, the reports, the help and the "?" explanations.
- **English file and folder names:** everything the program creates has had English names since December 2026. At the
  first start existing files are renamed; nothing is deleted. If a file is open at that moment, it keeps its old name
  until the next start. The most important ones:

  | before | now |
  |---|---|
  | `schach_werkzeuge_einstellungen.json` | `repertoire_tools_settings.json` |
  | `schach_werkzeuge_protokoll.txt` | `repertoire_tools_log.txt` |
  | `repertoire_builder_daten` (with `partien.pgn`, `eroeffnungen.json`, `sicherungen` …) | `repertoire_builder_data` (`games.pgn`, `openings.json`, `backups` …) |
  | `Repertoire-Sicherungen` | `Repertoire Backups` |
  | `Repertoire-Builder Weiss/Schwarz.pgn` | `Repertoire-Builder White/Black.pgn` |
  | `lichess_check_<name>_daten.json`, `…_dauer.json`, `…_auswertung.cache` | `…_data.json`, `…_duration.json`, `…_analysis.cache` |
  | `lichess_rating_verlauf.json`, `lichess_studien.json` | `lichess_rating_history.json`, `lichess_studies.json` |
  | `repertoire_check_verlauf.json`, `repertoire_check_ignorieren.txt` | `repertoire_check_history.json`, `repertoire_check_ignore.txt` |
  | `Sicherungen` (in the output folder) | `Backups` |
  | `%LOCALAPPDATA%\SchachWerkzeuge` | `%LOCALAPPDATA%\RepertoireTools` |

  Your own repertoire files are **not** renamed. If you entered your own folder under "Folder for backups", it also
  stays as it is.

## Where the data lives

**Folder for your files** (Settings → General, since 7 December 2026): everything you open yourself is in one folder
with subfolders – `Repertoires` (if no separate repertoire folder is entered), `Exports\Reports` (PDF report),
`Exports\Tactics` (tactics as PGN), `Analyses` (every saved analysis as PGN) and `Repertoire Backups` (if no separate
backup folder is entered). Empty = program folder. When you change it, existing exports and backups are copied into it
once; the old ones stay. The former field "Folder for reports and data" is now "Folder for program data" and only holds
internal data.

Since December 2026 reports, learning progress (trainer, tactics, critical positions, opponents), the Repertoire
Builder's data folder and the log are kept **locally** under `%LOCALAPPDATA%\RepertoireTools\data` – faster and without
sync conflicts when the program lives in Google Drive. On first start the program **copies** the existing files there;
the old ones in the program folder stay and can be deleted once everything works. Only `Horsey Analytics.pyw`, the
settings (`repertoire_tools_settings.json`), the shortcut and the backups ("Repertoire Backups") stay in the program
folder. If you had entered your own folder (not the program folder) under "Folder for reports and data", it stays.
Note: the trainer progress is therefore no longer synced between several PCs via Drive.

## Repertoire folder (without En Croissant)

- Every `.pgn` in the **repertoire folder** (including subfolders) counts as a repertoire – except the
  "Repertoire-Builder …" files, the "(without rare)"/"(ohne seltene)" copies and files that are not repertoires according
  to an En Croissant `.info` file (e.g. game collections).
- The **colour** is best stated in the PGN header: `[Orientation "white"]` or `[Orientation "black"]`. If it is missing,
  it is guessed; in the Repertoire Builder you can change it with ⇄. An empty file is enough for a new repertoire.
- **Repertoire Builder:** chosen moves are written straight into the responsible repertoire file, attached to the last
  position of the path that the file already knows (also via transposition), with the comment "neu (Repertoire-Builder,
  date)". A backup copy is made first in `repertoire_builder_data\backups`. "↶" takes a move back only in the
  Builder, not in the file.
- Games Check, Check, "without rare lines", position search and backups all work with the same folder.
- The files should not be open in another chess program at the same time while they are being changed.

## Starting and closing

- **Start:** double-click `Horsey Analytics.pyw`.
- **Close:** close the window with ✕. That ends the program properly (data is saved, Stockfish is stopped). Only the Edge
  fallback window also has a "Quit" button at the bottom left.
- A second double-click just opens another window to the running program.

## The tabs

**Help:** its own tab with an introduction for new users. The small "?" buttons in the program show a short explanation
on click and jump from there to the matching section of the help.

**Repertoire Builder:** new games are loaded in the background at start. Threshold and look-ahead are set in the header;
"Repertoire files ▾" and "Statistics basis ▾" open there as menus. Under "Repertoire files" you tick any number of
repertoires; several per colour are merged. Suggestions are sorted by repertoire file. Which file is responsible
follows from its start: if all lines of a file begin with the same moves up to your first own move (e.g. "1.e4 c5" in
"Sicilian"), it only gets positions after that. A file that already branches at the first move (e.g. your general Black
repertoire with 1.e4 and 1.d4) gets everything else, including 1.d3 or 1.c4. Stockfish evaluations and suggestions are
stored permanently and only replaced by deeper calculations. Whether the limit is time or depth is set under Settings →
Repertoire Builder. With "Stockfish: … missing · calculate all" (top right) Stockfish evaluates every position that is
still missing or only calculated more shallowly. You can cancel at any time; finished results stay saved.

**Games Check**
- *Check*: loads new games, with Lichess evaluations, Stockfish and a new analysis. The options next to it replace the
  former command-line switches.
- *Repertoires*: a tick per repertoire file to check against. "Apply" re-checks the saved games right away (without
  loading new ones); the choice also applies to later checks.
- *Period*: limits the statistics (novelties, positions, evaluation, course) to certain months. "Apply" rebuilds the
  analysis; the game list still shows all games. If the period starts before your oldest saved game, the older games
  are loaded from Lichess (the very first run only fetches the last 100).
- *Cancel* appears while Stockfish is calculating. Finished games are saved and the rest is done in the next run.
- *Search position* finds a move sequence in your games.
- The report appears directly below, split into tabs: Games, Novelties & end of repertoire, Positions, Evaluation,
  Openings, Course & score, Playing volume. Links to Lichess open in your browser. Per game: clicking the diagram opens
  Lichess, icon buttons open the whole game in the analysis board or the position in the editor. In “Novelties & end of
  repertoire” clicking a diagram opens the editor.

**Check** (sub-tab in the Repertoire Builder, formerly its own "Repertoire Check" tab)
- *Check repertoires*, optionally with spread opponent moves. All files of one colour are checked together (including
  transpositions between files); *Repertoires ▾* chooses the files (remembered).
- *Fill gaps*, *Take over transpositions from games* (only cases where the opponent chose another move order and you
  did not leave the repertoire yourself) and *Remove opening names* change your repertoire files. A backup copy is always made.
- *Ignore*: enter the numbers of findings (#1, #2 … in the report). To undo, delete the line in
  `repertoire_check_ignore.txt`.
- "Add missing lines from PGN" is gone – the Merger does that now. The Lichess study is now in the Export tab.

**Positions** (sub-tab of Repertoire, since 8 Dec evening; replaces “New positions” and “Rare positions”): three
categories at the top, switched with a click – *New* (you have no move yet), *Rare* (hardly to be expected) and *Bad*
(according to Stockfish: your move at least 10 percentage points of win chance worse than the best, or a line end with at
most 40 % – both adjustable at the top; *Check with Stockfish* evaluates every position where you are to move and every line
end for 0.3 s each, cancelling keeps everything, data in `repertoire_bad.json`). Laid out like the editor: list on the left,
board with move tools, Stockfish and database on the right, category information and the draft lines at the bottom right.
Moves you play do **not** go into the repertoire straight away but into a draft (✎, saved in `repertoire_positions.json`);
*Add* writes a line into the file of the same colour that already knows its start (with backup), *Add all lines*, *Discard
draft*. × ignores a position (listed at the bottom under “Ignored”, ↺ brings it back). Keys: PgUp/PgDn previous/next
position, ←/→, ↑/↓, Space Stockfish, Ctrl+Z, Del, F, A, E.

**Traps** (Positions › Traps, 8 Dec evening): positions of your repertoire where the opponent is to move and, according
to the Lichess database (filter as in the editor), often plays a move that is clearly bad according to Stockfish. *Find
traps* (0.3 s each, cancellable, `repertoire_traps.json`); limits *Opponent move from* (default 10 %) and *loses at least*
(default 15 pp). Practised in **Trainer › Traps**: the line including the blunder is played, you find the refutation (your
repertoire's answer, otherwise Stockfish).

**Model games** (below the Lichess database in editor, analysis board and positions; opens by itself at the end of a line in
the editor): the best-known master games through the position (Lichess masters database); click opens one on the analysis
board at this position.

**Chess.com** (8 Dec evening): Settings → General → *Chess.com name*. The Games Check then also loads your Chess.com games
(public API, no token; first run the last 100) and checks them like the Lichess games; link and diagram lead to Chess.com,
evaluation is done with Stockfish. Start page: rating switchable Lichess/Chess.com (Chess.com values from your games),
*Time controls ▾* chooses the time controls shown.

**Games Check re-check**: saved games are only checked again when the repertoire or the selection has changed – then
automatically. The switch “check saved games again” is therefore gone.

**Lichess study of all repertoires** (Export): bottom row *All repertoires* – all files as chapters of one study (White
first; “File: chapter” for several chapters; at most 64).

**Endgames › Type**: in the filter menu as letters from your side, e.g. “RRN vs RNPPP” (pawns only when one side has none
or there are at most four), with “vs” lined up; the list shows the full name without highlighting.

**Merger** (sub-tab in the Repertoire Builder): merge a foreign PGN (book, course, Lichess study) into your repertoire.
Choose a repertoire file (its colour counts), “Load PGN …”. On the left the differences: ⚔ your move differs, + new
opponent move, → your repertoire ends here. On the board your moves are green, the PGN's orange/purple … Keys: M keep
mine, T take new (your old move is deleted with its lines), B both, also 1/2/3; single moves on/off by click; N next
undecided, ↑/↓, F flip. New opponent moves and continuations are preselected. “Apply” writes into the file that already
contains the position (also via transposition), completely new lines into the chosen file; backup first in
repertoire_builder_data/backups.

**Rare positions** (sub-tab in the Repertoire Builder): finds lines of your repertoire that you will probably not see a
single time in e.g. 10,000 games. Your moves count as certain, opponent moves with their frequency in the Lichess
statistics, using the same statistics basis as the Repertoire Builder (by default without Bullet and UltraBullet). It is
recalculated automatically after each look-ahead if something changed. Threshold and number of games ("Rarer than … ×
seen in … games"), statistics basis and "Without rare lines ▾" sit in the header at the top, as for "New positions"; the
statistics basis is the same as in the Repertoire Builder. Threshold 0.69 = less than a 50 % chance of seeing the position even once. Lines after a rare own
move without database data are listed separately under "Without reliable statistics". Nothing is deleted automatically.
The button **"Create new repertoire files without rare lines"** puts a copy "Name (without rare).pgn" next to each file
in which the rare lines are missing; the original stays unchanged. These copies do not count as repertoires (to practise
without rare lines use the trainer switch "Without rare positions"). An older
existing "Name (ohne seltene).pgn" keeps being used.

**Repertoire editor** (sub-tab "Editor", far left in the Repertoire Builder): your repertoire files to click through
and edit. On the left the move tree with chapters, side variations, comments and evaluations from the PGN
(`[%eval …]`, grey); the "Evaluation" and "Comments" switches at the top show them (off by default). Enter moves by dragging or clicking (piece,
then target square) – they are written to the file right away (as a continuation or side variation, backed up once per
session to `repertoire_builder_data/backups`). On the right Stockfish (best moves, also as blue arrows on the board – number and allowed loss in cp under Settings,
default 3 arrows up to 50 cp) and the Lichess database (own "Filter ▾" for
database, time control, Elo, period; otherwise as in the Builder; scrollable, comment fixed at the bottom right), below that comment editing (saves itself after a pause in typing or when you leave the field; evaluations do not appear there and are kept) and "Make main line",
"Promote", "Delete". Keys: ←/→, ↑/↓ neighbouring variation, Home/End, F flips the board. Do not edit the file in another program at the same time.

**Trainer** (top tab in the sidebar): quizzes you on moves from your repertoire, you drag or click on the board. Under
"Repertoires ▾" you choose which files are trained.
- *Openings* (called “Review” until 8 Dec): spaced repetition – every position where you are to move is a card. Cards come line by line (main line, then
  the branches); moves before a card that do not need practising right now are played quickly. After a correct move you
  rate with 1–4: 1 Again, 2 Hard, 3 Good (also space), 4 Easy – this decides when the card comes back. A wrong move resets
  it. New cards per day: Settings (default 20). "Rating 1–4" switch: off = correct counts as Good,
  wrong as Again (same learning progress, switchable at any time). "1 click": a click on the target square is enough (if several
  pieces can go there, the repertoire move counts). "Without rare positions" leaves out lines that
  hardly ever occur according to Rare positions. "Comment": PGN comment on the repertoire move after the answer (default),
  already before the move, or only after the first wrong move as a hint with a second try (the card still counts as wrong).
- *Games count as reviews* (switch at the top, on by default; replaces the former "Mistakes from games" mode): after
  every Games Check your real games feed into Review. Repertoire move played = review rated "Good", but only if the card
  was new or due; deviated = card reset and due at once. Each game counts once and only if it is newer than your last
  review of the card; the card shows "Last in a game on …". Critical positions also use spaced repetition (only new and
  due ones, rating 1–4).
- *Tactics*: puzzles from your own games. *Find tactics* lets Stockfish go through the games from the Games Check
  (newest first, can be cancelled and continued later). Puzzle = a move raises the other side's winning chance by
  ≥ 30 percentage points and exactly one move is good (second best ≥ 35 percentage points worse); the solution continues
  as long as every own move is unique. Choose under *Puzzles ▾*: missed, found, opponent. Strictness:
  *Strict* (Lichess generator rules: at most one per game, no mate in 1, at least two own moves, not when already ahead in
  material), *Medium* (several per game), *Loose* (all); *Clear blunders* (mate in 1, winning a piece by capturing a defended one
  – not simply taking an undefended piece) stay even at Strict. After solving: motifs (fork,
  pin, mate in 2 …) and link to the game. Spaced repetition as above; *🗑 Delete* (Del key) removes a puzzle for good
  (`repertoire_tactics.json`). Keys: V view solution, S skip (also in Review), 1–4.
  The game line lists the players in the order White – Black (♔/♚). ←/→ step through the moves of the puzzle already shown
  (e.g. back to the position before the opponent's last move); moves can only be made in the current position.
- *Open in analysis board* (Review, Critical, Tactics): opens the position with its move sequence in a new tab of the
  analysis board – in Review and critical positions the opening up to it, in Tactics from the move before the puzzle up to
  the solution (the move played in the game as a side variation).
- Everywhere: *Ctrl+Tab* next tab of the header (with Shift back); tables: a third click on the header restores the
  original order. Average/median (menu “Evaluation”) now also applies to the repertoire depth.
- *Critical positions*: only the repertoire move holds and it is hard to find (only a minority finds it in the Lichess
  database, or a shallow search misses it); easy moves such as recaptures do not count. Menu *Strictness*: Strict
  (second best ≥ 15 percentage points of winning chance worse, under 40 % find it), Medium (default, ≥ 10 pp, under 50 %,
  even if Stockfish finds it quickly), Loose (≥ 6 pp, under 60 %). After the update run *Search again* once so that all
  measurements are stored; after that the menu works instantly.
- *Progress*: progress per repertoire file, critical positions and tactics (new, learning, 1–6 days, 1–3 weeks,
  3+ weeks), due, reviews (trainer + games), share correct, occurrences in your games; training history per day/week
  (exact from 8 Dec, before that only the last review of each position, pale), due in 30 days, learned over time.

**Statistics** (sub-tab of the Repertoire tab), with its own database filter (*Filter ▾*, e.g. rating range):
- *Coverage target*: share of database games that stay in your repertoire up to move N (default 10), per colour and per
  file (from its first branching), with a target (default 80 %), a bar and the biggest gaps (click → editor).
- *Overview* per file: positions (only those where you are to move), lines, length (click switches average/median),
  longest line; *Most common move* (share of your positions where you play it) next to *Typical* (the same value for
  someone who moves like the database – red if you deviate clearly more often), rare moves under 5 %. Positions under 20 games do not count; if your move is missing from the database it counts as 0 %.
- *Lines*: per line rarest own move (with its place), product of all own shares, *games after move N* (N selectable,
  default 8 – same depth, so comparable: many games = opponents know the position more likely) and games at the end.
  Filter by file, every column sortable (most common/most unusual first), click opens the line in the editor.
- *Single own moves* (collapsible) and positions per move (chart + table).
- *Fetch missing figures* loads unknown positions from Lichess and saves as it goes (also when cancelled).
- Castling: Lichess writes it as “king takes rook” (e1h1); the program now converts it correctly – before, O-O wrongly
  showed up as a rare move (this also affected the editor database, critical positions and the forecast).

- *Lines* is collapsible; lines that end before move N are hidden. The chart “Positions per move” sits directly below
  the overview.

**Derive** (sub-tab of the Repertoire tab): load the Lichess games of an account (number, time control, period) and
derive a repertoire from them (up to 100,000 games, *Period ▾* from/to month; Lichess sends about 20–60 games per second, so 100,000 take up to an hour and a half; *Cancel* keeps what is loaded, saved every 500 games or every 5,000 from 5,000 on; the form keeps its values). Defaults: own moves from 25 % (otherwise the most common one), at least 3 games per move,
opponent moves up to 80 % coverage, up to move 15, weighting recent games off by default (half-life 12 months when switched on) –
all adjustable, changing recalculates without loading again. Saved accounts stay until you delete them (×). For each
colour a table of lines (click → analysis board), *Save as PGN* (`Exports\Derived Repertoires`) and *Compare in merger*.

**Log › Data & lists**: shows every stored list (Games Check, forecast, critical positions, tactics, endgames, Lichess
database figures, bad positions, traps, rare positions, derived repertoires, opponents, trainer progress, check report)
with size, source, last creation, file size and file. Most of them can be reset there after a confirmation (formerly at
the very bottom of the settings). The files go to the `Zurückgesetzt` folder in the program data
(nothing is deleted); trainer progress stays.

**Opening the editor from elsewhere**: the file of the matching colour with the deepest position is chosen; if the
position is in other files too, the editor names them at the top (“This position is also in: …”, click switches).

**Opponent** (sub-tab in the Repertoire Builder, formerly in the trainer): enter a Lichess name → an explorer like for your own repertoire (board, moves with count,
  share, score; switch White/Black) and below the same data as a list (with the probability per position, sortable; a click shows the line in the explorer above,
  the button “Open in editor” below the board jumps to the matching line in the repertoire editor); red = missing from the repertoire. Above the move list: the
  probability of the displayed line (product of the shares of the player's moves; your own moves count 100 %). Keys as in the repertoire (←/→, ↑/↓, Home/End). Switch
  *Weight recent games more*: weight ½^(age ÷ half-life), half-life selectable (default 6 months), game count
  unweighted; re-analyse older analyses for this. Analyses stay
  saved (`repertoire_opponents.json`) until you delete them: pick one under “Saved” at the top, × deletes it.

Progress in `repertoire_trainer.json`, critical positions in `repertoire_critical.json` (locally, see "Where the data lives").

**Analysis** (analysis board, its own tab between Builder and Games): a free board with variation tree, Stockfish
(blue arrows) and the Lichess database with filter – Stockfish and database are the same code as in the editor. Several **tabs**
at once (name = saved name or the main line), **+**/Ctrl+T opens, ×/Ctrl+W/middle-click closes; tabs are kept after closing
the program. **Save analysis** (Ctrl+S) puts it with a name into the list at the bottom left (click opens, ✎ rename,
🗑 delete). **Open in Lichess** opens the whole analysis with all variations on the Lichess analysis board.
Keys: ←/→, ↑/↓, Home/End, F, Del. Data in `analyses.json` in the local data folder.

**Trainer › Endgames**: "Search games" finds endgames (at most six pieces apart from kings and pawns) that you had
won (from +3) or drawn (from −1) according to the evaluation and finished worse; you play from the position before the
decisive mistake against Stockfish (full strength, short thinking time) (`repertoire_endgames.json`). Filter by pieces (all pieces and pawns
including kings) and by type (e.g. "Rook vs Rook"), sort by difficulty (7 levels, 1 very easy to 7 very hard: number of pieces, win or
draw as goal, your own record). While playing, "Current state" shows whether you stand on a win, draw or loss – up to 7
pieces from the Lichess tablebase, otherwise the most likely result according to Stockfish (since 8 Dec instead of a fixed ±2.5 limit: −2 already counts as lost); if the position turns, it says so in red.
Pieces filter up to ≤ 12. Again (R), Take back (Ctrl+Z), Hint (H: pieces → all moves that keep the result → off), Stockfish moves for you (Ctrl+Space),
Resign (Q). Once the opponent has only the king and you have a queen or rook, the endgame counts as won. At the end: Keep · next (Space/Enter, next endgame of
the list), Again (R), Delete (Del); with −/+ you rate an endgame easier or harder yourself.

**Keyboard shortcuts** (list in Help under "Keyboard shortcuts", every button shows its shortcut on hover): Ctrl+1 … Ctrl+5 jump to Trainer,
Repertoire, Games, Analysis, Export (the keys of an area work without clicking into it first); F1 opens Help. In the editor and analysis board Space turns Stockfish on/off,
Shift+Space plays the best move in the analysis board, Ctrl+S saves, Ctrl+Z takes back the move you entered last.
In the trainer H marks the piece that has to move, A opens the position in the analysis board, F flips the board.
Moves can be typed like on Lichess: Z puts the cursor into the field below the board, then e.g. `e4`, `Nf3`, `exd5`, `O-O`, `e8=Q`.

**Arrows and circles:** on all boards, dragging with the right mouse button draws an arrow, right-clicking a square a circle
(Shift red, Alt blue, both yellow; drawing it again removes it, left-click clears everything). The green move hints
can be turned off under Settings → Display → "Move hints on the board".

**Shared boards:** all boards you move on (editor, trainer, tactics, merger, opponent explorer, analysis board) use the
same board code; changes to pieces, colours, arrows or handling apply everywhere.

**Help:** reorganised along the bar on the left (Trainer, Builder sub-tabs, Analysis, Games, Export), with its own
section on the tactics export.

**Export** (last tab of the top group; order: Trainer, Builder, Analysis, Games, Export): **Repertoire Report (PDF)** with all
tables and charts of the Games Check (without the repertoire lines – the report was too full otherwise) as "Repertoire Report
YYYY-MM-DD.pdf" in the folder `Exports\Reports` (needs Edge or Chrome, included with Windows). Also the reports of the Games Check and
Check, **tactics as PGN** ("Repertoire Tactics YYYY-MM-DD.pgn" in the folder `Exports\Tactics`: per puzzle the position before the opponent's last move
as FEN, then that move and the solution, the move played as a side variation, motifs and game link in the header; "As in
practice" or "All") – readable in En Croissant, ChessBase or as a Lichess study – and the **Lichess study** (create a
repertoire file as a private study or update an existing one; chapters with the same name are replaced, new ones added,
chapters only in the study stay; the token needs "Read studies" and "Create, update, delete studies"). Each export format has its own subfolder
under `Exports` in the output folder; "Show in folder" opens it. Older exports directly in the output folder are copied
there once.

**Forecast "flawless repertoire"**: under "Database ▾" you choose which Lichess games supply the opponent's moves. Default:
Blitz and Rapid, your current rapid group and the groups below and above.
"Where deviations cost the most" shows for each position its share of the predicted gain and the Elo if you played your
repertoire there only (instead of a sum).

**Opening names**: games without a Lichess name (e.g. Chess.com) get one in the next Games Check from the position via the
Lichess opening list (loaded once, `lichess_openings_positions.json`); without a name they are called "Other" and count in
no ranking on the start page.

**Start page:** the knight logo at the top left; shown at start. New games since the last check (a click jumps to the
game in the Games Check), form over the last weeks, state of the repertoire, and when the last check and backup ran. A
Games Check runs automatically at start (can be switched off under Settings → Games Check, where you also set the number
of weeks for "Form", default 12, and whether weeks start on Monday or Sunday, default Monday). All six tiles under
"Form" follow that number of weeks: current rating per time control with plus/minus over the period (click → Lichess
profile), playing volume per week (click → "Playing volume" tab), deviations/novelties/end of repertoire, repertoire
depth per week, and the strongest and weakest openings of the last N weeks by the evaluation at the end of your
repertoire (as in the Openings tab of the Games Check; clicking the empty area of the tile goes there). Each game counts
at the deepest name level with at least 10 games, shown from 5 evaluated games, weighted towards your own average:
(value × n + 10 × average) ÷ (n + 10). The two opening tiles show all openings per colour (switch ♔ White / ♚ Black,
remembered): upper half "strongest", lower half "weakest", scrollable. A click on an opening opens the game overview
filtered to that opening and colour. Real game duration and rating history come from Lichess and are stored in the
output folder (`lichess_check_<name>_duration.json`, `lichess_rating_history.json`). Sidebar: Trainer, Builder, Games,
Export (the logo opens the start page).

**Display:** on the left a bar with icons for the tools; at the bottom Settings, Log, Help and Theme (System/Light/
Dark; "System" follows Windows and is the default). The Windows title bar is replaced by default with a slim dark bar of
its own (minimise/maximise/close, drag to move, double-click maximises).
Also under Settings → Display: language, theme, board colours and piece set (16 sets from Lichess with a preview when choosing, e.g. Staunty, Maestro, Fresca, Tatiana, California; applies to all boards, including the
reports).

**Uncertain values:** numbers from fewer than 10 games (e.g. an opening with 4 games) appear grey, with "uncertain: only …
games" on hover – on the start page, in the Games Check tables and in the scatter chart. Under Settings → Display →
"Uncertain values" they can be hidden completely.

**Keys in the Repertoire Builder:** ↑/↓ choose a move, Enter add it, Esc skip, ←/→ previous/next position.

**Settings:** only what is needed – Lichess name, token, repertoire folder, folder for reports and data, Stockfish and
one shared field for the CPU cores, time controls, Stockfish time (all Stockfish options in the group
**Stockfish**: limit by time or depth for the stored Builder evaluations, with seconds or depth; Games Check: seconds per
position; the live analysis in the editor runs without a limit up to depth 40, as on Lichess), theme, backup folder. Rarely needed values (ranking limits, backup retention,
title bar …) keep their current values but are no longer shown. Saved in
`repertoire_tools_settings.json` next to the program. After saving, the other tabs reload the next time you open them.

**Backups:** the program backs up all repertoires (and the files chosen in the Repertoire Builder) into a folder of its
own, `Repertoire Backups` by default, with one subfolder per repertoire. At start and then every hour it checks; if a
repertoire changed, it is backed up. By default one backup is kept from every year, the last 12 months, 4 weeks and 7
days. The folder is under Settings, including "Back up now".

**Log:** all output since the start, also in `repertoire_tools_log.txt`. If something goes wrong, copy this text and
send it along. The Games Check and Check reports are in the Export tab. The log file is stored locally (see "Where the data lives").

Only one check runs at a time, because both read and write the same files. The Repertoire Builder runs independently.

**Output of running checks:** appears only while something runs, as a small box at the bottom right (click to expand).
On errors it stays red until you hide it with ✕. Everything is also in the Log.

**Time control** (start page, playing volume): as Lichess names the game (e.g. "Rated Bullet game", "Bullet Arena" →
Bullet); rated/casual and arena do not matter. If the name contains no time control (e.g. "Titled Arena"), the time
format follows the Lichess rule. The key-figure cards with the small charts are at the top of the "History & score" tab of the Games Check and follow the "Period" menu.

**After the repertoire: evaluation 5 moves later** (Games Check → Evaluation tab): compares the evaluation at the end of
your repertoire with the evaluation 5 moves (per side) later, as Δ winning chance (or Δ evaluation in pawns, depending on
the "Evaluation" menu); + means you improved the position. Per colour, time control and way of leaving the repertoire;
the table is directly below the time-control tables, above the charts. The basis is the Lichess analysis, otherwise your
Stockfish, which calculates only one extra position per game, after the report is finished (newest first, with
progress; cancelling does no harm). Number of moves under Settings → Games Check.

**Openings tab** (Games Check): a table of all openings of one colour (switch White/Black, only games of that colour)
with the evaluation at all measuring points: end of your repertoire, after move 10, end of the opening (Lichess) and Δ 5
moves after the repertoire. Values follow the "Evaluation" menu; in brackets the number of evaluated games. The
evaluation columns sort weighted so that more frequently played openings count more: (value × n + 10 × column average) ÷
(n + 10), n = games with an evaluation at that point, as on the start page. The real value is shown; the sort value is
in the tooltip. A click on a row opens the game overview with this filter.

**Forecast tab** (Games Check): only uses your games from the period selected under "Period ▾" at the top.
- *Win chance after the repertoire and actual score*: per colour, time control and way of leaving the repertoire, the win
  chance at the end of your repertoire, the expectation from rating (Elo formula) and your actual score, plus a table by
  win-chance range and how many points 10 percentage points of win chance bring you on average. After “Calculate”
  there is also the column *Result in the database*: the result of all Lichess games with the same position (filter as
  under “Database ▾”, from 50 games) – so you can see whether Stockfish's win chance matches reality.
- *Error-free repertoire* ("Calculate" button): wherever you left your repertoire yourself, two continuations are
  calculated in the same way: *with the repertoire* (your repertoire played on until it ends) and *with your move* (your
  real move, then Stockfish's best move, roughly as far as your repertoire would have gone). In both cases the opponents
  reply by the frequency of their moves in the Lichess statistics; Stockfish evaluates all end positions with the same time.
  The difference is what your deviations cost in win chance, converted into score and roughly into Elo, per colour and time
  control, and which positions cost the most. For comparison the value with best play is shown too (repertoire move and
  your move in one joint Stockfish search, as if both sides play perfectly afterwards; that it is often higher for both moves is normal – what matters is the difference between the two moves; explained in the tooltip and the help too). Menu *Win chance from*: “Database games (otherwise Stockfish)” (default) uses
  the actual database score after your repertoire move and after your move, but only if both positions have at least 50
  games – otherwise both sides use Stockfish (database and Stockfish are never compared with each other); “Stockfish”
  always uses the engine. Older results (before December 2026) have to be recalculated once; the first run can take longer,
  cancelling keeps the positions already evaluated. The conversion from win chance to score comes from your games,
  split by the depth of the measuring point (up to move 5, moves 6–10, from move 11; table in the part above); each deviation
  uses the range in which the forecast measures, ranges with fewer than 30 games use the overall slope. Results are stored in `repertoire_forecast.json` in the output folder. For reference: by the
  Elo formula a 100 Elo difference corresponds to about 64 % to 36 %.

**Charts (December 2026):** Evaluation tab – one line per time control across the measuring points (end of repertoire →
move 10 → end of opening). Openings tab – scatter plot per colour (horizontal: evaluation at the end of the repertoire,
vertical: your score, size = games; click filters the games). Forecast tab – calibration chart instead of the table (20 equally sized groups as points plus a smoothed curve)
(predicted win chance against your score and the database result; table expandable below).

**History & score:** the table by repertoire depth (0–2 moves, 3–4 moves …) shows the share of all games instead of
"Ø depth" (from the next Games Check on).

**Sorting tables:** in the Games Check report every table can be sorted by clicking a column header (click again to
reverse; ▼/▲ shows the direction). "All"/"Total" rows stay in place.

**Evaluation in …** (Games Check, menu in the header): unit **winning chance** (default) or **centipawns** (shown in
pawns, +1.00 = 100 cp) and measure **average** (default) or **median**. Applies to all tables and charts in the
Evaluation and Openings tabs, to "After the repertoire" and to the strongest/weakest opening tiles on the start page.
Switching takes effect immediately and is remembered.

**Game overview – filters:** next to "Show" there are **Colour** (both / ♔ White / ♚ Black) and **Opening** (drop-down,
most frequent first, with game count). Each game carries a label with its Lichess opening variation; clicking it filters
to that variation in that colour.

**Diagrams in the game overview:** the newest 100 games (setting "Diagrams embedded in report") have their board
embedded in the report. For all others the program draws the diagram only when the game comes into view. If the report
is opened in a browser outside the program, only the embedded diagrams are available.

## New on 8 Dec, evening (round I)

- Games Check: the Stockfish follow-up analysis after the report runs in one pass (measuring points and “moves after the
  repertoire” together) and shows the remaining time.
- Novelties & repertoire ends: both rankings can be collapsed and expanded by clicking the heading.
- Repertoire › Check: clicking a diagram opens the position in the editor (before the opponent move); “moves missing
  here” are ignored with × at the finding (the menu with numbers is gone); “scattered opponent moves” explained in the
  tooltip and the help.
- The Lichess database retries by itself right after the start instead of leaving “not reachable”.
- Start page: the whole rating tile opens the profile. Forecast: small values with decimals.
- English: large reports are translated once and remembered (folder `translation_cache`), afterwards they open at once.

## New on 8 Dec, late evening (round J)

- “Bad” positions are now called **Weak**; under *Measure* they can also be filtered by centipawns (move worse by
  0.30–3.00, line end up to +0.00 … −3.00).
- Repertoire › Check: transpositions can be ignored with × as well. Ignored findings are listed collapsed under
  “… ignored” at the end of their section and come back with ↺. If you left the repertoire yourself (a deviation or your
  own move at the end of a line), the game no longer counts as a transposition from there.
- Editor: deleting asks inside the program and says how many moves and lines hang on it (Enter = delete, Esc = cancel).

## New on 8 Dec, night (round K)

- Bar on the left now: Trainer, Repertoire, Games, Analysis, Export (Ctrl+1 … Ctrl+5 in this order).
- Editor, transpositions: when the same position arises in several lines of a file, the move carries a ⇄ (click jumps
  to the next place). A new move in such a position can be added everywhere on request; if it leads to a position that
  continues elsewhere, the editor offers “Copy continuation”. Deleting: “Delete everywhere” or “Only here”. The PGN
  files stay the source.

## New on 8 Dec, night (round L)

- No more browser pop-ups (“127.0.0.1 says …”): questions, messages and name prompts appear inside the program
  (Enter = first button, Esc = cancel).
- Editor: **+ Repertoire** creates a new file (name, colour); the bin icon deletes the selected repertoire after a
  confirmation – the file is moved to the backup folder under `Deleted repertoires`.
- File selection: ⚪/⚫ instead of ♔/♚ (the kings changed colour on hover and in dark mode).
- Endgames: resign without confirmation; draw already after 20 moves per side without a capture or pawn move; the goal
  uses the same measure as “Current state”; the buttons sit above the move list and stay visible.
- Merger: “Loaded: <name>” shows the loaded PGN clearly; “Apply” still asks first.

## New on 9 Dec (round N)

- **New name: Horsey Analytics.** The file is now called `Horsey Analytics.pyw`. Put it in the same folder as the old
  `Repertoire Tools.pyw` (the settings live there) and then delete the old `Repertoire Tools.pyw` (or `Chess Stable.pyw` / `Horsey Prep.pyw`, if you had one of the short interim versions). Settings, learning
  progress and all data stay where they are; internally the folders are still called “RepertoireTools”. On first start
  the program replaces the old “Repertoire Tools”, “Chess Stable” or “Horsey Prep” shortcuts with “Horsey Analytics” – unpin an old taskbar shortcut and pin
  it again.
- Editor and Positions: switch the database header “Lichess database ▾” to “My games” → moves from your own games
  (Games Check, Chess.com included, first 20 moves) with results; repertoire moves green.
- Thin green arrows for your repertoire moves on the board: Editor, Positions, Opponent (Merger already had them).
- Check: × is now a framed button. Transpositions that lead straight into the repertoire have “Add” (asks about the
  continuation as in the editor); scattered opponent moves have “Align lines”.
- Merger: compares only with the file selected at the top; all arrows there are thin.
- Check: if the saved report comes from an older version, the program re-checks once by itself when you open Check –
  only then do ×, “Add” and “Align lines” appear.
- Window: the auto-hiding taskbar pops up at the screen edge (window marked as “not fullscreen”, no pixel strip).
- Stockfish in the editor and the other repertoire tabs now stops at the limit from Settings › Stockfish (time or
  depth); only the analysis board keeps going up to depth 40.
- Piece sets Cardinal and MPChess removed (licence); if one was selected, Standard applies again.
- Database tile (editor, positions, analysis board): the opening name is shown at the bottom (Lichess names).
- Analysis board: its own choice of how long Stockfish calculates (up to depth 40, depth 18–30 or 1–60 s), remembered.
- Games › Positions: the “White”/“Black” headings are visible again.
- Editor: remembers the last selected position per file and continues there when you come back.
- Larger screens: the board grows up to 820 pixels (before 560).

## New on 9 Dec (round M)

- Editor: ⇄ now appears wherever lines meet. Clicking ⇄, the “⇄ 1/3” button below the board or the T key cycles through
  all identical positions. A second own move in a position → confirmation (Enter = cancel). Right-click on a move:
  Delete, Make main line, Promote. Questions are readable in dark mode.
- Positions: sub-tabs without the light background (active tab underlined in blue).
- File selection: groups “White”/“Black” and a flat colour dot in front.
- Merger: “Loaded: …” also appears after a restart.
- Endgames: the 20-move rule only applies if the position stayed a draw throughout those 20 moves.
- Games Check: with no new games, no new evaluations and an unchanged repertoire the report stays as it is (same day,
  same settings) – the start is faster then.
