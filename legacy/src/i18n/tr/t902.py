# Dezember 2026: Repertoire-Editor, Trainer, Report (PDF)
T = [
# Builder-Unterreiter „Repertoire“ (Editor)
("Deine Repertoire-Dateien wie in En Croissant: Linien und Nebenvarianten anklicken, Figuren ziehen (der Zug "
 "wird sofort in die Datei geschrieben, vorher einmal je Sitzung gesichert), Stockfish und Lichess-Datenbank "
 "nebenbei, Kommentare bearbeiten. Tasten: ←/→ Zug zurück/vor, ↑/↓ Nachbarvariante, Pos1/Ende, F dreht das Brett.",
 "Your repertoire files as in En Croissant: click through lines and side variations, drag pieces (the move is "
 "written to the file right away, backed up once per session beforehand), Stockfish and the Lichess database "
 "alongside, edit comments. Keys: ←/→ move back/forward, ↑/↓ neighbouring variation, Home/End, F flips the board."),
("<label>Datei <select", "<label>File <select"),
("Neues Kapitel in dieser Datei", "New chapter in this file"),
("+ Kapitel", "+ Chapter"),
("Anfang (Pos1)", "Start (Home)"),
("Zurück (←)", "Back (←)"),
("Vor (→)", "Forward (→)"),
("Ende der Linie (Ende)", "End of line (End)"),
("Brett drehen (F)", "Flip board (F)"),
("<input type=checkbox id=sf_an> an</label>", "<input type=checkbox id=sf_an> on</label>"),
("<input type=checkbox id=db_an checked> an</label>", "<input type=checkbox id=db_an checked> on</label>"),
("Lichess-Datenbank <label", "Lichess database <label"),
("<h3>Kommentar</h3>", "<h3>Comment</h3>"),
("Kommentar zu diesem Zug …", "Comment on this move …"),
("Kommentar speichern", "Save comment"),
("Diese Variante zur Hauptlinie machen", "Make this variation the main line"),
("Zur Hauptlinie", "Make main line"),
("Variante eine Stufe nach oben", "Move variation up one level"),
("Hochstufen", "Promote"),
("Diesen Zug und alles danach löschen", "Delete this move and everything after it"),
(">Löschen</button>", ">Delete</button>"),
# Fehlermeldungen Editor (JSON)
("Unbekannte Datei.", "Unknown file."),
("Datei nicht lesbar: ", "File not readable: "),
("Die Datei wurde inzwischen außerhalb geändert – sie wird neu geladen.",
 "The file was changed outside the program in the meantime – it is being reloaded."),
("Stellung nicht gefunden – bitte neu laden.", "Position not found – please reload."),
("Ungültiger Zug.", "Invalid move."),
("Kein legaler Zug.", "Not a legal move."),
("Repertoire-Builder nicht geladen.", "Repertoire Builder not loaded."),
("Ungültige Stellung.", "Invalid position."),
("Für die Lichess-Datenbank wird ein Lichess-Token gebraucht (Einstellungen › Allgemein).",
 "The Lichess database needs a Lichess token (Settings › General)."),
("Lichess-Datenbank nicht erreichbar.", "Lichess database not reachable."),
("Kein Stockfish gefunden (Einstellungen › Allgemein › Stockfish herunterladen).",
 "No Stockfish found (Settings › General › Download Stockfish)."),
# Trainer
("Fehler aus Partien", "Mistakes from games"),
("Kritische Stellungen suchen", "Find critical positions"),
("Kritische Stellungen", "Critical positions"),
("Gegner-Vorbereitung", "Opponent preparation"),
(">Wiederholen</a>", ">Review</a>"),
("Wiederholen: deine Repertoire-Stellungen in wachsenden Abständen (1, 3, 7, 16 … Tage); neue kommen nach "
 "und nach dazu, deine echten Partien zählen mit (Schalter „Partien zählen als Wiederholung“). Taktik: Aufgaben aus deinen eigenen Partien. Kritische Stellungen: nur ein Zug hält, und der ist schwer "
 "zu finden. Gegner-Vorbereitung: was ein "
 "Lichess-Spieler gegen dein Repertoire spielt.",
 "Review: your repertoire positions at growing intervals (1, 3, 7, 16 … days); new ones are added bit by bit, and your real games count too (switch “Games count as reviews”). "
 "Tactics: puzzles from your "
 "own games. Critical positions: only "
 "one move holds, and it is hard to find. Opponent preparation: what a Lichess player plays against your repertoire."),
("Lösung zeigen", "Show solution"),
("Weiter (Leertaste)", "Next (space)"),
("Überspringen", "Skip"),
("Im Repertoire-Editor öffnen", "Open in repertoire editor"),
("Neu suchen", "Search again"),
(" kritische Stellungen", " critical positions"),
("Noch nicht gesucht – Stockfish prüft dafür jede Stellung deines Repertoires (einige Minuten, bereits Geprüftes "
 "wird gespeichert).",
 "Not searched yet – Stockfish checks every position of your repertoire for this (a few minutes, positions "
 "already checked are saved)."),
("Vorbereitung …", "Preparing …"),
("Der Repertoire-Builder ist noch nicht bereit – bitte gleich noch einmal versuchen.",
 "The Repertoire Builder is not ready yet – please try again in a moment."),
# Gegner-Vorbereitung
("Lichess-Name <input", "Lichess name <input"),
(" letzte <input", " last <input"),
("> Partien <button", "> games <button"),
(">Auswerten</button>", ">Analyse</button>"),
("Gezeigt werden nur Partien, in denen seine Gegner zufällig dein Repertoire gespielt haben – so siehst du, was er "
 "in deinen Linien wählt. Grün = darauf hast du eine Antwort, rot = fehlt in deinem Repertoire (Klick auf die "
 "Stellung öffnet den Editor).",
 "Only games in which his opponents happened to play your repertoire are shown – so you see what he chooses in "
 "your lines. Green = you have an answer to it, red = missing from your repertoire (clicking the position opens "
 "the editor)."),
("Er mit Weiß – gegen dein Schwarz-Repertoire", "He as White – against your Black repertoire"),
("Er mit Schwarz – gegen dein Weiß-Repertoire", "He as Black – against your White repertoire"),
(" in deinem Repertoire</span>", " in your repertoire</span>"),
("Keine Partie, in der seine Gegner dein Repertoire gespielt haben.",
 "No game in which his opponents played your repertoire."),
("<th>Stellung (er ist am Zug)</th>", "<th>Position (he is to move)</th>"),
("<th>seine Züge</th>", "<th>his moves</th>"),
("fehlt in deinem Repertoire", "missing from your repertoire"),
("in deinem Repertoire", "in your repertoire"),
("Lade Partien …", "Loading games …"),
("Werte aus …", "Analysing …"),
("Bitte einen gültigen Lichess-Namen eingeben.", "Please enter a valid Lichess name."),
("Spieler nicht gefunden.", "Player not found."),
("Lichess antwortet mit Fehler ", "Lichess answers with error "),
("Lichess nicht erreichbar (", "Lichess not reachable ("),
# Einstellungen
("Trainer: neue Stellungen pro Tag", "Trainer: new positions per day"),
("Wie viele noch nie geübte Repertoire-Stellungen „Wiederholen“ täglich dazunimmt.",
 "How many never-practised repertoire positions “Review” adds each day."),
# Report
("Alle Auswertungen des Partien-Checks und deine Repertoire-Linien mit Diagrammen als PDF (im Ausgabeordner)",
 "All Games Check analyses and your repertoire lines with diagrams as a PDF (in the output folder)"),
("Noch kein Partien-Check-Bericht.", "No Games Check report yet."),
("Keine Repertoire-Dateien gefunden.", "No repertoire files found."),
("Erstelle Report …", "Creating report …"),
("PDF wurde nicht erstellt: ", "PDF was not created: "),
("unbekannter Fehler", "unknown error"),
# Tabellen im Partien-Check (aufgeklappt im Report)
("<summary>Tabelle</summary>", "<summary>Table</summary>"),
("<th>Gesamt</th>", "<th>Total</th>"),
("<th>zu Ende</th>", "<th>to the end</th>"),
]

