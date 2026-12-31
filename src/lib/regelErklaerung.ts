// Vollständige Erklärung des Rule-Bots (Trainer › Spielen): Hilfe-Abschnitt „spielen“ und Fenster „Alle Stufen und Regeln“.
// Muss zu packages/regel-engine/src/engine.ts passen – bei Regeländerungen hier mitziehen.
import { BEREICHE, blattFuerStufe, PRUEF_STUFE, STUFEN_MIT_PRUEFUNG, stufe, type BereichId } from '../../packages/regel-engine/src/engine';
import { bereichName, bereichSatz, blattText, type Sprache } from '../../packages/regel-engine/src/texte';

/** Farbe je Bereich der Stufen: Regelblatt, Auswahl, Hilfe und PDFs */
export const BEREICH_FARBE: Record<BereichId, string> = { grund: '#1f6b49', taktik: '#2f62a0', stellung: '#7d4699', voraus: '#b0472b' };

const E = (nr: number) => stufe(nr).elo;
const OBEN = PRUEF_STUFE.nr;
/** ab hier zählt die Stellung nach dem Regelzug */
const AB = STUFEN_MIT_PRUEFUNG[0].nr;
/** ab hier rechnet er Züge voraus */
const VORAUS = STUFEN_MIT_PRUEFUNG.find((s) => s.pruefTiefe! > 1)!.nr;
const TIEFE = PRUEF_STUFE.pruefTiefe;
/** Erlaubter Rückstand des Regelzugs in Bauern: solange er nur zählt, und beim Vorausrechnen */
const nachsicht = (STUFEN_MIT_PRUEFUNG[0].nachsicht! / 100).toFixed(1);
const nachsichtVoraus = (PRUEF_STUFE.nachsicht / 100).toFixed(1);
/** Die zählbaren Punkte mit ihren Zahlen, wörtlich wie auf dem Regelblatt */
const punkteListe = (l: Sprache) => `<ul>${blattFuerStufe(VORAUS - 1).filter((z) => z.id.startsWith('pz')).map((z) => `<li>${blattText(z.id, VORAUS - 1, l).replace(/^[^:]+:/, '<b>$&</b>')} (${l === 'de' ? 'ab Stufe' : 'from level'} ${z.ab})</li>`).join('')}</ul>`;

const punkt = (id: BereichId) => `<span style="display:inline-block;width:.75em;height:.75em;border-radius:50%;background:${BEREICH_FARBE[id]};margin-right:.4em"></span>`;
const bereichListe = (l: Sprache) => `<ul style="list-style:none;padding-left:0">${BEREICHE.map((b) => `<li>${punkt(b.id)}<b>${l === 'de' ? 'Stufe' : 'Levels'} ${b.von}–${b.bis} · ${bereichName(b.id, l)}</b>: ${bereichSatz(b.id, l)}</li>`).join('')}</ul>`;
/** Beschreibungen der Stufen unter der Überschrift ihres Bereichs; die Zeilen beginnen mit der ersten Stufe, für die sie gelten */
const nachBereich = (zeilen: string, l: Sprache) => {
  const li = zeilen.trim().split('\n').map((h) => ({ h, nr: Number(/\d+/.exec(h)![0]) }));
  return BEREICHE.map((b) => `<div style="border-left:4px solid ${BEREICH_FARBE[b.id]};padding-left:12px;margin:12px 0"><p><b>${bereichName(b.id, l)}</b> (${l === 'de' ? 'Stufe' : 'levels'} ${b.von}–${b.bis})</p><ul>${li.filter((x) => x.nr >= b.von && x.nr <= b.bis).map((x) => x.h).join('')}</ul></div>`).join('');
};

