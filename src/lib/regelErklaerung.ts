// Vollständige Erklärung des Rule-Bots (Trainer › Spielen): Hilfe-Abschnitt „spielen“ und Fenster „Alle Level und Regeln“.
// Muss zu packages/regel-engine/src/engine.ts passen – bei Regeländerungen hier mitziehen.
import { ELO } from '../../packages/regel-engine/src/engine';

const de = `
<p>Unter Trainer › <b>Spielen</b> spielst du gegen den <b>Rule-Bot</b>, gegen <b>Maia</b> (spielt wie Menschen der gewählten Wertung, 1100–1900) oder gegen <b>Stockfish</b> in acht Stufen. Der Rule-Bot beruht auf einem Schachblatt mit Faustregeln: Er zieht nicht „stark“, sondern <b>nachvollziehbar</b>. Ziel ist, dass du seine Regeln übernimmst und damit selbst besser spielst.</p>

<h3>Wie der Rule-Bot entscheidet</h3>
<ul>
<li>Er geht die Regeln seines Levels <b>von oben nach unten</b> durch und spielt den ersten Zug, den eine Regel vorgibt.</li>
<li>Er rechnet <b>gezielt</b> voraus, aber ohne vollen Suchbaum: Ruhige Züge prüft er nur bis zu deiner nächsten Antwort. Bei Schlägen rechnet er Schlagfolgen bis zur Ruhe, bei Taktiken seinen Folgezug, ab Level 5 auch deine möglichen Kombinationen (Einzelheiten unten bei „Wie tief er rechnet“).</li>
<li>Finden mehrere Züge die Regel gleich gut, entscheidet <b>„Zur Mitte“</b> (der Zug, der eine Figur am weitesten vom Rand zur Mitte bringt) und danach der Zufall. Mit „Zufall bei Gleichstand“ aus spielt er in derselben Stellung immer denselben Zug. Die anderen Züge, die die Regel ebenso zuließ, nennt er in der Begründung. Im Test spielt er mit „Zur Mitte“ stärker als mit reinem Zufall (Level 2 etwa +50, Level 3 +25 Elo).</li>
<li>Höhere Level enthalten alle Regeln der niedrigeren.</li>
</ul>

<h3>Figurenwerte – ab Level 2</h3>
<p>Bauer 1, Läufer 3, Springer 3, Turm 5, Dame 9. Die Werte zählen beim Schlagen und bei Drohungen <b>ab Level 2</b>; die Level unterscheiden sich darin, <b>wie genau</b> gerechnet wird:</p>
<ul>
<li><b>Level 1 – noch ohne Werte:</b> Wenn er schlagen kann, schlägt er (auch die Dame einen gedeckten Bauern). Als bedroht gilt nur eine eigene Figur, die ungedeckt angegriffen ist; jede Figur zählt dabei gleich.</li>
<li><b>Ab Level 2 – Schlagfolgen bis zur Ruhe</b> (Idee aus Alan Turings „Turochamp“): Nach jedem Schlag prüft er alle Antworten, die wieder schlagen, auch auf anderen Feldern, und so weiter, bis keine Seite mehr gewinnbringend schlagen kann (höchstens 6 Schläge). Jede Seite darf jederzeit aufhören – außer sie steht im Schach: Dann muss sie erst das Schach abwehren (wichtig bei Abzugsschach). So sieht der Gegner z. B., dass ein zweimal angegriffener und nur einmal gedeckter Springer verloren geht oder dass ein Wiederschlagen eine andere Figur freigibt.</li>
<li><b>Ab Level 4 – Bauern-Ausnahme:</b> Solange Springer oder Läufer noch zu Hause stehen, schlägt er Randbauern nur, wenn sie eine Figur angreifen, Freibauern sind oder auf den Linien c–f stehen, und mit Figuren holt er gar keine Bauern. Sind alle entwickelt, nimmt er jeden Bauern, der ohne Verlust geht. Was <i>du</i> schlagen kannst, zählt dagegen immer, auch ein Randbauer.</li>
<li><b>Ab Level 5 – Materialstand:</b> Liegt er hinten, tauscht er nicht (er schlägt nur mit Gewinn); liegt er vorn, nimmt er gleichwertige Tausche gern an.</li>
</ul>

<h3>Reihenfolge der Regeln</h3>
<ol>
<li><b>Matt in einem Zug</b> (Level 1).</li>
<li><b>Matt mit König und Dame</b> (Level 1) bzw. <b>König und Turm</b> (Level 5), wenn der Gegner nur noch den König hat: den Kasten des Königs verkleinern, sonst den eigenen König heranführen, nie Patt.</li>
<li><b>Eröffnung kennen</b> (Level 6): Steht die Stellung in der Lichess-Liste benannter Eröffnungen, spielt er einen Zug, durch den viele dieser Linien gehen (mit „Zufall bei Gleichstand“ zufällig unter den Buchzügen, sonst der verbreitetste).</li>
<li><b>Was droht der Gegner?</b> (Level 1): droht Matt oder ist eine Figur bedroht, wird der Zug gewählt, der am wenigsten verliert – wegziehen, decken oder den Angreifer schlagen. Unter gleich guten Zügen deckt er ab Level 2 mit der billigsten Figur, ab Level 3 bevorzugt mit einem Entwicklungszug. Ist ein Abwehrzug zugleich eine Taktik (Abwehr mit Gewinn), nimmt er ab Level 2 diesen. Ab Level 5 zählt als Drohung auch ein Abzugsschach, nach dem du eine Figur gewinnst.</li>
<li><b>Schlagen</b> (Level 1 immer, ab Level 2 nur ohne Verlust nach Figurenwerten) und <b>Taktiken</b>: Schach oder Schlag mit Folgegewinn (Level 2), Gabel (Level 3), Spieß, Fesselung, Abzug (Level 4), Überlastung, Hinlenkung (Level 5). Eine Taktik muss gegen jede Antwort mindestens 2 Punkte gewinnen (ab Level 6 reicht 1 Punkt, also ein Bauer) und mehr bringen als der beste einfache Schlagzug.</li>
<li><b>Nichts einstellen</b> (ab Level 2): Alle weiteren Regeln wählen nur noch Züge, nach denen der Gegner nichts gewinnen und nicht matt setzen kann. Dazu <b>keine Figur ungedeckt lassen</b>: Züge, nach denen mehr eigene Figuren (außer Bauern und König) ungedeckt stehen als vorher, fallen weg, solange es andere gibt.</li>
<li><b>Gegner-Kombination prüfen</b> (ab Level 5): Auch Züge, nach denen du eine Kombination spielen kannst, die er selbst kennt (Schach und Schlag, Gabel, Spieß, Fesselung, Abzug, Überlastung, Hinlenkung), fallen weg, solange es andere gibt.</li>
<li><b>Eröffnung</b> (Level 3): früh rochieren, die Mitte mit einem Bauern besetzen (e4/d4), Springer vor Läufer, jede Figur nur einmal, die Dame erst nach Springern und Läufern; danach die Türme auf der freiesten Mittellinie (d oder e) doppeln. Solange Damen auf dem Brett sind, bleibt der König in der Ecke und die Bauern vor ihm stehen. Keine Figur zieht direkt vor einen eigenen d- oder e-Bauern, der noch auf dem Ausgangsfeld steht (z. B. Ld3 vor d2), solange es andere Züge gibt.</li>
<li><b>König zur Mitte</b>, sobald die Damen getauscht sind (Level 3).</li>
<li><b>Freibauern</b>: vorziehen (Level 1); Turm dahinter oder König daneben (Level 4); gegen gegnerische Freibauern einen Turm davor (Level 4) oder einen Springer als Blockade direkt davor (Level 5).</li>
<li><b>Bauern im Endspiel angreifen</b> und – wenn entwickelt – <b>Bauern holen</b> (Level 4).</li>
<li><b>Schlechteste Figur verbessern</b> (Level 3): Die Figur mit den wenigsten Feldern (der geringsten Beweglichkeit) zieht dorthin, wo sie mindestens 3 Felder mehr hat.</li>
<li><b>Pläne</b> (Level 6, nach Silmans Ungleichgewichten): Springer auf einen Vorposten (4.–6. Reihe, von einem Bauern gedeckt, kein gegnerischer Bauer kann ihn vertreiben; auch über zwei, drei Züge), Turm auf die offene Linie und danach auf die 7. Reihe, einen isolierten Bauern mit einer weiteren Figur angreifen, ohne Damen die Bauernmehrheit vorziehen, mit dem Läuferpaar die Stellung durch einen Bauernhebel öffnen. Der Plan wird jeden Zug neu aus der Stellung abgeleitet; solange das Ungleichgewicht besteht, bleibt er dabei.</li>
<li><b>Bauernzug</b> (Level 1), ab Level 4 bevorzugt in der Mitte (c–f).</li>
<li><b>Zur Mitte</b> (Level 1), wenn keine Regel einen Zug vorgibt.</li>
</ol>

<h3>Wie tief er rechnet</h3>
<ul>
<li>Er hat keinen Suchbaum wie Stockfish, der alle Züge gleich tief anschaut, sondern die Regelliste und rechnet nur bestimmte Zugfolgen durch. Ruhige Züge prüft er <b>2 Halbzüge</b> weit: seinen Zug und deine Antwort.</li>
<li><b>Schlagfolgen</b> rechnet er ab Level 2 bis zur Ruhe durch (bis zu 6 Schläge), Level 1 sieht nur, ob eine Figur ungedeckt ist.</li>
<li><b>Taktiken</b> (ab Level 2): <b>3 Halbzüge</b> – sein Zug, jede deiner Antworten, sein bester Schlag danach.</li>
<li><b>Deine Kombinationen</b> (ab Level 5): <b>4 Halbzüge</b> – sein Zug, dann dieselbe Taktikprüfung aus deiner Sicht.</li>
<li><b>Matt</b>: Er sieht Matt in 1, für sich und als Drohung von dir; Matt in 2 sieht er nicht.</li>
<li><b>Matt mit K+D/K+T</b>: eine kleine Suche über <b>4 Halbzüge</b>.</li>
</ul>

<h3>Die Level</h3>
<ul>
<li><b>Level 1 · Die Grundlagen</b> (≈ ${ELO[1]}): Matt in 1, Matt mit K+D, Was droht? (nur ungedeckte Figuren), schlagen, wann immer es geht, Freibauer vor, sonst Bauernzug, sonst zur Mitte. Entwickelt seine Figuren noch nicht gezielt.</li>
<li><b>Level 2 · Ausführliche Schlagregel</b> (≈ ${ELO[2]}): rechnet mit Figurenwerten und Schlagfolgen bis zur Ruhe, stellt nichts mehr ein, lässt keine Figur ungedeckt, sieht Schachs und Schläge mit Folgegewinn.</li>
<li><b>Level 3 · Gute Orte für die Figuren</b> (≈ ${ELO[3]}): Eröffnungsprinzipien, Königssicherheit, Türme doppeln, König im Endspiel zur Mitte, schlechteste Figur verbessern, Gabeln.</li>
<li><b>Level 4 · Bauern</b> (≈ ${ELO[4]}): Bauern-Ausnahme (nur für eigene Schläge), erst entwickeln dann Bauern holen, Freibauern schützen und abwehren, Mittelbauern, Bauern im Endspiel angreifen, Spieß, Fesselung, Abzug.</li>
<li><b>Level 5 · Ein paar letzte Kniffe</b> (≈ ${ELO[5]}): prüft vor jedem Zug deine möglichen Kombinationen, Kombinationen schon ab einem Bauern Gewinn, tauschen nach Materialstand, Freibauern mit Springer blockieren, Matt mit K+T, Überlastung, Hinlenkung.</li>
<li><b>Level 6 · Prinzipien</b> (≈ ${ELO[6]}): Alle Regeln von Level 1–5 gelten weiter, dazu das Eröffnungsbuch, und Taktiken zählen schon ab einem Bauern Gewinn. Lässt eine Regel mehrere Züge zu, entscheidet statt „Zur Mitte“ die Punktzahl aus fünf Prinzipien: <b>Aktiv spielen</b> (jedes zusätzliche Feld für Springer, Läufer, Türme, Dame ×1), <b>Mitte kontrollieren</b> (je Angriff auf d4, e4, d5, e5 1, eine eigene Figur darauf +2; ×3), <b>Türme</b> auf offenen (2) und halboffenen Linien (1) und auf der 7. Reihe (2; ×4), <b>König sichern</b> (rochiert +2, jede fehlende Bauerndeckung vor dem König −1, solange die gegnerische Dame lebt; ×5), <b>Bauernstruktur</b> (je Doppel- und isolierter Bauer −1; ×4), dazu Extrapunkte für <b>Schach</b> (+3) und eine <b>Mattdrohung</b> (+9). Dazu kommen <b>Pläne</b> nach Silmans Ungleichgewichten (siehe oben) und <b>Spannung halten</b>: Einen gleichen Tausch geht er nicht ein, wenn er dabei sein Läuferpaar hergibt oder du mit einer noch unentwickelten Figur zurückschlägst (du würdest dich dabei entwickeln), außer er liegt vorn. In der Begründung steht das Prinzip mit dem größten Beitrag.</li>
</ul>
<p>Die Zahlen sind geschätzte Spielstärken aus Testpartien gegen Maia 1100–1900 und Stockfish mit Elo 1320 und 1600 (je Level 140 Partien, gemessen an Maia, etwa ± 60). Level 4 und 5 liegen dabei gleichauf bei etwa 1550, Level 6 mit den Plänen bei etwa 1650. Im direkten Vergleich (je 400 Partien) gewinnt jedes höhere Level gegen das darunter: Level 4 gegen 3 53 %, Level 5 gegen 4 61 %, Level 6 gegen 5 57 %. Gespielt wurde ohne Uhr. Maias Stufen sind Lichess-Wertungen von Menschen (überwiegend Blitz und Schnellschach); die Zahl heißt also grob: So schneidet ein Mensch mit dieser Lichess-Wertung gegen den Bot ab. Sie gilt für kein bestimmtes Tempo und ist eine Schätzung.</p>

<h3>Die Stufen</h3>
<p>In der Auswahl stehen neun Stufen. Sechs davon sind die Level 1–6 (Stufe 2 = Level 1, Stufe 5 = Level 2, Stufe 6–9 = Level 3–6). Darunter und dazwischen liegen drei Zwischenstufen, die einzelne Regeln weglassen:</p>
<ul>
<li><b>Stufe 1 · Erste Schritte</b> (≈ 650): Matt in 1 und schlagen, wann immer es geht, sonst irgendein Zug. Kein „Was droht?“, kein Freibauer, kein Bauernzug, kein Zug zur Mitte.</li>
<li><b>Stufe 3 · Figurenwerte</b> (≈ 1050): Level 2, aber er zählt nur Schlagen und Wiederschlagen auf dem einen Feld und prüft nicht, ob sein eigener Zug eine Figur einstellt.</li>
<li><b>Stufe 4 · Sicher ziehen</b> (≈ 1250): wie Stufe 3, dazu stellt er nichts mehr ein. Erst Stufe 5 rechnet Schlagfolgen über das ganze Brett und lässt keine Figur ungedeckt.</li>
</ul>
<p>Die Zahlen der Zwischenstufen stammen aus je 400 Partien gegen Level 1 und 2 und sind gröber als die der Level.</p>

<h3>Lernhilfen</h3>
<ul>
<li><b>Regelblatt</b> links: alle Regeln bis zum gewählten Level, farbig nach Level; die Regel des letzten Gegnerzugs leuchtet auf.</li>
<li><b>Zugliste</b>: bei jedem Gegnerzug der Name der Regel, beim Darüberfahren die Begründung.</li>
<li><b>Was würde das Blatt ziehen?</b> zeigt für deine Stellung den Regelzug des gewählten Levels als Pfeil mit Begründung.</li>
<li><b>Regel-Check</b>: nach deinem Zug ✓, wenn er zur Regel passt, und ?, wenn der Gegner danach Material gewinnen oder matt setzen kann (mit Feld). Darunter steht, was sich durch deinen Zug geändert hat, z. B. „Läufer auf c4 ist jetzt ungedeckt“, „Dein König hat weniger Bauernschutz“, „Springer auf dem Vorposten d5“ oder „Doppelbauer auf der c-Linie“ (höchstens drei, Schlechtes zuerst). Beim Spiel gegen Maia oder Stockfish gilt das eingestellte Regel-Level.</li>
<li><b>Repertoire</b> (für alle Gegner): „Gegner spielt mein Repertoire“ – der Gegner folgt den vorbereiteten Gegnerzügen aus deinen Repertoire-Dateien deiner Farbe (bei mehreren zufällig) und zieht erst danach selbst. „Nur meine Züge abfragen“ – der Gegner spielt wie gewohnt. In beiden Fällen steht bei deinen Zügen „Repertoire ✓“ oder „✗“ mit dem Zug aus dem Repertoire, solange die Stellung darin vorkommt.</li>
<li><b>Startstellung</b>: eine FEN eingeben oder die Stellung auf dem Brett unter einem Namen speichern; gespeicherte Stellungen stehen in der Auswahl „Startstellung“ (im Browser gespeichert).</li>
</ul>
`;

