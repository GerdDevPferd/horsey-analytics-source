# regel-engine – a chess bot that plays by explained rules

A chess opponent that does **not** search deeply. It goes through a fixed list of rules of thumb,
top to bottom, and plays the first move a rule gives. Every move comes with the rule that chose it
and a one-sentence reason, so a learner can see *why* it played that move and copy the rule.

It comes from the trainer of [Horsey Analytics](https://horsey-analytics.pages.dev) and is based on a
printed "chess sheet" with six colour-coded levels. Each level adds rules to the ones below it.

| Level | Name | Adds | Strength (≈ Lichess blitz) |
|---|---|---|---|
| 1 | The basics | What is threatened? Mate in one, capture whatever you can, passed pawns, center | 800 |
| 2 | The full capture rule | Piece values, capture sequences until quiet, never hang a piece, leave nothing undefended | 1350 |
| 3 | Good squares for the pieces | Opening principles, king in the corner, improve the least mobile piece, forks | 1500 |
| 4 | Pawns | Develop before grabbing pawns, passed pawn technique, attack pawns in the endgame | 1500 |
| 5 | A few last tricks | Skewers, pins, discovered attacks, trade when ahead, K+R mate | 1400 |
| 6 | Principles | Weighted principles instead of a fixed order: activity, center, rooks, king safety, pawn structure, bonus for checks and mate threats | 1500 |

Strength was measured in 980 games against [Maia](https://www.maiachess.com/) 1100, 1300, 1500, 1700, 1900
and Stockfish with `UCI_Elo` 1320 and 1600 (20 games per pairing, rated against the Maia levels, about ±60).
From level 3 on the levels are close: higher levels play more instructively, not much stronger.

## How it decides

- **Rule order.** `waehle()` walks the list for the given level. The first rule that yields moves wins.
- **Ties.** If a rule yields several moves, the one closest to the center wins; with `zufall: true`
  a random one among the equally good moves is played instead, otherwise the first.
- **Depth.** Only one move ahead plus the opponent's reply (that is the sheet's rule). From level 2,
  captures are calculated until the position is quiet (captures only, at most 6 plies, as in Turing's
  Turochamp). Tactics (forks, pins …) are found with a 3-ply look: my move, every reply, my best capture.
  Mating with K+Q and K+R uses a small 4-ply search that shrinks the enemy king's box.
- **No opening book** yet; levels 3–6 follow opening principles.

Moves take a few milliseconds (level 2 at most ~0.25 s in our tests).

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
- `pruefe(pos, uci, level)` → checks a player's move: does it follow the rule, what does it lose?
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
| `Level` | spin 1–6 | 3 | rule level |
| `Random` | check | true | random choice among equally good moves |
| `Language` | combo en/de | en | language of the reason |

On `go` it answers at once (time controls are ignored) and prints the reason first:

```
info string level 3 | rule Opening: castle early | Castle early: the king goes to the corner, the rook toward the center.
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
- `src/texte.ts` – rule names, reasons and sheet rows in English and German
- `src/index.ts` – `zugFuerFen()` and re-exports
- `src/uci.ts` – UCI loop for Node

## License

GPL-3.0-or-later, like Horsey Analytics (see `LICENSE`). Depends on
[chessops](https://github.com/niklasf/chessops) (GPL-3.0-or-later).
