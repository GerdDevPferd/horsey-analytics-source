# Horsey Analytics – Web-Fassung (im Aufbau)

Neue Fassung von Horsey Analytics als Web-App, die komplett im Browser läuft: kein Python, keine Installation,
kein Server. In Edge oder Chrome lässt sie sich als App installieren (eigenes Fenster, Springer-Icon, offline nutzbar).
Das bisherige Programm `Horsey Analytics.pyw` im Hauptordner bleibt unverändert und wird weiter gepflegt.

## Stand

**Etappe 6, Teil 1 (Kritische Stellungen):**
- Trainer › Kritische Stellungen: Stockfish sucht Stellungen deines Repertoires, in denen nur dein Zug hält und er schwer zu finden ist (selten in der Datenbank oder eine flache Rechnung übersieht ihn); Strenge Streng/Mittel/Locker wirkt ohne neue Suche; geübt mit demselben Lernstand wie Eröffnungen

**Etappe 5, Teil 6 (Fallen):**
- Repertoire › Stellungen › Fallen: Gegner-Stellungen deines Repertoires, in denen laut Lichess-Datenbank oft ein Zug kommt, der laut Stockfish klar schlecht ist (Grenzen Anteil/Verlust einstellbar); Bestrafung übernehmen
- Trainer › Fallen: die Bestrafung üben (Lösung = deine Repertoire-Antwort, sonst Stockfish)
- Stockfish-Hintergrundrechnungen sprechen Rochaden jetzt in derselben Schreibweise wie das Repertoire (betraf auch „Schwach“)

**Etappe 5, Teil 5 (Gegner, Auswertung):**
- Repertoire › Gegner: Partien eines Lichess-Spielers laden; Explorer über seine Partien (Anteil, Punkte, Wahrscheinlichkeit der Linie, optional nach Alter gewichtet), grün/rot, ob dein Repertoire eine Antwort hat; Liste, wo er dein Repertoire verlässt
- Repertoire › Auswertung: Übersicht je Datei (Stellungen, Linien, Länge, häufigster Zug gegen „typisch“, seltene Züge), Abdeckungsziel mit größten Lücken, Stellungen je Zug, Linien und eigene Züge mit Datenbank-Zahlen; fehlende Zahlen werden auf Knopfdruck geholt und gespeichert

**Etappe 5, Teil 4 (Merger, Ableiten):**
- Repertoire › Merger: fremde PGN (Datei oder Text) mit einer Repertoire-Datei verschmelzen – Konflikte bei eigenen Zügen entscheidest du, Fortsetzungen und neue Gegnerzüge sind vorausgewählt; Zugumstellungen werden erkannt
- Repertoire › Ableiten: Lichess-Partien eines Kontos laden (bis 100.000, Tempo, Zeitraum) und daraus ein Repertoire bauen (eigene Züge ab Anteil, Gegnerzüge bis Abdeckung, Tiefe, optional nach Alter gewichtet); als PGN herunterladen oder direkt im Merger öffnen

**Etappe 5, Teil 3 (Selten, Schwach):**
- Repertoire › Stellungen hat drei Listen: Neu, Selten, Schwach
- Selten: wie oft du jede Stellung in den nächsten N Partien voraussichtlich siehst (Lichess-Statistik, bei zu wenigen Partien alle Tempi/Ratings); Schnitte unter der Schwelle als Kandidaten zum Streichen, Linien ohne Daten gesondert
- Schwach: Stockfish (0,3 s) bewertet jede eigene Stellung und jedes Linien-Ende; gemeldet werden Züge mit Verlust ab n Prozentpunkten und Linien-Enden bis n % Gewinnchance. Ergebnisse bleiben gespeichert, nur Neues wird gerechnet.

**Etappe 5, Teil 2 (Prüfen):**
- Repertoire › Prüfen je Farbe: Konflikte, Lücken, Seitenvarianten (je Datei), deine Züge aus dem anderen Repertoire und Zugumstellungen aus deinen Partien (× ignoriert, ↺ holt zurück)
- „Lücken füllen“ und „Zugumstellungen übernehmen“ schreiben in die Dateien (vorher Sicherung in Web-Backups)

**Etappe 5, Teil 1 (Neue Stellungen):**
- Seitenleiste „Repertoire“ mit den Unterreitern Editor und Neue Stellungen
- Neue Stellungen wie im alten Builder: Lücken aus deinen Partien („× gesehen“) und aus der Vorausschau mit der Lichess-Datenbank („≈× erwartet“, Schwelle und Horizont einstellbar), Brett mit Stockfish und Datenbank, Zug ziehen oder anklicken → „übernehmen“ schreibt ihn in die passende Datei; × ignoriert (↺ holt zurück); Tasten ↑/↓, Enter, Esc
- Datenbank-Antworten bleiben 30 Tage in der Browser-Datenbank (weniger Abfragen bei Lichess)

**Etappe 4, Rest (Stockfish-Bewertung, Prognose):**
- Partien ohne Lichess-Analyse: „Mit Stockfish bewerten“ (1 s je Partie, Stellung am Repertoire-Ende, eigene Engine im Hintergrund)
- Reiter Partien › „Prognose“: Gewinnchance am Repertoire-Ende ↔ Punkte (Tabelle, Steigung je Tiefe, Diagramm) und „fehlerfreies Repertoire“ wie im alten Programm (Fassung 2: Gegner nach Lichess-Statistik auf beiden Seiten, Stockfish 0,2 s, Datenbank ▾, Gewinnchance aus Datenbank/Stockfish, teuerste Abweichungen). Braucht Lichess-Anmeldung; Zwischenstände bleiben gespeichert.

