# Horsey Analytics – Anleitung

Ein Programm mit eigenem Fenster für **Trainer**, **Repertoire** (Reiter, hieß bis 08.12. „Builder“: Editor, Stellungen (neue, seltene, schlechte, Fallen), Prüfen, Merger, Auswertung, Ableiten, Gegner), **Partien-Check**, **Export**. En Croissant wird nicht mehr gebraucht.
Kein Browser-Tab, kein Konsolenfenster und keine Einstellungen mehr im Editor.

## Einrichten (einmalig)

1. Kopiere `Horsey Analytics.pyw` in deinen Ordner `Skripte` (dorthin, wo die bisherigen Dateien liegen) und ersetze
   die alte Fassung. **Das ist die einzige Programmdatei** – Partien-Check, Repertoire-Check und Repertoire-Builder
   stecken darin. Die früheren Einzeldateien `lichess_check.py`, `repertoire_check.py`, `repertoire_builder.py`
   (und ggf. noch `repertoire_bauer.py`, `Schach-Werkzeuge.pyw`) kannst du löschen.

   Im selben Ordner wie bisher findet das Programm deine Einstellungen, gespeicherten Partien, Bewertungen, Berichte,
   den Datenordner und deine Ignorierliste wieder. Seit Dezember 2026 tragen die Dateien und Ordner, die das Programm
   anlegt, englische Namen; vorhandene werden beim ersten Start automatisch umbenannt (siehe „Sprache und Dateinamen“).
2. Für ein **echtes Programmfenster** einmal in der Eingabeaufforderung eingeben:
   ```
   pip install pywebview
   ```
   Das ist optional. Ohne pywebview öffnet sich ein eigenes Edge-Fenster im App-Modus, ohne Tabs und ohne Adressleiste.
   Das sieht fast genauso aus. Falls Smart App Control pywebview blockiert, nimmt das Programm automatisch Edge.
3. **Symbol:** Beim Start legt das Programm eine Verknüpfung „Horsey Analytics“ mit dem Springer-Symbol neben die
   `.pyw` und ins Startmenü. Eine `.pyw`-Datei selbst zeigt im Explorer immer das Python-Symbol – das lässt sich nicht
   ändern. Am besten über die Verknüpfung starten und das laufende Programm an die Taskleiste anheften (eine früher
   angeheftete Fassung vorher lösen), dann zeigt auch die Taskleiste den Springer.
   **Python aus dem Microsoft Store:** Windows leitet dann alles, was Python unter AppData schreibt, in einen privaten
   Paketordner um. Das Startmenü sieht so angelegte Verknüpfungen nicht – deshalb dort die Verknüpfung neben der `.pyw`
   per Rechtsklick „An Start anheften“ bzw. „An Taskleiste anheften“. Die lokalen Daten liegen dann unter
   `%LOCALAPPDATA%\Packages\PythonSoftwareFoundation…\LocalCache\Local\RepertoireTools`; der genaue Pfad steht beim
   Start im Protokoll („Lokale Daten“). Mit Python von python.org gibt es diese Umleitung nicht; beim Wechsel kopiert das
   Programm die Daten aus dem Paketordner einmalig an den normalen Ort (pywebview und chess dann neu installieren).
4. **Repertoire-Ordner** (Einstellungen › Allgemein) **und Stockfish** (Einstellungen › Stockfish):
   - *Repertoire-Ordner*: der Ordner mit deinen Repertoire-PGNs. Hast du bisher En Croissant genutzt, trägt das Programm
     beim ersten Start dessen Ordner hier ein – es ändert sich also nichts.
   - *Stockfish herunterladen* holt die offizielle Windows-Version von stockfishchess.org nach
     `%LOCALAPPDATA%\RepertoireTools\stockfish` (rund 100 MB). Ein vorhandener Stockfish (z. B. im Engine-Ordner von
     En Croissant) wird weiter gefunden.

## Repertoire-Ordner (ohne En Croissant)

- Jede `.pgn` im **Repertoire-Ordner** (auch in Unterordnern) zählt als Repertoire – außer den Dateien „Repertoire-Builder …“,
  den Kopien „(without rare)“/„(ohne seltene)“ und Dateien, die laut En-Croissant-`.info` keine Repertoires sind (z. B.
  Partiensammlungen).
- Die **Farbe** steht am besten im PGN-Kopf: `[Orientation "white"]` bzw. `[Orientation "black"]`. Fehlt sie, wird sie
  geraten; im Repertoire-Builder lässt sie sich mit ⇄ ändern. Für ein neues Repertoire genügt eine leere Datei.
- **Repertoire-Builder:** Gewählte Züge werden sofort in die zuständige Repertoire-Datei geschrieben – angehängt an die
  letzte Stellung des Wegs, die die Datei schon kennt (auch über Zugumstellung), mit Kommentar „neu (Repertoire-Builder,
  Datum)“. Vorher wird eine Sicherungskopie in `repertoire_builder_data\backups` angelegt. „↶“ nimmt einen Zug nur im
  Builder zurück, nicht aus der Datei.
- Partien-Check, Prüfen, „ohne seltene Linien“, Stellungssuche und Sicherungskopien arbeiten mit demselben Ordner.
- Die Dateien sollten beim Ändern nicht gleichzeitig in einem anderen Schachprogramm geöffnet sein.

## Wo die Daten liegen

**Ordner für deine Dateien** (Optionen → Allgemein, seit 7. Dezember 2026): Alles, was du selbst öffnest, liegt in einem
Ordner mit Unterordnern – `Repertoires` (wenn kein eigener Repertoire-Ordner eingetragen ist), `Exports\Reports`
(PDF-Report), `Exports\Tactics` (Taktiken als PGN), `Analyses` (jede gespeicherte Analyse als PGN) und
`Repertoire Backups` (wenn kein eigener Sicherungsordner eingetragen ist). Leer = Programmordner. Beim Wechsel werden
vorhandene Exporte und Sicherungen einmalig hineinkopiert; die alten bleiben liegen. Das frühere Feld „Ordner für
Berichte und Daten“ heißt jetzt „Ordner für Programmdaten“ und enthält nur noch interne Daten.

Seit Dezember 2026 liegen Berichte, Lernstände (Trainer, Taktik, kritische Stellungen, Gegner), der Datenordner des
Repertoire-Builders und das Protokoll **lokal** unter `%LOCALAPPDATA%\RepertoireTools\data` – schneller und ohne
Sync-Konflikte, wenn das Programm in Google Drive liegt. Beim ersten Start **kopiert** das Programm die vorhandenen Dateien
dorthin; die alten im Programmordner bleiben liegen und können gelöscht werden, sobald alles läuft. Im Programmordner
bleiben nur `Horsey Analytics.pyw`, die Einstellungen (`repertoire_tools_settings.json`), die Verknüpfung und die
Sicherungskopien („Repertoire Backups“). Hattest du unter „Ordner für Berichte und Daten“ einen eigenen Ordner (nicht den
Programmordner) eingetragen, bleibt der. Hinweis: Der Trainer-Lernstand wird damit nicht mehr über Drive zwischen
mehreren PCs abgeglichen.

## Sprache und Dateinamen

- **Sprache:** Einstellungen › Darstellung › „Sprache / Language“: *Automatisch* (folgt der Windows-Sprache), *Deutsch*
  oder *English*. Gilt für die ganze Oberfläche, die Berichte, die Hilfe und die „?“-Erklärungen. Eine englische
  Anleitung liegt als `MANUAL.md` bei.
