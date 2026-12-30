// Startet den Rule-Bot für alle eingerichteten Lichess-Konten. „hinzufuegen“ als Argument richtet ein weiteres Konto ein.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { bediene, BEDENKZEITEN, BOT_PARTIEN, Plaetze, type KontoEinstellung } from './konto';
import { Lichess, LichessFehler } from './lichess';
import { Maschine } from './maschine';
import type { Wunsch } from './partie';
import { halteWach } from './wach';
import { leererStand, liesBedenkzeiten, type SucheStand } from './suche';
import type { Ergebnis } from './auswertung';
import { ergaenze, holeNach, type MenschListe, type MenschPartie } from './menschen';
import { leereMessung, liesStufen, MESS_AB, MESS_PARTIEN, MESS_STUFEN, type MessStand } from './messung';

const HIER = dirname(fileURLToPath(import.meta.url));
const ORT = process.env.RULE_BOT_ORDNER ?? HIER;
const KONTEN = join(ORT, 'konten.json');
const STUFEN = join(ORT, 'gewaehlte-stufen.json');
const SUCHE = join(ORT, 'bot-suche.json');
const ERGEBNISSE = join(ORT, 'ergebnisse.json');
const MESSUNG = join(ORT, 'messung.json');
const MENSCHEN = join(ORT, 'partien-gegen-menschen.json');
const ENGINE = join(HIER, 'engine.mjs');
const BASIS = process.env.LICHESS_URL ?? 'https://lichess.org';
const TOKEN_SEITE = 'https://lichess.org/account/oauth/token/create?scopes[]=bot:play&description=Rule-Bot';

/** Bis hierher sind alte Voreinstellungen schon angehoben: 2 = 70 statt 20 Bot-Partien am Tag, 3 = auch Blitz, 4 = Stufe 13 statt 11, 5 = neue Regeln ab Stufe 6, 6 = auch Bullet */
interface Einstellungen { fassung?: number; gleichzeitigePartien: number; konten: KontoEinstellung[] }
interface Profil { username: string; title?: string; count?: { all?: number } }

function lade<T>(datei: string, sonst: T): T {
  if (!existsSync(datei)) return sonst;
  try { return JSON.parse(readFileSync(datei, 'utf8').replace(/^\uFEFF/, '')) as T; } catch (f) {
    // Die Meldung selbst kann ein Stück der Datei enthalten, also auch den Token; darum nur die Zeile nennen
    const zeile = (f as Error).message.match(/line (\d+)/)?.[1];
    throw new Error(`${datei} lässt sich nicht lesen. Meist fehlt am Zeilenende ein Komma oder es steht eins zu viel.${zeile ? `\nDie Stelle: etwa Zeile ${zeile}.` : ''}`);
  }
}
/** erst daneben schreiben, dann tauschen: ein Absturz hinterlässt keine halbe Datei */
function speichere(datei: string, inhalt: unknown) {
  writeFileSync(datei + '.neu', JSON.stringify(inhalt, null, 2) + '\n');
  renameSync(datei + '.neu', datei);
}
const melde = (s: string) => console.log(`${new Date().toLocaleTimeString('de-DE')}  ${s}`);