const de = `
<p>Unter Trainer › <b>Spielen</b> spielst du gegen den <b>Rule-Bot</b> in ${OBEN} Stufen, gegen <b>Maia</b> (spielt wie Menschen der gewählten Wertung, 1100–1900; mit „weniger Ausrutscher“ kommen seltene Züge kaum noch vor, dann spielt Maia etwas stärker) oder gegen <b>Stockfish</b> in acht Stufen. Der Rule-Bot beruht auf einem Schachblatt mit Faustregeln: Er zieht nicht „stark“, sondern <b>nachvollziehbar</b>. Ziel ist, dass du seine Regeln übernimmst und damit selbst besser spielst.</p>
<p><b>Regelblatt zum Ausdrucken (PDF)</b>, um die Stufen selbst nachzuspielen: <a href="rulesheets/Regelblatt-Einstieg.pdf" download>Einstieg, Stufe 1–4</a> (eine Seite) · <a href="rulesheets/Regelblatt-alle-Stufen.pdf" download>alle ${OBEN} Stufen</a> (drei Seiten)</p>

<h3>Vier Bereiche</h3>
${bereichListe('de')}

<h3>Wie der Rule-Bot entscheidet</h3>
<ul>
<li>Er geht die Regeln seiner Stufe <b>von oben nach unten</b> durch und spielt den ersten Zug, den eine Regel vorgibt.</li>
<li>Er rechnet <b>gezielt</b> voraus, aber ohne vollen Suchbaum: Ruhige Züge prüft er nur bis zu deiner nächsten Antwort. Bei Schlägen rechnet er Schlagfolgen bis zur Ruhe, bei Taktiken seinen Folgezug, ab Stufe 7 auch deine möglichen Kombinationen (Einzelheiten unten bei „Wie tief er rechnet“). Ab Stufe ${AB} muss der Regelzug dazu nach Punkten für die Stellung gut genug sein, und erst ab Stufe ${VORAUS} rechnet er alle Züge voraus.</li>
<li>Finden mehrere Züge die Regel gleich gut, entscheidet <b>„Zur Mitte“</b> (der Zug, der eine Figur am weitesten vom Rand zur Mitte bringt) und danach der Zufall; auf Stufe 1 nur der Zufall. Mit „Zufall bei Gleichstand“ aus spielt er in derselben Stellung immer denselben Zug. Die anderen Züge, die die Regel ebenso zuließ, nennt er in der Begründung. Im Test spielt er mit „Zur Mitte“ stärker als mit reinem Zufall (Stufe 5 etwa +50, Stufe 6 +25 Elo).</li>
<li>Höhere Stufen enthalten alle Regeln der niedrigeren – mit zwei Ausnahmen: „Gefahr erkennen“ übernimmt ab Stufe ${VORAUS + 1} die Vorausschau, und „Wenn du schlagen kannst, tu es“ gilt nur auf Stufe 1 und 2. Ab Stufe 3 tritt die Schlagregel nach Figurenwerten an ihre Stelle (siehe unten).</li>
</ul>

<h3>Figurenwerte – ab Stufe 3</h3>
<p>Bauer 1, Läufer 3, Springer 3, Turm 5, Dame 9. Die Werte zählen beim Schlagen und bei Drohungen <b>ab Stufe 3</b>; die Stufen unterscheiden sich darin, <b>wie genau</b> gerechnet wird:</p>
<ul>
<li><b>Stufe 1 und 2 – noch ohne Werte:</b> Wenn er schlagen kann, schlägt er (auch die Dame einen gedeckten Bauern). Als bedroht gilt nur eine eigene Figur, die ungedeckt angegriffen ist; jede Figur zählt dabei gleich.</li>
<li><b>Stufe 3 – Schlagfeld durchzählen:</b> Er schlägt nur ohne Verlust und zählt dafür Schlagen und Wiederschlagen auf dem einen Feld. Ob sein eigener Zug eine Figur einstellt, prüft er noch nicht.</li>
<li><b>Stufe 4 – sicher ziehen:</b> wie Stufe 3, dazu macht er keinen Zug mehr, nach dem er mit Verlust geschlagen werden kann.</li>
<li><b>Ab Stufe 5 – Schlagfolgen bis zur Ruhe</b> (Idee aus Alan Turings „Turochamp“): Nach jedem Schlag prüft er alle Antworten, die wieder schlagen, auch auf anderen Feldern, und so weiter, bis keine Seite mehr gewinnbringend schlagen kann (höchstens 6 Schläge). Jede Seite darf jederzeit aufhören – außer sie steht im Schach: Dann muss sie erst das Schach abwehren (wichtig bei Abzugsschach). So sieht er z. B., dass ein zweimal angegriffener und nur einmal gedeckter Springer verloren geht oder dass ein Wiederschlagen eine andere Figur freigibt.</li>
<li><b>Ab Stufe 6 – Bauern-Ausnahme:</b> Solange Springer oder Läufer noch zu Hause stehen, schlägt er Bauern auf den Linien a, b, g und h nur, wenn sie eine Figur angreifen oder Freibauern sind; ein eigener Bauer von den Linien c–f darf sie immer schlagen. Sind alle entwickelt, nimmt er jeden Bauern, der ohne Verlust geht. Was <i>du</i> schlagen kannst, zählt dagegen immer, auch ein Randbauer.</li>
<li><b>Ab Stufe 7 – Materialstand:</b> Liegt er hinten, tauscht er nicht (er schlägt nur mit Gewinn); liegt er vorn, nimmt er gleichwertige Tausche gern an.</li>
</ul>

<h3>Reihenfolge der Regeln</h3>
<p>In Klammern steht die Stufe, ab der eine Regel gilt.</p>
<ol>
<li><b>Vorn kein Remis</b> (Stufe 3): Liegt er im Material vorn, setzt er nicht patt und wiederholt keine Stellung.</li>
<li><b>Matt in einem Zug</b> (Stufe 1).</li>
<li><b>Eröffnung kennen</b> (Stufe 10): Steht die Stellung in der Lichess-Liste benannter Eröffnungen, spielt er einen Zug daraus. Mit „Zufall bei Gleichstand“ lost er: Je mehr benannte Linien durch einen Zug gehen, desto öfter kommt er dran. Als ersten Zug spielt er meist e4, oft d4, manchmal c4 oder Sf3. Ohne Zufall nimmt er den Zug mit den meisten Linien.</li>
<li><b>Matt mit König und Dame</b> (Stufe 2) bzw. <b>König und Turm</b> (Stufe 7), wenn der Gegner nur noch den König hat: den Kasten des Königs verkleinern, sonst den eigenen König heranführen, nie patt.</li>
<li><b>Gefahr erkennen</b> (Stufe 10): Vor jedem Zug, auch beim Schlagen, sieht er alle deine Antworten an, auch ruhige. Gewinnst du danach gegen jede Verteidigung mindestens 2 Punkte oder setzt du matt, sucht er einen anderen Zug, solange es einen gibt. Ab Stufe ${VORAUS + 1} sieht das die Vorausschau selbst und nennt die ganze Zugfolge.</li>
<li><b>Was droht der Gegner?</b> (Stufe 2): droht Matt oder ist eine Figur bedroht, wird der Zug gewählt, der am wenigsten verliert: wegziehen, decken, den Angreifer schlagen oder die Drohung anders abwehren, etwa den Angriff verstellen oder Schach geben. Unter gleich guten Zügen deckt er ab Stufe 3 mit der billigsten Figur, ab Stufe 6 bevorzugt mit einem Entwicklungszug. Ist ein Abwehrzug zugleich eine Taktik (Abwehr mit Gewinn), nimmt er ab Stufe 3 diesen. Ab Stufe 7 zählt als Drohung auch ein Abzugsschach, nach dem du eine Figur gewinnst.</li>
<li><b>Schlagen</b> (Stufe 1–2 immer, ab Stufe 3 nur ohne Verlust nach Figurenwerten) und <b>Taktiken</b>: Schach oder Schlag mit Folgegewinn (Stufe 3), Gabel (Stufe 6), Spieß, Fesselung, Abzug (Stufe 6), Überlastung, Hinlenkung (Stufe 7). Der Schlag mit dem größten Gewinn kommt zuerst, bei gleichem Gewinn der auf die wertvollere Figur. Eine Taktik muss gegen jede Antwort mindestens 2 Punkte gewinnen (ab Stufe 7 reicht 1 Punkt, also ein Bauer), auch wenn du zurückschlägst, und mehr bringen als der beste einfache Schlagzug; von mehreren nimmt er die mit dem größten Gewinn. Gleiche Tausche lässt er manchmal aus: <b>Spannung halten</b> (Stufe 8).</li>
<li><b>Umwandeln</b> (Stufe 3), sobald es ohne Verlust geht.</li>
<li><b>Nichts einstellen</b> (Stufe 4): Alle weiteren Regeln wählen nur noch Züge, nach denen der Gegner nichts gewinnen und nicht matt setzen kann.</li>
<li><b>Züge aussortieren</b>, solange andere übrig bleiben, in dieser Reihenfolge:
<ul>
<li><b>Gegner-Kombination prüfen</b> (Stufe 7): Züge, nach denen du eine Kombination spielen kannst, die er selbst kennt (Schach und Schlag, Gabel, Spieß, Fesselung, Abzug, Überlastung, Hinlenkung).</li>
<li><b>Keine Figur ungedeckt lassen</b> (Stufe 5): Züge, nach denen mehr eigene Figuren (außer Bauern und König) ungedeckt stehen als vorher.</li>
<li><b>König in der Ecke lassen</b> und <b>die Mitte frei halten</b> (Stufe 6): Solange Damen auf dem Brett sind, zieht der König nur zur Rochade, und keine Figur stellt sich direkt vor einen eigenen d- oder e-Bauern auf dem Ausgangsfeld (z. B. Ld3 vor d2). Die <b>Dame</b> zieht erst nach Springern und Läufern.</li>
<li><b>Quadratregel</b> (Stufe 9): im Bauernendspiel Züge, nach denen sein König deinen Freibauern nicht mehr einholt.</li>
<li><b>Im Vorteil nicht abwarten</b> (Stufe 6): Hat er mehr Material, nimmt er keinen Zug zurück, solange es einen anderen vernünftigen gibt. Bei gleichem Material darf er abwarten.</li>
</ul></li>
<li><b>Bauernendspiele</b> (Stufe 9): den Freibauern laufen lassen, den dein König nicht mehr einholt; den König ins <b>Quadrat</b> deines Freibauern stellen; die <b>Opposition</b> nehmen.</li>
<li><b>Eröffnung</b> (Stufe 6): früh rochieren, die Mitte mit einem Bauern besetzen (e4/d4), Springer vor Läufer, jede Figur nur einmal, dann den zweiten Mittelbauern; danach die Türme auf der freiesten Mittellinie (d oder e) doppeln.</li>
<li><b>Freibauern</b>: vorziehen (Stufe 2); Turm dahinter oder König daneben (Stufe 6); gegen gegnerische Freibauern einen Turm davor (Stufe 6) oder einen Springer als Blockade direkt davor (Stufe 7).</li>
<li><b>Tausch anbieten</b> (Stufe 7): Liegt er mindestens 2 Punkte vorn, stellt er eine Figur einer gleichwertigen von dir gegenüber, die wertvollste zuerst.</li>
<li><b>Bauern im Endspiel angreifen</b>, wenn sie danach öfter angegriffen als gedeckt sind, und – wenn entwickelt – <b>Bauern holen</b> (Stufe 6).</li>
<li><b>Pläne</b> (Stufe 8, nach Silmans Ungleichgewichten), in dieser Reihenfolge: Springer auf einen <b>Vorposten</b> (4.–6. Reihe, von einem Bauern gedeckt, kein gegnerischer Bauer kann ihn vertreiben; auch über zwei, drei Züge); Turm auf die <b>offene Linie</b> und danach auf die <b>7. Reihe</b>; einen <b>isolierten</b> und danach einen <b>rückständigen Bauern</b> mit einer weiteren Figur angreifen; ohne Damen die <b>Bauernmehrheit</b> vorziehen; mit dem <b>Läuferpaar</b> die Stellung öffnen. Der Plan wird jeden Zug neu aus der Stellung abgeleitet; solange das Ungleichgewicht besteht, bleibt er dabei.</li>
<li><b>Prophylaxe</b> (Stufe 10): Er fragt sich, welchen Plan du als Nächstes hättest (Vorposten, offene Linie, 7. Reihe), und verhindert ihn.</li>
<li><b>Schlechteste Figur verbessern</b> (Stufe 6): Die Figur mit den wenigsten Feldern (der geringsten Beweglichkeit) zieht dorthin, wo sie mindestens 3 Felder mehr hat.</li>
<li><b>König zur Mitte</b>, sobald die Damen getauscht sind (Stufe 6).</li>
<li><b>Bauernzug</b> (Stufe 2), ab Stufe 6 bevorzugt in der Mitte (c–f). Solange Damen da sind, bleiben die Bauern vor dem eigenen König ab Stufe 6 stehen.</li>
<li><b>Zur Mitte</b> (Stufe 2), wenn keine Regel einen Zug vorgibt; auf Stufe 1 irgendein Zug.</li>
</ol>

<h3>Punkte für die Stellung – ab Stufe ${AB}</h3>
<p>Ab Stufe ${AB} ist der Regelzug nur ein Vorschlag. Er zählt nach jedem möglichen Zug, wer besser steht: die Figurenwerte und dazu Punkte für die Stellung, in Bruchteilen eines Bauern, seine minus deine. Schlagfolgen spielt er dafür zu Ende. Ist der Regelzug um mehr als ${nachsicht.replace('.', ',')} Bauern schlechter als der beste Zug (ab Stufe ${VORAUS}: ${nachsichtVoraus.replace('.', ',')}), fällt er durch. Dann gehen die Regeln noch einmal von oben durch, aber nur mit den Zügen, die bestehen. In der Zugliste steht dabei „Veto“. Züge, nach denen du sofort matt setzen könntest oder die „Gefahr erkennen“ aussortiert hat, stehen nie zur Wahl, auch wenn sie mehr Punkte hätten.</p>
<p><b>Diese Punkte kannst du auf Stufe ${AB} bis ${VORAUS - 1} am Brett nachzählen:</b></p>
${punkteListe('de')}
<ul>
<li><b>Ab Stufe ${VORAUS} zählt er genauer:</b> dieselben Ideen, aber mit vielen kleinen, nach Lage abgestuften Zahlen. Dazu kommen verbundene, doppelte, isolierte und rückständige Bauern, Bauern vor dem König, Drohungen durch den nächsten Bauernzug, Raum in der Mitte, ein aktiver König im Endspiel und ungleichfarbige Läufer. Von Hand zählt das niemand nach. Im Test verlor er mit den einfachen Punkten dort aber die meisten Partien.</li>
<li><b>Woher die Punkte kommen:</b> Die Ideen stammen zum Teil aus Stockfish 11, der letzten Fassung vor den neuronalen Netzen. Die Zahlen sind an Stellungen aus Lichess-Partien angepasst, die Stockfish bewertet hat; die zählbaren sind danach gerundet.</li>
<li><b>Lässt eine Regel mehrere Züge zu</b>, entscheiden ab Stufe ${AB} auch diese Punkte statt „Zur Mitte“.</li>
<li><b>Die Begründung rechnet vor:</b> welche Regel welchen Zug wollte, um wie viel er schlechter ist und woraus sich das ergibt, zum Beispiel „Turm auf freier Linie +0,3, freie Felder −0,05“. Lässt eine Regel mehrere Züge zu, steht der Abstand zum nächstbesten dabei. Ab Stufe ${VORAUS} nennt sie statt der Rechnung nur die wichtigsten Gründe, etwa „Drohungen“. Verliert ein Zug Material, steht die Zugfolge dabei. Bleibt nur ein Zug übrig, haben die Punkte entschieden und nicht eine Regel; auch das steht da.</li>
<li><b>Ausnahmen:</b> Buchzüge dürfen einen Bauern kosten, sonst gäbe es keine Gambits. Matt in einem Zug und die Mattführung mit Dame oder Turm werden nicht noch einmal geprüft.</li>
</ul>

<h3>Züge voraus – die letzten drei Stufen</h3>
<p>Alle Regeln kennt er schon auf Stufe ${VORAUS - 1}. Danach kommt Vorausschau dazu, und die Punkte zählt er genauer: Auf Stufe ${VORAUS} rechnet er <b>einen Zug</b> voraus (seinen Zug und jede deiner Antworten), auf Stufe ${VORAUS + 1} <b>zwei</b> und auf Stufe ${OBEN} <b>drei</b>, also bis zu ${TIEFE} Halbzüge. Die Punkte zählt er dann am Ende jeder Zugfolge. Eine Stellung, die schon da war, zählt dabei als Remis: So sieht er ein nahes Dauerschach, meidet es, wenn er besser steht, und sucht es, wenn er schlechter steht.</p>

<h3>Wie tief er rechnet</h3>
<ul>
<li>Bis Stufe ${VORAUS - 1} hat er keinen Suchbaum wie Stockfish, der alle Züge anschaut, sondern die Regelliste und rechnet nur bestimmte Zugfolgen durch. Ruhige Züge prüft er <b>2 Halbzüge</b> weit: seinen Zug und deine Antwort.</li>
<li><b>Schlagfolgen</b> rechnet er ab Stufe 5 bis zur Ruhe durch (bis zu 6 Schläge), auf Stufe 3 und 4 nur auf dem Schlagfeld; Stufe 1 und 2 sehen nur, ob eine Figur ungedeckt ist.</li>
<li><b>Taktiken</b> (ab Stufe 3): <b>3 Halbzüge</b> – sein Zug, jede deiner Antworten, sein bester Schlag danach. Dann spielt er die Schlagfolge zu Ende, damit dein Zurückschlagen mitzählt.</li>
<li><b>Deine Kombinationen</b> (ab Stufe 7): <b>4 Halbzüge</b> – sein Zug, dann dieselbe Taktikprüfung aus deiner Sicht.</li>
<li><b>Gefahr erkennen</b> (Stufe 10 und 11): sein Zug, jeder deiner Züge, jede seiner Antworten, danach Schlagfolgen.</li>
<li><b>Matt</b>: Er sieht Matt in 1, für sich und (ab Stufe 2) als Drohung von dir; ab Stufe 10 auch dein Matt in 2. Sein eigenes Matt in 2 sieht er erst durch die Vorausschau (ab Stufe ${VORAUS + 1}).</li>
<li><b>Matt mit K+D/K+T</b>: eine kleine Suche über <b>4 Halbzüge</b>.</li>
<li><b>Vorausschau</b> (ab Stufe ${VORAUS}): alle Züge bis zu <b>${TIEFE} Halbzüge</b> tief, danach Schlagfolgen ohne feste Grenze. In sehr verwickelten Stellungen hört er einen Halbzug früher auf, damit du nicht lange wartest.</li>
</ul>

<h3>Die ${OBEN} Stufen</h3>
${nachBereich(`
<li><b>Stufe 1 · Erste Schritte</b> (≈ ${E(1)}): Matt in 1 und schlagen, wann immer es geht, sonst irgendein Zug. Kein „Was droht?“, kein Matt mit K+D, kein Freibauer, kein Bauernzug, kein Zug zur Mitte.</li>
<li><b>Stufe 2 · Die Grundlagen</b> (≈ ${E(2)}): dazu Matt mit K+D, Was droht? (nur ungedeckte Figuren), Freibauer vor, sonst Bauernzug, sonst zur Mitte. Schlägt weiter, wann immer es geht, und entwickelt seine Figuren noch nicht gezielt.</li>
<li><b>Stufe 3 · Figurenwerte</b> (≈ ${E(3)}): schlägt nur noch ohne Verlust nach Figurenwerten (Schlagen und Wiederschlagen auf dem einen Feld), sieht Schachs und Schläge mit Folgegewinn. Vorn im Material vermeidet er Patt und Wiederholungen. Prüft noch nicht, ob sein eigener Zug eine Figur einstellt.</li>
<li><b>Stufe 4 · Sicher ziehen</b> (≈ ${E(4)}): wie Stufe 3, dazu stellt er nichts mehr ein.</li>
<li><b>Stufe 5 · Ausführliche Schlagregel</b> (≈ ${E(5)}): rechnet Schlagfolgen über das ganze Brett bis zur Ruhe und lässt keine Figur ungedeckt.</li>
<li><b>Stufe 6 · Gute Orte und Bauern</b> (≈ ${E(6)}): Eröffnungsprinzipien, König sicher, Türme doppeln, König im Endspiel zur Mitte, schlechteste Figur verbessern, Gabel, Spieß, Fesselung, Abzug. Dazu Bauern: erst entwickeln, dann Bauern holen, Freibauern schützen und abwehren, Mittelbauern, Bauern im Endspiel angreifen.</li>
<li><b>Stufe 7 · Ein paar letzte Kniffe</b> (≈ ${E(7)}): prüft vor jedem Zug deine möglichen Kombinationen, tauscht nach Materialstand und bietet vorn Tausch an, blockiert Freibauern mit dem Springer, Matt mit K+T, Überlastung, Hinlenkung.</li>
<li><b>Stufe 8 · Aktive Figuren und Pläne</b> (≈ ${E(8)}): Pläne nach Silmans Ungleichgewichten und <b>Spannung halten</b>: Einen gleichen Tausch geht er nicht ein, wenn er dabei sein Läuferpaar hergibt oder du mit einer noch unentwickelten Figur zurückschlägst, außer er liegt vorn. Dazu die ersten Punkte für die Stellung: freie Felder, Türme auf freien Linien, Figuren abseits, Mittelbauern.</li>
<li><b>Stufe 9 · Sicherer König und Endspiele</b> (≈ ${E(9)}): Quadratregel und Opposition in Bauernendspielen. Punkte auch für angreifbare Figuren, offene Könige, Figuren nah am gegnerischen König, sichere Schachs, Läuferpaar und Vorposten.</li>
<li><b>Stufe 10 · Drohungen und Freibauern</b> (≈ ${E(10)}): Eröffnungsbuch, Prophylaxe und <b>Gefahr erkennen</b>. Punkte auch für Freibauern und das Abtauschen, wenn er vorn liegt. Ab hier kennt er alle Regeln.</li>
<li><b>Stufe 11, 12 und 13 · Einen, zwei und drei Züge voraus</b> (etwa ${E(11)}, ${E(12)} und ${E(13)}): dieselben Regeln, dazu die Vorausschau.</li>
`, 'de')}
<p><b>Auf Lichess gegen ihn spielen</b>: Der Rule-Bot hat dort ein eigenes Konto, <a href="https://lichess.org/@/Rule-Bot" target="_blank" rel="noopener">lichess.org/@/Rule-Bot</a>. In ungewerteten Partien wählst du die Stufe, indem du ihre Zahl in den Chat schreibst; gewertet spielt er immer auf seiner festen Stufe. „warum“ im Chat erklärt seinen letzten Zug. Er ist nur online, wenn das Bot-Programm gerade läuft.</p>
<p>Die Zahlen sind geschätzte <b>Lichess-Ratings im Schnellschach</b>. Im Blitz liegen sie rund 230 Punkte niedriger, auf Chess.com und als DWZ gelten andere Zahlen. Gemessen ist in 1.840 Partien ohne Uhr gegen elf Bots und Bot-Fassungen von Lichess mit offenem Code; deren Ratings im Schnellschach lagen am 26.12.2026 zwischen 1087 und 1841. In diesem Bereich ist die Zahl auf etwa ± 75 genau. Stufe 8 bis 10 sind seit dem 27.12. aus Partien gegen ihre alten Fassungen umgerechnet. Für Stufe 1–3 und 13 ist sie grob hochgerechnet. Im direkten Vergleich mit der Stufe darunter holen Stufe 2 und 5 bis 10 jeweils 60 bis 72 % der Punkte, Stufe 3, 4 und 11 bis 13 83 bis 94 %. Maia 1100–1900 in der Auswahl „Gegner“ ist ein neueres Netz; die Zahl dort nennt die Wertung der Menschen, die es nachahmt, nicht seine eigene Stärke.</p>

<h3>Lernhilfen</h3>
<ul>
<li><b>Regelblatt</b> (aufklappen): alle Regeln, die auf der gewählten Stufe gelten, in der Reihenfolge, in der er sie durchgeht; „ab 6“ davor heißt, dass die Zeile in dieser Fassung ab Stufe 6 gilt, die Farbe am Rand zeigt den Bereich. Die Regel des letzten Gegnerzugs leuchtet auf. Während der Partie blendet der Knopf „Regelblatt“ neben dem Brett es ein und aus.</li>
<li><b>Zugliste</b>: bei jedem Zug des Rule-Bots der Name der Regel und darunter die Begründung, bei deinen Zügen der Regel-Check. So kannst du auch frühere Züge nachlesen.</li>
<li><b>Was würde der Bot ziehen?</b> zeigt für deine Stellung den Regelzug der gewählten Stufe als Pfeil mit Begründung.</li>
<li><b>Regel-Check</b>: nach deinem Zug ✓, wenn er zur Regel passt, und ?, wenn der Gegner danach Material gewinnen oder matt setzen kann (mit Feld) und der Regelzug das vermieden hätte. Züge, die der Rule-Bot selbst spielen würde, bekommen nie ein ?, auch kein Bauernopfer aus dem Eröffnungsbuch; was sie kosten, steht dabei. Darunter steht, was sich durch deinen Zug geändert hat, z. B. „Läufer auf c4 ist jetzt ungedeckt“, „Dein König hat weniger Bauernschutz“, „Springer auf dem Vorposten d5“ oder „Doppelbauer auf der c-Linie“ (höchstens drei, das Wichtigste zuerst: Drohungen auf Material, dann die Stellung). Übliche Bauernzüge der Eröffnung und Doppelbauern, die beim Zurückschlagen gleich wieder verschwinden, zählen dabei nicht. Gegen den Rule-Bot gilt seine Stufe; unter „Stufe für deine Züge“ kannst du eine andere wählen. Beim Spiel gegen Maia oder Stockfish gilt die eingestellte Regel-Stufe.</li>
<li><b>Exportieren</b>: Eine Partie gegen den Rule-Bot gibt es als PGN oder PDF, auf Wunsch mit seinen Begründungen und dem Regel-Check zu deinen Zügen.</li>
<li><b>Repertoire</b> (für alle Gegner): „Gegner spielt mein Repertoire“ – der Gegner folgt den vorbereiteten Gegnerzügen aus deinen Repertoire-Dateien deiner Farbe (bei mehreren zufällig) und zieht erst danach selbst. „Nur meine Züge abfragen“ – der Gegner spielt wie gewohnt. In beiden Fällen steht bei deinen Zügen „Repertoire ✓“ oder „✗“ mit dem Zug aus dem Repertoire, solange die Stellung darin vorkommt.</li>
<li><b>Während der Partie</b>: Gegner und Stufe, die du im Menü ⚙︎ änderst, gelten erst ab der nächsten Partie. Die laufende Partie bleibt gespeichert, auch wenn du den Bereich wechselst oder die App schließt.</li>
<li><b>Startstellung</b> (im Menü ⚙︎ oben rechts): eine FEN eingeben oder die Stellung auf dem Brett unter einem Namen speichern; gespeicherte Stellungen stehen in der Auswahl „Startstellung“ (im Browser gespeichert).</li>
</ul>
`;

