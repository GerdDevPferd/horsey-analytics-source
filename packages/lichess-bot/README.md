# rule-bot-lichess – der Rule-Bot auf Lichess

Lässt den Rule-Bot (`packages/regel-engine`) auf einem oder mehreren Lichess-Bot-Konten spielen.
Gegner wählen die Stufe im Chat. Bedienung, Einrichtung und Einstellungen: [paket/Anleitung.txt](paket/Anleitung.txt).

```sh
npm ci                                  # im Hauptordner
node packages/lichess-bot/bauen.mjs     # → packages/lichess-bot/dist/rule-bot-lichess
```

Der gebaute Ordner braucht nur Node.js ab 20, keine weiteren Pakete. Auf Linux oder einem Server: `node rule-bot.mjs`.

- `src/lichess.ts` – API-Anfragen (eine nach der anderen), Streams mit Neuverbinden
- `src/konto.ts` – Herausforderungen annehmen oder ablehnen, Partien starten
- `src/suche.ts` – sucht selbst Partien gegen Bots (freier Platz für Menschen, Tagesgrenze, Pausen, Gegnerwahl)
- `src/auswertung.ts` – Ergebnisse getrennt nach Menschen und Bots
- `src/partie.ts` – eine Partie: ziehen und Chat
- `src/chat.ts` – Chat-Befehle und Antworten (en/de)
- `src/maschine.ts` – Engine als eigener Prozess über UCI
- `src/wach.ts`, `paket/wach-halten.ps1` – hält Windows wach, solange der Bot läuft
- `src/main.ts` – Einrichtung und Start

**Neue Stufen** brauchen hier keine Änderung: Der Bot fragt die Engine über UCI nach der höchsten Stufe (`Skill … max`)
und nimmt die Namen aus `texte.ts`. Neu bauen genügt.

Tests: `tests/lichessBot.test.ts` spielt gegen ein nachgestelltes Lichess. `LICHESS_URL` und `RULE_BOT_ORDNER`
(Ort von `konten.json`) sind dafür als Umgebungsvariablen da.
