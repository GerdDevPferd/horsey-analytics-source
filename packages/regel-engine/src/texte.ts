// Texte des Regel-Gegners (Deutsch/Englisch): Regelnamen, Begründungen, Regelblatt, Level.
// Schlüssel: fig.<rolle>, t.<taktik>, g.<merkmal>, n.<regel> (Name), r.<regel> (Begründung mit {Platzhaltern}), b.<zeile> (Regelblatt), l1–l6.
import type { Aenderung, BereichId, BlattTeil, Einwand, Entscheidung, Level, Posten } from './engine';
import { PUNKTE, type Punkt } from './zaehlen';
import { stufe } from './engine';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan, makeSanAndPlay } from 'chessops/san';
import { parseUci } from 'chessops/util';
export type Sprache = 'de' | 'en';
export const TEXTE: Record<Sprache, Record<string, string>> = {
  de: {
    "fig.pawn": "Bauer",
    "fig.knight": "Springer",
    "fig.bishop": "Läufer",
    "fig.rook": "Turm",
    "fig.queen": "Dame",
    "fig.king": "König",
    "t.schachSchlag": "Schach oder Schlag mit Folgegewinn",
    "t.gabel": "Gabel",
    "t.spiess": "Spieß",
    "t.fesselung": "Fesselung",
    "t.abzug": "Abzug",
    "t.ueberlastung": "Überlastung",
    "t.hinlenkung": "Hinlenkung",
    "t.kombi": "Kombination",
    "l1": "Die Grundlagen",
    "l2": "Ausführliche Schlagregel",
    "l3": "Gute Orte für die Figuren",
    "l4": "Bauern",
    "l5": "Ein paar letzte Kniffe",
    "l6": "Prinzipien",
    "l7": "Pläne",
    "l8": "Endspielwissen",
    "l9": "Eröffnungen und Vorbeugen",
    "s1": "Erste Schritte",
    "s3": "Figurenwerte",
    "s4": "Sicher ziehen",
    "s6": "Gute Orte und Bauern",
    "s8": "Aktive Figuren und Pläne",
    "s9": "Sicherer König und Endspiele",
    "s10": "Drohungen und Freibauern",
    "s.voraus1": "Einen Zug voraus",
    "s.voraus2": "Zwei Züge voraus",
    "s.voraus3": "Drei Züge voraus",
    "n.pruefung": "Prüfung",
    "r.pruefung": "Kein anderer Zug ist in der Prüfung so gut.",
    "r.pruefungMehrere": "{zahl} Züge bestehen die Prüfung; dieser verliert auf den ersten Blick am wenigsten.",
    "r.pruefungWdh": "Kein anderer Zug hält das Material ohne Wiederholung.",
    "e.verliert": "Regel „{regel}“ wollte {zug}, aber nach {linie} {punkte}. Deshalb {neu}:",
    "e.verliertRest": "Regel „{regel}“ wollte {zug}, aber nach {linie} {punkte}, mit {neu} nur {rest}. Deshalb {neu}:",
    "e.matt": "Regel „{regel}“ wollte {zug}, aber nach {linie} ist es matt. Deshalb {neu}:",
    "e.patt": "Regel „{regel}“ wollte {zug}, aber nach {linie} ist es patt. Deshalb {neu}:",
    "e.wiederholung": "Regel „{regel}“ wollte {zug}, aber diese Stellung gab es schon, und er steht zu gut für ein Remis. Deshalb {neu}:",
    "e.pendeln": "Regel „{regel}“ wollte {zug}, aber so standen seine Figuren vor Kurzem schon, und vorn im Material wartet er nicht ab. Deshalb {neu}:",
    "e.dauerschach": "Regel „{regel}“ wollte {zug}, aber nach {linie} wiederholt sich die Stellung, und er steht zu gut für ein Remis. Deshalb {neu}:",
    "e.rettet": "Regel „{regel}“ wollte {zug}, aber {linie} hält durch Wiederholung remis. Deshalb {neu}:",
    "e.verpasst": "Regel „{regel}“ wollte {zug}, aber {linie} bringt {punkte}. Deshalb {neu}:",
    "e.verpasstMatt": "Regel „{regel}“ wollte {zug}, aber {linie} setzt matt. Deshalb {neu}:",
    "e.stellung": "Regel „{regel}“ wollte {zug}, aber nach {linie} steht er um {bauern} Bauern schlechter als mit {neu}{gruende}. Deshalb {neu}:",
    "e.gruende": ", vor allem bei: {liste}",
    "k.verliert": "Nicht {zug} (Regel „{regel}“): verliert {punkte} nach {linie}",
    "k.matt": "Nicht {zug} (Regel „{regel}“): matt nach {linie}",
    "k.patt": "Nicht {zug} (Regel „{regel}“): patt nach {linie}",
    "k.wiederholung": "Nicht {zug} (Regel „{regel}“): Das wiederholt die Stellung, er steht aber zu gut für ein Remis.",
    "k.pendeln": "Nicht {zug} (Regel „{regel}“): So standen seine Figuren vor Kurzem schon, vorn im Material wartet er nicht ab.",
    "k.dauerschach": "Nicht {zug} (Regel „{regel}“): Der Gegner erzwingt Remis durch Wiederholung: {linie}",
    "k.rettet": "Nicht {zug} (Regel „{regel}“): Dieser Zug hält durch Wiederholung remis: {linie}",
    "k.verpasst": "Nicht {zug} (Regel „{regel}“): Dieser Zug bringt {punkte}: {linie}",
    "k.verpasstMatt": "Nicht {zug} (Regel „{regel}“): Dieser Zug setzt matt: {linie}",
    "k.stellung": "Nicht {zug} (Regel „{regel}“): {bauern} Bauern schlechter{gruende}.",
    "k.gruende": ", vor allem {liste}",
    "e.gefahr": "Regel „{regel}“ wollte {zug}, aber danach gewinnt {linie} gegen jede Antwort mindestens {punkte}. Deshalb {neu}:",
    "e.gefahrMatt": "Regel „{regel}“ wollte {zug}, aber danach erzwingt {linie} matt. Deshalb {neu}:",
    "e.rechnung": " (gerechnet: {liste})",
    "k.gefahr": "Nicht {zug} (Regel „{regel}“): Danach gewinnt {linie} mindestens {punkte}",
    "k.gefahrMatt": "Nicht {zug} (Regel „{regel}“): Danach erzwingt {linie} matt",
    "punktewahlRechnung": "Diese Regel erlaubte {aus} Züge; dieser zählt {bauern} Bauern mehr als {naechster} ({liste}).",
    "n.gefahr": "Gefahr erkennen",
    "r.gefahr": "Nach jedem anderen Zug gewinnt der Gegner sicher Material oder setzt matt.",
    "b.gefahr": "Gefahr erkennen: Vor jedem Zug, auch beim Schlagen, alle Antworten des Gegners ansehen, auch ruhige. Gewinnt er danach sicher mindestens 2 Punkte oder setzt er matt, einen anderen Zug suchen.",
    "b.pzFelder": "Freie Felder: {p} für jedes Feld, auf das eine Figur ziehen kann (ohne Bauern und König).",
    "b.pzTurmlinie": "Turm auf freier Linie: {p}, wenn auf seiner Linie kein eigener Bauer steht.",
    "b.pzMittelbauer": "Mittelbauer: {p} für den d- oder e-Bauern ab der 4. Reihe{d}.",
    "b.pzAngreifbar": "Angreifbare Figur: {p}, wenn eine billigere sie angreift oder sie angegriffen und ungedeckt ist. Ungedeckter Bauer: die Hälfte.",
    "b.pzAbseits": "Figur abseits: {p} für einen Springer am Rand oder einen Läufer auf der Grundreihe.",
    "b.pzLaeuferpaar": "Läuferpaar: {p}.",
    "b.pzVorposten": "Vorposten: {p} für Springer oder Läufer auf der 4. bis 6. Reihe, von einem Bauern gedeckt und von keinem mehr zu vertreiben.",
    "b.pzKoenigslinien": "Offener König: {p} für jede Linie ohne eigenen Bauern, auf der er steht oder die daneben liegt, und noch einmal auf c bis f{d}.",
    "b.pzKoenigsnaehe": "Nähe zum gegnerischen König: {p} für jede Figur, die höchstens 3 Felder entfernt ist{d}.",
    "b.pzSicheresSchach": "Sicheres Schach: {p}, wenn man Schach geben könnte, ohne dass die Figur geschlagen werden kann.",
    "b.pzFreibauer": "Freibauer: {p} für jede Reihe über der 4., dazu {p}, wenn er ab der 4. Reihe ein freies Feld vor sich hat, das nicht angegriffen ist.",
    "b.pzAbtausch": "Abtausch: Wer mindestens einen Bauern vorn liegt, bekommt {p} für jede Figur, die nicht mehr auf dem Brett ist (beide Farben, ohne Bauern).",
    "g.felder": "freie Felder",
    "g.turmlinie": "Turm auf freier Linie",
    "g.mittelbauer": "Mittelbauer",
    "g.angreifbar": "angreifbare Figuren",
    "g.abseits": "Figuren abseits",
    "g.koenigslinien": "offener König",
    "g.koenigsnaehe": "Nähe zum gegnerischen König",
    "g.sicheresSchach": "sicheres Schach",
    "g.freibauer": "Freibauer",
    "g.abtausch": "Abtausch",
    "g.material": "Figurenwerte",
    "nurDamen": ", solange Damen da sind",
    "g.figuren": "Wert der Figuren",
    "g.freibauern": "Freibauern",
    "g.koenig": "Königssicherheit",
    "g.koenigAktiv": "aktiver König",
    "g.springer": "Springer",
    "g.laeufer": "Läufer",
    "g.turm": "Türme",
    "g.dame": "Dame",
    "g.laeuferpaar": "Läuferpaar",
    "g.vorposten": "Vorposten",
    "g.angegriffen": "von Bauern angegriffene Figuren",
    "g.bauern": "Bauernstruktur",
    "g.zentrum": "Bauern im Zentrum",
    "g.drohungen": "Drohungen",
    "g.raum": "Raum",
    "g.vorsprung": "Vorsprung verwerten",
    "e.weg1": "geht 1 Punkt verloren",
    "e.weg": "gehen {n} Punkte verloren",
    "e.punkt1": "1 Punkt",
    "e.punkte": "{n} Punkte",
    "be.grund": "Grundregeln",
    "be.taktik": "Taktik und Strategie",
    "be.stellung": "Stellung bewerten",
    "be.voraus": "Vorausrechnen",
    "bz.grund": "Matt sehen, schlagen und nichts einstellen.",
    "bz.taktik": "Schlagfolgen, Kombinationen, Eröffnung und Bauern kommen dazu.",
    "bz.stellung": "Pläne kommen dazu, und jeder Regelzug muss nach Punkten gut genug sein.",
    "bz.voraus": "Dieselben Regeln, und jeder Zug wird einen bis drei Züge weit geprüft.",
    "bt.zuerst": "Zuerst",
    "bt.aussortieren": "Züge aussortieren, solange andere übrig bleiben",
    "bt.ruhig": "Dann: der erste passende Zug",
    "bt.gleichstand": "Lässt eine Regel mehrere Züge zu",
    "bt.pruefung": "Zum Schluss: die Prüfung",
    "bt.punkte": "Punkte für die Stellung (am wichtigsten sind die Figurenwerte)",
    "b.allgemein": "Regeln von oben nach unten durchgehen. Gespielt wird der erste Zug, den eine Regel vorgibt.",
    "b.allgemeinPruefung": "Regeln von oben nach unten durchgehen. Gespielt wird der erste Zug, den eine Regel vorgibt, wenn er die Prüfung ganz unten besteht.",
    "b.matt": "Matt in einem Zug spielen.",
    "b.mattDame": "Der Gegner hat nur noch den König: Matt mit König und Dame (Kasten verkleinern, König heranführen, nie patt).",
    "b.mattTurm": "Genauso das Matt mit König und Turm.",
    "b.drohtUngedeckt": "Was droht der Gegner? Eine ungedeckt angegriffene Figur decken, wegziehen, den Angriff verstellen oder den Angreifer schlagen. Matt verhindern.",
    "b.droht": "Was droht der Gegner? Droht Matt oder verliert man nach Figurenwerten Material: der Zug, der am wenigsten kostet. Gleich gut: mit der billigsten Figur, und Decken oder Verstellen vor Wegziehen und Schlagen.",
    "b.drohtAbzug": "Auch ein Abzugsschach, nach dem der Gegner etwas gewinnt, ist eine Drohung.",
    "b.schachSchlag": "Kombinationen: alle Schachs und Schlagzüge prüfen, ob einer gegen jede Antwort mindestens 2 Punkte gewinnt (Schlagfolgen zu Ende spielen) und mehr als einfaches Schlagen. Von mehreren die mit dem größten Gewinn.",
    "b.gabel": "Ebenso Gabeln.",
    "b.spiessFesselungAbzug": "Ebenso Spieß, Fesselung und Abzug.",
    "b.ueberlastungHinlenkung": "Ebenso Überlastung, Hinlenkung und jede andere Drohung.",
    "b.bauerKombi": "Kombinationen zählen schon ab 1 Punkt, also einem Bauern (eigene und die des Gegners).",
    "b.schlagen2a": "Schlagen, aber nur ohne Verlust nach Figurenwerten (Bauer 1, Läufer/Springer 3, Turm 5, Dame 9): Schlagen und Wiederschlagen auf dem Schlagfeld durchzählen. Von mehreren der Schlag mit dem größten Gewinn, dann der mit der wertvollsten Beute.",
    "b.schlagen2": "Schlagen, aber nur ohne Verlust nach Figurenwerten (Bauer 1, Läufer/Springer 3, Turm 5, Dame 9): Schlagfolgen auch auf anderen Feldern durchrechnen, bis keiner mehr mit Gewinn schlagen kann. Von mehreren der Schlag mit dem größten Gewinn, dann der mit der wertvollsten Beute.",
    "b.schlagenBauern": "Solange Springer oder Läufer zu Hause stehen: Bauern auf a, b, g, h nur schlagen, wenn sie eine Figur angreifen oder Freibauer sind. Ein eigener Bauer von c–f darf sie immer schlagen.",
    "b.umwandeln": "Bauern umwandeln, sobald es ohne Verlust geht.",
    "b.sicher": "Kein Zug, nach dem der Gegner Material gewinnt oder matt setzt. Geht das nicht, der Zug, der am wenigsten verliert.",
    "b.gegnerKombi": "Kein Zug, nach dem der Gegner eine Kombination spielen kann, die du selbst kennst.",
    "b.ungedeckt": "Kein Zug, nach dem mehr eigene Figuren ungedeckt stehen.",
    "b.koenig": "Solange Damen auf dem Brett sind, zieht der König nur zur Rochade.",
    "b.zentrumFrei": "Solange Damen auf dem Brett sind: keine Figur direkt vor den eigenen d- oder e-Bauern stellen, der noch auf dem Ausgangsfeld steht.",
    "b.dame": "Die Dame zieht erst, wenn Springer und Läufer draußen sind.",
    "b.quadrat": "Bauernendspiel: kein Zug, nach dem der König einen gegnerischen Freibauern nicht mehr einholt.",
    "b.pendeln": "Mit mehr Material nicht abwarten: keinen Zug zurücknehmen, solange es einen anderen vernünftigen gibt.",
    "b.bauernEndspiel": "Bauernendspiel: Quadratregel (eigenen Freibauern laufen lassen, gegnerischen einholen), dann Opposition.",
    "b.eroeffnung": "Eröffnung: rochieren (kurz vor lang), die Mitte mit einem Bauern besetzen, Springer vor Läufer, jede Figur einmal, zweiter Mittelbauer. Danach Türme auf der freiesten Mittellinie doppeln.",
    "b.freibauerVor": "Freibauer (keine gegnerischen Bauern davor, auch nicht daneben): vorziehen, den vordersten zuerst.",
    "b.freibauerBlockade": "Gegnerischen Freibauern mit einem Springer blockieren.",
    "b.freibauerAbwehr": "Gegen Freibauern: Turm davor.",
    "b.bauernHolen": "Alle Figuren entwickelt: Bauern holen.",
    "b.l6plaene": "Pläne nach Silman: Springer auf einen Vorposten, Turm auf die offene Linie, dann auf die 7. Reihe.",
    "b.schwacherBauer": "Isolierten Bauern angreifen.",
    "b.mehrheit": "Ohne Damen die Bauernmehrheit vorziehen, danach mit dem Läuferpaar die Stellung öffnen.",
    "b.figurVerbessern": "Der Figur mit den wenigsten Feldern mindestens 3 Felder mehr geben. Türme auf d und e und Figuren ohne guten Zug zählen nicht mit.",
    "b.koenigMitte": "Sind die Damen weg: König zur Mitte.",
    "b.bauerKoenig": "Für die nächsten Bauernzüge gilt: Solange Damen da sind, bleiben die Bauern vor dem König stehen.",
    "b.bauerMitte": "Bauernzug in der Mitte (c–f).",
    "b.bauer": "Irgendein anderer Bauernzug.",
    "b.mitte": "Sonst: die Figur, die am meisten vom Rand zur Mitte kommt.",
    "b.mitteTie": "Zug, der eine Figur am weitesten vom Rand zur Mitte bringt. Ist auch das gleich, entscheidet der Zufall.",
    "b.pruefungPunkte": "Taugt der Regelzug? Nach jedem möglichen Zug Schlagfolgen bis zur Ruhe durchrechnen und zählen, wer danach besser steht: Figurenwerte und dazu die Punkte unten. Ist der Regelzug um mehr als {nachsicht} Bauern schlechter als der beste, gehen die Regeln noch einmal von oben durch, nur mit Zügen, die bestehen.",
    "b.pruefungStellung": "Taugt der Regelzug? Alle Züge und Antworten bis zu {n} Halbzüge tief durchrechnen, danach Schlagfolgen bis zur Ruhe, und zählen, wer am Ende besser steht: Figurenwerte und dazu die Punkte unten. Ist der Regelzug um mehr als {nachsicht} Bauern schlechter als der beste, gehen die Regeln noch einmal von oben durch, nur mit Zügen, die bestehen. Wer besser steht, wiederholt keine Stellung.",
    "b.punkteTie": "Der Zug, nach dem er am besten steht (Punkte am Ende des Blatts).",
    "b.pkFiguren": "Figuren: viele freie Felder, Türme auf offenen Linien, Läuferpaar, Vorposten. Schlecht: am Rand, von Bauern angegriffen, Läufer hinter eigenen Bauern.",
    "b.pkKoenig": "Sicherer König: rochiert, Bauern davor, keine offene Linie, kein sicheres Schach für den Gegner. Umgekehrt: eigene Figuren nah am gegnerischen König.",
    "b.pkBauern": "Bauern: d- und e-Bauer weit vorn, verbunden und gedeckt, nicht doppelt, isoliert oder rückständig. Freibauern mit freiem Weg und dem eigenen König in der Nähe.",
    "b.pkDrohungen": "Drohungen und Raum: wertvollere oder schlecht gedeckte Figuren angreifen, auch mit dem nächsten Bauernzug. Sichere Felder hinter den eigenen Mittelbauern.",
    "b.pkEndspiel": "Endspiel: König in die Mitte. Wer vorn liegt, tauscht Figuren, aber keine Bauern; bei ungleichfarbigen Läufern zählt der Vorsprung weniger.",
    "b.zufall": "Sonst: irgendein Zug.",
    "n.einziger": "Einziger Zug",
    "n.matt": "Matt",
    "n.mattAbwehr": "Was droht? Matt verhindern",
    "n.angreiferSchlagen": "Was droht? Angreifer schlagen",
    "n.wegziehen": "Was droht? Wegziehen",
    "n.decken": "Was droht? Decken",
    "n.abwehren": "Was droht? Abwehren",
    "n.mattDame": "Matt mit König und Dame",
    "n.mattTurm": "Matt mit König und Turm",
    "n.koenigHeran": "König heranführen",
    "n.schlagen": "Schlagen",
    "n.abtausch": "Abtauschen, wenn vorn",
    "n.taktik": "Taktik",
    "n.notfall": "Kleinster Verlust",
    "n.rochade": "Eröffnung: früh rochieren",
    "n.mittelbauer": "Eröffnung: Mitte besetzen",
    "n.springer": "Eröffnung: Springer zuerst",
    "n.laeufer": "Eröffnung: Läufer",
    "n.tuermeDoppeln": "Türme doppeln",
    "n.koenigMitte": "König zur Mitte",
    "n.figurVerbessern": "Schlechteste Figur verbessern",
    "n.freibauerVor": "Freibauer vor",
    "n.freibauerTurm": "Turm hinter den Freibauern",
    "n.freibauerKoenig": "König begleitet den Freibauern",
    "n.freibauerAbwehrTurm": "Turm vor den gegnerischen Freibauern",
    "n.freibauerBlockade": "Freibauer blockieren",
    "n.bauernAngreifen": "Bauern angreifen",
    "n.bauerSchlagen": "Bauern holen",
    "n.bauerMitte": "Bauernzug in der Mitte",
    "n.bauer": "Bauernzug",
    "n.mitte": "Zur Mitte",
    "n.zufall": "Irgendein Zug",
    "n.buch": "Eröffnung kennen",
    "r.einziger": "Es gibt nur diesen einen legalen Zug.",
    "r.matt": "Matt in einem Zug: immer zuerst prüfen.",
    "r.mattAbwehr": "Der Gegner drohte Matt auf {feld}. Dieser Zug verhindert es.",
    "r.angreiferSchlagen": "{bedroht} auf {feld} war bedroht. Der Angreifer wird geschlagen.",
    "r.wegziehen": "{bedroht} auf {feld} war bedroht und zieht weg nach {nach}.",
    "r.angreiferSchlagenAbzug": "Der Gegner drohte ein Abzugsschach nach {feld} mit Materialgewinn. Der Angreifer wird geschlagen.",
    "r.abwehren.abzug": "Der Gegner drohte ein Abzugsschach nach {feld} mit Materialgewinn. {figur} {von}–{nach} verhindert es.",
    "r.abwehren.abzugWenigstens": "Der Gegner drohte ein Abzugsschach nach {feld} mit Materialgewinn. {figur} {von}–{nach} verliert dagegen am wenigsten.",
    "r.decken": "{bedroht} auf {feld} war bedroht. {figur} {von}–{nach} deckt.",
    "r.abwehren.verstellen": "{bedroht} auf {feld} war bedroht. {figur} {von}–{nach} verstellt den Angriff.",
    "r.abwehren.schach": "{bedroht} auf {feld} war bedroht. {figur} {von}–{nach} gibt Schach, und danach kann der Gegner nichts mehr gewinnen.",
    "r.abwehren.andere": "{bedroht} auf {feld} war bedroht. {figur} {von}–{nach} macht den Weg frei, und eine andere Figur deckt jetzt.",
    "r.abwehren.rochade": "{bedroht} auf {feld} war bedroht und verlässt mit der Rochade das Feld.",
    "r.abwehren.sonst": "{bedroht} auf {feld} war bedroht. Nach {figur} {von}–{nach} kann der Gegner nichts mehr gewinnen.",
    "r.abwehren.wenigstens": "{bedroht} auf {feld} war bedroht. {figur} {von}–{nach} verliert von allen Zügen am wenigsten.",
    "r.mattDame": "Nur noch der König: Die Dame macht seinen Kasten kleiner ({vorher} → {nachher} Felder), ohne Patt.",
    "r.mattDame.gleich": "Nur noch der König: Die Dame hält seinen Kasten klein ({nachher} Felder), ohne Patt.",
    "r.mattDame.groesser": "Nur noch der König: Sein Kasten wächst kurz ({vorher} → {nachher} Felder). Zwei Züge vorausgerechnet wird er so am engsten.",
    "r.mattTurm": "Nur noch der König: Der Turm macht seinen Kasten kleiner ({vorher} → {nachher} Felder), ohne Patt.",
    "r.mattTurm.gleich": "Nur noch der König: Der Turm hält seinen Kasten klein ({nachher} Felder), ohne Patt.",
    "r.mattTurm.groesser": "Nur noch der König: Sein Kasten wächst kurz ({vorher} → {nachher} Felder). Zwei Züge vorausgerechnet wird er so am engsten.",
    "r.koenigHeran": "Der eigene König kommt näher ({nach}) und hilft, den Kasten zu verkleinern.",
    "r.schlagen": "{figur} {von}–{nach} schlägt {opfer}; nach den Figurenwerten ohne Verlust.",
    "r.schlagen1": "Wenn du schlagen kannst, tu es: {figur} {von}–{nach} schlägt {opfer}.",
    "r.abtausch": "Vorn im Material, also tauschen: {figur} schlägt {opfer} auf {nach}.",
    "r.taktik": "{typ}: {figur} {von}–{nach} gewinnt gegen jede Antwort mindestens {punkte}.",
    "r.notfall": "Jeder Zug verliert etwas. Dieser verliert am wenigsten ({verlust}).",
    "r.notfallMatt": "Kein Zug verhindert das Matt.",
    "r.notfallGleich": "Nach jedem Zug kann der Gegner etwas gewinnen. Hier gleicht der eigene Gewinn das aus.",
    "r.rochade": "Früh rochieren: Der König kommt in die Ecke, der Turm zur Mitte.",
    "r.mittelbauer": "Die Mitte mit einem Bauern besetzen: {von}–{nach}.",
    "r.springer": "Springer vor Läufer, jede Figur einmal: {von}–{nach}.",
    "r.laeufer": "Läufer entwickeln, jede Figur einmal: {von}–{nach}.",
    "r.tuermeDoppeln": "Eröffnung fertig: Türme auf der freiesten Mittellinie ({linie}) doppeln.",
    "r.koenigMitte": "Die Damen sind weg, also darf der König zur Mitte ({nach}).",
    "r.figurVerbessern": "Nichts Bestimmtes zu tun: {figur} hatte von allen Figuren mit einem guten Zug die wenigsten Felder ({vorher}) und bekommt auf {nach} {nachher}.",
    "r.umwandeln": "Der Bauer wandelt auf {nach} in eine Dame um.",
    "r.freibauerVor": "Freie Bahn: Der Freibauer zieht vor ({nach}).",
    "r.freibauerTurm": "Der Turm stellt sich hinter den Freibauern auf {bauer}.",
    "r.freibauerKoenig": "Der König begleitet den Freibauern auf {bauer}.",
    "r.freibauerAbwehrTurm": "Gegen den Freibauern auf {bauer} kommt ein Turm vor ihn.",
    "r.freibauerBlockade": "Der Springer blockiert den Freibauern auf {bauer}.",
    "r.bauernAngreifen": "Endspiel: Gegnerische Bauern angreifen.",
    "r.bauerSchlagen": "Entwicklung fertig, sonst nichts zu tun: einen Bauern holen.",
    "r.bauerMitte": "Sonst nichts zu tun: Bauernzug in der Mitte ({von}–{nach}).",
    "r.bauer": "Sonst nichts zu tun: ein Bauernzug ({von}–{nach}).",
    "r.mitte": "Keine Regel gibt einen Zug vor: die Figur, die am meisten vom Rand zur Mitte kommt.",
    "r.zufall": "Keine Regel gibt einen Zug vor: irgendein Zug.",
    "r.buch": "Eröffnung kennen: {linien} benannte Eröffnungslinien gehen durch diesen Zug.",
    "tausch": "(Abtausch: Material bleibt gleich.)",
    "gleich": "{n} Züge waren gleich gut, „Zur Mitte“ und die feste Reihenfolge entschieden.",
    "auchMoeglich": "Nach dieser Regel ebenso möglich: {zuege}.",
    "gleichZufall": "{n} Züge waren gleich gut, „Zur Mitte“ und der Zufall entschieden.",
    "n.plan": "Plan",
    "r.plan.vorposten": "Plan „Vorposten“: Springer nach {ziel}. Dort deckt ihn ein Bauer, und kein gegnerischer Bauer kann ihn je vertreiben.",
    "r.plan.vorpostenWeg": "Plan „Vorposten“: Springer in {zuege} Zügen nach {ziel}, das ist der erste Schritt. Dort deckt ihn ein Bauer, und kein gegnerischer Bauer kann ihn je vertreiben.",
    "r.plan.offeneLinie": "Plan „Offene Linie“: Turm auf die offene {linie}-Linie – dort hat er freie Bahn bis in die gegnerische Stellung.",
    "r.plan.siebteReihe": "Plan „7. Reihe“: Turm auf die 7. Reihe, dort stehen gegnerische Bauern.",
    "r.plan.siebteReiheKoenig": "Plan „7. Reihe“: Turm auf die 7. Reihe, er hält den König auf der Grundreihe fest.",
    "r.plan.schwacherBauer": "Plan „Schwacher Bauer“: der isolierte Bauer {bauer} kann nicht von Bauern gedeckt werden – noch eine Figur greift ihn an.",
    "r.plan.mehrheit": "Plan „Bauernmehrheit“: auf dem {fluegel}flügel mehr Bauern als der Gegner – den Kandidaten vorziehen, daraus wird ein Freibauer.",
    "r.plan.laeuferpaar": "Plan „Läuferpaar“: zwei Läufer gegen weniger – die Stellung mit einem Bauernhebel öffnen, offene Diagonalen helfen den Läufern.",
    "fl.dame": "Damen",
    "fl.koenig": "Königs",
    "a.ungedeckt": "{figur} auf {feld} ist jetzt ungedeckt.",
    "a.koenigOffen": "Dein König hat weniger Bauernschutz.",
    "a.rochiert": "Rochiert: König in Sicherheit, Turm kommt ins Spiel.",
    "a.entwickelt": "{figur} entwickelt ({feld}).",
    "a.vorposten": "Springer auf dem Vorposten {feld}: kein gegnerischer Bauer kann ihn vertreiben.",
    "a.offeneLinie": "Turm auf der offenen {linie}-Linie.",
    "a.doppelbauer": "Doppelbauer auf der {linie}-Linie.",
    "a.isolani": "Bauer {feld} ist jetzt isoliert.",
    "a.mitteMehr": "Mehr Kontrolle über die Mitte.",
    "a.mitteWeniger": "Weniger Kontrolle über die Mitte.",
    "a.aktiver": "{figur} ist aktiver: {vorher} → {nachher} Felder.",
    "a.passiver": "{figur} ist passiver: {vorher} → {nachher} Felder.",
    "a.dameFrueh": "Dame früh im Spiel, Springer und Läufer stehen noch.",
    "a.droht": "Du drohst {opfer} auf {feld} zu gewinnen.",
    "a.laeuferpaarWeg": "Läuferpaar aufgegeben.",
    "punktewahl": "Diese Regel erlaubte {aus} Züge; danach steht er mit diesem am besten{gruende}.",
    "b.schlagen1": "Wenn du schlagen kannst, tu es.",
    "b.freibauerSchutz": "Eigenen Freibauern schützen: Turm dahinter oder König daneben.",
    "b.bauernAngreifen": "Im Endspiel Bauern angreifen, die danach öfter angegriffen als gedeckt sind.",
    "b.abtausch": "Hinten im Material: nicht tauschen. Vorn: tauschen.",
    "b.spannung": "Spannung halten: keinen gleichen Tausch, der das Läuferpaar kostet oder eine unentwickelte Figur des Gegners ins Spiel bringt, außer du liegst vorn.",
    "n.tauschAnbieten": "Tausch anbieten, wenn vorn",
    "n.prophylaxe": "Prophylaxe",
    "n.quadratVor": "Quadratregel: Freibauer läuft durch",
    "n.quadratAbwehr": "Quadratregel: König ins Quadrat",
    "n.opposition": "Opposition",
    "r.tauschAnbieten": "Vorn im Material, also Tausch anbieten: {figur} nach {nach}, einer gleichwertigen Figur gegenüber.",
    "r.prophylaxe": "Prophylaxe: Der Gegner würde gern {gfigur} nach {gfeld} spielen ({gplan}). Dieser Zug verhindert es.",
    "r.quadratVor": "Quadratregel: Der gegnerische König holt den Freibauern auf {bauer} nicht mehr ein, also läuft er durch.",
    "r.quadratAbwehr": "Quadratregel: Der König muss jetzt ins Quadrat des gegnerischen Freibauern, sonst läuft der durch.",
    "r.opposition": "Opposition: Die Könige stehen sich mit einem Feld Abstand gegenüber, und der Gegner muss weichen.",
    "r.plan.rueckstaendig": "Plan „Rückständiger Bauer“: Der Bauer auf {bauer} kann nicht mehr von Bauern gedeckt werden und kommt nicht sicher vor. Noch eine Figur greift ihn an.",
    "gp.vorposten": "Vorposten",
    "gp.offeneLinie": "offene Linie",
    "gp.siebteReihe": "7. Reihe",
    "b.remis": "Vorn im Material: nicht patt setzen und keine Stellung wiederholen.",
    "b.tauschAnbieten": "Mindestens 2 Punkte vorn: Tausch anbieten, die wertvollste Figur zuerst.",
    "b.rueckstaendig": "Rückständige Bauern angreifen: Kein Bauer kann sie mehr decken, und das Feld davor gehört dem Gegner.",
    "b.prophylaxe": "Prophylaxe: Was würde der Gegner gern spielen? Seinen Vorposten, seine offene Linie oder die 7. Reihe verhindern.",
    "b.l6eroeffnung": "Eröffnung kennen: Steht die Stellung in der Lichess-Liste benannter Eröffnungen, einen Zug spielen, durch den viele dieser Linien gehen.",
  },
  en: {
    "fig.pawn": "pawn",
    "fig.knight": "knight",
    "fig.bishop": "bishop",
    "fig.rook": "rook",
    "fig.queen": "queen",
    "fig.king": "king",
    "t.schachSchlag": "Check or capture that wins material",
    "t.gabel": "Fork",
    "t.spiess": "Skewer",
    "t.fesselung": "Pin",
    "t.abzug": "Discovered attack",
    "t.ueberlastung": "Overloading",
    "t.hinlenkung": "Deflection",
    "t.kombi": "Combination",
    "l1": "The basics",
    "l2": "The full capture rule",
    "l3": "Good squares for the pieces",
    "l4": "Pawns",
    "l5": "A few last tricks",
    "l6": "Principles",
    "l7": "Plans",
    "l8": "Endgame knowledge",
    "l9": "Openings and prevention",
    "s1": "First steps",
    "s3": "Piece values",
    "s4": "Safe moves",
    "s6": "Good squares and pawns",
    "s8": "Active pieces and plans",
    "s9": "Safe king and endgames",
    "s10": "Threats and passed pawns",
    "s.voraus1": "One move ahead",
    "s.voraus2": "Two moves ahead",
    "s.voraus3": "Three moves ahead",
    "n.pruefung": "Verification",
    "r.pruefung": "No other move does as well in the verification.",
    "r.pruefungMehrere": "{zahl} moves pass the verification; at first sight this one loses the least.",
    "r.pruefungWdh": "No other move keeps the material without repeating.",
    "e.verliert": "Rule “{regel}” wanted {zug}, but after {linie} {punkte}. Therefore {neu}:",
    "e.verliertRest": "Rule “{regel}” wanted {zug}, but after {linie} {punkte}, with {neu} only {rest}. Therefore {neu}:",
    "e.matt": "Rule “{regel}” wanted {zug}, but after {linie} it is checkmate. Therefore {neu}:",
    "e.patt": "Rule “{regel}” wanted {zug}, but after {linie} it is stalemate. Therefore {neu}:",
    "e.wiederholung": "Rule “{regel}” wanted {zug}, but that repeats a position, and it stands too well for a draw. Therefore {neu}:",
    "e.pendeln": "Rule “{regel}” wanted {zug}, but its pieces stood like that a short while ago, and ahead in material it does not wait. Therefore {neu}:",
    "e.dauerschach": "Rule “{regel}” wanted {zug}, but after {linie} the position repeats, and it stands too well for a draw. Therefore {neu}:",
    "e.rettet": "Rule “{regel}” wanted {zug}, but {linie} holds a draw by repetition. Therefore {neu}:",
    "e.verpasst": "Rule “{regel}” wanted {zug}, but {linie} gains {punkte}. Therefore {neu}:",
    "e.verpasstMatt": "Rule “{regel}” wanted {zug}, but {linie} forces mate. Therefore {neu}:",
    "e.stellung": "Rule “{regel}” wanted {zug}, but after {linie} its position is {bauern} pawns worse than with {neu}{gruende}. Therefore {neu}:",
    "e.gruende": ", mainly in: {liste}",
    "k.verliert": "Not {zug} (rule “{regel}”): loses {punkte} after {linie}",
    "k.matt": "Not {zug} (rule “{regel}”): checkmate after {linie}",
    "k.patt": "Not {zug} (rule “{regel}”): stalemate after {linie}",
    "k.wiederholung": "Not {zug} (rule “{regel}”): it repeats a position, but it stands too well for a draw.",
    "k.pendeln": "Not {zug} (rule “{regel}”): its pieces stood like that a short while ago; ahead in material it does not wait.",
    "k.dauerschach": "Not {zug} (rule “{regel}”): the opponent forces a draw by repetition: {linie}",
    "k.rettet": "Not {zug} (rule “{regel}”): this move holds a draw by repetition: {linie}",
    "k.verpasst": "Not {zug} (rule “{regel}”): this move gains {punkte}: {linie}",
    "k.verpasstMatt": "Not {zug} (rule “{regel}”): this move forces mate: {linie}",
    "k.stellung": "Not {zug} (rule “{regel}”): {bauern} pawns worse{gruende}.",
    "k.gruende": ", mainly {liste}",
    "e.gefahr": "Rule “{regel}” wanted {zug}, but then {linie} wins at least {punkte} against every reply. Therefore {neu}:",
    "e.gefahrMatt": "Rule “{regel}” wanted {zug}, but then {linie} forces mate. Therefore {neu}:",
    "e.rechnung": " (the count: {liste})",
    "k.gefahr": "Not {zug} (rule “{regel}”): then {linie} wins at least {punkte}",
    "k.gefahrMatt": "Not {zug} (rule “{regel}”): then {linie} forces mate",
    "punktewahlRechnung": "This rule allowed {aus} moves; this one counts {bauern} pawns more than {naechster} ({liste}).",
    "n.gefahr": "Spot the danger",
    "r.gefahr": "After every other move the opponent wins material for sure or forces mate.",
    "b.gefahr": "Spot the danger: before every move, captures included, look at all of the opponent’s replies, quiet ones too. If one surely wins at least 2 points or mates, look for another move.",
    "b.pzFelder": "Free squares: {p} for every square a piece can move to (not counting pawns and king).",
    "b.pzTurmlinie": "Rook on a free file: {p} if none of its own pawns stand on the file.",
    "b.pzMittelbauer": "Centre pawn: {p} for the d- or e-pawn from the 4th rank on{d}.",
    "b.pzAngreifbar": "Vulnerable piece: {p} if a cheaper piece attacks it or it is attacked and undefended. Undefended pawn: half.",
    "b.pzAbseits": "Misplaced piece: {p} for a knight on the edge or a bishop on the back rank.",
    "b.pzLaeuferpaar": "Bishop pair: {p}.",
    "b.pzVorposten": "Outpost: {p} for a knight or bishop on the 4th to 6th rank, defended by a pawn and never to be chased away by one.",
    "b.pzKoenigslinien": "Open king: {p} for every file without an own pawn that it stands on or next to, and once more on c to f{d}.",
    "b.pzKoenigsnaehe": "Close to the enemy king: {p} for every piece at most 3 squares away{d}.",
    "b.pzSicheresSchach": "Safe check: {p} if a check is possible with a piece that cannot be captured.",
    "b.pzFreibauer": "Passed pawn: {p} for every rank beyond the 4th, plus {p} if from the 4th rank on the square in front is free and not attacked.",
    "b.pzAbtausch": "Trades: whoever is at least a pawn ahead gets {p} for every piece no longer on the board (both colours, not counting pawns).",
    "g.felder": "free squares",
    "g.turmlinie": "rook on a free file",
    "g.mittelbauer": "centre pawn",
    "g.angreifbar": "vulnerable pieces",
    "g.abseits": "misplaced pieces",
    "g.koenigslinien": "open king",
    "g.koenigsnaehe": "closeness to the enemy king",
    "g.sicheresSchach": "safe check",
    "g.freibauer": "passed pawn",
    "g.abtausch": "trades",
    "g.material": "piece values",
    "nurDamen": " while queens are on the board",
    "g.figuren": "value of the pieces",
    "g.freibauern": "passed pawns",
    "g.koenig": "king safety",
    "g.koenigAktiv": "active king",
    "g.springer": "knights",
    "g.laeufer": "bishops",
    "g.turm": "rooks",
    "g.dame": "queen",
    "g.laeuferpaar": "bishop pair",
    "g.vorposten": "outposts",
    "g.angegriffen": "pieces attacked by pawns",
    "g.bauern": "pawn structure",
    "g.zentrum": "central pawns",
    "g.drohungen": "threats",
    "g.raum": "space",
    "g.vorsprung": "using the lead",
    "e.weg1": "1 point is lost",
    "e.weg": "{n} points are lost",
    "e.punkt1": "1 point",
    "e.punkte": "{n} points",
    "be.grund": "Basic rules",
    "be.taktik": "Tactics and strategy",
    "be.stellung": "Judging the position",
    "be.voraus": "Calculating ahead",
    "bz.grund": "See mates, capture and hang nothing.",
    "bz.taktik": "Adds capture sequences, combinations, opening and pawns.",
    "bz.stellung": "Adds plans, and every rule move must score well enough in points.",
    "bz.voraus": "The same rules, and every move is checked one to three moves ahead.",
    "bt.zuerst": "First",
    "bt.aussortieren": "Rule out moves as long as others remain",
    "bt.ruhig": "Then: the first move that fits",
    "bt.gleichstand": "If a rule allows several moves",
    "bt.pruefung": "Finally: the verification",
    "bt.punkte": "Points for the position (piece values matter most)",
    "b.allgemein": "Go through the rules from top to bottom. The first move a rule gives is played.",
    "b.allgemeinPruefung": "Go through the rules from top to bottom. The first move a rule gives is played if it passes the verification at the very bottom.",
    "b.matt": "Play mate in one.",
    "b.mattDame": "The opponent has only the king left: mate with king and queen (shrink the box, bring the king, never stalemate).",
    "b.mattTurm": "Likewise the mate with king and rook.",
    "b.drohtUngedeckt": "What does the opponent threaten? Defend an undefended attacked piece, move it away, block the attack or capture the attacker. Prevent mate.",
    "b.droht": "What does the opponent threaten? If mate or a loss of material by piece values: the move that costs the least. Equally good: with the cheapest piece, and defending or blocking before moving away or capturing.",
    "b.drohtAbzug": "A discovered check that lets the opponent win something counts as a threat too.",
    "b.schachSchlag": "Combinations: check every check and capture to see if one wins at least 2 points against every reply (play capture sequences to the end), and more than a plain capture. If there are several, the one with the biggest gain.",
    "b.gabel": "Likewise forks.",
    "b.spiessFesselungAbzug": "Likewise skewers, pins and discovered attacks.",
    "b.ueberlastungHinlenkung": "Likewise overloading, deflection and any other threat.",
    "b.bauerKombi": "Combinations already count from 1 point, i.e. one pawn (yours and the opponent’s).",
    "b.schlagen2a": "Capture, but only without losing material by piece values (pawn 1, bishop/knight 3, rook 5, queen 9): count captures and recaptures on the capture square. If there are several, the biggest gain first, then the most valuable victim.",
    "b.schlagen2": "Capture, but only without losing material by piece values (pawn 1, bishop/knight 3, rook 5, queen 9): calculate capture sequences, also on other squares, until nobody can capture with a gain. If there are several, the biggest gain first, then the most valuable victim.",
    "b.schlagenBauern": "While knights or bishops are still at home: capture pawns on the a, b, g, h files only if they attack a piece or are passed. Your own pawn from the c–f files may always take them.",
    "b.umwandeln": "Promote a pawn as soon as it costs nothing.",
    "b.sicher": "No move after which the opponent wins material or mates. If that is impossible, the move that loses least.",
    "b.gegnerKombi": "No move after which the opponent can play a combination you know yourself.",
    "b.ungedeckt": "No move after which more of your pieces stand undefended.",
    "b.koenig": "While queens are on the board, the king moves only to castle.",
    "b.zentrumFrei": "While queens are on the board: no piece right in front of your own d- or e-pawn that is still on its starting square.",
    "b.dame": "The queen moves only once knights and bishops are out.",
    "b.quadrat": "Pawn endgame: no move after which the king can no longer catch an enemy passed pawn.",
    "b.pendeln": "When ahead in material, do not wait: no move is taken back while there is another reasonable one.",
    "b.bauernEndspiel": "Pawn endgame: rule of the square (run your passed pawn, catch the enemy one), then opposition.",
    "b.eroeffnung": "Opening: castle (short before long), occupy the centre with a pawn, knights before bishops, each piece once, second centre pawn. Then double the rooks on the most open centre file.",
    "b.freibauerVor": "Passed pawn (no enemy pawns in front of it, not even next to it): push it, the most advanced one first.",
    "b.freibauerBlockade": "Blockade an enemy passed pawn with a knight.",
    "b.freibauerAbwehr": "Against passed pawns: rook in front.",
    "b.bauernHolen": "All pieces developed: grab pawns.",
    "b.l6plaene": "Silman’s plans: knight to an outpost, rook to the open file, then to the 7th rank.",
    "b.schwacherBauer": "Attack an isolated pawn.",
    "b.mehrheit": "Without queens, push the pawn majority; after that, open the position with the bishop pair.",
    "b.figurVerbessern": "Give the piece with the fewest squares at least 3 more. Rooks on d and e and pieces without a good move don’t count.",
    "b.koenigMitte": "Once the queens are gone: king to the centre.",
    "b.bauerKoenig": "For the pawn moves below: while queens are on the board, the pawns in front of the king stay put.",
    "b.bauerMitte": "Pawn move in the centre (c–f).",
    "b.bauer": "Any other pawn move.",
    "b.mitte": "Otherwise: the piece that gets furthest from the edge towards the centre.",
    "b.mitteTie": "The move that brings a piece furthest from the edge towards the centre. If that is equal too, chance decides.",
    "b.pruefungPunkte": "Is the rule’s move good enough? After every possible move, calculate capture sequences until quiet and count who stands better: piece values plus the points below. If the rule’s move is more than {nachsicht} pawns worse than the best one, go through the rules again from the top, only with moves that pass.",
    "b.pruefungStellung": "Is the rule’s move good enough? Calculate all moves and replies up to {n} plies deep, then capture sequences until quiet, and count who stands better at the end: piece values plus the points below. If the rule’s move is more than {nachsicht} pawns worse than the best one, go through the rules again from the top, only with moves that pass. Whoever stands better does not repeat a position.",
    "b.punkteTie": "The move that leaves it with the best position (points at the end of the sheet).",
    "b.pkFiguren": "Pieces: many free squares, rooks on open files, bishop pair, outposts. Bad: on the edge, attacked by pawns, bishops behind their own pawns.",
    "b.pkKoenig": "Safe king: castled, pawns in front, no open file, no safe check for the opponent. The other way round: own pieces close to the enemy king.",
    "b.pkBauern": "Pawns: d- and e-pawn far advanced, connected and defended, not doubled, isolated or backward. Passed pawns with a clear path and their own king close.",
    "b.pkDrohungen": "Threats and space: attack more valuable or badly defended pieces, also with the next pawn move. Safe squares behind the own centre pawns.",
    "b.pkEndspiel": "Endgame: king to the centre. Whoever is ahead trades pieces but not pawns; with opposite-coloured bishops the lead counts less.",
    "b.zufall": "Otherwise: any move.",
    "n.einziger": "Only move",
    "n.matt": "Checkmate",
    "n.mattAbwehr": "What is threatened? Stop the mate",
    "n.angreiferSchlagen": "What is threatened? Take the attacker",
    "n.wegziehen": "What is threatened? Move away",
    "n.decken": "What is threatened? Defend",
    "n.abwehren": "What is threatened? Parry",
    "n.mattDame": "Mate with king and queen",
    "n.mattTurm": "Mate with king and rook",
    "n.koenigHeran": "Bring the king closer",
    "n.schlagen": "Capture",
    "n.abtausch": "Trade when ahead",
    "n.taktik": "Tactic",
    "n.notfall": "Smallest loss",
    "n.rochade": "Opening: castle early",
    "n.mittelbauer": "Opening: occupy the centre",
    "n.springer": "Opening: knights first",
    "n.laeufer": "Opening: bishops",
    "n.tuermeDoppeln": "Double the rooks",
    "n.koenigMitte": "King to the centre",
    "n.figurVerbessern": "Improve the worst piece",
    "n.freibauerVor": "Push the passed pawn",
    "n.freibauerTurm": "Rook behind the passed pawn",
    "n.freibauerKoenig": "King escorts the passed pawn",
    "n.freibauerAbwehrTurm": "Rook in front of their passed pawn",
    "n.freibauerBlockade": "Blockade the passed pawn",
    "n.bauernAngreifen": "Attack pawns",
    "n.bauerSchlagen": "Grab a pawn",
    "n.bauerMitte": "Central pawn move",
    "n.bauer": "Pawn move",
    "n.mitte": "Towards the centre",
    "n.zufall": "Any move",
    "n.buch": "Know your opening",
    "r.einziger": "This is the only legal move.",
    "r.matt": "Mate in one: always check this first.",
    "r.mattAbwehr": "The opponent threatened mate on {feld}. This move stops it.",
    "r.angreiferSchlagen": "The {bedroht} on {feld} was attacked. The attacker gets captured.",
    "r.wegziehen": "The {bedroht} on {feld} was attacked and moves away to {nach}.",
    "r.angreiferSchlagenAbzug": "The opponent threatened a discovered check (piece to {feld}) that wins material. The attacker gets captured.",
    "r.abwehren.abzug": "The opponent threatened a discovered check (piece to {feld}) that wins material. {figur} {von}–{nach} prevents it.",
    "r.abwehren.abzugWenigstens": "The opponent threatened a discovered check (piece to {feld}) that wins material. {figur} {von}–{nach} loses the least against it.",
    "r.decken": "The {bedroht} on {feld} was attacked. {figur} {von}–{nach} defends it.",
    "r.abwehren.verstellen": "The {bedroht} on {feld} was attacked. {figur} {von}–{nach} blocks the attack.",
    "r.abwehren.schach": "The {bedroht} on {feld} was attacked. {figur} {von}–{nach} gives check, and after that the opponent can no longer win anything.",
    "r.abwehren.andere": "The {bedroht} on {feld} was attacked. {figur} {von}–{nach} clears the way, and another piece now defends it.",
    "r.abwehren.rochade": "The {bedroht} on {feld} was attacked and leaves the square by castling.",
    "r.abwehren.sonst": "The {bedroht} on {feld} was attacked. After {figur} {von}–{nach} the opponent can no longer win anything.",
    "r.abwehren.wenigstens": "The {bedroht} on {feld} was attacked. {figur} {von}–{nach} loses the least of all moves.",
    "r.mattDame": "Only the king is left: the queen shrinks its box ({vorher} → {nachher} squares) without stalemate.",
    "r.mattDame.gleich": "Only the king is left: the queen keeps its box small ({nachher} squares) without stalemate.",
    "r.mattDame.groesser": "Only the king is left: its box grows for a moment ({vorher} → {nachher} squares). Looking two moves ahead, this shuts it in best.",
    "r.mattTurm": "Only the king is left: the rook shrinks its box ({vorher} → {nachher} squares) without stalemate.",
    "r.mattTurm.gleich": "Only the king is left: the rook keeps its box small ({nachher} squares) without stalemate.",
    "r.mattTurm.groesser": "Only the king is left: its box grows for a moment ({vorher} → {nachher} squares). Looking two moves ahead, this shuts it in best.",
    "r.koenigHeran": "The own king comes closer ({nach}) and helps to shrink the box.",
    "r.schlagen": "{figur} {von}–{nach} captures a {opfer}; by the piece values without losing material.",
    "r.schlagen1": "If you can capture, do it: {figur} {von}–{nach} takes a {opfer}.",
    "r.abtausch": "Ahead in material, so trade: {figur} takes the {opfer} on {nach}.",
    "r.taktik": "{typ}: {figur} {von}–{nach} wins at least {punkte} against every reply.",
    "r.notfall": "Every move loses something. This one loses the least ({verlust}).",
    "r.notfallMatt": "No move prevents the mate.",
    "r.notfallGleich": "After every move the opponent can win something. Here the own gain makes up for it.",
    "r.rochade": "Castle early: the king goes to the corner, the rook towards the centre.",
    "r.mittelbauer": "Occupy the centre with a pawn: {von}–{nach}.",
    "r.springer": "Knights before bishops, each piece once: {von}–{nach}.",
    "r.laeufer": "Develop a bishop, each piece once: {von}–{nach}.",
    "r.tuermeDoppeln": "Opening done: double the rooks on the most open centre file ({linie}).",
    "r.koenigMitte": "The queens are gone, so the king may go to the centre ({nach}).",
    "r.figurVerbessern": "Nothing specific to do: among the pieces with a good move, the {figur} had the fewest squares ({vorher}) and gets {nachher} on {nach}.",
    "r.umwandeln": "The pawn promotes to a queen on {nach}.",
    "r.freibauerVor": "Free path: the passed pawn advances ({nach}).",
    "r.freibauerTurm": "The rook goes behind the passed pawn on {bauer}.",
    "r.freibauerKoenig": "The king escorts the passed pawn on {bauer}.",
    "r.freibauerAbwehrTurm": "Against the passed pawn on {bauer}, a rook goes in front of it.",
    "r.freibauerBlockade": "The knight blockades the passed pawn on {bauer}.",
    "r.bauernAngreifen": "Endgame: attack the opponent’s pawns.",
    "r.bauerSchlagen": "Development done, nothing else to do: grab a pawn.",
    "r.bauerMitte": "Nothing else to do: a central pawn move ({von}–{nach}).",
    "r.bauer": "Nothing else to do: a pawn move ({von}–{nach}).",
    "r.mitte": "No rule gives a move: the piece that gets furthest from the edge towards the centre.",
    "r.zufall": "No rule gives a move: any move.",
    "r.buch": "Know your opening: {linien} named opening lines go through this move.",
    "tausch": "(Trade: material stays equal.)",
    "gleich": "{n} moves were equally good; “towards the centre” and the fixed order decided.",
    "auchMoeglich": "Also possible under this rule: {zuege}.",
    "gleichZufall": "{n} moves were equally good; “towards the centre” and chance decided.",
    "n.plan": "Plan",
    "r.plan.vorposten": "Plan “outpost”: knight to {ziel}. A pawn defends it there, and no enemy pawn can ever chase it away.",
    "r.plan.vorpostenWeg": "Plan “outpost”: knight to {ziel} in {zuege} moves, this is the first step. A pawn defends it there, and no enemy pawn can ever chase it away.",
    "r.plan.offeneLinie": "Plan “open file”: rook to the open {linie}-file, where it has a free path into the enemy position.",
    "r.plan.siebteReihe": "Plan “7th rank”: rook to the 7th rank, where enemy pawns stand.",
    "r.plan.siebteReiheKoenig": "Plan “7th rank”: rook to the 7th rank, where it keeps the king on the back rank.",
    "r.plan.schwacherBauer": "Plan “weak pawn”: the isolated pawn on {bauer} can’t be defended by pawns – one more piece attacks it.",
    "r.plan.mehrheit": "Plan “pawn majority”: more pawns than the opponent on the {fluegel}side – push the candidate, it will become a passed pawn.",
    "r.plan.laeuferpaar": "Plan “bishop pair”: two bishops against fewer – open the position with a pawn break, open diagonals help the bishops.",
    "fl.dame": "queen",
    "fl.koenig": "king",
    "a.ungedeckt": "{figur} on {feld} is now undefended.",
    "a.koenigOffen": "Your king has less pawn cover.",
    "a.rochiert": "Castled: king safe, rook comes into play.",
    "a.entwickelt": "{figur} developed ({feld}).",
    "a.vorposten": "Knight on the outpost {feld}: no enemy pawn can chase it away.",
    "a.offeneLinie": "Rook on the open {linie}-file.",
    "a.doppelbauer": "Doubled pawns on the {linie}-file.",
    "a.isolani": "The pawn on {feld} is now isolated.",
    "a.mitteMehr": "More control of the centre.",
    "a.mitteWeniger": "Less control of the centre.",
    "a.aktiver": "{figur} is more active: {vorher} → {nachher} squares.",
    "a.passiver": "{figur} is more passive: {vorher} → {nachher} squares.",
    "a.dameFrueh": "Queen out early while knights and bishops are still at home.",
    "a.droht": "You threaten to win the {opfer} on {feld}.",
    "a.laeuferpaarWeg": "Gave up the bishop pair.",
    "punktewahl": "This rule allowed {aus} moves; this one leaves it with the best position{gruende}.",
    "b.schlagen1": "If you can capture, do it.",
    "b.freibauerSchutz": "Protect your passed pawn: rook behind it or king next to it.",
    "b.bauernAngreifen": "In the endgame, attack pawns that are then attacked more often than defended.",
    "b.abtausch": "Behind in material: avoid trades. Ahead: trade.",
    "b.spannung": "Keep the tension: no even trade that gives up the bishop pair or develops one of the opponent’s pieces, unless you are ahead.",
    "n.tauschAnbieten": "Offer a trade when ahead",
    "n.prophylaxe": "Prophylaxis",
    "n.quadratVor": "Rule of the square: the passed pawn runs",
    "n.quadratAbwehr": "Rule of the square: king into the square",
    "n.opposition": "Opposition",
    "r.tauschAnbieten": "Ahead in material, so offer a trade: {figur} to {nach}, facing a piece of equal value.",
    "r.prophylaxe": "Prophylaxis: the opponent would like to play the {gfigur} to {gfeld} ({gplan}). This move prevents it.",
    "r.quadratVor": "Rule of the square: the enemy king can no longer catch the passed pawn on {bauer}, so it runs.",
    "r.quadratAbwehr": "Rule of the square: the king has to step into the square of the enemy passed pawn now, or it runs through.",
    "r.opposition": "Opposition: the kings face each other with one square between them, and the opponent has to give way.",
    "r.plan.rueckstaendig": "Plan “backward pawn”: the pawn on {bauer} can no longer be defended by pawns and cannot safely advance. One more piece attacks it.",
    "gp.vorposten": "outpost",
    "gp.offeneLinie": "open file",
    "gp.siebteReihe": "7th rank",
    "b.remis": "Ahead in material: don’t stalemate and don’t repeat a position.",
    "b.tauschAnbieten": "At least 2 points ahead: offer trades, the most valuable piece first.",
    "b.rueckstaendig": "Attack backward pawns: no pawn can defend them any more, and the square in front belongs to the opponent.",
    "b.prophylaxe": "Prophylaxis: what would the opponent like to play? Prevent the outpost, the open file or the 7th rank.",
    "b.l6eroeffnung": "Know your opening: if the position is in Lichess’s list of named openings, play a move that many of these lines go through.",
  },
};


