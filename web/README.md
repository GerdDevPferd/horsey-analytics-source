# Horsey Analytics – Web-Fassung (im Aufbau)

Neue Fassung von Horsey Analytics als Web-App, die komplett im Browser läuft: kein Python, keine Installation,
kein Server. In Edge oder Chrome lässt sie sich als App installieren (eigenes Fenster, Springer-Icon, offline nutzbar).
Das bisherige Programm `Horsey Analytics.pyw` im Hauptordner bleibt unverändert und wird weiter gepflegt.

## Stand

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

Noch nicht: Trainer, Partien-Check usw. (Etappen 3–7).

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

GPL-3.0 (wie Chessground und Stockfish).
