// Vollständige Erklärung des Regel-Gegners (Trainer › Spielen): Hilfe-Abschnitt „spielen“ und Fenster „Alle Level und Regeln“.
// Muss zu regelGegner.ts passen – bei Regeländerungen hier mitziehen.
import { ELO } from './regelGegner';

const de = `
<p>Unter Trainer › <b>Spielen</b> spielst du gegen den <b>Regel-Gegner</b>, gegen <b>Maia</b> (spielt wie Menschen der gewählten Wertung, 1100–1900) oder gegen <b>Stockfish</b> in acht Stufen. Der Regel-Gegner beruht auf einem Schachblatt mit Faustregeln: Er zieht nicht „stark“, sondern <b>nachvollziehbar</b>. Ziel ist, dass du seine Regeln übernimmst und damit selbst besser spielst.</p>

<h3>Wie der Regel-Gegner entscheidet</h3>
<ul>
<li>Er geht die Regeln seines Levels <b>von oben nach unten</b> durch und spielt den ersten Zug, den eine Regel vorgibt.</li>
<li>Er denkt nur <b>bis zu deiner nächsten Antwort</b> voraus. Einzige Ausnahme sind Taktiken (ab Level 2): Dort prüft er auch seinen eigenen Folgezug.</li>
<li>Finden mehrere Züge die Regel gleich gut, entscheidet <b>„Zur Mitte“</b> (der Zug, der eine Figur am weitesten vom Rand zur Mitte bringt) und danach der Zufall. Mit „Zufall bei Gleichstand“ aus spielt er in derselben Stellung immer denselben Zug.</li>
<li>Höhere Level enthalten alle Regeln der niedrigeren.</li>
</ul>

<h3>Figurenwerte – auf jedem Level</h3>
<p>Bauer 1, Läufer 3, Springer 3, Turm 5, Dame 9. Die Werte zählen beim Schlagen und bei Drohungen <b>auf jedem Level</b>; die Level unterscheiden sich darin, <b>wie genau</b> gerechnet wird:</p>
<ul>
<li><b>Level 1 – Wertvergleich:</b> Eine Figur zu schlagen lohnt sich, wenn sie ungedeckt ist oder mindestens so viel wert ist wie die schlagende Figur (Springer schlägt Läufer ja, Dame schlägt gedeckten Bauern nein). Als bedroht gilt eine eigene Figur, die ungedeckt angegriffen ist oder von einer billigeren Figur (Bauer greift Springer an).</li>
<li><b>Ab Level 2 – Zählen:</b> Angreifer und Verteidiger eines Feldes werden der Reihe nach gezählt, die billigste Figur schlägt jeweils zuerst, und jede Seite darf aufhören, wenn sich das Weiterschlagen nicht lohnt. So sieht der Gegner z. B., dass ein zweimal angegriffener und nur einmal gedeckter Springer verloren geht.</li>
<li><b>Ab Level 4 – Bauern-Ausnahme:</b> Randbauern zählen beim Schlagen und Decken nur, wenn sie eine Figur angreifen, Freibauern sind oder auf den Linien c–f stehen. Randbauern holt er mit Figuren erst, wenn Springer und Läufer entwickelt sind.</li>
<li><b>Ab Level 5 – Materialstand:</b> Liegt er hinten, tauscht er nicht (er schlägt nur mit Gewinn); liegt er vorn, nimmt er gleichwertige Tausche gern an.</li>
</ul>

<h3>Reihenfolge der Regeln</h3>
<ol>
<li><b>Matt in einem Zug</b> (Level 1).</li>
<li><b>Matt mit König und Dame</b> (Level 1) bzw. <b>König und Turm</b> (Level 5), wenn der Gegner nur noch den König hat: den Kasten des Königs verkleinern, sonst den eigenen König heranführen, nie Patt.</li>
<li><b>Was droht der Gegner?</b> (Level 1): droht Matt oder ist eine Figur bedroht, wird der Zug gewählt, der am wenigsten verliert – wegziehen, decken oder den Angreifer schlagen. Unter gleich guten Zügen deckt er mit der billigsten Figur, ab Level 3 bevorzugt mit einem Entwicklungszug.</li>
<li><b>Schlagen</b> (Level 1, ab Level 2 mit Zählen) und <b>Taktiken</b>: Schach oder Schlag mit Folgegewinn (Level 2), Gabel (Level 3), Spieß, Fesselung, Abzug (Level 4), Überlastung, Hinlenkung (Level 5). Eine Taktik muss gegen jede Antwort mindestens 2 Punkte gewinnen und mehr bringen als der beste einfache Schlagzug.</li>
<li><b>Nichts einstellen</b> (ab Level 2): Alle weiteren Regeln wählen nur noch Züge, nach denen der Gegner nichts gewinnen und nicht matt setzen kann.</li>
<li><b>Eröffnung</b> (Level 3): früh rochieren, die Mitte mit einem Bauern besetzen (e4/d4), Springer vor Läufer, jede Figur nur einmal, die Dame erst nach Springern und Läufern; danach die Türme auf der freiesten Mittellinie (d oder e) doppeln. Solange Damen auf dem Brett sind, bleibt der König in der Ecke und die Bauern vor ihm stehen.</li>
<li><b>König zur Mitte</b>, sobald die Damen getauscht sind (Level 3).</li>
<li><b>Freibauern</b>: vorziehen (Level 1); Turm dahinter oder König daneben (Level 4); gegen gegnerische Freibauern einen Turm davor (Level 4) oder einen Springer als Blockade direkt davor (Level 5).</li>
<li><b>Bauern im Endspiel angreifen</b> und – wenn entwickelt – <b>Bauern holen</b> (Level 4).</li>
<li><b>Schlechteste Figur verbessern</b> (Level 3): Die Figur mit den wenigsten Feldern zieht dorthin, wo sie mindestens 3 Felder mehr hat.</li>
<li><b>Bauernzug</b> (Level 1), ab Level 4 bevorzugt in der Mitte (c–f).</li>
<li><b>Zur Mitte</b> (Level 1), wenn keine Regel einen Zug vorgibt.</li>
</ol>

<h3>Die Level</h3>
<ul>
<li><b>Level 1 · Die Grundlagen</b> (≈ ${ELO[1]}): Matt in 1, Matt mit K+D, Was droht? (Wertvergleich), schlagen, wenn es sich lohnt, Freibauer vor, sonst Bauernzug, sonst zur Mitte. Entwickelt seine Figuren noch nicht gezielt.</li>
<li><b>Level 2 · Ausführliche Schlagregel</b> (≈ ${ELO[2]}): zählt Angreifer und Verteidiger, stellt nichts mehr ein, sieht Schachs und Schläge mit Folgegewinn.</li>
<li><b>Level 3 · Gute Orte für die Figuren</b> (≈ ${ELO[3]}): Eröffnungsprinzipien, Königssicherheit, Türme doppeln, König im Endspiel zur Mitte, schlechteste Figur verbessern, Gabeln.</li>
<li><b>Level 4 · Bauern</b> (≈ ${ELO[4]}): Bauern-Ausnahme, erst entwickeln dann Bauern holen, Freibauern schützen und abwehren, Mittelbauern, Bauern im Endspiel angreifen, Spieß, Fesselung, Abzug.</li>
<li><b>Level 5 · Ein paar letzte Kniffe</b> (≈ ${ELO[5]}): tauschen nach Materialstand, Freibauern mit Springer blockieren, Matt mit K+T, Überlastung, Hinlenkung.</li>
<li><b>Level 6 · Prinzipien</b> (≈ ${ELO[6]}): Die Regeln 1–5 der Reihenfolge (Matt, Drohungen, Schlagen, Taktiken, nichts einstellen) bleiben. Danach wählt er statt der festen Reihenfolge den Zug mit der besten Punktzahl aus fünf Prinzipien: <b>Aktiv spielen</b> (jedes zusätzliche Feld für Springer, Läufer, Türme, Dame ×1), <b>Mitte kontrollieren</b> (je Angriff auf d4, e4, d5, e5 1, eine eigene Figur darauf +2; ×3), <b>Türme</b> auf offenen (2) und halboffenen Linien (1) und auf der 7. Reihe (2; ×4), <b>König sichern</b> (rochiert +2, jede fehlende Bauerndeckung vor dem König −1, solange die gegnerische Dame lebt; ×5), <b>Bauernstruktur</b> (je Doppel- und isolierter Bauer −1; ×4). Angezeigt wird das Prinzip mit dem größten Beitrag.</li>
</ul>
<p>Die Zahlen sind grob geschätzte Spielstärken aus 288 Testpartien gegen Maia und Stockfish (je Level 24 Partien gegen Maia, etwa ± 100).</p>

<h3>Lernhilfen</h3>
<ul>
<li><b>Regelblatt</b> links: alle Regeln bis zum gewählten Level, farbig nach Level; die Regel des letzten Gegnerzugs leuchtet auf.</li>
<li><b>Zugliste</b>: bei jedem Gegnerzug der Name der Regel, beim Darüberfahren die Begründung.</li>
<li><b>Was würde das Blatt ziehen?</b> zeigt für deine Stellung den Regelzug des gewählten Levels als Pfeil mit Begründung.</li>
<li><b>Regel-Check</b>: nach deinem Zug ✓, wenn er zur Regel passt, und ?, wenn der Gegner danach Material gewinnen oder matt setzen kann (mit Feld). Beim Spiel gegen Maia oder Stockfish gilt das eingestellte Regel-Level.</li>
<li><b>Als Bot auf Lichess spielen</b>: Mit einem eigenen Bot-Konto spielt der Regel-Gegner auf Lichess, solange der Tab offen ist (Token mit „Bot spielen“; das Umwandeln in ein Bot-Konto ist endgültig).</li>
</ul>
`;

