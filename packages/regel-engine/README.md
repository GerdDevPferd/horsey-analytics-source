# regel-engine – Rule-Bot, a chess bot that plays by explained rules

A chess opponent that does **not** search deeply. It goes through a fixed list of rules of thumb,
top to bottom, and plays the first move a rule gives. Every move comes with the rule that chose it
and a one-sentence reason, so a learner can see *why* it played that move and copy the rule.

It comes from the trainer of [Horsey Analytics](https://horsey-analytics.pages.dev) and is based on a
printed "chess sheet" with six colour-coded levels. Each level adds rules to the ones below it.

| Level | Name | Adds | Strength (≈ Elo vs. Maia) |
|---|---|---|---|
| 1 | The basics | What is threatened? Mate in one, capture whatever you can, passed pawns, center | 800 |
| 2 | The full capture rule | Piece values, capture sequences until quiet, never hang a piece, leave nothing undefended | 1350 |
| 3 | Good squares for the pieces | Opening principles, king in the corner, improve the least mobile piece, forks | 1500 |
| 4 | Pawns | Develop before grabbing pawns, passed pawn technique, attack pawns in the endgame, skewers, pins, discovered attacks | 1550 |
| 5 | A few last tricks | Check the opponent's combinations before every move, overloading, deflection, trade when ahead, K+R mate | 1550 |
| 6 | Principles | Opening book; plans from Silman's imbalances (outpost, open file/7th rank, weak pawn, pawn majority, bishop pair); when a rule allows several moves, weighted principles decide (activity, center, rooks, king safety, pawn structure, checks and mate threats); combinations from a one-pawn gain | 1650 |

Below and between the levels there are three in-between **skill steps** (`STUFEN`, `stufe(nr)`), nine in all.
They switch single rules off via `waehle(pos, level, { aus })`:

| Step | Level | Name | Leaves out | ≈ Elo |
|---|---|---|---|---|
| 1 | 1 | First steps | What is threatened?, passed pawns, pawn moves, toward the center, K+Q mate | 650 |
| 2 | 1 | The basics | – | 800 |
| 3 | 2 | Piece values | capture sequences across the board, never hang a piece, leave nothing undefended | 1050 |
| 4 | 2 | Safe moves | capture sequences across the board, leave nothing undefended | 1250 |
| 5–9 | 2–6 | levels 2–6 | – | 1350–1650 |

The in-between steps were rated from 400 games each against levels 1 and 2.

Strength was measured in games against [Maia](https://www.maiachess.com/) 1100, 1300, 1500, 1700, 1900
and Stockfish with `UCI_Elo` 1320 and 1600 (140 games per level, rated against the Maia levels, about ±60).
Levels 4 and 5 come out level there; in direct matches (400 games each) every level beats the one below:
4 vs 3 53%, 5 vs 4 61%, 6 vs 5 57%. Games were played without a clock; Maia's levels are Lichess ratings of humans.

## How it decides

- **Rule order.** `waehle()` walks the list for the given level. The first rule that yields moves wins.
- **Ties.** If a rule yields several moves, the one closest to the center wins; with `zufall: true`
  a random one among the equally good moves is played instead, otherwise the first.
- **Depth.** It calculates selectively, without a full search tree. Quiet moves: its move plus the opponent's reply. From level 2,
  captures are calculated until the position is quiet (captures only, at most 6 plies, as in Turing's
  Turochamp). Tactics (forks, pins …) are found with a 3-ply look: my move, every reply, my best capture.
  Mating with K+Q and K+R uses a small 4-ply search that shrinks the enemy king's box.
- **From level 5** it also checks, before each move, whether the opponent would then have a combination (4 plies).
- **Plans** (level 6): derived from the position every move (Silman's imbalances), so the bot keeps following a plan over several moves without any memory – this also works through UCI.
- **Opening book** (level 6 only): built from Lichess's list of named openings (`src/buch.ts`, CC0); levels 3–5 follow opening principles.

Moves take a few milliseconds on average (level 6 about 30 ms, at most ~0.4 s in our tests).

## JavaScript / TypeScript API

```ts
import { zugFuerFen } from 'regel-engine';

const z = zugFuerFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 3, { sprache: 'en' });
// {
//   uci: 'b1c3',                      // standard UCI (castling e1g1)
//   uciChessops: 'b1c3',              // chessops UCI (castling e1h1)
//   regel: 'springer',                // rule id
//   regelLevel: 3,                    // level that introduces the rule
//   name: 'Opening: knights first',   // rule name
//   begruendung: 'Knights before bishops, each piece once: b1–c3.',
//   entscheidung: { … }               // raw decision (see engine.ts)
// }
```

Options: `zufall` (random choice among equal moves, default `true`), `rng` (your own `() => number`
for reproducible games), `sprache` (`'en'` or `'de'`). Returns `null` when there is no legal move.

Lower-level functions (work on a chessops `Chess` position):

- `waehle(pos, level, { zufall, rng })` → `Entscheidung` (move, rule, parameters, equal alternatives in `auch`)
- `pruefe(pos, uci, level)` → checks a player's move: does it follow the rule, what does it lose, and what changed (`aenderungen`: newly undefended pieces, weaker king cover, doubled/isolated pawns, outpost, open file, mobility …; text via `aenderungText(a, lang)`)
- `erklaere(e, lang)`, `regelName(e, lang)`, `levelName(level, lang)`, `blattText(id, lang)` → texts
- `BLATT` (the rule sheet as rows with level), `blattZeile(e)` (which row a decision belongs to)
- `see()`, `material()`, `prinzipien()`, `WERT`, `GEWICHT`, `ELO`

Identifiers are German (the project's language); all texts exist in English and German.

## UCI engine

```sh
npm install
npm run build
node dist/uci.js
```

Use `dist/uci.js` as the engine command in any UCI GUI (Arena, Cute Chess, En Croissant, …)
or in [lichess-bot](https://github.com/lichess-bot-devs/lichess-bot). Options:

| Option | Type | Default | |
|---|---|---|---|
| `Skill` | spin 1–9 | 6 | skill step (overrides `Level` when set later) |
| `Level` | spin 1–6 | 3 | rule level |
| `Random` | check | true | random choice among equally good moves |
| `Language` | combo en/de/both | en | language of the reason; `both` adds `info string de \| …` and short versions `info string short en\|de \| …` |

On `go` it answers at once (time controls are ignored) and prints the reason first:

```
info string skill 6 | rule Opening: castle early | Castle early: the king goes to the corner, the rook toward the center.
bestmove e1g1
```

lichess-bot `config.yml` excerpt:

```yaml
engine:
  dir: "/path/to/regel-engine/dist/"
  name: "uci.js"
  interpreter: "node"
  protocol: "uci"
  uci_options:
    Level: 4
```

## Files

- `src/engine.ts` – rules, decision list, capture calculation, mating technique, move check
- `src/buch.ts` – opening book for level 6 (generated)
- `src/texte.ts` – rule names, reasons and sheet rows in English and German
- `src/index.ts` – `zugFuerFen()` and re-exports
- `src/uci.ts` – UCI loop for Node

## License

Copyright (C) 2026 Leon Alscher.

AGPL-3.0-or-later, like Horsey Analytics (see `LICENSE`). Depends on
[chessops](https://github.com/niklasf/chessops) (GPL-3.0-or-later). The opening book is derived from
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).