/** Text mit {Platzhaltern} */
export function text(key: string, lang: Sprache = 'en', vars: Record<string, string | number> = {}): string {
  let s = TEXTE[lang][key] ?? TEXTE.de[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return lang === 'en' ? s.replace(/(?<![\d.,])1 pawns\b/g, '1 pawn') : s;
}
const gross = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Name der Regel, die gegriffen hat (z. B. „Was droht? Decken“) */
export const regelName = (e: Entscheidung, lang: Sprache = 'en') => text('n.' + e.regel, lang);
/** Name eines Levels (z. B. „Gute Orte für die Figuren“) */
export const levelName = (l: Level, lang: Sprache = 'en') => text('l' + l, lang);
/** Name einer Stufe: eigene Namen für die Zwischenstufen, sonst der Name ihres Levels */
export function stufeName(nr: number, lang: Sprache = 'en'): string {
  const st = stufe(nr);
  if (st.name) return text('s.' + st.name, lang);
  return TEXTE[lang]['s' + nr] ?? TEXTE.de['s' + nr] ?? levelName(st.level, lang);
}
/** Name eines Bereichs der Stufen (BEREICHE) und ein Satz, was dort dazukommt */
export const bereichName = (id: BereichId, lang: Sprache = 'en') => text('be.' + id, lang);
export const bereichSatz = (id: BereichId, lang: Sprache = 'en') => text('bz.' + id, lang);
/** Überschrift eines Teils des Regelblatts (BLATT[i].teil) */
export const blattTeil = (teil: BlattTeil, lang: Sprache = 'en') => text('bt.' + teil, lang);
const komma = (n: number, lang: Sprache) => (lang === 'de' ? n.toFixed(1).replace('.', ',') : n.toFixed(1));
/** Hundertstel Bauern als Zahl mit so vielen Stellen wie nötig, z. B. 0,3 oder +0,05 */
const bauern = (n: number, lang: Sprache, vorzeichen = false) => {
  const z = String(Math.abs(n) / 100);
  return (n < 0 ? '−' : vorzeichen ? '+' : '') + (lang === 'de' ? z.replace('.', ',') : z);
};
/** Rechnung aus zählbaren Punkten, z. B. „freie Felder +0,35, Turm auf freier Linie +0,3“ */
const rechnungText = (l: readonly Posten[], lang: Sprache) => l.map((x) => `${text('g.' + x.id, lang)} ${bauern(x.n, lang, true)}`).join(', ');
const summeVon = (l: readonly Posten[]) => l.reduce((n, x) => n + x.n, 0);

/** Text einer Zeile des Regelblatts (BLATT[i].id) auf Stufe nr */
export const blattText = (id: string, nr: number, lang: Sprache = 'en') => {
  const punkt = id.startsWith('pz') ? PUNKTE[(id.slice(2)[0].toLowerCase() + id.slice(3)) as Punkt] : null;
  return text('b.' + id, lang, {
    n: stufe(nr).pruefTiefe ?? 0, nachsicht: komma((stufe(nr).nachsicht ?? 0) / 100, lang),
    ...(punkt ? { p: bauern(punkt[0], lang, true), d: punkt[1] ? '' : text('nurDamen', lang) } : {}),
  });
};

const punkteText = (n: number, art: 'weg' | 'punkte', lang: Sprache) => (n === 1 ? text(art === 'weg' ? 'e.weg1' : 'e.punkt1', lang) : text('e.' + art, lang, { n }));

/** Schlüssel des Begründungstexts (ohne „r.“): Manche Regeln haben je nach Lage einen eigenen Satz */
function begruendung(e: Entscheidung): string {
  const { p } = e;
  switch (e.regel) {
    case 'schlagen': return p.l1 ? 'schlagen1' : 'schlagen';
    case 'plan':
      if (p.plan === 'vorposten' && Number(p.zuege) > 1) return 'plan.vorpostenWeg';
      return 'plan.' + p.plan + (p.plan === 'siebteReihe' && p.grund === 'koenig' ? 'Koenig' : '');
    case 'freibauerVor': return e.move.promotion ? 'umwandeln' : e.regel;
    case 'abwehren':
      // Ohne vollen Erfolg stimmt nur, dass dieser Zug am wenigsten verliert
      if (p.wie === 'abzug') return p.ganz ? 'abwehren.abzug' : 'abwehren.abzugWenigstens';
      return 'abwehren.' + (p.ganz || p.wie === 'verstellen' || p.wie === 'rochade' ? p.wie : 'wenigstens');
    case 'mattDame': case 'mattTurm': return e.regel + (p.nachher < p.vorher ? '' : p.nachher === p.vorher ? '.gleich' : '.groesser');
    case 'notfall': return Number(p.verlust) >= 500 ? 'notfallMatt' : Number(p.verlust) <= 0 ? 'notfallGleich' : 'notfall';
    default: return e.regel;
  }
}

/** Begründung des Zugs in einem Satz (oder zwei) */
export function erklaere(e: Entscheidung, lang: Sprache = 'en'): string {
  const p: Record<string, string | number> = { ...e.p };
  if (p.gplan) p.gplan = text('gp.' + p.gplan, lang);
  for (const k of ['figur', 'opfer', 'bedroht', 'gfigur']) if (p[k]) p[k] = text('fig.' + p[k], lang);
  if (p.typ) p.typ = text('t.' + p.typ, lang);
  if (e.regel === 'taktik') p.punkte = punkteText(Number(p.gewinn), 'punkte', lang);
  if (p.fluegel) p.fluegel = text('fl.' + p.fluegel, lang);
  if (e.regel === 'pruefung') {
    const art = e.pruefung?.art === 'wiederholung' ? 'Wdh' : Number(e.p.zahl) > 1 ? 'Mehrere' : '';
    return einwandText(e, lang) + ' ' + text('r.pruefung' + art, lang, p);
  }
  let s = text('r.' + begruendung(e), lang, p);
  if (e.regel === 'schlagen' && e.p.tausch) s += ' ' + text('tausch', lang);
  if (e.p.rechnung && e.fen) {
    const l = String(e.p.rechnung).split(' ').map((x) => ({ id: x.split(':')[0] as Posten['id'], n: Number(x.split(':')[1]) }));
    s += ' ' + text('punktewahlRechnung', lang, { aus: e.p.aus, bauern: bauern(summeVon(l), lang), naechster: sanLinie(e.fen, [String(e.p.naechster)], lang), liste: rechnungText(l, lang) });
  } else if (e.p.punkte !== undefined) s += ' ' + text('punktewahl', lang, { aus: e.p.aus, gruende: e.p.punkte ? text('e.gruende', lang, { liste: String(e.p.punkte).split(' ').map((g) => text('g.' + g, lang)).join(', ') }) : '' });
  if (e.gleich > 1 && e.regel !== 'zufall') s += ' ' + text(e.zufall ? 'gleichZufall' : 'gleich', lang, { n: e.gleich });
  const andere = andereZuege(e, lang);
  if (andere) s += ' ' + text('auchMoeglich', lang, { zuege: andere });
  return e.pruefung ? einwandText(e, lang) + ' ' + gross(s) : gross(s);
}

/** Oberste Stufe: warum der erste Regelzug durchfiel, z. B. „Regel „…“ wollte Sf3, aber nach …Lg4 geht 1 Punkt verloren. Deshalb Le2:“ */
function einwandText(e: Entscheidung, lang: Sprache): string {
  const w: Einwand | undefined = e.pruefung;
  if (!w || !e.fen) return '';
  const punkte = (n: number, art: 'weg' | 'punkte') => punkteText(n, art, lang);
  const verlust = w.art === 'verliert';
  const neu = sanLinie(e.fen, [e.uci], lang);
  // Beim verworfenen Zug beginnt die gezeigte Zugfolge mit der Antwort des Gegners (setzt er selbst patt, mit dem Zug)
  const gewinn = w.art === 'verpasst' || w.art === 'verpasstMatt' || w.art === 'rettet';
  return text('e.' + w.art + (verlust && w.rest ? 'Rest' : ''), lang, {
    regel: regelName(w.statt, lang),
    zug: sanLinie(e.fen, [w.statt.uci], lang),
    linie: sanLinie(e.fen, w.linie, lang, gewinn || w.linie.length < 2 ? 0 : 1),
    punkte: punkte(w.punkte, verlust ? 'weg' : 'punkte'),
    rest: punkte(w.rest, 'punkte'),
    bauern: w.rechnung ? bauern(summeVon(w.rechnung), lang) : komma(w.punkte, lang),
    gruende: w.rechnung ? text('e.rechnung', lang, { liste: rechnungText(w.rechnung, lang) }) : w.merkmale?.length ? text('e.gruende', lang, { liste: w.merkmale.map((g) => text('g.' + g, lang)).join(', ') }) : '',
    neu,
  });
}

/** Satz zu einer Stellungsänderung nach deinem Zug (Regel-Check) */
export function aenderungText(a: Aenderung, lang: Sprache = 'en'): string {
  const p: Record<string, string | number> = { ...a.p };
  for (const k of ['figur', 'opfer']) if (p[k]) p[k] = text('fig.' + p[k], lang);
  return gross(text('a.' + a.id, lang, p));
}

const DE_FIG: Record<string, string> = { N: 'S', B: 'L', R: 'T', Q: 'D', K: 'K' };

const kurz = (san: string, lang: Sprache) =>
  lang === 'de' ? san.replace(/^[NBRQK]/, (x) => DE_FIG[x]).replace(/=([NBRQ])/, (_, x) => '=' + DE_FIG[x]) : san;

/** Zugfolge in Kurzschrift ab dem Zug Nr. `ab`; „…“ davor, wenn sie mit Schwarz beginnt */
function sanLinie(fen: string, ucis: string[], lang: Sprache, ab = 0, hoechstens = 10): string {
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const out: string[] = [];
  let vorn = '';
  ucis.forEach((u, i) => {
    if (i === ab && pos.turn === 'black' && ucis.length > 1) vorn = '…';
    const san = kurz(makeSanAndPlay(pos, parseUci(u)!), lang);
    if (i >= ab) out.push(san);
  });
  return vorn + out.slice(0, hoechstens).join(' ') + (out.length > hoechstens ? ' …' : '');
}

/** Die anderen Züge, die die Regel ebenso zuließ, in Kurzschrift (höchstens 6); leer, wenn es keine gibt */
export function andereZuege(e: Entscheidung, lang: Sprache = 'en'): string {
  const rest = e.auch.filter((u) => u !== e.uci);
  if (!rest.length || !e.fen) return '';
  const setup = parseFen(e.fen);
  if (setup.isErr) return '';
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) return '';
  const namen = rest.slice(0, 6).map((u) => {
    const m = parseUci(u);
    return m ? kurz(makeSan(pos.value, m), lang) : u;
  });
  return namen.join(', ') + (rest.length > 6 ? ' …' : '');
}

