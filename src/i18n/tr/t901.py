# Dezember 2026: Kopfleiste „Seltene Stellungen“, Anteil-Spalte, Reiter „Prognose“
D = [
(113, [("Kopie „Name (ohne seltene).pgn“", "Kopie „Name (without rare).pgn“"),
       ("<li><b>Neue Repertoire-Dateien ohne seltene Linien erstellen</b>: legt",
        "<li><b>Ohne seltene Linien ▾</b> (Kopfleiste) → <b>Neue Repertoire-Dateien ohne seltene Linien erstellen</b>: legt"),
       ("Partienzahl und Grenze stehen unter\nEinstellungen → Repertoire-Builder. Gestrichen",
        "Grenze und Partienzahl\n(„Seltener als … × gesehen in … Partien“) und die Statistik-Grundlage stellst du oben in der Kopfleiste ein; die\n"
        "Statistik-Grundlage ist dieselbe wie im Repertoire-Builder. Gestrichen")],
      [("<li><b>Create new", "<li><b>Without rare lines ▾</b> (header) → <b>Create new"),
       ("Number of games and threshold are under\nSettings → Repertoire Builder. Nothing",
        "Threshold and number of games\n(“Rarer than … × seen in … games”) and the statistics basis are set in the header at the top; the\n"
        "statistics basis is the same as in the Repertoire Builder. Nothing")]),
(235, [("Partienzahl und Grenze stellst du unter Einstellungen → Repertoire-Builder ein;",
        "Partienzahl, Grenze und Statistik-Grundlage stellst du oben in der Kopfleiste ein;")],
      [("Number of games and threshold are set under Settings → Repertoire Builder;",
        "Number of games, threshold and statistics basis are set in the header at the top;")]),
]