- **Englische Datei- und Ordnernamen:** Was das Programm anlegt, heißt seit Dezember 2026 englisch. Beim ersten Start
  werden vorhandene Dateien umbenannt, gelöscht wird nichts. Ist eine Datei gerade geöffnet, bleibt der alte Name bis zum
  nächsten Start. Die wichtigsten:

  | bisher | jetzt |
  |---|---|
  | `schach_werkzeuge_einstellungen.json` | `repertoire_tools_settings.json` |
  | `schach_werkzeuge_protokoll.txt` | `repertoire_tools_log.txt` |
  | `repertoire_builder_daten` (darin `partien.pgn`, `eroeffnungen.json`, `sicherungen` …) | `repertoire_builder_data` (`games.pgn`, `openings.json`, `backups` …) |
  | `Repertoire-Sicherungen` | `Repertoire Backups` |
  | `Repertoire-Builder Weiss/Schwarz.pgn` | `Repertoire-Builder White/Black.pgn` |
  | `lichess_check_<Name>_daten.json`, `…_dauer.json`, `…_auswertung.cache` | `…_data.json`, `…_duration.json`, `…_analysis.cache` |
  | `lichess_rating_verlauf.json`, `lichess_studien.json` | `lichess_rating_history.json`, `lichess_studies.json` |
  | `repertoire_check_verlauf.json`, `repertoire_check_ignorieren.txt` | `repertoire_check_history.json`, `repertoire_check_ignore.txt` |
  | `Sicherungen` (im Ausgabeordner) | `Backups` |
  | `%LOCALAPPDATA%\SchachWerkzeuge` | `%LOCALAPPDATA%\RepertoireTools` |

  Deine eigenen Repertoire-Dateien werden **nicht** umbenannt. Hast du unter „Ordner für Sicherungen“ einen eigenen
  Ordner eingetragen, bleibt der ebenfalls, wie er ist.

## Starten und Beenden

- **Starten:** Doppelklick auf `Horsey Analytics.pyw`.
- **Beenden:** Fenster mit ✕ schließen – das beendet das Programm regulär (Daten werden gesichert, Stockfish beendet). Nur im Edge-Ersatzfenster gibt es zusätzlich unten links „Beenden“.
- Ein zweiter Doppelklick öffnet nur ein weiteres Fenster zum laufenden Programm.

## Die Reiter

**Hilfe:** eigener Reiter mit Einführung für neue Nutzer. Die kleinen „?“-Knöpfe im Programm zeigen per Klick eine
kurze Erklärung und springen von dort zum passenden Abschnitt der Hilfe.

**Repertoire-Builder:** wie bisher. Beim Start werden im Hintergrund neue Partien geladen.
Schwelle und Vorausschau stellst du oben in der Kopfzeile ein; „Repertoire-Dateien ▾“ und
„Statistik-Grundlage ▾“ klappen dort als Menü auf. Unter
„Repertoire-Dateien“ hakst du beliebig viele Repertoires aus dem Repertoire-Ordner an, mehrere pro Farbe werden zusammengelegt.
Die Vorschläge werden nach Repertoire-Datei sortiert. Welche Datei zuständig ist, ergibt sich aus ihrem Anfang:
Beginnen alle Linien einer Datei mit denselben Zügen bis zu deinem ersten eigenen Zug (z. B. „1.e4 c5“ in
„Sizilianisch“), bekommt sie nur Stellungen dahinter. Eine Datei, die schon beim ersten Zug verzweigt (z. B. dein
allgemeines Schwarz-Repertoire mit 1.e4 und 1.d4), bekommt alles Übrige, also auch 1.d3 oder 1.c4.
Stockfish-Bewertungen und -Vorschläge werden dauerhaft gespeichert und nur durch tiefere Rechnungen ersetzt.
Ob nach Zeit oder Rechentiefe begrenzt wird, stellst du unter Einstellungen → Repertoire-Builder ein. Mit
„Stockfish: … fehlen · durchrechnen“ (oben rechts) bewertet Stockfish einmal alle Stellungen, die noch fehlen oder nur
flacher gerechnet sind. Abbrechen geht jederzeit, Fertiges bleibt gespeichert.

**Partien-Check**
- *Prüfen*: neue Partien laden, mit Lichess-Bewertungen, Stockfish und neuer Auswertung. Die Optionen daneben
  ersetzen die früheren Befehle `--neu-pruefen`, `--tage`, `--ohne-stockfish`, `--bewertungen-neu` und `--offline`.
- *Repertoires*: Häkchen pro Repertoire-Datei, gegen welche geprüft wird. „Übernehmen“ prüft die gespeicherten
  Partien sofort neu (ohne neue zu laden); die Auswahl gilt auch für spätere Prüfungen.
- *Zeitraum*: grenzt die Statistiken (Neuerungen, Stellungen, Bewertung, Verlauf) auf bestimmte Monate ein.
  „Übernehmen“ baut die Auswertung neu; die Partienliste zeigt weiter alle Partien. Beginnt der Zeitraum vor deiner
  ältesten gespeicherten Partie, werden die älteren Partien von Lichess nachgeladen (der allererste Lauf holt nur die
  letzten 100).
- *Abbrechen* erscheint, solange Stockfish rechnet. Das wirkt wie früher Strg+C: Fertige Partien sind gespeichert,
  und der Rest kommt beim nächsten Lauf dran.
- Das Feld *Zugfolge* filtert die Partienliste auf Partien, die mit der eingegebenen Zugfolge beginnen.
- Der Bericht erscheint direkt darunter, aufgeteilt in Reiter: Partien, Neuerungen & Repertoire-Ende, Stellungen,
  Bewertung und Verlauf & Ausbeute. Nach einem Schnelllauf steht „Partien“ vorne. Links zu Lichess öffnen sich in
  einem eigenen Fenster. Je Partie: Klick aufs Diagramm öffnet Lichess, Symbol-Knöpfe öffnen die ganze Partie im
  Analysebrett bzw. die Stelle im Editor. Bei „Neuerungen & Repertoire-Ende“ öffnet ein Klick aufs Diagramm den Editor.

**Prüfen** (Unter-Reiter im Repertoire-Builder, früher eigener Reiter „Repertoire-Check“)
- *Repertoires prüfen*, optional mit verteilten Gegnerzügen (früher `--alle`). Geprüft werden alle Dateien einer Farbe
  zusammen (auch Zugumstellungen zwischen Dateien); *Repertoires ▾* wählt die Dateien (wird gemerkt).
- *Lücken füllen*, *Zugumstellungen aus Partien übernehmen* (nur Fälle, in denen der Gegner eine andere Zugfolge
  wählte und du selbst nicht vom Repertoire abgewichen bist) und *Eröffnungsnamen entfernen* ändern deine
  Repertoire-Dateien. Eine Sicherungskopie wird wie immer angelegt.