S = [
("'PDF wird erstellt …'", "'Creating PDF …'"),
("'Report: Fehler (siehe Protokoll)'", "'Report: error (see log)'"),
("'PDF gespeichert ✓'", "'PDF saved ✓'"),
]

# Hilfe-Abschnitte Editor, Trainer, Report
T += [
('Repertoire-Editor',
 'Repertoire editor'),
('\n<p>Builder → Unterreiter <b>Editor</b>: deine Repertoire-Dateien zum Durchklicken und Bearbeiten, ähnlich wie in En Croissant.</p>\n<ul>\n<li><b>Links</b> der Zugbaum mit Kapiteln, Nebenvarianten (eingerückt) und Kommentaren (grün). Klick auf einen Zug zeigt die Stellung.</li>\n<li><b>Figuren ziehen</b>: Ein neuer Zug wird sofort in die Datei geschrieben – als Fortsetzung oder, wenn es schon einen Zug gibt, als Nebenvariante. Vor der ersten Änderung je Sitzung legt das Programm eine Sicherung an (repertoire_builder_data/backups).</li>\n<li><b>Stockfish</b> (an/aus) zeigt die drei besten Züge, <b>Lichess-Datenbank</b> die Züge aus der Statistik-Grundlage des Builders; Klick auf einen Zug spielt ihn.</li>\n<li><b>Kommentar</b>: Text zum gewählten Zug bearbeiten und speichern. <b>Zur Hauptlinie</b>, <b>Hochstufen</b> und <b>Löschen</b> ordnen Varianten um bzw. entfernen den Zug samt allem danach.</li>\n<li><b>Tasten</b>: ←/→ Zug zurück/vor, ↑/↓ Nachbarvariante, Pos1/Ende, F dreht das Brett.</li>\n</ul>\n<p>Datei vorher in En Croissant schließen – sonst überschreibt En Croissant die Änderungen beim nächsten Speichern. Wurde die Datei außerhalb geändert, lädt der Editor sie neu.</p>',
 "\n<p>Builder → sub-tab <b>Editor</b>: your repertoire files to click through and edit, similar to En Croissant.</p>\n<ul>\n<li><b>On the left</b> the move tree with chapters, side variations (indented) and comments (green). Clicking a move shows the position.</li>\n<li><b>Drag pieces</b>: a new move is written to the file right away – as a continuation or, if there already is a move, as a side variation. Before the first change in a session the program makes a backup (repertoire_builder_data/backups).</li>\n<li><b>Stockfish</b> (on/off) shows the three best moves, <b>Lichess database</b> the moves from the Builder's statistics basis; clicking a move plays it.</li>\n<li><b>Comment</b>: edit and save the text for the selected move. <b>Make main line</b>, <b>Promote</b> and <b>Delete</b> reorder variations or remove the move with everything after it.</li>\n<li><b>Keys</b>: ←/→ move back/forward, ↑/↓ neighbouring variation, Home/End, F flips the board.</li>\n</ul>\n<p>Close the file in En Croissant first – otherwise En Croissant overwrites the changes the next time it saves. If the file was changed outside the program, the editor reloads it.</p>"),
('\n<p>Der Trainer fragt Züge aus deinem Repertoire ab: Du ziehst auf dem Brett, das Programm sagt, ob es dein Repertoire-Zug war. Vier Arten:</p>\n<ul>\n<li><b>Wiederholen</b> (Spaced Repetition): Jede Stellung, in der du am Zug bist, ist eine Karte. Richtig gelöst kommt sie in wachsenden Abständen wieder (1, 3, 7, 16, 35 … Tage), falsch gelöst sofort noch einmal und dann von vorn. Neue Karten pro Tag stellst du unter Einstellungen ein (Standard 20).</li>\n<li><b>Fehler aus Partien</b>: die Stellungen, in denen du laut Partien-Check vom Repertoire abgewichen bist, die häufigsten zuerst.</li>\n<li><b>Kritische Stellungen</b>: Stellungen, in denen nur der Repertoire-Zug hält (die zweitbeste Möglichkeit ist laut Stockfish mindestens 15 Prozentpunkte Gewinnchance schlechter) und der Zug schwer zu finden ist – in der Lichess-Datenbank findet ihn nur eine Minderheit, oder eine flache Rechnung übersieht ihn. Leichte Züge wie Zurückschlagen zählen nicht. Die Suche startest du einmal mit <b>Kritische Stellungen suchen</b>; sie dauert einige Minuten, Geprüftes wird gespeichert.</li>\n<li><b>Gegner-Vorbereitung</b>: Lichess-Name eingeben, das Programm lädt seine letzten Partien und zeigt, was er in deinen Linien spielt. Grün = du hast eine Antwort, rot = fehlt im Repertoire; Klick öffnet die Stellung im Editor.</li>\n</ul>\n<p>Der Lernstand liegt in repertoire_trainer.json, die kritischen Stellungen in repertoire_critical.json (beide im Programmordner).</p>',
 '\n<p>The trainer quizzes you on moves from your repertoire: you move on the board, the program tells you whether it was your repertoire move. Four kinds:</p>\n<ul>\n<li><b>Review</b> (spaced repetition): every position where you are to move is a card. Solved correctly, it comes back at growing intervals (1, 3, 7, 16, 35 … days); solved wrongly, it comes again right away and then starts over. New cards per day are set in Settings (default 20).</li>\n<li><b>Mistakes from games</b>: the positions where, according to the Games Check, you deviated from your repertoire, most frequent first.</li>\n<li><b>Critical positions</b>: positions where only the repertoire move holds (according to Stockfish the second-best option is at least 15 percentage points of winning chance worse) and the move is hard to find – only a minority finds it in the Lichess database, or a shallow search misses it. Easy moves such as recaptures do not count. Start the search once with <b>Find critical positions</b>; it takes a few minutes, positions already checked are saved.</li>\n<li><b>Opponent preparation</b>: enter a Lichess name, the program loads his latest games and shows what he plays in your lines. Green = you have an answer, red = missing from the repertoire; clicking opens the position in the editor.</li>\n</ul>\n<p>Your progress is stored in repertoire_trainer.json, the critical positions in repertoire_critical.json (both in the program folder).</p>'),
('\n<p>Der Knopf <b>Report (PDF)</b> in der Kopfleiste des Partien-Checks erstellt ein PDF mit allen Tabellen und Grafiken des Partien-Checks (Kennzahlen, Bewertung, Verlauf, Spielvolumen, Prognose …) und danach deinen Repertoire-Linien als Text mit Varianten, Kommentaren und einigen Diagrammen. Die Datei „Repertoire Report JJJJ-MM-TT.pdf“ landet im Ausgabeordner und öffnet sich danach. Für das PDF wird Microsoft Edge (oder Chrome) gebraucht; ohne beide öffnet sich die Druckansicht, dort „Als PDF speichern“ wählen.</p>',
 '\n<p>The <b>Report (PDF)</b> button in the Games Check header creates a PDF with all tables and charts of the Games Check (key figures, evaluation, history, playing volume, forecast …) followed by your repertoire lines as text with variations, comments and some diagrams. The file “Repertoire Report YYYY-MM-DD.pdf” goes to the output folder and opens afterwards. The PDF needs Microsoft Edge (or Chrome); without either, the print view opens – choose “Save as PDF” there.</p>'),
]