const en = `
<p>Under Trainer › <b>Play</b> you play against the <b>Rule-Bot</b> in ${OBEN} levels, against <b>Maia</b> (plays like humans of the chosen rating, 1100–1900; with “fewer slips” rare moves hardly ever appear, which makes Maia a little stronger) or against <b>Stockfish</b> in eight levels. The Rule-Bot is based on a chess sheet of rules of thumb: it does not play “strong” moves but <b>understandable</b> ones. The aim is that you adopt its rules and play better yourself.</p>
<p><b>Printable rule sheet (PDF)</b> for playing the levels yourself: <a href="rulesheets/Rule-sheet-beginners.pdf" download>beginners, levels 1–4</a> (one page) · <a href="rulesheets/Rule-sheet-all-levels.pdf" download>all ${OBEN} levels</a> (three pages)</p>

<h3>Four sections</h3>
${bereichListe('en')}

<h3>How the Rule-Bot decides</h3>
<ul>
<li>It goes through the rules of its level <b>from top to bottom</b> and plays the first move a rule gives.</li>
<li>It calculates ahead <b>selectively</b>, without a full search tree: quiet moves it only checks up to your next reply. For captures it calculates capture sequences until things are quiet, for tactics its own follow-up move, and from level 7 also your possible combinations (details below under “How deep it calculates”). From level ${AB} the rule’s move must also be good enough by points for the position, and only from level ${VORAUS} does it calculate all moves ahead.</li>
<li>If several moves are equally good under a rule, <b>“towards the centre”</b> decides (the move that brings a piece furthest from the edge towards the centre), and then chance; on level 1 only chance. With “Chance breaks ties” off, it always plays the same move in the same position. The reason lists the other moves the rule allowed as well. In testing, “towards the centre” plays stronger than pure chance (level 5 about +50, level 6 +25 Elo).</li>
<li>Higher levels include all the rules of the lower ones – with two exceptions: from level ${VORAUS + 1} looking ahead takes over “Spot the danger”, and “If you can capture, do it” only applies on levels 1 and 2. From level 3 the capture rule by piece values takes its place (see below).</li>
</ul>

<h3>Piece values – from level 3</h3>
<p>Pawn 1, bishop 3, knight 3, rook 5, queen 9. The values count for captures and threats <b>from level 3</b>; the levels differ in <b>how precisely</b> they are used:</p>
<ul>
<li><b>Levels 1 and 2 – no values yet:</b> if it can capture, it captures (even the queen takes a defended pawn). Only an own piece that is attacked and undefended counts as threatened; every piece counts the same.</li>
<li><b>Level 3 – count the capture square:</b> it only captures without losing material, counting captures and recaptures on that one square. It does not yet check whether its own move hangs a piece.</li>
<li><b>Level 4 – safe moves:</b> like level 3, and it no longer makes a move after which it can be captured with loss.</li>
<li><b>From level 5 – capture sequences until quiet</b> (an idea from Alan Turing’s “Turochamp”): after every capture it checks all replies that capture again, also on other squares, and so on, until neither side can capture with a gain (at most 6 captures). Each side may stop at any time – unless it is in check: then it first has to deal with the check (this matters for discovered checks). So the bot sees, for example, that a knight attacked twice and defended once is lost, or that a recapture leaves another piece hanging.</li>
<li><b>From level 6 – the pawn exception:</b> while a knight or bishop is still at home, it only captures pawns on the a, b, g and h files if they attack a piece or are passed; its own pawn from the c–f files may always take them. Once everything is developed, it takes any pawn it can win safely. What <i>you</i> can capture always counts, flank pawns included.</li>
<li><b>From level 7 – material balance:</b> when behind, it avoids trades (it only captures for a gain); when ahead, it happily accepts equal trades.</li>
</ul>

<h3>Order of the rules</h3>
<p>The level in brackets is the first one where a rule applies.</p>
<ol>
<li><b>No draw when ahead</b> (level 3): when it is ahead in material, it does not stalemate and does not repeat a position.</li>
<li><b>Mate in one</b> (level 1).</li>
<li><b>Know your opening</b> (level 10): if the position is in Lichess’s list of named openings, it plays a move from it. With “Chance breaks ties” it draws lots: the more named lines go through a move, the more often it is played. Its first move is mostly e4, often d4, sometimes c4 or Nf3. Without chance it takes the move with the most lines.</li>
<li><b>Mate with king and queen</b> (level 2) or <b>king and rook</b> (level 7) when the opponent has only the king left: shrink the king’s box, otherwise bring the own king closer, never stalemate.</li>
<li><b>Spot the danger</b> (level 10): before every move, captures included, it looks at all of your replies, quiet ones too. If one of them then wins at least 2 points against every defence or forces mate, it looks for another move as long as there is one. From level ${VORAUS + 1} looking ahead sees this by itself and shows the whole line.</li>
<li><b>What is the opponent threatening?</b> (level 2): if mate is threatened or a piece is attacked, it picks the move that loses the least: move away, defend, take the attacker or parry the threat in another way, such as blocking the attack or giving check. Among equally good moves it defends with the cheapest piece from level 3, from level 6 preferably with a developing move. If a defending move is also a tactic (defend and win), it plays that one from level 3. From level 7 a discovered check after which you win a piece also counts as a threat.</li>
<li><b>Capture</b> (levels 1–2 always, from level 3 only without loss by piece values) and <b>tactics</b>: check or capture that wins material (level 3), fork (level 6), skewer, pin, discovered attack (level 6), overloading, deflection (level 7). The capture with the biggest gain comes first; if the gain is equal, the one that takes the more valuable piece. A tactic must win at least 2 points against every reply (from level 7, 1 point, i.e. a pawn, is enough), even if you recapture, and gain more than the best plain capture; of several, it takes the one that gains the most. It sometimes skips even trades: <b>keep the tension</b> (level 8).</li>
<li><b>Promote</b> (level 3) as soon as it costs nothing.</li>
<li><b>Don’t hang anything</b> (level 4): all further rules only pick moves after which the opponent can neither win material nor mate.</li>
<li><b>Sort out moves</b> as long as others remain, in this order:
<ul>
<li><b>Check your combinations</b> (level 7): moves after which you could play a combination it knows itself (check and capture, fork, skewer, pin, discovered attack, overloading, deflection).</li>
<li><b>Leave no piece undefended</b> (level 5): moves after which more of its pieces (apart from pawns and king) stand undefended than before.</li>
<li><b>Keep the king in the corner</b> and <b>the centre free</b> (level 6): while queens are on the board, the king only moves to castle, and no piece goes right in front of its own d- or e-pawn on its starting square (e.g. Bd3 in front of d2). The <b>queen</b> only moves after the knights and bishops.</li>
<li><b>Rule of the square</b> (level 9): in a pawn endgame, moves after which its king can no longer catch your passed pawn.</li>
<li><b>No waiting when ahead</b> (level 6): with more material it does not take a move back while there is another reasonable one. With equal material it may wait.</li>
</ul></li>
<li><b>Pawn endgames</b> (level 9): run with the passed pawn your king can no longer catch; bring the king into the <b>square</b> of your passed pawn; take the <b>opposition</b>.</li>
<li><b>Opening</b> (level 6): castle early, occupy the centre with a pawn (e4/d4), knights before bishops, each piece only once, then the second centre pawn; after that double the rooks on the most open centre file (d or e).</li>
<li><b>Passed pawns</b>: push them (level 2); rook behind or king next to them (level 6); against the opponent’s passed pawns a rook in front (level 6) or a knight blockading directly in front (level 7).</li>
<li><b>Offer trades</b> (level 7): when at least 2 points ahead, it puts a piece opposite one of yours of the same value, the most valuable first.</li>
<li><b>Attack pawns in the endgame</b> if they are then attacked more often than defended, and – once developed – <b>grab pawns</b> (level 6).</li>
<li><b>Plans</b> (level 8, from Silman’s imbalances), in this order: knight to an <b>outpost</b> (4th–6th rank, defended by a pawn, no enemy pawn can chase it away; also over two or three moves); rook to the <b>open file</b> and then to the <b>7th rank</b>; attack an <b>isolated</b> and then a <b>backward pawn</b> with one more piece; without queens push the <b>pawn majority</b>; open the position with the <b>bishop pair</b>. The plan is derived from the position every move; as long as the imbalance lasts, it sticks to it.</li>
<li><b>Prophylaxis</b> (level 10): it asks which plan you would have next (outpost, open file, 7th rank) and prevents it.</li>
<li><b>Improve the worst piece</b> (level 6): the piece with the fewest squares (the lowest mobility) moves to where it has at least 3 more.</li>
<li><b>King to the centre</b> once the queens are traded (level 6).</li>
<li><b>Pawn move</b> (level 2), from level 6 preferably in the centre (c–f). While queens are on the board, the pawns in front of its own king stay put from level 6.</li>
<li><b>Towards the centre</b> (level 2) when no rule gives a move; on level 1 any move.</li>
</ol>

<h3>Points for the position – from level ${AB}</h3>
<p>From level ${AB} the rule’s move is only a suggestion. After every possible move it counts who stands better: the piece values plus points for the position, in fractions of a pawn, its own minus yours. Capture sequences are played to the end first. If the rule’s move is more than ${nachsicht} pawns worse than the best move (from level ${VORAUS}: ${nachsichtVoraus}), it fails. Then the rules are gone through again from the top, but only with the moves that pass. The move list shows “Veto” for these. Moves that would let you mate at once, or that “Spot the danger” has ruled out, are never candidates, even if they had more points.</p>
<p><b>On levels ${AB} to ${VORAUS - 1} you can count these points on the board yourself:</b></p>
${punkteListe('en')}
<ul>
<li><b>From level ${VORAUS} it counts more precisely:</b> the same ideas, but with many small numbers that depend on the situation. Added to them are connected, doubled, isolated and backward pawns, pawns in front of the king, threats by the next pawn move, space in the centre, an active king in the endgame and opposite-coloured bishops. Nobody counts that by hand. In tests, though, it lost most games there with the simple points.</li>
<li><b>Where the points come from:</b> some of the ideas are taken from Stockfish 11, the last version before neural networks. The numbers are fitted to positions from Lichess games that Stockfish evaluated; the countable ones were then rounded.</li>
<li><b>If a rule allows several moves</b>, from level ${AB} these points decide as well, instead of “towards the centre”.</li>
<li><b>The reason shows the count:</b> which rule wanted which move, how much worse it is and how that adds up, for example “rook on a free file +0.3, free squares −0.05”. If a rule allows several moves, it shows the gap to the next best one. From level ${VORAUS} it names only the main reasons instead of the count, such as “threats”. If a move loses material, the line is shown. If only one move is left, the points decided and not a rule; the reason says so.</li>
<li><b>Exceptions:</b> book moves may cost a pawn, otherwise there would be no gambits. Mate in one and the technique for mating with queen or rook are not checked again.</li>
</ul>

<h3>Moves ahead – the last three levels</h3>
<p>On level ${VORAUS - 1} it already knows all rules. After that looking ahead is added, and it counts the points more precisely: on level ${VORAUS} it calculates <b>one move</b> ahead (its move and each of your replies), on level ${VORAUS + 1} <b>two</b> and on level ${OBEN} <b>three</b>, up to ${TIEFE} plies. It then counts the points at the end of every line. A position that already occurred counts as a draw there: so it notices a perpetual check nearby, avoids it when better and looks for it when worse.</p>

<h3>How deep it calculates</h3>
<ul>
<li>Up to level ${VORAUS - 1} it has no search tree like Stockfish that looks at all moves; it has the rule list and only calculates certain move sequences. Quiet moves it checks <b>2 plies</b> ahead: its move and your reply.</li>
<li>From level 5 it calculates <b>capture sequences</b> until things are quiet (up to 6 captures), on levels 3 and 4 only on the capture square; levels 1 and 2 only see whether a piece is undefended.</li>
<li><b>Tactics</b> (from level 3): <b>3 plies</b> – its move, each of your replies, its best capture after that. Then it plays the capture sequence to the end, so that your recaptures count too.</li>
<li><b>Your combinations</b> (from level 7): <b>4 plies</b> – its move, then the same tactics check from your side.</li>
<li><b>Spot the danger</b> (levels 10 and 11): its move, each of your moves, each of its replies, then capture sequences.</li>
<li><b>Mate</b>: it sees mate in 1, for itself and (from level 2) as your threat, and from level 10 also your mate in 2; its own mate in 2 it only sees by looking ahead (from level ${VORAUS + 1}).</li>
<li><b>Mate with K+Q/K+R</b>: a small search over <b>4 plies</b>.</li>
<li><b>Looking ahead</b> (from level ${VORAUS}): all moves up to <b>${TIEFE} plies</b> deep, then capture sequences without a fixed limit. In very complicated positions it stops a ply earlier so that you don’t wait long.</li>
</ul>

<h3>The ${OBEN} levels</h3>
${nachBereich(`
<li><b>Level 1 · First steps</b> (≈ ${E(1)}): mate in one and capture whenever possible, otherwise any move. No “What is threatened?”, no mate with K+Q, no passed pawns, no pawn moves, no move towards the centre.</li>
<li><b>Level 2 · The basics</b> (≈ ${E(2)}): adds mate with K+Q, what is threatened? (undefended pieces only), push passed pawns, otherwise a pawn move, otherwise towards the centre. Still captures whenever possible and does not yet develop its pieces deliberately.</li>
<li><b>Level 3 · Piece values</b> (≈ ${E(3)}): only captures without loss by piece values (captures and recaptures on the one square), sees checks and captures that win material. When ahead in material it avoids stalemate and repetitions. Does not yet check whether its own move hangs a piece.</li>
<li><b>Level 4 · Safe moves</b> (≈ ${E(4)}): like level 3, but it no longer hangs pieces.</li>
<li><b>Level 5 · The full capture rule</b> (≈ ${E(5)}): calculates capture sequences across the board until quiet and leaves no piece undefended.</li>
<li><b>Level 6 · Good squares and pawns</b> (≈ ${E(6)}): opening principles, safe king, doubling rooks, king to the centre in the endgame, improving the worst piece, forks, skewers, pins, discovered attacks. Plus pawns: develop first and then grab pawns, protect and stop passed pawns, central pawns, attack pawns in the endgame.</li>
<li><b>Level 7 · A few last tricks</b> (≈ ${E(7)}): checks your possible combinations before every move, trades by material balance and offers trades when ahead, blockades passed pawns with a knight, mate with K+R, overloading, deflection.</li>
<li><b>Level 8 · Active pieces and plans</b> (≈ ${E(8)}): plans from Silman’s imbalances and <b>keep the tension</b>: it avoids an even trade that gives up its bishop pair or lets you recapture with a piece that is still undeveloped, unless it is ahead. Plus the first points for the position: free squares, rooks on free files, misplaced pieces, centre pawns.</li>
<li><b>Level 9 · Safe king and endgames</b> (≈ ${E(9)}): rule of the square and opposition in pawn endgames. Points also for vulnerable pieces, open kings, pieces close to the enemy king, safe checks, bishop pair and outposts.</li>
<li><b>Level 10 · Threats and passed pawns</b> (≈ ${E(10)}): opening book, prophylaxis and <b>spot the danger</b>. Points also for passed pawns and for trading when ahead. From here on it knows all rules.</li>
<li><b>Levels 11, 12 and 13 · One, two and three moves ahead</b> (about ${E(11)}, ${E(12)} and ${E(13)}): the same rules plus looking ahead.</li>
`, 'en')}
<p><b>Play it on Lichess</b>: Rule-Bot has its own account there, <a href="https://lichess.org/@/Rule-Bot" target="_blank" rel="noopener">lichess.org/@/Rule-Bot</a>. In casual games you choose the level by typing its number in the chat; in rated games it always plays its fixed level. “why” in the chat explains its last move. It is only online while the bot program is running.</p>
<p>The numbers are estimated <b>Lichess rapid ratings</b>. In blitz they are about 230 points lower, and Chess.com or over-the-board ratings differ. They come from 1,840 games without a clock against eleven open-source Lichess bots and bot versions; their rapid ratings on 26 December 2026 were between 1087 and 1841. Within this range the number is accurate to about ± 75. Levels 8 to 10 were converted on 27 December from games against their old versions. For levels 1–3 and 13 it is a rough extrapolation. Against the level below, level 2 and levels 5 to 10 each score 60 to 72% of the points, levels 3, 4 and 11 to 13 score 83 to 94%. Maia 1100–1900 in the opponent list is a newer network; its number is the rating of the humans it imitates, not its own strength.</p>

<h3>Learning aids</h3>
<ul>
<li><b>Rule sheet</b> (click to open): all rules that apply on the chosen level, in the order it goes through them; “6+” in front means the line applies in this form from level 6, and the colour at the edge shows the section. The rule behind the bot’s last move lights up. During a game, the “Rule sheet” button next to the board shows and hides it.</li>
<li><b>Move list</b>: the name of the rule for each Rule-Bot move with the reason below, and the rule check for your moves. That way you can also read up on earlier moves.</li>
<li><b>What would the bot play?</b> shows the rule move of the chosen level for your position as an arrow with the reason.</li>
<li><b>Rule check</b>: after your move ✓ if it matches the rule, and ? if the opponent can then win material or mate (with the square) and the rule’s move would have avoided that. Moves the Rule-Bot would play itself never get a ?, not even a pawn sacrifice from the opening book; what they cost is mentioned. Below that it shows what your move changed, e.g. “Bishop on c4 is now undefended”, “Your king has less pawn cover”, “Knight on the outpost d5” or “Doubled pawns on the c-file” (at most three, most important first: threats to win material, then the position). Normal opening pawn moves and doubled pawns that disappear with the expected recapture do not count. Against the Rule-Bot its own level applies; you can pick another one under “Level for your moves”. When playing Maia or Stockfish, the selected rule level is used.</li>
<li><b>Export</b>: a game against the Rule-Bot can be exported as PGN or PDF, with its reasons and the rule check for your moves if you like.</li>
<li><b>Repertoire</b> (for all opponents): “opponent plays my repertoire” – the opponent follows the prepared opponent moves from your repertoire files of your colour (a random one if there are several) and only then plays on its own. “Only quiz my moves” – the opponent plays as usual. In both modes your moves get “Repertoire ✓” or “✗” with the repertoire move, as long as the position is in it.</li>
<li><b>During the game</b>: an opponent or level you change in the menu ⚙︎ applies from the next game on. The current game is kept, even if you switch to another section or close the app.</li>
<li><b>Start position</b> (in the ⚙︎ menu at the top right): enter a FEN or save the position on the board under a name; saved positions appear in the “Start position” list (stored in the browser).</li>
</ul>
`;

export const SPIELEN_HILFE = {
  a: 'spielen',
  de: { t: 'Trainer: Spielen und Rule-Bot', h: de },
  en: { t: 'Trainer: Play and the Rule-Bot', h: en },
};
