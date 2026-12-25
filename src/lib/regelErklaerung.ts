// Vollständige Erklärung des Rule-Bots (Trainer › Spielen): Hilfe-Abschnitt „spielen“ und Fenster „Alle Stufen und Regeln“.
// Muss zu packages/regel-engine/src/engine.ts passen – bei Regeländerungen hier mitziehen.
import { PRUEF_STUFE, STUFEN_MIT_PRUEFUNG, stufe } from '../../packages/regel-engine/src/engine';

const E = (nr: number) => stufe(nr).elo;
const OBEN = PRUEF_STUFE.nr;
const AB = STUFEN_MIT_PRUEFUNG[0].nr;
const TIEFE = PRUEF_STUFE.pruefTiefe;
/** erste Stufe, deren Prüfung auch die Stellung zählt */
const STELLUNG = STUFEN_MIT_PRUEFUNG.find((s) => s.nachsicht !== undefined)!.nr;
const nachsicht = (nr: number) => ((stufe(nr).nachsicht ?? 0) / 100).toFixed(1);
/** „Stufe 9: 2, Stufe 10: 4“; leer, wenn nur eine Stufe rechnet */
const tiefen = (wort: string) => (STUFEN_MIT_PRUEFUNG.length > 1 ? ` (${STUFEN_MIT_PRUEFUNG.map((s) => `${wort} ${s.nr}: ${s.pruefTiefe}`).join(', ')})` : '');

