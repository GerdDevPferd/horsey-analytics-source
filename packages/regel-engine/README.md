# regel-engine – Rule-Bot, a chess bot that plays by explained rules

A chess opponent that does **not** search deeply (except to double-check itself on the upper steps). It goes through a fixed list of rules of thumb,
top to bottom, and plays the first move a rule gives. Every move comes with the rule that chose it
and a one-sentence reason, so a learner can see *why* it played that move and copy the rule.

It comes from the trainer of [Horsey Analytics](https://horsey-analytics.pages.dev) and is based on a
printed "chess sheet" with six colour-coded levels; three more were added later. Each level adds rules to the ones below it.

| Level | Name | Adds |
|---|---|---|
| 1 | The basics | What is threatened? Mate in one, capture whatever you can, passed pawns, center |
| 2 | The full capture rule | Piece values, capture sequences until quiet, never hang a piece, leave nothing undefended, no draw by repetition or stalemate when ahead |
| 3 | Good squares for the pieces | Opening principles, king in the corner, improve the least mobile piece, forks |
| 4 | Pawns | Develop before grabbing pawns, passed pawn technique, no new pawn weaknesses, attack pawns in the endgame, skewers, pins, discovered attacks |
| 5 | A few last tricks | Check the opponent's combinations before every move, overloading, deflection, combinations from a one-pawn gain, trade when ahead, K+R mate |
| 6 | Principles | Keep the tension: skip even trades that give up the bishop pair or develop an enemy piece |
| 7 | Plans | Silman's imbalances (outpost, open file/7th rank, weak pawns, pawn majority, bishop pair) |
| 8 | Endgame knowledge | Rule of the square, opposition |
| 9 | Openings and prevention | Opening book, prophylaxis |

For playing there are thirteen **skill steps** in four sections (`STUFEN`, `stufe(nr)`, `BEREICHE`). The lower ones switch single rules off via
`waehle(pos, level, { aus })`, the upper ones check the rule's move by points for the position (`{ pruefTiefe, nachsicht }`):

| Step | Level | Name | Differs from the level | ≈ Lichess rapid |
|---|---|---|---|---|
| 1 | 1 | First steps | no “What is threatened?”, passed pawns, pawn moves, toward the center, K+Q mate | 775 (rough) |
| 2 | 1 | The basics | – | 850 (rough) |
| 3 | 2 | Piece values | no capture sequences across the board, may hang a piece or leave it undefended | 1100 (rough) |
| 4 | 2 | Safe moves | no capture sequences across the board, may leave a piece undefended | 1250 |
| 5 | 2 | The full capture rule | – | 1325 |
| 6 | 4 | Good squares and pawns | – | 1400 |
| 7 | 5 | A few last tricks | – | 1425 |
| 8 | 7 | Active pieces and plans | counts the position after its move (4 countable points), tolerance 0.5 pawns | 1500 |
| 9 | 8 | Safe king and endgames | like 8 with 10 countable points | 1550 |
| 10 | 9 | Threats and passed pawns | like 8 with all 12 countable points | 1575 |
| 11 | 9 | One move ahead | search 2 plies deep, finer evaluation, tolerance 0.1 pawns | 1650 |
| 12 | 9 | Two moves ahead | search 4 plies deep, otherwise like 11 | 1800 |
| 13 | 9 | Three moves ahead | search 6 plies deep, otherwise like 11 | 2000 (rough) |

The ratings are estimates from 1,840 games of all steps against eleven copied Lichess bots (rated 1087 to 1841) and from duels between
neighbouring steps, played on December 26, 2026. Numbers below and above that range are extrapolated.

## How it decides

- **Rule order.** `waehle()` walks the list for the given level. The first rule that yields moves wins.
- **Ties.** If a rule yields several moves, the one that brings a piece furthest from the edge toward the center wins (from step 8 the one with the most
  points for the position). If there is still a tie, `zufall: true` picks at random, otherwise the first one is played. Among captures the biggest gain comes first, then the more valuable piece.
- **Depth.** It calculates selectively, without a full search tree. Quiet moves: its move plus the opponent's reply. From level 2,
  captures are calculated until the position is quiet (captures only, at most 6 plies, as in Turing's
  Turochamp). Tactics (forks, pins …) are found with a 3-ply look: my move, every reply, my best capture; the captures are then played out, so recaptures count.
  Mating with K+Q and K+R uses a small 4-ply search that shrinks the enemy king's box.
- **From level 5** it also checks, before each move, whether the opponent would then have a combination (4 plies).
- **Plans** (level 7): derived from the position every move (Silman's imbalances), so the bot keeps following a plan over several moves without any memory – this also works through UCI.
- **Spot the danger** (steps 10 and 11, `src/gefahr.ts`): moves after which any reply, quiet ones included, wins at least 2 points or mates against every defense are dropped while others remain. Steps 8 to 10 never pick a move that allows mate in one if there is another.
- **Countable points** (steps 8 to 10, `src/zaehlen.ts`): twelve features that can be counted on the board, each worth a round number (step 8 uses 4, step 9 uses 10). A rule's move may be at most 0.5 pawns worse than the best one, and the reason shows the whole sum.
- **Verification** (from step 11, `src/suche.ts`): the rules suggest a move, then an alpha-beta search looks at all moves 2 to 6 plies deep (depending on the step)
  plus captures until quiet, counting only piece values and mate. If the move loses material or misses a gain, the rules run again
  with only the moves that pass, and the reason names the refutation: *Rule “What is threatened? Defend” wanted g4, but after …g5+ Ke4 Re8#
  it is checkmate. Therefore Bc4: …* The line comes from the search itself, so replaying it always shows exactly the claimed result.
  Book moves may cost a pawn. When ahead in material it avoids repeating positions (pass `verlauf`; UCI does this by itself).
- **Position** (from step 11, `src/stellung.ts`): the search also counts king safety, passed pawns, mobility, open files, bishop pair, outposts,
  pawn structure and more, in fractions of a pawn. The weights are fitted to 330,000 quiet positions from Lichess games that Stockfish evaluated and
  rounded; 83,000 more positions were held back for checking. A rule's move passes if it is at most 0.1 pawns worse than
  the best move; otherwise the reason names what would be worse: *… its position is 0.7 pawns worse than with Rd3, mainly in: rooks.*
- **Opening book** (level 9 only): built from Lichess's list of named openings (`src/buch.ts`, CC0); a move is drawn in proportion to how many named lines go through it. Levels 3–8 follow opening principles.

Moves take a few milliseconds on average (level 6 about 30 ms, at most ~0.4 s in our tests; the top step about 0.2 s, rarely 2–5 s).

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
for reproducible games), `pruefTiefe` (verify with a search of this many plies), `nachsicht` (the search also counts the position; tolerance in hundredths of a pawn), `verlauf` (earlier positions as
`stellungsSchluessel(pos)`), `sprache` (`'en'` or `'de'`). Returns `null` when there is no legal move.

Lower-level functions (work on a chessops `Chess` position):

- `waehle(pos, level, { zufall, rng })` → `Entscheidung` (move, rule, parameters, equal alternatives in `auch`)
- `pruefe(pos, uci, level)` → checks a player's move: does it follow the rule, what does it lose, and what changed (`aenderungen`: newly undefended pieces, weaker king cover, doubled/isolated pawns, outpost, open file, mobility …; text via `aenderungText(a, lang)`)
- `erklaere(e, lang)`, `regelName(e, lang)`, `levelName(level, lang)`, `blattText(id, step, lang)` → texts
- `BLATT` (the rule sheet as rows with level and section, in the order the bot goes through them), `blattFuerStufe(step)` (the rows of one step), `blattTeil(section, lang)` (section heading), `blattZeile(e, step)` (which row a decision belongs to)
- `see()`, `material()`, `prinzipien()`, `WERT`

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
| `Skill` | spin 1–13 | 6 | skill step (overrides `Level` when set later) |
| `Level` | spin 1–9 | 3 | rule level |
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
- `src/suche.ts` – verifying search for the upper steps (own small board, material and mate only)
- `src/buch.ts` – opening book for level 9 (generated)
- `src/texte.ts` – rule names, reasons and sheet rows in English and German
- `src/index.ts` – `zugFuerFen()` and re-exports
- `src/uci.ts` – UCI loop for Node

## License

Copyright (C) 2026 Leon Alscher.

AGPL-3.0-or-later, like Horsey Analytics (see `LICENSE`). Depends on
[chessops](https://github.com/niklasf/chessops) (GPL-3.0-or-later). The opening book is derived from
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).