T = [
# Kopfleiste seltene Stellungen
("Seltener als ", "Rarer than "),
("× gesehen in ", "× seen in "),
("0,69 = unter 50 % Chance, die Stellung überhaupt einmal zu sehen", "0.69 = less than a 50 % chance of seeing the position even once"),
("Je Farbe die Hälfte", "Half per colour"),
("Ohne seltene Linien ▾", "Without rare lines ▾"),
("Neue Repertoire-Dateien ohne seltene Linien erstellen", "Create new repertoire files without rare lines"),
("noch kein Ergebnis", "no result yet"),
("Berechnung läuft …", "Calculating …"),
(" neue Abfragen", " new requests"),
("). Darin fehlen die Gegnerzüge zu den seltenen Stellungen samt allem, was danach kommt. Linien „ohne verlässliche Statistik“ "
 "bleiben drin. Die Originaldatei wird nicht verändert; eine schon vorhandene „(without rare)“-Datei (bzw. ältere „(ohne seltene)“-Datei) "
 "wird überschrieben. Partien-Check und Repertoire-Check sehen die neue Datei ebenfalls als Repertoire – unter Einstellungen → "
 "„Nur diese Repertoire-Dateien“ legst du fest, welche sie prüfen.",
 "). It lacks the opponent's moves leading to the rare positions, together with everything that follows. Lines “without reliable "
 "statistics” stay in. The original file is not changed; an existing “(without rare)” file (or older “(ohne seltene)” file) is "
 "overwritten. Games Check and Repertoire Check also see the new file as a repertoire – under Settings → “Only these repertoire "
 "files” you decide which ones they check."),
# Verlauf & Ausbeute
("<th>Anteil</th>", "<th>Share</th>"),
# Prognose, Teil 1
("Prognose: Gewinnchance nach dem Repertoire und tatsächliche Punkte", "Forecast: win chance after the repertoire and actual score"),
("Gewinnchance = Bewertung am Ende deines Repertoires als Gewinnchance (Lichess-Formel, Remis zählt halb). Erwartung nach Rating = "
 "was die Elo-Formel aus deinem und dem gegnerischen Rating erwarten lässt. Punkte = deine tatsächliche Ausbeute (Sieg 1, Remis ½). "
 "Differenz = Punkte − Gewinnchance: + heißt, du holst nach der Eröffnung mehr heraus, als die Stellung verspricht.",
 "Win chance = evaluation at the end of your repertoire as a win chance (Lichess formula, a draw counts half). Expected from rating = "
 "what the Elo formula predicts from your and your opponent's rating. Score = your actual result (win 1, draw ½). Difference = "
 "score − win chance: + means you get more out of the game after the opening than the position promises."),
("Noch keine Partien mit Bewertung am Repertoire-Ende.", "No games with an evaluation at the end of the repertoire yet."),
("Gewinnchance am Repertoire-Ende", "Win chance at end of repertoire"),
("Erwartung nach Rating", "Expected from rating"),
("Differenz (Prozentpunkte)", "Difference (percentage points)"),
("unter 30 %", "below 30 %"),
("über 70 %", "above 70 %"),
("Je 10 Prozentpunkte mehr Gewinnchance am Repertoire-Ende holst du im Schnitt ",
 "For every 10 percentage points more win chance at the end of your repertoire you score on average "),
(" Prozentpunkte mehr Punkte (gerade Linie durch alle ", " percentage points more (straight line through all "),
("Für den Zusammenhang zwischen Gewinnchance und Punkten braucht es mindestens 30 bewertete Partien.",
 "The relation between win chance and score needs at least 30 evaluated games."),
# Prognose, Teil 2
("Prognose: fehlerfreies Repertoire", "Forecast: error-free repertoire"),
("Was wäre, wenn du nie von deinem Repertoire abgewichen wärst? Für jede Partie, in der du abgewichen bist, wird ab dieser Stellung "
 "dein Repertoire weitergespielt; die Gegnerzüge kommen mit ihrer Häufigkeit aus der Lichess-Statistik (Grundlage wie im "
 "Repertoire-Builder), bis dein Repertoire endet. Stockfish bewertet diese Endstellungen; der Schnitt, gewichtet mit der "
 "Wahrscheinlichkeit, ist die Gewinnchance „mit Repertoire“. Verglichen wird sie mit der Stellung nach deinem tatsächlichen Zug "
 "(gleicher Stockfish, gleiche Rechenzeit). Daraus folgt über den Zusammenhang oben (Gewinnchance → Punkte) und die Elo-Formel eine "
 "grobe Schätzung, wie viel Rating das wert wäre. Grenzen: Gegner spielen in der Statistik auch Fehler, die dir im Repertoire "
 "zugutekommen; nach deinem echten Zug rechnet Stockfish mit bestem Spiel. Linien unter 2 % Wahrscheinlichkeit werden nicht weiter "
 "verfolgt. Grundlage ist das Repertoire, wie es der Repertoire-Builder gerade kennt.",
 "What if you had never left your repertoire? For every game in which you deviated, your repertoire is played on from that "
 "position; the opponent's moves come with their frequency from the Lichess statistics (same basis as in the Repertoire Builder) "
 "until your repertoire ends. Stockfish evaluates these end positions; their average, weighted by probability, is the win chance "
 "“with the repertoire”. It is compared with the position after the move you actually played (same Stockfish, same time). Using "
 "the relation above (win chance → score) and the Elo formula, this gives a rough estimate of how much rating that would be worth. "
 "Limits: in the statistics opponents also make mistakes that help you inside your repertoire, while after your real move "
 "Stockfish assumes best play. Lines below 2 % probability are not followed further. The basis is the repertoire as the "
 "Repertoire Builder currently knows it."),
(">Neu berechnen<", ">Recalculate<"),
(">Berechnen<", ">Calculate<"),
("<span class=klein>Stand ", "<span class=klein>As of "),
(" · Statistik: ", " · Statistics: "),
("Noch nicht berechnet. Beim ersten Mal kann es einige Minuten dauern (Stockfish und Abfragen bei Lichess); Ergebnisse werden gespeichert.",
 "Not calculated yet. The first time can take a few minutes (Stockfish and requests to Lichess); results are saved."),
("</b> von ", "</b> of "),
(" Partien bist du selbst vom Repertoire abgewichen. Gewinnchance dort im Schnitt: vor deinem Zug <b>",
 " games you left your repertoire yourself. Average win chance there: before your move <b>"),
(" %</b>, nach deinem Zug <b>", " %</b>, after your move <b>"),
(" %</b>, mit Repertoire <b>", " %</b>, with the repertoire <b>"),
(" %</b>. Über alle Partien sind das <b>", " %</b>. Across all games that is <b>"),
("</b> Prozentpunkte Gewinnchance, ≈ <b>", "</b> percentage points of win chance, ≈ <b>"),
("</b> Prozentpunkte Punkte (", "</b> percentage points of score ("),
(" %) und damit grob <b>", " %) and thus roughly <b>"),
("Keine Partien gefunden, in denen du an einer Stellung deines jetzigen Repertoires abgewichen bist.",
 "No games found in which you left your current repertoire at one of its positions."),
("<th>davon abgewichen</th>", "<th>of which deviated</th>"),
("<th>Δ Gewinnchance je Abweichung</th>", "<th>Δ win chance per deviation</th>"),
("<th>Punkte jetzt</th>", "<th>Score now</th>"),
("<th>Punkte mit Repertoire</th>", "<th>Score with repertoire</th>"),
("Wo die Abweichungen am meisten kosten", "Where deviations cost the most"),
("(Summe über alle Partien; Klick auf eine Partie öffnet sie bei Lichess)", "(sum over all games; click a game to open it on Lichess)"),
("<th>Stellung</th>", "<th>Position</th>"),
("<th>Farbe</th>", "<th>Colour</th>"),
("<th>gespielt</th>", "<th>played</th>"),
("<th>Ø Δ Gewinnchance</th>", "<th>Ø Δ win chance</th>"),
("<th>Summe</th>", "<th>Sum</th>"),
("Grundstellung", "Starting position"),
("Vorbereitung …", "Preparing …"),
("Abfrage bei Lichess … · ", "Querying Lichess … · "),
(" Stellungen von Stockfish bewertet", " positions evaluated by Stockfish"),
("abgebrochen", "cancelled"),
("Der Repertoire-Builder ist noch nicht bereit – bitte gleich noch einmal versuchen.",
 "The Repertoire Builder is not ready yet – please try again in a moment."),
("Kein Stockfish gefunden (Einstellungen › Allgemein › Stockfish herunterladen).",
 "No Stockfish found (Settings › General › Download Stockfish)."),
("Prognose fehlerfreies Repertoire: ", "Forecast error-free repertoire: "),
(" Stellungen neu bewertet.", " positions newly evaluated."),
]