const de = `
<p>Unter Trainer › <b>Spielen</b> spielst du gegen den <b>Rule-Bot</b> in ${OBEN} Stufen, gegen <b>Maia</b> (spielt wie Menschen der gewählten Wertung, 1100–1900; mit „weniger Ausrutscher“ kommen seltene Züge kaum noch vor, dann spielt Maia etwas stärker) oder gegen <b>Stockfish</b> in acht Stufen. Der Rule-Bot beruht auf einem Schachblatt mit Faustregeln: Er zieht nicht „stark“, sondern <b>nachvollziehbar</b>. Ziel ist, dass du seine Regeln übernimmst und damit selbst besser spielst.</p>
<p><b>Regelblatt zum Ausdrucken (PDF)</b>, um die Stufen selbst nachzuspielen: <a href="rulesheets/Regelblatt-Einstieg.pdf" download>Einstieg, Stufe 1–4</a> (eine Seite) · <a href="rulesheets/Regelblatt-alle-Stufen.pdf" download>alle ${OBEN} Stufen</a> (zwei Seiten)</p>

<h3>Wie der Rule-Bot entscheidet</h3>
<ul>
<li>Er geht die Regeln seiner Stufe <b>von oben nach unten</b> durch und spielt den ersten Zug, den eine Regel vorgibt.</li>
<li>Er rechnet <b>gezielt</b> voraus, aber ohne vollen Suchbaum: Ruhige Züge prüft er nur bis zu deiner nächsten Antwort. Bei Schlägen rechnet er Schlagfolgen bis zur Ruhe, bei Taktiken seinen Folgezug, ab Stufe 8 auch deine möglichen Kombinationen (Einzelheiten unten bei „Wie tief er rechnet“). Erst ab Stufe ${AB} prüft zusätzlich eine volle Suche den Zug, den die Regeln vorschlagen.</li>
<li>Finden mehrere Züge die Regel gleich gut, entscheidet <b>„Zur Mitte“</b> (der Zug, der eine Figur am weitesten vom Rand zur Mitte bringt) und danach der Zufall; auf Stufe 1 nur der Zufall. Mit „Zufall bei Gleichstand“ aus spielt er in derselben Stellung immer denselben Zug. Die anderen Züge, die die Regel ebenso zuließ, nennt er in der Begründung. Im Test spielt er mit „Zur Mitte“ stärker als mit reinem Zufall (Stufe 5 etwa +50, Stufe 6 +25 Elo).</li>
<li>Höhere Stufen enthalten alle Regeln der niedrigeren – mit einer Ausnahme: „Wenn du schlagen kannst, tu es“ gilt nur auf Stufe 1 und 2. Ab Stufe 3 tritt die Schlagregel nach Figurenwerten an ihre Stelle (siehe unten).</li>
</ul>

<h3>Figurenwerte – ab Stufe 3</h3>
<p>Bauer 1, Läufer 3, Springer 3, Turm 5, Dame 9. Die Werte zählen beim Schlagen und bei Drohungen <b>ab Stufe 3</b>; die Stufen unterscheiden sich darin, <b>wie genau</b> gerechnet wird:</p>
<ul>
<li><b>Stufe 1 und 2 – noch ohne Werte:</b> Wenn er schlagen kann, schlägt er (auch die Dame einen gedeckten Bauern). Als bedroht gilt nur eine eigene Figur, die ungedeckt angegriffen ist; jede Figur zählt dabei gleich.</li>
<li><b>Stufe 3 – Schlagfeld durchzählen:</b> Er schlägt nur ohne Verlust und zählt dafür Schlagen und Wiederschlagen auf dem einen Feld. Ob sein eigener Zug eine Figur einstellt, prüft er noch nicht.</li>
<li><b>Stufe 4 – sicher ziehen:</b> wie Stufe 3, dazu macht er keinen Zug mehr, nach dem er mit Verlust geschlagen werden kann.</li>
<li><b>Ab Stufe 5 – Schlagfolgen bis zur Ruhe</b> (Idee aus Alan Turings „Turochamp“): Nach jedem Schlag prüft er alle Antworten, die wieder schlagen, auch auf anderen Feldern, und so weiter, bis keine Seite mehr gewinnbringend schlagen kann (höchstens 6 Schläge). Jede Seite darf jederzeit aufhören – außer sie steht im Schach: Dann muss sie erst das Schach abwehren (wichtig bei Abzugsschach). So sieht er z. B., dass ein zweimal angegriffener und nur einmal gedeckter Springer verloren geht oder dass ein Wiederschlagen eine andere Figur freigibt.</li>
<li><b>Ab Stufe 7 – Bauern-Ausnahme:</b> Solange Springer oder Läufer noch zu Hause stehen, schlägt er Bauern auf den Linien a, b, g und h nur, wenn sie eine Figur angreifen oder Freibauern sind; ein eigener Bauer von den Linien c–f darf sie immer schlagen. Sind alle entwickelt, nimmt er jeden Bauern, der ohne Verlust geht. Was <i>du</i> schlagen kannst, zählt dagegen immer, auch ein Randbauer.</li>
<li><b>Ab Stufe 8 – Materialstand:</b> Liegt er hinten, tauscht er nicht (er schlägt nur mit Gewinn); liegt er vorn, nimmt er gleichwertige Tausche gern an.</li>
</ul>

<h3>Reihenfolge der Regeln</h3>
<p>In Klammern steht die Stufe, ab der eine Regel gilt.</p>
<ol>
<li><b>Vorn kein Remis</b> (Stufe 3): Liegt er im Material vorn, setzt er nicht patt und wiederholt keine Stellung. Ab Stufe 10 geht er auch nicht in das Endspiel mit <b>falschem Läufer</b> (Läufer und Randbauer, aber der Läufer beherrscht das Umwandlungsfeld nicht); das ist trotz Vorteil remis.</li>
<li><b>Matt in einem Zug</b> (Stufe 1).</li>
<li><b>Eröffnung kennen</b> (Stufe 11): Steht die Stellung in der Lichess-Liste benannter Eröffnungen, spielt er einen Zug daraus. Mit „Zufall bei Gleichstand“ lost er: Je mehr benannte Linien durch einen Zug gehen, desto öfter kommt er dran. Als ersten Zug spielt er meist e4, oft d4, manchmal c4 oder Sf3. Ohne Zufall nimmt er den Zug mit den meisten Linien.</li>
<li><b>Matt mit König und Dame</b> (Stufe 2) bzw. <b>König und Turm</b> (Stufe 8), wenn der Gegner nur noch den König hat: den Kasten des Königs verkleinern, sonst den eigenen König heranführen, nie patt.</li>
<li><b>Was droht der Gegner?</b> (Stufe 2): droht Matt oder ist eine Figur bedroht, wird der Zug gewählt, der am wenigsten verliert – wegziehen, decken oder den Angreifer schlagen. Unter gleich guten Zügen deckt er ab Stufe 3 mit der billigsten Figur, ab Stufe 6 bevorzugt mit einem Entwicklungszug. Ist ein Abwehrzug zugleich eine Taktik (Abwehr mit Gewinn), nimmt er ab Stufe 3 diesen. Ab Stufe 8 zählt als Drohung auch ein Abzugsschach, nach dem du eine Figur gewinnst.</li>
<li><b>Schlagen</b> (Stufe 1–2 immer, ab Stufe 3 nur ohne Verlust nach Figurenwerten) und <b>Taktiken</b>: Schach oder Schlag mit Folgegewinn (Stufe 3), Gabel (Stufe 6), Spieß, Fesselung, Abzug (Stufe 7), Überlastung, Hinlenkung (Stufe 8). Eine Taktik muss gegen jede Antwort mindestens 2 Punkte gewinnen (ab Stufe 8 reicht 1 Punkt, also ein Bauer) und mehr bringen als der beste einfache Schlagzug. Gleiche Tausche lässt er in zwei Fällen aus: <b>Spannung halten</b> (Stufe 9) und <b>Was bleibt nach dem Tausch?</b> (Stufe 10), wenn das Endspiel danach schlechter wäre: Es zählen Freibauern, König, schwache Bauern und schlechter Läufer.</li>
<li><b>Umwandeln</b> (Stufe 3), sobald es ohne Verlust geht.</li>
<li><b>Nichts einstellen</b> (Stufe 4): Alle weiteren Regeln wählen nur noch Züge, nach denen der Gegner nichts gewinnen und nicht matt setzen kann.</li>
<li><b>Züge aussortieren</b>, solange andere übrig bleiben, in dieser Reihenfolge:
<ul>
<li><b>Gegner-Kombination prüfen</b> (Stufe 8): Züge, nach denen du eine Kombination spielen kannst, die er selbst kennt (Schach und Schlag, Gabel, Spieß, Fesselung, Abzug, Überlastung, Hinlenkung).</li>
<li><b>Keine Figur ungedeckt lassen</b> (Stufe 5): Züge, nach denen mehr eigene Figuren (außer Bauern und König) ungedeckt stehen als vorher.</li>
<li><b>Bauern schonen</b> (Stufe 7): Züge, die neue Doppel- oder isolierte Bauern machen; für Freibauern gilt das nicht.</li>
<li><b>König in der Ecke lassen</b> und <b>die Mitte frei halten</b> (Stufe 6): Solange Damen auf dem Brett sind, zieht der König nur zur Rochade, und keine Figur stellt sich direkt vor einen eigenen d- oder e-Bauern auf dem Ausgangsfeld (z. B. Ld3 vor d2). Die <b>Dame</b> zieht erst nach Springern und Läufern.</li>
<li><b>Schlechter Läufer</b> (Stufe 9): Bauernzüge auf die Farbe des einzigen eigenen Läufers.</li>
<li><b>Mit Springern gegen Läufer</b> (Stufe 9): Bauernhebel, die die Stellung öffnen.</li>
<li><b>Quadratregel</b> (Stufe 10): im Bauernendspiel Züge, nach denen sein König deinen Freibauern nicht mehr einholt.</li>
<li><b>Im Vorteil nicht abwarten</b> (Stufe 7): Hat er mehr Material, nimmt er keinen Zug zurück, solange es einen anderen vernünftigen gibt. Bei gleichem Material darf er abwarten.</li>
</ul></li>
<li><b>Bauernendspiele</b> (Stufe 10): den Freibauern laufen lassen, den dein König nicht mehr einholt; den König ins <b>Quadrat</b> deines Freibauern stellen; die <b>Opposition</b> nehmen. Hast du den falschen Läufer, geht sein König in die Ecke.</li>
<li><b>Turmendspiele</b> (Stufe 10): mit dem Bauern auf der 7. Reihe die <b>Brücke</b> bauen (Lucena), als Verteidiger die <b>3. Reihe</b> halten und danach von hinten Schach geben (Philidor).</li>
<li><b>Eröffnung</b> (Stufe 6): früh rochieren, die Mitte mit einem Bauern besetzen (e4/d4), Springer vor Läufer, jede Figur nur einmal, dann den zweiten Mittelbauern; danach die Türme auf der freiesten Mittellinie (d oder e) doppeln.</li>
<li><b>Freibauern</b>: vorziehen (Stufe 2); im Turmendspiel deinen König davon <b>abschneiden</b> (Stufe 10); Turm dahinter oder König daneben (Stufe 7); gegen gegnerische Freibauern einen Turm davor (Stufe 7) oder einen Springer als Blockade direkt davor (Stufe 8).</li>
<li><b>Tausch anbieten</b> (Stufe 8): Liegt er mindestens 2 Punkte vorn, stellt er eine Figur einer gleichwertigen von dir gegenüber, die wertvollste zuerst.</li>
<li><b>Bauern im Endspiel angreifen</b>, wenn sie danach öfter angegriffen als gedeckt sind, und – wenn entwickelt – <b>Bauern holen</b> (Stufe 7).</li>
<li><b>Pläne</b> (Stufe 9, nach Silmans Ungleichgewichten), in dieser Reihenfolge: <b>Königsangriff</b>, wenn deinem König Bauern fehlen und seine Dame noch da ist; Springer auf einen <b>Vorposten</b> (4.–6. Reihe, von einem Bauern gedeckt, kein gegnerischer Bauer kann ihn vertreiben; auch über zwei, drei Züge); Turm auf die <b>offene Linie</b> und danach auf die <b>7. Reihe</b>; <b>zwei Schwächen</b> (Stufe 11): Ist der erste schwache Bauer gut gedeckt, greift er auf dem anderen Flügel einen zweiten an; einen <b>isolierten</b> und danach einen <b>rückständigen Bauern</b> mit einer weiteren Figur angreifen; ohne Damen die <b>Bauernmehrheit</b> vorziehen; mit dem <b>Läuferpaar</b> die Stellung öffnen; den <b>schlechten Läufer</b> tauschen; mit <b>Läufer gegen Springer</b> die Stellung öffnen, wenn auf beiden Flügeln Bauern stehen. Der Plan wird jeden Zug neu aus der Stellung abgeleitet; solange das Ungleichgewicht besteht, bleibt er dabei.</li>
<li><b>Prophylaxe</b> (Stufe 11): Er fragt sich, welchen Plan du als Nächstes hättest (Vorposten, offene Linie, 7. Reihe), und verhindert ihn.</li>
<li><b>Schlechteste Figur verbessern</b> (Stufe 6): Die Figur mit den wenigsten Feldern (der geringsten Beweglichkeit) zieht dorthin, wo sie mindestens 3 Felder mehr hat.</li>
<li><b>König zur Mitte</b>, sobald die Damen getauscht sind (Stufe 6).</li>
<li><b>Bauernzug</b> (Stufe 2), ab Stufe 7 bevorzugt in der Mitte (c–f). Solange Damen da sind, bleiben die Bauern vor dem eigenen König ab Stufe 6 stehen.</li>
<li><b>Zur Mitte</b> (Stufe 2), wenn keine Regel einen Zug vorgibt; auf Stufe 1 irgendein Zug.</li>
</ol>

<h3>Die Prüfung – ab Stufe ${AB}</h3>
<p>Ab Stufe ${AB} ist der Regelzug nur ein Vorschlag. Danach rechnet eine Suche <b>alle Züge und Antworten bis zu ${TIEFE} Halbzüge tief</b>${tiefen('Stufe')} durch und hängt Schlagfolgen bis zur Ruhe an. Bis Stufe ${STELLUNG - 1} zählt sie nur Figurenwerte und Matt.</p>
<ul>
<li><b>Der Regelzug besteht</b>, wenn kein anderer Zug mehr Material bringt. Dann bleibt es bei ihm und seiner Begründung.</li>
<li><b>Er fällt durch</b>, wenn er Material kostet, matt gesetzt wird oder einen Gewinn verpasst, den ein anderer Zug bringt. Dann gehen die Regeln noch einmal von oben durch, aber nur mit den Zügen, die bestehen. In der Zugliste steht dabei „Veto“.</li>
<li><b>Die Begründung nennt die Widerlegung</b>: welche Regel welchen Zug wollte, mit welcher Zugfolge er scheitert und welcher Zug stattdessen kommt. So siehst du auch, wann eine Regel nicht gilt. Bleibt nur ein Zug übrig, hat die Prüfung entschieden und nicht eine Regel; auch das steht da.</li>
<li><b>Vorn im Material wiederholt er auch hier keine Stellung</b>, solange ein anderer Zug genauso viel hält. Ab Stufe ${STELLUNG} gilt das auch, wenn er nur besser steht. Auch in den Zugfolgen der Prüfung zählt eine Stellung, die schon da war, als Remis: So sieht er ein nahes Dauerschach, meidet es, wenn er besser steht, und sucht es, wenn er schlechter steht.</li>
<li><b>Zu wenig Material zum Mattsetzen</b> zählt fast als Remis: ohne eigene Bauern höchstens eine Leichtfigur mehr (etwa Turm und Springer gegen Turm), zwei Springer oder Läufer und Randbauer mit falscher Eckfarbe. Vorn hält er deshalb den letzten Bauern fest, hinten gibt er dafür notfalls eine Figur.</li>
<li><b>Ab Stufe ${STELLUNG} zählt auch die Stellung</b> am Ende jeder Zugfolge, in Bruchteilen eines Bauern: Königssicherheit (Bauern davor, offene Linien, Angreifer), Freibauern, Beweglichkeit von Springern, Läufern, Türmen und Dame, Türme auf offenen Linien, Läuferpaar, Vorposten, Figuren, die ein Bauer angreift, Doppel- und isolierte Bauern, Bauern im Zentrum und ein aktiver König im Endspiel. Außerdem zählen Figuren dort etwas mehr als im Regelblatt: Springer und Läufer etwa 4 Bauern, der Turm 6, die Dame knapp 12. Die Werte sind an 330.000 Stellungen aus Lichess-Partien angepasst, die Stockfish bewertet hat. Der Regelzug darf auf Stufe ${STELLUNG} bis zu ${nachsicht(STELLUNG).replace('.', ',')} Bauern schlechter sein als der beste Zug, auf Stufe ${OBEN} nur ${nachsicht(OBEN).replace('.', ',')}. Fällt er durch, nennt die Begründung, worin die Stellung schlechter wäre. Stufe ${OBEN} spielt dadurch stärker, aber seltener den ersten Regelzug.</li>
<li><b>Ausnahmen:</b> Buchzüge dürfen einen Bauern kosten, sonst gäbe es keine Gambits. Matt in einem Zug und die Mattführung mit Dame oder Turm werden nicht noch einmal geprüft.</li>
</ul>

<h3>Wie tief er rechnet</h3>
<ul>
<li>Bis Stufe ${AB - 1} hat er keinen Suchbaum wie Stockfish, der alle Züge anschaut, sondern die Regelliste und rechnet nur bestimmte Zugfolgen durch. Ruhige Züge prüft er <b>2 Halbzüge</b> weit: seinen Zug und deine Antwort.</li>
<li><b>Schlagfolgen</b> rechnet er ab Stufe 5 bis zur Ruhe durch (bis zu 6 Schläge), auf Stufe 3 und 4 nur auf dem Schlagfeld; Stufe 1 und 2 sehen nur, ob eine Figur ungedeckt ist.</li>
<li><b>Taktiken</b> (ab Stufe 3): <b>3 Halbzüge</b> – sein Zug, jede deiner Antworten, sein bester Schlag danach.</li>
<li><b>Deine Kombinationen</b> (ab Stufe 8): <b>4 Halbzüge</b> – sein Zug, dann dieselbe Taktikprüfung aus deiner Sicht.</li>
<li><b>Matt</b>: Er sieht Matt in 1, für sich und (ab Stufe 2) als Drohung von dir; Matt in 2 sieht er erst durch die Prüfung (ab Stufe ${AB}, wenn sie mindestens 3 Halbzüge tief rechnet).</li>
<li><b>Matt mit K+D/K+T</b>: eine kleine Suche über <b>4 Halbzüge</b>.</li>
<li><b>Prüfung</b> (ab Stufe ${AB}): alle Züge bis zu <b>${TIEFE} Halbzüge</b> tief, danach Schlagfolgen ohne feste Grenze. In sehr verwickelten Stellungen hört er einen Halbzug früher auf, damit du nicht lange wartest.</li>
</ul>

<h3>Die ${OBEN} Stufen</h3>
<ul>
<li><b>Stufe 1 · Erste Schritte</b> (≈ ${E(1)}): Matt in 1 und schlagen, wann immer es geht, sonst irgendein Zug. Kein „Was droht?“, kein Matt mit K+D, kein Freibauer, kein Bauernzug, kein Zug zur Mitte.</li>
<li><b>Stufe 2 · Die Grundlagen</b> (≈ ${E(2)}): dazu Matt mit K+D, Was droht? (nur ungedeckte Figuren), Freibauer vor, sonst Bauernzug, sonst zur Mitte. Schlägt weiter, wann immer es geht, und entwickelt seine Figuren noch nicht gezielt.</li>
<li><b>Stufe 3 · Figurenwerte</b> (≈ ${E(3)}): schlägt nur noch ohne Verlust nach Figurenwerten (Schlagen und Wiederschlagen auf dem einen Feld), sieht Schachs und Schläge mit Folgegewinn. Vorn im Material vermeidet er Patt und Wiederholungen. Prüft noch nicht, ob sein eigener Zug eine Figur einstellt.</li>
<li><b>Stufe 4 · Sicher ziehen</b> (≈ ${E(4)}): wie Stufe 3, dazu stellt er nichts mehr ein.</li>
<li><b>Stufe 5 · Ausführliche Schlagregel</b> (≈ ${E(5)}): rechnet Schlagfolgen über das ganze Brett bis zur Ruhe und lässt keine Figur ungedeckt.</li>
<li><b>Stufe 6 · Gute Orte für die Figuren</b> (≈ ${E(6)}): Eröffnungsprinzipien, Königssicherheit, Türme doppeln, König im Endspiel zur Mitte, schlechteste Figur verbessern, Gabeln.</li>
<li><b>Stufe 7 · Bauern</b> (≈ ${E(7)}): Bauern-Ausnahme (nur für eigene Schläge), erst entwickeln dann Bauern holen, Freibauern schützen und abwehren, Mittelbauern, keine neuen Doppel- und isolierten Bauern, Bauern im Endspiel angreifen, Spieß, Fesselung, Abzug.</li>
<li><b>Stufe 8 · Ein paar letzte Kniffe</b> (≈ ${E(8)}): prüft vor jedem Zug deine möglichen Kombinationen, tauscht nach Materialstand und bietet vorn Tausch an, blockiert Freibauern mit dem Springer, Matt mit K+T, Überlastung, Hinlenkung.</li>
<li><b>Stufe 9 · Prinzipien und Pläne</b> (≈ ${E(9)}): Alle Regeln von Stufe 1–8 gelten weiter. Lässt eine Regel mehrere Züge zu, entscheidet statt „Zur Mitte“ die Punktzahl aus fünf Prinzipien: <b>Aktiv spielen</b> (jedes zusätzliche Feld für Springer, Läufer, Türme, Dame ×1), <b>Mitte kontrollieren</b> (je Angriff auf d4, e4, d5, e5 1, eine eigene Figur darauf +2; ×3), <b>Türme</b> auf offenen (2) und halboffenen Linien (1) und auf der 7. Reihe (2; ×4), <b>König sichern</b> (rochiert +2, jede fehlende Bauerndeckung vor dem König −1, solange die gegnerische Dame lebt; ×5), <b>Bauernstruktur</b> (je Doppel- und isolierter Bauer −1; ×4), dazu Extrapunkte für <b>Schach</b> (+3) und eine <b>Mattdrohung</b> (+9). Dazu kommt <b>Spannung halten</b>: Einen gleichen Tausch geht er nicht ein, wenn er dabei sein Läuferpaar hergibt oder du mit einer noch unentwickelten Figur zurückschlägst (du würdest dich dabei entwickeln), außer er liegt vorn. In der Begründung steht das Prinzip mit dem größten Beitrag. Ab dieser Stufe prüft eine Suche jeden Regelzug, hier seinen Zug und deine Antwort. Dazu kommen Pläne nach Silmans Ungleichgewichten, Königsangriff, rückständige Bauern, schlechter Läufer und Läufer gegen Springer.</li>
<li><b>Stufe 10 · Endspielwissen</b> (≈ ${E(10)}): Quadratregel, Opposition, Turmendspiele, falscher Läufer und die Frage, was nach dem Tausch bleibt. Die Prüfung sieht zwei Züge und zwei Antworten voraus.</li>
<li><b>Stufe 11 · Eröffnungen und Vorbeugen</b> (etwa ${E(11)}): Eröffnungsbuch, Prophylaxe und zwei Schwächen. Die Prüfung sieht drei Züge und drei Antworten voraus.</li>
<li><b>Stufe 12 · Stellung abwägen</b> (etwa ${E(12)}): gleiche Regeln und gleiche Tiefe, aber die Prüfung zählt auch die Stellung.</li>
<li><b>Stufe 13 · Streng geprüft</b> (etwa ${E(13)}): wie Stufe 12, der Regelzug muss aber fast so gut sein wie der beste Zug.</li>
</ul>
<p><b>Auf Lichess gegen ihn spielen</b>: Der Rule-Bot hat dort ein eigenes Konto, <a href="https://lichess.org/@/Rule-Bot" target="_blank" rel="noopener">lichess.org/@/Rule-Bot</a>. In ungewerteten Partien wählst du die Stufe, indem du ihre Zahl in den Chat schreibst; gewertet spielt er immer auf seiner festen Stufe. „warum“ im Chat erklärt seinen letzten Zug. Er ist nur online, wenn das Bot-Programm gerade läuft.</p>
<p>Die Zahlen sind geschätzte <b>Lichess-Ratings im Schnellschach</b>. Im Blitz liegen sie rund 230 Punkte niedriger, auf Chess.com und als DWZ gelten andere Zahlen. Gemessen ist in je 600 Partien ohne Uhr gegen die drei Maia-Netze, die auf Lichess als maia1, maia5 und maia9 spielen; deren Ratings im Schnellschach waren am 25.12.2026 1554, 1666 und 1753. Nur in der Nähe dieser Werte ist die Zahl verlässlich, etwa auf ± 50. Für Stufe 1–3 und ab Stufe 11 ist sie grob hochgerechnet; auf Lichess lag Stufe 11 zuerst deutlich darunter. Im direkten Vergleich (200 bis 400 Partien) holt Stufe 7 gegen 6 55 %, 8 gegen 7 70 %, 9 gegen 8 81 %, 10 gegen 9 84 % und 11 gegen 10 78 % der Punkte. Maia 1100–1900 in der Auswahl „Gegner“ ist ein neueres Netz; die Zahl dort nennt die Wertung der Menschen, die es nachahmt, nicht seine eigene Stärke.</p>

<h3>Lernhilfen</h3>
<ul>
<li><b>Regelblatt</b> (aufklappen): alle Regeln, die auf der gewählten Stufe gelten, in der Reihenfolge, in der er sie durchgeht; „ab 6“ davor heißt, dass die Zeile in dieser Fassung ab Stufe 6 gilt. Die Regel des letzten Gegnerzugs leuchtet auf.</li>
<li><b>Zugliste</b>: bei jedem Zug des Rule-Bots der Name der Regel und darunter die Begründung, bei deinen Zügen der Regel-Check. So kannst du auch frühere Züge nachlesen.</li>
<li><b>Was würde der Bot ziehen?</b> zeigt für deine Stellung den Regelzug der gewählten Stufe als Pfeil mit Begründung.</li>
<li><b>Regel-Check</b>: nach deinem Zug ✓, wenn er zur Regel passt, und ?, wenn der Gegner danach Material gewinnen oder matt setzen kann (mit Feld). Darunter steht, was sich durch deinen Zug geändert hat, z. B. „Läufer auf c4 ist jetzt ungedeckt“, „Dein König hat weniger Bauernschutz“, „Springer auf dem Vorposten d5“ oder „Doppelbauer auf der c-Linie“ (höchstens drei, das Wichtigste zuerst: Drohungen auf Material, dann die Stellung). Übliche Bauernzüge der Eröffnung und Doppelbauern, die beim Zurückschlagen gleich wieder verschwinden, zählen dabei nicht. Gegen den Rule-Bot gilt seine Stufe; unter „Stufe für deine Züge“ kannst du eine andere wählen. Beim Spiel gegen Maia oder Stockfish gilt die eingestellte Regel-Stufe.</li>
<li><b>Exportieren</b>: Eine Partie gegen den Rule-Bot gibt es als PGN oder PDF, auf Wunsch mit seinen Begründungen und dem Regel-Check zu deinen Zügen.</li>
<li><b>Repertoire</b> (für alle Gegner): „Gegner spielt mein Repertoire“ – der Gegner folgt den vorbereiteten Gegnerzügen aus deinen Repertoire-Dateien deiner Farbe (bei mehreren zufällig) und zieht erst danach selbst. „Nur meine Züge abfragen“ – der Gegner spielt wie gewohnt. In beiden Fällen steht bei deinen Zügen „Repertoire ✓“ oder „✗“ mit dem Zug aus dem Repertoire, solange die Stellung darin vorkommt.</li>
<li><b>Startstellung</b> (hinter dem Regler-Symbol „Mehr Einstellungen“): eine FEN eingeben oder die Stellung auf dem Brett unter einem Namen speichern; gespeicherte Stellungen stehen in der Auswahl „Startstellung“ (im Browser gespeichert).</li>
</ul>
`;