const en = `
<p>Under Trainer › <b>Play</b> you play against the <b>Rule-Bot</b>, against <b>Maia</b> (plays like humans of the chosen rating, 1100–1900) or against <b>Stockfish</b> in eight levels. The Rule-Bot is based on a chess sheet of rules of thumb: it does not play “strong” moves but <b>understandable</b> ones. The aim is that you adopt its rules and play better yourself.</p>

<h3>How the Rule-Bot decides</h3>
<ul>
<li>It goes through the rules of its level <b>from top to bottom</b> and plays the first move a rule gives.</li>
<li>It calculates ahead <b>selectively</b>, without a full search tree: quiet moves it only checks up to your next reply. For captures it calculates capture sequences until things are quiet, for tactics its own follow-up move, and from level 5 also your possible combinations (details below under “How deep it calculates”).</li>
<li>If several moves are equally good under a rule, <b>“toward the center”</b> decides (the move that brings a piece furthest from the edge toward the center), and then chance. With “Chance breaks ties” off, it always plays the same move in the same position. The reason lists the other moves the rule allowed as well. In testing, “toward the center” plays stronger than pure chance (level 2 about +50, level 3 +25 Elo).</li>
<li>Higher levels include all the rules of the lower ones.</li>
</ul>

<h3>Piece values – from level 2</h3>
<p>Pawn 1, bishop 3, knight 3, rook 5, queen 9. The values count for captures and threats <b>from level 2</b>; the levels differ in <b>how precisely</b> they are used:</p>
<ul>
<li><b>Level 1 – no values yet:</b> if it can capture, it captures (even the queen takes a defended pawn). Only an own piece that is attacked and undefended counts as threatened; every piece counts the same.</li>
<li><b>From level 2 – capture sequences until quiet</b> (an idea from Alan Turing’s “Turochamp”): after every capture it checks all replies that capture again, also on other squares, and so on, until neither side can capture with a gain (at most 6 captures). Each side may stop at any time – unless it is in check: then it first has to deal with the check (this matters for discovered checks). So the bot sees, for example, that a knight attacked twice and defended once is lost, or that a recapture leaves another piece hanging.</li>
<li><b>From level 4 – the pawn exception:</b> while a knight or bishop is still at home, it only captures flank pawns if they attack a piece, are passed or stand on the c–f files, and it does not grab pawns with pieces at all. Once everything is developed, it takes any pawn it can win safely. What <i>you</i> can capture always counts, flank pawns included.</li>
<li><b>From level 5 – material balance:</b> when behind, it avoids trades (it only captures for a gain); when ahead, it happily accepts equal trades.</li>
</ul>

<h3>Order of the rules</h3>
<ol>
<li><b>Mate in one</b> (level 1).</li>
<li><b>Mate with king and queen</b> (level 1) or <b>king and rook</b> (level 5) when the opponent has only the king left: shrink the king’s box, otherwise bring the own king closer, never stalemate.</li>
<li><b>Know your opening</b> (level 6): if the position is in Lichess’s list of named openings, it plays a move that many of these lines go through (with “Chance breaks ties” a random one of the book moves, otherwise the most common).</li>
<li><b>What is the opponent threatening?</b> (level 1): if mate is threatened or a piece is attacked, it picks the move that loses the least – move away, defend or take the attacker. Among equally good moves it defends with the cheapest piece from level 2, from level 3 preferably with a developing move. If a defending move is also a tactic (defend and win), it plays that one from level 2. From level 5 a discovered check after which you win a piece also counts as a threat.</li>
<li><b>Capture</b> (level 1 always, from level 2 only without loss by piece values) and <b>tactics</b>: check or capture that wins material (level 2), fork (level 3), skewer, pin, discovered attack (level 4), overloading, deflection (level 5). A tactic must win at least 2 points against every reply (from level 6, 1 point, i.e. a pawn, is enough) and gain more than the best plain capture.</li>
<li><b>Don’t hang anything</b> (from level 2): all further rules only pick moves after which the opponent can neither win material nor mate. On top of that, <b>leave no piece undefended</b>: moves after which more of its pieces (apart from pawns and king) stand undefended than before are dropped as long as there are others.</li>
<li><b>Check your combinations</b> (from level 5): moves after which you could play a combination it knows itself (check and capture, fork, skewer, pin, discovered attack, overloading, deflection) are dropped too, as long as there are others.</li>
<li><b>Opening</b> (level 3): castle early, occupy the center with a pawn (e4/d4), knights before bishops, each piece only once, the queen only after the knights and bishops; then double the rooks on the most open center file (d or e). While queens are on the board, the king stays in its corner and the pawns in front of it stay put. No piece moves right in front of its own d- or e-pawn while that pawn is still on its starting square (e.g. Bd3 in front of d2), as long as there are other moves.</li>
<li><b>King to the center</b> once the queens are traded (level 3).</li>
<li><b>Passed pawns</b>: push them (level 1); rook behind or king next to them (level 4); against the opponent’s passed pawns a rook in front (level 4) or a knight blockading directly in front (level 5).</li>
<li><b>Attack pawns in the endgame</b> and – once developed – <b>grab pawns</b> (level 4).</li>
<li><b>Improve the worst piece</b> (level 3): the piece with the fewest squares (the lowest mobility) moves to where it has at least 3 more.</li>
<li><b>Plans</b> (level 6, from Silman’s imbalances): knight to an outpost (4th–6th rank, defended by a pawn, no enemy pawn can chase it away; also over two or three moves), rook to the open file and then to the 7th rank, attack an isolated pawn with one more piece, without queens push the pawn majority, open the position with a pawn break when it has the bishop pair. The plan is derived from the position every move; as long as the imbalance lasts, it sticks to it.</li>
<li><b>Pawn move</b> (level 1), from level 4 preferably in the center (c–f).</li>
<li><b>Toward the center</b> (level 1) when no rule gives a move.</li>
</ol>

<h3>How deep it calculates</h3>
<ul>
<li>It has no search tree like Stockfish that looks at all moves equally deep; it has the rule list and only calculates certain move sequences. Quiet moves it checks <b>2 plies</b> ahead: its move and your reply.</li>
<li>From level 2 it calculates <b>capture sequences</b> until things are quiet (up to 6 captures); level 1 only sees whether a piece is undefended.</li>
<li><b>Tactics</b> (from level 2): <b>3 plies</b> – its move, each of your replies, its best capture after that.</li>
<li><b>Your combinations</b> (from level 5): <b>4 plies</b> – its move, then the same tactics check from your side.</li>
<li><b>Mate</b>: it sees mate in 1, for itself and as your threat; it does not see mate in 2.</li>
<li><b>Mate with K+Q/K+R</b>: a small search over <b>4 plies</b>.</li>
</ul>

<h3>The levels</h3>
<ul>
<li><b>Level 1 · The basics</b> (≈ ${ELO[1]}): mate in 1, mate with K+Q, what is threatened? (undefended pieces only), capture whenever possible, push passed pawns, otherwise a pawn move, otherwise toward the center. Does not yet develop its pieces deliberately.</li>
<li><b>Level 2 · The full capture rule</b> (≈ ${ELO[2]}): uses piece values and capture sequences until quiet, no longer hangs pieces, leaves no piece undefended, sees checks and captures that win material.</li>
<li><b>Level 3 · Good squares for the pieces</b> (≈ ${ELO[3]}): opening principles, king safety, doubled rooks, king to the center in the endgame, improving the worst piece, forks.</li>
<li><b>Level 4 · Pawns</b> (≈ ${ELO[4]}): the pawn exception (only for its own captures), develop first and then grab pawns, protect and stop passed pawns, central pawns, attack pawns in the endgame, skewers, pins, discovered attacks.</li>
<li><b>Level 5 · A few last tricks</b> (≈ ${ELO[5]}): checks your possible combinations before every move, combinations already from a one-pawn gain, trading by material balance, blockading passed pawns with a knight, mate with K+R, overloading, deflection.</li>
<li><b>Level 6 · Principles</b> (≈ ${ELO[6]}): all rules of levels 1–5 still apply, plus the opening book, and tactics already count from a one-pawn gain. When a rule allows several moves, instead of “toward the center” the score from five principles decides: <b>play actively</b> (each extra square for knights, bishops, rooks, queen ×1), <b>control the center</b> (each attack on d4, e4, d5, e5 1, an own piece standing there +2; ×3), <b>rooks</b> on open (2) and half-open files (1) and on the 7th rank (2; ×4), <b>king safety</b> (castled +2, each missing pawn shield in front of the king −1 while the opponent’s queen is on the board; ×5), <b>pawn structure</b> (each doubled and isolated pawn −1; ×4), plus extra points for a <b>check</b> (+3) and a <b>mate threat</b> (+9). On top come <b>plans</b> from Silman’s imbalances (see above) and <b>keep the tension</b>: it avoids an even trade that gives up its bishop pair or lets you recapture with a piece that is still undeveloped (you would develop with tempo), unless it is ahead. The reason names the principle with the biggest share.</li>
</ul>
<p>The numbers are strength estimates from test games against Maia 1100–1900 and Stockfish at Elo 1320 and 1600 (140 games per level, measured against Maia, about ± 60). Levels 4 and 5 come out level at about 1550, level 6 with its plans at about 1650. In direct matches (400 games each), each higher level beats the one below: level 4 vs 3 53%, level 5 vs 4 61%, level 6 vs 5 57%. The games were played without a clock. Maia’s levels are Lichess ratings of humans (mostly blitz and rapid), so the number roughly means: this is how a human with this Lichess rating fares against the bot. It is not tied to a specific time control and is an estimate.</p>

<h3>The skill steps</h3>
<p>The menu offers nine steps. Six of them are levels 1–6 (step 2 = level 1, step 5 = level 2, steps 6–9 = levels 3–6). Below and between them are three in-between steps that leave single rules out:</p>
<ul>
<li><b>Step 1 · First steps</b> (≈ 650): mate in one and capture whenever possible, otherwise any move. No “What is threatened?”, no passed pawns, no pawn moves, no move toward the center.</li>
<li><b>Step 3 · Piece values</b> (≈ 1050): level 2, but it only counts captures and recaptures on the one square and does not check whether its own move hangs a piece.</li>
<li><b>Step 4 · Safe moves</b> (≈ 1250): like step 3, but it no longer hangs pieces. Only step 5 calculates capture sequences across the board and leaves no piece undefended.</li>
</ul>
<p>The numbers for the in-between steps come from 400 games each against levels 1 and 2 and are rougher than those of the levels.</p>

<h3>Learning aids</h3>
<ul>
<li><b>Rule sheet</b> on the left: all rules up to the chosen level, colored by level; the rule behind the bot’s last move lights up.</li>
<li><b>Move list</b>: the name of the rule for each bot move, the reason when you hover over it.</li>
<li><b>What would the sheet play?</b> shows the rule move of the chosen level for your position as an arrow with the reason.</li>
<li><b>Rule check</b>: after your move ✓ if it matches the rule, and ? if the opponent can then win material or mate (with the square). Below that it shows what your move changed, e.g. “Bishop on c4 is now undefended”, “Your king has less pawn cover”, “Knight on the outpost d5” or “Doubled pawns on the c-file” (at most three, bad things first). When playing Maia or Stockfish, the selected rule level is used.</li>
<li><b>Repertoire</b> (for all opponents): “opponent plays my repertoire” – the opponent follows the prepared opponent moves from your repertoire files of your color (a random one if there are several) and only then plays on its own. “Only quiz my moves” – the opponent plays as usual. In both modes your moves get “Repertoire ✓” or “✗” with the repertoire move, as long as the position is in it.</li>
<li><b>Start position</b>: enter a FEN or save the position on the board under a name; saved positions appear in the “Start position” list (stored in the browser).</li>
</ul>
`;

export const SPIELEN_HILFE = {
  a: 'spielen',
  de: { t: 'Trainer: Spielen und Rule-Bot', h: de },
  en: { t: 'Trainer: Play and the Rule-Bot', h: en },
};