async function hinzufuegen(e: Einstellungen, hoechste: number): Promise<void> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  // Zeilen selbst sammeln, damit auch eingefügte Eingaben mit mehreren Zeilen ankommen
  const zeilen = rl[Symbol.asyncIterator]();
  const frage = async (t: string) => { process.stdout.write(t); const z = await zeilen.next(); if (z.done) throw new Error('Eingabe beendet.'); return z.value.trim(); };
  try {
    console.log(`
Lichess-Konto einrichten
------------------------
1. Lege auf lichess.org ein NEUES Konto für den Bot an. Nimm nicht dein eigenes:
   Ein Bot-Konto wird nie wieder ein normales Konto.
2. Spiele mit dem neuen Konto keine einzige Partie.
3. Öffne dort, im neuen Konto angemeldet, diese Seite und klicke auf "Erstellen":
   ${TOKEN_SEITE}
4. Kopiere den Token (er beginnt mit lip_) und füge ihn hier ein.
   Er wird nur in der Datei konten.json auf diesem PC gespeichert.
`);
    const token = await frage('Token: ');
    if (!token) throw new Error('Kein Token eingegeben.');
    const lichess = new Lichess(token, BASIS);
    const profil = await lichess.anfrage<Profil>('GET', '/api/account');
    if (profil.title !== 'BOT') {
      if (profil.count?.all) throw new Error(`Mit dem Konto „${profil.username}“ wurde schon gespielt (${profil.count.all} Partien). Lichess erlaubt die Umwandlung nur bei unbenutzten Konten. Nichts wurde geändert.`);
      console.log(`
ACHTUNG: „${profil.username}“ wird jetzt für immer ein Bot-Konto.
Du kannst damit nie wieder selbst spielen, und niemand kann das rückgängig machen.
`);
      const antwort = await frage(`Tippe zum Bestätigen den Kontonamen „${profil.username}“ ein (Enter = abbrechen): `);
      if (antwort.toLowerCase() !== profil.username.toLowerCase()) throw new Error('Abgebrochen, das Konto ist unverändert.');
      await lichess.anfrage('POST', '/api/bot/account/upgrade');
      console.log(`„${profil.username}“ ist jetzt ein Bot-Konto.`);
    }
    let gewerteteStufe: number | null = null;
    for (;;) {
      const a = await frage(`Feste Stufe für gewertete Partien, 1 bis ${hoechste} (Enter = vorerst nur ungewertet): `);
      if (!a) break;
      const n = Number(a);
      if (Number.isInteger(n) && n >= 1 && n <= hoechste) { gewerteteStufe = n; break; }
      console.log(`Bitte eine Zahl von 1 bis ${hoechste}.`);
    }
    const neu: KontoEinstellung = { name: profil.username, token, gewerteteStufe, freieStufe: Math.min(6, hoechste), erklaereGewertet: false };
    e.konten = [...e.konten.filter((k) => k.name.toLowerCase() !== neu.name.toLowerCase()), neu];
    speichere(KONTEN, e);
    console.log(`\nGespeichert. ${e.konten.length === 1 ? 'Ein Konto ist' : `${e.konten.length} Konten sind`} eingerichtet.\n`);
  } finally { rl.close(); }
}

/** Fragt je Konto einmal, ob es selbst Bots suchen soll, damit niemand die Datei bearbeiten muss */
async function frageBotSuche(e: Einstellungen, hoechste: number): Promise<void> {
  const offen = e.konten.filter((k) => k.sucheBots === undefined);
  if (!offen.length || !process.stdin.isTTY) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (const k of offen) {
      const a = (await rl.question(`Soll ${k.name} selbst gewertete Partien gegen andere Bots suchen, solange ein Platz für Menschen frei bleibt?
Bei Ja spielt er alle gewerteten Partien auf Stufe ${hoechste}, auch gegen Menschen${k.gewerteteStufe === null ? ' (bisher nur ungewertet)' : k.gewerteteStufe !== hoechste ? ` (bisher Stufe ${k.gewerteteStufe})` : ''}.
[j/n, Enter = ja]: `)).trim().toLowerCase();
      k.sucheBots = !a.startsWith('n');
      if (k.sucheBots) { k.gewerteteStufe = hoechste; k.bedenkzeit ??= BEDENKZEITEN; k.botPartienAmTag ??= BOT_PARTIEN; k.nachTagesgrenze ??= 'ablehnen'; }
      speichere(KONTEN, e);
      console.log(k.sucheBots ? 'Gut, er sucht. Ändern kannst du das in konten.json bei sucheBots.\n' : 'Gut, er sucht nicht. Ändern kannst du das in konten.json bei sucheBots.\n');
    }
  } finally { rl.close(); }
}

/** Fragt je Konto mit Bot-Suche einmal, ob es auch die unteren Stufen messen soll */
async function frageMessung(e: Einstellungen): Promise<void> {
  const offen = e.konten.filter((k) => k.sucheBots && k.messStufen === undefined);
  if (!offen.length || !process.stdin.isTTY) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (const k of offen) {
      const a = (await rl.question(`Soll ${k.name} auch messen, wie stark die Stufen ${MESS_STUFEN} auf Lichess sind?
Dafür spielt er je ${MESS_PARTIEN} ungewertete Partien gegen Bots, sein Rating ändert sich dadurch nicht. Er beginnt,
sobald die höchste Stufe ${MESS_AB} gewertete Partien gegen Bots hat, und sucht danach wieder gewertet.
[j/n, Enter = ja]: `)).trim().toLowerCase();
      k.messStufen = a.startsWith('n') ? '' : MESS_STUFEN;
      if (k.messStufen) k.messPartien ??= MESS_PARTIEN;
      speichere(KONTEN, e);
      console.log(`Gut, er misst ${k.messStufen ? 'mit' : 'nicht'}. Ändern kannst du das in konten.json bei messStufen.\n`);
    }
  } finally { rl.close(); }
}