const en = `
<p>Under Trainer › <b>Play</b> you play against the <b>Rule-Bot</b> in ${OBEN} levels, against <b>Maia</b> (plays like humans of the chosen rating, 1100–1900; with “fewer slips” rare moves hardly ever appear, which makes Maia a little stronger) or against <b>Stockfish</b> in eight levels. The Rule-Bot is based on a chess sheet of rules of thumb: it does not play “strong” moves but <b>understandable</b> ones. The aim is that you adopt its rules and play better yourself.</p>
<p><b>Printable rule sheet (PDF)</b> for playing the levels yourself: <a href="rulesheets/Rule-sheet-beginners.pdf" download>beginners, levels 1–4</a> (one page) · <a href="rulesheets/Rule-sheet-all-levels.pdf" download>all ${OBEN} levels</a> (two pages)</p>

<h3>How the Rule-Bot decides</h3>
<ul>
<li>It goes through the rules of its level <b>from top to bottom</b> and plays the first move a rule gives.</li>
<li>It calculates ahead <b>selectively</b>, without a full search tree: quiet moves it only checks up to your next reply. For captures it calculates capture sequences until things are quiet, for tactics its own follow-up move, and from level 8 also your possible combinations (details below under “How deep it calculates”). Only from level ${AB} a full search additionally verifies the move the rules suggest.</li>
<li>If several moves are equally good under a rule, <b>“toward the center”</b> decides (the move that brings a piece furthest from the edge toward the center), and then chance; on level 1 only chance. With “Chance breaks ties” off, it always plays the same move in the same position. The reason lists the other moves the rule allowed as well. In testing, “toward the center” plays stronger than pure chance (level 5 about +50, level 6 +25 Elo).</li>
<li>Higher levels include all the rules of the lower ones – with one exception: “If you can capture, do it” only applies on levels 1 and 2. From level 3 the capture rule by piece values takes its place (see below).</li>
</ul>

<h3>Piece values – from level 3</h3>
<p>Pawn 1, bishop 3, knight 3, rook 5, queen 9. The values count for captures and threats <b>from level 3</b>; the levels differ in <b>how precisely</b> they are used:</p>
<ul>
<li><b>Levels 1 and 2 – no values yet:</b> if it can capture, it captures (even the queen takes a defended pawn). Only an own piece that is attacked and undefended counts as threatened; every piece counts the same.</li>
<li><b>Level 3 – count the capture square:</b> it only captures without losing material, counting captures and recaptures on that one square. It does not yet check whether its own move hangs a piece.</li>
<li><b>Level 4 – safe moves:</b> like level 3, and it no longer makes a move after which it can be captured with loss.</li>
<li><b>From level 5 – capture sequences until quiet</b> (an idea from Alan Turing’s “Turochamp”): after every capture it checks all replies that capture again, also on other squares, and so on, until neither side can capture with a gain (at most 6 captures). Each side may stop at any time – unless it is in check: then it first has to deal with the check (this matters for discovered checks). So the bot sees, for example, that a knight attacked twice and defended once is lost, or that a recapture leaves another piece hanging.</li>
<li><b>From level 7 – the pawn exception:</b> while a knight or bishop is still at home, it only captures pawns on the a, b, g and h files if they attack a piece or are passed; its own pawn from the c–f files may always take them. Once everything is developed, it takes any pawn it can win safely. What <i>you</i> can capture always counts, flank pawns included.</li>
<li><b>From level 8 – material balance:</b> when behind, it avoids trades (it only captures for a gain); when ahead, it happily accepts equal trades.</li>
</ul>

<h3>Order of the rules</h3>
<p>The level in brackets is the first one where a rule applies.</p>
<ol>
<li><b>No draw when ahead</b> (level 3): when it is ahead in material, it does not stalemate and does not repeat a position. From level 10 it also stays out of the endgame with the <b>wrong bishop</b> (bishop and rook pawn, but the bishop does not control the promotion square), which is a draw despite the advantage.</li>
<li><b>Mate in one</b> (level 1).</li>
<li><b>Know your opening</b> (level 11): if the position is in Lichess’s list of named openings, it plays a move from it. With “Chance breaks ties” it draws lots: the more named lines go through a move, the more often it is played. Its first move is mostly e4, often d4, sometimes c4 or Nf3. Without chance it takes the move with the most lines.</li>
<li><b>Mate with king and queen</b> (level 2) or <b>king and rook</b> (level 8) when the opponent has only the king left: shrink the king’s box, otherwise bring the own king closer, never stalemate.</li>
<li><b>What is the opponent threatening?</b> (level 2): if mate is threatened or a piece is attacked, it picks the move that loses the least – move away, defend or take the attacker. Among equally good moves it defends with the cheapest piece from level 3, from level 6 preferably with a developing move. If a defending move is also a tactic (defend and win), it plays that one from level 3. From level 8 a discovered check after which you win a piece also counts as a threat.</li>
<li><b>Capture</b> (levels 1–2 always, from level 3 only without loss by piece values) and <b>tactics</b>: check or capture that wins material (level 3), fork (level 6), skewer, pin, discovered attack (level 7), overloading, deflection (level 8). A tactic must win at least 2 points against every reply (from level 8, 1 point, i.e. a pawn, is enough) and gain more than the best plain capture. It skips even trades in two cases: <b>keep the tension</b> (level 9) and <b>what is left after the trade?</b> (level 10), if the endgame after it would be worse: passed pawns, king, weak pawns and a bad bishop count.</li>
<li><b>Promote</b> (level 3) as soon as it costs nothing.</li>
<li><b>Don’t hang anything</b> (level 4): all further rules only pick moves after which the opponent can neither win material nor mate.</li>
<li><b>Sort out moves</b> as long as others remain, in this order:
<ul>
<li><b>Check your combinations</b> (level 8): moves after which you could play a combination it knows itself (check and capture, fork, skewer, pin, discovered attack, overloading, deflection).</li>
<li><b>Leave no piece undefended</b> (level 5): moves after which more of its pieces (apart from pawns and king) stand undefended than before.</li>
<li><b>Look after the pawns</b> (level 7): moves that create new doubled or isolated pawns; this does not apply to passed pawns.</li>
<li><b>Keep the king in the corner</b> and <b>the center free</b> (level 6): while queens are on the board, the king only moves to castle, and no piece goes right in front of its own d- or e-pawn on its starting square (e.g. Bd3 in front of d2). The <b>queen</b> only moves after the knights and bishops.</li>
<li><b>Bad bishop</b> (level 9): pawn moves onto the color of its only bishop.</li>
<li><b>Knights against bishops</b> (level 9): pawn breaks that open the position.</li>
<li><b>Rule of the square</b> (level 10): in a pawn endgame, moves after which its king can no longer catch your passed pawn.</li>
<li><b>No waiting when ahead</b> (level 7): with more material it does not take a move back while there is another reasonable one. With equal material it may wait.</li>
</ul></li>
<li><b>Pawn endgames</b> (level 10): run with the passed pawn your king can no longer catch; bring the king into the <b>square</b> of your passed pawn; take the <b>opposition</b>. If you have the wrong bishop, its king goes to the corner.</li>
<li><b>Rook endgames</b> (level 10): with the pawn on the 7th rank build the <b>bridge</b> (Lucena); as the defender hold the <b>3rd rank</b> and then check from behind (Philidor).</li>
<li><b>Opening</b> (level 6): castle early, occupy the center with a pawn (e4/d4), knights before bishops, each piece only once, then the second center pawn; after that double the rooks on the most open center file (d or e).</li>
<li><b>Passed pawns</b>: push them (level 2); in a rook endgame <b>cut off</b> your king from them (level 10); rook behind or king next to them (level 7); against the opponent’s passed pawns a rook in front (level 7) or a knight blockading directly in front (level 8).</li>
<li><b>Offer trades</b> (level 8): when at least 2 points ahead, it puts a piece opposite one of yours of the same value, the most valuable first.</li>
<li><b>Attack pawns in the endgame</b> if they are then attacked more often than defended, and – once developed – <b>grab pawns</b> (level 7).</li>
<li><b>Plans</b> (level 9, from Silman’s imbalances), in this order: <b>king attack</b> if your king is missing pawns and its queen is still there; knight to an <b>outpost</b> (4th–6th rank, defended by a pawn, no enemy pawn can chase it away; also over two or three moves); rook to the <b>open file</b> and then to the <b>7th rank</b>; <b>two weaknesses</b> (level 11): if the first weak pawn is well defended, it attacks a second one on the other wing; attack an <b>isolated</b> and then a <b>backward pawn</b> with one more piece; without queens push the <b>pawn majority</b>; open the position with the <b>bishop pair</b>; trade the <b>bad bishop</b>; with <b>bishop against knight</b> open the position when there are pawns on both wings. The plan is derived from the position every move; as long as the imbalance lasts, it sticks to it.</li>
<li><b>Prophylaxis</b> (level 11): it asks which plan you would have next (outpost, open file, 7th rank) and prevents it.</li>
<li><b>Improve the worst piece</b> (level 6): the piece with the fewest squares (the lowest mobility) moves to where it has at least 3 more.</li>
<li><b>King to the center</b> once the queens are traded (level 6).</li>
<li><b>Pawn move</b> (level 2), from level 7 preferably in the center (c–f). While queens are on the board, the pawns in front of its own king stay put from level 6.</li>
<li><b>Toward the center</b> (level 2) when no rule gives a move; on level 1 any move.</li>
</ol>

<h3>The verification – from level ${AB}</h3>
<p>From level ${AB} the rule’s move is only a suggestion. A search then calculates <b>all moves and replies up to ${TIEFE} plies deep</b>${tiefen('level')} and adds capture sequences until things are quiet. Up to level ${STELLUNG - 1} it only counts piece values and mate.</p>
<ul>
<li><b>The rule’s move passes</b> if no other move gains more material. Then it is played, with its usual reason.</li>
<li><b>It fails</b> if it loses material, gets mated or misses a win that another move brings. Then the rules are gone through again from the top, but only with the moves that pass. The move list shows “Veto” for these.</li>
<li><b>The reason gives the refutation</b>: which rule wanted which move, the line in which it fails, and what is played instead. So you also see when a rule does not apply. If only one move is left, the verification decided and not a rule; the reason says so.</li>
<li><b>When ahead in material it does not repeat a position</b> as long as another move keeps just as much. From level ${STELLUNG} this also holds when its position is merely better. Inside the verified lines, too, a position that already occurred counts as a draw: so it notices a perpetual check nearby, avoids it when better and looks for it when worse.</li>
<li><b>Too little material to mate</b> counts almost as a draw: without pawns of its own at most one extra minor piece (such as rook and knight against rook), two knights, or bishop and rook pawn with the wrong corner. So when ahead it holds on to its last pawn, and when behind it will give a piece for yours if needed.</li>
<li><b>From level ${STELLUNG} the position counts too</b> at the end of every line, in fractions of a pawn: king safety (pawns in front, open files, attackers), passed pawns, mobility of knights, bishops, rooks and queen, rooks on open files, bishop pair, outposts, pieces attacked by a pawn, doubled and isolated pawns, central pawns and an active king in the endgame. Pieces also count a little more there than on the rule sheet: knight and bishop about 4 pawns, the rook 6, the queen just under 12. The values are fitted to 330,000 positions from Lichess games that Stockfish evaluated. On level ${STELLUNG} the rule’s move may be up to ${nachsicht(STELLUNG)} pawns worse than the best move, on level ${OBEN} only ${nachsicht(OBEN)}. If it fails, the reason says in what way the position would be worse. This makes level ${OBEN} stronger, but it plays the first rule move less often.</li>
<li><b>Exceptions:</b> book moves may cost a pawn, otherwise there would be no gambits. Mate in one and the technique for mating with queen or rook are not verified again.</li>
</ul>

<h3>How deep it calculates</h3>
<ul>
<li>Up to level ${AB - 1} it has no search tree like Stockfish that looks at all moves; it has the rule list and only calculates certain move sequences. Quiet moves it checks <b>2 plies</b> ahead: its move and your reply.</li>
<li>From level 5 it calculates <b>capture sequences</b> until things are quiet (up to 6 captures), on levels 3 and 4 only on the capture square; levels 1 and 2 only see whether a piece is undefended.</li>
<li><b>Tactics</b> (from level 3): <b>3 plies</b> – its move, each of your replies, its best capture after that.</li>
<li><b>Your combinations</b> (from level 8): <b>4 plies</b> – its move, then the same tactics check from your side.</li>
<li><b>Mate</b>: it sees mate in 1, for itself and (from level 2) as your threat; it only sees mate in 2 through the verification (from level ${AB}, if that looks at least 3 plies deep).</li>
<li><b>Mate with K+Q/K+R</b>: a small search over <b>4 plies</b>.</li>
<li><b>Verification</b> (from level ${AB}): all moves up to <b>${TIEFE} plies</b> deep, then capture sequences without a fixed limit. In very complicated positions it stops a ply earlier so that you don’t wait long.</li>
</ul>

<h3>The ${OBEN} levels</h3>
<ul>
<li><b>Level 1 · First steps</b> (≈ ${E(1)}): mate in one and capture whenever possible, otherwise any move. No “What is threatened?”, no mate with K+Q, no passed pawns, no pawn moves, no move toward the center.</li>
<li><b>Level 2 · The basics</b> (≈ ${E(2)}): adds mate with K+Q, what is threatened? (undefended pieces only), push passed pawns, otherwise a pawn move, otherwise toward the center. Still captures whenever possible and does not yet develop its pieces deliberately.</li>
<li><b>Level 3 · Piece values</b> (≈ ${E(3)}): only captures without loss by piece values (captures and recaptures on the one square), sees checks and captures that win material. When ahead in material it avoids stalemate and repetitions. Does not yet check whether its own move hangs a piece.</li>
<li><b>Level 4 · Safe moves</b> (≈ ${E(4)}): like level 3, but it no longer hangs pieces.</li>
<li><b>Level 5 · The full capture rule</b> (≈ ${E(5)}): calculates capture sequences across the board until quiet and leaves no piece undefended.</li>
<li><b>Level 6 · Good squares for the pieces</b> (≈ ${E(6)}): opening principles, king safety, doubled rooks, king to the center in the endgame, improving the worst piece, forks.</li>
<li><b>Level 7 · Pawns</b> (≈ ${E(7)}): the pawn exception (only for its own captures), develop first and then grab pawns, protect and stop passed pawns, central pawns, no new doubled or isolated pawns, attack pawns in the endgame, skewers, pins, discovered attacks.</li>
<li><b>Level 8 · A few last tricks</b> (≈ ${E(8)}): checks your possible combinations before every move, trades by material balance and offers trades when ahead, blockades passed pawns with a knight, mate with K+R, overloading, deflection.</li>
<li><b>Level 9 · Principles and plans</b> (≈ ${E(9)}): all rules of levels 1–8 still apply. When a rule allows several moves, instead of “toward the center” the score from five principles decides: <b>play actively</b> (each extra square for knights, bishops, rooks, queen ×1), <b>control the center</b> (each attack on d4, e4, d5, e5 1, an own piece standing there +2; ×3), <b>rooks</b> on open (2) and half-open files (1) and on the 7th rank (2; ×4), <b>king safety</b> (castled +2, each missing pawn shield in front of the king −1 while the opponent’s queen is on the board; ×5), <b>pawn structure</b> (each doubled and isolated pawn −1; ×4), plus extra points for a <b>check</b> (+3) and a <b>mate threat</b> (+9). On top comes <b>keep the tension</b>: it avoids an even trade that gives up its bishop pair or lets you recapture with a piece that is still undeveloped (you would develop with tempo), unless it is ahead. The reason names the principle with the biggest share. From this level a search verifies every rule move, here its move and your reply. On top come plans from Silman’s imbalances, king attack, backward pawns, bad bishop and bishop against knight.</li>
<li><b>Level 10 · Endgame knowledge</b> (≈ ${E(10)}): rule of the square, opposition, rook endgames, wrong bishop, and what is left after a trade. The verification looks two moves and two replies ahead.</li>
<li><b>Level 11 · Openings and prevention</b> (about ${E(11)}): opening book, prophylaxis and two weaknesses. The verification looks three moves and three replies ahead.</li>
<li><b>Level 12 · Weighing the position</b> (about ${E(12)}): same rules and same depth, but the verification also counts the position.</li>
<li><b>Level 13 · Strictly verified</b> (about ${E(13)}): like level 12, but the rule’s move has to be almost as good as the best move.</li>
</ul>
<p><b>Play it on Lichess</b>: Rule-Bot has its own account there, <a href="https://lichess.org/@/Rule-Bot" target="_blank" rel="noopener">lichess.org/@/Rule-Bot</a>. In casual games you choose the level by typing its number in the chat; in rated games it always plays its fixed level. “why” in the chat explains its last move. It is only online while the bot program is running.</p>
<p>The numbers are estimated <b>Lichess rapid ratings</b>. In blitz they are about 230 points lower, and Chess.com or over-the-board ratings differ. They come from 600 games per level, without a clock, against the three Maia networks that play on Lichess as maia1, maia5 and maia9; their rapid ratings on December 25, 2026 were 1554, 1666 and 1753. The number is only reliable near these values, to about ± 50. For levels 1–3 and from level 11 it is a rough extrapolation; on Lichess level 11 started out clearly lower. In direct matches (200 to 400 games) level 7 scores 55% against 6, 8 scores 70% against 7, 9 scores 81% against 8, 10 scores 84% against 9 and 11 scores 78% against 10. Maia 1100–1900 in the opponent list is a newer network; its number is the rating of the humans it imitates, not its own strength.</p>

<h3>Learning aids</h3>
<ul>
<li><b>Rule sheet</b> (click to open): all rules that apply on the chosen level, in the order it goes through them; “6+” in front means the line applies in this form from level 6. The rule behind the bot’s last move lights up.</li>
<li><b>Move list</b>: the name of the rule for each Rule-Bot move with the reason below, and the rule check for your moves. That way you can also read up on earlier moves.</li>
<li><b>What would the bot play?</b> shows the rule move of the chosen level for your position as an arrow with the reason.</li>
<li><b>Rule check</b>: after your move ✓ if it matches the rule, and ? if the opponent can then win material or mate (with the square). Below that it shows what your move changed, e.g. “Bishop on c4 is now undefended”, “Your king has less pawn cover”, “Knight on the outpost d5” or “Doubled pawns on the c-file” (at most three, most important first: threats to win material, then the position). Normal opening pawn moves and doubled pawns that disappear with the expected recapture do not count. Against the Rule-Bot its own level applies; you can pick another one under “Level for your moves”. When playing Maia or Stockfish, the selected rule level is used.</li>
<li><b>Export</b>: a game against the Rule-Bot can be exported as PGN or PDF, with its reasons and the rule check for your moves if you like.</li>
<li><b>Repertoire</b> (for all opponents): “opponent plays my repertoire” – the opponent follows the prepared opponent moves from your repertoire files of your color (a random one if there are several) and only then plays on its own. “Only quiz my moves” – the opponent plays as usual. In both modes your moves get “Repertoire ✓” or “✗” with the repertoire move, as long as the position is in it.</li>
<li><b>Start position</b> (behind the sliders icon “More settings”): enter a FEN or save the position on the board under a name; saved positions appear in the “Start position” list (stored in the browser).</li>
</ul>
`;

export const SPIELEN_HILFE = {
  a: 'spielen',
  de: { t: 'Trainer: Spielen und Rule-Bot', h: de },
  en: { t: 'Trainer: Play and the Rule-Bot', h: en },
};