- *Ignorieren*: Nummern der Funde (#1, #2 … im Bericht) eintragen.
- „Fehlende Linien ergänzen aus PGN“ gibt es nicht mehr – dafür ist der Merger da. Die Lichess-Studie steht jetzt im Reiter Export.

**Stellungen** (Unter-Reiter im Repertoire, seit 08.12. abends; ersetzt „Neue Stellungen“ und „Seltene Stellungen“):
oben drei Kategorien per Klick – *Neue* (dir fehlt ein Zug), *Seltene* (kaum zu erwarten) und *Schwache* (laut Stockfish:
dein Zug mindestens 10 Prozentpunkte Gewinnchance schlechter als der beste, oder Linien-Ende mit höchstens 40 % – beides oben
einstellbar; *Mit Stockfish prüfen* bewertet jede Stellung am Zug und jedes Linien-Ende je 0,3 s, Abbrechen behält alles,
Daten in `repertoire_bad.json`). Aufbau wie der Editor: Liste links, Brett mit Zugwerkzeugen, Stockfish und Datenbank rechts,
unten rechts die Infos zur Kategorie und die Linien des Entwurfs. Gezogene Züge kommen **nicht** sofort ins Repertoire,
sondern in einen Entwurf (✎, bleibt gespeichert in `repertoire_positions.json`); *Übernehmen* schreibt eine Linie in die
Datei derselben Farbe, die den Anfang schon kennt (mit Sicherung), *Alle Linien übernehmen*, *Entwurf verwerfen*.
× ignoriert eine Stellung (unten unter „Ignoriert“, ↺ holt zurück). Tasten: Bild↑/Bild↓ vorige/nächste Stellung,
←/→, ↑/↓, Leertaste Stockfish, Strg+Z, Entf, F, A, E. Die Kopfleiste der Kategorie (Aufnehmen ab, Repertoire-Dateien,
Statistik-Grundlage bzw. Grenzen der seltenen Stellungen) steht über der Liste.

**Fallen** (Stellungen › Fallen, 08.12. abends): Stellungen deines Repertoires, in denen der Gegner am Zug ist und laut
Lichess-Datenbank (Filter wie im Editor) oft einen Zug spielt, der laut Stockfish klar schlecht ist. *Fallen suchen* (je
0,3 s, abbrechbar, `repertoire_traps.json`); Grenzen *Gegnerzug ab* (Std. 10 %) und *verliert mind.* (Std. 15 Pp).
Geübt im **Trainer › Fallen**: Linie samt Patzer wird vorgespielt, du findest die Bestrafung (Repertoire-Antwort, sonst
Stockfish).

**Musterpartien** (unter der Lichess-Datenbank in Editor, Analysebrett und Stellungen; am Ende einer Linie im Editor von
selbst offen): bekannteste Meisterpartien durch die Stellung (Lichess-Meisterdatenbank); Klick öffnet sie im Analysebrett
an dieser Stellung.

**Chess.com** (08.12. abends): Optionen → Allgemein → *Chess.com-Name*. Der Partien-Check lädt dann auch die
Chess.com-Partien (öffentliche API, kein Token; erster Lauf die letzten 100) und prüft sie wie die Lichess-Partien; Link
und Diagramm führen zu Chess.com, bewertet wird mit Stockfish. Startseite: Rating umschaltbar Lichess/Chess.com
(Chess.com-Werte aus den Partien), *Tempi ▾* wählt die gezeigten Tempi.

**Partien-Check neu prüfen**: Gespeicherte Partien werden nur noch neu geprüft, wenn sich das Repertoire oder die Auswahl
geändert hat – dann automatisch. Der Schalter „gespeicherte Partien neu prüfen“ ist deshalb weg.

**Lichess-Studie aller Repertoires** (Export): unterste Zeile *Alle Repertoires* – alle Dateien als Kapitel einer Studie
(Weiß zuerst; „Datei: Kapitel“ bei mehreren Kapiteln; höchstens 64).

**Endspiele › Art**: im Filter-Menü als Kürzel aus deiner Sicht, z. B. „TTS gegen TSBBB“ (Bauern nur, wenn eine Seite keine
hat oder es höchstens vier sind), „gegen“ steht untereinander; in der Liste der volle Name ohne Hervorhebung.

**Merger** (Unter-Reiter im Repertoire-Builder): eine fremde PGN (Buch, Kurs, Lichess-Studie) mit deinem Repertoire
verschmelzen. Repertoire-Datei wählen (ihre Farbe zählt), „PGN laden …“. Links die Unterschiede: ⚔ dein Zug weicht ab,
+ neuer Gegnerzug, → dein Repertoire endet hier. Auf dem Brett deine Züge grün, die der PGN orange/lila … Tasten nach den
englischen Begriffen: M meinen behalten (mine), T neuen nehmen (take; dein alter Zug wird samt Linien gelöscht), B beide
(both), auch 1/2/3; einzelne Züge per Klick an/aus; N nächster offener, ↑/↓, F Brett drehen. Neue Gegnerzüge und
Fortsetzungen sind vorgewählt. „Übernehmen“ schreibt in die Datei, die die Stellung schon enthält (auch bei
Zugumstellung), ganz neue Linien in die gewählte Datei; vorher Sicherung in repertoire_builder_data/backups.

**Seltene Stellungen** (Unter-Reiter im Repertoire-Builder): findet Linien deines Repertoires, die du in z. B.
10.000 Partien wahrscheinlich kein einziges Mal siehst. Deine Züge zählen als sicher, Gegnerzüge mit ihrer Häufigkeit
in der Lichess-Statistik – mit derselben Statistik-Grundlage wie der Repertoire-Builder (standardmäßig ohne Bullet und
UltraBullet). Wird nach jeder Vorausschau automatisch neu berechnet, wenn sich etwas geändert hat. Grenze und Partienzahl
(„Seltener als … × gesehen in … Partien“), Statistik-Grundlage und „Ohne seltene Linien ▾“ sitzen oben in der Kopfleiste,
wie bei „Neue Stellungen“; die Statistik-Grundlage ist dieselbe wie im Repertoire-Builder. Grenze 0,69 = unter 50 % Chance, die Stellung überhaupt einmal
zu sehen. Linien nach einem seltenen eigenen Zug ohne Datenbank-Daten stehen gesondert unter „Ohne verlässliche
Statistik“. Gestrichen wird nichts automatisch. Der Knopf **„Neue Repertoire-Dateien ohne seltene Linien
erstellen“** legt neben jeder Datei eine Kopie „Name (without rare).pgn“ an (eine schon vorhandene ältere „Name (ohne seltene).pgn“ wird weiter benutzt) in der die seltenen Linien fehlen; das Original bleibt unverändert. Diese Kopien zählen nicht als Repertoire (zum Üben ohne
seltene Linien: Trainer-Schalter „Ohne seltene Stellungen“).

**Repertoire-Editor** (Unter-Reiter „Editor“ ganz links im Repertoire-Builder): deine Repertoire-Dateien zum
Durchklicken und Bearbeiten. Links der Zugbaum mit Kapiteln, Nebenvarianten, Kommentaren und Bewertungen
aus der PGN (`[%eval …]`, grau); die Schalter „Bewertung“ und „Kommentare“ oben blenden sie ein (standardmäßig aus). Züge per Ziehen oder Klicken
(Figur, dann Zielfeld) – sie werden sofort in die Datei geschrieben (als Fortsetzung oder Nebenvariante, vorher einmal je
Sitzung eine Sicherung in `repertoire_builder_data/backups`). Rechts Stockfish (beste Züge, zusätzlich als blaue Pfeile auf dem Brett – Anzahl und erlaubter Verlust in cp unter
Einstellungen, Standard 3 Pfeile bis 50 cp) und die Lichess-Datenbank
(eigener „Filter ▾“ für Datenbank, Tempo, Elo, Zeitraum; sonst wie im Builder; scrollbar, Kommentar fest unten rechts), darunter Kommentar bearbeiten (speichert sich selbst nach einer Tipp-Pause oder beim Verlassen des Felds; Bewertungen erscheinen dort nicht und bleiben erhalten)
sowie „Zur Hauptlinie“, „Hochstufen“, „Löschen“. Tasten: ←/→, ↑/↓ Nachbarvariante, Pos1/Ende, F dreht das Brett. Die Datei
nicht gleichzeitig in einem anderen Programm bearbeiten.

**Trainer** (oberster Reiter in der Seitenleiste): fragt Züge aus deinem Repertoire ab, du ziehst oder klickst auf dem Brett.
Unter „Repertoires ▾“ wählst du, welche Dateien trainiert werden.
- *Eröffnungen* (hieß bis 08.12. „Wiederholen“): Spaced Repetition – jede Stellung, in der du am Zug bist, ist eine Karte. Die Karten kommen Linie für Linie
  dran (Hauptlinie, dann die Abzweigungen); Züge davor, die gerade nicht geübt werden müssen, spielt das Programm rasch vor.
  Nach einem richtigen Zug bewertest du mit 1–4: 1 Nochmal, 2 Schwer, 3 Gut (auch Leertaste), 4 Leicht – das bestimmt, wann
  die Karte wiederkommt. Ein falscher Zug setzt sie zurück. Neue Karten pro Tag: Einstellungen (Standard 20). Schalter „Bewertung 1–4“: aus = richtig zählt als Gut,
  falsch als Nochmal (gleiche Lernstände, jederzeit umschaltbar). „1 Klick“: ein Klick aufs Zielfeld genügt (können mehrere
  Figuren dorthin, zählt der Repertoire-Zug). „Ohne seltene Stellungen“ lässt Linien weg, die laut
  Seltene Stellungen kaum vorkommen. „Kommentar“: PGN-Kommentar zum Repertoire-Zug nach der Antwort (Standard), schon vor
  dem Zug oder erst nach dem ersten falschen Zug als Hinweis mit zweitem Versuch (die Karte zählt dann trotzdem als falsch).
- *Partien zählen als Wiederholung* (Schalter oben, Standard an; ersetzt den früheren Modus „Fehler aus Partien“): Nach
  jedem Partien-Check fließen deine echten Partien in „Eröffnungen“ ein. Repertoire-Zug gespielt = Wiederholung mit „Gut“,
  aber nur wenn die Karte neu oder fällig war; abgewichen = Karte zurückgesetzt und sofort fällig. Jede Partie zählt einmal
  und nur, wenn sie neuer ist als deine letzte Wiederholung der Karte; die Karte zeigt „Zuletzt in der Partie vom …“.
  Kritische Stellungen nutzen ebenfalls Spaced Repetition (nur neue und fällige, Bewertung 1–4).
- *Taktik*: Aufgaben aus deinen eigenen Partien. *Taktiken suchen* lässt Stockfish die Partien aus dem Partien-Check
  durchgehen (neueste zuerst, abbrechbar, später weiter). Aufgabe = ein Zug hebt die Gewinnchance der Gegenseite um
  ≥ 30 Prozentpunkte und genau ein Zug ist gut (zweitbester ≥ 35 Prozentpunkte schlechter); die Lösung läuft weiter,
  solange jeder eigene Zug eindeutig ist. Auswahl unter *Aufgaben ▾*: verpasst, gefunden, Gegner. Strenge: *Streng* (Regeln des
  Lichess-Generators: höchstens eine je Partie, kein Matt in 1, mindestens zwei eigene Züge, nicht wenn schon Material vorn),
  *Mittel* (mehrere je Partie), *Locker* (alle); *Klare Blunder* (Matt in 1, Figurengewinn durch Schlagen einer gedeckten
  Figur – nicht das bloße Nehmen einer ungedeckten) bleiben auch bei Streng. Nach dem Lösen: Motive
  (Gabel, Fesselung, Matt in 2 …) und Link zur Partie. Spaced Repetition wie oben; *🗑 Löschen* (Taste Entf) entfernt eine
  Aufgabe dauerhaft (`repertoire_tactics.json`). Tasten: V Lösung zeigen (engl. „view“), S Überspringen (engl. „skip“) (auch beim Wiederholen), 1–4.
  Die Partiezeile zeigt die Spieler in der Reihenfolge Weiß – Schwarz (♔/♚). Mit ←/→ blätterst du durch die schon
  gezeigten Züge der Aufgabe (z. B. zurück zur Stellung vor dem letzten Gegnerzug); ziehen geht nur in der aktuellen Stellung.
- *Im Analysebrett öffnen* (Wiederholen, Kritisch, Taktik): öffnet die Stellung samt Zugfolge in einem neuen Tab des
  Analysebretts – beim Wiederholen und bei kritischen Stellungen die Eröffnung bis dahin, bei Taktik ab dem Zug vor der
  Aufgabe bis zur Lösung (der in der Partie gespielte Zug als Nebenvariante).
- Überall: *Strg+Tab* nächster Reiter der Kopfleiste (mit Umschalt zurück); Tabellen: dritter Klick auf die Überschrift
  stellt die ursprüngliche Reihenfolge wieder her. Durchschnitt/Median (Menü „Bewertung“) gilt jetzt auch für die
  Repertoire-Tiefe.
- *Kritische Stellungen*: nur der Repertoire-Zug hält und er ist schwer zu finden (in der Lichess-Datenbank findet ihn
  nur eine Minderheit, oder eine flache Rechnung übersieht ihn); einfache Züge wie Zurückschlagen zählen nicht. Menü
  *Strenge*: Streng (zweitbester ≥ 15 Prozentpunkte Gewinnchance schlechter, unter 40 % finden ihn), Mittel (Standard,
  ≥ 10 Pp, unter 50 %, auch wenn Stockfish ihn schnell findet), Locker (≥ 6 Pp, unter 60 %). Nach dem Update einmal
  *Neu suchen*, damit alle Messwerte gespeichert sind; danach wirkt das Menü sofort.
- *Fortschritt*: Lernstand je Repertoire-Datei, kritische Stellungen und Taktik (Neu, In Arbeit, 1–6 Tage, 1–3 Wochen,
  ab 3 Wochen), fällig, Wiederholungen (Trainer + Partien), Anteil richtig, Vorkommen in deinen Partien; Trainingsverlauf
  je Tag/Woche (genau ab 08.12., davor nur die letzte Wiederholung je Stellung, blass), Fällig in 30 Tagen, Gelernt über die Zeit.

**Auswertung** (Unter-Reiter im Reiter Repertoire), mit eigenem Datenbank-Filter (*Filter ▾*, z. B. Elo-Bereich):
- *Abdeckungsziel*: Anteil der Datenbank-Partien, die bis Zug N (Standard 10) in deinem Repertoire bleiben, je Farbe und
  je Datei (ab ihrer ersten Verzweigung), mit Ziel (Standard 80 %), Balken und den größten Lücken (Klick → Editor).
- *Übersicht* je Datei: Stellungen (nur die, in denen du am Zug bist), Linien, Länge (Klick wechselt Ø/Median),
  längste Linie; *Häufigster Zug* (Anteil deiner Stellungen, in denen du ihn spielst) neben *Typisch* (derselbe Wert für
  jemanden, der wie die Datenbank zieht – rot, wenn du deutlich öfter abweichst), seltene Züge unter 5 %. Stellungen unter 20 Partien zählen nicht; fehlt dein Zug in der Datenbank, zählt er 0 %.
- *Linien*: je Linie seltenster eigener Zug (mit Stelle), Produkt aller eigenen Anteile, *Partien nach Zug N* (N wählbar,
  Standard 8 – gleiche Tiefe, daher vergleichbar: viele Partien = Gegner kennen die Stellung eher) und Partien am Ende.
  Filter nach Datei, jede Spalte sortierbar (gewöhnlichste/ungewöhnlichste zuerst), Klick öffnet die Linie im Editor.
- *Einzelne eigene Züge* (aufklappbar) und Stellungen je Zug (Grafik + Tabelle).
- *Fehlende Zahlen holen* lädt unbekannte Stellungen von Lichess und speichert laufend (auch beim Abbrechen).
- Rochade: Lichess schreibt sie als „König schlägt Turm“ (e1h1); das Programm rechnet sie jetzt richtig um – vorher
  erschien O-O fälschlich als seltener Zug (betraf auch Editor-Datenbank, kritische Stellungen und Prognose).

- *Linien* ist zuklappbar; Linien, die vor Zug N enden, sind ausgeblendet. Die Grafik „Stellungen je Zug“ steht direkt
  unter der Übersicht.

**Ableiten** (Unter-Reiter im Reiter Repertoire): Lichess-Partien eines Kontos laden (Anzahl, Tempo, Zeitraum) und daraus
ein Repertoire ableiten (bis 100.000 Partien, *Zeitraum ▾* von/bis Monat; Lichess schickt etwa 20–60 Partien pro Sekunde, 100.000 dauern also bis zu eineinhalb Stunden; *Abbrechen* behält das Geladene, gesichert wird alle 500 bzw. ab 5.000 alle 5.000 Partien; die Angaben im Formular bleiben stehen). Standard: eigene Züge ab 25 % (sonst der häufigste), mindestens 3 Partien je Zug, Gegnerzüge bis
80 % Abdeckung, bis Zug 15, neuere Partien stärker gewichten aus (Halbwertszeit 12 Monate, wenn eingeschaltet) – alles einstellbar,
ändern rechnet ohne neues Laden neu. Gespeicherte Konten bleiben, bis du sie löschst (×). Je Farbe eine Linien-Tabelle
(Klick → Analysebrett), *Als PGN speichern* (`Exports\Derived Repertoires`) und *Im Merger vergleichen*.

**Protokoll › Daten & Listen**: zeigt jede gespeicherte Liste (Partien-Check, Prognose, kritische Stellungen, Taktik,
Endspiele, Lichess-Datenbank-Zahlen, schlechte Stellungen, Fallen, seltene Stellungen, abgeleitete Repertoires, Gegner,
Lernstand, Prüfen-Bericht) mit Umfang, Quelle, letzter Erstellung, Größe und Datei. Die meisten lassen sich dort nach
Rückfrage zurücksetzen (früher ganz unten in den Optionen). Die Dateien kommen in den Ordner `Zurückgesetzt` bei
den Programmdaten (nichts wird gelöscht); Lernstände im Trainer bleiben.

**Editor öffnen von anderswo**: Es wird die Datei der passenden Farbe mit der tiefsten Stellung gewählt; steht die
Stellung in weiteren Dateien, nennt der Editor sie oben („Diese Stellung steht auch in: …“, Klick wechselt).

**Gegner** (Unter-Reiter im Repertoire-Builder, früher im Trainer): Lichess-Name eingeben → Explorer wie beim eigenen Repertoire (Brett, Züge mit Anzahl, Anteil,
  Punkten; Weiß/Schwarz umschaltbar) und darunter dieselben Daten als Liste (mit Wahrscheinlichkeit je Stellung, sortierbar; Klick zeigt die Linie oben im Explorer,
  der Knopf „Im Editor öffnen“ unter dem Brett springt zur passenden Linie im Repertoire-Editor); rot = fehlt im Repertoire. Über der Zugliste steht die
  Wahrscheinlichkeit der angezeigten Linie (Produkt der Anteile seiner Züge; eigene Züge zählen 100 %). Tasten wie im Repertoire (←/→, ↑/↓, Pos1/Ende). Schalter
  *Neuere Partien stärker gewichten*: Gewicht ½^(Alter ÷ Halbwertszeit), Halbwertszeit wählbar (Std. 6 Monate), Partienzahl
  ungewichtet; ältere Auswertungen dafür neu auswerten. Auswertungen bleiben
  gespeichert (`repertoire_opponents.json`), bis du sie löschst: oben unter „Gespeichert“ auswählen, × löscht.

Lernstand in `repertoire_trainer.json`, kritische Stellungen in `repertoire_critical.json` (lokal, siehe „Wo die Daten liegen“).

**Analyse** (Analysebrett, eigener Reiter zwischen Builder und Partien): freies Brett mit Variantenbaum, Stockfish
(blaue Pfeile) und Lichess-Datenbank mit Filter – Stockfish und Datenbank sind derselbe Code wie im Editor. Mehrere **Tabs**
gleichzeitig (Name = gespeicherter Name oder die Hauptlinie), **+**/Strg+T öffnet, ×/Strg+W/Mittelklick schließt; die Tabs
bleiben nach dem Beenden erhalten. **Analyse speichern** (Strg+S) legt sie mit Namen in der Liste links unten ab (Klick öffnet,
✎ umbenennen, 🗑 löschen). **In Lichess öffnen** öffnet die ganze Analyse mit allen Varianten im Lichess-Analysebrett.
Tasten: ←/→, ↑/↓, Pos1/Ende, F, Entf. Daten in `analyses.json` im lokalen Datenordner.

**Trainer › Endspiele**: „Partien durchsuchen“ findet Endspiele (höchstens sechs Figuren außer Königen und Bauern),
die du laut Bewertung gewonnen (ab +3) oder remis (ab −1) hattest und schlechter beendet hast; du spielst ab der Stellung
vor dem entscheidenden Fehler gegen Stockfish (volle Stärke, kurze Bedenkzeit) (`repertoire_endgames.json`). Filter nach Steinen (alle
Figuren und Bauern samt Königen) und nach Art (z. B. „Turm gegen Turm“), Sortierung nach Schwierigkeit (7 Stufen, 1 sehr leicht bis
7 sehr schwer: Anzahl Steine, Gewinn oder Remis als Ziel, deine eigene Bilanz). Während des Spiels zeigt „Stand“, ob du auf
Gewinn, Remis oder Verlust stehst – bis 7 Steine aus der Lichess-Tablebase, sonst das wahrscheinlichste Ergebnis laut Stockfish (seit 08.12. statt fester ±2,5-Grenze: −2 gilt
schon als verloren); kippt die
Stellung, steht das rot daneben. Steine-Filter bis ≤ 12. Nochmal (R), Zurücknehmen (Strg+Z), Hinweis (H: Figuren → alle Züge, die das Ergebnis halten → weg), Stockfish zieht für dich (Strg+Leertaste),
Aufgeben (Q). Hat der Gegner nur noch den König und du Dame oder Turm, zählt das Endspiel sofort als gewonnen. Am Ende: Behalten · weiter (Leertaste/Enter,
nächstes Endspiel der Liste), Nochmal (R), Löschen (Entf); mit −/+ stufst du ein Endspiel selbst leichter oder schwerer.

**Tastenkürzel** (Liste in der Hilfe unter „Tastenkürzel“, jeder Knopf zeigt sein Kürzel beim Darüberfahren): Strg+1 … Strg+5 springen zu Trainer,
Repertoire, Partien, Analyse, Export (die Tasten eines Bereichs wirken ohne vorheriges Hineinklicken); F1 öffnet die Hilfe. In Editor und Analysebrett schaltet die Leertaste Stockfish an/aus,
Umschalt+Leertaste spielt im Analysebrett den besten Zug, Strg+S speichert, Strg+Z nimmt den zuletzt eingegebenen Zug zurück.
Im Trainer markiert H die Figur, die ziehen muss, A öffnet die Stellung im Analysebrett, F dreht das Brett.
Züge lassen sich wie auf Lichess tippen: Z setzt den Cursor in das Feld unter dem Brett, dann z. B. `e4`, `Sf3`/`Nf3`, `exd5`, `O-O`, `e8=D`.

**Pfeile und Kreise:** Auf allen Brettern zeichnet die rechte Maustaste beim Ziehen einen Pfeil, ein Rechtsklick auf ein Feld einen Kreis
(Umschalt rot, Alt blau, beide gelb; nochmal zeichnen nimmt es weg, Linksklick löscht alles). Die grünen Zugvorschläge
lassen sich unter Optionen → Darstellung → „Zugvorschläge auf dem Brett“ abschalten.

**Gemeinsame Bretter:** Alle Bretter, auf denen man zieht (Editor, Trainer, Taktik, Merger, Gegner-Explorer, Analysebrett),
nutzen denselben Brett-Code; Änderungen an Figuren, Farben, Pfeilen oder Bedienung wirken überall.

**Hilfe:** neu geordnet nach der Leiste links (Trainer, Builder-Unterreiter, Analyse, Partien, Export), mit eigenem
Abschnitt zum Taktik-Export.

**Export** (unterster Reiter der oberen Gruppe; Reihenfolge: Trainer, Builder, Analyse, Partien, Export): **Repertoire Report
(PDF)** mit allen Tabellen und Grafiken des Partien-Checks (ohne die Repertoire-Linien – der Report war sonst zu voll) als „Repertoire Report JJJJ-MM-TT.pdf“ im Ordner `Exports\Reports` (braucht Edge oder Chrome, ist bei Windows dabei).
Außerdem die Berichte von Partien-Check und Prüfen, **Taktiken als PGN** („Repertoire Tactics JJJJ-MM-TT.pgn“ im Ordner `Exports\Tactics`: je
Aufgabe die Stellung vor dem letzten Gegnerzug als FEN, dann dieser Zug und die Lösung, der gespielte Zug als
Nebenvariante, Motive und Partie-Link im Kopf; „Wie beim Üben“ oder „Alle“) – lesbar in En Croissant, ChessBase oder als
Lichess-Studie – und die **Lichess-Studie** (eine Repertoire-Datei als private Studie anlegen oder eine vorhandene
aktualisieren; Kapitel gleichen Namens werden ersetzt, neue angelegt, nur in der Studie vorhandene bleiben; das Token
braucht „Studien lesen“ und „Studien erstellen, ändern, löschen“). Jedes Exportformat hat seinen eigenen
Unterordner unter `Exports` im Ausgabeordner; „Im Ordner zeigen“ öffnet ihn. Ältere Exporte direkt im Ausgabeordner werden
einmalig dorthin kopiert.

**Prognose „fehlerfreies Repertoire“**: Unter „Datenbank ▾“ stellst du ein, welche Lichess-Partien die Gegnerzüge liefern.
Voreinstellung: Blitz und Schnellschach, deine aktuelle Rapid-Gruppe und die Gruppen darunter und darüber.
„Wo die Abweichungen am meisten kosten“ zeigt je Stellung ihren Anteil am prognostizierten Gewinn und die Elo, wenn du nur
dort dein Repertoire spieltest (statt einer Summe).

**Eröffnungsnamen**: Partien ohne Lichess-Namen (z. B. Chess.com) bekommen ihn beim nächsten Partien-Check über die Stellung
aus der Lichess-Eröffnungsliste (einmal geladen, `lichess_openings_positions.json`); ohne Namen heißen sie „Übrige“ und
zählen auf der Startseite in keiner Rangliste.

**Startseite:** Springer-Logo oben links; erscheint beim Start. Neue Partien seit dem letzten Abgleich (Klick springt zur Partie im
Partien-Check), Form der letzten Wochen, Stand des Repertoires und wann zuletzt geprüft und gesichert wurde.
Beim Start läuft automatisch ein Partien-Check (abschaltbar unter Einstellungen → Partien-Check, dort auch die Wochenzahl
für „Form“, Standard 12, und ob Wochen am Montag oder Sonntag beginnen, Standard Montag). „Form“ zeigt das aktuelle Rating je Tempo mit Plus/Minus über den Zeitraum (Klick → Lichess-Profil), Spielvolumen pro Woche (Klick → Reiter
„Spielvolumen“ im Partien-Check), Abweichungen/Neuerungen/Repertoire zu Ende, Repertoire-Tiefe pro Woche und die stärksten
und schwächsten Eröffnungen der letzten N Wochen (wie „Startseite: Wochen im Verlauf“) nach der Bewertung am Ende deines Repertoires (wie im Reiter Eröffnungen des Partien-Checks – Klick auf die freie Fläche der Kachel führt dorthin –, in der
dort gewählten Einheit und Kennzahl; jede Partie zählt bei der tiefsten Namensstufe mit mind. 10 Partien, gezeigt ab 5 Partien
mit Bewertung; beim Durchschnitt zum eigenen Schnitt hin ausgeglichen: (Summe + 10 × Schnitt) ÷ (Partien + 10)). Die beiden
Eröffnungs-Kacheln zeigen je Farbe (Umschalter ♔ Weiß / ♚ Schwarz, wird gemerkt) alle Eröffnungen – obere Hälfte „stärkste“,
untere „schwächste“, scrollbar. Klick auf eine Eröffnung öffnet die Partienübersicht, gefiltert auf diese Eröffnung und Farbe. Echte Spieldauer und Rating-Verlauf kommen von Lichess und liegen im Ausgabeordner
(`lichess_check_<Name>_duration.json`, `lichess_rating_history.json`). Seitenleiste: Trainer, Builder, Partien, Export (das Logo öffnet die Startseite).

**Darstellung:** Links eine Leiste mit Symbolen für die Werkzeuge; unten Einstellungen, Protokoll, Hilfe,
Design (System/Hell/Dunkel; „System“ folgt Windows, Standard). Die Windows-Titelleiste ist standardmäßig durch eine eigene schmale dunkle Leiste ersetzt (Minimieren/Maximieren/Schließen, Ziehen zum Verschieben, Doppelklick maximiert). Unter Einstellungen → Darstellung: Design, Brett-Farben und Figurensatz (16 Sätze aus Lichess mit Vorschau beim Auswählen, u. a. Staunty, Maestro, Fresca, Tatiana, California; gilt für alle Bretter,
auch in den Berichten). Oben in den Berichten stehen Kennzahlen-Karten mit kleinen Verlaufsgrafiken.

**Unsichere Werte:** Zahlen aus weniger als 10 Partien (z. B. eine Eröffnung mit 4 Partien) erscheinen grau, mit
„unsicher: nur … Partien“ beim Darüberfahren – auf der Startseite, in den Tabellen des Partien-Checks und im
Streudiagramm. Unter Einstellungen → Darstellung → „Unsichere Werte“ lassen sie sich ganz ausblenden.

**Tasten im Repertoire-Builder:** ↑/↓ Zug wählen, Enter aufnehmen, Esc überspringen, ←/→ vorige/nächste Stellung.

**Einstellungen:** nur noch das Nötige – Lichess-Name, Token, Repertoire-Ordner, Ordner für Berichte und Daten, Stockfish
und ein gemeinsames Feld für die CPU-Kerne, Zeitformate, Stockfish-Rechenzeit (alles zu Stockfish in der Gruppe
**Stockfish**: begrenzen nach Zeit oder Rechentiefe für die gespeicherten Builder-Bewertungen, mit Sekunden bzw. Tiefe;
Partien-Check: Sekunden pro Stellung; die Live-Analyse im Editor rechnet ohne Limit bis Tiefe 40, wie bei Lichess), Design, Sicherungsordner. Selten gebrauchte
Werte (Ranking-Grenzen, Aufbewahrung der Sicherungen, Titelleiste …) gelten mit ihren bisherigen Werten weiter,
stehen aber nicht mehr auf der Seite. Gespeichert wird in `repertoire_tools_settings.json` neben dem Programm.

**Sicherungskopien:** Das Programm sichert alle Repertoires aus dem Repertoire-Ordner (und die im Repertoire-Builder
gewählten Dateien) in einen eigenen Ordner, pro Repertoire ein Unterordner. Beim Start und danach stündlich wird
geprüft; hat sich ein Repertoire geändert, wird es gesichert. Aufbewahrt wird standardmäßig je eine Sicherung aus
jedem Jahr, aus den letzten 12 Monaten, 4 Wochen und 7 Tagen. Ordner unter „Einstellungen“, dort auch „Jetzt sichern“.

**Protokoll:** alle Ausgaben seit dem Start. Wenn etwas hakt, diesen Text kopieren und mitschicken. Die Berichte von Partien-Check und Prüfen stehen im Reiter Export. Die Protokolldatei liegt lokal (siehe „Wo die Daten liegen“).

Es läuft immer nur ein Check gleichzeitig, weil beide dieselben Dateien lesen und schreiben.
Der Repertoire-Builder läuft unabhängig davon.

## Nur eine Datei

Seit Dezember 2026 gibt es nur noch `Horsey Analytics.pyw`; die drei Werkzeuge stecken darin und lassen sich nicht mehr
als eigene Skripte starten. Alles geht über das Programm und seine Einstellungen.

**Ausgabe laufender Prüfungen:** erscheint nur, solange etwas läuft, als kleine Anzeige unten rechts (Klick klappt die Ausgabe auf). Bei Fehlern bleibt sie rot stehen, bis du sie mit ✕ ausblendest. Alles steht außerdem unter „Protokoll“.

**Tempo** (Startseite, Spielvolumen): so, wie Lichess die Partie benennt (z. B. „Rated Bullet game“, „Bullet Arena“ → Bullet); gewertet/ungewertet und Arena spielen keine Rolle. Nennt der Name kein Tempo (z. B. „Titled Arena“), gilt das Zeitformat nach Lichess-Regel. Die Kennzahlen-Karten mit den kleinen Grafiken stehen im Partien-Check oben im Reiter „Verlauf & Ausbeute“ und richten sich nach dem Menü „Zeitraum“ (ohne Zeitraum: alle Partien; bei bis zu 3 Monaten Verlauf pro Woche). Die Startseite passt ohne Scrollen auf einen Bildschirm.

Startseite-Raster: 3 × 3 gleich große Kacheln, füllt das Fenster; „Zustand“ (letzte Checks, Sicherung) steht klein oben rechts. Die Kurven „Wie die Partien das Repertoire verlassen“ und „Repertoire-Tiefe“ sind über 4 Wochen geglättet (gewichtet nach Partienzahl, mind. 5 Partien); die Tiefe-Achse beginnt bei 0.

**Nach dem Repertoire: Bewertung 5 Züge später** (Partien-Check → Reiter Bewertung): vergleicht die Bewertung am Ende deines Repertoires mit der Bewertung 5 Züge (je Seite) später – als Δ Gewinnchance (bzw. Δ Bewertung in Bauern, je nach Menü „Bewertung“); + = du hast die Stellung verbessert. Je Farbe, Tempo und Art des Verlassens; die Tabelle steht im Reiter Bewertung direkt unter den Tempo-Tabellen, über den Diagrammen. Grundlage ist die Lichess-Analyse, sonst dein Stockfish – der rechnet dafür nur eine zusätzliche Stellung je Partie, erst nachdem der Bericht fertig ist (neueste zuerst, mit Fortschrittsanzeige; Abbrechen schadet nicht, der Rest kommt beim nächsten Lauf dran). Zugzahl unter Einstellungen → Partien-Check. Dasselbe gilt für die Messpunkte der Bewertung: Vor dem Bericht rechnet Stockfish nur die neuen Partien des Laufs (höchstens 30), ältere ohne Lichess-Analyse kommen danach dran. Der Repertoire-Builder rechnet ohnehin im Hintergrund, der Repertoire-Check braucht kein Stockfish.

**Reiter Eröffnungen** (Partien-Check): eine Tabelle mit allen Eröffnungen einer Farbe (Umschalter Weiß/Schwarz, nur Partien dieser Farbe) und der Bewertung an allen Messpunkten: Ende deines Repertoires, nach Zug 10, Ende der Eröffnung (Lichess) und Δ 5 Züge nach dem Repertoire. Werte folgen dem Menü „Bewertung“, in Klammern die Zahl der bewerteten Partien. Die Bewertungsspalten sortieren gewichtet, damit häufiger gespielte Eröffnungen stärker zählen: (Wert × n + 10 × Schnitt der Spalte) ÷ (n + 10), n = Partien mit Bewertung an diesem Punkt – wie auf der Startseite. Angezeigt wird der echte Wert, der Sortierwert steht im Tooltip. Standard: nach „Ende deines Repertoires“. Ein Klick auf eine Zeile öffnet die Partienübersicht mit diesem Filter. Die frühere Grafik „Pro Eröffnung“ im Reiter Bewertung ist dafür entfallen.

**Reiter Prognose** (Partien-Check): rechnet nur mit deinen Partien aus dem Zeitraum, der oben unter „Zeitraum ▾“ gewählt ist.
- *Gewinnchance nach dem Repertoire und tatsächliche Punkte*: je Farbe, Tempo und Art des Verlassens die Gewinnchance am
  Ende deines Repertoires, die Erwartung nach Rating (Elo-Formel) und deine tatsächlichen Punkte, dazu eine Tabelle nach
  Gewinnchance-Bereichen und wie viele Punkte dir 10 Prozentpunkte Gewinnchance im Schnitt bringen. Nach „Berechnen“
  zusätzlich die Spalte *Ausbeute in der Datenbank*: das Ergebnis aller Lichess-Partien mit derselben Stellung (Filter wie
  unter „Datenbank ▾“, ab 50 Partien) – so siehst du, ob die Stockfish-Gewinnchance zur Wirklichkeit passt.
- *Fehlerfreies Repertoire* (Knopf „Berechnen“): Wo du selbst abgewichen bist, werden zwei Fortsetzungen auf dieselbe
  Weise gerechnet: *mit Repertoire* (dein Repertoire weiter, bis es endet) und *mit deinem Zug* (dein echter Zug, danach
  Stockfishs bester Zug, ungefähr so weit, wie dein Repertoire gereicht hätte). Die Gegner antworten in beiden Fällen nach
  ihrer Häufigkeit in der Lichess-Statistik; Stockfish bewertet alle Endstellungen mit derselben Rechenzeit. Der Unterschied
  ist, was dich die Abweichungen an Gewinnchance kosten, umgerechnet in Punkte und grob in Elo, je Farbe und Tempo, und
  welche Stellungen am meisten kosten. Zum Vergleich steht daneben der Wert bei bestem Gegenspiel (Repertoire-Zug und dein
  Zug in einer gemeinsamen Stockfish-Rechnung, als ob danach beide perfekt spielen; dass dieser Wert oft für beide Züge höher liegt, ist normal – aussagekräftig ist der Unterschied der beiden Züge; Erklärung auch im Tooltip und in der Hilfe). Menü *Gewinnchance aus*: „Datenbank-Partien (sonst Stockfish)“ (Standard)
  nimmt die tatsächliche Ausbeute der Datenbank nach deinem Repertoire-Zug und nach deinem Zug, aber nur, wenn beide
  Stellungen mindestens 50 Partien haben – sonst rechnen beide Seiten mit Stockfish (Datenbank und Stockfish werden nie
  gegeneinander gerechnet); „Stockfish“ nimmt immer die Engine. Ältere Ergebnisse müssen
  einmal neu berechnet werden; der erste Lauf kann länger dauern, Abbrechen behält die schon bewerteten Stellungen.
  Die Umrechnung von Gewinnchance in Punkte kommt aus deinen Partien, getrennt nach Tiefe des Messpunkts (bis Zug 5,
  Zug 6–10, ab Zug 11; Tabelle im Teil oben); jede Abweichung nutzt den Bereich, in dem die Prognose misst. Bereiche mit
  weniger als 30 Partien nehmen die Gesamtsteigung.
  Ergebnisse in `repertoire_forecast.json` im Ausgabeordner. Zur Einordnung: 100 Elo Unterschied entsprechen nach der
  Elo-Formel etwa 64 % zu 36 %.

**Grafiken (Dezember 2026):** Reiter Bewertung – Linie je Zeitformat über die Messpunkte (Ende Repertoire → Zug 10 →
Ende der Eröffnung). Reiter Eröffnungen – Streudiagramm je Farbe (waagrecht Bewertung am Repertoire-Ende, senkrecht deine
Punkte, Größe = Partien; Klick filtert die Partien). Reiter Prognose – Kalibrierungsdiagramm statt Tabelle (20 gleich große Gruppen als Punkte, dazu eine geglättete Kurve; vorhergesagte
Gewinnchance gegen deine Punkte und die Datenbank-Ausbeute; Tabelle aufklappbar darunter).

**Verlauf & Ausbeute:** Die Tabelle nach Repertoire-Tiefe (0–2 Züge, 3–4 Züge …) zeigt statt „Ø Tiefe“ den Anteil an
allen Partien (ab dem nächsten Partien-Check).

**Tabellen sortieren:** Im Partien-Check-Bericht lässt sich jede Tabelle per Klick auf eine Spaltenüberschrift sortieren (erneuter Klick dreht die Richtung um, ▼/▲ zeigt sie an). Zeilen „Alle“ bzw. „Gesamt“ bleiben stehen.

**Bewertung in …** (Partien-Check, Menü in der Kopfleiste): Einheit **Gewinnchance** (Standard) oder **Centipawns** (in Bauern angezeigt, +1.00 = 100 cp) und Kennzahl **Durchschnitt** (Standard) oder **Median**. Gilt für alle Tabellen und Grafiken im Reiter Bewertung, im Reiter Eröffnungen und für „Nach dem Repertoire“, sowie für die Kacheln „Stärkste/Schwächste Eröffnungen“ auf der Startseite. Umschalten wirkt sofort ohne neue Prüfung und bleibt auch nach einem Neustart gespeichert.

**Partienübersicht – Filter:** Neben „Anzeigen“ gibt es **Farbe** (beide / ♔ Weiß / ♚ Schwarz) und **Eröffnung** (Dropdown,
häufigste oben, mit Partienzahl). Jede Partie trägt ein Label mit ihrer Lichess-Eröffnungsvariante; ein Klick darauf filtert
auf diese Variante in dieser Farbe. Die Varianten sind wie überall gruppiert (tiefste Namensstufe mit mind. 10 Partien).
Gilt für Berichte ab dem nächsten Partien-Check (oder „Zeitraum → Übernehmen“).

**Diagramme in der Partienübersicht:** Die neuesten 100 Partien (Einstellung „Diagramme fest im Bericht“) haben ihr Brett fest im Bericht. Für alle anderen erzeugt das Programm das Diagramm erst, wenn die Partie ins Bild kommt, etwa nach dem Filtern (rund 2 ms je Brett). So bleibt der Bericht klein, und trotzdem hat jede Partie ein Diagramm. Wird der Bericht außerhalb des Programms im Browser geöffnet, gibt es nur die festen Diagramme.

## Neu am 08.12. abends (Runde I)

- Partien-Check: Die Stockfish-Nachanalyse nach dem Bericht läuft in einem Durchgang (Messpunkte und „Züge nach dem
  Repertoire“ zusammen) und zeigt die Restzeit.
- Neuerungen & Repertoire-Ende: beide Ranglisten per Klick auf die Überschrift auf- und zuklappbar.
- Repertoire › Prüfen: Diagramm-Klick öffnet die Stellung im Editor (vor dem Gegnerzug); „Züge, die hier fehlen“ werden
  mit × am Fund ignoriert (das Menü mit Nummern ist weg); „verteilte Gegnerzüge“ im Tooltip und in der Hilfe erklärt.
- Lichess-Datenbank fragt direkt nach dem Start selbst noch einmal nach, statt „nicht erreichbar“ stehen zu lassen.
- Startseite: die ganze Rating-Kachel öffnet das Profil. Prognose: kleine Werte mit Nachkommastellen.
- Englisch: große Berichte werden einmal übersetzt und gemerkt (Ordner `translation_cache`), danach öffnen sie sofort.

## Neu am 08.12. spätabends (Runde J)

- „Schlechte“ Stellungen heißen jetzt **Schwache**; unter *Maß* auch nach Centipawns filterbar (Zug schlechter um 0,30–3,00,
  Linien-Ende bis +0,00 … −3,00).
- Repertoire › Prüfen: auch Zugumstellungen lassen sich mit × ignorieren. Ignorierte Funde stehen zugeklappt unter
  „… ignoriert“ am Ende ihres Abschnitts und kommen mit ↺ zurück. Hast du das Repertoire selbst verlassen (Abweichung
  oder eigener Zug am Linien-Ende), zählt die Partie ab dort nicht mehr als Zugumstellung.
- Editor: Löschen fragt im Programm und nennt, wie viele Züge und Linien daran hängen (Enter = löschen, Esc = abbrechen).

## Neu am 08.12. nachts (Runde K)

- Leiste links jetzt: Trainer, Repertoire, Partien, Analyse, Export (Strg+1 … Strg+5 in dieser Reihenfolge).
- Editor, Zugumstellungen: Entsteht dieselbe Stellung in mehreren Linien einer Datei, steht am Zug ein ⇄ (Klick springt
  zur nächsten Stelle). Ein neuer Zug in so einer Stellung kann auf Wunsch überall eingetragen werden; führt er in eine
  Stellung, die anderswo weitergeht, bietet der Editor „Fortsetzung übernehmen“ an. Löschen: „Überall löschen“ oder
  „Nur hier“. Die PGN-Dateien bleiben die Quelle.

## Neu am 08.12. nachts (Runde L)

- Keine Browser-Fenster („127.0.0.1 sagt …“) mehr: Fragen, Meldungen und Namenseingaben erscheinen im Programm
  (Enter = erster Knopf, Esc = abbrechen).
- Editor: **+ Repertoire** legt eine neue Datei an (Name, Farbe); das Papierkorb-Symbol löscht das gewählte Repertoire
  nach Rückfrage – die Datei kommt in den Sicherungsordner unter `Deleted repertoires`.
- Dateiauswahl: ⚪/⚫ statt ♔/♚ (die Könige wechselten beim Überfahren und im dunklen Modus die Farbe).
- Endspiele: Aufgeben ohne Rückfrage; Remis schon nach 20 Zügen je Seite ohne Schlagen und Bauernzug; das Ziel richtet
  sich nach demselben Maß wie „Stand“; die Knöpfe stehen über der Zugliste und bleiben sichtbar.
- Merger: „Geladen: <Name>“ zeigt die geladene PGN deutlich; „Übernehmen“ fragt wie bisher vorher nach.

## Neu am 09.12. (Runde N)

- **Neuer Name: Horsey Analytics.** Die Datei heißt jetzt `Horsey Analytics.pyw`. Lege sie in denselben Ordner wie bisher
  `Repertoire Tools.pyw` (dort liegen die Einstellungen) und lösche danach die alte `Repertoire Tools.pyw` (bzw. `Chess Stable.pyw` oder `Horsey Prep.pyw`, falls du eine der kurzen Zwischenfassungen hattest). Einstellungen,
  Lernstände und alle Daten bleiben, wo sie sind; die Ordner heißen intern weiter „RepertoireTools“. Die alten
  Verknüpfungen „Repertoire Tools“, „Chess Stable“ bzw. „Horsey Prep“ ersetzt das Programm beim ersten Start durch „Horsey Analytics“ – eine an die Taskleiste
  angeheftete alte Verknüpfung bitte lösen und neu anheften.
- Editor und Stellungen: Im Kopf der Datenbank „Lichess-Datenbank ▾“ auf „Meine Partien“ umstellen → Züge aus deinen
  eigenen Partien (Partien-Check, auch Chess.com, erste 20 Züge) mit Ergebnis; Repertoire-Züge grün.
- Dünne grüne Pfeile für deine Repertoire-Züge auf dem Brett: Editor, Stellungen, Gegner (Merger hatte sie schon).
- Prüfen: × ist jetzt ein umrandeter Knopf. Zugumstellungen, die sofort ins Repertoire führen, haben „Übernehmen“
  (fragt nach der Fortsetzung wie im Editor); verteilte Gegnerzüge haben „Linien angleichen“.
- Merger: vergleicht nur noch mit der oben gewählten Datei; alle Pfeile dort sind dünn.
- Prüfen: Stammt der gespeicherte Bericht aus einer älteren Fassung, prüft das Programm beim Öffnen von Prüfen einmal
  von selbst neu – erst dann erscheinen ×, „Übernehmen“ und „Linien angleichen“.
- Fenster: Die automatisch ausgeblendete Taskleiste klappt am Bildschirmrand auf (Fenster als „kein Vollbild“ markiert,
  ohne Pixelstreifen).
- Stockfish rechnet im Editor und den anderen Repertoire-Reitern nur noch bis zur Grenze aus Optionen › Stockfish
  (Zeit oder Tiefe); nur das Analysebrett rechnet weiter bis Tiefe 40.
- Figurensätze Cardinal und MPChess entfernt (Lizenz); war einer gewählt, gilt wieder Standard.
- Datenbank-Kachel (Editor, Stellungen, Analysebrett): unten steht der Eröffnungsname (Lichess-Namen).
- Analysebrett: eigene Auswahl, wie lange Stockfish rechnet (bis Tiefe 40, Tiefe 18–30 oder 1–60 s), wird gemerkt.
- Partien › Stellungen: Überschriften „Weiß“/„Schwarz“ sind wieder sichtbar.
- Editor: merkt sich je Datei die zuletzt gewählte Stellung und macht beim Zurückkommen dort weiter.
- Größere Bildschirme: Das Brett wächst bis 820 Pixel (vorher 560).

## Neu am 09.12. (Runde M)

- Editor: ⇄ steht jetzt überall, wo Linien zusammenlaufen. Klick auf ⇄, der Knopf „⇄ 1/3“ unter dem Brett oder Taste T
  gehen reihum durch alle gleichen Stellungen. Zweiter eigener Zug in einer Stellung → Rückfrage (Enter = Abbrechen).
  Rechtsklick auf einen Zug: Löschen, Zur Hauptlinie, Hochstufen. Fragen sind im dunklen Modus lesbar.
- Stellungen: Unterreiter ohne hellen Hintergrund (aktiver Reiter blau unterstrichen).
- Dateiauswahl: Gruppen „Weiß“/„Schwarz“ und ein flacher Farbpunkt davor.
- Merger: „Geladen: …“ erscheint auch nach einem Neustart.
- Endspiele: die 20-Züge-Regel gilt nur, wenn die Stellung in diesen 20 Zügen durchgehend remis stand.
- Partien-Check: Gibt es weder neue Partien noch neue Bewertungen und ist das Repertoire unverändert, bleibt der Bericht
  (gleicher Tag, gleiche Einstellungen) – der Start geht dann schneller.