/** Nur der Grund, ohne die Sätze zu Gleichstand, Prinzipien und anderen möglichen Zügen (für den Chat).
 *  Hat die Prüfung den Regelzug verworfen, ist das der Grund: erst was schiefgeht, dann höchstens drei Züge der Folge. */
export function erklaereKurz(e: Entscheidung, lang: Sprache = 'en'): string {
  const w = e.pruefung;
  if (w && e.fen) {
    const gewinn = w.art === 'verpasst' || w.art === 'verpasstMatt' || w.art === 'rettet';
    return text('k.' + w.art, lang, {
      regel: regelName(w.statt, lang),
      zug: sanLinie(e.fen, [w.statt.uci], lang),
      linie: sanLinie(e.fen, w.linie, lang, gewinn || w.linie.length < 2 ? 0 : 1, 3),
      punkte: punkteText(w.punkte, 'punkte', lang),
      bauern: komma(w.punkte, lang),
      gruende: w.merkmale?.length ? text('k.gruende', lang, { liste: w.merkmale.map((g) => text('g.' + g, lang)).join(lang === 'de' ? ' und ' : ' and ') }) : '',
    });
  }
  const p = { ...e.p };
  delete p.punkte;
  return erklaere({ ...e, p, gleich: 1, auch: [] }, lang);
}
