# Dezember 2026 (11): Prognose „fehlerfreies Repertoire“ – beide Seiten mit denselben Gegnern, kein Mischen DB/Stockfish
T = [
("Was wäre, wenn du nie von deinem Repertoire abgewichen wärst? Für jede Partie, in der du abgewichen bist, werden von "
 "dieser Stellung aus zwei Fortsetzungen auf dieselbe Weise gerechnet: „mit Repertoire“ spielst du dein Repertoire weiter, "
 "bis es endet; „mit deinem Zug“ spielst du deinen tatsächlichen Zug und danach jeweils den besten Zug laut Stockfish, "
 "ungefähr so viele Züge weit, wie dein Repertoire an dieser Stelle noch gereicht hätte. Die Gegner antworten in beiden "
 "Fällen mit der Häufigkeit ihrer Züge in der Lichess-Statistik (Grundlage einstellbar unter „Datenbank ▾“) – sie machen "
 "also auf beiden Seiten dieselben typischen Fehler. Stockfish bewertet alle Endstellungen mit derselben Rechenzeit; der "
 "Schnitt, gewichtet mit der Wahrscheinlichkeit, ist die jeweilige Gewinnchance. Zum Vergleich steht daneben, was Stockfish "
 "bei bestem Gegenspiel sagt (Repertoire-Zug und dein Zug in einer gemeinsamen Rechnung). Über den Zusammenhang oben "
 "(Gewinnchance → Punkte) und die Elo-Formel folgt eine grobe Schätzung, wie viel Rating das wert wäre. Linien, die ab der Abweichung seltener als in 2 % der Fälle "
 "vorkommen, werden nicht weiter verfolgt, sondern an der Abzweigung von Stockfish bewertet. Grundlage ist das Repertoire, wie es der Repertoire-Builder gerade kennt. "
 "Mit „Gewinnchance aus: Datenbank-Partien“ zählt die tatsächliche Ausbeute der Datenbank nach deinem Repertoire-Zug und "
 "nach deinem Zug – aber nur, wenn beide Stellungen mindestens 50 Partien haben; sonst rechnen beide Seiten mit Stockfish, "
 "damit nie Datenbank gegen Stockfish verglichen wird.",
 "What if you had never left your repertoire? For every game in which you deviated, two continuations are calculated from "
 "that position in the same way: “with the repertoire” you keep playing your repertoire until it ends; “with your move” you "
 "play the move you actually played and then Stockfish's best move each time, roughly as far as your repertoire would have "
 "gone at that point. In both cases the opponents reply with the frequency of their moves in the Lichess statistics (basis "
 "adjustable under “Database ▾”) – so they make the same typical mistakes on both sides. Stockfish evaluates all end "
 "positions with the same time; the average, weighted by probability, is the respective win chance. For comparison, what "
 "Stockfish says with best play is shown next to it (repertoire move and your move in one joint search). Using the relation "
 "above (win chance → score) and the Elo formula, this gives a rough estimate of how much rating that would be worth. Lines "
 "that occur in less than 2 % of cases from the deviation on are not followed further but evaluated by Stockfish at the branch. The basis is the repertoire as the Repertoire Builder currently knows it. "
 "With “Win chance from: database games” the actual score in the database after your repertoire move and after your move "
 "counts – but only if both positions have at least 50 games; otherwise both sides use Stockfish, so that database is never "
 "compared with Stockfish."),
("Die Rechenweise hat sich geändert: Jetzt antworten die Gegner auch nach deinem abweichenden Zug wie in der Datenbank, "
 "und Datenbank und Stockfish werden nicht mehr vermischt. Bitte „Neu berechnen“.",
 "The method has changed: opponents now also reply as in the database after your deviating move, and database and "
 "Stockfish values are no longer mixed. Please click “Recalculate”."),
(" Partien bist du selbst vom Repertoire abgewichen. Gewinnchance dort im Schnitt, wenn die Gegner wie in der Datenbank antworten: mit Repertoire <b>",
 " games you left your repertoire yourself. Average win chance there if the opponents reply as in the database: with the repertoire <b>"),
(" %</b>, mit deinem Zug <b>", " %</b>, with your move <b>"),
(" %</b>. Bei bestem Gegenspiel: Repertoire-Zug <b>", " %</b>. With best play: repertoire move <b>"),
(" %</b>, dein Zug <b>", " %</b>, your move <b>"),
("Datenbank-Ausbeute: Bei <b>", "Database score: in <b>"),
(" Abweichungen hatten beide Stellungen (nach deinem Repertoire-Zug und nach deinem Zug) mindestens 50 Partien – dort "
 "zählt die Ausbeute der Datenbank. Bei den übrigen rechnen beide Seiten mit Stockfish.",
 " deviations both positions (after your repertoire move and after your move) had at least 50 games – there the database "
 "score counts. For the others both sides use Stockfish."),
("<th>Ø Δ bei bestem Gegenspiel</th>", "<th>Ø Δ with best play</th>"),
# Umrechnung nach Tiefe
("Weil eine Gewinnchance früh in der Partie anders in Punkte umschlagen kann als später, rechnet die Prognose unten jede "
 "Abweichung mit der Steigung des Bereichs um, in dem sie misst (Stockfish: wo dein Repertoire geendet hätte; Datenbank: "
 "direkt nach dem Zug). Bereiche mit weniger als 30 Partien nehmen die Gesamtsteigung.",
 "Because a win chance early in the game can turn into points differently than later on, the forecast below converts each "
 "deviation with the slope of the range in which it measures (Stockfish: where your repertoire would have ended; database: "
 "right after the move). Ranges with fewer than 30 games use the overall slope."),
("<th>Repertoire-Ende</th>", "<th>End of repertoire</th>"),
("<th>Punkte je 10 Prozentpunkte Gewinnchance</th>", "<th>Points per 10 percentage points of win chance</th>"),
("<th>… je 10 Prozentpunkte Datenbank-Ausbeute</th>", "<th>… per 10 percentage points of database score</th>"),
("<td>bis Zug 5</td>", "<td>up to move 5</td>"),
("<td>Zug 6–10</td>", "<td>moves 6–10</td>"),
("<td>ab Zug 11</td>", "<td>from move 11</td>"),
# Fortschritt Prognose
(" · Lichess-Abfrage ", " · Lichess query "),
(" Lichess-Abfragen, ", " Lichess queries, "),
("Datenbank am Repertoire-Ende: Partie ", "Database at end of repertoire: game "),
# Lichess robuster
("Lichess antwortet nicht – neuer Versuch in ", "Lichess is not responding – retrying in "),
("Diese Berechnung lief mit „Gewinnchance aus: Stockfish“ und enthält keine Datenbank-Werte – für sie bitte „Neu berechnen“.",
 "This calculation ran with “Win chance from: Stockfish” and contains no database values – please click “Recalculate” for them."),
]