**Etappe 4, Teil 2 (Auswertung, Startseite):**
- Startseite: Trainer-Stand (fällig, neu heute) mit „Jetzt üben“, neue Partien mit Ergebnis und Repertoire-Status, Form der letzten 12 Wochen (Rating je Tempo, Partien und Punkte je Woche)
- Reiter Partien › „Neuerungen & Repertoire-Ende“ und „Abweichungen“: Ranglisten mit Brett, Punkten, letzter Partie und „Im Editor öffnen“
- Reiter Partien › „Eröffnungen“: Ausbeute je Eröffnung und Bewertung am Repertoire-Ende (aus der Lichess-Analyse)

**Etappe 4, Teil 1 (Partien-Check):**
- Reiter „Partien“: neue Partien von Lichess (NDJSON-Export inkl. Lichess-Bewertungen und Eröffnung) und Chess.com
  (Monatsarchive) laden; erster Lauf die letzten 100
- Abgleich mit dem Repertoire wie im alten Programm: Abweichung, Neuerung, Repertoire-Ende, nicht im Repertoire;
  Zähler, wie oft dieselbe Stelle schon vorkam; Filter nach Farbe, Status, Tempo und Zugfolge (deutsche Buchstaben erlaubt)
- Aufklappen zeigt die Stellung mit gespieltem (rot/gelb) und Repertoire-Zug (grün), Link zur Stelle, Analysebrett
- „Partien zählen als Wiederholung“ im Trainer (gleiche Regeln und `partien_sr` wie im alten Programm)
- Einstellungen: Lichess-Name, Übernahme von `lichess_check_<Name>_data.json`

**Etappe 3 (Trainer):**
- Trainer „Eröffnungen“: Spaced Repetition über alle Stellungen, in denen du am Zug bist, Linie für Linie;
  Bewertung 1–4 (abschaltbar), 1 Klick, Kommentar nach der Antwort / vor dem Zug / nach erstem Fehler,
  Hinweis (H), Überspringen (S), im Analysebrett öffnen (A), Auswahl der Repertoires
- Fortschritt: Lernstand je Datei (Neu … ab 3 Wochen), fällig, Anteil richtig, Wiederholungen der letzten 4 Wochen
- Rechnung und Datenformat wie `repertoire_trainer.json` des alten Programms; Einstellungen › „Lernstände übernehmen“
  liest die alte Datei ein (je Stellung gewinnt die zuletzt geübte), „Lernstände als Datei sichern“ lädt sie herunter

**Etappe 2 (Repertoire-Editor):**
- Repertoire-Ordner einmal freigeben (Edge/Chrome); alle .pgn auch in Unterordnern, Regeln wie im alten Programm
  (ohne „Repertoire-Builder *“, „(without rare)“, .info mit anderem Typ). Farbe aus `[Orientation]`, sonst geraten.
- Zugbaum mit Varianten, Kommentaren und `[%eval]`-Bewertungen (einblendbar), Kapitel-Auswahl
- Züge per Ziehen/Klicken, aus Stockfish oder der Lichess-Datenbank werden sofort in die Datei geschrieben;
  Zur Hauptlinie, Hochstufen, Löschen (mit Rückfrage), Kommentar speichert nach Tipp-Pause
- Vor der ersten Änderung je Sitzung Sicherung nach `Web-Backups/<Name>/<Name> Datum.pgn.bak` im Repertoire-Ordner
- Wurde die Datei inzwischen woanders geändert (altes Programm), wird nichts überschrieben, sondern neu geladen
- Lichess-Datenbank mit Filter (Lichess/Meister, Tempo, Elo); Bauernumwandlung mit Auswahl

**Etappe 1 (Grundgerüst):**

- Analysebrett mit Stockfish 19 (WebAssembly, mehrere Threads), drei beste Linien, Pfeile auf dem Brett
- Speicher im Browser (IndexedDB); Stellung und Züge bleiben nach dem Schließen erhalten
- Anmeldung mit Lichess (OAuth mit PKCE, ohne eigenen Server)
- Hell/Dunkel/System, Deutsch/Englisch
- Installierbar als App (PWA)

Noch nicht: Kritische Stellungen, Taktik, Endspiele usw.

## Technik

Svelte 5 + TypeScript, Vite, [Chessground](https://github.com/lichess-org/chessground) (Brett),
[chessops](https://github.com/niklasf/chessops) (Schachregeln), [Stockfish.js](https://github.com/nmrugg/stockfish.js)
(Engine), [idb](https://github.com/jakearchibald/idb) (Speicher), vite-plugin-pwa.

## Entwickeln

```
cd web
npm install
npm run dev      # http://localhost:5173
npm run check    # Typprüfung
npm run build    # Ergebnis in web/dist
```

Stockfish mit mehreren Threads braucht die Header `Cross-Origin-Opener-Policy: same-origin` und
`Cross-Origin-Embedder-Policy: require-corp`. Vite setzt sie lokal; auf Cloudflare Pages kommen sie aus
`public/_headers`. Ohne die Header nimmt die App automatisch die Fassung mit einem Thread.

## Veröffentlichen (später)

Cloudflare Pages mit diesem privaten Repo verbinden: Build-Befehl `npm run build`, Ausgabeordner `dist`,
Stammverzeichnis `web`.

## Lizenz

AGPL-3.0-or-later, siehe [LICENSE](../LICENSE).