const en = `
<p>Under Trainer › <b>Play</b> you play against the <b>rule bot</b>, against <b>Maia</b> (plays like humans of the chosen rating, 1100–1900) or against <b>Stockfish</b> in eight levels. The rule bot is based on a chess sheet of rules of thumb: it does not play “strong” moves but <b>understandable</b> ones. The aim is that you adopt its rules and play better yourself.</p>

<h3>How the rule bot decides</h3>
<ul>
<li>It goes through the rules of its level <b>from top to bottom</b> and plays the first move a rule gives.</li>
<li>It only thinks <b>as far as your next reply</b>. The one exception is tactics (from level 2): there it also checks its own follow-up move.</li>
<li>If several moves are equally good under a rule, <b>“toward the center”</b> decides (the move that brings a piece furthest from the edge toward the center), and then chance. With “Chance breaks ties” off, it always plays the same move in the same position.</li>
<li>Higher levels include all the rules of the lower ones.</li>
</ul>

<h3>Piece values – at every level</h3>
<p>Pawn 1, bishop 3, knight 3, rook 5, queen 9. The values count for captures and threats <b>at every level</b>; the levels differ in <b>how precisely</b> they are used:</p>
<ul>
<li><b>Level 1 – comparing values:</b> a capture is worth it if the piece is undefended or worth at least as much as the capturing piece (knight takes bishop: yes; queen takes a defended pawn: no). An own piece counts as threatened if it is attacked and undefended, or attacked by a cheaper piece (a pawn attacks a knight).</li>
<li><b>From level 2 – counting:</b> the attackers and defenders of a square are counted in order, the cheapest piece always captures first, and each side may stop when capturing on no longer pays. So the bot sees, for example, that a knight attacked twice and defended once is lost.</li>
<li><b>From level 4 – the pawn exception:</b> flank pawns only count for capturing and defending if they attack a piece, are passed or stand on the c–f files. It only grabs flank pawns with pieces once knights and bishops are developed.</li>
<li><b>From level 5 – material balance:</b> when behind, it avoids trades (it only captures for a gain); when ahead, it happily accepts equal trades.</li>
</ul>

<h3>Order of the rules</h3>
<ol>
<li><b>Mate in one</b> (level 1).</li>
<li><b>Mate with king and queen</b> (level 1) or <b>king and rook</b> (level 5) when the opponent has only the king left: shrink the king’s box, otherwise bring the own king closer, never stalemate.</li>
<li><b>What is the opponent threatening?</b> (level 1): if mate is threatened or a piece is attacked, it picks the move that loses the least – move away, defend or take the attacker. Among equally good moves it defends with the cheapest piece, from level 3 preferably with a developing move.</li>
<li><b>Capture</b> (level 1, counting from level 2) and <b>tactics</b>: check or capture that wins material (level 2), fork (level 3), skewer, pin, discovered attack (level 4), overloading, deflection (level 5). A tactic must win at least 2 points against every reply and gain more than the best plain capture.</li>
<li><b>Don’t hang anything</b> (from level 2): all further rules only pick moves after which the opponent can neither win material nor mate.</li>
<li><b>Opening</b> (level 3): castle early, occupy the center with a pawn (e4/d4), knights before bishops, each piece only once, the queen only after the knights and bishops; then double the rooks on the most open center file (d or e). While queens are on the board, the king stays in its corner and the pawns in front of it stay put.</li>
<li><b>King to the center</b> once the queens are traded (level 3).</li>
<li><b>Passed pawns</b>: push them (level 1); rook behind or king next to them (level 4); against the opponent’s passed pawns a rook in front (level 4) or a knight blockading directly in front (level 5).</li>
<li><b>Attack pawns in the endgame</b> and – once developed – <b>grab pawns</b> (level 4).</li>
<li><b>Improve the worst piece</b> (level 3): the piece with the fewest squares moves to where it has at least 3 more.</li>
<li><b>Pawn move</b> (level 1), from level 4 preferably in the center (c–f).</li>
<li><b>Toward the center</b> (level 1) when no rule gives a move.</li>
</ol>

<h3>The levels</h3>
<ul>
<li><b>Level 1 · The basics</b> (≈ ${ELO[1]}): mate in 1, mate with K+Q, what is threatened? (comparing values), capture when it pays, push passed pawns, otherwise a pawn move, otherwise toward the center. Does not yet develop its pieces deliberately.</li>
<li><b>Level 2 · The full capture rule</b> (≈ ${ELO[2]}): counts attackers and defenders, no longer hangs pieces, sees checks and captures that win material.</li>
<li><b>Level 3 · Good squares for the pieces</b> (≈ ${ELO[3]}): opening principles, king safety, doubled rooks, king to the center in the endgame, improving the worst piece, forks.</li>
<li><b>Level 4 · Pawns</b> (≈ ${ELO[4]}): the pawn exception, develop first and then grab pawns, protect and stop passed pawns, central pawns, attack pawns in the endgame, skewers, pins, discovered attacks.</li>
<li><b>Level 5 · A few last tricks</b> (≈ ${ELO[5]}): trading by material balance, blockading passed pawns with a knight, mate with K+R, overloading, deflection.</li>
<li><b>Level 6 · Principles</b> (≈ ${ELO[6]}): rules 1–5 of the order (mate, threats, captures, tactics, don’t hang anything) stay. After that, instead of the fixed order, it picks the move with the best score from five principles: <b>play actively</b> (each extra square for knights, bishops, rooks, queen ×1), <b>control the center</b> (each attack on d4, e4, d5, e5 1, an own piece standing there +2; ×3), <b>rooks</b> on open (2) and half-open files (1) and on the 7th rank (2; ×4), <b>king safety</b> (castled +2, each missing pawn shield in front of the king −1 while the opponent’s queen is on the board; ×5), <b>pawn structure</b> (each doubled and isolated pawn −1; ×4). The principle with the biggest share is shown.</li>
</ul>
<p>The numbers are rough strength estimates from 288 test games against Maia and Stockfish (24 games per level against Maia, about ± 100).</p>

<h3>Learning aids</h3>
<ul>
<li><b>Rule sheet</b> on the left: all rules up to the chosen level, colored by level; the rule behind the bot’s last move lights up.</li>
<li><b>Move list</b>: the name of the rule for each bot move, the reason when you hover over it.</li>
<li><b>What would the sheet play?</b> shows the rule move of the chosen level for your position as an arrow with the reason.</li>
<li><b>Rule check</b>: after your move ✓ if it matches the rule, and ? if the opponent can then win material or mate (with the square). When playing Maia or Stockfish, the selected rule level is used.</li>
<li><b>Play as a bot on Lichess</b>: with a bot account of your own, the rule bot plays on Lichess while the tab is open (token with “Play as a bot”; turning an account into a bot account is permanent).</li>
</ul>
`;

export const SPIELEN_HILFE = {
  a: 'spielen',
  de: { t: 'Trainer: Spielen und Regel-Gegner', h: de },
  en: { t: 'Trainer: Play and the rule bot', h: en },
};