async function start() {
  const m = new Maschine(ENGINE);
  const hoechste = await m.hoechsteStufe();
  m.ende();
  const e = lade<Einstellungen>(KONTEN, { fassung: 6, gleichzeitigePartien: 3, konten: [] });
  // Jeweils nur einmal: Wer danach selbst wieder den alten Wert einträgt, behält ihn
  const fassung = e.fassung ?? 1;
  if (fassung < 6) {
    e.fassung = 6;
    // Ab Stufe 6 gelten andere Regeln: Bisherige Messpartien dieser Stufen zählen nicht mehr, bleiben aber in einer eigenen Datei
    const alt = lade<Record<string, MessStand>>(MESSUNG, {});
    if (fassung < 5 && Object.values(alt).some((m) => Object.values(m.ergebnisse).some((x) => x.stufe > 5))) {
      speichere(join(ORT, 'messung-alte-stufen.json'), alt);
      for (const m of Object.values(alt)) { m.ergebnisse = Object.fromEntries(Object.entries(m.ergebnisse).filter(([, x]) => x.stufe <= 5)); m.laufend = {}; delete m.gemeldet; }
      speichere(MESSUNG, alt);
      console.log('Die Stufen ab 6 haben neue Regeln und werden neu gemessen. Die bisherigen Messpartien stehen in messung-alte-stufen.json.');
    }
    if (fassung < 2) for (const k of e.konten) if (k.botPartienAmTag === 20) { k.botPartienAmTag = BOT_PARTIEN; console.log(`${k.name} spielt jetzt bis zu ${BOT_PARTIEN} statt 20 Partien am Tag gegen Bots.`); }
    if (fassung < 3) for (const k of e.konten) if (k.bedenkzeit === '10+0') { k.bedenkzeit = '10+0, 5+0'; console.log(`${k.name} spielt gegen Bots jetzt auch Blitz (5+0).`); }
    if (fassung < 6) for (const k of e.konten) if (k.bedenkzeit === '10+0, 5+0') { k.bedenkzeit = BEDENKZEITEN; console.log(`${k.name} spielt gegen Bots jetzt auch Bullet (2+1).`); }
    // Wer Bots sucht, spielte bisher auf der damals höchsten Stufe
    if (fassung < 4) for (const k of e.konten) if (k.sucheBots && k.gewerteteStufe === 11) { k.gewerteteStufe = hoechste; console.log(`${k.name} spielt gewertet jetzt auf Stufe ${hoechste} statt 11.`); }
    speichere(KONTEN, e);
  }
  if (process.argv[2] === 'hinzufuegen') return hinzufuegen(e, hoechste);
  if (!e.konten.length) await hinzufuegen(e, hoechste);
  for (const k of e.konten) {
    for (const s of [k.freieStufe, k.gewerteteStufe]) if (s !== null && !(Number.isInteger(s) && s >= 1 && s <= hoechste)) throw new Error(`konten.json: Die Stufen von ${k.name} müssen zwischen 1 und ${hoechste} liegen (gewerteteStufe darf auch null sein).`);
  }

  // Die erste Fassung merkte sich nur die Stufe als Zahl
  await frageBotSuche(e, hoechste);
  await frageMessung(e);
  for (const k of e.konten) {
    if (k.bedenkzeit !== undefined && !liesBedenkzeiten(k.bedenkzeit)) throw new Error(`konten.json: bedenkzeit von ${k.name} muss wie "10+0" oder "10+0, 5+0, 2+1" aussehen (je 2+1 bis 30 Minuten, höchstens 30 Sekunden pro Zug).`);
    if (k.zuschauer !== undefined && !['alle', 'menschen', 'aus'].includes(k.zuschauer)) throw new Error(`konten.json: zuschauer von ${k.name} muss "alle", "menschen" oder "aus" sein.`);
    if (k.nachTagesgrenze !== undefined && !['ablehnen', 'annehmen'].includes(k.nachTagesgrenze)) throw new Error(`konten.json: nachTagesgrenze von ${k.name} muss "ablehnen" oder "annehmen" sein.`);
    if (k.messStufen !== undefined && !(typeof k.messStufen === 'string' && liesStufen(k.messStufen, hoechste))) throw new Error(`konten.json: messStufen von ${k.name} muss wie "${MESS_STUFEN}" aussehen, mit Stufen von 1 bis ${hoechste}. "" heißt: nicht messen.`);
    if (k.messPartien !== undefined && !(Number.isInteger(k.messPartien) && k.messPartien >= 1)) throw new Error(`konten.json: messPartien von ${k.name} muss eine ganze Zahl ab 1 sein.`);
    const n = k.botPartienAmTag;
    if (n !== undefined && !(Number.isInteger(n) && n >= 0 && n <= 90)) throw new Error(`konten.json: botPartienAmTag von ${k.name} muss zwischen 0 und 90 liegen. Lichess erlaubt 100 Partien zwischen Bots am Tag.`);
  }

  const suchen = lade<Record<string, SucheStand>>(SUCHE, {});
  const ergebnisse = lade<Record<string, Ergebnis>>(ERGEBNISSE, {});
  const messungen = lade<Record<string, MessStand>>(MESSUNG, {});
  const menschen = lade<Record<string, MenschListe>>(MENSCHEN, {});
  const trageEin = (konto: string, neu: MenschPartie[]) => { menschen[konto] = ergaenze(menschen[konto], neu); speichere(MENSCHEN, menschen); };
  const gewaehlt = lade<Record<string, Wunsch | number>>(STUFEN, {});
  const wunsch = (s: string): Wunsch => { const w = gewaehlt[s]; return typeof w === 'number' ? { stufe: w } : (w ?? {}); };
  const plaetze = new Plaetze(e.gleichzeitigePartien);
  const ende = new AbortController();
  let strgC = 0;
  process.on('SIGINT', () => {
    if (++strgC > 1 || !plaetze.laufend) process.exit(0);
    plaetze.schluss = true;
    melde('Keine neuen Partien mehr, das Programm endet nach den laufenden. Noch einmal Strg+C beendet sofort, laufende Partien gehen dann verloren.');
    setInterval(() => { if (!plaetze.laufend) process.exit(0); }, 500);
  });

  console.log('Rule-Bot läuft, solange dieses Fenster offen ist. Beenden mit Strg+C.\n');
  if (process.platform === 'win32') void halteWach(HIER).then((ok) => melde(ok
    ? 'Der PC bleibt wach, solange der Bot läuft. Der Bildschirm darf ausgehen. Laptop am Netzteil lassen und nicht zuklappen (siehe Anleitung).'
    : 'Der Ruhezustand ließ sich nicht sperren. Stell ihn in den Windows-Einstellungen unter „Netzbetrieb“ auf „Nie“, sonst geht der Bot offline.'));
  await Promise.all(e.konten.map((k) => {
    const sag = (s: string) => melde(`[${k.name}] ${s}`);
    sag(`online: ${BASIS}/@/${k.name} – ${k.gewerteteStufe === null ? 'nur ungewertete Partien' : `gewertet auf Stufe ${k.gewerteteStufe}`}, ungewertet per Chat 1 bis ${hoechste}`);
    const lichess = new Lichess(k.token, BASIS);
    // Was ohne diese Liste oder bei einem Absturz gespielt wurde; klappt es nicht, holt es der nächste Start nach
    void holeNach(lichess, k.name, BASIS, menschen[k.name], (id) => ergebnisse[id]?.stufe ?? null).then((neu) => {
      trageEin(k.name, neu);
      const { gesamt, gewertet, ungewertet } = menschen[k.name];
      sag(`Partien gegen Menschen bisher: ${gesamt.partien} (${gewertet.partien} gewertet, ${ungewertet.partien} ungewertet). Liste: partien-gegen-menschen.json`);
    }).catch((f) => sag(`Die Liste der Partien gegen Menschen ließ sich nicht von Lichess ergänzen: ${(f as Error).message}`));
    return bediene({
      eigene: e.konten.map((x) => x.name),
      suche: { stand: (suchen[k.name.toLowerCase()] ??= leererStand()), speichere: () => speichere(SUCHE, suchen) },
      messung: {
        stand: (messungen[k.name.toLowerCase()] ??= leereMessung()), speichere: () => speichere(MESSUNG, messungen),
        bereit: () => Object.values(ergebnisse).filter((x) => x.bot && x.konto === k.name && x.stufe === k.gewerteteStufe).length >= MESS_AB,
      },
      ergebnisNeu: (id, x) => { ergebnisse[id] = x; speichere(ERGEBNISSE, ergebnisse); },
      menschNeu: (id, p) => trageEin(k.name, [{ ...p, link: `${BASIS}/${id}` }]),
      konto: k, lichess, engine: ENGINE, hoechste, plaetze, melde: sag, ende: ende.signal,
      wuensche: {
        lies: (g) => wunsch(`${k.name}/${g}`.toLowerCase()),
        merke: (g, neu) => { const s = `${k.name}/${g}`.toLowerCase(); gewaehlt[s] = { ...wunsch(s), ...neu }; speichere(STUFEN, gewaehlt); },
      },
    });
  }));
}

start().catch((f) => {
  console.error(f instanceof LichessFehler && f.status === 401 ? 'Lichess kennt diesen Token nicht. Bitte noch einmal kopieren.' : (f as Error).message);
  process.exitCode = 1;
});
