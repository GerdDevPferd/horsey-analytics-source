// Texte des Regel-Gegners (Deutsch/Englisch): Regelnamen, Begründungen, Regelblatt, Level.
// Schlüssel: fig.<rolle>, t.<taktik>, p.<prinzip>, n.<regel> (Name), r.<regel> (Begründung mit {Platzhaltern}), b.<zeile> (Regelblatt), l1–l6.
import type { Aenderung, BlattTeil, Einwand, Entscheidung, Level } from './engine';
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
    "p.aktiv": "Aktiv spielen",
    "p.mitte": "Mitte kontrollieren",
    "p.tuerme": "Türme auf offene Linien",
    "p.koenig": "König sichern",
    "p.bauern": "Gesunde Bauernstruktur",
    "p.drohung": "Schach geben oder Matt drohen",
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
    "s.plaene": "Prinzipien und Pläne",
    "s.abwaegen": "Stellung abwägen",
    "s.streng": "Streng geprüft",
    "n.pruefung": "Prüfung",
    "r.pruefung": "Kein anderer Zug ist in der Prüfung so gut.",
    "r.pruefungMehrere": "{zahl} Züge bestehen die Prüfung; dieser verliert auf den ersten Blick am wenigsten.",
    "r.pruefungWdh": "Kein anderer Zug hält das Material ohne Wiederholung.",
    "e.verliert": "Regel „{regel}“ wollte {zug}, aber nach {linie} {punkte}. Deshalb {neu}:",
    "e.verliertRest": "Regel „{regel}“ wollte {zug}, aber nach {linie} {punkte}, mit {neu} nur {rest}. Deshalb {neu}:",
    "e.matt": "Regel „{regel}“ wollte {zug}, aber nach {linie} ist es matt. Deshalb {neu}:",
    "e.patt": "Regel „{regel}“ wollte {zug}, aber nach {linie} ist es patt. Deshalb {neu}:",
    "e.wiederholung": "Regel „{regel}“ wollte {zug}, aber diese Stellung gab es schon, und er steht zu gut für ein Remis. Deshalb {neu}:",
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
    "k.dauerschach": "Nicht {zug} (Regel „{regel}“): Der Gegner erzwingt Remis durch Wiederholung: {linie}",
    "k.rettet": "Nicht {zug} (Regel „{regel}“): Dieser Zug hält durch Wiederholung remis: {linie}",
    "k.verpasst": "Nicht {zug} (Regel „{regel}“): Dieser Zug bringt {punkte}: {linie}",
    "k.verpasstMatt": "Nicht {zug} (Regel „{regel}“): Dieser Zug setzt matt: {linie}",
    "k.stellung": "Nicht {zug} (Regel „{regel}“): {bauern} Bauern schlechter{gruende}.",
    "k.gruende": ", vor allem {liste}",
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
    "e.weg1": "geht 1 Punkt verloren",
    "e.weg": "gehen {n} Punkte verloren",
    "e.punkt1": "1 Punkt",
    "e.punkte": "{n} Punkte",
    "bt.zuerst": "Zuerst",
    "bt.aussortieren": "Züge aussortieren, solange andere übrig bleiben",
    "bt.ruhig": "Dann: der erste passende Zug",
    "bt.gleichstand": "Lässt eine Regel mehrere Züge zu",
    "bt.pruefung": "Zum Schluss: die Prüfung",
    "b.allgemein": "Regeln von oben nach unten durchgehen. Gespielt wird der erste Zug, den eine Regel vorgibt.",
    "b.allgemeinPruefung": "Regeln von oben nach unten durchgehen. Gespielt wird der erste Zug, den eine Regel vorgibt, wenn er die Prüfung ganz unten besteht.",
    "b.matt": "Matt in einem Zug spielen.",
    "b.mattDame": "Der Gegner hat nur noch den König: Matt mit König und Dame (Kasten verkleinern, König heranführen, nie patt).",
    "b.mattTurm": "Genauso das Matt mit König und Turm.",
    "b.drohtUngedeckt": "Was droht der Gegner? Eine ungedeckt angegriffene Figur wegziehen, decken oder den Angreifer schlagen. Matt verhindern.",
    "b.droht": "Was droht der Gegner? Droht Matt oder verliert man nach Figurenwerten Material: wegziehen, decken oder den Angreifer schlagen, je nachdem, was am wenigsten kostet.",
    "b.drohtAbzug": "Auch ein Abzugsschach, nach dem der Gegner etwas gewinnt, ist eine Drohung.",
    "b.schachSchlag": "Kombinationen: alle Schachs und Schlagzüge prüfen, ob einer gegen jede Antwort mindestens 2 Punkte gewinnt und mehr als einfaches Schlagen.",
    "b.gabel": "Ebenso Gabeln.",
    "b.spiessFesselungAbzug": "Ebenso Spieß, Fesselung und Abzug.",
    "b.ueberlastungHinlenkung": "Ebenso Überlastung und Hinlenkung.",
    "b.bauerKombi": "Kombinationen zählen schon ab 1 Punkt, also einem Bauern (eigene und die des Gegners).",
    "b.schlagen2a": "Schlagen, aber nur ohne Verlust nach Figurenwerten (Bauer 1, Läufer/Springer 3, Turm 5, Dame 9): Schlagen und Wiederschlagen auf dem Schlagfeld durchzählen.",
    "b.schlagen2": "Schlagen, aber nur ohne Verlust nach Figurenwerten (Bauer 1, Läufer/Springer 3, Turm 5, Dame 9): Schlagfolgen auch auf anderen Feldern durchrechnen, bis keiner mehr mit Gewinn schlagen kann.",
    "b.schlagenBauern": "Solange Springer oder Läufer zu Hause stehen: Bauern auf a, b, g, h nur schlagen, wenn sie eine Figur angreifen oder Freibauer sind. Ein eigener Bauer von c–f darf sie immer schlagen.",
    "b.umwandeln": "Bauern umwandeln, sobald es ohne Verlust geht.",
    "b.sicher": "Kein Zug, nach dem der Gegner Material gewinnt oder matt setzt. Geht das nicht, der Zug, der am wenigsten verliert.",
    "b.gegnerKombi": "Kein Zug, nach dem der Gegner eine Kombination spielen kann, die du selbst kennst.",
    "b.ungedeckt": "Kein Zug, nach dem mehr eigene Figuren ungedeckt stehen.",
    "b.bauernSchonen": "Keine neuen Doppel- oder isolierten Bauern (Freibauern ausgenommen).",
    "b.koenig": "Solange Damen auf dem Brett sind, zieht der König nur zur Rochade.",
    "b.zentrumFrei": "Solange Damen auf dem Brett sind: keine Figur direkt vor den eigenen d- oder e-Bauern stellen, der noch auf dem Ausgangsfeld steht.",
    "b.dame": "Die Dame zieht erst, wenn Springer und Läufer draußen sind.",
    "b.quadrat": "Bauernendspiel: kein Zug, nach dem der König einen gegnerischen Freibauern nicht mehr einholt.",
    "b.pendeln": "Mit mehr Material nicht abwarten: keinen Zug zurücknehmen, solange es einen anderen vernünftigen gibt.",
    "b.bauernEndspiel": "Bauernendspiel: Quadratregel (eigenen Freibauern laufen lassen, gegnerischen einholen), dann Opposition.",
    "b.eroeffnung": "Eröffnung: rochieren, die Mitte mit einem Bauern besetzen, Springer vor Läufer, jede Figur einmal, zweiter Mittelbauer. Danach Türme auf der freiesten Mittellinie doppeln.",
    "b.freibauerVor": "Freibauer (keine gegnerischen Bauern davor, auch nicht daneben): vorziehen.",
    "b.freibauerBlockade": "Gegnerischen Freibauern mit einem Springer blockieren.",
    "b.freibauerAbwehr": "Gegen Freibauern: Turm davor.",
    "b.bauernHolen": "Alle Figuren entwickelt: Bauern holen.",
    "b.l6plaene": "Pläne nach Silman: Springer auf einen Vorposten, Turm auf die offene Linie, dann auf die 7. Reihe.",
    "b.schwacherBauer": "Isolierten Bauern angreifen.",
    "b.mehrheit": "Ohne Damen die Bauernmehrheit vorziehen, danach mit dem Läuferpaar die Stellung öffnen.",
    "b.figurVerbessern": "Der Figur mit den wenigsten Feldern mindestens 3 Felder mehr geben.",
    "b.koenigMitte": "Sind die Damen weg: König zur Mitte.",
    "b.bauerKoenig": "Für die nächsten Bauernzüge gilt: Solange Damen da sind, bleiben die Bauern vor dem König stehen.",
    "b.bauerMitte": "Bauernzug in der Mitte (c–f).",
    "b.bauer": "Irgendein anderer Bauernzug.",
    "b.mitte": "Sonst: die Figur, die am meisten vom Rand zur Mitte kommt.",
    "b.l6aktiv": "Punkte entscheiden. Aktiv spielen: mehr Felder für die Figuren (×1).",
    "b.mitteTie": "Zug, der eine Figur am weitesten vom Rand zur Mitte bringt. Ist auch das gleich, entscheidet der Zufall.",
    "b.pruefung": "Prüfung: Hält der Regelzug? Alle Züge und Antworten bis zu {n} Halbzüge tief durchrechnen, danach Schlagfolgen bis zur Ruhe; gezählt werden nur Figurenwerte und Matt. Kostet der Zug Material oder verpasst er einen Gewinn, gehen die Regeln noch einmal von oben durch, nur mit Zügen, die bestehen. Vorn im Material keine Stellung wiederholen.",
    "b.pruefungStellung": "Prüfung: Hält der Regelzug? Alle Züge und Antworten bis zu {n} Halbzüge tief durchrechnen, danach Schlagfolgen bis zur Ruhe; gezählt werden Figurenwerte, Matt und die Stellung (Königssicherheit, Freibauern, Beweglichkeit der Figuren, Türme auf offenen Linien, Läuferpaar, Vorposten, Bauernstruktur). Ist der Zug um mehr als {nachsicht} Bauern schlechter als der beste, gehen die Regeln noch einmal von oben durch, nur mit Zügen, die bestehen. Wer besser steht, wiederholt keine Stellung.",
    "b.zufall": "Sonst: irgendein Zug.",
    "n.einziger": "Einziger Zug",
    "n.matt": "Matt",
    "n.mattAbwehr": "Was droht? Matt verhindern",
    "n.angreiferSchlagen": "Was droht? Angreifer schlagen",
    "n.wegziehen": "Was droht? Wegziehen",
    "n.decken": "Was droht? Decken",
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
    "n.l6": "Prinzip",
    "n.buch": "Eröffnung kennen",
    "r.einziger": "Es gibt nur diesen einen legalen Zug.",
    "r.matt": "Matt in einem Zug: immer zuerst prüfen.",
    "r.mattAbwehr": "Der Gegner drohte Matt auf {feld}. Dieser Zug verhindert es.",
    "r.angreiferSchlagen": "{bedroht} auf {feld} war bedroht. Der Angreifer wird geschlagen.",
    "r.wegziehen": "{bedroht} auf {feld} war bedroht und zieht weg nach {nach}.",
    "r.angreiferSchlagenAbzug": "Der Gegner drohte ein Abzugsschach nach {feld} mit Materialgewinn. Der Angreifer wird geschlagen.",
    "r.deckenAbzug": "Der Gegner drohte ein Abzugsschach nach {feld} mit Materialgewinn. {figur} {von}–{nach} verhindert es.",
    "r.decken": "{bedroht} auf {feld} war bedroht. {figur} {von}–{nach} deckt.",
    "r.mattDame": "Nur noch der König: Die Dame macht seinen Kasten kleiner ({vorher} → {nachher} Felder), ohne Patt.",
    "r.mattTurm": "Nur noch der König: Der Turm macht seinen Kasten kleiner ({vorher} → {nachher} Felder), ohne Patt.",
    "r.koenigHeran": "Der Kasten lässt sich gerade nicht verkleinern, also kommt der eigene König näher ({nach}).",
    "r.schlagen": "{figur} {von}–{nach} schlägt {opfer}; nach den Figurenwerten ohne Verlust.",
    "r.schlagen1": "Wenn du schlagen kannst, tu es: {figur} {von}–{nach} schlägt {opfer}.",
    "r.abtausch": "Vorn im Material, also tauschen: {figur} schlägt {opfer} auf {nach}.",
    "r.taktik": "{typ}: {figur} {von}–{nach} gewinnt gegen jede Antwort mindestens {punkte}.",
    "r.notfall": "Jeder Zug verliert etwas. Dieser verliert am wenigsten ({verlust}).",
    "r.rochade": "Früh rochieren: Der König kommt in die Ecke, der Turm zur Mitte.",
    "r.mittelbauer": "Die Mitte mit einem Bauern besetzen: {von}–{nach}.",
    "r.springer": "Springer vor Läufer, jede Figur einmal: {von}–{nach}.",
    "r.laeufer": "Läufer entwickeln, jede Figur einmal: {von}–{nach}.",
    "r.tuermeDoppeln": "Eröffnung fertig: Türme auf der freiesten Mittellinie ({linie}) doppeln.",
    "r.koenigMitte": "Die Damen sind weg, also darf der König zur Mitte ({nach}).",
    "r.figurVerbessern": "Nichts Bestimmtes zu tun: {figur} hatte die wenigsten Felder ({vorher}) und bekommt auf {nach} {nachher}.",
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
    "r.l6": "Beste Punktzahl nach den Prinzipien, vor allem „{prinzip}“.",
    "r.buch": "Eröffnung kennen: {linien} benannte Eröffnungslinien gehen durch diesen Zug.",
    "tausch": "(Abtausch: Material bleibt gleich.)",
    "gleich": "{n} Züge waren gleich gut, „Zur Mitte“ und die feste Reihenfolge entschieden.",
    "auchMoeglich": "Nach dieser Regel ebenso möglich: {zuege}.",
    "gleichZufall": "{n} Züge waren gleich gut, „Zur Mitte“ und der Zufall entschieden.",
    "n.plan": "Plan",
    "r.plan.vorposten": "Plan „Vorposten“: Springer nach {ziel}. Dort deckt ihn ein Bauer, und kein gegnerischer Bauer kann ihn je vertreiben.",
    "r.plan.vorpostenWeg": "Plan „Vorposten“: Springer in {zuege} Zügen nach {ziel}, das ist der erste Schritt. Dort deckt ihn ein Bauer, und kein gegnerischer Bauer kann ihn je vertreiben.",
    "r.plan.offeneLinie": "Plan „Offene Linie“: Turm auf die offene {linie}-Linie – dort hat er freie Bahn bis in die gegnerische Stellung.",
    "r.plan.siebteReihe": "Plan „7. Reihe“: Turm auf die 7. Reihe, dort stehen gegnerische Bauern oder der König.",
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
    "l6wahl": "Diese Regel erlaubte {aus} Züge; nach den Prinzipien war dieser am besten, vor allem „{prinzip}“.",
    "b.schlagen1": "Wenn du schlagen kannst, tu es.",
    "b.freibauerSchutz": "Eigenen Freibauern schützen: Turm dahinter oder König daneben.",
    "b.bauernAngreifen": "Im Endspiel Bauern angreifen, die danach öfter angegriffen als gedeckt sind.",
    "b.abtausch": "Hinten im Material: nicht tauschen. Vorn: tauschen.",
    "b.l6mitte": "Mitte kontrollieren: d4, e4, d5, e5 angreifen oder besetzen (×3).",
    "b.l6tuerme": "Türme auf offene und halboffene Linien und die 7. Reihe (×4).",
    "b.l6koenig": "König sichern: rochieren, Bauern vor dem König stehen lassen (×5).",
    "b.l6bauern": "Keine Doppel- oder isolierten Bauern (×4).",
    "b.l6drohung": "Extrapunkte für Schach (+3) und Mattdrohung (+9).",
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
    "p.aktiv": "Play actively",
    "p.mitte": "Control the center",
    "p.tuerme": "Rooks on open files",
    "p.koenig": "King safety",
    "p.bauern": "Healthy pawn structure",
    "p.drohung": "Give check or threaten mate",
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
    "s.plaene": "Principles and plans",
    "s.abwaegen": "Weighing the position",
    "s.streng": "Strictly verified",
    "n.pruefung": "Verification",
    "r.pruefung": "No other move does as well in the verification.",
    "r.pruefungMehrere": "{zahl} moves pass the verification; at first sight this one loses the least.",
    "r.pruefungWdh": "No other move keeps the material without repeating.",
    "e.verliert": "Rule “{regel}” wanted {zug}, but after {linie} {punkte}. Therefore {neu}:",
    "e.verliertRest": "Rule “{regel}” wanted {zug}, but after {linie} {punkte}, with {neu} only {rest}. Therefore {neu}:",
    "e.matt": "Rule “{regel}” wanted {zug}, but after {linie} it is checkmate. Therefore {neu}:",
    "e.patt": "Rule “{regel}” wanted {zug}, but after {linie} it is stalemate. Therefore {neu}:",
    "e.wiederholung": "Rule “{regel}” wanted {zug}, but that repeats a position, and it stands too well for a draw. Therefore {neu}:",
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
    "k.dauerschach": "Not {zug} (rule “{regel}”): the opponent forces a draw by repetition: {linie}",
    "k.rettet": "Not {zug} (rule “{regel}”): this move holds a draw by repetition: {linie}",
    "k.verpasst": "Not {zug} (rule “{regel}”): this move gains {punkte}: {linie}",
    "k.verpasstMatt": "Not {zug} (rule “{regel}”): this move forces mate: {linie}",
    "k.stellung": "Not {zug} (rule “{regel}”): {bauern} pawns worse{gruende}.",
    "k.gruende": ", mainly {liste}",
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
    "e.weg1": "1 point is lost",
    "e.weg": "{n} points are lost",
    "e.punkt1": "1 point",
    "e.punkte": "{n} points",
    "bt.zuerst": "First",
    "bt.aussortieren": "Rule out moves as long as others remain",
    "bt.ruhig": "Then: the first move that fits",
    "bt.gleichstand": "If a rule allows several moves",
    "bt.pruefung": "Finally: the verification",
    "b.allgemein": "Go through the rules from top to bottom. The first move a rule gives is played.",
    "b.allgemeinPruefung": "Go through the rules from top to bottom. The first move a rule gives is played if it passes the verification at the very bottom.",
    "b.matt": "Play mate in one.",
    "b.mattDame": "The opponent has only the king left: mate with king and queen (shrink the box, bring the king, never stalemate).",
    "b.mattTurm": "Likewise the mate with king and rook.",
    "b.drohtUngedeckt": "What is the opponent threatening? Move an attacked, undefended piece away, defend it or take the attacker. Stop mates.",
    "b.droht": "What is the opponent threatening? If mate is threatened or you would lose material by piece values: move away, defend or take the attacker, whichever costs least.",
    "b.drohtAbzug": "A discovered check that lets the opponent win something counts as a threat too.",
    "b.schachSchlag": "Combinations: check every check and capture to see if one wins at least 2 points against every reply, and more than a plain capture.",
    "b.gabel": "Likewise forks.",
    "b.spiessFesselungAbzug": "Likewise skewers, pins and discovered attacks.",
    "b.ueberlastungHinlenkung": "Likewise overloading and deflection.",
    "b.bauerKombi": "Combinations already count from 1 point, i.e. one pawn (yours and the opponent’s).",
    "b.schlagen2a": "Capture, but only without losing material by piece values (pawn 1, bishop/knight 3, rook 5, queen 9): count captures and recaptures on the capture square.",
    "b.schlagen2": "Capture, but only without losing material by piece values (pawn 1, bishop/knight 3, rook 5, queen 9): calculate capture sequences, also on other squares, until nobody can capture with a gain.",
    "b.schlagenBauern": "While knights or bishops are still at home: capture pawns on the a, b, g, h files only if they attack a piece or are passed. Your own pawn from the c–f files may always take them.",
    "b.umwandeln": "Promote a pawn as soon as it costs nothing.",
    "b.sicher": "No move after which the opponent wins material or mates. If that is impossible, the move that loses least.",
    "b.gegnerKombi": "No move after which the opponent can play a combination you know yourself.",
    "b.ungedeckt": "No move after which more of your pieces stand undefended.",
    "b.bauernSchonen": "No new doubled or isolated pawns (passed pawns excepted).",
    "b.koenig": "While queens are on the board, the king moves only to castle.",
    "b.zentrumFrei": "While queens are on the board: no piece right in front of your own d- or e-pawn that is still on its starting square.",
    "b.dame": "The queen moves only once knights and bishops are out.",
    "b.quadrat": "Pawn endgame: no move after which the king can no longer catch an enemy passed pawn.",
    "b.pendeln": "When ahead in material, do not wait: no move is taken back while there is another reasonable one.",
    "b.bauernEndspiel": "Pawn endgame: rule of the square (run your passed pawn, catch the enemy one), then opposition.",
    "b.eroeffnung": "Opening: castle, occupy the center with a pawn, knights before bishops, each piece once, second center pawn. Then double the rooks on the most open center file.",
    "b.freibauerVor": "Passed pawn (no enemy pawns in front of it, not even next to it): push it.",
    "b.freibauerBlockade": "Blockade an enemy passed pawn with a knight.",
    "b.freibauerAbwehr": "Against passed pawns: rook in front.",
    "b.bauernHolen": "All pieces developed: grab pawns.",
    "b.l6plaene": "Silman’s plans: knight to an outpost, rook to the open file, then to the 7th rank.",
    "b.schwacherBauer": "Attack an isolated pawn.",
    "b.mehrheit": "Without queens, push the pawn majority; after that, open the position with the bishop pair.",
    "b.figurVerbessern": "Give the piece with the fewest squares at least 3 more squares.",
    "b.koenigMitte": "Once the queens are gone: king to the center.",
    "b.bauerKoenig": "For the pawn moves below: while queens are on the board, the pawns in front of the king stay put.",
    "b.bauerMitte": "Pawn move in the center (c–f).",
    "b.bauer": "Any other pawn move.",
    "b.mitte": "Otherwise: the piece that gets furthest from the edge toward the center.",
    "b.l6aktiv": "Points decide. Play actively: more squares for the pieces (×1).",
    "b.mitteTie": "The move that brings a piece furthest from the edge toward the center. If that is equal too, chance decides.",
    "b.pruefung": "Verification: does the rule’s move hold up? Calculate all moves and replies up to {n} plies deep, then capture sequences until quiet; only piece values and mate count. If the move loses material or misses a win, go through the rules again from the top, using only moves that pass. When ahead in material, don’t repeat a position.",
    "b.pruefungStellung": "Verification: does the rule’s move hold up? Calculate all moves and replies up to {n} plies deep, then capture sequences until quiet; piece values, mate and the position count (king safety, passed pawns, mobility of the pieces, rooks on open files, bishop pair, outposts, pawn structure). If the move is more than {nachsicht} pawns worse than the best one, go through the rules again from the top, using only moves that pass. When better, don’t repeat a position.",
    "b.zufall": "Otherwise: any move.",
    "n.einziger": "Only move",
    "n.matt": "Checkmate",
    "n.mattAbwehr": "What is threatened? Stop the mate",
    "n.angreiferSchlagen": "What is threatened? Take the attacker",
    "n.wegziehen": "What is threatened? Move away",
    "n.decken": "What is threatened? Defend",
    "n.mattDame": "Mate with king and queen",
    "n.mattTurm": "Mate with king and rook",
    "n.koenigHeran": "Bring the king closer",
    "n.schlagen": "Capture",
    "n.abtausch": "Trade when ahead",
    "n.taktik": "Tactic",
    "n.notfall": "Smallest loss",
    "n.rochade": "Opening: castle early",
    "n.mittelbauer": "Opening: occupy the center",
    "n.springer": "Opening: knights first",
    "n.laeufer": "Opening: bishops",
    "n.tuermeDoppeln": "Double the rooks",
    "n.koenigMitte": "King to the center",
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
    "n.mitte": "Toward the center",
    "n.zufall": "Any move",
    "n.l6": "Principle",
    "n.buch": "Know your opening",
    "r.einziger": "This is the only legal move.",
    "r.matt": "Mate in one: always check this first.",
    "r.mattAbwehr": "The opponent threatened mate on {feld}. This move stops it.",
    "r.angreiferSchlagen": "The {bedroht} on {feld} was attacked. The attacker gets captured.",
    "r.wegziehen": "The {bedroht} on {feld} was attacked and moves away to {nach}.",
    "r.angreiferSchlagenAbzug": "The opponent threatened a discovered check (piece to {feld}) that wins material. The attacker gets captured.",
    "r.deckenAbzug": "The opponent threatened a discovered check (piece to {feld}) that wins material. {figur} {von}–{nach} prevents it.",
    "r.decken": "The {bedroht} on {feld} was attacked. {figur} {von}–{nach} defends it.",
    "r.mattDame": "Only the king is left: the queen shrinks its box ({vorher} → {nachher} squares) without stalemate.",
    "r.mattTurm": "Only the king is left: the rook shrinks its box ({vorher} → {nachher} squares) without stalemate.",
    "r.koenigHeran": "The box cannot shrink right now, so the own king comes closer ({nach}).",
    "r.schlagen": "{figur} {von}–{nach} captures a {opfer}; by the piece values without losing material.",
    "r.schlagen1": "If you can capture, do it: {figur} {von}–{nach} takes a {opfer}.",
    "r.abtausch": "Ahead in material, so trade: {figur} takes the {opfer} on {nach}.",
    "r.taktik": "{typ}: {figur} {von}–{nach} wins at least {punkte} against every reply.",
    "r.notfall": "Every move loses something. This one loses the least ({verlust}).",
    "r.rochade": "Castle early: the king goes to the corner, the rook toward the center.",
    "r.mittelbauer": "Occupy the center with a pawn: {von}–{nach}.",
    "r.springer": "Knights before bishops, each piece once: {von}–{nach}.",
    "r.laeufer": "Develop a bishop, each piece once: {von}–{nach}.",
    "r.tuermeDoppeln": "Opening done: double the rooks on the most open center file ({linie}).",
    "r.koenigMitte": "The queens are gone, so the king may go to the center ({nach}).",
    "r.figurVerbessern": "Nothing specific to do: the {figur} had the fewest squares ({vorher}) and gets {nachher} on {nach}.",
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
    "r.mitte": "No rule gives a move: the piece that gets furthest from the edge toward the center.",
    "r.zufall": "No rule gives a move: any move.",
    "r.l6": "Best score by the principles, mostly “{prinzip}”.",
    "r.buch": "Know your opening: {linien} named opening lines go through this move.",
    "tausch": "(Trade: material stays equal.)",
    "gleich": "{n} moves were equally good; “toward the center” and the fixed order decided.",
    "auchMoeglich": "Also possible under this rule: {zuege}.",
    "gleichZufall": "{n} moves were equally good; “toward the center” and chance decided.",
    "n.plan": "Plan",
    "r.plan.vorposten": "Plan “outpost”: knight to {ziel}. A pawn defends it there, and no enemy pawn can ever chase it away.",
    "r.plan.vorpostenWeg": "Plan “outpost”: knight to {ziel} in {zuege} moves, this is the first step. A pawn defends it there, and no enemy pawn can ever chase it away.",
    "r.plan.offeneLinie": "Plan “open file”: rook to the open {linie}-file, where it has a free path into the enemy position.",
    "r.plan.siebteReihe": "Plan “7th rank”: rook to the 7th rank, where enemy pawns or the king stand.",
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
    "a.mitteMehr": "More control of the center.",
    "a.mitteWeniger": "Less control of the center.",
    "a.aktiver": "{figur} is more active: {vorher} → {nachher} squares.",
    "a.passiver": "{figur} is more passive: {vorher} → {nachher} squares.",
    "a.dameFrueh": "Queen out early while knights and bishops are still at home.",
    "a.droht": "You threaten to win the {opfer} on {feld}.",
    "a.laeuferpaarWeg": "Gave up the bishop pair.",
    "l6wahl": "This rule allowed {aus} moves; by the principles this one was best, mostly “{prinzip}”.",
    "b.schlagen1": "If you can capture, do it.",
    "b.freibauerSchutz": "Protect your passed pawn: rook behind it or king next to it.",
    "b.bauernAngreifen": "In the endgame, attack pawns that are then attacked more often than defended.",
    "b.abtausch": "Behind in material: avoid trades. Ahead: trade.",
    "b.l6mitte": "Control the center: attack or occupy d4, e4, d5, e5 (×3).",
    "b.l6tuerme": "Rooks on open and half-open files and the 7th rank (×4).",
    "b.l6koenig": "King safety: castle, keep the pawns in front of the king (×5).",
    "b.l6bauern": "No doubled or isolated pawns (×4).",
    "b.l6drohung": "Extra points for a check (+3) and a mate threat (+9).",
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
  return s;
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
/** Überschrift eines Teils des Regelblatts (BLATT[i].teil) */
export const blattTeil = (teil: BlattTeil, lang: Sprache = 'en') => text('bt.' + teil, lang);
const komma = (n: number, lang: Sprache) => (lang === 'de' ? n.toFixed(1).replace('.', ',') : n.toFixed(1));
/** Text einer Zeile des Regelblatts (BLATT[i].id) auf Stufe nr */
export const blattText = (id: string, nr: number, lang: Sprache = 'en') => text('b.' + id, lang, { n: stufe(nr).pruefTiefe ?? 0, nachsicht: komma((stufe(nr).nachsicht ?? 0) / 100, lang) });

const punkteText = (n: number, art: 'weg' | 'punkte', lang: Sprache) => (n === 1 ? text(art === 'weg' ? 'e.weg1' : 'e.punkt1', lang) : text('e.' + art, lang, { n }));

/** Begründung des Zugs in einem Satz (oder zwei) */
export function erklaere(e: Entscheidung, lang: Sprache = 'en'): string {
  const p: Record<string, string | number> = { ...e.p };
  if (p.gplan) p.gplan = text('gp.' + p.gplan, lang);
  for (const k of ['figur', 'opfer', 'bedroht', 'gfigur']) if (p[k]) p[k] = text('fig.' + p[k], lang);
  if (p.typ) p.typ = text('t.' + p.typ, lang);
  if (e.regel === 'taktik') p.punkte = punkteText(Number(p.gewinn), 'punkte', lang);
  if (p.prinzip) p.prinzip = text('p.' + p.prinzip, lang);
  if (p.fluegel) p.fluegel = text('fl.' + p.fluegel, lang);
  if (e.regel === 'pruefung') {
    const art = e.pruefung?.art === 'wiederholung' ? 'Wdh' : Number(e.p.zahl) > 1 ? 'Mehrere' : '';
    return einwandText(e, lang) + ' ' + text('r.pruefung' + art, lang, p);
  }
  // droht ein Abzugsschach, steht auf dem Zielfeld noch nichts, das angegriffen wäre
  const abzug = e.p.bedroht === '' && (e.regel === 'decken' || e.regel === 'angreiferSchlagen') ? 'Abzug' : '';
  let s = text('r.' + (e.regel === 'schlagen' && e.p.l1 ? 'schlagen1' : e.regel === 'plan' ? 'plan.' + e.p.plan + (e.p.plan === 'vorposten' && Number(e.p.zuege) > 1 ? 'Weg' : '') : e.regel === 'freibauerVor' && e.move.promotion ? 'umwandeln' : e.regel + abzug), lang, p);
  if (e.regel === 'schlagen' && e.p.tausch) s += ' ' + text('tausch', lang);
  if (e.p.aus && e.regel !== 'l6') s += ' ' + text('l6wahl', lang, p);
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
    bauern: komma(w.punkte, lang),
    gruende: w.merkmale?.length ? text('e.gruende', lang, { liste: w.merkmale.map((g) => text('g.' + g, lang)).join(', ') }) : '',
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
  if (e.regel !== 'l6') delete p.aus;
  return erklaere({ ...e, p, gleich: 1, auch: [] }, lang);
}
