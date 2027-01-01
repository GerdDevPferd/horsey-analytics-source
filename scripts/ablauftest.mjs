// Ablauftest der gebauten App (vorher: npm run build): klickt durch, was früher auf der Prüf-Checkliste stand.
// Die Lichess-Datenbank ist nachgebaut, es wird nichts Fremdes abgefragt. Einzelne Abläufe: npm run ablauftest -- Editor
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { preview } from 'vite';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { LADEN, DriveAttrappe, profilDaten } from './testhelfer.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const PORT = +(process.env.PORT || 4178); // PORT=… für mehrere Läufe zugleich
const url = `http://localhost:${PORT}/`;
// Der Rechner von GitHub hat zwei schwache Kerne für drei Abläufe zugleich: Wartezeiten dort dreimal so lang
const LANGSAM = process.env.CI ? 3 : 1;
const { defaultBrowserType: _, ...IPHONE } = devices['iPhone 13'];
const { defaultBrowserType: _a, ...ANDROID } = devices['Pixel 7'];
const { defaultBrowserType: _s, ...IPHONE_SE } = devices['iPhone SE'];
const PC = { viewport: { width: 1280, height: 690 } };
const PGN = '[Event "Weiß"]\n[Orientation "white"]\n\n1. e4 { mein Text } 1... e5 (1... c5 2. Nf3 (2. c3 d5 3. exd5) 2... d6 3. d4) 2. Nf3 (2. Bc4 Nf6) 2... Nc6 3. Bb5 *\n';

/** Nachgebaute Datenbank: gängige Züge zuerst, Anteile 50/30/20 % */
const GAENGIG = ['e2e4', 'd2d4', 'e7e5', 'c7c5', 'g1f3', 'b8c6', 'd7d6', 'd7d5', 'g8f6', 'f1c4', 'f1b5', 'b1c3', 'c2c4', 'e7e6', 'a7a6'];
function datenbank(fen) {
  const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const zuege = [];
  for (const [from, ziele] of p.allDests()) for (const to of ziele) zuege.push({ from, to, promotion: p.board.get(from).role === 'pawn' && (to < 8 || to > 55) ? 'queen' : undefined });
  const rang = (m) => (GAENGIG.indexOf(makeUci(m)) + 100) % 100;
  zuege.sort((a, b) => rang(a) - rang(b));
  const moves = zuege.slice(0, 3).map((m, i) => {
    const n = [5000, 3000, 2000][i];
    return { uci: makeUci(m), san: makeSan(p, m), white: n * 0.48, draws: n * 0.06, black: n * 0.46, averageRating: 1800 };
  });
  return { white: 4800, draws: 600, black: 4600, moves, topGames: [], recentGames: [], opening: null };
}

const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch({ channel: process.env.RAUCHTEST_BROWSER || undefined });

/** Seiten des laufenden Ablaufs: Bei einem Fehler steht im Protokoll, was dort zu sehen war */
const seiten = new AsyncLocalStorage();
const neuerKontext = browser.newContext.bind(browser);
browser.newContext = async (o) => {
  const ctx = await neuerKontext(o);
  const liste = seiten.getStore();
  ctx.on('page', (p) => liste?.push(p));
  return ctx;
};
const zuSehen = async (p) => {
  const text = await Promise.race([p.locator('body').innerText().catch(() => '(nicht lesbar)'), new Promise((ok) => setTimeout(ok, 3000, '(antwortet nicht)'))]);
  return `Seite ${new URL(p.url()).hash}: ${text.replace(/\s+/g, ' ').slice(0, 900)}`;
};
async function seite({ geraet = PC, profile = ['alles'], ls = {}, kv = {}, dateien, vorher, drive, netz, sw, basis = url, leer } = {}) {
  const ctx = await browser.newContext({ ...geraet, locale: 'de-DE', serviceWorkers: sw ? 'allow' : 'block' });
  await ctx.addInitScript(([p, x]) => {
    if (localStorage.getItem('init')) return;
    const alle = { init: '1', 'ansicht-profile': JSON.stringify(p), willkommen: '1', 'handy-hinweis': '1', 'drive-hinweis': '1', nachrechnen: '0', 'lichess-takt': JSON.stringify({ grenze: 1e6, zeiten: [], pauseBis: 0, geaendert: 0 }), ...x };
    for (const k in alle) localStorage.setItem(k, alle[k]);
  }, [profile, ls]);
  if (vorher) await ctx.addInitScript(vorher);
  await ctx.route((u) => u.origin !== new URL(basis).origin && u.protocol.startsWith('http'), (r) => {
    const u = new URL(r.request().url());
    const json = (body) => r.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    if (drive && u.hostname === 'www.googleapis.com') return drive.antworten(r);
    const eigen = netz?.(u, r);
    if (eigen?.haengt) return; // Antwort kommt nie
    if (eigen) return eigen.text === undefined ? json(eigen) : r.fulfill({ body: eigen.text, headers: { 'access-control-allow-origin': '*' } });
    if (u.hostname === 'explorer.lichess.ovh') return json(datenbank(u.searchParams.get('fen')));
    if (u.pathname === '/api/account') return json({ id: 'test', username: 'Test' });
    return r.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000 * LANGSAM);
  page.fehler = [];
  page.on('pageerror', (e) => page.fehler.push(e.message));
  if (process.env.LAUT) page.on('console', (m) => console.log(m.text()));
  await page.goto(basis);
  if (leer) return page;
  await page.evaluate(LADEN, { pgn: PGN, kv: { lang: 'de', 'lichess-token': 'test', ...kv }, dateien });
  await page.reload();
  return page;
}
const gehe = async (p, ziel) => {
  await p.evaluate((h) => (location.hash = h), ziel);
  await p.waitForTimeout(400);
};
const datei = (p, name) =>
  p.evaluate(async (n) => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Repertoires');
    const h = await d.getFileHandle(n).catch(() => null);
    // schreibt die App gerade, wird die Datei beim Lesen ungültig: wie frischLesen() in der App noch einmal holen
    for (let i = 0; h; i++) {
      try {
        return await (await h.getFile()).text();
      } catch (e) {
        if (i === 4) throw e;
        await new Promise((ok) => setTimeout(ok, 50));
      }
    }
    return null;
  }, name);
const flach = (s) => (s ?? '').replace(/\s+/g, ' ');
function soll(ok, text) {
  if (!ok) throw new Error(text);
}
/** wartet, bis die Bedingung gilt */
async function bis(f, text, ms = 15000) {
  const ende = Date.now() + ms * LANGSAM;
  while (Date.now() < ende) {
    if (await f()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(text);
}
const dialogOk = (p, name) => p.locator('.dlg button', { hasText: name }).click();
const GENERATOR = { v: 2, farbe: 'white', start: '', modus: 'anzahl', anzahl: 6, sfMs: 50, vorausschau: 1, kandidaten: 2 };
const generator = (e, mehr = {}) => ({ 'generator-einst': { e: { ...GENERATOR, ...e }, filter: { db: 'lichess', speeds: ['blitz'], ratings: [1800] }, vorgabe: 'solide', mitRep: false, ...mehr } });

/** erster Start mit 44 nachgebauten Partien; eigenes: PGN, das vorher hochgeladen wird */
async function erstesErgebnis(geraet, eigenes, { linien } = {}) {
  const ctx = await browser.newContext({ ...geraet, locale: 'de-DE', serviceWorkers: 'block' });
  const kopf = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const zeit = Date.now() - 5 * 86400000;
  const LINIEN = linien ?? [
    [12, true, 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', 'black'],
    [8, true, 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6', 'white'],
    [8, true, 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'white'],
    [16, false, 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5', 'black'],
  ];
  const partien = LINIEN.flatMap(([n, weiss, moves, winner]) => Array(n).fill({ weiss, moves, winner })).map(({ weiss, moves, winner }, i) => {
    const [ich, er] = [{ user: { name: 'Test', id: 'test' }, rating: 1500 }, { user: { name: 'x' + i, id: 'x' + i }, rating: 1500 }];
    return JSON.stringify({ id: 'li' + i, variant: 'standard', speed: 'blitz', perf: 'blitz', rated: true, createdAt: zeit + i, lastMoveAt: zeit + i + 1, status: 'resign', winner, players: { white: weiss ? ich : er, black: weiss ? er : ich }, moves });
  });
  const tsv = 'eco\tname\tpgn\nC50\tItalian Game\t1. e4 e5 2. Nf3 Nc6 3. Bc4\nC50\tItalian Game: Giuoco Pianissimo\t1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3\nB20\tSicilian Defense\t1. e4 c5\n';
  await ctx.route((u) => u.origin !== new URL(url).origin && u.protocol.startsWith('http'), (r) => {
    const u = new URL(r.request().url());
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: kopf });
    if (u.pathname.startsWith('/api/games/user/')) return r.fulfill({ body: partien.join('\n') + '\n', headers: { ...kopf, 'content-type': 'application/x-ndjson' } });
    if (u.pathname.endsWith('.tsv')) return r.fulfill({ body: tsv, headers: kopf });
    return r.abort();
  });
  // Auf einem ausgelasteten Rechner kommt Stockfish in 60 ms kaum zum Rechnen und urteilt zufällig.
  // Darum hier gleich viele Knoten statt gleich viel Zeit (rund 400 je ms, wie auf einem gewöhnlichen PC).
  await ctx.addInitScript(() => {
    const senden = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...rest) {
      if (typeof m === 'string') m = m.replace(/^go movetime (\d+)$/, (_, ms) => 'go nodes ' + ms * 400).replace(/^(setoption name Threads value) \d+$/, '$1 1');
      return senden.call(this, m, ...rest);
    };
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000 * LANGSAM);
  p.fehler = [];
  p.on('pageerror', (x) => p.fehler.push(x.message));
  await p.goto(url);
  await p.getByRole('button', { name: 'Deutsch' }).click();
  await p.locator('.karte .unten .primary').click();
  if (await p.locator('.karte ol').count()) await p.locator('.karte .unten button').last().click(); // iPhone: im Browser weitermachen
  if (eigenes) {
    await p.locator('.karte .datei input').setInputFiles({ name: 'Weiß.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from(eigenes) });
    await p.locator('.karte .ok').waitFor();
  }
  const e = p.locator('.karte .einstieg');
  await e.getByLabel('Benutzername bei Lichess').fill('Test');
  await e.getByRole('button', { name: 'Partien laden' }).click();
  return { p, e };
}
/** vom Beispiel darf nach dem Entfernen nichts übrig sein */
async function beispielWeg(p) {
  await bis(() => p.evaluate(async () => {
    const ordner = [];
    for await (const n of (await navigator.storage.getDirectory()).keys()) ordner.push(n);
    const dbs = (await indexedDB.databases()).map((d) => d.name);
    return !ordner.some((n) => n.includes('beispiel')) && !dbs.some((n) => n.includes('beispiel')) && !/beispiel/.test(localStorage.getItem('profile') ?? '');
  }), 'Reste vom Beispiel');
}
async function rundgang(geraet, locale) {
  const en = locale.startsWith('en');
  const ctx = await browser.newContext({ ...geraet, locale, serviceWorkers: 'block' });
  const fremd = [];
  await ctx.route((u) => u.origin !== new URL(url).origin && u.protocol.startsWith('http'), (r) => (fremd.push(r.request().url()), r.abort()));
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000 * LANGSAM);
  p.fehler = [];
  p.on('pageerror', (e) => p.fehler.push(e.message));
  const bild = async (n) => process.env.BILDER && (await p.screenshot({ path: `${process.env.BILDER}/${en ? 'en' : 'de'}-${n}.png` }));
  await p.goto(url);
  await p.locator('.karte').waitFor();
  await p.getByRole('button', { name: en ? 'English' : 'Deutsch' }).click();
  await bild('1-willkommen');
  await p.locator('.karte .unten .primary').click();
  const iphone = geraet.userAgent?.includes('iPhone');
  if (iphone) {
    // Leon 30.12.: am iPhone vor den Daten zur Installation einladen, überspringbar
    await p.locator('.karte ol li').nth(2).waitFor();
    await bild('1b-app');
    await p.locator('.karte .unten button').last().click();
  }
  await bild('3-daten');
  soll((await p.locator('.punkte span').count()) === (iphone ? 3 : 2), 'falsche Zahl von Schritten');
  await Promise.all([p.waitForEvent('load'), p.locator('.karte').getByRole('button', { name: en ? 'Take the tour' : 'Rundgang mitmachen' }).click()]);
  const karte = p.locator('.rg');
  await karte.waitFor();
  const st = (n) => bis(async () => (await karte.innerText()).includes(n < 5 ? (en ? `${n} of 4` : `${n} von 4`) : en ? 'cycle' : 'Kreislauf'), `Station ${n} nicht erreicht`);
  await st(1);
  await p.locator('[data-rundgang-ring]').waitFor();
  await p.waitForTimeout(700);
  await bild('5-finden');
  await p.locator('[data-k="beispiel-1"] [data-rg="ed"]').click();
  await st(2);
  await p.locator('[data-rundgang-ring]').waitFor();
  await p.waitForTimeout(700);
  await bild('6-antworten');
  const ziehen = async (von, nach) => {
    const b = await p.locator('main cg-board').filter({ visible: true }).first().boundingBox();
    const f = (q) => [b.x + (b.width * (q.charCodeAt(0) - 96.5)) / 8, b.y + (b.height * (8.5 - +q[1])) / 8];
    await p.mouse.click(...f(von));
    await p.mouse.click(...f(nach));
  };
  await ziehen('c6', 'd4');
  await p.waitForTimeout(400);
  await ziehen('f3', 'd4');
  await st(3);
  await karte.locator('.primary').click();
  await p.locator('[data-rundgang-ring]').waitFor();
  await p.waitForTimeout(3000); // Züge davor laufen ab
  await bild('7-trainieren');
  await ziehen('f3', 'd4');
  await p.waitForTimeout(300);
  if (await p.locator('.note3').count()) await p.locator('.note3').click();
  await st(4);
  await karte.locator('.primary').click();
  await p.locator('[data-rundgang-ring]').waitFor();
  await bild('8-analysieren');
  await p.locator('[data-k="beispiel-1"] [data-rg="an"]').click();
  await st(5);
  await p.waitForTimeout(700);
  await bild('9-fertig');
  soll(await p.evaluate(() => location.hash.startsWith('#analysis')), 'Analyse nicht offen');
  await Promise.all([p.waitForEvent('load'), karte.locator('.primary').click()]);
  await p.locator('.einstieg form').waitFor();
  soll(!(await p.locator('.karte').count()), 'Willkommen kommt noch einmal');
  await p.waitForTimeout(400);
  await bild('10-danach');
  await beispielWeg(p);
  // Wikibooks (Erklärungen) und die Liste der Eröffnungsnamen sind normal; Partien und Abgleich dürfen im Beispiel nichts abfragen
  soll(!fremd.some((u) => /lichess|chess\.com|google/.test(u) && !u.includes('/lichess-org/chess-openings/')), 'fremde Dienste abgefragt: ' + fremd.slice(0, 3).join(' '));
  return p;
}

const HAUPTSTAND = 'horsey-analytics-abgleich.json.gz';
const DRIVE_LS = { 'drive-abgleich': JSON.stringify({ an: true, auto: true }), 'drive-token': JSON.stringify({ token: 'x', ablauf: 9e12 }) };
const karte = (zuletzt) => ({ intervall: 3, ease: 2.5, richtig: 1, falsch: 0, faellig: 9e9, zuletzt });
const lernDaten = (n, zeit = 1000) => ({ trainer: { karten: { ['white|' + n]: karte(zeit) } }, games: { partien: { ['p' + n]: { id: 'p' + n, zeit_ms: 1, farbe: 'white', gegner: n, ergebnis: '1-0', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5' } } }, 'lc-autostart': false });
/** Standard (A) und ein Profil B mit eigenen Daten; der Standard ist schon einmal abgeglichen */
async function zweiProfile(drive, mehr = {}) {
  const p = await seite({ drive, ls: DRIVE_LS, kv: lernDaten('a'), ...mehr });
  await bis(() => drive.dateien.some((d) => d.inhalt), 'kein erster Abgleich');
  await profilDazu(p, 'b', 'Verein');
  return p;
}
const profilDazu = (p, id, name) =>
  p.evaluate(async ([id, name, kv]) => {
    const s = JSON.parse(localStorage.getItem('profile') ?? 'null') ?? { aktiv: 'standard', liste: [{ id: 'standard', name: 'Leon' }] };
    s.liste.push({ id, name });
    localStorage.setItem('profile', JSON.stringify(s));
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Repertoires ' + id, { create: true });
    const w = await (await dir.getFileHandle(id.toUpperCase() + '.pgn', { create: true })).createWritable();
    await w.write('[Event "B"]\n[Orientation "black"]\n\n1. d4 d5 *\n');
    await w.close();
    await new Promise((ok, nein) => {
      const r = indexedDB.open('horsey-analytics-p-' + id, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onerror = nein;
      r.onsuccess = () => {
        const tx = r.result.transaction('kv', 'readwrite');
        for (const [k, v] of Object.entries({ 'repertoire-intern': 'Repertoires ' + id, ...kv })) tx.objectStore('kv').put(v, k);
        tx.oncomplete = () => (r.result.close(), ok());
      };
    });
  }, [id, name, lernDaten(id)]);
/** wechselt wie das Profil-Menü auf der Startseite */
async function wechseln(p, id) {
  await gehe(p, 'start');
  await p.reload();
  const name = await p.evaluate((i) => JSON.parse(localStorage.getItem('profile')).liste.find((x) => x.id === i).name, id);
  await p.locator('main .profil .sum').first().click();
  await Promise.all([p.waitForEvent('load'), p.locator('.pf .name', { hasText: name }).click()]);
}
/** Optionen › Komplett-Sicherung: sichern (gibt den Pfad der Datei) und einspielen */
async function sicherungZeile(p) {
  await gehe(p, 'start');
  await p.evaluate(() => localStorage.setItem('op-gruppe', 'web'));
  await gehe(p, 'settings');
  return p.locator('.zeile', { hasText: /Komplett-Sicherung|Full backup/ }).first();
}
async function sichereAlles(p) {
  const z = await sicherungZeile(p);
  const [d] = await Promise.all([p.waitForEvent('download'), z.getByRole('button', { name: 'Alles sichern' }).click()]);
  return d.path();
}
async function spieleEin(p, datei) {
  await (await sicherungZeile(p)).locator('input[type=file]').setInputFiles(datei);
  await Promise.all([p.waitForEvent('load'), p.locator('.dlg button', { hasText: /Ersetzen|Replace/ }).click()]);
  await p.waitForTimeout(800);
}
/** wartet auf den Abgleich beim Start */
async function gleicheAb(p, drive) {
  const vorher = drive.hochgeladen;
  await gehe(p, 'start');
  // auf das Hochladen dieses Geräts warten, nicht auf ein spätes des anderen
  const hoch = p.waitForRequest((r) => r.method() === 'PATCH' && r.url().includes('/upload/'));
  await p.reload();
  await hoch;
  await bis(() => drive.hochgeladen > vorher, 'kein Abgleich');
  await p.waitForTimeout(500);
}

/** Partien eines erfundenen Lichess-Spielers „Rivalin“ (Spielerseite, Vorbereitung) */
const RIVALIN = [
  // [wie oft, Rivalin hat Weiß, Züge, Sieger]
  [6, false, 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6', 'white'],
  [4, false, 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6', 'black'],
  [5, false, 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6', 'black'],
  [1, false, 'e4 d5 exd5 Qxd5', 'white'],
  [8, true, 'd4 d5 c4 e6 Nc3 Nf6', 'white'],
].flatMap(([n, weiss, moves, winner]) => Array(n).fill({ weiss, moves, winner })).map(({ weiss, moves, winner }, i) => {
  const [ich, er] = [{ user: { name: 'Rivalin' }, rating: 1700 + i }, { user: { name: i % 3 ? 'gast' + i : 'Stammgast' }, rating: 1600 }];
  return JSON.stringify({ id: 'riv' + i, variant: 'standard', speed: i % 4 ? 'blitz' : 'rapid', createdAt: Date.now() - (i + 1) * 5 * 86400000, status: 'resign', winner, players: { white: weiss ? ich : er, black: weiss ? er : ich }, moves });
});
const RIVALIN_NETZ = (u) => (u.pathname === '/api/games/user/Rivalin' ? { text: RIVALIN.join('\n') + '\n' } : u.pathname.endsWith('.tsv') ? { text: 'eco\tname\tpgn\nB20\tSicilian Defense\t1. e4 c5\nB40\tSicilian Defense: French Variation\t1. e4 c5 2. Nf3 e6\nC60\tRuy Lopez\t1. e4 e5 2. Nf3 Nc6 3. Bb5\nD06\tQueen\'s Gambit\t1. d4 d5 2. c4\nB01\tScandinavian Defense\t1. e4 d5\n' } : null);
async function rivalinLaden(geraet, mehr = {}) {
  const p = await seite({ geraet, netz: RIVALIN_NETZ, ...mehr });
  await gehe(p, '#opponent');
  await p.locator('.neu .name').fill('Rivalin');
  await p.locator('.neu .primary').click();
  await p.locator('.wer h2', { hasText: 'Rivalin' }).waitFor();
  return p;
}
const bildVon = async (p, n) => process.env.BILDER && (await p.screenshot({ path: `${process.env.BILDER}/${n}.png` }));

const ABLAEUFE = {
  ...Object.fromEntries([['PC', PC], ['Handy', IPHONE]].map(([geraet, g]) => [`Umwandlung: Auswahl zeigt die Brettfiguren ${geraet}`, async () => {
    // Stellung 2r4k/1P6/8/8/8/8/6p1/K4R2: b7xc8 bzw. g2xf1 wandelt um, einmal mit gedrehtem Brett
    let p;
    for (const satz of ['standard', 'merida'])
      for (const [link, von, nach, farbe] of [['#analysis/line-/2r4k.1P6.8.8.8.8.6p1.K4R2_w_-_-_0_1/w', [1, 1], [2, 0], 'white'], ['#analysis/line-/2r4k.1P6.8.8.8.8.6p1.K4R2_b_-_-_0_1/b', [1, 1], [2, 0], 'black'], ['#analysis/line-/2r4k.1P6.8.8.8.8.6p1.K4R2_w_-_-_0_1/b', [6, 6], [5, 7], 'white']]) {
        if (p) await p.context().close();
        p = await seite({ geraet: g, kv: { optionen: { figuren: satz } } });
        await gehe(p, link.slice(1));
        const brett = p.locator('main .board-wrap:visible').first();
        await brett.locator('cg-board piece').first().waitFor();
        const k = await brett.boundingBox();
        const feld = ([x, y]) => p.mouse.click(k.x + ((x + 0.5) * k.width) / 8, k.y + ((y + 0.5) * k.height) / 8);
        await feld(von);
        await feld(nach);
        const wahl = brett.locator('.promo button');
        await wahl.first().waitFor();
        await p.waitForTimeout(400);
        const bilder = await brett.evaluate((el, f) => [...el.querySelectorAll('.promo piece')].map((x) => {
          const rolle = x.classList[0];
          const muster = document.createElement('piece');
          muster.className = `${rolle} ${f}`;
          el.querySelector('cg-board').append(muster);
          const [a, b] = [getComputedStyle(x), getComputedStyle(muster)];
          const [r, s] = [x.getBoundingClientRect(), muster.getBoundingClientRect()];
          const gleich = a.backgroundImage !== 'none' && a.backgroundImage === b.backgroundImage && Math.abs(r.width - s.width) < 1 && Math.abs(r.height - s.height) < 1;
          muster.remove();
          return `${rolle} ${gleich}`;
        }), farbe);
        soll(bilder.join() === 'queen true,knight true,rook true,bishop true', `${satz} ${farbe}: ${bilder}`);
        if (process.env.BILDER) await brett.screenshot({ path: `${process.env.BILDER}/umwandlung-${geraet}-${satz}-${farbe}-${von[0]}.png` });
        await p.getByRole('button', { name: 'Springer', exact: true }).click();
        await brett.locator(`cg-board piece.knight.${farbe}`).waitFor();
        soll(!(await wahl.count()), 'Auswahl bleibt offen');
      }
    return p;
  }])),
  ...Object.fromEntries([['PC', PC], ['Handy', IPHONE]].map(([geraet, g]) => [`Gegner: Spielerseite ${geraet}`, async () => {
    const eigene = { id: 'ich1', link: 'https://lichess.org/ich1', zeit_ms: Date.UTC(2026, 10, 5), farbe: 'white', gegner: 'rivalin', ergebnis: '1-0', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 c5' };
    const p = await rivalinLaden(g, { kv: { games: { partien: { ich1: eigene } }, 'lc-autostart': false } });
    const o = p.locator('.ansicht:not([hidden])');
    await o.getByText('Sicilian Defense').waitFor();
    // die eigenen Partien kommen etwas später aus dem Speicher
    await o.getByText(/Gegen dich/).first().waitFor();
    let text = flach(await o.innerText());
    // 5 + 4 Schwarzsiege, 8 Weißsiege aus 24 Partien
    soll(/71 % der Punkte aus 24 Partien/.test(text), 'Punkte: ' + text.slice(0, 400));
    soll(/Gegen dich 1× gespielt.*100 %.*05\.11\.2026 gewonnen/i.test(text), 'eigene Partien fehlen: ' + text.slice(0, 700));
    soll(/Stammgast/.test(text) && !/gast1\b/.test(text), 'häufigste Gegner');
    await bildVon(p, `sp-ueberblick-${geraet}`);
    await o.locator('[data-sp="eroeffnungen"]').click();
    soll((await p.evaluate(() => location.hash)) === '#opponent/openings', 'Adresse');
    await o.getByRole('button', { name: 'Rivalin mit Schwarz' }).click();
    const zeilen = o.locator('tbody tr');
    soll((await zeilen.count()) === 3 && /Sicilian Defense.*1\. ?e4 c5.*10/.test(flach(await zeilen.first().innerText())), 'Eröffnungen: ' + flach(await zeilen.first().innerText()));
    await bildVon(p, `sp-eroeffnungen-${geraet}`);
    await zeilen.first().click();
    await bis(async () => /e6/.test(await o.locator('table.db').innerText().catch(() => '')) || /Sf3/.test(await o.locator('table.db').innerText().catch(() => '')), 'Explorer zeigt die Stellung nicht');
    await bildVon(p, `sp-explorer-${geraet}`);
    await o.locator('[data-sp="partien"]').click();
    soll((await o.locator('tbody tr').count()) === 24, 'Partien');
    soll((await o.locator('tbody a').first().getAttribute('href')) === 'https://lichess.org/riv0/black', 'Link zur Partie');
    await o.locator('input[type=search]').fill('ruy');
    await bis(async () => (await o.locator('tbody tr').count()) === 5, 'Suche nach der Eröffnung');
    await bildVon(p, `sp-partien-${geraet}`);
    await o.getByLabel('Bedenkzeit').selectOption('rapid');
    await bis(async () => (await o.locator('tbody tr').count()) === 1, 'Bedenkzeit filtert nicht');
    await p.reload();
    await o.locator('tbody tr').first().waitFor();
    soll((await o.getByLabel('Bedenkzeit').inputValue()) === 'rapid', 'Bedenkzeit nicht gemerkt');
    await o.locator('tbody tr').first().click();
    await bis(() => p.evaluate(() => location.hash.startsWith('#analysis')), 'Analyse öffnet nicht');
    return p;
  }])),
  ...Object.fromEntries([['PC', PC], ['Handy', IPHONE]].map(([geraet, g]) => [`Gegner: Vorbereitung ${geraet}`, async () => {
    const p = await rivalinLaden(g);
    const o = p.locator('.ansicht:not([hidden])');
    const ziehen = async (von, nach) => {
      const b = await o.locator('cg-board').first().boundingBox();
      const f = (q) => [b.x + (b.width * (q.charCodeAt(0) - 96.5)) / 8, b.y + (b.height * (8.5 - +q[1])) / 8];
      await p.mouse.click(...f(von));
      await p.mouse.click(...f(nach));
    };
    const steht = (re, was) => bis(async () => re.test(flach(await o.innerText())), was).catch(async () => soll(false, was + ': ' + flach(await o.innerText()).slice(0, 900)));
    await o.getByRole('button', { name: 'Auf Rivalin vorbereiten' }).click();
    soll((await p.evaluate(() => location.hash)) === '#opponent/preparation', 'Adresse');
    // 1.e4, c5, d6, e5, Nc6 stehen im Repertoire; e6, cxd4 und a6 nicht, 1...d5 kam nur einmal vor
    await steht(/0 ?von 5 Stellungen sitzen.*3 Lücken/, 'Plan');
    await bildVon(p, `vb-plan-${geraet}`);
    await o.locator('li button').first().click();
    await steht(/Hier fehlt dir ein Zug/, 'Lücke');
    await ziehen('d2', 'd4');
    await steht(/d4 gilt jetzt gegen Rivalin/, 'Zug gesetzt');
    await steht(/0 ?von 6 Stellungen sitzen/, 'Zug zählt');
    await o.getByRole('button', { name: 'Rückgängig' }).click();
    await steht(/0 ?von 5 Stellungen sitzen/, 'Rückgängig');
    await ziehen('d2', 'd4');
    await steht(/0 ?von 6 Stellungen sitzen/, 'Zug wieder da');
    await bildVon(p, `vb-stellung-${geraet}`);
    await o.getByRole('button', { name: 'Üben (6 offen)' }).click();
    await steht(/Du beginnst/, 'erste Frage');
    await bildVon(p, `vb-frage-${geraet}`);
    await ziehen('d2', 'd4');
    await steht(/Nicht dein Zug.*e4/, 'Fehler');
    await bildVon(p, `vb-fehler-${geraet}`);
    await o.getByRole('button', { name: 'Weiter' }).click();
    const knopf = o.getByRole('button', { name: 'Lösung zeigen' });
    // die falsche Stellung kommt nach drei anderen wieder
    for (const [i, [frage, von, nach]] of [[/spielt c5/, 'g1', 'f3'], [/spielt e6/, 'd2', 'd4'], [/spielt d6/, 'd2', 'd4'], [/Du beginnst/, 'e2', 'e4'], [/spielt e5/, 'g1', 'f3'], [/spielt Sc6/, 'f1', 'b5']].entries()) {
      await steht(frage, 'Frage ' + i);
      await bis(() => knopf.isEnabled(), 'Züge davor hören nicht auf');
      await p.waitForTimeout(350);
      await ziehen(von, nach);
      await steht(/Richtig/i, 'Antwort ' + i);
    }
    await steht(/6 ?Stellungen geübt, 1 Fehler/, 'Ende');
    await bildVon(p, `vb-ende-${geraet}`);
    await p.reload();
    await steht(/6 ?von 6 Stellungen sitzen.*Alles wiederholen/, 'Übungsstand gemerkt');
    soll(!/e6/.test(await datei(p, 'Weiß.pgn') ?? ''), 'Repertoire verändert');
    await o.getByRole('button', { name: 'Du mit Schwarz' }).click();
    await steht(/Rivalin spielt|1 Lücke|Züge von Rivalin/i, 'andere Farbe');
    return p;
  }])),
  async 'Willkommen: zwei Schritte, Rundgang mit Beispiel, danach alles wieder weg'() {
    return rundgang(PC, 'de-DE');
  },
  async 'Handy, Englisch: Willkommen und Rundgang'() {
    return rundgang(IPHONE, 'en-US');
  },
  async 'Startseite: Aufruf zu Feedback führt zum Formular'() {
    let p;
    for (const geraet of [IPHONE, PC]) for (const neu of [true, false]) {
      if (p) await p.context().close();
      p = await seite({ geraet, kv: neu ? { 'repertoire-intern': 'Leer' } : {}, ls: { 'feedback-bitte': JSON.stringify({ s: 200, tage: 1 }) } });
      const aufruf = p.locator('.fb-aufruf:visible, .fb-zeile:visible');
      await aufruf.waitFor();
      soll((await aufruf.count()) === 1, 'Aufruf nicht genau einmal sichtbar');
      await aufruf.click();
      await p.locator('form.fb textarea').waitFor();
    }
    return p;
  },
  async 'Erster Besuch: Tastatur bleibt im Willkommen, Start ohne Partien, nichts drängt sich auf'() {
    let p;
    for (const [geraet, taktik] of [[PC, true], [IPHONE, false]]) {
      if (p) await p.context().close();
      const ctx = await browser.newContext({ ...geraet, locale: 'en-US', colorScheme: 'dark', serviceWorkers: 'block' });
      await ctx.route((u) => u.origin !== new URL(url).origin && u.protocol.startsWith('http'), (r) => r.abort());
      p = await ctx.newPage();
      p.setDefaultTimeout(15000 * LANGSAM);
      p.fehler = [];
      p.on('pageerror', (e) => p.fehler.push(e.message));
      await p.goto(url);
      await p.locator('.karte').waitFor();
      soll(/invert/.test(await p.locator('.karte .logo').evaluate((e) => getComputedStyle(e).filter)), 'Logo im dunklen Design nicht umgekehrt');
      const drin = () => p.evaluate(() => !!document.activeElement?.closest('.karte'));
      soll(await drin(), 'Fokus nicht im Willkommen');
      for (let i = 0; i < 14; i++) {
        await p.keyboard.press(i % 5 === 4 ? 'Shift+Tab' : 'Tab');
        soll(await drin(), `Tab ${i + 1} führt aus dem Willkommen hinaus`);
      }
      await p.locator('.karte .unten .primary').click();
      if (await p.locator('.karte ol').count()) await p.locator('.karte .unten button').last().click();
      if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/erst-${taktik ? 'pc' : 'handy'}-daten.png` });
      await p.locator('.karte').getByRole('button', { name: taktik ? 'Solve tactics' : 'Play against the Rule-Bot' }).click();
      soll(!(await p.locator('.karte').count()), 'Willkommen bleibt offen');
      await bis(async () => (await p.evaluate(() => location.hash)) === (taktik ? '#trainer/woodpecker' : '#trainer/play'), 'falsches Ziel');
      if (taktik) await p.locator('main button.primary').filter({ visible: true }).first().click();
      await p.locator('main cg-board piece').first().waitFor();
      if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/erst-${taktik ? 'pc' : 'handy'}-los.png` });
      await gehe(p, 'start');
      await p.locator('.einstieg form').waitFor();
      soll(!(await p.locator('.fb-aufruf:visible, .hh, .bsp').count()), 'Hinweise beim ersten Besuch');
    }
    return p;
  },
  async 'Startseite: Auswahl der Funktionen kommt erst am zweiten Tag, höchstens einmal'() {
    const ls = { 'ansicht-profile': '[]', 'erster-erfolg': '1', 'install-nein': '1' };
    let p = await seite({ ls: { ...ls, 'feedback-bitte': JSON.stringify({ s: 60, tage: 1 }) } });
    await p.locator('.gruss').waitFor();
    await p.waitForTimeout(500);
    soll(!(await p.locator('.bsp').count()), 'kommt schon am ersten Tag');
    await p.context().close();
    p = await seite({ ls: { ...ls, 'feedback-bitte': JSON.stringify({ s: 60, tage: 2 }) } });
    await p.locator('.bsp .primary').click();
    await p.locator('.bsp label').nth(1).locator('input').check();
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/mehr-profil.png` });
    await p.locator('.bsp > .primary').click();
    soll(!(await p.locator('.bsp').count()), 'bleibt stehen');
    soll((await p.evaluate(() => localStorage.getItem('ansicht-profile'))) === '["lernen"]', 'Auswahl nicht gespeichert');
    return p;
  },
  async 'Profil: das gerade offene löschen'() {
    const p = await seite({ ls: { profile: JSON.stringify({ aktiv: 'x1', liste: [{ id: 'standard', name: 'Eins' }, { id: 'x1', name: 'Zwei' }] }) } });
    await p.locator('.gruss .sum').click();
    await p.locator('.pf li.akt button').last().click();
    await Promise.all([p.waitForEvent('load'), p.locator('.dlg .primary').click()]);
    await bis(async () => /Eins/.test(await p.locator('.gruss').innerText()), 'nicht zum Standardprofil gewechselt');
    await bis(() => p.evaluate(async () => !(await indexedDB.databases()).some((d) => d.name.endsWith('x1'))), 'Datenbank noch da');
    return p;
  },
  async 'Auswertung › Bewertung: Messpunkt oben und unten wählbar'() {
    for (const geraet of [IPHONE, PC]) {
      const p = await seite({ geraet });
      await gehe(p, 'help/start');
      await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: 'Mit Beispiel ausprobieren' }).click()]);
      await p.locator('.bsp').waitFor();
      await gehe(p, 'games/tab-evaluation');
      const [oben, unten] = ['oben', 'unten'].map((o) => p.locator(`input[name="mpwahl-${o}"]`));
      await oben.first().waitFor();
      const statistik = p.locator('.bericht-tab .gt').first();
      soll((await oben.first().boundingBox()).y < (await statistik.boundingBox()).y, 'Auswahl steht nicht über der ersten Statistik');
      const balken = () => statistik.locator('.auto .wert').allInnerTexts();
      for (const [i, wahl] of [[0, null], [1, oben], [2, unten], [0, oben]]) {
        if (wahl) await wahl.nth(i).check();
        soll((await oben.nth(i).isChecked()) && (await unten.nth(i).isChecked()), `Auswahl ${i} oben und unten verschieden`);
        const soll1 = await statistik.locator('tbody tr').evaluateAll((z, sp) => z.map((r) => (r.children[sp].querySelector('b') ?? r.children[sp]).textContent.trim()), i + 1);
        soll(soll1.length > 1, 'erste Statistik leer');
        await bis(async () => (await balken()).join() === soll1.join(), `Balken zeigen nicht Messpunkt ${i}`);
        soll((await p.locator('.bericht-tab .leit b').innerText()) === soll1[0], `große Zahl passt nicht zu Messpunkt ${i}`);
        if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/bew-${geraet === PC ? 'pc' : 'handy'}-${i}.png` });
      }
      if (geraet === PC) return p;
      if (p.fehler.length) throw new Error('Seitenfehler: ' + p.fehler.join(' | '));
      await p.context().close();
    }
  },
  async 'Beispiel lässt vorhandene Daten in Ruhe'() {
    const p = await seite();
    const vorher = await datei(p, 'Weiß.pgn');
    await gehe(p, 'help/start');
    await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: 'Mit Beispiel ausprobieren' }).click()]);
    await p.locator('.bsp').waitFor();
    await bis(async () => /Stellungen fällig/.test(await p.locator('main').innerText()), 'Lernstand des Beispiels fehlt');
    await p.locator('[data-zeile=games] .kz').click();
    await bis(async () => /Beispielgegner/.test(await p.locator('main').innerText()), 'keine Beispielpartien');
    // das Zahnrad „Prüfen“ darf im Beispiel nichts laden wollen
    await gehe(p, 'games/tab-list');
    await p.locator('.pruefen').click();
    await p.waitForTimeout(500);
    soll(!(await p.locator('.log .error').count()), 'Prüfen meldet einen Fehler');
    await gehe(p, 'start');
    await Promise.all([p.waitForEvent('load'), p.locator('.bsp .primary').click()]);
    await bis(async () => /fällig|neu/.test(await p.locator('main').innerText()), 'eigene Daten fehlen');
    soll((await datei(p, 'Weiß.pgn')) === vorher, 'eigene Datei verändert');
    await beispielWeg(p);
    return p;
  },
  async 'Generator: neues Repertoire erzeugen und speichern'() {
    const p = await seite({ kv: generator({}) });
    await gehe(p, 'generator');
    await p.getByRole('button', { name: 'Erzeugen', exact: true }).click();
    await p.locator('.erg pre').waitFor({ timeout: 60000 * LANGSAM });
    soll(/^6 eigene Züge/.test(await p.locator('.erg b').first().innerText()), 'nicht genau 6 Stellungen: ' + (await p.locator('.erg b').first().innerText()));
    await p.locator('.erg .primary').click();
    await p.locator('.dlg input').fill('Neu');
    await p.locator('.dlg .primary').click();
    await bis(async () => flach(await datei(p, 'Neu.pgn')).includes('1. '), 'Datei fehlt');
    return p;
  },
  async 'Generator: Umfang, Schätzung, Startzüge, Untergrenze, Filter'() {
    const p = await seite({ kv: generator({ modus: 'wahrscheinlich', einsVon: 1000, sfMs: 0 }) });
    await gehe(p, 'generator');
    const schaetz = async () => +((await p.locator('.schaetz').innerText()).match(/ungefähr ([\d.]+)/)?.[1] ?? '0').replace('.', '');
    await bis(async () => (await schaetz()) === 640, 'Schätzung für 1 von 1000 ist nicht 640');
    await p.locator('label.breit input').first().fill('1. e4 c5');
    await bis(async () => (await schaetz()) < 400 && (await schaetz()) > 100, 'Schätzung berücksichtigt die Startzüge nicht');
    const text = await p.evaluate(() => document.querySelector('main').textContent);
    soll(/Untergrenze/.test(text), 'Untergrenze fehlt');
    const gr = p.locator('label', { hasText: 'gründlich' }).locator('input');
    soll(!(await gr.isChecked()), '„gründlich“ ist nicht aus');
    await gr.evaluate((x) => x.click());
    soll(await gr.isChecked(), '„gründlich“ lässt sich nicht einschalten');
    soll(!/Kandidat ab Partien/.test(text), '„Kandidat ab Partien“ ist noch da');
    return p;
  },
  async 'Generator: Beenden und verwenden, dann fortsetzen'() {
    const p = await seite({ kv: generator({ anzahl: 500 }) });
    await gehe(p, 'generator');
    await p.getByRole('button', { name: 'Erzeugen', exact: true }).click();
    await p.getByText(/[3-9]\d* eigene/).first().waitFor({ timeout: 60000 * LANGSAM });
    await p.getByRole('button', { name: 'Beenden und verwenden' }).click();
    await p.locator('.erg pre').waitFor();
    soll(/1\. \S+/.test(await p.locator('.erg pre').innerText()), 'kein Repertoire nach „Beenden“');
    soll(await p.getByText('Vorzeitig beendet').isVisible(), 'Hinweis fehlt');
    soll(await p.getByRole('button', { name: 'Unterbrochenen Lauf fortsetzen' }).isVisible(), 'Fortsetzen fehlt');
    return p;
  },
  async 'Generator: zwei Repertoires ergänzen'() {
    const schwarz = '[Event "Schwarz"]\n[Orientation "black"]\n\n1. e4 c5 *\n';
    const p = await seite({ kv: generator({ modus: 'abdeckung', tiefe: 2, abdeckung: 95, tiefer: false }, { ziel: 'ergaenzen', gewaehlt: ['Weiß.pgn', 'Schwarz.pgn'] }), dateien: { 'Schwarz.pgn': schwarz } });
    await gehe(p, 'generator');
    await bis(async () => (await p.locator('.reps input:checked').count()) === 2, 'Dateien nicht ausgewählt');
    await p.getByRole('button', { name: 'Erzeugen', exact: true }).click();
    await bis(async () => (await p.locator('.erg .datei').count()) === 2 && !(await p.getByRole('button', { name: 'Beenden und verwenden' }).count()), 'nicht zwei Ergebnisse', 60000);
    const karte = p.locator('.erg .datei', { hasText: 'Weiß' });
    await karte.locator('.primary').click();
    soll((await p.locator('.dlg input').inputValue()) === 'Weiß ergänzt', 'Namensvorschlag');
    await p.locator('.dlg .primary').click();
    await bis(async () => !!(await datei(p, 'Weiß ergänzt.pgn')), 'ergänzte Datei fehlt');
    const neu = flach(await datei(p, 'Weiß ergänzt.pgn'));
    soll(neu.includes('mein Text') && neu.includes('3. Bb5'), 'Bestehendes ging verloren');
    soll(neu.length > flach(PGN).length + 10, 'nichts ergänzt');
    soll((await datei(p, 'Weiß.pgn')) === PGN, 'Original verändert');
    return p;
  },
  async 'Editor: Kommentar tippen, sofort die Datei wechseln, dort weiterschreiben'() {
    const p = await seite({ ls: { 'ed-unten': 'kom' }, dateien: { 'Schwarz.pgn': '[Event "Schwarz"]\n[Orientation "black"]\n\n1. e4 c5 *\n' } });
    await gehe(p, 'editor');
    const feld = p.locator('main textarea:visible').first();
    const wahl = p.locator('main select:visible').first();
    await bis(async () => (await wahl.locator('option').count()) >= 2 && (await feld.count()), 'Editor nicht bereit');
    for (const [i, [von, nach]] of [['Weiß.pgn', 'Schwarz.pgn'], ['Schwarz.pgn', 'Weiß.pgn']].entries()) {
      await wahl.selectOption(von);
      await p.waitForTimeout(400);
      await feld.fill('davor' + i);
      await wahl.selectOption(nach);
      await p.waitForTimeout(400);
      await feld.fill('danach' + i);
      await feld.blur();
      await bis(async () => (await datei(p, von)).includes('davor' + i), 'Kommentar der ersten Datei fehlt');
      await bis(async () => (await datei(p, nach)).includes('danach' + i), 'erste Änderung nach dem Wechsel verloren');
    }
    // hin und sofort zurück: der eben getippte Text steht noch da
    await feld.fill('zurück');
    await wahl.selectOption('Schwarz.pgn');
    await wahl.selectOption('Weiß.pgn');
    await p.waitForTimeout(400);
    soll((await feld.inputValue()) === 'zurück', 'nach dem Zurückwechseln alter Text: ' + (await feld.inputValue()));
    soll(!/außerhalb geändert/.test(await p.locator('main').innerText()), 'falsche Meldung');
    return p;
  },
  async 'Partienliste bleibt beim Eintragen neuer Bewertungen stehen, verdeckte Auswertung rechnet erst beim Öffnen'() {
    const partien = Object.fromEntries(Array.from({ length: 260 }, (_, i) => ['p' + i, { id: 'p' + i, link: '', zeit_ms: Date.UTC(2026, 10, 5) - i * 36e5, farbe: 'white', gegner: 'G' + i, ergebnis: '1-0', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#', evals: i < 40 ? null : [20, 20, 20, 20, 20, 20] }]));
    const p = await seite({ kv: { games: { partien }, 'lichess-name': 'x', 'lc-autostart': false }, ls: { nachrechnen: '1' } });
    await gehe(p, 'games/tab-list');
    await bis(async () => (await p.locator('.partie').count()) >= 60, 'Liste fehlt');
    await bis(async () => {
      await p.evaluate(() => scrollBy(0, 4000));
      return (await p.locator('.partie').count()) > 180;
    }, 'Liste lädt nicht nach', 30000);
    const stand = () => p.evaluate(() => [document.querySelectorAll('.partie').length, Math.round(scrollY)]);
    await p.waitForTimeout(500);
    const vor = await stand();
    const eintragen = () => p.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.visibilityState;
    });
    const werte = () => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('horsey-analytics'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('games'); q.onsuccess = () => ok(Object.values(q.result.partien).filter((g) => g.evals_lokal).length); }; }));
    await bis(async () => (await eintragen(), (await werte()) > 0), 'Nachrechnen trägt nichts ein', 60000);
    await p.waitForTimeout(500);
    const nach = await stand();
    soll(nach[0] >= vor[0] && Math.abs(nach[1] - vor[1]) < 50, `Liste springt: ${vor} → ${nach}`);
    // Phasen: erst nachspielen, dann der Bericht; nach einem Besuch woanders stehen die neuen Werte da
    await gehe(p, 'games/tab-phases');
    const n = async () => +(/(\d+) von 260 ausgewählten|Fehler je Partie 260/.exec(flach(await p.locator('.inhalt').innerText()))?.[1] ?? -1);
    await bis(async () => (await n()) >= 220, 'Phasen fehlt');
    const a = await n();
    await gehe(p, 'analysis');
    const w = await werte();
    await bis(async () => (await eintragen(), (await werte()) > w), 'keine weiteren Werte', 60000);
    await gehe(p, 'games/tab-phases');
    await bis(async () => (await n()) > a || (await n()) === -1, 'neue Werte fehlen nach der Rückkehr');
    soll(!p.fehler.length, p.fehler.join());
    return p;
  },
  async 'Editor: Variante als eigene Datei herauslösen und hier entfernen'() {
    const p = await seite();
    await gehe(p, 'editor');
    await p.locator('.baum button, .baum .zug, .baum span', { hasText: /^(1\.\.\.|1…)?\s*c5$/ }).first().click({ button: 'right' });
    await p.locator('.kmenue button', { hasText: 'Variante als eigene Datei' }).click();
    await p.locator('.dlg input').fill('Sizilianisch');
    await p.locator('.dlg .primary').click();
    await dialogOk(p, 'Hier entfernen');
    await bis(async () => !!(await datei(p, 'Sizilianisch.pgn')), 'neue Datei fehlt');
    soll(flach(await datei(p, 'Sizilianisch.pgn')).includes('1. e4 { mein Text } c5 2. Nf3 ( 2. c3 d5 3. exd5 ) 2... d6 3. d4'), 'Inhalt falsch: ' + (await datei(p, 'Sizilianisch.pgn')));
    await bis(async () => !(await datei(p, 'Weiß.pgn')).includes('c5'), 'Variante steht noch im Original');
    soll((await datei(p, 'Weiß.pgn')).includes('Bb5'), 'Original beschädigt');
    return p;
  },
  async 'Editor: Baum mit Gabelungen, Haken schaltet die Seitenvariante im Trainer ab'() {
    const p = await seite({ ls: { 'ed-unten': 'rbaum' } });
    await gehe(p, 'editor');
    await p.locator('.gabel').first().waitFor();
    soll((await p.locator('.gabel .stern').count()) >= 2, '★ am Hauptzug fehlt');
    const neue = async (n) => {
      await gehe(p, 'trainer/openings');
      await bis(async () => flach(await p.locator('main').innerText()).includes(`noch ${n} heute`), `Trainer zeigt nicht ${n} neue Stellungen`);
    };
    await neue(6);
    await gehe(p, 'editor');
    await p.locator('.gabel li', { hasText: 'c3' }).last().locator('input.an').uncheck();
    await neue(5);
    const aus = await p.evaluate(() => new Promise((ok) => (indexedDB.open('horsey-analytics').onsuccess = (e) => (e.target.result.transaction('kv').objectStore('kv').get('varianten-aus').onsuccess = (x) => ok(x.target.result)))));
    soll(aus?.aus?.length === 1, 'Auswahl nicht gespeichert');
    await gehe(p, 'editor');
    await p.locator('.modus button', { hasText: 'Alle' }).click();
    soll((await p.locator('.baum .wurzel .z').count()) > 5, 'Ansicht „Alle“ leer');
    return p;
  },
  async 'Analyse: eigene Datenbank einlesen, benennen, öffnen, löschen'() {
    const p = await seite({ ls: { 'an-zq': 'edb' } });
    await gehe(p, 'analysis');
    await p.locator('.edb input[type=file]').waitFor();
    const pgn = '[White "Anna"]\n[Black "Bert"]\n[Result "1-0"]\n[Date "2024.01.01"]\n\n1. e4 e5 2. Nf3 1-0\n\n[White "Cora"]\n[Black "Dirk"]\n[Result "0-1"]\n\n1. d4 d5 0-1\n';
    await p.locator('.edb input[type=file]').setInputFiles({ name: 'verein.pgn', mimeType: 'text/plain', buffer: Buffer.from(pgn) });
    await p.locator('.edb .import .primary').click();
    await p.locator('.edb .db-zeile').waitFor();
    await p.locator('.dlg .primary').click(); // „eingelesen“
    await p.locator('.edb .db-zeile .name').fill('Verein');
    await p.locator('.edb .db-zeile .lb').fill('Klub');
    await p.locator('.edb .db-zeile .name').focus();
    await bis(async () => /Verein/.test(await p.locator('.edb select.quelle').innerText()) && /Klub/.test(await p.locator('.edb select.quelle').innerText()), 'Name oder Label fehlt');
    await bis(async () => (await p.locator('.edb table').first().locator('tr').count()) === 2, 'nicht zwei Züge');
    const [download] = await Promise.all([p.waitForEvent('download'), p.locator('.edb .db-zeile button').first().click()]);
    soll(/\.pgn$/.test(download.suggestedFilename()), 'Export');
    await p.locator('.edb .pt tr', { hasText: 'Anna' }).click();
    await bis(async () => /Anna/.test(await p.locator('main').innerText()), 'Partie nicht geöffnet');
    await p.locator('.edb').waitFor();
    if (!(await p.locator('.edb .db-zeile').count())) await p.locator('.edb header button').click();
    await p.locator('.edb .db-zeile button').last().click();
    if (await p.locator('.dlg').count()) await p.locator('.dlg .primary').click();
    await bis(async () => !(await p.locator('.edb .db-zeile').count()), 'nicht gelöscht');
    return p;
  },
  async 'Reiter: unbenutzte wandern nach 14 Tagen ins Menü und kommen zurück'() {
    const alt = JSON.stringify({ seit: Date.now() - 20 * 86400000, z: {} });
    const p = await seite({ ls: { 'reiter-nutzung': alt } });
    await gehe(p, 'trainer/openings');
    await p.locator('.punkte').click();
    soll(await p.locator('.drop .autom input').isChecked(), 'Aufräumen ist nicht an');
    const n = +(await p.locator('.punkte .n').innerText());
    soll(n > 0, 'kein Reiter im Menü');
    await p.locator('.drop .eintrag', { hasText: 'Endspiele' }).click();
    await gehe(p, 'trainer/openings');
    await bis(async () => +(await p.locator('.punkte .n').innerText()) === n - 1, 'Reiter kam nicht zurück');
    return p;
  },
  async 'Rule-Bot mit Prüfung nennt die Widerlegung'() {
    const p = await seite({ ls: { 'sp-farbe': 'black', 'sp-zufall': '0', 'sp-blatt': '1' } });
    await gehe(p, 'trainer/play');
    const stufen = p.locator('.ed-l select').nth(1);
    // Stufe 12 (zwei Züge Vorausschau): eine andere Regel springt ein (Veto)
    await stufen.selectOption('12');
    await p.locator('.am-knopf').click();
    await p.locator('.am-inhalt').getByPlaceholder(/Startstellung als FEN/).fill('6k1/2p3p1/1p1p2p1/pP1Pp3/P2r4/R7/5pPP/5R1K w - - 0 29');
    await p.locator('.am-knopf').click();
    await p.getByRole('button', { name: 'Neue Partie' }).click();
    await bis(async () => /wollte Txf2, aber nach …Td1\+ Tf1 Txf1# ist es matt\. Deshalb/.test(flach(await p.locator('.notiz .regel').innerText())), 'keine Widerlegung in der Begründung');
    soll(await p.locator('.r-tag.veto').count() === 1, 'Zugliste ohne Veto');
    soll(/^ab \d+\s*Taugt der Regelzug/.test(flach(await p.locator('.b-zeile.an').innerText())), 'Prüfzeile im Regelblatt leuchtet nicht');
    const [zeile, kasten] = await Promise.all([p.locator('.b-zeile.an').boundingBox(), p.locator('.blatt').boundingBox()]);
    soll(zeile.y >= kasten.y && zeile.y < kasten.y + kasten.height, 'leuchtende Zeile steht außer Sicht');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/rule-bot-10.png` });
    // eigener Zug (Kg8–h7): Regel-Check kommt nach, der Bot antwortet
    const feld = await p.locator('cg-board').boundingBox();
    const klick = (f, r) => p.mouse.click(feld.x + ((7.5 - f) * feld.width) / 8, feld.y + ((r - 0.5) * feld.height) / 8);
    await klick(6, 8);
    await klick(7, 7);
    await bis(async () => (await p.locator('.sp-zuege .z').count()) === 3, 'Bot antwortet nicht');
    await p.locator('.pruef').waitFor();
    // Erläuterungen beider Seiten bleiben in der Zugliste stehen, auch wenn der Bot weitergezogen hat
    soll(await p.locator('.sp-zuege .notiz .regel').count() === 2, 'Begründung eines früheren Bot-Zugs fehlt in der Zugliste');
    soll(/wollte Txf2/.test(flach(await p.locator('.sp-zuege .notiz').first().innerText())), 'erste Begründung ist weg');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/rule-bot-notation.png` });
    await p.getByRole('button', { name: 'Was würde der Bot ziehen?' }).click();
    await p.locator('.hinweis').waitFor();
    return p;
  },
  async 'Alte deutsche Adressen führen ans Ziel und werden englisch'() {
    const p = await seite();
    const ort = () => p.evaluate(() => location.hash);
    // als Lesezeichen (frisch geladen)
    await p.goto(url + '#trainer/spielen');
    await p.reload();
    await p.locator('.ed-l').getByRole('button', { name: 'Neue Partie' }).waitFor();
    soll((await ort()) === '#trainer/play', `Lesezeichen: ${await ort()}`);
    // in der offenen App
    for (const [alt, neu, text] of [
      ['games/tab-fazit', '#games/tab-takeaways', /Fazit/],
      ['positions/selten', '#positions/rare', /Selten/],
      ['suche', '#search', /Stellungssuche/],
      ['hilfe/ueber', '#help/about', /Über Horsey Analytics/],
    ]) {
      await gehe(p, alt);
      await bis(async () => (await ort()) === neu, `${alt}: ${await ort()}`);
      await bis(async () => text.test(await p.locator('main').innerText()), `${alt}: falsche Seite`);
    }
    await p.goBack();
    await bis(async () => (await ort()) === '#search', `Zurück: ${await ort()}`);
    // Klicks in der App ergeben englische Adressen
    await gehe(p, 'trainer');
    await p.locator('main').getByText('Endspiele', { exact: true }).first().click();
    await bis(async () => (await ort()) === '#trainer/endgames', `Klick: ${await ort()}`);
    return p;
  },
  async 'Taktik: anderer Gewinnzug zählt als gelöst, falscher Zug nicht'() {
    // Leons Stellung vom 30.12.: Nach Lxc5+ Tb6 gewinnt Lxb6 so leicht wie Kxe4
    const a = { id: 'a:40', partie: 'a', link: '', gegner: 'Gegnerin', zeit: 1, tempo: 'Blitz', farbe: 'white', art: 'gefunden', gegner_fand: null, gespielt: 'Bxc5+', gespielt_uci: 'e3c5', fen0: '8/1k6/8/2pK4/1r2p3/4B3/5P2/8 b - - 0 40', letzter: 'b7a7', fen: '8/k7/8/2pK4/1r2p3/4B3/5P2/8 w - - 1 41', loesung: ['e3c5', 'b4b6', 'd5e4', 'a7b8', 'c5b6'], loesung_san: ['Bxc5+', 'Rb6', 'Kxe4', 'Kb8', 'Bxb6'], matt: false, wert: 800, wert0: 500, halbzug: 40, motive: ['gabel', 'lang', 'vorteil'] };
    const kv = (p, k) => p.evaluate((k) => new Promise((ok) => (indexedDB.open('horsey-analytics').onsuccess = (e) => (e.target.result.transaction('kv').objectStore('kv').get(k).onsuccess = (x) => ok(x.target.result)))), k);
    for (const geraet of [PC, IPHONE]) {
      const p = await seite({ geraet, kv: { 'trainer-settings': { rating: true, fehlerMin: 10 }, tactics: { partien: { a: 1 }, aufgaben: { 'a:40': a }, geloescht: {} } } });
      await gehe(p, 'trainer/tactics');
      const text = p.locator('.aufgabe .gross');
      const ziehen = async (von, nach) => {
        await p.waitForTimeout(900);
        const b = await p.locator('.tr cg-board').boundingBox();
        for (const q of [von, nach]) await p.mouse.click(b.x + (b.width * (q.charCodeAt(0) - 96.5)) / 8, b.y + (b.height * (8.5 - +q[1])) / 8);
      };
      await text.getByText('Finde den besten Zug für Weiß').waitFor();
      const oben = (await text.boundingBox()).y;
      await ziehen('e3', 'c5');
      await text.getByText('Richtig – weiter.').waitFor();
      if (geraet === IPHONE) {
        await ziehen('c5', 'f8'); // verschenkt den Turm
        await text.getByText(/Nicht die Lösung/).waitFor();
        const karte = (await kv(p, 'trainer')).karten['taktik|a:40'];
        soll(karte.falsch === 1, 'falscher Zug zählt nicht');
        soll(Math.abs(karte.faellig - Date.now() / 1000 - 600) < 30, 'kommt nicht nach den eingestellten 10 Minuten wieder');
        await p.waitForTimeout(700);
        await p.getByRole('button', { name: 'Lösung zeigen' }).click();
        await text.getByText('Kommt wieder: in 10 Min.').waitFor();
        return p;
      }
      await ziehen('c5', 'b6');
      await text.getByText('Lxb6+ gewinnt genauso.').waitFor();
      await p.locator('.tr .zahlen').waitFor();
      soll((await p.locator('.aufgabe .tk-art').innerText()) === 'Gefunden', 'Art der Aufgabe fehlt');
      soll((await text.boundingBox()).y === oben, 'Text verrutscht beim Auflösen');
      soll(/Gelöst! Lösung: Lxc5\+ /.test(flach(await text.innerText()) + ' '), 'Lösung nicht gekürzt: ' + (await text.innerText()));
      if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/taktik-anderer-zug.png' });
      const karte = (await kv(p, 'trainer')).karten['taktik|a:40'];
      soll(karte.richtig === 1 && !karte.falsch, 'zählt nicht als richtig: ' + JSON.stringify(karte));
      soll((await kv(p, 'tactics')).aufgaben['a:40'].loesung.length === 1, 'kürzere Lösung nicht gespeichert');
      soll(!p.fehler.length, p.fehler.join());
      await p.context().close();
    }
  },
  async 'Taktik: alte Lösung endet nicht mitten im Abtausch'() {
    // Leons Stellung vom 30.12.: gespeichert war nur Txe3, nach Kxe3 gewinnen a5 und f4+
    const a = { id: 'a:41', partie: 'a', link: '', gegner: 'Gegner', zeit: 1, tempo: 'Rapid', farbe: 'black', art: 'verpasst', gegner_fand: null, gespielt: 'Kf6', gespielt_uci: 'g5f6', fen0: '8/1p6/p1p1r3/2Pp1pkp/1P1P4/P2R1PP1/5K2/8 w - - 0 41', letzter: 'd3e3', fen: '8/1p6/p1p1r3/2Pp1pkp/1P1P4/P3RPP1/5K2/8 b - - 1 41', loesung: ['e6e3'], loesung_san: ['Rxe3'], matt: false, wert: 500, wert0: 500, halbzug: 81, motive: ['kurz'] };
    const p = await seite({ kv: { 'tk-settings': { stufe: 'locker' }, tactics: { partien: { a: 1 }, aufgaben: { 'a:41': a }, geloescht: {} } } });
    await gehe(p, 'trainer/tactics');
    const text = p.locator('.aufgabe .gross');
    const ziehen = async (von, nach) => {
      await p.waitForTimeout(900);
      const b = await p.locator('.tr cg-board').boundingBox();
      for (const q of [von, nach]) await p.mouse.click(b.x + (b.width * (104.5 - q.charCodeAt(0))) / 8, b.y + (b.height * (+q[1] - 0.5)) / 8);
    };
    await text.getByText('Finde den besten Zug für Schwarz').waitFor();
    await ziehen('e6', 'e3');
    await text.getByText('Richtig – weiter.').waitFor();
    await ziehen('f5', 'f4');
    await text.getByText('Gelöst!').waitFor();
    soll(/Txe3 Kxe3 (a5|f4\+)/.test(flach(await text.innerText())), 'Lösung ohne Schlusszug: ' + (await text.innerText()));
    return p;
  },
  async 'Handy: Unterreiter von Taktik und Werkzeuge'() {
    const p = await seite({ geraet: IPHONE });
    await gehe(p, 'trainer/tactics');
    for (const s of ['Blunder finden', 'Besserer Zug', 'Woodpecker']) soll(await p.locator('main').getByText(s, { exact: true }).first().isVisible(), `${s} nicht zu sehen`);
    await gehe(p, 'generator');
    for (const s of ['Generator', 'Merger']) soll(await p.locator('main').getByText(s, { exact: true }).first().isVisible(), `${s} nicht zu sehen`);
    return p;
  },
  async 'Handy: „Mehr“ in der Leiste erreicht alles, was am PC links unten steht'() {
    for (const geraet of [IPHONE, ANDROID, IPHONE_SE]) {
      const p = await seite({ geraet });
      const namen = p.locator('nav .name:visible');
      soll((await namen.allInnerTexts()).join() === 'Start,Trainer,Repertoire,Auswertung,Analyse,Mehr', 'Leiste: ' + (await namen.allInnerTexts()).join());
      const felder = await namen.evaluateAll((n) => n.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); }).map((r) => [r.left, r.right]));
      soll(felder.every(([l, r], i) => l >= 0 && r <= geraet.viewport.width && (!i || l > felder[i - 1][1])), 'Namen stoßen aneinander: ' + JSON.stringify(felder));
      const mehr = p.locator('[data-nav=mehr]');
      const pop = p.locator('.mehr-pop');
      for (const [name, ziel] of [['Export', 'export'], ['Optionen', 'settings'], ['Protokoll', 'log'], ['Feedback', 'feedback'], ['Hilfe', 'help']]) {
        await mehr.click();
        await pop.getByRole('button', { name }).click();
        await bis(() => p.evaluate((z) => location.hash.startsWith('#' + z), ziel), `${name} öffnet nicht`);
        soll((await pop.count()) === 0, 'Menü bleibt offen');
      }
      await mehr.click();
      if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/mehr-${geraet.viewport.width}.png` });
      const farbe = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const vorher = await farbe();
      const design = pop.getByRole('button', { name: 'Design' });
      await design.click();
      if ((await farbe()) === vorher) await design.click();
      await bis(async () => (await farbe()) !== vorher, 'Design wechselt nicht');
      await pop.locator('summary').click();
      await bis(async () => (await pop.locator('details[open] input, details[open] button').count()) > 1, 'Anwendungszwecke fehlen');
      if (geraet === IPHONE_SE) return p;
      if (p.fehler.length) throw new Error('Seitenfehler: ' + p.fehler.join(' | '));
      await p.context().close();
    }
  },
  async 'Installieren: Hinweis nach dem ersten Erfolg, Eintrag in der Leiste'() {
    const angebot = (p, wahl) => p.evaluate((outcome) => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      e.prompt = async () => void (window.gefragt = (window.gefragt ?? 0) + 1);
      e.userChoice = Promise.resolve({ outcome });
      dispatchEvent(e);
    }, wahl);
    // PC: ohne Erfolg kein Hinweis, der Eintrag links unten ist da und öffnet ohne Angebot die Anleitung
    let p = await seite();
    const eintrag = p.locator('nav [data-nav=installieren]:visible');
    await angebot(p, 'dismissed');
    await eintrag.waitFor();
    await p.waitForTimeout(500);
    soll(!(await p.locator('.bsp').count()), 'Hinweis vor dem ersten Erfolg');
    await eintrag.click();
    await bis(() => p.evaluate(() => window.gefragt === 1), 'Fenster des Browsers öffnet nicht');
    await eintrag.click();
    await p.locator('.id').waitFor();
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/inst-pc-anleitung.png` });
    await p.keyboard.press('Escape');
    soll(!(await p.locator('.id').count()), 'Anleitung bleibt offen');
    await p.context().close();
    // erste Übung: eine Minute im Trainer, auch ohne Trainingsplan
    p = await seite({ vorher: () => { const alt = setInterval; window.setInterval = (f, ms, ...x) => alt(f, ms === 5000 ? 50 : ms, ...x); } });
    await angebot(p, 'accepted');
    await gehe(p, 'trainer/openings');
    await p.waitForTimeout(200);
    await p.mouse.click(640, 400);
    await bis(() => p.evaluate(() => !!localStorage.getItem('erster-erfolg')), 'erste Übung nicht gemerkt');
    await gehe(p, 'start');
    await p.locator('.bsp').waitFor();
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/inst-pc-hinweis.png` });
    await p.locator('.bsp .primary').click();
    await bis(async () => (await p.evaluate(() => window.gefragt === 1)) && !(await p.locator('.bsp').count()), 'Installieren-Knopf wirkt nicht');
    await p.evaluate(() => dispatchEvent(new Event('appinstalled')));
    await bis(async () => !(await p.locator('nav [data-nav=installieren]').count()), 'Eintrag bleibt nach dem Installieren');
    await p.context().close();
    // höchstens an drei Tagen
    p = await seite({ ls: { 'erster-erfolg': '1', 'install-gezeigt': JSON.stringify(['a', 'b', 'c']) } });
    await angebot(p, 'accepted');
    await p.waitForTimeout(500);
    soll(!(await p.locator('.bsp').count()), 'Hinweis kommt am vierten Tag noch');
    await p.context().close();
    // iPhone: „Für den PC gebaut“ verdeckt die Startseite nicht, sondern kommt erst bei Funktionen für den PC (Leon 30.12.)
    p = await seite({ geraet: IPHONE, ls: { 'handy-hinweis': '' } });
    await p.locator('.bsp').waitFor();
    soll(!(await p.locator('.hh').count()), 'PC-Hinweis auf der Startseite');
    await gehe(p, 'trainer/openings');
    soll(!(await p.locator('.hh').count()), 'PC-Hinweis im Trainer');
    await gehe(p, 'positions');
    await p.locator('.hh .primary').click();
    await gehe(p, 'start');
    await p.locator('.bsp').waitFor();
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/inst-iphone-hinweis.png` });
    await p.locator('.bsp button').last().click();
    soll(!(await p.locator('.bsp').count()), 'Nein danke wirkt nicht');
    await p.locator('[data-nav=mehr]').click();
    soll((await p.locator('.mehr-pop button').first().innerText()).trim() === 'App installieren', 'nicht der oberste Eintrag');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/inst-iphone-mehr.png` });
    await p.locator('.mehr-pop button').first().click();
    soll((await p.locator('.id li').count()) === 3, 'Anleitung fehlt');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/inst-iphone-anleitung.png` });
    await p.locator('.id .primary').click();
    await p.context().close();
    // als App vom Home-Bildschirm: kein Eintrag, kein Hinweis
    p = await seite({ geraet: IPHONE, vorher: () => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }) });
    await p.locator('[data-nav=mehr]').click();
    soll(!(await p.locator('.bsp, .mehr-pop [data-nav=installieren]').count()), 'Eintrag in der installierten App');
    return p;
  },
  async 'Handy: Tableisten nur waagerecht, nichts ragt rechts hinaus, Rollstand bleibt'() {
    const p = await seite({ geraet: IPHONE_SE });
    await gehe(p, 'help/start');
    await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: 'Mit Beispiel ausprobieren' }).click()]);
    await p.locator('.bsp').waitFor();
    for (const s of ['trainer/openings', 'trainer/tactics', 'editor', 'games/tab-list', 'games/tab-overview', 'games/tab-evaluation', 'games/tab-forecast', 'games/tab-coverage', 'analysis', 'export', 'settings']) {
      await gehe(p, s);
      await p.waitForTimeout(300);
      const m = await p.evaluate(() => ({
        senkrecht: [...document.querySelectorAll('main .reiterleiste')].filter((e) => e.offsetWidth && getComputedStyle(e).overflowY !== 'hidden').length,
        breit: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        zoom: [...document.querySelectorAll('main input:not([type=checkbox], [type=radio], [type=range], [type=file]), main select, main textarea')].filter((e) => e.offsetWidth && parseFloat(getComputedStyle(e).fontSize) < 16).length,
      }));
      soll(!m.senkrecht && m.breit <= 0 && !m.zoom, `${s}: ${JSON.stringify(m)}`);
    }
    await gehe(p, 'games/tab-list');
    await p.evaluate(() => scrollTo(0, 900));
    await p.waitForTimeout(200);
    await p.locator('[data-nav=trainer]').click();
    await bis(async () => (await p.evaluate(() => scrollY)) < 300, 'neue Ansicht beginnt nicht oben');
    await p.locator('[data-nav=games]').click();
    await bis(async () => Math.abs((await p.evaluate(() => scrollY)) - 900) < 60, 'Liste springt an den Anfang');
    return p;
  },
  async 'Handy: Seiten mit Brett stehen fest, nur der Inhalt darunter rollt'() {
    for (const geraet of [IPHONE, IPHONE_SE]) {
      const p = await seite({ geraet });
      await gehe(p, 'help/start');
      await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: 'Mit Beispiel ausprobieren' }).click()]);
      await p.locator('.bsp').waitFor();
      for (const s of ['trainer/openings', 'trainer/better-move', 'trainer/endgames', 'trainer/conversion', 'trainer/play', 'editor', 'positions/new', 'analysis']) {
        await gehe(p, s);
        if (s === 'trainer/endgames') await p.locator('.lek').first().tap(); // am Handy steht erst nur die Liste da
        await p.locator('main .cg-wrap').locator('visible=true').first().waitFor();
        await p.waitForTimeout(400);
        const m = await p.evaluate(() => {
          const brett = [...document.querySelectorAll('main .cg-wrap')].find((e) => e.offsetWidth > 150);
          const teil = brett.closest('.tr, .ed');
          const fest = brett.closest('.tr-m, .ed-m, .mitte') ?? brett.closest('.brett');
          const lage = () => Math.round(brett.getBoundingClientRect().top);
          const vorher = lage();
          teil.scrollTop = 1e6;
          const b = brett.getBoundingClientRect();
          const r = { springt: lage() - vorher, seite: document.documentElement.scrollHeight - innerHeight, rechts: b.right - innerWidth, platz: Math.round(teil.getBoundingClientRect().bottom - fest.getBoundingClientRect().bottom) };
          teil.scrollTop = 0;
          return r;
        });
        soll(!m.springt && m.seite <= 0 && m.rechts <= 0 && m.platz >= 90, `${s} (${geraet.viewport.width}): ${JSON.stringify(m)}`);
      }
      if (geraet === IPHONE_SE) return p;
      if (p.fehler.length) throw new Error('Seitenfehler: ' + p.fehler.join(' | '));
      await p.context().close();
    }
  },
  async 'Handy: Exporte gehen ins Teilen-Menü'() {
    const p = await seite({
      geraet: IPHONE,
      vorher: () => {
        window.geteilt = [];
        navigator.canShare = () => true;
        navigator.share = async (d) => {
          if (window.abbrechen) throw new DOMException('', 'AbortError');
          window.geteilt.push([d.files[0].name, d.files[0].size]);
        };
      },
    });
    await gehe(p, 'settings');
    const teilen = async (knopf, muster) => {
      await knopf.click();
      await bis(() => p.evaluate((m) => window.geteilt.some(([n, g]) => new RegExp(m).test(n) && g > 0), muster), `${muster} nicht geteilt`);
    };
    await teilen(p.getByRole('button', { name: 'Alle als ZIP' }).locator('visible=true').first(), '\\.zip$');
    await p.evaluate(() => { localStorage.setItem('op-gruppe', 'web'); dispatchEvent(new Event('op-gruppe')); });
    const zeile = p.locator('main').getByText(/Zuletzt gesichert/);
    // abgebrochen zählt nicht als gesichert
    await p.evaluate(() => (window.abbrechen = true));
    await p.getByRole('button', { name: 'Alles sichern' }).click();
    await p.waitForTimeout(1500);
    soll(/noch nie/.test(await zeile.innerText()), 'abgebrochene Sicherung gilt als gesichert');
    await p.evaluate(() => (window.abbrechen = false));
    await teilen(p.getByRole('button', { name: 'Alles sichern' }), '\\.gz$|\\.json');
    await bis(async () => !/noch nie/.test(await zeile.innerText()), 'Sicherung nicht vermerkt');
    return p;
  },
  async 'Handy: „Durchsuchen“ bei Stellungen ohne Dateizugriff (Safari)'() {
    const p = await seite({ geraet: IPHONE, vorher: () => delete window.showOpenFilePicker });
    await gehe(p, 'positions/new');
    const oeffnen = async () => {
      await p.locator('.am-knopf').click();
      await p.getByRole('button', { name: 'Repertoire-Dateien' }).click();
    };
    const da = p.locator('.dzeile', { hasText: 'Extra.pgn' });
    await oeffnen();
    const [wahl] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Durchsuchen …' }).first().click()]);
    await wahl.setFiles({ name: 'Extra.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from('[Event "Extra"]\n[Orientation "white"]\n\n1. d4 d5 2. c4 e6 *\n') });
    await bis(async () => (await da.count()) === 1, 'Datei nicht übernommen');
    await p.reload();
    await p.waitForTimeout(800);
    await oeffnen();
    await bis(async () => (await da.count()) === 1, 'Datei nach dem Neuladen weg');
    return p;
  },
  async 'Handy im Profil Basis: ▾ öffnet Funktionen anderer Profile'() {
    const p = await seite({ geraet: IPHONE, profile: [] });
    await gehe(p, 'trainer/openings');
    await p.locator('.punkte').click();
    await p.locator('.drop .eintrag.matt', { hasText: 'Taktik' }).click();
    await bis(() => p.evaluate(() => location.hash === '#trainer/tactics'), 'Taktik öffnet nicht');
    soll((await p.evaluate(() => JSON.parse(localStorage.getItem('ansicht-profile')).length)) === 1, 'Profil nicht dazugeschaltet');
    return p;
  },
  async 'Spielen: Selteneres steckt hinter „Mehr Einstellungen“ und wirkt trotzdem'() {
    const p = await seite();
    await gehe(p, 'trainer/play');
    const links = p.locator('.ed-l');
    const mehr = p.locator('.am-knopf');
    const drin = p.locator('.am-inhalt');
    const fen = drin.getByPlaceholder(/Startstellung als FEN/);
    soll((await links.locator('select').count()) === 3 && !(await fen.count()), 'zugeklappt sind nicht nur Gegner, Stufe und Farbe zu sehen');
    await mehr.click();
    for (const s of ['Repertoire', 'Startstellung', 'Regel-Check']) soll(await drin.getByText(s).first().isVisible(), `${s} fehlt`);
    soll((await drin.locator('input[type=checkbox]').count()) === 2, 'Häkchen fehlen');
    await fen.fill('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    await drin.locator('input[type=checkbox]').last().uncheck();
    await mehr.click();
    soll(/FEN.*ohne Regel-Check/.test(await links.innerText()), 'Abweichungen stehen nicht da');
    await links.getByRole('button', { name: 'Neue Partie' }).click();
    await bis(async () => (await p.locator('.ed-m piece:not(.ghost)').count()) === 3, 'FEN wirkt zugeklappt nicht');
    soll(await p.locator('.ed-r').getByRole('button', { name: 'Aufgeben' }).isVisible(), 'Knöpfe zur Partie fehlen');
    // während der Partie ist nur sie zu sehen; Regelblatt und neue Partie stehen im Menü
    soll(!(await links.isVisible()), 'Einrichten steht noch neben dem Brett');
    await mehr.click();
    await p.locator('.am-inhalt .am-p', { hasText: 'Regelblatt' }).click();
    soll((await links.locator('.b-zeile').count()) > 3, 'Regelblatt klappt nicht auf');
    await mehr.click();
    await drin.locator('select').first().selectOption('stockfish');
    soll((await drin.locator('select').count()) === 6, 'Stufe für den Regel-Check fehlt bei Stockfish');
    return p;
  },
  async 'Regelblatt: lässt sich während der Partie aus- und wieder einblenden'() {
    let p;
    for (const [name, geraet] of [['pc', PC], ['handy', IPHONE]]) {
      p = await seite({ geraet });
      await gehe(p, 'trainer/play');
      await p.locator('.ed-l').getByRole('button', { name: 'Neue Partie' }).click();
      const knopf = p.locator('.ed-r').getByRole('button', { name: 'Regelblatt' });
      const zeile = p.locator('.ed-l .b-zeile').first();
      await knopf.click();
      await bis(() => zeile.isVisible(), `${name}: Regelblatt klappt nicht auf`);
      await bis(() => zeile.evaluate((e) => e.getBoundingClientRect().top < innerHeight - 40), `${name}: Regelblatt steht außerhalb des Bildes`);
      await p.locator('.ed-l .b-titel .auf').click();
      await bis(async () => !(await zeile.count()), `${name}: Regelblatt klappt nicht zu`);
      await bildVon(p, `regelblatt-zu-${name}`);
      await knopf.click();
      await bis(() => zeile.isVisible(), `${name}: Regelblatt kommt nicht zurück`);
      await p.waitForTimeout(600);
      await bildVon(p, `regelblatt-auf-${name}`);
    }
    return p;
  },
  async 'Volle Reiter: Selteneres eingeklappt, wirkt und nennt Abweichungen'() {
    const p = await seite();
    const mehr = p.locator('.am-knopf');
    const drin = p.locator('.am-inhalt section', { hasText: 'Mehr Einstellungen' });
    const abw = async (muster, was) => {
      await mehr.click();
      await bis(async () => muster.test(flach(await p.locator('main .abw:visible').innerText())), `${was}: Abweichung steht nicht da`);
    };
    // Reiter → Zahl der eingeklappten Bedienfelder (Auswahl, Eingaben, Knöpfe), damit keines verloren geht
    const felder = { 'positions/new': 5, 'positions/rare': 5, 'positions/weak': 3, 'positions/traps': 2, derive: 15, search: 2, 'games/tab-mistakes': 7 };
    for (const [ziel, n] of Object.entries(felder)) {
      await gehe(p, ziel);
      soll(!(await p.locator('.am-inhalt').count()), `${ziel}: Menü nicht zu`);
      await mehr.click();
      await drin.waitFor();
      // auf langsamen Rechnern steht hier kurz noch der Inhalt des vorigen Reiters
      let da;
      await bis(async () => (da = await drin.locator('select, input, button').count()) === n, `${ziel}: nicht ${n} Bedienfelder unter „Mehr Einstellungen“`).catch((e) => { throw new Error(`${e.message} (sondern ${da})`); });
    }
    await drin.locator('select').first().selectOption('knight');
    await abw(/Springer/, 'Fehler');
    await gehe(p, 'positions/weak');
    await mehr.click();
    await drin.locator('select').nth(1).selectOption('20');
    await abw(/schlechter um −20/, 'Stellungen');
    await gehe(p, 'derive');
    await mehr.click();
    await drin.locator('.ab-e input[type=number]').first().fill('300');
    await abw(/letzte 300 Partien/, 'Ableiten');
    // Endspiele aus Partien
    await gehe(p, 'trainer/endgames');
    await p.getByRole('tab', { name: 'Aus deinen Partien' }).click();
    await mehr.click();
    soll((await drin.locator('select').count()) === 3 && (await drin.locator('input[type=file]').count()) === 1, 'Endspiele: Filter oder Import fehlen');
    return p;
  },
  async 'Endspiele: Für dich zuerst nennt die Lektion aus deinen Partien'() {
    // Damenendspiel gegen Bauern: Schwarz steht auf Gewinn und verschenkt ihn mit dem letzten Zug
    const moves = 'e4 e5 d4 exd4 Qxd4 Nc6 Qe3 Nf6 Nc3 Bb4 Bd2 O-O O-O-O Re8 Bc4 Bxc3 Bxc3 Nxe4 Nf3 Nxc3 Qxe8+ Qxe8 bxc3 d6 Rhe1 Be6 Bxe6 fxe6 Nd4 Nxd4 Rxd4 Qf7 Rf4 Qxf4+ Kb2 Qxf2 Rxe6 Qxg2 Re7 Qxh2 Rxc7 Qh6 Rxb7 g6 Rxa7 Qf8 Rxa8 Qxa8 Kb3 Qd5+ Kb2 Kf7';
    const evals = moves.split(' ').map((_, i, l) => (i === l.length - 1 ? 0 : -900));
    const g = { id: 'e', link: '', zeit_ms: Date.now() - 86400000, farbe: 'black', gegner: 'Endspielfreund', ergebnis: '1/2-1/2', tempo: 'Blitz', plattform: 'lichess', moves, evals };
    const p = await seite({ kv: { games: { partien: { e: g } }, 'lc-autostart': false } });
    await gehe(p, 'trainer/endgames');
    const z = p.locator('.zuerst .grund');
    await z.waitFor();
    soll(/Dame gegen Bauer.*Verpasst: 1 Gewinn$/.test(flach(await z.innerText())), `falsche Zeile: ${await z.innerText()}`);
    await z.click();
    await p.locator('.eigene .link', { hasText: 'Endspielfreund' }).click();
    await bis(async () => /#analysis/.test(p.url()) && /Endspielfreund/.test(await p.locator('main').innerText()), 'Partie öffnet nicht in der Analyse');
    return p;
  },
  async 'Endspiele: Praxis mit menschlichem Gegner, Ergebnis und Zählung'() {
    const p = await seite();
    await gehe(p, 'trainer/endgames/practical');
    const r = p.locator('.tr-r:visible');
    await r.locator('.zeile', { hasText: 'Türme und entfernter Freibauer' }).click();
    soll((await r.locator('.regeln li').count()) >= 3, 'Faustregeln fehlen');
    await r.getByRole('button', { name: 'Remis halten' }).click();
    await r.getByText('Du stehst schlechter. Halte remis!').waitFor();
    // ohne Netz lädt Maia nicht, dann spielt Stockfish und das steht auch da
    await p.waitForTimeout(600); // die Figuren gleiten vom Beispiel zur neuen Stellung
    // Die Stellung ist zufällig: mit dem eigenen König die Nachbarfelder durchprobieren, bis ein Zug zählt
    const eigen = /Du spielst Schwarz/.test(await r.innerText()) ? 'black' : 'white';
    const feld = await p.locator('.tr:visible .brett cg-board').boundingBox();
    const { x, y, width: w } = await p.locator(`.tr:visible .brett piece.king.${eigen}`).boundingBox();
    for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]]) {
      if (await r.locator('.verlauf').count()) break;
      const [zx, zy] = [x + w / 2 + dx * w, y + w / 2 + dy * w];
      // neben dem Brett bliebe der König gewählt, und der nächste Klick auf ihn wählte ihn ab
      if (zx < feld.x || zy < feld.y || zx > feld.x + feld.width || zy > feld.y + feld.height) continue;
      await p.mouse.click(x + w / 2, y + w / 2);
      await p.mouse.click(zx, zy);
      await p.waitForTimeout(100);
    }
    await r.getByText('Gegner: Stockfish').waitFor();
    await bis(async () => (await r.locator('.verlauf span').count()) === 2, 'keine Antwort', 20000);
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/endspiel-praxis.png` });
    if (await r.getByRole('button', { name: 'Weiterspielen' }).count()) await r.getByRole('button', { name: 'Weiterspielen' }).click();
    await r.getByRole('button', { name: 'Aufgeben' }).click();
    await r.getByText('Verloren').waitFor();
    await r.getByRole('button', { name: 'Zu den Themen' }).click();
    await bis(async () => /0\/1/.test(await r.locator('.zeile.akt').innerText()), 'Versuch nicht vermerkt');
    await p.reload();
    await bis(async () => /Freibauer.*0\/1/s.test(await r.locator('.zeile.akt').innerText()), 'Thema oder Bilanz nach dem Neuladen weg');
    return p;
  },
  async 'Endspiele: Gewonnen oder remis, neue Stellung, Wiederholung'() {
    // nachgebaute Tablebase: Jeder Zug hält das Ergebnis
    const netz = (u) => {
      if (u.hostname !== 'tablebase.lichess.ovh') return;
      const fen = u.searchParams.get('fen');
      const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
      const moves = [];
      for (const [from, ziele] of pos.allDests()) for (const to of ziele) {
        const promotion = pos.board.getRole(from) === 'pawn' && (to < 8 || to >= 56) ? 'queen' : undefined;
        moves.push({ uci: makeUci({ from, to, promotion }), category: 'draw' });
      }
      return { category: 'draw', dtm: null, moves };
    };
    const p = await seite({ netz, ls: { 'eq-sek': '0' } });
    await gehe(p, 'trainer/endgames');
    await p.getByRole('tab', { name: 'Gewonnen oder remis?' }).click();
    soll((await p.evaluate(() => location.hash)) === '#trainer/endgames/quiz', 'Adresse der Blitzfrage');
    await p.getByRole('button', { name: 'Runde beginnen' }).click();
    for (let i = 1; i <= 10; i++) {
      await p.getByText(`Frage ${i} von 10`).waitFor();
      await p.keyboard.press(i % 2 ? 'g' : 'r');
      await p.getByRole('button', { name: i < 10 ? 'Nächste Frage' : 'Ergebnis der Runde' }).waitFor();
      if (i === 1) {
        const vor = p.getByRole('button', { name: /Nächster Zug der Tablebase/ });
        await vor.click();
        await p.locator('.weg .letzt').waitFor();
        await p.getByRole('button', { name: 'Selbst ausspielen' }).click();
        await p.locator('.aufgabe-kasten').waitFor();
        await p.goBack();
        await p.getByText('Frage 1 von 10').waitFor();
      }
      await p.keyboard.press('Enter');
    }
    await p.getByText('von 10 richtig').waitFor();
    const kv = (k) => p.evaluate((k) => new Promise((ok) => {
      const r = indexedDB.open('horsey-analytics');
      r.onsuccess = () => {
        const g = r.result.transaction('kv').objectStore('kv').get(k);
        g.onsuccess = () => (r.result.close(), ok(g.result));
      };
    }), k);
    await bis(async () => Object.values((await kv('es-blitz')) ?? {}).reduce((a, x) => a + x.n, 0) === 10, 'Bilanz zählt nicht 10 Fragen');
    // Neue Stellung in einer Lektion mit Gewinnziel: Die Tablebase sagt remis, also verpasst und zur Wiederholung gemerkt
    await p.getByRole('tab', { name: 'Lektionen' }).click();
    await p.locator('.lek', { hasText: 'Dame gegen Turm' }).click();
    await p.locator('.prinzip').getByRole('button', { name: 'Neue Stellung' }).click();
    await bis(async () => Object.keys((await kv('es-schule')) ?? {}).some((k) => k.startsWith('dame-turm#f:g:')), 'verpasste neue Stellung nicht gemerkt');
    return p;
  },
  async 'Endspiele: Vorübungen einer Lektion (Felder, Frage, geführte Züge), Fortschritt'() {
    for (const geraet of [PC, IPHONE]) {
      const p = await seite({ geraet });
      const bild = async (n) => process.env.BILDER && p.screenshot({ path: `${process.env.BILDER}/${geraet === PC ? 'pc' : 'handy'}-${n}.png` });
      await p.evaluate(() => localStorage.setItem('esk-lektion', 'bauer-quadrat'));
      await gehe(p, 'trainer/endgames');
      const klick = async (feld) => {
        const b = await p.locator('.brett cg-board').boundingBox();
        await p.mouse.click(b.x + ((feld.charCodeAt(0) - 96.5) * b.width) / 8, b.y + ((8.5 - feld[1]) * b.height) / 8);
      };
      if (geraet === IPHONE) {
        // Handy: erst nur die Liste, nach dem Antippen Brett und Lektion auf einen Blick
        soll(!(await p.locator('.brett').count()), 'Brett steht über der Liste');
        await bild('liste');
        await p.locator('.lek', { hasText: 'Die Quadratregel' }).tap();
      }
      await p.getByText('Verstehen').first().waitFor();
      await bild('lektion');
      await p.getByRole('button', { name: 'Lektion beginnen' }).first().click();
      const status = p.locator('.aufgabe-kasten .sp-status');
      await klick('f5');
      await status.getByText(/\S/).waitFor();
      await klick('f4');
      await p.getByText('Noch anzuklicken: 1').waitFor();
      await bild('felder');
      await klick('f8');
      await status.getByText('★').waitFor();
      soll(!(await status.innerText()).includes('★★★'), 'falsches Feld kostet keinen Stern');
      await p.getByRole('button', { name: 'Weiter', exact: true }).click();
      await p.locator('.antworten button', { hasText: 'Nein' }).click();
      await p.locator('.antworten button', { hasText: 'Ja' }).click();
      await p.locator('.schluss').waitFor();
      await bild('frage');
      // geführte Zugfolge
      if (geraet === IPHONE) await p.getByRole('button', { name: 'Alle Lektionen' }).tap();
      await p.locator('.lek', { hasText: 'Lucena' }).click();
      await p.getByRole('button', { name: 'Lektion beginnen' }).first().click();
      const zug = async (von, nach) => {
        await klick(von);
        await klick(nach);
        await p.waitForTimeout(800);
      };
      await zug('f1', 'f2');
      soll((await p.locator('.sp-zuege .z').count()) === 0, 'falscher Zug wird angenommen');
      await zug('f1', 'e1');
      await p.getByText('Zug 2/7').waitFor();
      await bild('folge');
      for (const [a, b] of [['e1', 'e4'], ['g8', 'f7'], ['f7', 'g6'], ['g6', 'f6'], ['f6', 'g5'], ['e4', 'g4']]) await zug(a, b);
      await status.getByText('★').waitFor();
      await p.locator('.schluss').waitFor();
      await bild('fertig');
      await p.reload();
      if (geraet === IPHONE) await p.locator('.lek', { hasText: 'Lucena' }).tap();
      await p.getByRole('button', { name: 'Weitermachen' }).first().waitFor();
      soll((await p.locator('.prinzip .u.ok').count()) === 1, 'Fortschritt nach dem Neuladen weg');
      if (geraet === IPHONE) return p;
      soll(!p.fehler.length, p.fehler.join(' | '));
      await p.context().close();
    }
  },
  async 'Maia: die Threads der ONNX-Runtime laden nicht die ganze App mit'() {
    const p = await seite();
    const name = readdirSync('dist/assets').find((n) => /^ort\..*\.js$/.test(n));
    const text = readFileSync('dist/assets/' + name, 'utf8');
    const holt = [...text.matchAll(/from\s*["'`](\.\/[^"'`]+)/g)].map((x) => x[1]);
    soll(holt.every((x) => x.includes('rolldown-runtime')), `${name} lädt ${holt.join(', ')}: Maia bliebe hängen`);
    return p;
  },
  async 'Vorteil verwerten: Stellung aus der eigenen Partie, Zurücknehmen, Ergebnis, Reihenfolge'() {
    // Weiß steht ab dem 4. Zug auf Gewinn und verliert den Vorteil mit 8. Db3; die zweite Partie ist gewonnen
    const moves = 'e4 e5 Nf3 f6 Nxe5 fxe5 Qh5+ g6 Qxe5+ Qe7 Qxh8 Nf6 b3 d5 Ba3 Qxe4+ Be2 Bxa3';
    const evals = [30, 30, 30, 180, 180, 170, 300, 320, 320, 320, 350, 330, 320, 340, 320, -400, -400, -410];
    const partie = (id, ergebnis) => ({ id, link: 'https://lichess.org/' + id, zeit_ms: Date.now(), farbe: 'white', gegner: 'Gegner' + id, gegnerElo: 1540, eigeneElo: 1500, ergebnis, tempo: 'Blitz', plattform: 'lichess', moves, evals });
    const p = await seite({ kv: { games: { partien: { A: partie('A', '0-1'), B: partie('B', '1-0'), C: { ...partie('C', '1/2-1/2'), evals: null } } } } });
    await gehe(p, 'trainer/conversion');
    const r = p.locator('.tr-r:visible');
    await r.getByRole('button', { name: 'Üben', exact: true }).waitFor();
    soll((await r.locator('tbody tr').count()) === 1 && /GegnerA/.test(await r.innerText()), 'nicht genau die verschenkte Partie');
    await r.getByRole('button', { name: '1 Partie ohne Analyse durchsuchen' }).waitFor();
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/vorteil-liste.png` });
    await r.getByRole('button', { name: 'Üben', exact: true }).click();
    await r.getByText('Du stehst klar besser').waitFor();
    // Zug tippen; ohne Netz lädt Maia nicht, dann verteidigt Stockfish und das steht auch da
    const zug = async (s) => {
      await p.keyboard.press('m');
      await p.keyboard.type(s);
      await p.keyboard.press('Enter');
    };
    await zug('d4');
    await r.getByText('Es verteidigt: Stockfish').waitFor();
    await bis(async () => (await r.locator('.verlauf span').count()) === 2, 'keine Antwort', 20000);
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/vorteil-partie.png` });
    // 6. d4 verliert die Dame: das wird gemeldet, und es geht vor diesen Zug zurück
    await r.getByText('Der Vorteil ist weg: Nach 6. d4').waitFor();
    await r.getByRole('button', { name: 'Zurück vor diesen Zug' }).click();
    soll((await r.locator('.verlauf span').count()) === 0, 'Zurücknehmen wirkt nicht');
    await zug('Dxh8');
    await bis(async () => (await r.locator('.verlauf span').count()) === 2, 'keine zweite Antwort', 20000);
    soll(!(await r.getByText('Der Vorteil ist weg').count()), 'Meldung trotz Vorteil');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/vorteil-weiter.png` });
    await r.getByRole('button', { name: 'Aufgeben' }).click();
    await r.getByText('In der Partie ging der Vorteil mit').waitFor();
    soll(/Verloren/.test(await r.innerText()), 'Ergebnis fehlt');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/vorteil-ergebnis.png` });
    await r.getByRole('button', { name: 'Zur Liste' }).click();
    await bis(async () => /0\/1/.test(await r.locator('tbody').innerText()), 'Versuch nicht vermerkt');
    // Uhr: steht bis zum ersten Zug, läuft dann und beendet die Partie
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/vorteil-liste.png` });
    const wahl = (u) => r.locator('.uhrwahl button', { hasText: u });
    await wahl('5+3').click();
    await p.clock.install();
    await r.locator('tbody tr').first().click();
    soll((await r.locator('.uhr').innerText()) === '5:00', 'gewählte Uhr fehlt');
    await wahl('1+2').click();
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/vorteil-start.png` });
    await p.clock.runFor(3000);
    soll((await r.locator('.uhr').innerText()) === '1:00', 'Uhr läuft vor dem ersten Zug');
    await zug('Dxh8');
    await bis(async () => (await p.clock.runFor(200), (await r.locator('.verlauf span').count()) === 2), 'keine Antwort mit Uhr', 20000);
    soll(!(await r.locator('.uhrwahl').count()), 'Uhr-Auswahl während der Partie');
    await p.clock.runFor(5000);
    soll(/^0:5\d$/.test(await r.locator('.uhr').innerText()), 'Uhr läuft nicht');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/vorteil-uhr.png` });
    await p.clock.runFor(60000);
    await r.getByText('Zeit abgelaufen').waitFor();
    await r.getByRole('button', { name: 'Zur Liste' }).click();
    await bis(async () => /0\/2/.test(await r.locator('tbody').innerText()), 'Zeitverlust nicht vermerkt');
    // bleibt nach dem Neuladen; Entferntes kommt nicht wieder
    await p.reload();
    await bis(async () => /0\/2/.test(await r.locator('tbody').innerText()), 'Versuch nach Neuladen weg');
    await p.locator('.am-knopf').click();
    await p.locator('.am-inhalt .am-p', { hasText: 'Stellung entfernen' }).click();
    await r.getByText('Noch keine Stellungen').waitFor();
    await p.reload();
    await r.getByText('Noch keine Stellungen').waitFor();
    return p;
  },
  async 'Suche mit Strg+K: findet Knöpfe, Einstellungen, Reiter und Optionen'() {
    const p = await seite({ profile: [] });
    const feld = p.locator('.su input');
    const erster = p.locator('.su [aria-selected="true"]');
    const suche = async (wort, text) => {
      await p.keyboard.press('Control+k');
      await feld.fill(wort);
      await bis(async () => (await erster.innerText()).includes(text), `„${wort}“ findet nicht zuerst „${text}“`);
      await p.keyboard.press('Enter');
      await feld.waitFor({ state: 'detached' });
    };
    await gehe(p, 'editor');
    await p.locator('.nk').waitFor();
    // Knopf der Ansicht
    const schwarz = () => p.locator('.cg-wrap.orientation-black:visible').count();
    const vorher = await schwarz();
    await suche('brett drehen', 'Brett drehen');
    await bis(async () => (await schwarz()) !== vorher, 'Brett nicht gedreht');
    // Reiter aus einem anderen Profil: schaltet es dazu
    await suche('generator', 'Generator');
    await bis(() => p.evaluate(() => location.hash === '#generator'), 'Generator öffnet nicht');
    await p.getByText('Repertoire-Generator').first().waitFor();
    // Einstellung im Menü ⚙︎
    await gehe(p, 'trainer/openings');
    await p.locator('.tr-r').waitFor();
    await suche('1 klick', '1 Klick');
    await p.locator('.am-inhalt label.gefunden', { hasText: '1 Klick' }).waitFor();
    // Option in den Optionen, auch wenn sie schon offen sind
    await suche('farbschema', 'Farbschema');
    await p.locator('.zeile.gefunden', { hasText: 'Farbschema' }).waitFor();
    await suche('google drive', 'Automatisch über Google Drive');
    await p.locator('.zeile.gefunden', { hasText: 'Google Drive' }).waitFor();
    // Esc schließt, ohne etwas zu tun; Strg+. öffnet das Menü
    await p.keyboard.press('Control+k');
    await p.keyboard.press('Escape');
    soll(!(await feld.count()), 'Esc schließt die Suche nicht');
    await p.keyboard.press('Control+.');
    await p.locator('.am-inhalt').getByText('Alles durchsuchen').click();
    await feld.waitFor();
    return p;
  },
  async 'Optionen speichern sich selbst'() {
    const p = await seite({ kv: { 'start-wochen': 20, 'chesscom-name': 'alt', 'lc-autostart': false } });
    const kv = (k) =>
      p.evaluate((k) => new Promise((ok) => {
        const r = indexedDB.open('horsey-analytics');
        r.onsuccess = () => {
          const g = r.result.transaction('kv').objectStore('kv').get(k);
          g.onsuccess = () => (r.result.close(), ok(g.result));
        };
      }), k);
    const gruppe = (n) => p.locator('.einst .seite button', { hasText: n }).click();
    const zeile = (n) => p.locator('.einst .zeile:visible').filter({ has: p.locator('.lab', { hasText: n }) }).first();
    await gehe(p, 'settings');
    // nur ansehen speichert nichts
    await p.waitForTimeout(900);
    soll((await kv('optionen')) === undefined && (await kv('trainer-settings')) === undefined, 'Ansehen allein schreibt Einstellungen');
    // Getipptes nach kurzer Pause, ohne das Feld zu verlassen
    await gruppe('Allgemein');
    await zeile('Lichess-Name').locator('input').pressSequentially('pferd');
    await bis(async () => (await kv('lichess-name')) === 'pferd', 'Name nicht gespeichert');
    await p.locator('.einst .seite').getByText('Gespeichert').waitFor();
    soll((await kv('chesscom-name')) === 'alt', 'Chess.com-Name verändert');
    // gleich nach dem Tippen in eine andere Ansicht
    await zeile('Lichess-Name').locator('input').pressSequentially('chen');
    await p.evaluate(() => (location.hash = 'help'));
    await bis(async () => (await kv('lichess-name')) === 'pferdchen', 'Verlassen der Optionen verliert den Namen');
    // Auswahl gilt und bleibt nach dem Neuladen
    await gehe(p, 'settings');
    await gruppe('Darstellung');
    await zeile('Brett').locator('select').first().selectOption('gruen');
    await p.locator('html.brett-gruen').waitFor({ state: 'attached' });
    await p.locator('.schema[title="Koppel"]').click();
    await gruppe('Trainer');
    await zeile('Neue').locator('input.zahl').fill('7');
    // leeres Zahlenfeld: der alte Wert bleibt
    await gruppe('Auswertung');
    const wochen = p.locator('.zeile:visible input.zahl');
    await wochen.fill('');
    await p.waitForTimeout(700);
    await wochen.blur();
    soll((await wochen.inputValue()) === '20' && (await kv('start-wochen')) === 20, 'leeres Feld überschreibt die Wochen');
    await p.reload();
    await p.locator('html.brett-gruen[data-schema="koppel"]').waitFor({ state: 'attached' });
    soll((await kv('optionen')).threads === 0, 'automatische Kerne wurden festgeschrieben');
    soll((await kv('trainer-settings')).newPerDay === 7, 'Neue pro Tag nicht gespeichert');
    // Sprache wechselt sofort
    await gruppe('Darstellung');
    await zeile('Sprache').locator('select').selectOption('en');
    await p.getByText('Changes are saved automatically').first().waitFor();
    soll((await kv('lang')) === 'en', 'Sprache nicht gespeichert');
    return p;
  },
  async 'Startseite: Spalten und Inhalte wählen, Reihenfolge ändern'() {
    const p = await seite({ kv: { optionen: { start_ansicht: 'spalten' } } });
    const spalten = async () => (await p.locator('.spalten > .sp').evaluateAll((l) => l.map((x) => x.querySelector('.kopf')?.textContent.trim().split(/\s{2,}/)[0] ?? 'daten'))).join();
    const wird = (soll) => bis(async () => (await spalten()) === soll, `Spalten sollten ${soll} sein`);
    const foto = async (name) => process.env.FOTOS && (await p.waitForTimeout(500), await p.screenshot({ path: `${process.env.FOTOS}/${name}.png` }));
    await gehe(p, 'start');
    await wird('Trainer,Repertoire,Auswertung,daten');
    await foto('start-alle');
    // über das Menü ⚙︎ zur Einstellung
    const oeffnen = async () => {
      await p.locator('.am-knopf').click();
      await p.locator('.am-inhalt').getByText('Startseite anpassen').click();
      await p.locator('#op-startseite').waitFor();
    };
    const haken = (name) => p.locator('#op-startseite').getByRole('checkbox', { name, exact: true });
    const zurueck = async () => {
      await bis(() => p.locator('.einst').getByText('Gespeichert').first().isVisible(), 'nicht gespeichert');
      await gehe(p, 'start');
    };
    await oeffnen();
    await haken('Auswertung').uncheck();
    await haken('Neue Stellungen').uncheck();
    await p.getByRole('button', { name: 'Repertoire: Weiter nach vorn' }).click();
    await foto('optionen');
    await zurueck();
    await wird('Repertoire,Trainer,daten');
    await foto('start-drei');
    soll(!(await p.locator('.spalten').getByText('neue Stellungen', { exact: true }).count()), 'abgewählter Inhalt ist noch da');
    await p.reload();
    await wird('Repertoire,Trainer,daten');
    // letzter Inhalt weg: Spalte weg; Spalte wieder an: Inhalte wieder da
    await oeffnen();
    await haken('Rating').uncheck();
    await haken('Daten und Sicherungen').uncheck();
    soll(!(await haken('Rating und Daten').isChecked()), 'leere Spalte gilt als sichtbar');
    await haken('Trainer').uncheck();
    await zurueck();
    await wird('Repertoire');
    await foto('start-eine');
    await oeffnen();
    await haken('Repertoire').uncheck();
    await zurueck();
    // alles aus: Weg zurück steht auf der Seite
    await p.locator('.sw').getByRole('button', { name: 'Startseite anpassen' }).click();
    for (const x of ['Rating und Daten', 'Auswertung', 'Trainer', 'Repertoire']) await haken(x).check();
    soll((await haken('Rating').isChecked()) && !(await haken('Neue Stellungen').isChecked()), 'Inhalte nicht wie erwartet');
    await zurueck();
    await wird('Repertoire,Trainer,Auswertung,daten');
    // Handy: passt ohne Querrollen
    await p.setViewportSize({ width: 375, height: 700 });
    for (const x of ['settings', 'start']) {
      await gehe(p, x);
      if (x === 'settings') await p.locator('#op-startseite').scrollIntoViewIfNeeded();
      await foto('handy-' + x);
      soll(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), x + ' ist am Handy zu breit');
    }
    return p;
  },
  async 'Startseite: eine Hauptsache, Zeilen klappen auf, zurück zu den Spalten'() {
    let p;
    const partie = { id: 'abw', link: '', plattform: 'chesscom', tempo: 'Blitz', zeit_ms: Date.now() - 3600000, farbe: 'white', gegner: 'Gegner', ergebnis: '0-1', moves: 'e4 e5 Nf3 Nc6 d4', eigeneElo: 1500, gegnerElo: 1500 };
    for (const geraet of [IPHONE, PC]) {
      if (p) await p.context().close();
      p = await seite({ geraet, kv: { games: { partien: { abw: partie } }, 'chesscom-name': 'Test', 'lc-autostart': false } });
      const foto = async (n) => process.env.FOTOS && (await p.waitForTimeout(500), await p.screenshot({ path: `${process.env.FOTOS}/zeilen-${geraet === PC ? 'pc' : 'handy'}-${n}.png` }));
      await gehe(p, 'start');
      // nichts fällig: die letzte Abweichung mit dem gespielten und dem richtigen Zug
      await bis(async () => /anders gespielt|Repertoire/.test(await p.locator('.hkopf').innerText()) && (await p.locator('.hsatz .schlecht').innerText()) === 'd4', 'Abweichung steht nicht oben');
      await foto('abweichung');
      const soll1 = (await p.locator('.hsatz .gut').innerText()).trim();
      soll((await p.locator('.hbrett svg line, .hbrett svg path, .hbrett svg polygon').count()) > 0, 'keine Pfeile auf dem Brett');
      // jede Zeile klappt auf und bleibt es nach dem Neuladen
      const zeilen = p.locator('.klapp button.kz');
      soll((await zeilen.count()) === 5, 'nicht fünf Zeilen: ' + (await zeilen.allInnerTexts()).join());
      for (const z of await zeilen.all()) await z.click();
      soll((await p.locator('.kz-inhalt').count()) === 5, 'nicht alle Zeilen offen');
      soll(/Gegner/.test(await p.locator('[data-zeile=games]').innerText()), 'Partien fehlen');
      soll(/Sicherung/.test(await p.locator('[data-zeile=daten]').innerText()), 'Sicherungen fehlen');
      await foto('offen');
      soll(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'zu breit');
      await p.reload();
      await bis(async () => (await p.locator('.kz-inhalt').count()) === 5, 'Zeilen nach dem Neuladen zu');
      // der Knopf führt zu genau dieser Stellung im Trainer, dort hat der Bereich seine Farbe
      await p.locator('.gross').click();
      // erst wenn die Züge davor abgelaufen sind, nimmt der Knopf den Klick an
      const loesung = p.locator('.tr-r').getByRole('button', { name: 'Lösung zeigen' });
      await loesung.waitFor();
      await bis(async () => (await p.locator('.tr').innerText()).includes(soll1) || (await loesung.click({ timeout: 500 * LANGSAM }).catch(() => {}), false), 'Trainer zeigt eine andere Stellung');
      soll(await p.evaluate(() => document.documentElement.dataset.bereich === 'trainer'), 'Farbe des Bereichs fehlt');
    }
    const akzent = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    await gehe(p, 'games');
    soll((await akzent()) === '#6d4fc2', 'Auswertung ohne eigene Farbe');
    // Optionen: bisherige Spalten und eine Farbe für alles
    await p.evaluate(() => localStorage.setItem('op-gruppe', 'dar'));
    await gehe(p, 'settings');
    await p.locator('.st-ansicht').selectOption('spalten');
    await p.locator('.zeile', { hasText: 'Eigene Farbe je Bereich' }).getByRole('checkbox').uncheck();
    await bis(() => p.locator('.einst').getByText('Gespeichert').first().isVisible(), 'nicht gespeichert');
    await gehe(p, 'games');
    soll((await akzent()) === '#3b6ea5', 'eigene Farben trotz Abwahl');
    await gehe(p, 'start');
    await bis(async () => (await p.locator('.spalten > .sp').count()) === 4 && !(await p.locator('.hkopf').count()), 'bisherige Spalten fehlen');
    return p;
  },
  async 'Trainer: während der Aufgabe nur die Hauptsache, der Rest im Menü ⚙︎'() {
    const p = await seite();
    await gehe(p, 'trainer/openings');
    const knoepfe = async () => (await p.locator('.tr-r button:visible').allInnerTexts()).map((x) => x.trim());
    await p.locator('.tr-r').getByRole('button', { name: 'Lösung zeigen' }).waitFor();
    soll((await knoepfe()).join() === 'Hinweis,Lösung zeigen', 'neben dem Brett steht mehr: ' + (await knoepfe()));
    await p.locator('.am-knopf').click();
    const m = p.locator('.am-inhalt');
    for (const x of ['Hinweis', 'Überspringen', 'Brett drehen', 'Im Analysebrett öffnen', 'Im Repertoire-Editor öffnen', 'Kommentar bearbeiten', 'Fortschritt ansehen']) soll(await m.locator('.am-p', { hasText: x }).isVisible(), `${x} fehlt im Menü`);
    soll((await m.locator('select.art option').count()) === 3 && (await m.getByText(/Repertoires:/).isVisible()), 'Auswahl fehlt im Menü');
    await p.locator('.am-knopf').click();
    await p.locator('.tr-r').getByRole('button', { name: 'Hinweis' }).click();
    await bis(async () => (await p.locator('.tr-m .cg-shapes g, .tr-m svg.cg-shapes circle').count()) > 0, 'Hinweis zeigt nichts');
    await p.getByRole('button', { name: 'Lösung zeigen' }).click();
    await bis(async () => (await p.locator('.tr-r .ikon:visible').count()) === 3, 'nach der Antwort fehlen Kommentar, Analyse, Editor');
    // andere Auswahl: steht als Zeile neben dem Brett
    await p.locator('.am-knopf').click();
    await m.locator('select.art').selectOption('kritisch');
    await p.locator('.tr-r .abw', { hasText: 'Kritische Stellungen' }).waitFor();
    return p;
  },
  async 'Stockfish-Kasten: fertige Bewertung von Lichess, ohne sie rechnet Stockfish'() {
    const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
    const gefragt = [];
    const netz = (u, r) => {
      if (u.pathname !== '/api/cloud-eval') return null;
      const fen = u.searchParams.get('fen');
      gefragt.push(fen);
      if (fen.startsWith(START)) return { fen, depth: 61, knodes: 1, pvs: [['e2e4 e7e5', 21], ['d2d4 d7d5', 20], ['g1f3 d7d5', 19], ['c2c4 e7e5', 12], ['b1c3 d7d5', 5]].map(([moves, cp]) => ({ moves, cp })) };
      r.fulfill({ status: 404, json: { error: 'No cloud evaluation available for that position' }, headers: { 'access-control-allow-origin': '*' } });
      return { haengt: true };
    };
    const p = await seite({ netz });
    await gehe(p, '#analysis');
    await p.waitForTimeout(500);
    await p.getByRole('tab', { name: 'Stockfish' }).or(p.getByRole('button', { name: 'Stockfish', exact: true })).first().click();
    const tiefe = p.locator('.depth:visible').first();
    await bis(async () => /Lichess · Tiefe 61/.test(flach(await tiefe.textContent().catch(() => ''))), 'fertige Bewertung fehlt');
    const zeile = p.locator('.panel ol li:visible').first();
    soll(/\+0.21/.test(await zeile.innerText()), 'falscher Wert: ' + (await zeile.innerText()));
    await p.waitForTimeout(1500);
    soll(/Lichess · Tiefe 61/.test(flach(await tiefe.textContent())), 'Stockfish überschreibt die fertige Bewertung');
    // nach dem Zug hat Lichess nichts: Stockfish rechnet
    await zeile.locator('.score').click();
    await bis(async () => { const x = flach(await tiefe.textContent().catch(() => '')); return /Tiefe \d+/.test(x) && !/Lichess/.test(x); }, 'Stockfish rechnet nicht');
    await bis(() => gefragt.length === 2, 'Abfragen: ' + gefragt.length);
    return p;
  },
  async 'Datenbank: Fehlerquote je Zug erscheint nach und nach und lässt sich im Filter abschalten'() {
    for (const geraet of [PC, IPHONE]) {
      // nach 1. e4 e5 und 1. d4 d5 gibt es fertige Bewertungen: die zweithäufigste Antwort (30 %) ist dort ein Fehler
      const netz = (u, r) => {
        if (u.pathname !== '/api/cloud-eval') return null;
        const fen = u.searchParams.get('fen');
        const m = datenbank(fen).moves;
        const seite = fen.split(' ')[1] === 'w' ? 1 : -1;
        return { fen, depth: 50, pvs: [0, 2, 1].map((i, k) => ({ moves: m[i].uci, cp: [20, 10, -200][k] * seite })).concat([{ moves: 'a7a5', cp: -250 * seite }, { moves: 'h7h5', cp: -260 * seite }].filter(() => seite === -1)) };
      };
      const p = await seite({ geraet, netz });
      await gehe(p, '#analysis');
      const zellen = p.locator('td.fq:visible');
      if (geraet !== PC) await p.getByText('Züge', { exact: true }).first().click(); // am Handy zugeklappt
      await bis(async () => (await zellen.allInnerTexts()).filter((x) => x === '30%').length === 3, 'Quoten: ' + (await zellen.allInnerTexts()).join('|'));
      soll(/In 30 % der Partien folgt sofort ein Fehler/.test(await zellen.first().getAttribute('title')), 'Erklärung fehlt');
      soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'Seite breiter als der Schirm');
      await zellen.last().scrollIntoViewIfNeeded();
      if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/fehlerquote-${geraet === PC ? 'pc' : 'handy'}.png` });
      await p.getByRole('button', { name: 'Filter ▾' }).first().click();
      await p.getByLabel('Fehlerquote je Zug').uncheck();
      await bis(async () => (await zellen.count()) === 0, 'Spalte bleibt stehen');
      if (geraet === PC) await p.context().close();
      else return p;
    }
  },
  async 'Generator: Gewicht „schwer für den Gegner“ rechnet und steht in den Kommentaren'() {
    const p = await seite({ kv: generator({ anzahl: 2 }) });
    await gehe(p, 'generator');
    await p.locator('.gen summary').first().click();
    const regler = p.getByLabel('schwer für den Gegner');
    soll((await regler.inputValue()) === '0', 'Gewicht ist nicht von Anfang an 0');
    await regler.fill('2');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/generator.png` });
    await p.getByRole('button', { name: 'Erzeugen', exact: true }).click();
    await p.locator('.erg pre').waitFor({ timeout: 60000 * LANGSAM });
    soll(/gute Antworten: \d/.test(await p.locator('.erg pre').innerText()), 'Zahl der guten Antworten fehlt: ' + (await p.locator('.erg pre').innerText()));
    return p;
  },
  async 'Prozesse: Abbrechen bei „Kritische Stellungen“ schließt das Fenster gleich, auch wenn Stockfish oder Lichess nicht mehr antworten'() {
    for (const stumm of ['stockfish', 'lichess', 'datenbank']) {
      const p = await seite({
        geraet: IPHONE,
        // 3. Qxe5# ist hier klar der einzige Zug, danach fragt die Suche die Datenbank
        dateien: { 'Matt.pgn': '[Event "Matt"]\n[Orientation "white"]\n\n1. e4 e5 2. Qh5 Ke7 3. Qxe5# *\n' },
        netz: (u) => stumm === 'lichess' && u.hostname === 'explorer.lichess.ovh' && { haengt: true },
        // Auf dem iPhone beendet das System Worker im Hintergrund: keine Antwort mehr nach „go“
        vorher: () => {
          const post = Worker.prototype.postMessage;
          Worker.prototype.postMessage = function (m, ...r) {
            if (window.stummeEngine && typeof m === 'string' && m.startsWith('go ')) return void (window.verschluckt = true);
            return post.call(this, m, ...r);
          };
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (...a) {
            if (window.speichernKaputt && a[1] === 'critical') throw new DOMException('Speichern geht nicht', 'DataError');
            return put.apply(this, a);
          };
        },
      });
      await p.evaluate((x) => {
        window.stummeEngine = x !== 'lichess';
        window.speichernKaputt = x === 'datenbank';
      }, stumm);
      await gehe(p, 'trainer/critical');
      const suchen = () => p.getByRole('button', { name: /suchen/i }).first();
      await suchen().click();
      const fenster = p.locator('.schwebend', { hasText: 'Kritische Stellungen suchen' });
      await fenster.getByText(/\d+\/\d+/).first().waitFor();
      if (stumm !== 'lichess') await bis(() => p.evaluate(() => window.verschluckt), 'Stockfish wurde nicht gefragt');
      else await p.waitForTimeout(2500);
      soll(await fenster.isVisible(), stumm + ': Lauf hängt nicht wie nachgestellt');
      await fenster.getByRole('button', { name: 'Abbrechen' }).click();
      await bis(async () => !(await fenster.count()), stumm + ': Fenster bleibt nach dem Abbrechen stehen', 2000);
      // danach läuft die Suche mit frischem Stockfish wieder an und durch
      await p.evaluate(() => (window.stummeEngine = window.speichernKaputt = false));
      if (stumm === 'stockfish') {
        await suchen().click();
        await fenster.waitFor();
        await bis(async () => !(await fenster.count()), 'zweiter Lauf wird nicht fertig', 60000);
      }
      soll(!p.fehler.length, p.fehler.join());
      if (stumm === 'datenbank') return p;
      await p.context().close();
    }
  },
  async 'Analyse: Menü ⚙︎ enthält alle früheren Knöpfe'() {
    const p = await seite();
    await gehe(p, 'analysis');
    const menue = p.locator('.am-knopf');
    const wahl = async (name) => {
      await menue.click();
      await p.locator('.am-inhalt .m-b', { hasText: name }).click();
    };
    await menue.click();
    soll((await p.locator('.am-inhalt .m-b').count()) === 7, 'nicht alle Einträge da'); // seit 29.12. mit „Link zur Stellung teilen“
    await menue.click();
    await wahl('PGN oder FEN importieren');
    await p.locator('main textarea').first().fill('1. d4 d5 2. c4 *');
    await p.getByRole('button', { name: 'Importieren' }).first().click();
    await bis(async () => /c4/.test(await p.locator('main').innerText()), 'Import wirkt nicht');
    await wahl('Stellung aufbauen');
    await p.getByRole('dialog').first().waitFor();
    return p;
  },
  async 'Pferd: springt beim Tagesziel, grast, wenn alles gelernt ist, in den Optionen abschaltbar'() {
    const d = new Date();
    const heute = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const frei = (id, titel) => ({ id, art: 'frei', titel, haken: true, ziel: 1, zeitraum: 'tag', tage: [] });
    const p = await seite({
      ls: { 'start-zeilen': 'trainer' },
      kv: {
        trainingsplan: { an: true, uebertragen: false, buecher: [], seit: heute, zeit: 1, aufgaben: [frei('a', 'Lesen'), frei('b', 'Partie ansehen')] },
        'trainer-settings': { newPerDay: 0 },
      },
    });
    const haken = (n) => p.locator('.ph li', { hasText: n }).locator('input[type=checkbox]');
    const sprung = p.locator('.ph .pferd.sprung');
    await haken('Lesen').click();
    await p.waitForTimeout(300);
    soll(!(await sprung.count()), 'springt schon nach der ersten von zwei Aufgaben');
    await haken('Partie ansehen').click();
    await sprung.waitFor({ state: 'attached' });
    soll((await p.locator('.ph li', { hasText: 'Partie ansehen' }).locator('.pferd').count()) === 1, 'springt über die falsche Aufgabe');
    // landet rechts neben der Zeile und darf dort nicht von der Spalte abgeschnitten sein (li ohne Rand)
    soll((await p.locator('.ph span.sprung').evaluate((e) => getComputedStyle(e).position)) === 'fixed', 'Pferd wird am Spaltenrand abgeschnitten');
    await bis(async () => !(await sprung.count()), 'Pferd bleibt nach dem Sprung stehen');
    await p.reload();
    await p.locator('.ph').waitFor();
    await p.waitForTimeout(500);
    soll(!(await sprung.count()), 'springt am selben Tag nach dem Neuladen noch einmal');
    await gehe(p, 'trainer/openings');
    await p.locator('.kasten', { hasText: 'Alles gelernt. Morgen geht es weiter.' }).locator('.pferd.grasen').waitFor({ state: 'attached' });
    // abschalten: nirgends ein Pferd
    await p.evaluate(() => localStorage.setItem('op-gruppe', 'dar'));
    await gehe(p, 'settings');
    const zeile = p.locator('.zeile', { hasText: 'Pferd-Animationen' });
    await zeile.locator('input[type=checkbox]').uncheck();
    const speichern = p.getByRole('button', { name: 'Speichern', exact: true });
    if (await speichern.count()) await speichern.first().click();
    await p.waitForTimeout(800);
    await gehe(p, 'trainer/openings');
    await p.locator('.kasten', { hasText: 'Alles gelernt.' }).waitFor();
    soll(!(await p.locator('.pferd').count()), 'Pferd trotz Ausschalten');
    return p;
  },
  async 'Bildschirm bleibt an, solange ein Prozess läuft'() {
    const p = await seite({
      kv: generator({ anzahl: 500 }),
      vorher: () => {
        window.sperren = 0;
        Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => (window.sperren++, Object.assign(new EventTarget(), { release: async () => void window.sperren-- })) } });
      },
    });
    await gehe(p, 'generator');
    await p.getByRole('button', { name: 'Erzeugen', exact: true }).click();
    await bis(() => p.evaluate(() => window.sperren === 1), 'keine Bildschirmsperre');
    // Leon 25.12.: das trabende Pferd störte hier
    soll(!(await p.locator('.schwebend .pferd').count()), 'Pferd im Prozess-Fenster');
    await p.getByRole('button', { name: 'Beenden und verwenden' }).click();
    await bis(() => p.evaluate(() => window.sperren === 0), 'Sperre bleibt nach dem Ende');
    return p;
  },
  async 'Drive: jedes Profil hat seinen eigenen Stand'() {
    const drive = new DriveAttrappe();
    const p = await zweiProfile(drive);
    await wechseln(p, 'b');
    await gleicheAb(p, drive);
    const a = await profilDaten(p, 'standard');
    const b = await profilDaten(p, 'b');
    soll(!a.karten.includes('white|b') && !a.partien.includes('pb'), 'Standard enthält Daten von B: ' + JSON.stringify(a));
    soll(b.karten.join() === 'white|b' && b.partien.join() === 'pb' && b.dateien.join() === 'B.pgn', 'B enthält fremde Daten: ' + JSON.stringify(b));
    // zurück: auch der Standard bleibt sauber
    await wechseln(p, 'standard');
    await gleicheAb(p, drive);
    const a2 = await profilDaten(p, 'standard');
    soll(a2.karten.join() === 'white|a' && a2.partien.join() === 'pa' && !a2.dateien.includes('B.pgn'), 'Standard enthält Daten von B: ' + JSON.stringify(a2));
    soll(drive.dateien.length === 2 && drive.dateien[0].name === HAUPTSTAND, 'Dateien in Drive: ' + drive.dateien.map((d) => d.name));
    return p;
  },
  async 'Drive: bestehender gemeinsamer Stand bleibt beim Standard'() {
    const drive = new DriveAttrappe();
    const p = await zweiProfile(drive);
    // Stand wie vor der Trennung: beide Profile haben über die eine Datei abgeglichen, keine Zuordnung
    await gehe(p, 'start');
    await p.evaluate(async () => {
      const zuletzt = JSON.parse(localStorage.getItem('drive-profile')).standard.zuletzt;
      localStorage.setItem('drive-abgleich', JSON.stringify({ an: true, auto: true, zuletzt }));
      localStorage.removeItem('drive-profile');
      await new Promise((ok) => {
        const r = indexedDB.open('horsey-analytics-p-b');
        r.onsuccess = () => {
          const tx = r.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put({ 'B.pgn': 'x', 'weg.pgn': 'y' }, 'sync-basis');
          tx.oncomplete = () => (r.result.close(), ok());
        };
      });
    });
    await wechseln(p, 'b');
    await gleicheAb(p, drive);
    const z = await p.evaluate(() => JSON.parse(localStorage.getItem('drive-profile')));
    soll(z.standard.datei === HAUPTSTAND && z.b.datei && z.b.datei !== HAUPTSTAND, 'Zuordnung falsch: ' + JSON.stringify(z));
    soll((await profilDaten(p, 'b')).partien.join() === 'pb', 'B übernimmt noch vom gemeinsamen Stand');
    await p.locator('.sync-meldung', { hasText: 'eigenen Abgleich' }).getByRole('button', { name: 'OK' }).click();
    await p.reload();
    await p.waitForTimeout(800);
    soll(!(await p.getByText('eigenen Abgleich').count()), 'Hinweis kommt wieder');
    return p;
  },
  async 'Drive: anderes Gerät wählt den Stand und beide gleichen ab'() {
    const drive = new DriveAttrappe();
    const pc = await zweiProfile(drive);
    await wechseln(pc, 'b');
    await gleicheAb(pc, drive);
    // Handy: Standard findet den bisherigen Stand von selbst
    const h = await seite({ geraet: IPHONE, drive, ls: DRIVE_LS, kv: lernDaten('h') });
    await bis(async () => (await profilDaten(h, 'standard')).partien.includes('pa'), 'Standard auf dem Handy übernimmt nichts');
    soll(!(await profilDaten(h, 'standard')).partien.includes('pb'), 'Standard auf dem Handy bekommt B');
    soll((await h.locator('.sync-meldung.wahl').count()) === 0, 'Standard fragt unnötig');
    // Profil mit anderer Kennung: fragt, welcher Stand gemeint ist, und lädt vorher nichts
    await profilDazu(h, 'handyb', 'Club');
    await wechseln(h, 'handyb');
    const wahl = h.locator('.sync-meldung.wahl');
    await wahl.waitFor();
    soll((await profilDaten(h, 'handyb')).partien.join() === 'phandyb', 'ohne Wahl übernommen');
    soll((await wahl.getByRole('button').count()) === 3, 'Auswahl: ' + (await wahl.innerText()));
    if (process.env.BILDER) await h.screenshot({ path: process.env.BILDER + '/drive-wahl-handy.png' });
    await wahl.getByRole('button', { name: 'Verein' }).click();
    await bis(async () => (await profilDaten(h, 'handyb')).partien.includes('pb'), 'gewählter Stand kommt nicht an');
    await h.waitForTimeout(500);
    await gleicheAb(pc, drive);
    const b = await profilDaten(pc, 'b');
    soll(b.partien.sort().join() === 'pb,phandyb' && !b.karten.includes('white|h'), 'PC: ' + JSON.stringify(b));
    soll(drive.dateien.length === 2, 'überzählige Dateien');
    await h.context().close();
    return pc;
  },
  async 'Drive: sichtbarer Ordner mit PGNs und Komplett-Sicherung'() {
    const drive = new DriveAttrappe();
    const p = await seite({ drive, ls: DRIVE_LS, kv: { ...lernDaten('a'), 'lichess-token': 'geheim-lichess' } });
    await bis(() => drive.dateien.some((d) => d.inhalt), 'kein erster Abgleich');
    let gefragt;
    await p.context().route('https://accounts.google.com/**', (r) => {
      const u = new URL(r.request().url());
      gefragt = u.searchParams.get('scope');
      return r.fulfill({ status: 302, headers: { location: `${u.searchParams.get('redirect_uri')}#access_token=geheim-google&expires_in=3600&state=${encodeURIComponent(u.searchParams.get('state'))}` } });
    });
    const web = () => p.evaluate(() => { localStorage.setItem('op-gruppe', 'web'); dispatchEvent(new Event('op-gruppe')); });
    const einschalten = async () => {
      await gehe(p, 'settings');
      await web();
      await p.getByRole('button', { name: 'Sichtbaren Ordner in Drive anlegen' }).click();
    };
    // Häkchen bei Google weggelassen: Hinweis, der Abgleich läuft weiter
    drive.ohneOrdner = true;
    await einschalten();
    await p.getByText('Der App fehlt die Erlaubnis').waitFor();
    soll(/drive\.appdata .*drive\.file/.test(gefragt), 'Berechtigung: ' + gefragt);
    drive.ohneOrdner = false;
    await einschalten();
    await p.getByRole('link', { name: /in Drive öffnen/ }).waitFor();
    const da = (name) => drive.dateien.find((d) => d.name === name);
    const [wurzel, unter] = [da('Horsey Analytics'), drive.dateien.find((d) => d.appProperties?.ha === 'profil')];
    soll(unter.parents[0] === wurzel.id && !wurzel.parents, 'Ordner liegen falsch');
    soll(da('Weiß.pgn').parents[0] === unter.id && da('Weiß.pgn').inhalt.toString() === PGN, 'PGN fehlt oder ist verändert');
    // die Sicherung ist vollständig, enthält aber keine Anmeldung
    const ks = gunzipSync(drive.dateien.find((d) => /^Komplett-Sicherung/.test(d.name)).inhalt).toString();
    soll(/horsey-analytics-sicherung/.test(ks) && ks.includes('"pa"'), 'Sicherung unvollständig');
    soll(!/geheim|drive-token|drive-refresh|lichess-token/.test(ks), 'Zugangsdaten in der Sicherung');
    // unverändert: nichts neu hochladen; umbenannt in Drive: dieselbe Datei auffrischen, keine zweite
    const n = drive.kopien;
    await gleicheAb(p, drive);
    await p.waitForTimeout(500);
    soll(drive.kopien === n, 'unveränderte Dateien neu hochgeladen');
    da('Weiß.pgn').name = 'Mein Weiß.pgn';
    await p.evaluate(LADEN, { pgn: PGN.replace('mein Text', 'neuer Text'), kv: {} });
    await gleicheAb(p, drive);
    await bis(() => da('Mein Weiß.pgn').inhalt.toString().includes('neuer Text'), 'geänderte Datei nicht aufgefrischt');
    soll(drive.kopien === n + 1 && !da('Weiß.pgn'), 'zweite Datei angelegt oder zu viel hochgeladen');
    // in der App gelöscht: Die Kopie bleibt
    await p.evaluate(async () => (await (await navigator.storage.getDirectory()).getDirectoryHandle('Repertoires')).removeEntry('Weiß.pgn'));
    await gleicheAb(p, drive);
    soll(da('Mein Weiß.pgn'), 'Kopie in Drive gelöscht');
    await gehe(p, 'settings');
    await web();
    if (process.env.BILDER) await p.locator('#google-drive').screenshot({ path: process.env.BILDER + '/drive-ordner.png' });
    await p.getByRole('button', { name: 'Ordner nicht mehr auffrischen' }).click();
    await p.getByRole('button', { name: 'Sichtbaren Ordner in Drive anlegen' }).waitFor();
    return p;
  },
  async 'Sicherung: alle Profile und Repertoires kommen auf ein neues Gerät, und der Abgleich danach löscht nichts'() {
    const drive = new DriveAttrappe();
    const pc = await zweiProfile(drive);
    const handy = await seite({ geraet: IPHONE, drive, ls: DRIVE_LS, kv: { 'lc-autostart': false } });
    await bis(async () => (await profilDaten(handy, 'standard')).partien.includes('pa'), 'Handy übernimmt nichts');
    await wechseln(pc, 'b');
    await gleicheAb(pc, drive);
    const f = await sichereAlles(pc);
    const s = JSON.parse(gunzipSync(readFileSync(f)));
    soll(!JSON.stringify(s).includes('sync-basis') && !/lichess-token|drive-token/.test(JSON.stringify(s)), 'Abgleich-Stand oder Zugangsdaten in der Sicherung');
    // neues Gerät: schon mit eigenem Drive-Zugang, aber erst nach dem Einspielen verbunden
    const neu = await seite({ drive, ls: { 'drive-token': DRIVE_LS['drive-token'] }, leer: true });
    await spieleEin(neu, f);
    const [a, b] = [await profilDaten(neu, 'standard'), await profilDaten(neu, 'b')];
    soll(a.karten.join() === 'white|a' && a.dateien.includes('Weiß.pgn'), 'Standard: ' + JSON.stringify(a));
    soll(b.karten.join() === 'white|b' && b.dateien.join() === 'B.pgn', 'Verein: ' + JSON.stringify(b));
    soll((await neu.evaluate(() => JSON.parse(localStorage.getItem('profile')).aktiv)) === 'b', 'falsches Profil offen');
    await wechseln(neu, 'standard');
    await gleicheAb(neu, drive);
    await gleicheAb(handy, drive);
    soll((await profilDaten(handy, 'standard')).dateien.includes('Weiß.pgn'), 'Repertoire auf dem Handy gelöscht');
    await handy.context().close();
    await pc.context().close();
    return neu;
  },
  async 'Sicherung: alte Fassung (nur ein Profil) landet in ihrem Profil, fremde Anmeldung und kaputte Analysen bleiben draußen'() {
    const p = await seite({ kv: { ...lernDaten('hier'), 'lichess-token': 'meins' } });
    const alt = {
      format: 'horsey-analytics-sicherung', version: 1, zeit: 1,
      db: [...Object.entries(lernDaten('alt')), ['lang', 'de'], ['lichess-token', 'boese'], ['sync-basis', { 'Weiß.pgn': 'x' }], ['repertoire-intern', 'Repertoires v'], ['analyses', [{ kaputt: 1 }]], ['wiki|1._e4', { t: 9e15, html: '<b id="boese">x</b><img src=x>' }]],
      ls: [['profile', JSON.stringify({ aktiv: 'v', liste: [{ id: 'standard', name: 'Leon' }, { id: 'v', name: 'Verein' }] })], ['drive-refresh', 'boese'], ['willkommen', '1'], ['ansicht-profile', '["alles"]'], ['init', '1']],
      dateien: [{ pfad: 'V.pgn', text: PGN }],
    };
    await spieleEin(p, { name: 'alt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(alt)) });
    const [a, v] = [await profilDaten(p, 'standard'), await profilDaten(p, 'v')];
    soll(a.karten.join() === 'white|hier', 'Standardprofil überschrieben: ' + JSON.stringify(a));
    soll(v.karten.join() === 'white|alt' && v.dateien.join() === 'V.pgn', 'Verein: ' + JSON.stringify(v));
    const roh = await p.evaluate(() => new Promise((ok) => {
      const r = indexedDB.open('horsey-analytics-p-v');
      r.onsuccess = () => {
        const g = r.result.transaction('kv').objectStore('kv').getAllKeys();
        g.onsuccess = () => (r.result.close(), ok(g.result));
      };
    }));
    soll(!roh.includes('lichess-token') && !roh.includes('sync-basis') && !(await p.evaluate(() => localStorage.getItem('drive-refresh'))), 'Fremdes übernommen: ' + roh);
    await gehe(p, 'analysis');
    soll(!p.fehler.length, p.fehler.join());
    return p;
  },
  async 'Drive: gesperrter Repertoire-Ordner'() {
    const drive = new DriveAttrappe();
    const p = await seite({ drive, ls: DRIVE_LS, kv: lernDaten('a'), vorher: () => (FileSystemHandle.prototype.queryPermission = async () => localStorage.getItem('erlaubnis') ?? 'granted', FileSystemHandle.prototype.requestPermission = async () => (localStorage.setItem('erlaubnis', 'granted'), 'granted')) });
    const inDrive = () => JSON.parse(gunzipSync(drive.dateien[0].inhalt)).dateien.map((d) => d.pfad).sort().join();
    await bis(() => drive.dateien.some((d) => d.inhalt), 'kein erster Abgleich');
    await p.evaluate(async () => {
      const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Repertoires');
      await new Promise((ok) => {
        const r = indexedDB.open('horsey-analytics');
        r.onsuccess = () => {
          const tx = r.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(d, 'repertoire-dir');
          tx.objectStore('kv').delete('repertoire-intern');
          tx.oncomplete = () => (r.result.close(), ok());
        };
      });
    });
    await gleicheAb(p, drive);
    await p.evaluate(() => localStorage.setItem('erlaubnis', 'prompt'));
    await gleicheAb(p, drive);
    soll(inDrive() === 'Weiß.pgn', 'Repertoires fehlen in Drive: ' + inDrive());
    // ein neues Repertoire vom Handy kommt erst nach der Freigabe, aber von selbst
    const h = await seite({ geraet: IPHONE, drive, ls: DRIVE_LS, kv: { 'lc-autostart': false }, dateien: { 'Neu.pgn': PGN } });
    await bis(() => inDrive() === 'Neu.pgn,Weiß.pgn', 'Handy lädt nicht hoch: ' + inDrive());
    await h.context().close();
    await gleicheAb(p, drive);
    soll(inDrive() === 'Neu.pgn,Weiß.pgn' && (await datei(p, 'Neu.pgn')) === null, 'gesperrt: ' + inDrive());
    if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/gesperrt.png' });
    await p.locator('.dm', { hasText: 'Repertoire-Ordner' }).getByRole('button').click();
    await bis(async () => (await datei(p, 'Neu.pgn')) !== null, 'nach der Freigabe kommt nichts an');
    return p;
  },
  async 'Drive: beschädigter Stand und weitere Profile'() {
    const drive = new DriveAttrappe();
    const p = await zweiProfile(drive);
    await wechseln(p, 'b');
    await gleicheAb(p, drive);
    const h = await seite({ geraet: IPHONE, drive, ls: DRIVE_LS, kv: { 'lc-autostart': false } });
    await bis(async () => (await profilDaten(h, 'standard')).partien.includes('pa'), 'Handy übernimmt nichts');
    await h.reload();
    const hinweis = h.locator('.sync-meldung', { hasText: 'Daten aus weiteren Profilen: Verein' });
    await hinweis.getByRole('button', { name: 'OK' }).click();
    await h.reload();
    await h.waitForTimeout(800);
    soll(!(await hinweis.count()), 'Hinweis kommt wieder');
    await gleicheAb(h, drive); // sonst heilt ein noch laufendes Hochladen den Stand, bevor das Handy ihn liest
    const d = drive.dateien.find((x) => x.name === HAUPTSTAND);
    Object.assign(d, { inhalt: d.inhalt.subarray(0, d.inhalt.length >> 1), modifiedTime: new Date((drive.uhr += 1000)).toISOString() });
    const n = drive.hochgeladen;
    await h.reload();
    const m = h.locator('.dm', { hasText: 'beschädigt' });
    await m.waitFor();
    soll(drive.hochgeladen === n, 'ungefragt überschrieben');
    await m.getByRole('button', { name: 'neu hochladen' }).click();
    await bis(() => drive.hochgeladen > n && JSON.parse(gunzipSync(d.inhalt)).dateien.length > 0, 'nicht neu hochgeladen');
    await bis(async () => !(await m.count()), 'Meldung bleibt');
    await h.context().close();
    return p;
  },
  async 'Drive: Stand ändern, Profil samt Stand löschen, alles trennen'() {
    const drive = new DriveAttrappe();
    const p = await zweiProfile(drive);
    await wechseln(p, 'b');
    await gleicheAb(p, drive);
    await p.evaluate(() => localStorage.setItem('op-gruppe', 'web'));
    await gehe(p, 'settings');
    const g = p.locator('#google-drive');
    await g.getByRole('button', { name: 'Ändern …' }).click();
    await g.locator('.wahl').waitFor();
    if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/drive-optionen.png' });
    await g.getByRole('button', { name: 'nicht abgleichen' }).click();
    await g.getByText('wird nicht abgeglichen').waitFor();
    const n = drive.hochgeladen;
    await p.reload();
    await p.waitForTimeout(1200);
    soll(drive.hochgeladen === n, 'gleicht trotz Ausschalten ab');
    await g.getByRole('button', { name: 'Ändern …' }).click();
    await g.getByRole('button', { name: 'Verein' }).click();
    await bis(() => drive.hochgeladen > n, 'lässt sich nicht wieder einschalten');
    await wechseln(p, 'standard');
    await gleicheAb(p, drive);
    await p.locator('main .profil .sum').first().click();
    await p.locator('.pf li', { hasText: 'Verein' }).getByTitle('Löschen').click();
    await dialogOk(p, 'Löschen, auch in Drive');
    await bis(() => drive.dateien.length === 1 && drive.dateien[0].name === HAUPTSTAND, 'falscher Stand gelöscht');
    await bis(() => p.evaluate(async () => !(await indexedDB.databases()).some((d) => d.name.endsWith('-p-b')) && !JSON.parse(localStorage.getItem('drive-profile')).b), 'Profil bleibt');
    await gehe(p, 'settings');
    await p.locator('#google-drive').getByRole('button', { name: 'Trennen …' }).click();
    await dialogOk(p, 'Abgleich-Dateien löschen');
    await bis(() => !drive.dateien.length, 'Datei bleibt in Drive');
    return p;
  },
  async 'Prozesse: Vorausschau und Seltene Stellungen warten, bis sie dran sind'() {
    const p = await seite({ kv: { 'positions-settings': { schwelle: 1, horizont: 2000 }, 'lc-autostart': false } });
    // im Prozess-Fenster darf nie mehr als ein Lauf laufen
    await p.evaluate(() => {
      window.gesehen = new Set();
      window.meiste = 0;
      window.warteschlange = 0;
      const lesen = () => {
        const an = [...document.querySelectorAll('.schwebend .liste li')].filter((x) => x.querySelector('.zst').textContent === '▶').map((x) => x.querySelector('b').textContent);
        an.forEach((x) => window.gesehen.add(x));
        window.meiste = Math.max(window.meiste, an.length);
        // im Titel steht nur, was gerade läuft
        if (an.length) window.titel = Math.max(window.titel ?? 0, document.querySelectorAll('.schwebend summary .st b').length);
        window.warteschlange = Math.max(window.warteschlange, document.querySelectorAll('.schwebend .liste li.w').length);
      };
      new MutationObserver(lesen).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    const stand = () => p.evaluate(() => ({ gesehen: [...window.gesehen], meiste: window.meiste, titel: window.titel, warteschlange: window.warteschlange }));
    await gehe(p, 'positions/new');
    await p.locator('.st-kats button', { hasText: 'Seltene' }).click();
    await p.locator('main .kopf').getByRole('button', { name: 'Suchen', exact: true }).click().catch(() => {});
    await bis(async () => (await stand()).gesehen.length === 2, 'nicht beide Läufe gesehen', 30000);
    const s = await stand();
    soll(s.meiste === 1, 'Läufe gleichzeitig: ' + JSON.stringify(s));
    soll(s.titel === 1, 'Im Titel stehen auch fertige Läufe: ' + JSON.stringify(s));
    await bis(async () => /Stand/.test(await p.locator('main .kopf').innerText()), 'Seltene Stellungen enden nicht', 30000);
    // zweiter Besuch: alles gespeichert, also gleich fertig und kein neuer Lauf
    await p.evaluate(() => window.gesehen.clear());
    await p.locator('.st-kats button').first().click();
    await p.locator('main .kopf').getByRole('button', { name: 'Suchen', exact: true }).click();
    await p.waitForTimeout(800);
    soll(!(await stand()).gesehen.some((x) => x.includes('Vorausschau')), 'gespeicherte Antworten starten einen Prozess');
    return p;
  },
  async 'Auswertung: ein „Übernehmen“ für alles, Reiter in einer Zeile'() {
    const zug = 'e4 e5 Nf3 Nc6 Bb5';
    const partie = (id, x) => ({ id, zeit_ms: Date.UTC(2026, 10, 5), farbe: 'white', gegner: id, gegnerElo: 1500, ergebnis: '1-0', tempo: 'Blitz', plattform: 'lichess', moves: zug, ...x });
    const partien = { a: partie('a', { konto: 'li:eins', gegnerElo: 1500 }), b: partie('b', { konto: 'li:zwei', gegnerElo: 1900 }), c: partie('c', { konto: 'li:eins', gegnerElo: 1900 }) };
    const p = await seite({ kv: { games: { partien }, 'lichess-name': 'eins, zwei', 'lc-autostart': false }, dateien: { 'Weiß 2.pgn': '[Event "x"]\n[Orientation "white"]\n\n1. e4 e5 2. Bc4 *\n' } });
    await gehe(p, 'games/tab-list');
    await p.locator('.partie').first().waitFor();
    for (const [breite, en] of [[1280, false], [1100, false], [1280, true]]) {
      await p.setViewportSize({ width: breite, height: 690 });
      if (en) {
        await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('horsey-analytics'); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put('en', 'lang'); tx.oncomplete = () => (r.result.close(), ok()); }; }));
        await p.reload();
        await p.locator('.partie').first().waitFor();
      }
      const h = await p.locator('.lc-tabs').evaluate((e) => [e.offsetHeight, e.querySelector('button').offsetHeight, e.scrollWidth - e.clientWidth, e.querySelectorAll(':scope > button').length]);
      soll(h[0] < h[1] * 1.6 && h[2] <= 0 && h[3] === 14, `Reiter nicht in einer Zeile (${breite} px): ${h}`);
      if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/auswertung-${breite}${en ? '-en' : ''}.png` });
    }
    // PC: Filter und Prüfen stehen rechts neben jeder Auswertung, nur nicht bei den Berichten über das Repertoire selbst
    const seite_ = p.locator('.seitlich');
    soll((await seite_.locator('.pruefen').isVisible()) && !(await seite_.getByRole('button', { name: 'Apply' }).count()), 'Filter rechts falsch');
    await seite_.locator('input[type=number]').first().fill('1800');
    await seite_.getByRole('button', { name: 'Apply' }).click();
    await bis(async () => (await p.locator('.partie').count()) === 2 && !(await seite_.getByRole('button', { name: 'Apply' }).count()), 'Rating rechts wirkt nicht');
    for (const breite of [1200, 1366]) {
      await p.setViewportSize({ width: breite, height: 690 });
      for (const k of await p.locator('.lc-tabs button[data-tab]').evaluateAll((l) => l.map((x) => x.dataset.tab))) {
        await p.locator(`.lc-tabs button[data-tab=${k}]`).click();
        await p.waitForTimeout(150);
        soll((await seite_.count()) === (['prog', 'stats', 'check'].includes(k) ? 0 : 1), k + ': Filterleiste');
        if (await seite_.count()) soll(await p.evaluate(() => { const r = document.querySelector('.inhalt').getBoundingClientRect().right + 2; return ![...document.querySelectorAll('.inhalt *')].some((e) => e.getBoundingClientRect().right > r); }), `${k} ragt in die Filter (${breite} px)`);
      }
    }
    await p.locator('.lc-tabs button[data-tab=partien]').click();
    await seite_.locator('input[type=number]').first().fill('');
    await seite_.getByRole('button', { name: 'Apply' }).click();
    await bis(async () => (await p.locator('.partie').count()) === 3, 'Rating rechts bleibt');
    // eingeklappt: Prüfen ist nur noch ein Haken rechts neben der Hauptaussage, der Bericht hat die ganze Breite, auch nach dem Neuladen
    const breite_ = () => p.locator('.inhalt').evaluate((e) => e.clientWidth);
    const vorher_ = await breite_();
    await p.getByRole('button', { name: 'Filters', exact: true }).click();
    await bis(async () => !(await seite_.count()) && (await breite_()) > vorher_ + 200, 'Filter klappen nicht ein');
    await p.reload();
    await p.locator('.partie').first().waitFor();
    soll(!(await seite_.count()) && (await p.locator('.eck .pruefen').innerText()).trim() === '', 'eingeklappt nicht gemerkt oder kein Haken');
    for (const k of await p.locator('.lc-tabs button[data-tab]').evaluateAll((l) => l.map((x) => x.dataset.tab))) {
      await p.locator(`.lc-tabs button[data-tab=${k}]`).click();
      await p.waitForTimeout(150);
      // Haken: unter der Kopfleiste ganz rechts, nichts liegt darunter, der Bericht rutscht nicht nach unten
      const e_ = await p.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const i = box('.inhalt'), e = box('.eck'), l = box('.lc-tabs');
        const drunter = [...document.querySelectorAll('.inhalt button, .inhalt b, .inhalt span, .inhalt select, .inhalt input, .inhalt svg, .inhalt td, .inhalt th')].filter((x) => !x.closest('.eck') && x.checkVisibility()).filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.right > e.left && r.left < e.right && r.bottom > e.top && r.top < e.bottom; }).map((x) => x.outerHTML.slice(0, 80));
        const texte = [...document.querySelectorAll('.inhalt .lc-pane > *, .inhalt > .leit')].filter((x) => x.checkVisibility()).map((x) => x.getBoundingClientRect().top);
        return { unter: e.top >= l.bottom, rechts: Math.abs(e.right - i.right) < 2, drunter, start: Math.min(...texte) - i.top };
      });
      soll(e_.unter && e_.rechts && !e_.drunter.length && e_.start < 24, `${k}: Haken sitzt falsch: ${JSON.stringify(e_)}`);
      if (['prog', 'stats', 'check'].includes(k)) continue;
      soll(await p.evaluate(() => { const r = document.querySelector('.inhalt').getBoundingClientRect().right + 2; return ![...document.querySelectorAll('.inhalt *')].some((e) => e.getBoundingClientRect().right > r); }), `${k} ragt eingeklappt heraus`);
    }
    // Reiter so weit oben wie im Repertoire, in der installierten App in der Titelleiste und in einer Zeile
    const lage = () => p.evaluate(() => { const e = [...document.querySelectorAll('main .reiterleiste')].find((x) => x.checkVisibility()); const r = e.getBoundingClientRect(); const me = e.querySelector('.mehr').getBoundingClientRect(); return { oben: r.top, unten: r.bottom, ueber: me.right - r.right }; });
    const hier = await lage();
    await gehe(p, 'editor');
    soll(Math.abs((await lage()).oben - hier.oben) < 1, `Reiter nicht auf Höhe der anderen: ${hier.oben} statt ${(await lage()).oben}`);
    await gehe(p, 'games');
    for (const b of [1200, 1366]) {
      await p.setViewportSize({ width: b, height: 690 });
      await p.evaluate((b) => { const h = document.documentElement; h.classList.add('wco'); h.style.setProperty('--tb-w', b - 140 + 'px'); h.style.setProperty('--tb-h', '33px'); }, b);
      await p.waitForTimeout(300);
      const l = await lage();
      soll(l.oben === 0 && l.unten <= 34 && l.ueber <= 0, `Titelleiste (${b} px): ${JSON.stringify(l)}`);
    }
    await p.evaluate(() => { document.documentElement.classList.remove('wco'); document.documentElement.removeAttribute('style'); });
    await p.locator('.lc-tabs button[data-tab=partien]').click();
    await p.getByRole('button', { name: 'Filters', exact: true }).click();
    await seite_.waitFor();
    // schmaler: alles im Menü ⚙︎
    await p.setViewportSize({ width: 1100, height: 690 });
    await bis(async () => !(await seite_.count()), 'Filterleiste trotz schmalem Fenster');
    await p.locator('.am-knopf').click();
    const m = p.locator('.am-inhalt');
    soll((await m.getByRole('button', { name: 'Apply' }).count()) === 1, 'nicht genau ein Übernehmen');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/auswertung-menue.png` });
    await m.locator('input[type=number]').first().fill('1800');
    await m.getByText('Lichess zwei').click();
    await m.getByText('Weiß 2', { exact: true }).click();
    soll((await p.locator('.partie').count()) === 3, 'wirkt schon vor dem Übernehmen');
    await m.getByRole('button', { name: 'Apply' }).click();
    // Leon 30.12.: Konto und Rating gelten auch in der Partienliste; übrig ist nur die Partie von „eins“ gegen 1900
    await bis(async () => (await p.locator('.partie').count()) === 1, 'Konto oder Rating wirkt in der Partienliste nicht');
    // eine von der Startseite angesprungene Partie steht trotzdem in der Liste
    await gehe(p, 'games/game-b');
    await bis(async () => (await p.locator('.partie').count()) === 2 && /outside the filters/.test(await p.locator('[data-k=b]').innerText()), 'angesprungene Partie fehlt');
    await p.locator('.am-knopf').click();
    soll(/Accounts: eins\b/.test(await m.innerText()) && /Repertoires: 1 of 2/.test(await m.innerText()), 'Konto oder Repertoires nicht übernommen: ' + flach(await m.innerText()));
    await p.keyboard.press('Escape');
    await gehe(p, 'games/tab-forecast');
    await bis(async () => /Calculated with: Weiß(?! 2)/.test(await p.locator('main').innerText()), 'Prognose nennt die Repertoires nicht');
    return p;
  },
  async 'Auswertung: Filter gelten in jedem Reiter, weniger Partien haben einen Grund'() {
    const zug = 'e4 e5 Nf3 Nc6 Bb5';
    const uhr = [180, 180, 178, 177, 175];
    const evals = [20, 20, 20, 20, 20];
    const partie = (id, x) => [id, { id, zeit_ms: Date.UTC(2026, 10, 5), farbe: 'white', gegner: id, gegnerElo: 1500, ergebnis: '1-0', tempo: 'Blitz', tc: '180+0', dauer: 300, plattform: 'chesscom', konto: 'cc:zwei', moves: zug, uhr, evals, ...x }];
    const partien = Object.fromEntries([
      ...Array.from({ length: 23 }, (_, i) => partie('a' + i)),
      partie('ohneBew', { evals: undefined }),
      partie('rapid', { tempo: 'Rapid', tc: '900+0' }),
      partie('ohneUhr', { uhr: null }),
      partie('alt', { zeit_ms: Date.UTC(2026, 2, 5) }),
      ...['l1', 'l2'].map((id) => partie(id, { plattform: 'lichess', konto: 'li:eins' })),
    ]);
    for (const geraet of [PC, IPHONE]) {
      const p = await seite({ geraet, kv: { games: { partien }, 'lichess-name': 'eins', 'chesscom-name': 'zwei', 'lc-autostart': false }, dateien: { 'Weiß.pgn': PGN } });
      await gehe(p, 'games/tab-list');
      await bis(async () => (await p.locator('.partie').count()) === 29, 'nicht alle Partien da');
      if (geraet === IPHONE) await p.locator('.am-knopf').click();
      const f = p.locator(geraet === PC ? '.seitlich' : '.am-inhalt');
      await f.getByText('Lichess eins').click();
      await f.locator('input[type=month]').first().fill('2026-06');
      await f.getByRole('button', { name: 'Übernehmen' }).click();
      await bis(async () => (await p.locator('.partie').count()) === 26, 'Konto und Zeitraum gelten nicht in der Partienliste');
      if (geraet === PC) soll(/lassen 26 von 29 Partien übrig/.test(await f.innerText()), 'Zahl an den Filtern fehlt: ' + flach(await f.innerText()));
      const text = async (k) => {
        await gehe(p, 'games/tab-' + k);
        await p.waitForTimeout(300);
        if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/filter-${k}-${geraet === PC ? 'pc' : 'handy'}.png` });
        return flach(await p.locator('.inhalt').innerText());
      };
      const erwartet = [
        ['phases', /25 von 26 ausgewählten Partien\. Nicht dabei: 1 ohne vollständige Bewertung\./],
        ['time', /24 von 26 ausgewählten Partien\. Nicht dabei: 1 mit anderem Tempo, 1 ohne Uhrzeiten\./],
        ['mistakes', /25 von 26 ausgewählten Partien\. Nicht dabei: 1 ohne Bewertung\./],
        ['positions', /26 Partien;/],
        ['volume', /im gewählten Zeitraum/],
      ];
      for (const [k, re] of erwartet) {
        const x = await text(k);
        soll(re.test(x), `${k}: ${x.slice(0, 600)}`);
      }
      soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'Seite ist zu breit');
      if (geraet === PC) {
        // die Zugfolge gilt ebenso in jedem Reiter und bleibt beim Tippen im Reiter
        await gehe(p, 'games/tab-phases');
        await f.locator('.zf').fill('1.d4');
        await bis(async () => /Noch keine Partie ganz bewertet/.test(await p.locator('.inhalt').innerText()), 'Zugfolge wirkt in Phasen nicht');
        await f.locator('.zf').fill('');
        await bis(async () => /25 von 26/.test(await p.locator('.inhalt').innerText()), 'Zugfolge bleibt hängen');
      }
      soll(!p.fehler.length, p.fehler.join());
      if (geraet === IPHONE) return p;
      await p.context().close();
    }
  },
  async 'Fehler: häufigste Fehler je Repertoire, auch ohne bewertete Partien'() {
    const partie = (id, moves, x) => ({ id, link: 'https://lichess.org/' + id, zeit_ms: Date.UTC(2026, 10, 5), farbe: 'white', gegner: id, ergebnis: '0-1', tempo: 'Blitz', plattform: 'lichess', moves, ...x });
    const zug = 'e4 e5 Nf3 Nc6 Bc4 Nf6'; // im Repertoire steht 3.Bb5
    const dame = 'e4 c5 Nf3 d6 d4 cxd4 Qxd4 Nc6 Qa4'; // nach dem Repertoire-Ende, zweimal bewertet
    const evals = [20, 20, 20, 20, 20, 20, 20, 20, -200];
    const gleich = 'e4 c5 Nf3 d6 Bc4'; // gegen das Repertoire (3.d4), aber ohne Verlust
    const ev = { evals: [20, 20, 20, 20, 20] };
    const partien = { f: partie('f', gleich, ev), g: partie('g', gleich, ev), a: partie('a', zug), b: partie('b', zug), c: partie('c', 'e4 e5 Nf3 Nc6 Bb5'), d: partie('d', dame, { evals }), e: partie('e', dame, { evals }) };
    const daten = { kv: { games: { partien }, 'lc-autostart': false } };
    for (const geraet of [PC, IPHONE]) {
      const p = await seite({ ...daten, geraet });
      await gehe(p, 'games/tab-mistakes');
      const l = p.locator('#fehler-je-repertoire');
      await l.locator('li').first().waitFor();
      const text = flach(await l.innerText());
      soll(/3\.Lc4 2× in 3 Partien Repertoire: 3\.Lb5/.test(text), 'Abweichung fehlt: ' + text);
      soll(/5\.Da4 2× in 2 Partien Gewinnchance im Schnitt −\d+/.test(text), 'schlechter Zug fehlt: ' + text);
      soll(/Gewinnchance im Schnitt −0 /.test(text), 'Minus vor der Null fehlt: ' + text);
      soll(await p.evaluate(() => document.getElementById('fehler-je-repertoire').getBoundingClientRect().bottom <= document.getElementById('fehlerkarte').getBoundingClientRect().top), 'Liste steht nicht vor der Karte');
      soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'Seite ist zu breit');
      if (process.env.BILDER) {
        await p.screenshot({ path: `${process.env.BILDER}/fehler-oben-${geraet === PC ? 'pc' : 'handy'}.png` });
        await l.scrollIntoViewIfNeeded();
        await l.screenshot({ path: `${process.env.BILDER}/fehler-liste-${geraet === PC ? 'pc' : 'handy'}.png` });
      }
      await l.getByRole('button', { name: 'Schlechte Züge' }).click();
      soll((await l.locator('li').count()) === 1, 'Auswahl wirkt nicht');
      if (geraet === IPHONE) return p;
      await l.locator('.bild').first().click();
      await bis(() => p.evaluate(() => location.hash.startsWith('#analy')), 'Bild öffnet das Analysebrett nicht');
      soll(!p.fehler.length, p.fehler.join());
      await p.context().close();
    }
  },
  async 'Partie durcharbeiten: Abweichung raten, Blunder und besserer Zug, Abschluss mit Merksatz'() {
    const moves = 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 Nxe5 Nxe5 Qh5 Nxh5';
    // 5.Sxe5 kostet etwa 20 cp → −150 (kleinerer Fehler), 6.Dh5 stellt die Dame ein
    const evals = [20, 20, 20, 20, 20, 20, 20, 20, -130, -130, -900, -900];
    const partie = (id, x) => ({ id, link: 'https://lichess.org/' + id, zeit_ms: Date.UTC(2026, 10, 5), farbe: 'white', gegner: 'Gegnerin', ergebnis: '0-1', tempo: 'Blitz', plattform: 'lichess', moves, ...x });
    const aufgabe = { partie: 'a', link: '', gegner: 'Gegnerin', zeit: 0, tempo: 'Blitz', farbe: 'white' };
    const taktik = { ...aufgabe, id: 'a:40', art: 'verpasst', gegner_fand: null, gespielt: 'h3', gespielt_uci: 'h2h3', fen0: 'r5k1/5ppp/8/nn6/8/8/4RPPP/4R1K1 b - - 0 20', letzter: 'a8c8', fen: '2r3k1/5ppp/8/nn6/8/8/4RPPP/4R1K1 w - - 1 21', loesung: ['e2e8', 'c8e8', 'e1e8'], loesung_san: [], matt: true, wert: null, wert0: 1000, halbzug: 40, motive: ['matt'] };
    const endspiel = { ...aufgabe, id: 'a:80', ergebnis: '0-1', fen: '7k/8/6K1/8/8/p7/8/3Q4 w - - 0 41', halbzug: 80, cp: 1000, erwartet: 1, punkte: 0, gespielt: 'Kf6', gespielt_uci: 'g6f6', vorher: [], start: '' };
    const trainer = { tactics: { partien: { a: 1 }, aufgaben: { 'a:40': taktik }, geloescht: {} }, endgames: { partien: { a: 1 }, aufgaben: { 'a:80': endspiel }, geloescht: [] } };
    for (const geraet of [PC, IPHONE]) {
      // 5.Lxf7+ ist hier der Zug, auf den viele hereinfallen
      const netz = (u) => {
        if (u.hostname !== 'explorer.lichess.ovh') return false;
        const da = u.searchParams.get('fen').startsWith('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w');
        const moves = da ? [['c4f7', 'Bxf7+', 400], ['e1h1', 'O-O', 300], ['f3e5', 'Nxe5', 300]].map(([uci, san, n]) => ({ uci, san, white: n, draws: 0, black: 0, averageRating: 1500 })) : [];
        return { white: da ? 500 : 0, draws: 0, black: da ? 500 : 0, topGames: [], recentGames: [], opening: null, moves };
      };
      const p = await seite({ geraet, netz, kv: { ...trainer, games: { partien: { a: partie('a', { evals }) } }, 'lc-autostart': false } });
      await p.evaluate(() => (location.hash = '#games/tab-list'));
      await p.locator('.partie [data-rg="an"], .partie button[title*="Analyse"]').first().click();
      await bis(() => p.evaluate(() => location.hash.startsWith('#analy')), 'Analysebrett öffnet nicht');
      await p.locator('[data-reiter="engine"]:visible').click();
      await p.getByRole('button', { name: /Partie durcharbeiten/ }).click();
      const d = p.locator('.durch .rechts').last();
      const bild = async (n) => {
        soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, n + ': Seite ist zu breit');
        if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/durch-${n}-${geraet === PC ? 'pc' : 'handy'}.png` });
      };
      await p.getByText('Wo hat diese Partie dein Repertoire verlassen?').waitFor();
      await bild('1-raten');
      await d.locator('.zuege .z').nth(4).click();
      await d.getByRole('button', { name: 'Hier bin ich abgewichen: 3. Lc4' }).click();
      await d.getByText('Richtig. Du bist mit 3. Lc4 abgewichen.').waitFor();
      const ziehen = async (von, nach) => {
        // am Handy scrollt das Brett erst ins Bild
        const lage = () => p.locator('.dw:visible cg-board').boundingBox();
        let b = await lage();
        await bis(async () => { await p.waitForTimeout(80); const a = b; b = await lage(); return a.y === b.y; }, 'Brett kommt nicht zur Ruhe');
        for (const q of [von, nach]) await p.mouse.click(b.x + (b.width * (q.charCodeAt(0) - 96.5)) / 8, b.y + (b.height * (8.5 - +q[1])) / 8);
      };
      await ziehen('f1', 'b5');
      await d.getByText('Genau, im Repertoire steht Lb5.').waitFor();
      await bild('2-repertoire');
      await d.getByRole('button', { name: 'Weiter' }).click();
      await d.getByText('In dieser Partie hast du einen Blunder gemacht.').waitFor();
      await d.locator('.zuege .z').nth(4).click();
      await d.getByRole('button', { name: 'Das war ein Blunder: 3. Lc4' }).click();
      await d.getByText('3. Lc4 ist keiner der gesuchten Züge.').waitFor();
      await d.locator('.zuege .z').nth(10).click();
      await d.getByRole('button', { name: 'Das war ein Blunder: 6. Dh5' }).click();
      await ziehen('d3', 'd4');
      await d.getByText(/d4 (\(|hält)/).waitFor();
      await bild('3-blunder');
      await d.getByRole('button', { name: 'Weiter' }).click();
      await d.locator('.kand button').first().waitFor();
      await bild('4-besser');
      soll((await d.locator('.kand button').count()) === 3, 'keine drei Züge zur Wahl');
      await d.locator('.kand button', { hasNotText: /Sxe5|Lxf7/ }).click();
      await d.getByText(/^Richtig, .* ist besser/).waitFor();
      await d.getByText(/Lxf7\+ .* ist eine Falle: .*40 % \(Lichess-Datenbank\)\. Darauf kommt Kxf7/).waitFor();
      await bild('4b-aufgeloest');
      await d.getByRole('button', { name: 'Weiter' }).click();
      await d.getByText('Finde den besten Zug für Weiß').waitFor();
      await d.getByRole('button', { name: 'Lösung zeigen', disabled: false }).waitFor();
      await ziehen('g1', 'f1');
      await d.getByText(/Nicht die Lösung/).waitFor();
      await p.waitForTimeout(700); // die Figur springt zurück
      await ziehen('e2', 'e8');
      await d.getByText('Richtig – weiter.').waitFor();
      await p.waitForTimeout(700);
      await ziehen('e1', 'e8');
      await d.getByText('Lösung: Te8+ Txe8 Txe8#').waitFor();
      await bild('4c-taktik');
      await d.getByRole('button', { name: 'Weiter' }).click();
      await d.getByText('Gewinne dieses Endspiel gegen Stockfish.').waitFor();
      await d.getByText('Du bist am Zug').waitFor();
      await ziehen('d1', 'd8');
      await d.getByText('Gewonnen (Matt). Geschafft! ✓').waitFor();
      await bild('4d-endspiel');
      await d.getByRole('button', { name: 'Weiter' }).click();
      const e = p.locator('.abschluss');
      await e.waitFor();
      const text = flach(await e.innerText());
      soll(/Repertoire 2 von 2 richtig/.test(text) && /Blunder finden 1 von 1 richtig/.test(text) && /Besserer Zug 1 von 1 richtig/.test(text) && /Taktiken 0 von 1 richtig/.test(text) && /Endspiel 1 von 1 richtig/.test(text), 'Ergebnis stimmt nicht: ' + text);
      // ganze Review: Kurve, Genauigkeit, Zeichen in der Zugliste, Plakette auf dem Brett
      await bis(async () => /Genauigkeit \d/.test(flach(await e.innerText())), 'Genauigkeit fehlt', 25000);
      await e.locator('svg.kurve').waitFor();
      await e.locator('.pk').last().click();
      await e.locator('.cg-custom-svgs circle').first().waitFor({ state: 'attached' });
      // ? oder ??: Stockfish rechnet hier echt und liegt je nach Rechenzeit knapp unter oder über der Patzer-Grenze
      soll(/Dh5\?/.test(flach(await e.locator('.zuege').innerText())), 'Zeichen fehlen in der Zugliste');
      await bild('5a-review');
      await e.locator('textarea').fill('Dame nicht einstellen');
      // Feld verlassen genügt: Die ganze Review wird mit Partiedaten gespeichert
      await e.locator('h2').click();
      await e.getByText('Mit der Review gespeichert ✓').waitFor();
      await e.getByRole('button', { name: 'Labels setzen' }).click();
      await e.getByPlaceholder('Neues Label').fill('Damenverlust');
      await e.getByRole('button', { name: 'Label anlegen' }).click();
      await e.locator('.fz-chip', { hasText: 'Damenverlust' }).waitFor();
      await e.locator('h2').click();
      await bild('5-abschluss');
      // durch die bearbeiteten Abschnitte klicken, auch nach dem Neuladen
      const abschnitt = (n) => p.locator('.durch .kopf li button', { hasText: n });
      const ansehen = async () => {
        await abschnitt('Besserer Zug').click();
        await p.getByText(/Lxf7\+ .* ist eine Falle/).waitFor();
        await bild('7-rueckschau');
        await abschnitt('Taktiken').click();
        await p.getByText('Lösung: Te8+ Txe8 Txe8#').waitFor();
        await p.keyboard.press('ArrowRight');
        await p.locator('.zuege .z.akt', { hasText: 'Te8+' }).waitFor();
        await p.getByRole('button', { name: 'Weiter mit „Review“' }).click();
        await e.waitFor();
      };
      await ansehen();
      await p.reload();
      // am Handy schließt ein Klick auf den offenen Tab ihn wieder
      await p.locator('[data-reiter="engine"]:visible').waitFor();
      const knopf = p.getByRole('button', { name: /Partie durcharbeiten/ });
      if (!(await knopf.isVisible())) await p.locator('[data-reiter="engine"]:visible').click();
      await knopf.click();
      await e.waitFor();
      await ansehen();
      await e.getByRole('button', { name: 'Zum Analysebrett' }).click();
      await p.locator('.review svg.kurve').waitFor();
      // Plakette des Fehlers sitzt auf dem Brett und besteht aus Formen, nicht aus Schrift
      await p.locator('.review .pk').last().click();
      await p.locator('.cg-custom-svgs circle').first().waitFor({ state: 'attached' });
      soll((await p.locator('.cg-custom-svgs text').count()) === 0, 'Plakette nutzt Schriftzeichen');
      await bild('6-plakette');
      soll((await p.locator('.baum').innerText()).includes('Dame nicht einstellen') || geraet === IPHONE, 'Merksatz fehlt in der Notation');
      const kv = (k) => p.evaluate((k) => new Promise((ok) => {
        const r = indexedDB.open('horsey-analytics');
        r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get(k); g.onsuccess = () => (r.result.close(), ok(g.result)); };
      }), k);
      const an = await kv('analyses');
      soll(an?.length === 1, 'nicht genau eine Analyse gespeichert: ' + an?.length);
      const { white, black, result, date, farbe } = an[0].meta;
      soll(white === 'Test' && black === 'Gegnerin' && result === '0-1' && date === '2026-11-05' && farbe === 'white', 'Partiedaten fehlen: ' + JSON.stringify(an[0].meta));
      soll(Object.keys(an[0].review.cp).length === 13 && an[0].partie === 'a' && an[0].knoten[0].c === 'Dame nicht einstellen', 'Review ist nicht ganz gespeichert');
      soll((await kv('fazits')).saetze.a.analyse === an[0].id, 'Satz kennt seine Analyse nicht');
      const st = await kv('blunder-stand');
      soll(st['finden|a:10']?.ok && st['besser|a:8']?.ok, 'Trainer-Stand fehlt: ' + JSON.stringify(st));
      soll(Object.values((await kv('trainer')).karten).some((k) => k.richtig), 'Karte im Eröffnungstrainer fehlt');
      soll((await kv('trainer')).karten['taktik|a:40']?.falsch === 1, 'Taktik zählt im Trainer nicht');
      soll((await kv('endgames')).aufgaben['a:80'].geschafft === 1, 'Endspiel zählt im Trainer nicht');
      if (geraet === IPHONE) return p;
      soll(!p.fehler.length, p.fehler.join());
      await p.context().close();
    }
  },
  async 'Fazit: Sätze labeln, Diagramme, Tabelle; Filter in den gespeicherten Analysen'() {
    const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const KNOTEN = [{ f: START, k: [1] }];
    const pos = Chess.default();
    for (const [u, san] of [['e2e4', 'e4'], ['e7e5', 'e5'], ['g1f3', 'Nf3']]) {
      pos.play(parseUci(u));
      KNOTEN.push({ f: makeFen(pos.toSetup()), u, s: san, p: KNOTEN.length - 1, k: KNOTEN.length < 3 ? [KNOTEN.length + 1] : [] });
    }
    const partien = {}, saetze = {}, analyses = [];
    const LABELS = { l1: { name: 'Zeitnot', farbe: 0, zeit: 1 }, l2: { name: 'Endspiel', farbe: 1, zeit: 1 }, l3: { name: 'Königssicherheit vernachlässigt', farbe: 2, zeit: 1 } };
    for (let i = 0; i < 9; i++) {
      const id = 'g' + i, farbe = i % 2 ? 'black' : 'white', ergebnis = ['1-0', '0-1', '1/2-1/2'][i % 3], zeit = Date.UTC(2026, 8 + (i % 4), 5 + i, 12);
      partien[id] = { id, link: 'https://lichess.org/' + id, zeit_ms: zeit, farbe, gegner: 'Gegner' + i, ergebnis, tempo: i % 4 ? 'Blitz' : 'Rapid', plattform: 'lichess', moves: 'e4 e5 Nf3', opening: i % 2 ? 'Sizilianisch: Najdorf' : 'Italienisch' };
      saetze[id] = { text: `Satz ${i}: Bei knapper Zeit lieber den einfachen Zug spielen und die Figuren gedeckt halten.`, zeit, seit: zeit, labels: [['l1'], ['l1', 'l2'], ['l3'], []][i % 4], analyse: 'a' + i };
      analyses.push({ id: 'a' + i, name: 'Analyse ' + i, partie: id, akt: 0, dreh: false, zeit: zeit / 1000, knoten: KNOTEN, meta: { white: 'Test', black: 'x', farbe, result: ergebnis, opening: partien[id].opening, event: 'Blitz' } });
    }
    for (const geraet of [PC, IPHONE]) {
      const p = await seite({ geraet, kv: { games: { partien }, fazits: { saetze, labels: LABELS }, analyses, 'lc-autostart': false } });
      const bild = async (n) => {
        soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, n + ': Seite ist zu breit');
        if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/fazit-${n}-${geraet === PC ? 'pc' : 'handy'}.png`, fullPage: true });
      };
      await gehe(p, 'games/tab-takeaways');
      const f = p.locator('.fz');
      const saetzeDa = (n, was) => bis(async () => (await f.locator('.saetze tbody tr').count()) === n, `${was}: nicht ${n} Sätze`);
      await saetzeDa(9, 'Anfang');
      soll(/^Zeitnot 5 /.test(flach(await f.locator('.wahl').first().innerText()).trim()), 'häufigstes Label steht nicht oben');
      await bild('1-tab');
      await f.locator('.wahl', { hasText: 'Endspiel' }).click();
      await saetzeDa(2, 'Label Endspiel');
      await f.locator('.wahl', { hasText: 'Endspiel' }).click();
      await f.locator('.wahl', { hasText: 'ohne Label' }).click();
      await saetzeDa(2, 'ohne Label');
      // dem ersten Satz ohne Label ein vorhandenes geben: Er verschwindet aus dieser Auswahl
      await f.locator('.saetze tbody tr').first().getByRole('button', { name: 'Labels setzen' }).click();
      await bild('2-labeln');
      await f.locator('.pop label', { hasText: 'Endspiel' }).click();
      await saetzeDa(1, 'nach dem Labeln');
      await f.getByRole('button', { name: 'ohne Label ✕' }).click();
      await f.getByRole('button', { name: 'Schwarz' }).click();
      await saetzeDa(9 >> 1, 'Schwarz');
      await f.getByRole('button', { name: 'Tabelle' }).click();
      await bild('3-tabelle');
      await f.getByRole('button', { name: 'Grafik' }).click();
      await f.getByRole('button', { name: 'beide' }).click();
      await f.locator('input[type=search]').fill('gegner3');
      await saetzeDa(1, 'Suche');
      await f.locator('.saetze .link').click();
      await bis(() => p.evaluate(() => location.hash === '#analysis'), 'Analyse öffnet nicht');
      await p.locator('.tabs .tab.akt', { hasText: 'Analyse 3' }).waitFor();
      if (geraet === IPHONE) return p;
      await p.locator('[data-reiter="engine"]:visible').click();
      soll((await p.locator('.review textarea').inputValue()).startsWith('Satz 3'), 'Satz fehlt unter der Review');
      await bild('4-review');
      // zweiter Satz, während die Analyse schon offen war: springt zum richtigen Tab
      await gehe(p, 'games/tab-takeaways');
      await f.locator('input[type=search]').fill('gegner5');
      await saetzeDa(1, 'Suche');
      await f.locator('.saetze .link').click();
      await p.locator('.tabs .tab.akt', { hasText: 'Analyse 5' }).waitFor();
      await gehe(p, 'games/tab-takeaways');
      await f.locator('input[type=search]').fill('gegner3');
      await saetzeDa(1, 'Suche');
      await f.locator('.saetze .link').click();
      await p.locator('.tabs .tab.akt', { hasText: 'Analyse 3' }).waitFor();
      // dieselbe Partie aus der Partienliste: die gespeicherte Fassung statt einer zweiten
      const tabs = await p.locator('.tabs .tab').count();
      await gehe(p, 'games/tab-list');
      await p.locator('[data-k="g3"] [data-rg="an"], [data-k="g3"] button[title*="Analyse"]').first().click();
      await bis(() => p.evaluate(() => location.hash === '#analysis'), 'Analyse öffnet nicht');
      await p.locator('.tabs .tab.akt', { hasText: 'Analyse 3' }).waitFor();
      soll((await p.locator('.tabs .tab').count()) === tabs, 'zweite Fassung derselben Partie geöffnet');
      // Filter
      await p.getByRole('button', { name: 'Datenbank öffnen' }).click();
      const o = p.locator('.dlg');
      await o.getByRole('tab', { name: 'Gespeicherte Analysen' }).click();
      const zeilen = (n, was) => bis(async () => (await o.locator('tbody tr').count()) === n, `${was}: nicht ${n} Analysen`);
      await zeilen(9, 'Öffnen');
      await o.getByRole('button', { name: /^Filter/ }).click();
      await o.getByLabel('Ergebnis').selectOption('S');
      await zeilen(4, 'Siege');
      await o.getByLabel('Eröffnung').selectOption('Italienisch');
      await zeilen(2, 'Siege mit Italienisch');
      await bild('5-filter');
      await o.getByRole('button', { name: 'Zurücksetzen' }).click();
      await o.getByLabel('Fazit-Label').selectOption('l3');
      await zeilen(2, 'Fazit-Label');
      soll(!p.fehler.length, p.fehler.join());
      await p.context().close();
    }
  },
  async 'Fazit: Satz aus einer älteren gespeicherten Analyse ohne offenen Tab'() {
    const pos = Chess.default();
    const knoten = [{ f: makeFen(pos.toSetup()), k: [1], c: 'Erst rochieren' }];
    for (const [u, s] of [['e2e4', 'e4'], ['e7e5', 'e5'], ['g1f3', 'Nf3']]) {
      pos.play(parseUci(u));
      knoten.push({ f: makeFen(pos.toSetup()), u, s, p: knoten.length - 1, k: knoten.length < 3 ? [knoten.length + 1] : [] });
    }
    const partien = { g1: { id: 'g1', link: '', zeit_ms: Date.UTC(2026, 11, 23), farbe: 'white', gegner: 'Gegner1', ergebnis: '1-0', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5 Nf3' } };
    const p = await seite({ kv: { games: { partien }, 'durch-stand': { g1: { schritt: 3, erg: {}, zeit: 1 } }, analyses: [{ id: 'a1', name: 'Alte Analyse', akt: 0, dreh: false, zeit: Date.UTC(2026, 11, 23) / 1000, knoten }], 'fazit-nachgeholt': true, 'lc-autostart': false } });
    await gehe(p, 'games/tab-takeaways');
    const zeile = p.locator('.fz .saetze tbody tr');
    await zeile.filter({ hasText: 'Erst rochieren' }).waitFor();
    soll(/Gegner1/.test(await zeile.innerText()), 'Partie nicht erkannt');
    await p.locator('.fz .saetze .link').click();
    await p.locator('.tabs .tab.akt', { hasText: 'Alte Analyse' }).waitFor();
    await p.locator('[data-reiter="engine"]:visible').click();
    await bis(async () => (await p.locator('.review textarea').inputValue()) === 'Erst rochieren', 'Satz fehlt unter der Review');
    // im Feld gelöscht: kommt beim nächsten Besuch nicht wieder
    await p.locator('.review textarea').fill('');
    await p.locator('.review textarea').blur();
    await gehe(p, 'games/tab-takeaways');
    await p.getByText('Hier sammeln sich deine Sätze').waitFor();
    await p.reload();
    await p.getByText('Hier sammeln sich deine Sätze').waitFor();
    return p;
  },
  async 'Analyse: Pfeile stimmen noch, wenn man den Reiter verlässt und zurückkommt'() {
    const p = await seite({ ls: { 'an-sf': '1' } });
    await gehe(p, 'analysis');
    const linien = () => p.evaluate(() => [...document.querySelectorAll('.cg-shapes line')].filter((l) => l.closest('.board')?.offsetParent).map((l) => l.getAttribute('x1')));
    await bis(async () => (await linien()).length > 0, 'kein Stockfish-Pfeil');
    for (let i = 0; i < 2; i++) {
      await gehe(p, 'games');
      await p.waitForTimeout(600);
      await gehe(p, 'analysis');
      const x = await linien();
      soll(x.length > 0 && !x.includes('NaN'), `Pfeile nach der Rückkehr: ${x}`);
    }
    return p;
  },
  async 'Partie durcharbeiten: Partie ohne Lichess-Analyse bekommt Bewertungen und geht nach dem Neuladen weiter'() {
    const p = await seite({ kv: { games: { partien: { c: { id: 'c', link: 'https://www.chess.com/game/live/1', zeit_ms: Date.UTC(2026, 10, 5), farbe: 'white', gegner: 'x', ergebnis: '0-1', tempo: 'Blitz', plattform: 'chesscom', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 Ng5 O-O Qh5 Nxh5' } } }, 'lc-autostart': false } });
    await gehe(p, 'games/tab-list');
    await p.locator('.partie [data-rg="an"], .partie button[title*="Analyse"]').first().click();
    const auf = async () => {
      await p.locator('[data-reiter="engine"]:visible').click();
      await p.getByRole('button', { name: /Partie durcharbeiten/ }).click();
    };
    await auf();
    await p.getByRole('button', { name: 'Schritt überspringen' }).click();
    await p.getByText('In dieser Partie hast du einen Blunder gemacht.').waitFor({ timeout: 30000 * LANGSAM });
    await p.waitForTimeout(1500);
    await p.reload();
    await auf();
    await p.getByText('In dieser Partie hast du einen Blunder gemacht.').waitFor();
    // zurück zum übersprungenen Abschnitt: die halbe Blunder-Aufgabe bleibt, wie sie war
    await p.locator('.durch .zuege:visible .z').nth(4).click();
    if (await p.locator('.durch .kopf li button', { hasText: 'Repertoire' }).count()) {
      await p.locator('.durch .kopf li button', { hasText: 'Repertoire' }).click();
      await p.getByText('Wo hat diese Partie dein Repertoire verlassen?').waitFor();
      await p.locator('.durch .kopf li button', { hasText: 'Blunder finden' }).click();
    } else throw new Error('übersprungener Abschnitt lässt sich nicht anklicken');
    soll(await p.locator('.durch .zuege:visible .z').nth(4).evaluate((x) => x.classList.contains('akt')), 'Stellung im offenen Abschnitt verloren');
    // weiter bis zu den Taktiken: Die Partie wird jetzt erst durchsucht
    const kv = (k) => p.evaluate((k) => new Promise((ok) => {
      const r = indexedDB.open('horsey-analytics');
      r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get(k); g.onsuccess = () => (r.result.close(), ok(g.result)); };
    }), k);
    for (let i = 0; i < 4 && !(await p.locator('.abschluss').isVisible()); i++) {
      await p.getByRole('button', { name: 'Schritt überspringen' }).click({ timeout: 2000 * LANGSAM }).catch(() => {});
      await p.waitForTimeout(200);
    }
    await p.locator('.abschluss').waitFor();
    await bis(async () => (await kv('tactics'))?.partien.c !== undefined && (await kv('endgames'))?.partien.c !== undefined, 'Partie wurde nicht nach Taktiken und Endspielen durchsucht', 40000);
    return p;
  },
  async 'Eröffnungsname unter der Linie: Editor, Analyse, Stellungen, Trainer'() {
    const p = await seite({
      kv: { 'lc-autostart': false },
      netz: (u) => u.pathname.includes('/chess-openings/') && { text: 'eco\tname\tpgn\n' + (u.pathname.endsWith('b.tsv') ? 'B00\tKönigsbauer\t1. e4\n' : u.pathname.endsWith('c.tsv') ? 'C60\tSpanisch\t1. e4 e5 2. Nf3 Nc6 3. Bb5\nC20\tOffen\t1. e4 e5\n' : '') },
    });
    const name = (x, wo) => bis(async () => (await p.locator('.ename:visible').allInnerTexts()).includes(x), `${wo}: „${x}“ steht nicht unter der Linie`);
    const passt = async (wo) => {
      const u = await p.locator('.ename:visible').first().evaluate((e) => Math.round(e.getBoundingClientRect().bottom - innerHeight));
      if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/name-${wo}.png` });
      soll(u <= 0, `${wo}: Name steht ${u} px unter dem Rand`);
    };
    await gehe(p, 'editor');
    const imMenue = async (text) => {
      await p.locator('.am-knopf').click();
      await p.locator('.am-inhalt .am-p', { hasText: text }).click();
    };
    await imMenue('Zum Ende der Linie');
    await name('C60 Spanisch', 'Editor');
    await passt('Editor');
    await imMenue('Im Analysebrett öffnen');
    await bis(() => p.evaluate(() => location.hash.startsWith('#analysis')), 'Analyse öffnet nicht');
    await name('C60 Spanisch', 'Analyse');
    await passt('Analyse');
    await gehe(p, 'positions/new');
    await p.locator('.ename:visible').waitFor();
    await passt('Stellungen');
    await gehe(p, 'trainer/openings');
    // die Grundstellung hat keinen Namen: 1. e4 spielen, die nächste Aufgabe hat eine Linie
    await p.locator('.tr cg-board').waitFor();
    const b = await p.locator('.tr cg-board').boundingBox();
    for (const r of [6.5, 4.5]) await p.mouse.click(b.x + b.width * (4.5 / 8), b.y + (b.height * r) / 8);
    await p.waitForTimeout(400);
    if (await p.locator('.note3').count()) await p.locator('.note3').click();
    await p.locator('.tr .ename').waitFor();
    await passt('Trainer');
    return p;
  },
  async 'Generator: Regler reichen von Rand zu Rand'() {
    const p = await seite();
    await gehe(p, 'generator');
    await p.locator('summary', { hasText: 'Gewichte' }).click().catch(() => {});
    const x = await p.locator('input[type=range]').first().evaluate((e) => { const c = getComputedStyle(e); return [c.paddingLeft, c.borderLeftWidth]; });
    soll(x.join() === '0px,0px', 'Regler hat Rand: ' + x);
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/generator.png` });
    return p;
  },
  async 'Privates Fenster: Hinweis statt Fehler'() {
    const ctx = await browser.newContext({ ...PC, locale: 'de-DE', serviceWorkers: 'block' });
    await ctx.addInitScript(() => (StorageManager.prototype.getDirectory = () => Promise.reject(new DOMException('Security error when calling GetDirectory', 'SecurityError'))));
    await ctx.route((u) => u.origin !== new URL(url).origin && u.protocol.startsWith('http'), (r) => r.abort());
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000 * LANGSAM);
    p.fehler = [];
    p.on('pageerror', (e) => p.fehler.push(e.message));
    await p.goto(url);
    await p.getByRole('button', { name: 'Deutsch' }).click();
    await p.locator('.karte .unten .primary').click();
    const e = p.locator('.karte .einstieg');
    await bis(async () => /privaten Modus/.test(await e.innerText()), 'Hinweis fehlt');
    await e.getByLabel('Benutzername bei Lichess').fill('Test');
    soll(await e.getByRole('button', { name: 'Partien laden' }).isDisabled(), 'Laden trotzdem möglich');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/privat.png` });
    return p;
  },
  async 'Erster Start: Anmeldung bei Lichess und Chess.com in einem Schritt'() {
    const ctx = await browser.newContext({ ...PC, locale: 'de-DE', serviceWorkers: 'block' });
    const kopf = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    const gefragt = [];
    const zeit = Date.now() - 5 * 86400000;
    let ausfaelle = 0;
    const vormonat = new Date(zeit);
    vormonat.setUTCDate(0);
    const davor = `${vormonat.getUTCFullYear()}/${String(vormonat.getUTCMonth() + 1).padStart(2, '0')}`;
    const lichessPartie = (i) => JSON.stringify({ id: 'li' + i, variant: 'standard', speed: 'blitz', perf: 'blitz', rated: true, createdAt: zeit + i, lastMoveAt: zeit + i + 1, status: 'resign', winner: 'white', players: { white: { user: { name: 'Test', id: 'test' }, rating: 1500 }, black: { user: { name: 'x' + i, id: 'x' + i }, rating: 1500 } }, moves: 'e4 e5 Nf3 Nc6' });
    const ccPartie = (i) => ({ url: 'https://www.chess.com/game/live/' + i, rules: 'chess', time_class: 'blitz', time_control: '180', end_time: Math.round(zeit / 1000) + i, rated: true, uuid: 'cc' + i, white: { username: 'y' + i, rating: 1500, result: 'resigned' }, black: { username: 'TestCC', rating: 1500, result: 'win' }, pgn: '[Event "x"]\n[White "y"]\n[Black "TestCC"]\n[Result "0-1"]\n\n1. d4 d5 2. c4 e6 0-1' });
    await ctx.route((u) => u.origin !== new URL(url).origin && u.protocol.startsWith('http'), (r) => {
      const u = new URL(r.request().url());
      gefragt.push(u.hostname + u.pathname);
      const json = (body, status = 200) => r.fulfill({ status, json: body, headers: kopf });
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: kopf });
      if (u.pathname === '/oauth') return r.fulfill({ status: 302, headers: { location: `${u.searchParams.get('redirect_uri')}?code=c&state=${encodeURIComponent(u.searchParams.get('state'))}` } });
      if (u.pathname === '/api/token') return json({ access_token: 'tok' });
      if (u.pathname === '/api/account') return json({ id: 'test', username: 'Test' });
      if (u.pathname.startsWith('/api/games/user/')) return r.fulfill({ body: [1, 2, 3, 4].map(lichessPartie).join('\n') + '\n', headers: { ...kopf, 'content-type': 'application/x-ndjson' } });
      const d = new Date(zeit);
      const monat = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      if (/player\/falsch\//.test(u.pathname)) return json({}, 404);
      if (u.pathname.endsWith('/games/archives')) return json({ archives: [davor, monat].map((m) => 'https://api.chess.com/pub/player/testcc/games/' + m) });
      // ein Monat antwortet bei der Begrüßung nie, beim Partien-Check danach schon
      if (u.pathname.endsWith(davor)) return ++ausfaelle <= 4 ? json({}, 503) : json({ games: [] });
      if (u.hostname === 'api.chess.com') return json({ games: [1, 2, 3, 4].map(ccPartie) });
      return r.abort();
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000 * LANGSAM);
    p.fehler = [];
    p.on('pageerror', (e) => p.fehler.push(e.message));
    const bild = async (n) => process.env.BILDER && (await p.screenshot({ path: `${process.env.BILDER}/start-${n}.png` }));
    await p.goto(url);
    await p.getByRole('button', { name: 'Deutsch' }).click();
    await p.locator('.karte .unten .primary').click();
    const e = p.locator('.karte .einstieg');
    await e.getByLabel('Benutzername bei Chess.com').fill('falsch');
    await bild('1-formular');
    await e.getByRole('button', { name: 'Mit Lichess anmelden' }).click();
    await bis(async () => /Angemeldet als Test/.test(await e.innerText().catch(() => '')), 'nach der Anmeldung nicht zurück im Willkommen');
    soll((await e.getByLabel('Benutzername bei Chess.com').inputValue()) === 'falsch', 'Chess.com-Name vergessen');
    soll(!gefragt.some((x) => x.includes('/api/games/user')), 'lädt schon vor dem Knopf Partien');
    await bild('2-angemeldet');
    await e.getByRole('button', { name: 'Partien laden' }).click();
    await bis(async () => /„falsch“ gibt es auf Chess\.com nicht/.test(await e.innerText()), 'unbekannter Name wird nicht erklärt');
    soll(await p.locator('.karte .unten .link').last().isEnabled(), 'nach dem Fehler hängt der Ablauf');
    await e.getByLabel('Benutzername bei Chess.com').fill('TestCC');
    await e.getByRole('button', { name: 'Partien laden' }).click();
    await bis(async () => /letzten 8 Partien/.test(await e.innerText()) && /2 Stellungen mit Weiß, 2 mit Schwarz/.test(await e.innerText()), 'nicht beide Plattformen im Repertoire', 60000);
    const quellen = flach(await e.locator('.quellen').innerText());
    soll(/Lichess: 4 Partien aus den letzten 12 Monaten Chess\.com: 4 Partien/.test(quellen) && quellen.includes('Es fehlen Partien aus: ' + davor.replace('/', '-')), 'Herkunft: ' + quellen);
    // e4 und d5 kamen viermal vor, sind aber keine Fehler
    await bis(async () => /Kein wiederholter Fehler/.test(await e.innerText()), 'Stockfish-Suche endet nicht', 60000);
    soll(!/Mit Lichess anmelden/.test(await e.innerText()), 'bietet die Anmeldung noch einmal an');
    await bild('3-fertig');
    await p.evaluate(() => sessionStorage.setItem('lc-reiter', 'fazit'));
    await e.getByRole('link', { name: 'Abweichungen ansehen' }).click();
    await bis(async () => (await p.locator('.lc-tabs .akt').innerText()) === 'Partien', 'führt nicht zu den Partien');
    await bis(async () => !(await p.locator('.karte').count()), 'Willkommen bleibt offen');
    await bis(async () => (await profilDaten(p, 'standard')).partien.length === 8, 'Partien-Check läuft nicht im Hintergrund');
    await p.reload();
    await p.waitForTimeout(800);
    soll(!(await p.locator('.karte').count()), 'Willkommen kommt noch einmal');
    const d = await profilDaten(p, 'standard');
    soll(d.dateien.length === 2 && d.partien.length === 8, 'Daten: ' + JSON.stringify(d));
    return p;
  },
  async 'Auswertung › Überblick: durchgehend und nicht mehr Auffälliges, jede Zeile führt zur Ansicht'() {
    const tag = 86400000;
    // 400 Partien, zwei am Tag: immer 60 s Rückstand nach Zug 20; früher oft abgewichen (3.Lc4), in den neuesten 150 selten; der Gegner nie
    const zuege = (lc4) => `e4 e5 Nf3 Nc6 ${lc4 ? 'Bc4' : 'Bb5'} a6${' Ng1 Nf6 Nf3 Ng8'.repeat(9)}`;
    const partien = Object.fromEntries(Array.from({ length: 400 }, (_, i) => {
      const lc4 = i < 150 ? i % 25 === 0 : i % 5 < 3;
      const uhr = Array.from({ length: 40 }, (_, k) => (k % 2 ? 120 : 60) + ((i * 7 + k) % 11));
      return ['g' + i, { id: 'g' + i, link: 'x', zeit_ms: Date.now() - Math.floor(i / 2) * tag - (i % 2) * 3600e3, farbe: 'white', gegner: 'Gegner' + i, eigeneElo: 1500, gegnerElo: 1500, ergebnis: (i * 13) % 7 < 3 ? '1-0' : '0-1', tempo: 'Blitz', plattform: 'lichess', moves: zuege(lc4), evals: null, tc: '180+2', uhr, aufZeit: false }];
    }));
    for (const geraet of [PC, IPHONE]) {
      const p = await seite({ geraet, ls: { 'zeit-tempo': 'Rapid' }, kv: { 'lichess-name': 'Test', 'lc-autostart': false, 'lc-settings': { ohneStockfish: true }, games: { partien, letzte_partie_ms: Date.now() } } });
      await gehe(p, 'games/tab-overview');
      const u = p.locator('.ub');
      await bis(async () => /Fällt nicht mehr auf/.test(await u.innerText()), 'Veränderung fehlt', 30000);
      const text = flach(await u.innerText());
      soll(/Nach Zug 20 hast du weniger Zeit als dein Gegner Im Schnitt −1:00 min bei 3 min Grundzeit 400 Partien/.test(text), 'Uhr: ' + text);
      soll(/Du weichst öfter zuerst vom Repertoire ab als deine Gegner.* bis .*: In [56]\d % der Partien wichst du zuerst ab, in 0 % dein Gegner.*Seit .*: In \d+ % der Partien/.test(text), 'Abweichen: ' + text);
      soll((await u.locator('.liste svg').count()) === 2, 'Kurven fehlen');
      soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'Seite ist zu breit');
      if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/ueberblick-${geraet === PC ? 'pc' : 'handy'}.png`, fullPage: true });
      await u.locator('[data-id="Blitz|uhr"]').click();
      await bis(async () => (await p.evaluate(() => location.hash)) === '#games/tab-time' && (await p.locator('.zn .seg-ik .an').first().innerText()) === 'Blitz', 'führt nicht zu Zeit, Blitz');
      await gehe(p, 'games/tab-overview');
      await u.locator('[data-id="Blitz|treue"]').click();
      await p.locator('.partie').first().waitFor();
      soll((await p.evaluate(() => location.hash)).startsWith('#games/tab-list'), 'führt nicht zu den Partien');
      if (geraet === IPHONE) return p;
      soll(!p.fehler.length, p.fehler.join());
      await p.context().close();
    }
  },
  async 'Auswertung › Überblick: übergeordnete Eröffnung mit Untervariante, Brett beim Überfahren des Namens'() {
    const tag = 86400000;
    // Sizilianisch läuft schlecht, aber nur wegen des Alapin
    const partien = Object.fromEntries(Array.from({ length: 900 }, (_, i) => {
      const art = i % 2 ? 2 : i % 6 ? 1 : 0;
      const k = Math.floor(i / 6);
      const sieg = art ? (k * 7 + i) % 9 < 5 : k % 10 === 0;
      return ['g' + i, { id: 'g' + i, link: 'x', zeit_ms: Date.now() - Math.floor(i / 2) * tag - (i % 2) * 3600e3, farbe: 'white', gegner: 'Gegner' + i, eigeneElo: 1500, gegnerElo: 1500, ergebnis: sieg ? '1-0' : '0-1', tempo: 'Blitz', plattform: 'lichess', tc: '180+2', evals: null, opening: ['Sicilian Defense: Alapin Variation', `Sicilian Defense: ${i % 4 ? 'Old Sicilian' : 'Closed'}`, 'Italian Game'][art], moves: ['e4 c5 c3 d5', i % 4 ? 'e4 c5 Nf3 Nc6' : 'e4 c5 Nc3 Nc6', 'e4 e5 Nf3 Nc6 Bc4'][art] }];
    }));
    const netz = (u) => u.pathname.includes('/chess-openings/') && { text: 'eco\tname\tpgn\n' + (u.pathname.endsWith('b.tsv') ? 'B20\tSicilian Defense\t1. e4 c5\nB22\tSicilian Defense: Alapin Variation\t1. e4 c5 2. c3\n' : '') };
    const p = await seite({ netz, kv: { 'lichess-name': 'Test', 'lc-autostart': false, 'lc-settings': { ohneStockfish: true }, games: { partien, letzte_partie_ms: Date.now() } } });
    await gehe(p, 'games/tab-overview');
    const u = p.locator('.ub');
    const oben = u.locator('[data-id="Blitz|eroeffnung|white|Sicilian Defense"]');
    await oben.waitFor({ timeout: 30000 * LANGSAM });
    const text = flach(await oben.innerText());
    soll(/Sicilian Defense \(Weiß\) läuft schlecht für dich.*450 Partien.*Das liegt vor allem an Alapin Variation\. Ohne diese Partien: .* unauffällig \(300 Partien\)/.test(text), 'Text: ' + text);
    soll((await u.locator('li:has(> [data-id="Blitz|eroeffnung|white|Sicilian Defense"]) > .unter [data-id="Blitz|eroeffnung|white|Sicilian Defense: Alapin Variation"]').count()) === 1, 'Untervariante steht nicht darunter');
    const bauer = async (feld) => p.locator('.brett piece').evaluateAll((l, [x, y]) => l.some((s) => s.style.left === x * 12.5 + '%' && s.style.top === y * 12.5 + '%'), feld);
    await oben.locator('.name').hover();
    await p.locator('.brett').waitFor();
    // 1.e4 c5: e4, c5 besetzt, c3 leer
    soll((await bauer([4, 4])) && (await bauer([2, 3])) && !(await bauer([2, 5])), 'falsche Stellung');
    const r = await p.locator('.brett').boundingBox();
    soll(r.width === 208 && r.x >= 0 && r.y >= 0 && r.y + r.height <= 1000, 'Brett: ' + JSON.stringify(r));
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/eroeffnung-hover.png` });
    await p.mouse.move(2, 2);
    await bis(async () => !(await p.locator('.brett').count()), 'Brett bleibt stehen');
    await u.locator('[data-id="Blitz|eroeffnung|white|Sicilian Defense: Alapin Variation"] .name').hover();
    await p.locator('.brett').waitFor();
    soll(await bauer([2, 5]), 'Alapin ohne c3');
    return p;
  },
  async 'Auswertung › Zeit: Uhrzeiten kommen für alte Partien nach, Denkpausen erst nach dem Repertoire'() {
    const zeit = Date.now() - 5 * 86400000;
    const zuege = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5'.split(' ');
    // 4.La4: 40 s Pause nach dem Repertoire (3.Lb5); 2.Sf3: 60 s im Repertoire
    const uhr = [180, 180, 122, 178, 120, 176, 82, 174, 80, 172, 78, 170];
    const li = Array.from({ length: 6 }, (_, i) => ({ id: 'li' + i, status: i ? 'resign' : 'outoftime', winner: i ? 'white' : 'black', createdAt: zeit + i, lastMoveAt: zeit + i + 1, clock: { initial: 180, increment: 2 }, clocks: uhr.map((x) => x * 100) }));
    const cc = Array.from({ length: 6 }, (_, i) => ({ url: 'https://www.chess.com/game/live/' + i, white: { result: 'win' }, black: { result: 'resigned' }, pgn: '[Result "1-0"]\n\n' + zuege.map((z, k) => `${k % 2 ? (k >> 1) + 1 + '...' : (k >> 1) + 1 + '.'} ${z} {[%clk 0:0${Math.floor(uhr[k] / 60)}:${String(uhr[k] % 60).padStart(2, '0')}]}`).join(' ') + ' 1-0' }));
    const partie = (id, plattform, i) => ({ id, link: 'x', zeit_ms: zeit + i, farbe: 'white', gegner: 'Gegner' + i, ergebnis: id === 'li0' ? '0-1' : '1-0', tempo: 'Blitz', plattform, moves: zuege.join(' '), evals: id === 'li0' ? zuege.map(() => 500) : null, tc: '180+2' });
    const partien = Object.fromEntries([...li.map((g, i) => partie(g.id, 'lichess', i)), ...cc.map((_, i) => partie('cc-' + i, 'chesscom', i))].map((g) => [g.id, g]));
    const netz = (u) => {
      if (u.pathname === '/api/games/export/_ids' && u.searchParams.get('clocks') === 'true') return { text: li.map((g) => JSON.stringify(g)).join('\n') + '\n' };
      if (u.pathname.startsWith('/api/games/')) return { text: '\n' };
      if (u.pathname.endsWith('/games/archives')) return { archives: [] };
      if (u.hostname === 'api.chess.com') return { games: cc };
    };
    for (const geraet of [PC, IPHONE]) {
      const p = await seite({ geraet, netz, kv: { 'lichess-name': 'Test', 'chesscom-name': 'TestCC', 'lc-autostart': false, 'lc-settings': { ohneStockfish: true }, games: { partien, letzte_partie_ms: zeit + 9, letzte_cc_ms: zeit + 9 } } });
      await gehe(p, 'games/tab-time');
      const z = p.locator('.zn');
      await bis(async () => /Bei 12 Partien fehlen die Uhrzeiten/.test(await z.innerText()), 'Hinweis auf fehlende Uhrzeiten');
      await z.getByRole('button', { name: 'Jetzt laden' }).click();
      await bis(async () => /gegenüber dem Gegner nach Zug 6/.test(await z.innerText()), 'keine Uhrzeiten', 30000);
      const text = flach(await z.innerText());
      soll(text.startsWith('−1:32 min'), 'Leitzahl: ' + text.slice(0, 80));
      soll(!/fehlen die Uhrzeiten/.test(text), 'Hinweis bleibt stehen');
      soll(/1 Niederlagen auf Zeit/.test(text) && /1 von 1 Niederlagen auf Zeit/.test(text), 'Zeitniederlage fehlt: ' + text);
      soll((await z.locator('.liste').last().locator('li').count()) === 10 && /40 s 4\. La4/.test(text) && !/2\. Sf3/.test(text), 'Denkpausen: ' + text.slice(-500));
      soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'Seite ist zu breit');
      soll(/Bedenkzeit je Zug Im Repertoire 3\d,\d s Gegner \d,\d s Nach dem Repertoire/.test(text), 'Zeit im Repertoire: ' + text);
      await z.getByRole('button', { name: 'Im Repertoire', exact: true }).click();
      soll(/1:00 min 2\. Sf3/.test(flach(await z.innerText())), 'Denkpausen im Repertoire');
      await z.locator('.liste').last().locator('button').first().click();
      await bis(async () => (await p.evaluate(() => location.hash)) === '#analysis', 'öffnet die Stellung nicht');
      if (geraet === IPHONE) return p;
      soll(!p.fehler.length, p.fehler.join());
      await p.context().close();
    }
  },
  async 'Auswertung › Phasen: Fehler je Phase, Ausgleich der Niederlagen, Sprung zur Fehlerkarte'() {
    const zuege = 'Nf3 Nf6 Nc3 Nc6 e4 e5 Bb5 Bb4 d3 d6 Bg5 Bg4 Qd2 O-O Be3 a6 O-O h6 a3 Re8 h3 Be6'.split(' ');
    // 8.Le3 ist in den Niederlagen ein Fehler; analysiert sind 10 Siege und 30 Niederlagen, gespielt je 50
    const partien = Object.fromEntries(Array.from({ length: 100 }, (_, i) => {
      const sieg = i < 50;
      const ganz = sieg ? i < 10 : i < 80;
      return ['g' + i, { id: 'g' + i, link: 'x', zeit_ms: Date.UTC(2026, 10, 5) + i, farbe: 'white', gegner: 'Gegner' + i, ergebnis: sieg ? '1-0' : '0-1', tempo: 'Blitz', plattform: 'lichess', moves: zuege.join(' '), evals: ganz ? zuege.map((_, k) => (!sieg && k >= 14 ? -300 : 20)) : null, uhr: null }];
    }));
    for (const geraet of [PC, IPHONE]) {
      const p = await seite({ geraet, kv: { 'lichess-name': 'Test', 'lc-autostart': false, 'lc-settings': { ohneStockfish: true }, games: { partien, letzte_partie_ms: Date.now() } } });
      await gehe(p, 'games/tab-phases');
      const z = p.locator('.ph');
      await bis(async () => /je Partie/.test(await z.innerText()), 'Ansicht leer');
      const text = flach(await z.innerText());
      soll(/^100 % deiner Fehler passieren im Mittelspiel 0,5 Fehler je Partie 40 Partien 40 von 100 ausgewählten Partien\. Nicht dabei: 60 ohne vollständige Bewertung/.test(text), 'Kopf: ' + text.slice(0, 200));
      soll(/mehr Niederlagen als sonst \(75 % statt 50 %\)/.test(text), 'Hinweis zur Auswahl: ' + text);
      soll(/Mittelspiel ab etwa Zug 7 12,5 Gegner 0,0 mehr als deine Gegner/.test(text), 'Fehlerquote: ' + text);
      soll(/Nach Zug 10 Im Schnitt \d+ % Siege \d+ % Niederlagen \d+ %/.test(text), 'Verlauf: ' + text);
      soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'Seite ist zu breit');
      await z.getByRole('link', { name: 'Mittelspiel' }).click();
      await p.locator('#fehlerkarte').waitFor();
      soll((await p.evaluate(() => JSON.parse(localStorage.getItem('fk-filter')).phase)) === 'mittelspiel', 'Fehlerkarte ohne Phase');
      if (geraet === IPHONE) return p;
      soll(!p.fehler.length, p.fehler.join());
      await p.context().close();
    }
  },
  async 'Nachrechnen: prüft Partien ohne Analyse still im Hintergrund, anhalten und weitermachen'() {
    const partien = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ['g' + i, { id: 'g' + i, link: 'x', zeit_ms: Date.UTC(2026, 10, 5) + i, farbe: 'white', gegner: 'x', ergebnis: '0-1', tempo: 'Blitz', plattform: i % 2 ? 'chesscom' : 'lichess', moves: 'e4 e5 Qh5 Nc6 Qxe5+ Nxe5', mittel: 2, evals: null, uhr: null }]));
    const kv = { 'lichess-name': 'Test', 'lc-autostart': false, games: { partien, letzte_partie_ms: Date.now() } };
    const p = await seite({ kv, ls: { nachrechnen: '0' } });
    await gehe(p, 'games/tab-phases');
    const z = p.locator('.ph');
    await bis(async () => /40 Partien sind noch nicht bewertet/.test(await z.innerText()), 'Stand fehlt');
    await z.getByRole('button', { name: 'Nach und nach prüfen' }).click();
    soll(/Stockfish prüft nebenbei die übrigen 40 Partien/.test(await z.innerText()), 'läuft nicht an: ' + (await z.innerText()));
    // ruhige Zeile im Prozess-Fenster: klappt nicht auf, lässt sich anhalten
    const zeile = p.locator('.schwebend', { hasText: /Partien nebenbei prüfen: \d+ von 40 · noch etwa 1 min/ });
    await zeile.waitFor({ timeout: 40000 * LANGSAM });
    soll((await zeile.getAttribute('open')) === null, 'Fenster ist von selbst aufgegangen');
    await zeile.getByRole('button', { name: 'Anhalten' }).click();
    await zeile.waitFor({ state: 'detached' });
    await z.getByRole('button', { name: 'Nach und nach prüfen' }).click();
    let offen = 0;
    await bis(async () => {
      offen += await p.locator('.schwebend[open]').count();
      return /Fehler je Partie 40 Partien(?! 40 von)/.test(flach(await z.innerText()));
    }, 'nicht fertig geworden', 180000); // echte Rechenarbeit: allein schon rund 50 s, auf langsamen Rechnern mehr
    soll(!offen, 'Fenster ist von selbst aufgegangen');
    await bis(async () => !(await p.locator('.schwebend').count()), 'Zeile bleibt nach dem Ende stehen');
    soll(!/nebenbei|noch nicht bewertet/.test(await z.innerText()), 'Stand steht noch da');
    soll(/100 % deiner Fehler/.test(flach(await z.innerText())), 'Damenverlust nicht als Fehler erkannt: ' + flach(await z.innerText()).slice(0, 200));
    await p.waitForTimeout(500);
    await p.reload();
    await bis(async () => /Fehler je Partie 40 Partien(?! 40 von)/.test(flach(await z.innerText())), 'nach dem Neuladen weg');
    return p;
  },
  async 'Partien-Check: alter Bestand bekommt die fehlenden Partien seit dem Zeitraum'() {
    // wie bei Leon am 25.12.: von Chess.com nur die neuesten Partien da, die Monate davor nie geladen
    const tag = 86400000;
    const jetzt = Date.now();
    const li = Array.from({ length: 30 }, (_, i) => ({ id: 'li' + i, variant: 'standard', speed: 'blitz', perf: 'blitz', rated: true, createdAt: jetzt - (i + 1) * 6 * tag, lastMoveAt: jetzt - (i + 1) * 6 * tag + 1, status: 'resign', winner: 'white', players: { white: { user: { name: 'Test', id: 'test' }, rating: 1500 }, black: { user: { name: 'x', id: 'x' }, rating: 1500 } }, moves: 'e4 e5 Nf3 Nc6', analysis: [{ eval: 20 }] }));
    const cc = Array.from({ length: 30 }, (_, i) => ({ url: 'https://www.chess.com/game/live/' + i, rules: 'chess', time_class: 'blitz', end_time: Math.round((jetzt - (i + 1) * 6 * tag) / 1000), rated: true, white: { username: 'y', rating: 1500, result: 'resigned' }, black: { username: 'TestCC', rating: 1500, result: 'win' }, pgn: '[Event "x"]\n[Result "0-1"]\n\n1. d4 d5 2. c4 e6 0-1' }));
    const monat = (ms) => new Date(ms).toISOString().slice(0, 7).replace('-', '/');
    const gefragt = [];
    const netz = (u) => {
      if (u.pathname.startsWith('/api/games/user/')) {
        gefragt.push('li');
        const [ab, bis] = [+(u.searchParams.get('since') ?? 0), +(u.searchParams.get('until') ?? Infinity)];
        return { text: li.filter((g) => g.createdAt >= ab && g.createdAt <= bis).map((g) => JSON.stringify(g)).join('\n') + '\n' };
      }
      if (u.pathname.endsWith('/games/archives')) return { archives: [...new Set(cc.map((g) => monat(g.end_time * 1000)))].sort().map((m) => 'https://api.chess.com/pub/player/testcc/games/' + m) };
      if (u.hostname === 'api.chess.com') {
        gefragt.push('cc');
        return { games: cc.filter((g) => u.pathname.endsWith(monat(g.end_time * 1000))) };
      }
    };
    const partie = (id, plattform, zeit_ms) => ({ id, link: 'x', zeit_ms, farbe: 'white', gegner: 'x', ergebnis: '1-0', tempo: 'Blitz', plattform, moves: 'e4 e5', evals: null, tc: '180' });
    const alt = Object.fromEntries([...[2, 3, 9].map((i) => partie('li' + i, 'lichess', li[i].createdAt)), ...[2, 3].map((i) => partie('cc-' + i, 'chesscom', cc[i].end_time * 1000))].map((g) => [g.id, g]));
    const von = new Date(jetzt - 100 * tag).toISOString().slice(0, 7);
    const p = await seite({ netz, kv: { 'lichess-name': 'Test', 'chesscom-name': 'TestCC', 'lc-autostart': false, 'lc-settings': { von, ohneStockfish: true }, games: { partien: alt, letzte_partie_ms: li[2].createdAt, letzte_cc_ms: cc[2].end_time * 1000, aeltestes_ms: 1 } } });
    await gehe(p, 'games');
    const pruefen = () => p.locator('.pruefen:visible').first().click();
    await pruefen();
    const ab = new Date(von + '-01T00:00').getTime();
    const sollIds = [...li.filter((g) => g.createdAt >= ab).map((g) => g.id), ...cc.filter((g) => g.end_time * 1000 >= ab).map((_, i) => 'cc-' + i)].sort().join();
    await bis(async () => (await profilDaten(p, 'standard')).partien.sort().join() === sollIds, 'nicht alle Partien da', 30000);
    // der nächste Lauf fragt nur noch nach Neuem
    await bis(async () => p.locator('.pruefen:visible').first().isEnabled(), 'Lauf endet nicht');
    await p.waitForTimeout(500);
    gefragt.length = 0;
    await pruefen();
    await bis(() => gefragt.includes('cc'), 'zweiter Lauf fragt nicht');
    await p.waitForTimeout(1500);
    soll(gefragt.filter((x) => x === 'li').length === 1 && gefragt.filter((x) => x === 'cc').length <= 2, 'zweiter Lauf lädt zu viel: ' + gefragt);
    return p;
  },
  async 'Erstes Ergebnis: teuerster Zug ohne Repertoire'() {
    const { p, e } = await erstesErgebnis(PC);
    await bis(async () => /kostet dich am meisten/.test(await e.innerText()), 'kein Ergebnis', 90000);
    const text = flach(await e.innerText());
    soll(/Du spielst 5\.Sxf7, besser wäre 5\.Lxf7\+/.test(text) && /Das kam 12-mal vor, bei 12 Gelegenheiten/.test(text), 'falsche Stelle: ' + text);
    soll(/Italian Game 20 Partien/.test(text) && /Sicilian Defense 16 Partien/.test(text), 'Eröffnungen fehlen: ' + text);
    // Leon 30.12.: der teure Zug steht nicht im Start-Repertoire, und die Stellung gilt nicht als gelernt
    await bis(async () => /In deinem Start-Repertoire steht jetzt (5\.Lxf7\+ statt 5\.Sxf7|4\.\S+ statt 4\.Sxe5)/.test(await e.innerText()), 'Ersatz nicht genannt', 60000);
    const rep = () => datei(p, 'Mein Repertoire Weiß.pgn');
    // fällt schon 4.Sxe5 als Fehler auf, geht 5.Sxf7 mit
    soll(!/Nxf7/.test(await rep()), 'teurer Zug noch im Repertoire: ' + flach(await rep()));
    // aus den Partien galt sie als bekannt; mit dem neuen Zug ist sie fällig
    const karte5 = () => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('horsey-analytics'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('trainer'); q.onsuccess = () => ok(Object.entries(q.result?.karten ?? {}).find(([k]) => /^white\|r1b1kbnr\/pppp1ppp\/8\/4N1q1/.test(k))?.[1]); }; }));
    await bis(async () => { const k = await karte5(); return k && !k.intervall && !k.partie; }, 'Stellung gilt noch als gelernt', 30000);
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/ergebnis-ohne.png` });
    await e.getByRole('button', { name: 'Meine Züge behalten' }).click();
    await e.getByText('Deine Züge stehen wieder').waitFor();
    soll(/5\. Nxf7/.test(await rep()), 'Rückgängig wirkt nicht');
    await e.locator('.knoepfe .primary').click();
    await bis(async () => !(await p.locator('.karte').count()) && (await p.evaluate(() => location.hash)) === '#analysis', 'öffnet die Analyse nicht');
    await bis(async () => /Sxf7/.test(await p.locator('main').innerText()), 'Zug steht nicht in der Analyse');
    return p;
  },
  async 'Erstes Ergebnis: ein Gambit wird nicht von selbst ersetzt'() {
    const { p, e } = await erstesErgebnis(PC, undefined, { linien: [[20, true, 'e4 e5 f4 exf4 Nf3 d5 exd5 Nf6 Bc4 Nxd5 O-O Be7', 'white']] });
    await bis(async () => /bleibt 2\.f4 vorerst stehen/.test(await e.innerText()), 'Angebot fehlt', 90000);
    const rep = () => datei(p, 'Mein Repertoire Weiß.pgn');
    soll(/2\. f4/.test(await rep()), 'Gambit schon ersetzt');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/ergebnis-gambit.png` });
    await e.getByRole('button', { name: /^Durch 2\..* ersetzen$/ }).click();
    await bis(async () => /statt 2\.f4/.test(await e.innerText()), 'nicht ersetzt: ' + flach(await e.innerText()));
    soll(!/2\. f4/.test(await rep()), 'Zug steht noch im Repertoire');
    return p;
  },
  async 'Erstes Ergebnis: schwächste Eröffnung, Klick führt zur Tabelle'() {
    const { p, e } = await erstesErgebnis(PC, undefined, { linien: [
      [30, true, 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', 'white'],
      [20, false, 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'white'],
    ] });
    await bis(async () => /Deine schwächste Eröffnung: Sicilian Defense/.test(await e.innerText()), 'schwächste Eröffnung fehlt', 90000);
    soll(/Mit Schwarz holst du dort 0 % der Punkte aus 20 Partien. Über alle Partien sind es 60 %/.test(flach(await e.innerText())), 'Zahlen falsch: ' + flach(await e.innerText()));
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/ergebnis-schwach.png` });
    await e.locator('.listen a', { hasText: 'Sicilian' }).click();
    await p.locator('tr.gesucht').waitFor({ timeout: 30000 * LANGSAM });
    soll((await p.locator('.lc-tabs .akt').innerText()) === 'Stellungen', 'falscher Reiter');
    await p.waitForTimeout(500);
    soll(/Sicilian Defense/.test(await p.locator('tr.gesucht').first().innerText()), 'falsche Zeile');
    const y = await p.locator('tr.gesucht').first().boundingBox();
    soll(y.y > 0 && y.y < 690, 'Tabelle nicht im Bild: ' + y.y);
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/ergebnis-tabelle.png` });
    return p;
  },
  async 'Erstes Ergebnis am Handy: Abweichungen vom eigenen Repertoire'() {
    const eigenes = '[Event "Weiß"]\n[Orientation "white"]\n\n1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxd4 *\n';
    const { p, e } = await erstesErgebnis(IPHONE, eigenes);
    // 12 der 28 Partien mit Weiß; die mit Schwarz zählen ohne schwarzes Repertoire nicht
    await bis(async () => /letzten 28 Partien mit Weiß[\s\S]*43 %\s*deiner Partien: Du verlässt/.test(await e.innerText()), 'Anteil falsch: ' + flach(await e.innerText()), 30000);
    const text = flach(await e.innerText());
    soll(/Du spielst 4\.Sxe5, dein Repertoire sagt 4\.Sxd4/.test(text), 'falsche Stelle: ' + text);
    soll(/Zügen mit Schwarz ist auch/.test(text) && !/Zügen mit Weiß/.test(text), 'zweites Repertoire für Weiß angelegt');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/ergebnis-mit-handy.png` });
    await bis(async () => (await profilDaten(p, 'standard')).dateien.length === 2, 'Dateien: ' + (await profilDaten(p, 'standard')).dateien);
    return p;
  },
  async 'Trainer: „sofort weiter“ ohne Aufblitzen von Rahmen und „Richtig“'() {
    const p = await seite({ kv: { 'trainer-settings': { autoWeiter: 0.01, oneClick: true, vorspielen: 'aus', rating: false }, 'lc-autostart': false } });
    await gehe(p, 'trainer/openings');
    const brett = p.locator('main .brett cg-board').first();
    await brett.waitFor();
    await p.evaluate(() => {
      window.rahmen = new Set();
      window.richtig = false;
      const main = document.querySelector('main');
      new MutationObserver(() => {
        window.rahmen.add(document.querySelector('main .brett').style.getPropertyValue('--rahmen'));
        if (main.querySelector('.ok')) window.richtig = true;
      }).observe(main, { attributes: true, childList: true, subtree: true });
    });
    const klick = async (feld) => {
      const b = await brett.boundingBox();
      await p.mouse.click(b.x + ((feld.charCodeAt(0) - 97 + 0.5) * b.width) / 8, b.y + ((8 - +feld[1] + 0.5) * b.height) / 8);
    };
    const neu = async () => +(/noch (\d+) heute/.exec(flach(await p.locator('main').innerText()))?.[1] ?? -1);
    const n = await neu();
    await klick('e4');
    await bis(async () => (await neu()) === n - 1, 'geht nach richtigem Zug nicht weiter');
    const x = await p.evaluate(() => ({ rahmen: [...window.rahmen], richtig: window.richtig }));
    soll(x.rahmen.every((f) => f === 'transparent') && !x.richtig, 'blitzt auf: ' + JSON.stringify(x));
    // falscher Zug: roter Rahmen bleibt
    await klick('a3');
    await bis(async () => (await p.evaluate(() => [...window.rahmen])).includes('#c62828'), 'roter Rahmen fehlt');
    return p;
  },
  async 'Hilfe auf dem Handy: Thema springt zum Text'() {
    const p = await seite({ geraet: IPHONE, kv: { 'lc-autostart': false } });
    await gehe(p, 'help');
    const oben = () => p.locator('.teile').evaluate((e) => Math.round(e.getBoundingClientRect().top));
    soll((await oben()) > 600, 'Verzeichnis steht nicht oben');
    const thema = p.locator('.inhalt a', { hasText: 'Blunder' }).first();
    for (const mal of ['erster', 'zweiter']) {
      await thema.click();
      await bis(async () => (await oben()) >= 0 && (await oben()) < 80, `${mal} Klick springt nicht zum Text`);
      if (process.env.BILDER && mal === 'erster') await p.screenshot({ path: process.env.BILDER + '/hilfe-handy.png' });
      await p.locator('.hoch').click();
      await bis(async () => (await oben()) > 600, 'zurück zur Übersicht geht nicht');
    }
    await p.locator('.blaettern a').last().click();
    await bis(async () => (await oben()) >= 0 && (await oben()) < 80, 'Blättern springt nicht zum Text');
    return p;
  },
  async 'Drive: PC nennt, was vom Handy kam, auch wenn dort nur gescrollt wurde'() {
    const drive = new DriveAttrappe();
    const partie = JSON.stringify({ id: 'neu1', variant: 'standard', speed: 'blitz', perf: 'blitz', rated: true, createdAt: Date.now() - 3600e3, lastMoveAt: Date.now() - 3500e3, status: 'resign', winner: 'white', players: { white: { user: { name: 'Test', id: 'test' }, rating: 1500 }, black: { user: { name: 'x', id: 'x' }, rating: 1500 } }, moves: 'e4 e5 Nf3 Nc6', analysis: [{ eval: 20 }, { eval: 20 }, { eval: 20 }, { eval: 20 }] });
    const netz = (u) => (u.pathname.startsWith('/api/games/user/') ? { text: partie + '\n' } : null);
    const pc = await seite({ drive, ls: DRIVE_LS, kv: { ...lernDaten('a'), 'lichess-name': 'Test' } });
    await bis(() => drive.dateien.some((d) => d.inhalt), 'kein erster Abgleich');
    // Handy: Partien-Check beim Start ist an (Standard); er lädt eine neue Partie, geklickt wird nichts
    const { 'lc-autostart': _, ...kv } = lernDaten('a');
    const h = await seite({ geraet: IPHONE, drive, netz, ls: DRIVE_LS, kv: { ...kv, 'lichess-name': 'Test', 'lc-autostart': true, 'trainer-settings': { fromGames: false } } }); // sonst zählt die Partie auch im Trainer
    await bis(async () => (await profilDaten(h, 'standard')).partien.includes('neu1'), 'Handy lädt die Partie nicht', 30000);
    await h.mouse.wheel(0, 600);
    await h.waitForTimeout(1500);
    const n = drive.hochgeladen;
    await h.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await bis(() => drive.hochgeladen > n, 'Handy lädt nicht hoch');
    await gleicheAb(pc, drive);
    const text = flach(await pc.locator('.sync-meldung').innerText());
    if (process.env.BILDER) await pc.screenshot({ path: process.env.BILDER + '/drive-meldung.png' });
    if (process.env.LAUT) console.log('MELDUNG', text);
    soll(/1 Partie\b/.test(text) && !/Trainer|Repertoire-Datei/.test(text), 'Meldung: ' + text);
    await h.context().close();
    return pc;
  },
  async 'Drive: der eigene Stand gilt nicht als Daten vom anderen Gerät'() {
    const drive = new DriveAttrappe();
    const p = await seite({ drive, ls: DRIVE_LS, kv: { ...lernDaten('a'), 'generator-lauf': { zeit: 1, eigene: 3 }, probe: 1 } });
    await bis(() => drive.dateien.some((d) => d.inhalt), 'kein erster Abgleich');
    await p.waitForTimeout(500);
    // am selben Gerät gelöscht (wie der gemerkte Lauf, wenn der Generator fertig ist)
    await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('horsey-analytics'); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').delete('probe'); tx.objectStore('kv').delete('generator-lauf'); tx.oncomplete = () => (r.result.close(), ok()); }; }));
    await gleicheAb(p, drive);
    soll(!(await p.locator('.sync-meldung').count()), 'Meldung: ' + (await p.locator('.sync-meldung').allInnerTexts()));
    return p;
  },
  async 'Drive: Zeiten des Trainingsplans kommen ohne Meldung an, eigenes Paket nach Abbruch nicht'() {
    const drive = new DriveAttrappe();
    const d = new Date();
    const heute = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const plan = { trainingsplan: { an: true, uebertragen: false, buecher: [], seit: heute, zeit: 1, aufgaben: [{ id: 't', art: 'taktik', titel: 'Taktik üben', ziel: 30, zeitraum: 'tag', tage: [] }] } };
    const pc = await seite({ drive, ls: DRIVE_LS, kv: { ...lernDaten('a'), ...plan, probe: 1 } });
    await bis(() => drive.dateien.some((x) => x.inhalt), 'kein erster Abgleich');
    const h = await seite({ geraet: IPHONE, drive, ls: DRIVE_LS, kv: { ...lernDaten('a'), ...plan, probe: 1, 'plan-log': { [heute]: { '@taktik': { sek: 720 } } } } });
    await gleicheAb(h, drive);
    await h.context().close();
    await gleicheAb(pc, drive);
    soll(!(await pc.locator('.sync-meldung').count()), 'Meldung trotz bloßer Übungszeit');
    await gehe(pc, 'start');
    await pc.locator('[data-zeile=trainer] .kz').click();
    await bis(async () => /12/.test(await pc.locator('.ph li', { hasText: 'Taktik üben' }).innerText()), 'Zeit vom Handy fehlt ohne Neuladen');
    await gehe(pc, 'log');
    soll(/vom Gerät „Handy“.*Trainingsplan/.test(await pc.locator('main').innerText()), 'Protokoll nennt die Herkunft nicht');
    // Hochladen kommt in Drive an, die Antwort geht verloren (App geschlossen); danach etwas gelöscht
    const antworten = drive.antworten.bind(drive);
    drive.antworten = async (r) => {
      if (!r.request().url().includes('/upload/')) return antworten(r);
      drive.dateien[0].inhalt = r.request().postDataBuffer();
      drive.hochgeladen++;
      return r.abort();
    };
    await gleicheAb(pc, drive);
    drive.antworten = antworten;
    await pc.evaluate(() => new Promise((ok) => { const r = indexedDB.open('horsey-analytics'); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').delete('probe'); tx.oncomplete = () => (r.result.close(), ok()); }; }));
    await gleicheAb(pc, drive);
    soll(!(await pc.locator('.sync-meldung').count()), 'liest das eigene Paket als fremdes');
    return pc;
  },
  async 'Trainingsplan: Häkchen lässt sich entfernen, auch wenn das Handy es noch hat'() {
    const drive = new DriveAttrappe();
    const d = new Date();
    const heute = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const aufgabe = (id, mehr) => ({ id, ziel: 30, zeitraum: 'tag', tage: [], ...mehr });
    const aufgaben = [aufgabe('t', { art: 'taktik', titel: 'Taktik üben' }), aufgabe('f', { art: 'frei', haken: true, titel: 'Lesen' })];
    // beide Häkchen stammen von vor der Umstellung und liegen auf beiden Geräten
    const kv = { ...lernDaten('a'), trainingsplan: { an: true, uebertragen: false, buecher: [], seit: heute, zeit: 1, aufgaben }, 'plan-log': { [heute]: { t: { fertig: true }, f: { fertig: true } } } };
    const p = await seite({ drive, ls: { ...DRIVE_LS, 'start-zeilen': 'trainer' }, kv });
    const haken = (n) => p.locator('.ph li', { hasText: n }).locator('input[type=checkbox]');
    const stand = async (soll_, wann) => {
      for (const n of ['Taktik üben', 'Lesen']) await bis(async () => (await haken(n).isChecked()) === soll_, `${n} ${wann}`, 5000);
    };
    await stand(true, 'nicht abgehakt');
    for (const n of ['Taktik üben', 'Lesen']) await haken(n).click();
    await p.waitForTimeout(500);
    await stand(false, 'springt zurück');
    const vorher = drive.hochgeladen;
    const h = await seite({ geraet: IPHONE, drive, ls: DRIVE_LS, kv });
    await bis(() => drive.hochgeladen > vorher, 'Handy lädt nicht hoch');
    await h.context().close();
    await gleicheAb(p, drive);
    await stand(false, 'kommt vom Handy zurück');
    await haken('Lesen').click();
    await p.waitForTimeout(500);
    await p.reload();
    await bis(() => haken('Lesen').isChecked(), 'neues Häkchen geht verloren');
    return p;
  },
  async 'Partien-Check: Taktik und Blunder nur nach neuen Partien, Prozess-Fenster neben der Drive-Meldung'() {
    const drive = new DriveAttrappe();
    const zeit = Date.now() - 3600e3;
    const spiel = (id, ab) => ({ id, variant: 'standard', speed: 'blitz', perf: 'blitz', rated: true, createdAt: ab, lastMoveAt: ab + 1e5, status: 'resign', winner: 'white', players: { white: { user: { name: 'Test', id: 'test' }, rating: 1500 }, black: { user: { name: 'x', id: 'x' }, rating: 1500 } }, moves: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', clock: { initial: 300, increment: 0, totalTime: 300 } });
    let neu = [];
    const netz = (u) => (u.pathname.startsWith('/api/games/user/') ? { text: neu.map((g) => JSON.stringify(g) + '\n').join('') } : null);
    const alt = { id: 'alt', zeit_ms: zeit - 864e5, farbe: 'white', gegner: 'y', ergebnis: '0-1', tempo: 'Blitz', plattform: 'lichess', tc: '300+0', uhr: null, evals: null, evals_lokal: { 6: 20, 8: 20, 10: 0, 14: -900 }, moves: spiel('', 0).moves };
    const p = await seite({ drive, netz, ls: DRIVE_LS, kv: { 'lichess-name': 'Test', 'lc-autostart': true, games: { partien: { alt }, letzte_partie_ms: alt.zeit_ms, letzte_cc_ms: 0 } } });
    const protokoll = async () => {
      await gehe(p, 'log');
      return p.locator('main').innerText();
    };
    await bis(async () => /✓ Partien prüfen/.test(await protokoll()), 'kein Check beim Start', 30000);
    await gehe(p, 'games');
    const knopf = p.locator('.pruefen:visible').first();
    await bis(() => knopf.isEnabled(), 'Lauf endet nicht', 60000);
    await knopf.click();
    await bis(async () => (await protokoll()).split('✓ Partien prüfen').length === 3, 'zweiter Check fehlt', 30000);
    await p.waitForTimeout(3000);
    soll(!/▶ (Taktik|Blunder)/.test(await protokoll()), 'rechnet ohne neue Partie: ' + (await protokoll()));
    // eine neue Partie, beim Start geladen: jetzt läuft der Nachlauf, samt der liegen gebliebenen Partie
    neu = [spiel('neu1', zeit)];
    await p.reload();
    await bis(async () => /▶ Taktik-Aufgaben suchen/.test(await protokoll()), 'kein Nachlauf nach neuer Partie', 60000);
    await bis(async () => /✓ Taktik-Aufgaben suchen: Partie 2\/2/.test(await protokoll()), 'Taktik endet nicht', 60000);
    // Daten vom Handy, während etwas läuft: beide Fenster sichtbar
    const h = await seite({ geraet: IPHONE, drive, ls: DRIVE_LS, kv: lernDaten('handy') });
    // auf das Hochladen des Handys selbst warten: Der PC lädt nebenher auch hoch, je nach Tempo verschieden oft
    await gleicheAb(h, drive);
    await h.context().close();
    await gleicheAb(p, drive);
    await p.locator('.sync-meldung').waitFor();
    await gehe(p, 'games');
    await knopf.click();
    await p.locator('.schwebend').waitFor();
    // Das Prozess-Fenster wächst mit jeder Zeile, die Meldung rückt einen Moment später nach: Es zählt der ruhige Stand.
    // Beide in einem Zug messen, sonst liegt zwischen den Messungen schon die nächste Zeile
    let maße;
    const frei = async () => {
      maße = await p.evaluate(() => ['.sync-meldung', '.schwebend'].map((x) => document.querySelector(x)?.getBoundingClientRect().toJSON()));
      const [a, b] = maße;
      return !!a && !!b && a.bottom <= b.top && b.bottom <= 690;
    };
    await bis(frei, 'Meldung verdeckt das Prozess-Fenster', 5000).catch((e) => soll(false, e.message + ': ' + JSON.stringify(maße)));
    if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/ecke.png' });
    return p;
  },
  async 'Neue Fassung lädt erst neu, wenn der Generator fertig ist'() {
    // eigener Server vor der Vorschau, der auf Wunsch eine neue Fassung des Service Workers ausliefert
    let fassung = '';
    const vor = createServer(async (q, a) => {
      const r = await fetch(new URL(q.url, url));
      const kopf = Object.fromEntries([...r.headers].filter(([k]) => !/^(content-encoding|content-length|transfer-encoding|connection)$/.test(k)));
      let b = Buffer.from(await r.arrayBuffer());
      if (q.url.startsWith('/sw.js')) b = Buffer.concat([b, Buffer.from(fassung)]);
      a.writeHead(r.status, kopf).end(b);
    });
    await new Promise((ok) => vor.listen(0, ok));
    const p = await seite({ sw: true, basis: `http://localhost:${vor.address().port}/`, kv: generator({ anzahl: 500 }) });
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => 1));
    await p.reload(); // ab jetzt läuft die Seite über den Service Worker
    await bis(() => p.evaluate(() => !!navigator.serviceWorker.controller), 'Service Worker übernimmt nicht');
    await p.evaluate(() => (window.marke = 1));
    await gehe(p, 'generator');
    await p.getByRole('button', { name: 'Erzeugen', exact: true }).click();
    await p.getByText(/[3-9]\d* eigene/).first().waitFor({ timeout: 60000 * LANGSAM });
    fassung = '\n// neu';
    await p.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update()).then(() => 1));
    await bis(() => p.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.waiting)), 'neue Fassung kommt nicht an');
    await p.evaluate(() => Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }));
    await p.waitForTimeout(5000);
    soll(await p.evaluate(() => window.marke === 1), 'lädt mitten im Lauf neu');
    await p.getByRole('button', { name: 'Beenden und verwenden' }).click();
    await bis(() => p.evaluate(() => window.marke === undefined).catch(() => false), 'lädt nach dem Lauf nicht neu', 20000);
    await p.locator('.erg pre').waitFor(); // Ergebnis ist noch da
    vor.close();
    return p;
  },
  async 'Datenschutz nennt die Google-Funktion und die Statistik'() {
    const p = await seite();
    await p.goto(url + 'privacy.html');
    const text = await p.evaluate(() => document.body.textContent);
    soll(/Cloudflare/.test(text) && /Web Analytics/.test(text) && /Google Drive/.test(text), 'Angaben fehlen');
    return p;
  },
  'Buch: Stellung aus blassem Diagramm ohne Rahmen erkennen': async () => {
    const css = readFileSync(new URL('../public/pieces/merida.css', import.meta.url), 'utf8');
    const rolle = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
    const diagramm = ({ fen, unten = 'w', kopf = '&nbsp;', text = '&nbsp;' }) => {
      const f = fen.replace(/\//g, '').replace(/\d/g, (d) => '.'.repeat(+d));
      const ziffern = Array.from({ length: 8 }, (_, i) => `<u>${unten === 'w' ? 8 - i : i + 1}</u>`).join('');
      return `<div class="d"><p>${kopf}</p><div class="z">${ziffern}</div><div class="b cg-wrap">${(unten === 'w' ? [...f] : [...f].reverse()).map((x, i) => `<i style="background:${(i + (i >> 3)) % 2 ? '#dcdcdc' : '#fff'}">${x === '.' ? '' : `<piece class="${rolle[x.toLowerCase()]} ${x < 'a' ? 'white' : 'black'}"></piece>`}</i>`).join('')}</div><p>${text}</p></div>`;
    };
    // sofort = steht ohne Nachfrage neben dem Buch
    const faelle = [
      { fen: 'r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N2N2/PP2BPPP/R1BQ1RK1', text: 'Schwarz am Zug', zug: 'b', sofort: true },
      { fen: '8/5pk1/6p1/1R5p/1p3P1P/6P1/r5K1/8', zug: 'w', sofort: true }, // steht im Schach
      { fen: '8/5pk1/6p1/1R5p/1p3P1P/6P1/r7/6K1', zug: 'w', sofort: false },
      { fen: 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R', unten: 'b', kopf: '12. <svg width="14" height="14"><circle cx="7" cy="7" r="6"/></svg>', zug: 'b', rochade: 'KQkq', sofort: true },
      { fen: 'rnbqkb1r/pp1ppppp/5n2/2p5/2PP4/8/PP2PPPP/RNBQKBNR', kopf: '1.d4 Nf6 2.c4 c5', text: '3.d5', zug: 'w', rochade: 'KQkq', sofort: true },
    ];
    const q = await browser.newPage({ viewport: { width: 816, height: 1056 } });
    await q.setContent(`<style>${css} .d{float:left;margin:20px 60px;width:220px} .d p{margin:6px 0;font-size:14px} .z{float:left;width:16px;font:11px sans-serif} .z u{display:block;height:25px;line-height:25px;text-decoration:none} .b{width:200px;height:200px;display:grid;grid-template-columns:repeat(8,25px)} i{height:25px} piece{display:block;width:25px;height:25px;background-size:cover}</style><p>${'Weiß am Zug gewinnt. '.repeat(20)}</p>${faelle.map(diagramm).join('')}`);
    const orte = await q.evaluate(() => [...document.querySelectorAll('.b')].map((b) => b.getBoundingClientRect().toJSON()));
    const buffer = await q.pdf({ printBackground: true, width: '816px', height: '1056px' });
    await q.close();
    const p = await seite();
    await gehe(p, 'trainer/books');
    await p.locator('.liste input[type=file]').setInputFiles({ name: 'Heft.pdf', mimeType: 'application/pdf', buffer });
    const blatt = p.locator('.blatt canvas');
    await blatt.waitFor();
    // die Seite ist wieder ganz breit, sobald die Spalte daneben zu ist
    for (const [i, o] of orte.entries()) {
      await bis(async () => ((await blatt.boundingBox())?.width ?? 0) > 800 && !(await p.locator('.zeichnet').count()), 'Seite nicht gezeichnet');
      const f = (await blatt.boundingBox()).width / 816;
      await p.locator('.seite').first().evaluate((e, y) => (e.scrollTop = y), o.y * f - 100);
      const r = await blatt.boundingBox();
      await p.mouse.dblclick(r.x + (o.x + 30) * f, r.y + (o.y + 170) * f);
      const { fen: soll1, zug, rochade = '-', sofort, unten = 'w' } = faelle[i];
      const aufbau = p.getByRole('button', { name: 'Stellung aufbauen' });
      if (sofort) {
        await aufbau.waitFor();
        soll((await p.locator('.neben .cg-wrap').getAttribute('class')).includes(unten === 'w' ? 'orientation-white' : 'orientation-black'), `Diagramm ${i + 1} falsch herum`);
        if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/buch-sofort-${i}.png` });
        await aufbau.click();
      }
      await p.locator('.neben .dlg').waitFor();
      soll((await p.locator('.neben .hinweis', { hasText: 'Wer am Zug ist' }).count()) === (sofort ? 0 : 1), `Diagramm ${i + 1}: Hinweis auf das Zugrecht falsch`);
      const fen = await p.locator('.neben .fen').inputValue();
      if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/buch-erkannt-${i}.png` });
      soll(fen === `${soll1} ${zug} ${rochade} - 0 1`, `Diagramm ${i + 1} falsch erkannt: ${fen}`);
      await p.keyboard.press('Escape');
      await p.locator('.neben .dlg').waitFor({ state: 'detached' });
      if (sofort) await p.locator('.neben').getByRole('button', { name: /^Brett schließen/ }).click();
    }
    return p;
  },
  'Buch: Diagramm daneben analysieren': async () => {
    // Buchseite mit einem Diagramm selbst drucken
    const q = await browser.newPage();
    const felder = Array.from({ length: 64 }, (_, i) => `<i style="background:${(i + (i >> 3)) % 2 ? '#bbb' : '#fff'}"></i>`).join('');
    await q.setContent(`<style>.b{width:240px;height:240px;border:2px solid #000;display:grid;grid-template-columns:repeat(8,1fr);margin:120px auto}</style><p>Diagramm 1</p><div class="b">${felder}</div><div style="break-before:page">Seite 2</div>`);
    const buffer = await q.pdf({ printBackground: true });
    await q.close();
    const p = await seite();
    await gehe(p, 'trainer/books');
    await p.locator('.liste input[type=file]').setInputFiles({ name: 'Buch.pdf', mimeType: 'application/pdf', buffer });
    const blatt = p.locator('.blatt canvas');
    await blatt.waitFor();
    await bis(async () => ((await blatt.boundingBox())?.width ?? 0) > 500 && !(await p.locator('.zeichnet').count()), 'Seite nicht gezeichnet');
    const klick = async () => {
      await bis(async () => !(await p.locator('.zeichnet').count()), 'Seite nicht gezeichnet');
      const b = await blatt.boundingBox();
      await p.mouse.dblclick(b.x + b.width / 2, b.y + (b.width / 816) * 300);
    };
    const diagramm = async () => {
      await klick();
      await p.locator('.neben .dlg').waitFor();
      await p.locator('.neben .fen').fill('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
      await p.locator('.neben .fen').press('Enter');
    };
    await diagramm();
    await p.waitForTimeout(300);
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/buch-pruefen.png` });
    const m = await p.evaluate(() => {
      const d = document.querySelector('.neben .dlg');
      return { rollt: d.scrollHeight - d.clientHeight, links: d.getBoundingClientRect().left, seite: document.querySelector('.rahmen').getBoundingClientRect().right, brett: document.querySelector('.neben cg-board').getBoundingClientRect().width };
    });
    soll(m.rollt <= 1, `Prüfen-Fenster scrollt um ${m.rollt} px`);
    soll(m.links > m.seite, 'Prüfen-Fenster verdeckt das Diagramm');
    soll(m.brett > 200, `Brett nur ${m.brett} px breit`);
    await p.getByRole('button', { name: 'Neben dem Buch öffnen' }).click();
    const zug = async (z) => {
      await p.locator('.bb .brett-tasten').fill(z);
      await p.waitForTimeout(100);
    };
    const zuege = async () => flach(await p.locator('.bb .zuege').innerText()).trim();
    await zug('e2e4');
    await p.locator('.bb .brett-tasten').blur();
    await p.keyboard.press('ArrowLeft');
    await zug('e2e3');
    await zug('e8e7');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/buch-brett.png` });
    const erwartet = '1.e4 1.e3 Ke7';
    soll((await zuege()) === erwartet, 'Variante fehlt: ' + (await zuege()));
    await p.locator('.bb .brett-tasten').blur();
    const nr = p.locator('.kopf input[type=number]');
    await p.keyboard.press('ArrowLeft');
    soll((await nr.inputValue()) === '1', '← blättert trotz offenem Brett');
    await p.keyboard.press('PageDown');
    soll((await nr.inputValue()) === '2', 'Bild↓ blättert nicht');
    await p.keyboard.press('PageUp');
    // Klick ins Buch: ← → blättern, das Brett bleibt stehen; Klick aufs Brett: wieder Züge
    const aktiv = () => p.locator('.bb .z.akt').innerText();
    const vorher = await aktiv();
    await p.locator('.bb .brett-tasten').focus();
    await blatt.click({ position: { x: 30, y: 200 } });
    await p.keyboard.press('ArrowRight');
    soll((await nr.inputValue()) === '2' && (await aktiv()) === vorher, '→ blättert nach Klick ins Buch nicht');
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/buch-tasten.png` });
    await p.keyboard.press('ArrowLeft');
    await p.locator('.bb .reihe').last().click({ position: { x: 200, y: 10 } });
    await p.keyboard.press('ArrowRight');
    soll((await nr.inputValue()) === '1' && (await aktiv()) !== vorher, '→ geht nach Klick aufs Brett nicht durch die Züge');
    // schließen und dasselbe Diagramm wieder öffnen: die Züge sind noch da
    await p.locator('.bb').getByRole('button', { name: /^Brett schließen/ }).click();
    // und die App fragt nicht noch einmal, die geprüfte Stellung ist gemerkt
    await p.locator('.dia').waitFor();
    await klick();
    await p.locator('.bb').waitFor();
    soll((await zuege()) === erwartet, 'Züge nicht gespeichert: ' + (await zuege()));
    await p.locator('.am-knopf').click();
    await p.locator('.am-inhalt .am-p', { hasText: 'Im Analysebrett öffnen' }).click();
    await bis(async () => /e4/.test(await p.locator('.an .baum').innerText().catch(() => '')) && /e3/.test(await p.locator('.an .baum').innerText()), 'Züge nicht in der Analyse');
    return p;
  },
};

/** Buchseiten zum Testen: Partie mit Variante, Diagramm mit Zügen, Fortsetzung auf Seite 2 */
async function testbuch() {
  const css = readFileSync(new URL('../public/pieces/merida.css', import.meta.url), 'utf8');
  const rolle = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const brett = (fen) =>
    `<div class="b cg-wrap">${[...fen.replace(/\//g, '').replace(/\d/g, (d) => '.'.repeat(+d))].map((x, i) => `<i style="background:${(i + (i >> 3)) % 2 ? '#ccc' : '#fff'}">${x === '.' ? '' : `<piece class="${rolle[x.toLowerCase()]} ${x < 'a' ? 'white' : 'black'}"></piece>`}</i>`).join('')}</div>`;
  const q = await browser.newPage({ viewport: { width: 816, height: 1056 } });
  await q.setContent(`<style>${css} body{margin:60px;font:15px/1.5 serif} .b{width:240px;height:240px;border:1px solid #000;display:grid;grid-template-columns:repeat(8,30px);margin:20px 0} i{height:30px} piece{display:block;width:30px;height:30px;background-size:cover}</style>
    <h2>Spanish Game</h2><p><b>1.e4 e5 2.Nf3 Nc6 3.Bb5 a6</b></p><p>Black may also play 3...Nf6 4.0-0 Nxe4 at once.</p><p><b>4.Ba4 Nf6 5.0-0 Be7</b></p>
    <p>White to move</p>${brett('6k1/5ppp/8/8/8/8/r4PPP/1R4K1')}<p>1.Rb8# ends the game.</p>
    <p style="break-before:page"><b>6.Re1 b5 7.Bb3 d6</b></p>`);
  const buffer = await q.pdf({ printBackground: true, width: '816px', height: '1056px' });
  await q.close();
  return { name: 'Testbuch.pdf', mimeType: 'application/pdf', buffer };
}
const buchBrett = (p) => p.locator('.bb .z.akt').innerText().then((x) => flach(x).trim(), () => '');

ABLAEUFE['Buch: Züge und Diagramme antippen, eigene Züge bleiben, PGN'] = async () => {
  const buch = await testbuch();
  const p = await seite();
  await gehe(p, 'trainer/books');
  await p.locator('.liste input[type=file]').setInputFiles(buch);
  await p.locator('.dia').waitFor();
  await bis(async () => (await p.locator('.blatt .zug').count()) === 14 && !(await p.locator('.blatt .liest').count()), 'Züge nicht gefunden');
  const zug = (n) => p.locator('.blatt .zug').nth(n);
  await zug(4).click();
  soll((await buchBrett(p)) === '3.Lb5' && (await zug(4).getAttribute('class')).includes('akt'), 'Zug nicht auf dem Brett: ' + (await buchBrett(p)));
  // Pfeile gehen durch das Buch, die Markierung geht mit
  await p.keyboard.press('ArrowRight');
  soll((await buchBrett(p)) === 'a6' && (await zug(5).getAttribute('class')).includes('akt'), 'Markierung folgt dem Brett nicht');
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/buch-zuege.png` });
  // eigener Zug, dann ein anderer Zug im Buch: beides steht in der Liste
  await p.locator('.bb .brett-tasten').fill('b5c6');
  await bis(async () => (await buchBrett(p)) === '4.Lxc6', 'eigener Zug fehlt');
  await p.locator('.bb .brett-tasten').blur();
  await zug(8).click();
  soll((await buchBrett(p)) === 'Sxe4' && /Lxc6/.test(await p.locator('.bb .zuege').innerText()), 'eigener Zug verloren');
  // Diagramm mit Zügen: Lösung kommt mit
  await p.locator('.dia').click();
  await bis(async () => /1\.\s*Tb8#/.test(flach(await p.locator('.bb .zuege').innerText())), 'Diagramm ohne Buchzug');
  soll(!(await p.locator('.neben .dlg').count()), 'fragt trotz sicherer Stellung nach');
  // nächste Seite führt die Partie weiter
  await zug(12).click();
  await p.keyboard.press('PageDown');
  await bis(async () => (await p.locator('.blatt .zug').count()) === 4, 'Seite 2 nicht gelesen');
  soll((await buchBrett(p)) === 'Le7', 'Brett springt beim Blättern: ' + (await buchBrett(p)));
  await p.keyboard.press('ArrowRight');
  soll((await buchBrett(p)) === '6.Te1', 'Seite 2 führt nicht weiter: ' + (await buchBrett(p)));
  // PGN des ganzen Buchs
  await p.locator('.am-knopf').click();
  const laden = p.waitForEvent('download');
  await p.locator('.am-inhalt .am-p', { hasText: 'Alle Diagramme' }).click();
  const pgn = readFileSync(await (await laden).path(), 'utf8');
  soll(pgn.includes('[FEN "6k1/5ppp/8/8/8/8/r4PPP/1R4K1 w - - 0 1"]') && pgn.includes('[White "Seite 1"]') && pgn.includes('1. Rb8#'), 'PGN falsch: ' + pgn);
  // schließen und neu laden: der eigene Zug ist noch da
  await p.reload();
  await gehe(p, 'trainer/books');
  await p.locator('.liste .link').click();
  await p.locator('.bb').waitFor();
  soll(/Lxc6/.test(await p.locator('.bb .zuege').innerText()), 'eigener Zug nach dem Neuladen weg');
  return p;
};
ABLAEUFE['Buch: Züge erraten'] = async () => {
  const buch = await testbuch();
  const p = await seite();
  await gehe(p, 'trainer/books');
  await p.locator('.liste input[type=file]').setInputFiles(buch);
  await p.locator('.dia').waitFor();
  await bis(async () => (await p.locator('.blatt .zug').count()) === 14 && !(await p.locator('.blatt .liest').count()), 'Züge nicht gefunden');
  await p.locator('.blatt .zug').nth(3).click();
  await p.getByRole('button', { name: 'Züge erraten' }).click();
  const zu = () => p.locator('.blatt .zug.zu').count();
  soll((await zu()) === 10 && !/Lb5/.test(await p.locator('.bb .zuege').innerText()), 'Buchzüge nicht verdeckt: ' + (await zu()));
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/buch-raten.png` });
  const spiele = async (z) => {
    await p.locator('.bb .brett-tasten').fill(z);
    await p.waitForTimeout(150);
  };
  await spiele('f1c4');
  soll(/Lc4 spielt das Buch hier nicht/.test(await p.locator('.raten').innerText()) && (await buchBrett(p)) === 'Sc6', 'falscher Zug nicht erkannt');
  soll(await p.locator('.bb cg-board piece.white.bishop').count() === 2 && (await p.locator('.bb cg-board').evaluate((b) => [...b.querySelectorAll('piece.white.bishop')].some((x) => x.cgKey === 'f1'))), 'Figur springt nicht zurück');
  await spiele('f1b5');
  // Schwarz antwortet von selbst
  await bis(async () => (await buchBrett(p)) === 'a6', 'das Buch antwortet nicht');
  soll(/0 von 1/.test(await p.locator('.raten').innerText()), 'Zählung falsch');
  await spiele('b5a4');
  await bis(async () => (await buchBrett(p)) === 'Sf6', 'das Buch antwortet nicht');
  await p.getByRole('button', { name: 'Tipp', exact: true }).click();
  await p.getByRole('button', { name: 'Zug zeigen' }).click();
  await bis(async () => /Hier enden die Buchzüge/.test(await p.locator('.raten').innerText()), 'Ende fehlt');
  soll(/1 von 3 auf Anhieb/.test(await p.locator('.raten').innerText()), 'Ergebnis falsch: ' + (await p.locator('.raten').innerText()));
  await p.getByRole('button', { name: 'Beenden' }).click();
  soll((await zu()) === 0, 'Züge bleiben verdeckt');
  return p;
};
ABLAEUFE['Buch: am Handy im Vollbild lesen, Brett ziehen'] = async () => {
  const buch = await testbuch();
  const p = await seite({ geraet: IPHONE });
  await gehe(p, 'trainer/books');
  await p.locator('.liste input[type=file]').setInputFiles(buch);
  await p.locator('.dia').waitFor();
  await bis(async () => (await p.locator('.blatt .zug').count()) === 14 && !(await p.locator('.blatt .liest').count()), 'Züge nicht gefunden');
  const bild = (n) => process.env.BILDER && p.screenshot({ path: `${process.env.BILDER}/buch-handy-${n}.png` });
  const r = (s) => p.locator(s).first().evaluate((e) => e.getBoundingClientRect().toJSON());
  const H = await p.evaluate(() => innerHeight);
  await bild('voll');
  // Vollbild deckt alles ab, die Textbreite füllt den Bildschirm, nichts rollt quer
  const v = await r('.voll');
  const m = await p.evaluate(() => {
    const s = document.querySelector('.voll .seite');
    return { quer: s.scrollWidth - s.clientWidth, blatt: document.querySelector('.blatt canvas').getBoundingClientRect().width, unten: document.elementFromPoint(20, innerHeight - 5).closest('.voll') !== null };
  });
  soll(v.top === 0 && v.height === H && m.unten && m.quer <= 1 && m.blatt > 400, 'Vollbild falsch: ' + JSON.stringify([v, m]));
  // blättern und Seite wählen
  await p.getByRole('button', { name: 'Seite weiter' }).tap();
  const nr = p.locator('.leiste input');
  soll((await nr.inputValue()) === '2', 'blättert nicht');
  await nr.fill('99');
  await nr.blur();
  soll((await nr.inputValue()) === '2', 'Seite 99 nicht begrenzt');
  await nr.fill('1');
  await nr.blur();
  await bis(async () => (await p.locator('.blatt .zug').count()) === 14 && !(await p.locator('.blatt .liest').count()), 'Seite 1 nicht wieder da');
  // Diagramm antippen: Brett sofort da und nicht auf dem Diagramm
  const d = await r('.dia');
  await p.locator('.dia').tap();
  await p.locator('.schwebt .cg-wrap').waitFor();
  await p.waitForTimeout(200);
  await bild('brett');
  const b = await r('.schwebt');
  const mitte = d.top + d.height / 2;
  soll(mitte < b.top || mitte > b.bottom, 'Brett liegt auf dem Diagramm');
  soll(b.left >= 0 && b.right <= 390 && b.bottom < H - 50, 'Brett ragt hinaus: ' + JSON.stringify(b));
  await p.locator('.schwebt').getByRole('button', { name: /^Vor \(/ }).tap();
  soll(/Tb8/.test(await p.locator('.zugtext').innerText()), 'Vor geht nicht: ' + (await p.locator('.zugtext').innerText()));
  await p.locator('.schwebt').getByRole('button', { name: /^Zurück \(/ }).tap();
  // ziehen, dann am neuen Ort ein Zug mit Tippen: das Brett kennt seine Lage
  const finger = await p.context().newCDPSession(p);
  const fass = (type, ...punkte) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: punkte.map(([x, y], id) => ({ x, y, id })) });
  const g = await r('.schwebt .oben');
  const ziel = b.top + b.bottom < H - 60 ? 230 : -230;
  await fass('touchStart', [g.left + 90, g.top + 12]);
  for (let i = 1; i <= 8; i++) await fass('touchMove', [g.left + 90 - 8 * i, g.top + 12 + (ziel * i) / 8]);
  await fass('touchEnd');
  await p.waitForTimeout(200);
  const c = await r('.schwebt');
  soll(Math.abs(c.top - b.top) > 100 && c.left < b.left - 20, 'Brett nicht gezogen: ' + JSON.stringify([b, c]));
  await bild('gezogen');
  const feld = async (f) => {
    const q = await r('.schwebt cg-board');
    await p.touchscreen.tap(q.left + (q.width / 8) * (f.charCodeAt(0) - 96.5), q.top + (q.height / 8) * (8.5 - +f[1]));
  };
  await feld('b1');
  await feld('b7');
  await bis(async () => /Tb7/.test(await p.locator('.zugtext').innerText()), 'Zug nach dem Ziehen geht nicht');
  // Optionen: Zugrecht umstellen, Größe, Stellung aufbauen
  const opt = p.getByRole('button', { name: 'Optionen', exact: true });
  await p.waitForTimeout(500);
  await opt.tap();
  await bild('optionen');
  await p.locator('.wahl').getByRole('button', { name: 'klein' }).tap();
  await p.waitForTimeout(100);
  soll((await r('.schwebt')).width < c.width - 40, 'Größe ändert sich nicht');
  await p.locator('.wahl').getByRole('button', { name: 'Schwarz' }).tap();
  await bis(async () => /Schwarz am Zug/.test(await p.locator('.zugtext').innerText()), 'Zugrecht nicht umgestellt');
  await p.locator('.schwebt').getByRole('button', { name: 'Stellung aufbauen' }).tap();
  await p.locator('.pruefen .dlg').waitFor();
  await bild('aufbauen');
  soll(/ b - - 0 1$/.test(await p.locator('.pruefen .fen').inputValue()), 'Zugrecht nicht übernommen');
  await p.getByLabel('Unten im Diagramm').selectOption('b');
  await bis(async () => (await p.locator('.pruefen .fen').inputValue()).startsWith('1K4R1/PPP4r/8'), 'Diagramm nicht andersherum gelesen: ' + (await p.locator('.pruefen .fen').inputValue()));
  await p.locator('.pruefen').getByRole('button', { name: 'Abbrechen' }).tap();
  await p.locator('.schwebt').getByRole('button', { name: /^Brett schließen/ }).tap();
  // mit zwei Fingern vergrößern
  const vorher = (await r('.blatt canvas')).width;
  await fass('touchStart', [150, 300], [250, 300]);
  for (let i = 1; i <= 5; i++) await fass('touchMove', [150 - 10 * i, 300], [250 + 10 * i, 300]);
  await fass('touchEnd');
  await bis(async () => Math.abs((await r('.blatt canvas')).width / vorher - 2) < 0.15, 'zwei Finger vergrößern nicht: ' + (await r('.blatt canvas')).width / vorher);
  await p.waitForTimeout(400);
  await bild('gross');
  // quer halten: bleibt Vollbild, passt sich an
  await p.setViewportSize({ width: 750, height: 342 });
  await p.waitForTimeout(600);
  await p.locator('.blatt .zug').nth(4).tap();
  await bis(async () => (await buchBrett2(p)) === '3.Lb5', 'Zug quer nicht auf dem Brett');
  await p.waitForTimeout(200);
  await bild('quer');
  const q = await r('.schwebt');
  soll(q.top >= 0 && q.bottom <= 342 - 50, 'Brett quer zu groß: ' + JSON.stringify(q));
  // schnell hintereinander tippen: jeder Tipp zählt
  const vor = await p.locator('.schwebt').getByRole('button', { name: /^Zurück \(/ }).boundingBox();
  for (let i = 0; i < 3; i++) await p.touchscreen.tap(vor.x + 20, vor.y + 20);
  await bis(async () => (await buchBrett2(p)) === '1…e5', 'schnelles Tippen verliert Züge: ' + (await buchBrett2(p)));
  await p.setViewportSize({ width: 390, height: H });
  // Verlassen: normale Ansicht, zurück über den Knopf
  await p.getByRole('button', { name: 'Vollbild verlassen' }).tap();
  await p.locator('.voll').waitFor({ state: 'detached' });
  await p.waitForTimeout(400);
  await bild('normal');
  soll(await p.locator('.kopf .name').isVisible() && (await p.locator('nav').first().isVisible()), 'normale Ansicht fehlt');
  await p.getByRole('button', { name: 'Vollbild', exact: true }).tap();
  await p.locator('.voll').waitFor();
  return p;
};
const buchBrett2 = (p) => p.locator('.zugtext').innerText().then((x) => flach(x).trim(), () => '');
ABLAEUFE['Buch: am Handy steht auch ein unsicheres Diagramm sofort da'] = async () => {
  const css = readFileSync(new URL('../public/pieces/merida.css', import.meta.url), 'utf8');
  const rolle = { p: 'pawn', r: 'rook', k: 'king' };
  const f = '8/5pk1/6p1/1R5p/1p3P1P/6P1/r7/6K1'.replace(/\//g, '').replace(/\d/g, (d) => '.'.repeat(+d));
  const q = await browser.newPage({ viewport: { width: 816, height: 1056 } });
  await q.setContent(`<style>${css} body{margin:60px} .b{width:240px;height:240px;border:1px solid #000;display:grid;grid-template-columns:repeat(8,30px)} i{height:30px} piece{display:block;width:30px;height:30px;background-size:cover}</style><p>Text</p><div class="b cg-wrap">${[...f].map((x, i) => `<i style="background:${(i + (i >> 3)) % 2 ? '#ccc' : '#fff'}">${x === '.' ? '' : `<piece class="${rolle[x.toLowerCase()]} ${x < 'a' ? 'white' : 'black'}"></piece>`}</i>`).join('')}</div>`);
  const buffer = await q.pdf({ printBackground: true, width: '816px', height: '1056px' });
  await q.close();
  const p = await seite({ geraet: IPHONE });
  await gehe(p, 'trainer/books');
  await p.locator('.liste input[type=file]').setInputFiles({ name: 'Heft.pdf', mimeType: 'application/pdf', buffer });
  await p.locator('.dia').tap();
  await p.locator('.schwebt .cg-wrap').waitFor();
  soll(!(await p.locator('.pruefen').count()), 'fragt vor dem Brett nach');
  await p.locator('.zweifel', { hasText: 'Wer am Zug ist' }).waitFor();
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/buch-handy-zweifel.png` });
  await p.locator('.zweifel').tap();
  await p.locator('.wahl.offen').getByRole('button', { name: 'Schwarz' }).tap();
  await bis(async () => (await buchBrett2(p)) === 'Schwarz am Zug' && !(await p.locator('.wahl.offen').count()), 'Zugrecht nicht festgelegt');
  // die Antwort ist gemerkt
  await p.locator('.schwebt').getByRole('button', { name: /^Brett schließen/ }).tap();
  await p.waitForTimeout(800);
  await p.locator('.dia').tap();
  await bis(async () => (await buchBrett2(p)) === 'Schwarz am Zug', 'Zugrecht vergessen');
  soll(!(await p.locator('.zweifel').count()), 'fragt noch einmal');
  return p;
};

ABLAEUFE['Feedback: senden, Fehler, ohne Netzdienst'] = async () => {
  const p = await seite();
  let post = null;
  let status = 502;
  let bereit = false;
  await p.route('**/api/feedback', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { bereit } });
    post = r.request().postDataJSON();
    return r.fulfill({ status, json: status === 200 ? { ok: true } : { error: 'versand' } });
  });
  const ab = p.getByRole('button', { name: 'Absenden' });
  await gehe(p, 'feedback');
  await ab.waitFor({ state: 'detached' });
  soll(await p.getByRole('link', { name: 'Im E-Mail-Programm öffnen' }).isVisible(), 'E-Mail-Weg fehlt');
  bereit = true;
  await gehe(p, 'help');
  await gehe(p, 'feedback');
  await p.locator('.fb textarea').fill('Das Brett hängt');
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/feedback.png` });
  await ab.click();
  await p.getByText('Senden ging nicht').waitFor();
  soll((await p.locator('.fb textarea').inputValue()) === 'Das Brett hängt', 'Text nach Fehler weg');
  soll(post.text === 'Das Brett hängt' && post.mail === '' && post.log === '' && post.falle === '', 'nicht anonym: ' + JSON.stringify(post));
  status = 200;
  await p.locator('.fb input[type=email]').fill('a@b.de');
  await p.locator('.fb input[type=checkbox]').check();
  await ab.click();
  await p.getByText('Danke!').waitFor();
  soll(post.mail === 'a@b.de' && post.log.includes('gestartet'), 'Adresse oder Protokoll fehlt');
  soll((await p.locator('.fb textarea').inputValue()) === '' && (await ab.isDisabled()), 'Formular nicht geleert');
  return p;
};

ABLAEUFE['Feedback-Bitte: erst nach echter Nutzung, höchstens zweimal, antworten'] = async () => {
  let p;
  const WOCHE = 7 * 86400000;
  const stand = (x) => ({ 'feedback-bitte': JSON.stringify({ s: 1300, tage: 1, tag: 'x', n: 0, zuletzt: 0, aus: false, ...x }) });
  const lies = () => p.evaluate(() => JSON.parse(localStorage.getItem('feedback-bitte')));
  const oeffnen = async (x, { bereit = true, geraet = PC, en = false, inst = '1' } = {}) => {
    if (p) await p.context().close();
    p = await seite({ geraet, ls: { ...stand(x), 'install-nein': inst }, kv: en ? { lang: 'en' } : {} });
    p.posts = [];
    p.status = 200;
    await p.route('**/api/feedback', (r) => {
      if (r.request().method() === 'GET') return r.fulfill({ json: { bereit } });
      p.posts.push(r.request().postDataJSON());
      return r.fulfill({ status: p.status, json: p.status === 200 ? { ok: true } : { error: 'versand' } });
    });
    await p.reload();
    return p.locator('dialog.fi');
  };
  const nicht = async (d, warum) => {
    await p.waitForTimeout(2500);
    soll(!(await d.count()), warum);
  };
  await nicht(await oeffnen({ s: 100, tage: 5 }), 'nach zwei Minuten gezeigt');
  await nicht(await oeffnen({}, { bereit: false }), 'gezeigt, obwohl Senden nicht geht');
  await nicht(await oeffnen({ n: 1, zuletzt: Date.now() - WOCHE / 2 }), 'vor einer Woche wiederholt');
  await nicht(await oeffnen({ n: 2, zuletzt: 1 }), 'dritte Nachricht');
  await nicht(await oeffnen({}, { geraet: IPHONE, inst: '' }), 'zugleich mit dem Hinweis zum Installieren');
  soll(await p.locator('.bsp').isVisible(), 'Hinweis zum Installieren fehlt');

  // Später: eine Woche Ruhe, beim zweiten Mal gibt es kein Später mehr
  let d = await oeffnen({});
  await d.waitFor();
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/bitte-pc.png` });
  await d.getByRole('button', { name: 'Später' }).click();
  await d.waitFor({ state: 'detached' });
  soll((await lies()).n === 1 && !(await lies()).aus, 'Später nicht gemerkt');
  await p.reload();
  await nicht(d, 'kommt nach Später sofort wieder');
  d = await oeffnen({ n: 1, zuletzt: Date.now() - WOCHE - 1000 });
  await d.waitFor();
  soll(!(await d.getByRole('button', { name: 'Später' }).count()), 'zweites Mal mit Später');
  await d.getByRole('button', { name: 'Nein danke' }).click();
  soll((await lies()).aus, 'Nein danke nicht gemerkt');

  // nie in einer Aufgabe, erst zurück auf der Startseite; Tasten der App wirken darin nicht
  d = await oeffnen({ n: 2 });
  await gehe(p, 'trainer');
  await p.evaluate((x) => localStorage.setItem('feedback-bitte', x), stand({})['feedback-bitte']);
  await nicht(d, 'im Trainer gezeigt');
  await gehe(p, 'start');
  await d.waitFor();
  await p.keyboard.press('1');
  await p.locator('dialog.fi textarea').fill('Merger verwirrt');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  soll((await d.count()) && (await p.evaluate(() => /^#?(start)?$/.test(location.hash))), 'Taste wirkt außerhalb oder Text verloren');

  // Handy, Englisch: Fehler behält den Text, danach gesendet und nie wieder
  d = await oeffnen({}, { geraet: IPHONE, en: true });
  await d.waitFor();
  soll(await d.evaluate((x) => x.scrollWidth <= x.clientWidth && x.getBoundingClientRect().right <= innerWidth), 'zu breit');
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/bitte-handy.png` });
  p.status = 502;
  await d.locator('textarea').fill('Too many tabs');
  await d.getByRole('button', { name: 'Send' }).tap();
  await d.getByText('Sending failed').waitFor();
  soll((await d.locator('textarea').inputValue()) === 'Too many tabs', 'Text nach Fehler weg');
  p.status = 200;
  await d.getByRole('button', { name: 'Send' }).tap();
  await d.getByText('Thank you').waitFor();
  soll(p.posts.at(-1).text === 'Too many tabs' && p.posts.at(-1).mail === '' && p.posts.at(-1).log === '', 'falsch gesendet: ' + JSON.stringify(p.posts.at(-1)));
  await d.getByRole('button', { name: 'Close' }).tap();
  soll((await lies()).aus, 'fragt nach der Antwort weiter');
  return p;
};

/** Text der PDF-Seite, die an den Druckdialog geht */
const druckseite = (p) => p.evaluate(() => document.querySelector('iframe')?.contentDocument?.body?.innerText ?? '');
async function pgnLaden(p) {
  const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'PGN-Datei herunterladen' }).click()]);
  return readFileSync(await d.path(), 'utf8');
}

ABLAEUFE['Analyse: Rule-Bot-Review, Knöpfe der Notation, Export'] = async () => {
  const p = await seite({ ls: { 'rr-stufe': '9', 'an-sf': '0' } });
  await gehe(p, 'analysis');
  await p.locator('.am-knopf').click();
  await p.getByRole('button', { name: 'PGN / FEN' }).or(p.locator('.am-inhalt .m-b', { hasText: 'mport' })).first().click();
  await p.locator('.pgn-imp textarea').fill('[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 {mein Text} e5 2. Nf3 (2. f4 exf4) Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 *');
  await p.locator('.pgn-imp .primary').click();
  const knopf = (n) => p.locator('section.unten').getByRole('button', { name: n, exact: true });
  const robi = knopf('Rule-Bot-Erklärungen');
  await robi.click();
  await bis(async () => (await p.locator('.baum .rb').count()) === 12, 'nicht zu jedem Zug der Hauptlinie eine Erklärung');
  const baum = async () => flach(await p.locator('.baum').innerText());
  soll(/2 Punkte gewinnen \(auf f7\).*Der Rule-Bot hätte/.test(await baum()), 'Sxf7 nicht erklärt: ' + (await baum()));
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/analyse.png` });
  await robi.click();
  soll((await p.locator('.baum .rb').count()) === 0, 'Roboter-Knopf blendet nicht aus');
  soll((await baum()).includes('mein Text'), 'Kommentar fehlt');
  await knopf('Kommentare').click();
  soll(!(await baum()).includes('mein Text'), 'Kommentar bleibt stehen');
  await p.waitForTimeout(800); // offene Tabs speichert die Analyse nach 0,6 s
  await p.reload();
  await p.locator('.baum .nt-z').first().waitFor();
  soll(!(await baum()).includes('mein Text') && !(await p.locator('.baum .rb').count()), 'Knöpfe nicht gemerkt');
  await robi.click();
  soll((await p.locator('.baum .rb').count()) === 12, 'Erklärungen nach dem Neuladen weg');
  // Export: Haken wirkt in PGN und PDF, eigene Kommentare bleiben davon unberührt
  await p.locator('.am-knopf').click();
  await p.getByRole('button', { name: 'Als PGN exportieren' }).click();
  const haken = p.getByRole('dialog').getByLabel('Rule-Bot-Erklärungen');
  soll(await haken.isChecked(), 'Haken fehlt');
  let pgn = await pgnLaden(p);
  soll(pgn.includes('mein Text Rule-Bot: ') && pgn.match(/Rule-Bot: /g).length === 12, 'PGN ohne Erklärungen: ' + pgn);
  await haken.uncheck();
  pgn = await pgnLaden(p);
  soll(pgn.includes('{mein Text}') && !pgn.includes('Rule-Bot'), 'Haken wirkt im PGN nicht: ' + pgn);
  await haken.check();
  await p.getByRole('button', { name: 'PDF', exact: true }).click();
  await p.getByRole('button', { name: 'PDF erstellen' }).click();
  await bis(async () => /Der Rule-Bot hätte/.test(await druckseite(p)), 'PDF ohne Erklärungen');
  if (process.env.BILDER) writeFileSync(`${process.env.BILDER}/analyse.html`, await p.evaluate(() => document.querySelector('iframe').contentDocument.documentElement.outerHTML));
  return p;
};
ABLAEUFE['Spielen: Rule-Bot-Stufen in vier Bereichen'] = async () => {
  const p = await seite({ ls: { 'sp-stufe': '9' } });
  await gehe(p, 'trainer/play');
  const gruppen = await p.locator('.ed-l optgroup').evaluateAll((l) => l.map((g) => `${g.label} (${g.children.length})`));
  soll(gruppen.slice(0, 4).join(', ') === '1–4 · Grundregeln (4), 5–7 · Taktik und Strategie (3), 8–10 · Stellung bewerten (3), 11–13 · Vorausrechnen (3)', 'Bereiche: ' + gruppen);
  const bereich = p.locator('.unter .bereich b');
  soll((await bereich.textContent()) === 'Stellung bewerten', 'Bereich zu Stufe 9 fehlt');
  await p.locator('.ed-l select:has(optgroup)').first().selectOption('12');
  soll((await bereich.textContent()) === 'Vorausrechnen', 'Bereich wechselt nicht mit der Stufe');
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/stufen.png` });
  await p.getByRole('button', { name: 'Alle Stufen und Regeln' }).click();
  await bis(async () => (await p.locator('.erkl-hg').innerText()).includes('Taktik und Strategie (Stufe 5–7)'), 'Hilfe ohne Bereiche');
  if (process.env.BILDER) {
    await p.screenshot({ path: `${process.env.BILDER}/hilfe.png` });
    await p.locator('.erkl-hg').getByText('Taktik und Strategie (Stufe 5–7)').scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${process.env.BILDER}/hilfe2.png` });
  }
  return p;
};
ABLAEUFE['Spielen: Rule-Bot-Partie exportieren'] = async () => {
  const p = await seite({ ls: { 'sp-stufe': '9', 'sp-check': '0', 'sp-zufall': '0' } });
  await gehe(p, 'trainer/play');
  await p.getByRole('button', { name: 'Neue Partie' }).click();
  const exp = p.getByRole('button', { name: 'Partie exportieren' });
  soll(await exp.isDisabled(), 'Export ohne Züge möglich');
  const feld = async (f) => {
    const b = await p.locator('.ed-m cg-board').boundingBox();
    await p.mouse.click(b.x + ((f.charCodeAt(0) - 97 + 0.5) * b.width) / 8, b.y + ((8.5 - +f[1]) * b.height) / 8);
  };
  const zuege = () => p.locator('.sp-zuege .z').count();
  for (const [i, [a, b]] of [['a2', 'a3'], ['h2', 'h3']].entries()) {
    await feld(a);
    await feld(b);
    await bis(async () => (await zuege()) === 2 * i + 2, `kein Gegnerzug nach ${a}${b}`);
  }
  await p.getByRole('button', { name: 'Aufgeben' }).click();
  await exp.click();
  const dlg = p.getByRole('dialog');
  // ohne Regel-Check nur die Begründungen des Bots
  let pgn = await pgnLaden(p);
  soll(pgn.match(/Rule-Bot: /g)?.length === 2 && pgn.includes('[Result "0-1"]') && /\[Black "Rule-Bot Stufe 9/.test(pgn), 'PGN: ' + pgn);
  await dlg.getByLabel('Regel-Check zu deinen Zügen').check();
  pgn = await pgnLaden(p);
  soll(pgn.match(/Rule-Bot: /g).length === 4 && pgn.includes('Der Rule-Bot hätte'), 'eigene Züge nicht erklärt: ' + pgn);
  const stufen = dlg.getByLabel('Stufe für deine Züge');
  soll((await stufen.inputValue()) === '0', 'Standard ist nicht die Stufe des Rule-Bots');
  await stufen.selectOption('1');
  const eins = await pgnLaden(p);
  soll(eins !== pgn && eins.match(/Rule-Bot: /g).length === 4, 'eigene Stufe wirkt nicht: ' + eins);
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/spielen.png` });
  await p.getByRole('button', { name: 'PDF', exact: true }).click();
  await p.getByRole('button', { name: 'PDF erstellen' }).click();
  await bis(async () => (await p.evaluate(() => document.querySelector('iframe')?.contentDocument.querySelectorAll('.rb').length)) === 4, 'PDF ohne Erklärungen');
  if (process.env.BILDER) writeFileSync(`${process.env.BILDER}/spielen.html`, await p.evaluate(() => document.querySelector('iframe').contentDocument.documentElement.outerHTML));
  // die Analyse übernimmt die Erklärungen
  await p.getByRole('button', { name: 'In der Analyse öffnen' }).click();
  await bis(async () => (await p.locator('.baum .rb').count()) === 4, 'Analyse ohne Erklärungen');
  return p;
};

ABLAEUFE['Spielen: Partie übersteht Bereichswechsel und Neuladen, neue Auswahl gilt erst danach'] = async () => {
  const p = await seite({ ls: { 'sp-stufe': '3', 'sp-zufall': '0' } });
  await gehe(p, 'trainer/play');
  await p.getByRole('button', { name: 'Neue Partie' }).click();
  const feld = async (f) => {
    const b = await p.locator('.ed-m cg-board').boundingBox();
    await p.mouse.click(b.x + ((f.charCodeAt(0) - 97 + 0.5) * b.width) / 8, b.y + ((8.5 - +f[1]) * b.height) / 8);
  };
  const zuege = () => p.locator('.sp-zuege .z .san').allInnerTexts().then((l) => l.map((x) => flach(x).replace(/[✓?\s]/g, '')));
  await feld('a2');
  await feld('a3');
  await bis(async () => (await zuege()).length === 2, 'kein Gegnerzug');
  const vorher = (await zuege()).join(' ');
  // andere Stufe mitten in der Partie: der Gegner bleibt, die App sagt es
  await p.locator('.am-knopf').click();
  await p.locator('.am-inhalt select:has(optgroup)').first().selectOption('9');
  await bis(async () => (await p.locator('.ab-naechster').innerText()).includes('Stufe 3'), 'Hinweis fehlt');
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/spielen-stufe.png` });
  await p.keyboard.press('Escape');
  soll((await p.locator('.ed-r').innerText()).includes('Stufe 3'), 'Gegner hat mitten in der Partie gewechselt');
  // in einen anderen Bereich und zurück
  await gehe(p, 'trainer/books');
  await gehe(p, 'trainer/play');
  await bis(async () => (await zuege()).join(' ') === vorher, 'Partie nach dem Bereichswechsel weg');
  await p.reload();
  await bis(async () => (await zuege()).join(' ') === vorher, 'Partie nach dem Neuladen weg');
  soll((await p.locator('.ed-r').innerText()).includes('Stufe 3'), 'Gegner nach dem Neuladen anders');
  await feld('h2');
  await feld('h3');
  await bis(async () => (await zuege()).length === 4, 'Partie geht nach dem Neuladen nicht weiter');
  return p;
};

// eine leere Seite mit dem Passwort „geheim“
const PDF_PASSWORT = 'JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgPGQyZGRjYWZkZTI+Cj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9UeXBlIC9QYWdlcwovQ291bnQgMQovS2lkcyBbIDQgMCBSIF0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL0NhdGFsb2cKL1BhZ2VzIDIgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9SZXNvdXJjZXMgPDwKPj4KL01lZGlhQm94IFsgMC4wIDAuMCAyMDAgMjAwIF0KL1BhcmVudCAyIDAgUgo+PgplbmRvYmoKNSAwIG9iago8PAovViAyCi9SIDMKL0xlbmd0aCAxMjgKL1AgNDI5NDk2NzI5MgovRmlsdGVyIC9TdGFuZGFyZAovTyA8YTkzZWVmMDlhMDM4YWVmMWY5ZjJlNGM4OTAxMGUxYjBmYTZiMjU3YTZmMThkN2Y5ZDQ0MTRjZDFiMmNhYmYzND4KL1UgPDFiOGJjOGU1NTFkYWM1ODllOGFkODk2MWQwZDA4YzNhMjhiZjRlNWU0ZTc1OGE0MTY0MDA0ZTU2ZmZmYTAxMDg+Cj4+CmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTUgMDAwMDAgbiAKMDAwMDAwMDA1OSAwMDAwMCBuIAowMDAwMDAwMTE4IDAwMDAwIG4gCjAwMDAwMDAxNjcgMDAwMDAgbiAKMDAwMDAwMDI2MSAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9TaXplIDYKL1Jvb3QgMyAwIFIKL0luZm8gMSAwIFIKL0lEIFsgPDM1Mzk2MzMyMzA2MjYyNjE2NTYzMzgzMjY1MzE2MjM1NjMzNjMzNjM2MTYyNjU2NjM1NjE2NjYxNjU2NjMxMzE+IDwzNTM5NjMzMjMwNjI2MjYxNjU2MzM4MzI2NTMxNjIzNTYzMzYzMzYzNjE2MjY1NjYzNTYxNjY2MTY1NjYzMTMxPiBdCi9FbmNyeXB0IDUgMCBSCj4+CnN0YXJ0eHJlZgo0NzYKJSVFT0YK';
ABLAEUFE['Buch: Passwort, beschädigte Datei, Seite ohne Text, falsche Seitenzahl'] = async () => {
  const p = await seite();
  await gehe(p, 'trainer/books');
  const datei = p.locator('.liste input[type=file]');
  const zeilen = () => p.locator('.liste .zeile').count();
  // beschädigt: verständliche Meldung, nichts bleibt in der Liste
  await datei.setInputFiles({ name: 'Kaputt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('kein PDF') });
  await bis(async () => (await p.locator('body').innerText()).includes('„Kaputt“ ist keine lesbare PDF-Datei'), 'keine Meldung zur beschädigten Datei');
  await p.getByRole('button', { name: 'OK', exact: true }).click();
  await bis(async () => (await zeilen()) === 0, 'beschädigtes Buch bleibt in der Liste');
  // Passwort: abbrechen, falsch, richtig
  const buch = { name: 'Geheim.pdf', mimeType: 'application/pdf', buffer: Buffer.from(PDF_PASSWORT, 'base64') };
  await datei.setInputFiles(buch);
  await p.getByRole('button', { name: 'Abbrechen' }).click();
  await bis(async () => (await zeilen()) === 0, 'abgebrochenes Buch bleibt in der Liste');
  await datei.setInputFiles([]);
  await datei.setInputFiles(buch);
  await p.locator('#bu-passwort').fill('falsch');
  await p.keyboard.press('Enter');
  await bis(async () => (await p.locator('.passwort').innerText()).includes('stimmt nicht'), 'falsches Passwort ohne Hinweis');
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/buch-passwort.png` });
  await p.locator('#bu-passwort').fill('geheim');
  await p.keyboard.press('Enter');
  await p.locator('.blatt canvas').waitFor();
  // leere Seite: Die App sagt, dass hier keine Züge antippbar sind
  await bis(async () => (await p.locator('.seitenhinweis').innerText()).includes('ohne lesbaren Text'), 'kein Hinweis auf fehlenden Text');
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/buch-ohnetext.png` });
  await p.getByRole('button', { name: 'Zur Bücherliste' }).click();
  // Seitenzahl außerhalb des Buchs: auf die nächste gültige
  await datei.setInputFiles(await testbuch());
  await bis(async () => (await p.locator('.blatt .zug').count()) === 14, 'Züge nicht gefunden');
  const nr = p.getByLabel('Seitenzahl');
  for (const [ein, aus] of [['99', '2'], ['0', '2'], ['-3', '1'], ['', '1']]) {
    await nr.fill(ein);
    await nr.press('Enter');
    await nr.blur();
    await bis(async () => (await nr.inputValue()) === aus, `Seite „${ein}“ wird nicht zu ${aus}`);
  }
  await bis(async () => (await p.locator('.blatt .zug').count()) === 14, 'Züge nach falscher Seitenzahl weg');
  return p;
};

ABLAEUFE['Neue Fassung: Hinweis während eines Laufs, sofort neu laden, Lauf macht weiter'] = async () => {
  let fassung = '';
  const vor = createServer(async (q, a) => {
    const r = await fetch(new URL(q.url, url));
    const kopf = Object.fromEntries([...r.headers].filter(([k]) => !/^(content-encoding|content-length|transfer-encoding|connection)$/.test(k)));
    let b = Buffer.from(await r.arrayBuffer());
    if (q.url.startsWith('/sw.js')) b = Buffer.concat([b, Buffer.from(fassung)]);
    a.writeHead(r.status, kopf).end(b);
  });
  await new Promise((ok) => vor.listen(0, ok));
  // die Partien-Abfrage antwortet nie: ein Lauf ohne Ende
  const p = await seite({ geraet: IPHONE, sw: true, basis: `http://localhost:${vor.address().port}/`, kv: { 'lichess-name': 'Test', 'lc-autostart': false }, netz: (u) => (u.pathname.startsWith('/api/games/user/') ? { haengt: true } : null) });
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => 1));
  await p.reload();
  await bis(() => p.evaluate(() => !!navigator.serviceWorker.controller), 'Service Worker übernimmt nicht');
  await gehe(p, 'games');
  await p.locator('.pruefen:visible').first().click();
  await p.locator('.schwebend').waitFor();
  await p.evaluate(() => (window.marke = 1));
  // Rückkehr zur App nach längerer Zeit: sucht selbst nach einer neuen Fassung
  fassung = '\n// neu';
  await p.evaluate(() => {
    const jetzt = Date.now;
    Date.now = () => jetzt() + 11 * 60_000;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const m = p.locator('.sync-meldung', { hasText: 'Neue Version' });
  await m.waitFor();
  soll(await p.evaluate(() => window.marke === 1), 'lädt mitten im Lauf neu');
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/fassung.png` });
  await m.getByRole('button', { name: 'Sofort neu laden' }).click();
  await bis(() => p.evaluate(() => window.marke === undefined).catch(() => false), 'lädt nicht neu', 20000);
  await p.locator('.schwebend', { hasText: 'Partien prüfen' }).waitFor();
  soll(!(await p.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.waiting))), 'neue Fassung wartet immer noch');
  soll((await p.locator('.sync-meldung').count()) === 0, 'Hinweis bleibt stehen');
  vor.close();
  return p;
};

ABLAEUFE['Installierte App: Menü ⚙︎ verdeckt nichts'] = async () => {
  const p = await seite();
  // So meldet sich die Titelleiste der installierten App (Window Controls Overlay), rechts 140 px Fensterknöpfe
  await p.evaluate(() => {
    const h = document.documentElement;
    h.classList.add('wco');
    for (const [k, v] of Object.entries({ '--tb-w': '1140px', '--tb-h': '33px' })) h.style.setProperty(k, v);
  });
  for (const ziel of ['analysis', 'editor', 'positions', 'trainer/play', 'games', 'settings', 'start']) {
    await gehe(p, ziel);
    const verdeckt = await p.evaluate(() => {
      const m = document.querySelector('.am-knopf').getBoundingClientRect();
      return [...document.querySelectorAll('main button, main a, main input, main select')]
        .filter((e) => !e.closest('.am') && e.checkVisibility({ visibilityProperty: true }))
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width && r.left < m.right && r.right > m.left && r.top < m.bottom && r.bottom > m.top;
        })
        .map((e) => e.getAttribute('aria-label') || e.textContent.trim());
    });
    soll(!verdeckt.length, `${ziel}: ⚙︎ verdeckt ${verdeckt.join(', ')}`);
    // Ziehflächen des Fensters verrechnet der Browser in der Reihenfolge im Dokument, die letzte an einer Stelle gilt.
    // Der Test ohne Fensterrahmen klickt trotzdem durch, darum hier nachgerechnet (Leon 25.12.: ⚙︎ war tot)
    const zieht = await p.evaluate(() => {
      const m = document.querySelector('.am-knopf').getBoundingClientRect();
      let zuletzt = '';
      for (const e of document.querySelectorAll('*')) {
        const art = getComputedStyle(e).getPropertyValue('-webkit-app-region');
        const r = e.getBoundingClientRect();
        if (art && art !== 'none' && r.left < m.right && r.right > m.left && r.top < m.bottom && r.bottom > m.top) zuletzt = art;
      }
      return zuletzt;
    });
    soll(zieht === 'no-drag', `${ziel}: Klicks auf ⚙︎ ziehen das Fenster (${zieht})`);
  }
  await gehe(p, 'analysis');
  await p.getByRole('button', { name: 'Datenbank öffnen' }).first().click();
  await p.getByRole('dialog').waitFor();
  return p;
};

// Leon 28.12.: Datenbank der eigenen Partien in der Analyse; gespielte Züge fest, Links aus den Reitern führen dorthin
ABLAEUFE['Eigene Partien: suchen, filtern, öffnen, gespielte Züge fest, Varianten speichern sich selbst'] = async () => {
  const LINIE = 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#';
  const partien = {};
  for (let i = 0; i < 130; i++) {
    const id = 'spiel' + String(i).padStart(3, '0');
    const cc = i % 3 === 0;
    partien[cc ? 'cc-' + i : id] = {
      id: cc ? 'cc-' + i : id, link: cc ? 'https://www.chess.com/game/live/' + i : 'https://lichess.org/' + id, zeit_ms: Date.now() - i * 86400000,
      farbe: i % 2 ? 'black' : 'white', gegner: 'Gegner' + i, gegnerElo: 1400 + i, eigeneElo: 1500, ergebnis: ['1-0', '0-1', '1/2-1/2'][i % 3], tempo: i % 4 ? 'Blitz' : 'Rapid',
      plattform: cc ? 'chesscom' : 'lichess', moves: LINIE, opening: i % 2 ? 'Sizilianisch: Najdorf' : 'Italienisch',
      ...(i === 1 ? { evals_lokal: Object.fromEntries([30, 30, 30, 30, 20, 120, 60, 60, -150, -150, -300, -300, -900].map((c, j) => [j + 1, c])) } : {}),
    };
  }
  const endspiel = { id: 'spiel001:6', partie: 'spiel001', link: 'https://lichess.org/spiel001', gegner: 'Gegner1', zeit: Date.now(), tempo: 'Blitz', ergebnis: '0-1', farbe: 'white', fen: '7k/8/6K1/8/8/p7/8/3Q4 w - - 0 41', halbzug: 6, cp: 1000, erwartet: 1, punkte: 0, gespielt: 'Kf6', gespielt_uci: 'g6f6', vorher: [], start: '' };
  const endgames = { partien: { spiel001: 1 }, aufgaben: { 'spiel001:6': endspiel }, geloescht: [] };
  for (const geraet of [PC, IPHONE]) {
    const p = await seite({ geraet, kv: { games: { partien }, endgames, 'lc-autostart': false } });
    const bild = async (n) => {
      soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, n + ': Seite ist zu breit');
      if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/partien-${n}-${geraet === PC ? 'pc' : 'handy'}.png` });
    };
    const analysen = () => p.evaluate(() => new Promise((ok, nein) => {
      const r = indexedDB.open('horsey-analytics');
      r.onerror = nein;
      r.onsuccess = () => {
        const q = r.result.transaction('kv').objectStore('kv').get('analyses');
        q.onsuccess = () => { r.result.close(); ok(q.result ?? []); };
      };
    }));
    await gehe(p, 'analysis');
    await p.getByRole('button', { name: 'Datenbank öffnen' }).click();
    const o = p.locator('.dlg');
    const zeilen = (n, was) => bis(async () => (await o.locator('tbody tr').count()) === n, `${was}: nicht ${n} Partien`);
    await zeilen(100, 'erste Seite');
    await bild('1-liste');
    await o.locator('tbody tr').last().scrollIntoViewIfNeeded();
    await zeilen(130, 'nach dem Scrollen');
    await o.getByRole('button', { name: /^Filter/ }).click();
    await o.getByLabel('Plattform').selectOption('chesscom');
    await zeilen(44, 'Chess.com');
    await o.getByLabel('Eröffnung').selectOption('Italienisch');
    await zeilen(22, 'Chess.com mit Italienisch');
    await bild('2-filter');
    await o.getByRole('button', { name: 'Zurücksetzen' }).click();
    await o.locator('input[type=search]').fill('gegner1');
    await o.getByRole('button', { name: 'Rating' }).click();
    await o.getByRole('button', { name: 'Rating' }).click(); // aufsteigend: der schwächste zuerst
    await bis(async () => /Gegner1$/.test((await o.locator('tbody tr .name').first().innerText()).trim()), 'Sortierung nach Rating');
    await o.locator('tbody tr .name').first().click();
    await o.waitFor({ state: 'detached' });
    await p.getByText('eigene Partie, speichert sich selbst').waitFor();
    soll((await analysen()).length === 0, 'bloßes Öffnen hat eine Analyse gespeichert');
    await bild('3-partie');

    // Link aus einem Reiter: dieselbe Partie nach dem 9. Halbzug, ohne zweiten Tab
    const tabs = await p.locator('.tabs .tab').count();
    await gehe(p, 'analysis/game-spiel001/9');
    await bis(() => p.evaluate(() => location.hash === '#analysis'), 'Adresse bleibt stehen');
    soll((await p.locator('.tabs .tab').count()) === tabs, 'dieselbe Partie zweimal offen');
    const aktiv = p.locator('.baum .akt, .zug.akt, .mv.akt').first();
    await bis(async () => /f7/.test(await aktiv.innerText()), 'Stellung aus dem Link stimmt nicht');
    if (geraet === IPHONE) {
      soll(!p.fehler.length, p.fehler.join());
      await p.context().close();
      continue;
    }
    // Gespieltes bleibt: nicht löschbar, eigene Variante rückt nicht davor und speichert sich
    soll(await p.getByRole('button', { name: 'Löschen' }).isDisabled(), 'gespielter Zug ist löschbar');
    await gehe(p, 'analysis/game-spiel001/2');
    const figurZug = async (von, nach) => {
      const b = await p.locator('main cg-board:visible').first().boundingBox();
      const s = b.width / 8;
      // Partie mit Schwarz: Brett gedreht
      const mitte = (f) => [b.x + (7 - (f.charCodeAt(0) - 97) + 0.5) * s, b.y + (+f[1] - 0.5) * s];
      await p.mouse.click(...mitte(von));
      await p.mouse.click(...mitte(nach));
    };
    await figurZug('f1', 'c4');
    await bis(async () => /c4/.test(await aktiv.innerText()), 'Variante fehlt');
    await p.getByRole('button', { name: 'Zur Hauptlinie' }).click();
    await bis(async () => (await analysen()).length === 1, 'Variante hat sich nicht gespeichert');
    const [a] = await analysen();
    soll(a.partie === 'spiel001', 'falsche Partie gespeichert');
    const haupt = [];
    for (let i = a.knoten[0].k[0]; i !== undefined; i = a.knoten[i].k[0]) haupt.push(a.knoten[i].s);
    soll(haupt.join(' ') === LINIE, 'Hauptvariante geändert: ' + haupt.join(' '));
    soll(a.knoten[2].k.length === 2, 'eigene Variante fehlt in der gespeicherten Fassung');
    soll(!(await p.getByRole('button', { name: 'Löschen' }).isDisabled()), 'eigene Variante lässt sich nicht löschen');
    await bild('4-variante');
    const text = p.getByText(/bleiben die gespielten Züge die Hauptvariante/);
    await text.waitFor(); // Meldung nach „Zur Hauptlinie“
    await aktiv.click();
    await text.waitFor({ state: 'detached' });
    await p.getByRole('button', { name: 'Hochstufen' }).click();
    await text.waitFor();
    // Leon 29.12.: Nebenvariante mit Entf löschen; danach ist nur der gespielte Zug davor markiert
    await figurZug('a7', 'a6');
    await bis(async () => /a6/.test(await aktiv.innerText()), 'zweiter Zug der Variante fehlt');
    await p.keyboard.press('ArrowLeft');
    await bis(async () => /c4/.test(await aktiv.innerText()), 'nicht am Anfang der Variante');
    await p.keyboard.press('Delete');
    await bis(async () => (await p.locator('.baum .akt').allInnerTexts()).join() === 'e5', 'nach dem Löschen falsch markiert');
    soll((await p.locator('.baum .var').count()) === 0, 'gelöschte Variante steht noch da');
    soll((await p.getByText(/lassen sich nicht löschen/).count()) === 0, 'falsche Meldung beim Löschen der Variante');
    await bis(async () => (await analysen())[0].knoten.length === 15, 'gelöschte Variante noch gespeichert');
    soll((await analysen())[0].knoten.every((n) => n.k.every((c) => c > 0)), 'Verweis auf gelöschten Zug gespeichert');
    await p.keyboard.press('Delete');
    await p.getByText(/lassen sich nicht löschen/).waitFor();

    // Review aus den fertigen Werten: ohne Durchlauf
    await p.locator('[data-reiter="engine"]:visible').click();
    await p.locator('.review').getByRole('button', { name: /Review/ }).first().click();
    await p.locator('.review').getByText(/Genauer rechnen/).first().waitFor({ timeout: 3000 * LANGSAM });
    await bild('5-review');

    // Links in der App tragen dieselbe Adresse; hier die aus der Endspielliste
    await gehe(p, 'trainer/endgames');
    await p.getByRole('tab', { name: 'Aus deinen Partien' }).click();
    const link = p.locator('main a[href="#analysis/game-spiel001/6"]:visible').first();
    await link.waitFor();
    soll((await link.getAttribute('target')) === null, 'Link zur eigenen Partie öffnet ein neues Fenster');
    await link.click();
    await p.locator('.tabs .tab.akt', { hasText: 'Gegner1 ' }).waitFor();
    await bis(async () => /d4/i.test(await aktiv.innerText()), 'Link aus der Endspielliste zeigt die falsche Stellung');
    await gehe(p, 'games/tab-list');
    await p.locator('[data-k="spiel002"] [data-rg="an"], [data-k="spiel002"] button[title*="Analyse"]').first().click();
    await p.locator('.tabs .tab.akt', { hasText: 'Gegner2' }).waitFor();
    // unbekannte Partie: Hinweis statt falscher Partie
    await gehe(p, 'analysis/game-gibtsnicht');
    await p.getByText('Diese Partie ist nicht in der Auswertung').waitFor();
    // und beim nächsten Start ist die Variante noch da
    await p.reload();
    await gehe(p, 'analysis');
    await p.getByRole('button', { name: 'Datenbank öffnen' }).click();
    await o.getByRole('button', { name: /^Filter/ }).click();
    await o.getByLabel('Inhalt').selectOption('notiz');
    await zeilen(1, 'mit eigenen Anmerkungen');
    soll(!p.fehler.length, p.fehler.join());
    await p.context().close();
  }
  return seite();
};

// Leon 29.12.: Stellung samt Zugfolge als Link, auch für Leute, die die App noch nie offen hatten
ABLAEUFE['Stellung teilen: Link mit Zugfolge, Empfänger sieht sofort die Stellung'] = async () => {
  const p = await seite();
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await gehe(p, 'analysis');
  const ziehen = async (q, ...zuege) => {
    for (const z of zuege) {
      const b = await q.locator('main cg-board:visible').first().boundingBox();
      const s = b.width / 8;
      for (const f of [z.slice(0, 2), z.slice(2)]) await q.mouse.click(b.x + (f.charCodeAt(0) - 97 + 0.5) * s, b.y + (8.5 - +f[1]) * s);
      await q.waitForTimeout(150);
    }
  };
  await ziehen(p, 'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1');
  await p.locator('.am-knopf').click();
  await p.getByRole('button', { name: 'Link zur Stellung teilen' }).click();
  await p.getByText('Link kopiert.').waitFor();
  const link = await p.evaluate(() => navigator.clipboard.readText());
  soll(/#analysis\/line-[\w-]+\/w$/.test(link) && link.startsWith(url), 'Link: ' + link);
  // derselbe Link in der eigenen App: kein zweiter Tab
  await gehe(p, link.split('#')[1]);
  await bis(() => p.evaluate(() => location.hash === '#analysis'), 'Adresse bleibt stehen');
  soll((await p.locator('.tabs .tab').count()) === 1, 'derselbe Link öffnet einen zweiten Tab');
  // abgeschnitten: Hinweis, Stellung bleibt
  await gehe(p, link.split('#')[1].slice(0, -2));
  await p.getByText('Dieser Link ist unvollständig').waitFor();
  for (const [name, geraet] of [['pc', PC], ['handy', IPHONE]]) {
    const ctx = await browser.newContext({ ...geraet, locale: 'de-DE', serviceWorkers: 'block' });
    await ctx.route((u) => u.origin !== new URL(url).origin && u.protocol.startsWith('http'), (r) => r.abort());
    const q = await ctx.newPage();
    q.setDefaultTimeout(15000 * LANGSAM);
    const f = [];
    q.on('pageerror', (e) => f.push(e.message));
    await q.goto(link.replace('/w', '/b'));
    await bis(async () => /O-O|0-0/.test(await q.locator('.baum .akt').first().innerText().catch(() => '')), name + ': Stellung aus dem Link fehlt');
    soll((await q.locator('.karte').count()) === 0, name + ': Willkommen verdeckt die geteilte Stellung');
    soll(await q.locator('main .cg-wrap.orientation-black').first().isVisible(), name + ': Brett nicht gedreht');
    soll((await q.locator('.tabs .tab').count()) === 1, name + ': leerer Tab bleibt daneben stehen');
    soll((await q.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, name + ': Seite ist zu breit');
    if (process.env.BILDER) await q.screenshot({ path: `${process.env.BILDER}/link-${name}.png` });
    // die Startseite bietet danach den Einstieg an
    await q.evaluate(() => (location.hash = 'start'));
    await q.locator('.einstieg form').first().waitFor();
    if (process.env.BILDER) await q.screenshot({ path: `${process.env.BILDER}/link-start-${name}.png` });
    soll(!f.length, f.join());
    await ctx.close();
  }
  return p;
};

// Leon 29.12.: Auswertung › Zeit, Ergebnisse nach Uhrzeit und Wochentag (Ortszeit), auch ohne Uhrzeiten der Züge
ABLAEUFE['Zeit: Ergebnisse nach Uhrzeit und Wochentag, schlechte Uhrzeit fällt auf'] = async () => {
  const partien = {};
  let z = 7;
  for (let i = 0; i < 480; i++) {
    z = (z * 48271) % 2147483647;
    const [tag, stunde] = [i >> 2, [10, 15, 19, 22][i % 4]];
    // Winterzeit in Berlin: eine Stunde vor UTC
    const zeit_ms = Date.UTC(2026, 0, 5 + (tag % 80), stunde - 1, tag >= 80 ? 30 : 0);
    partien['z' + i] = { id: 'z' + i, link: 'https://lichess.org/z' + i, zeit_ms, farbe: 'white', gegner: 'G' + i, gegnerElo: 1500, eigeneElo: 1500, ergebnis: z / 2147483647 < (stunde === 22 ? 0.2 : 0.55) ? '1-0' : i % 9 ? '0-1' : '1/2-1/2', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5', evals: null, uhr: null, tc: '180+0' };
  }
  let p;
  for (const geraet of [PC, IPHONE]) {
    await p?.context().close();
    p = await seite({ geraet: { ...geraet, timezoneId: 'Europe/Berlin' }, kv: { games: { partien, letzte_partie_ms: Date.UTC(2026, 3, 1) }, 'lichess-name': 'Test', 'lc-autostart': false } });
    await gehe(p, 'games/tab-time');
    const sz = p.locator('.sz');
    await sz.getByText('Wann du spielst').waitFor();
    const satz = flach(await sz.locator('.satz').innerText());
    soll(/^21–24 Uhr: \d+ Punkte je 100 Partien weniger als sonst$/.test(satz), 'Aussage: ' + satz);
    soll((await sz.locator('.gt').first().locator('.zeile').count()) === 4, 'Uhrzeiten stimmen nicht');
    soll((await sz.locator('.gt').nth(1).locator('.zeile').first().innerText()).startsWith('Montag'), 'Woche beginnt nicht am Montag');
    await sz.scrollIntoViewIfNeeded();
    soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'Seite ist zu breit');
    if (process.env.BILDER) await sz.screenshot({ path: `${process.env.BILDER}/spielzeiten-${geraet === PC ? 'pc' : 'handy'}.png` });
    await sz.getByRole('button', { name: 'Tabelle' }).first().click();
    soll(/21–24 Uhr\s+120/.test(flach(await sz.locator('table').first().innerText())), 'Tabelle: ' + (await sz.locator('table').first().innerText()));
    // Serien darunter; das Datum öffnet die Partie im Analysebrett
    const sr = p.locator('.sr');
    soll(/Aktuell .*Längste Siegesserie \d+ Siege in Folge .*Längste Niederlagenserie \d+ Niederlagen in Folge/.test(flach(await sr.innerText())), 'Serien: ' + flach(await sr.innerText()));
    if (process.env.BILDER) await sr.screenshot({ path: `${process.env.BILDER}/serien-${geraet === PC ? 'pc' : 'handy'}.png` });
    const erste = sr.locator('dd a').first();
    const gegner = await erste.getAttribute('title');
    await erste.click();
    await p.locator('.tabs .tab.akt', { hasText: gegner }).waitFor();
    if (geraet === PC) soll(!p.fehler.length, p.fehler.join());
  }
  return p;
};

// Leon 28.12.: Datenbankverwaltung – Turnierpartien per PGN und von Hand, Filter, Löschen mit Papierkorb, weitere Datenbanken
ABLAEUFE['Datenbank: PGN hochladen, von Hand eingeben, ändern, filtern, löschen, zurückholen'] = async () => {
  const kopf = (o) => Object.entries(o).map(([k, v]) => `[${k} "${v}"]`).join('\n');
  const TURNIER = [
    kopf({ Event: 'Bezirksliga', Site: 'Köln', Date: '2026.11.08', Round: '3', White: 'Beispiel, Anna', Black: 'Muster, Max', Result: '1-0', WhiteElo: 1712, BlackElo: 1650, TimeControl: '5400+30' }) + '\n\n1. e4 e5 2. Nf3 (2. f4 exf4) 2... Nc6 { gut } 3. Bb5 a6 1-0\n',
    kopf({ Event: 'Vereinsblitz', Date: '2026.12.01', White: 'Schmidt, Eva', Black: 'Beispiel, Anna', Result: '1/2-1/2' }) + '\n\n1. d4 d5 2. c4 e6 1/2-1/2\n',
    kopf({ Event: 'Fremd', Date: '2026.12.02', White: 'X', Black: 'Y', Result: '1-0' }) + '\n\n1. c4 e5 1-0\n',
  ].join('\n');
  const li = { id: 'spielaaa', link: 'https://lichess.org/spielaaa', zeit_ms: Date.now(), farbe: 'white', gegner: 'Onlinegegner', ergebnis: '1-0', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5 Nf3', evals: null, uhr: null, tc: '180+0' };
  for (const geraet of [PC, IPHONE]) {
    const netz = (u) => (u.pathname.endsWith('.tsv') ? { text: 'eco\tname\tpgn\nC60\tRuy Lopez\t1. e4 e5 2. Nf3 Nc6 3. Bb5\n' } : undefined);
    const p = await seite({ geraet, netz, kv: { games: { partien: { spielaaa: li }, letzte_partie_ms: li.zeit_ms }, 'lichess-name': 'Test', 'lc-autostart': false } });
    const bild = async (n) => {
      soll((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, n + ': Seite ist zu breit');
      if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/db-${n}-${geraet === PC ? 'pc' : 'handy'}.png` });
    };
    const kv = (k) => p.evaluate((k) => new Promise((ok, nein) => {
      const r = indexedDB.open('horsey-analytics');
      r.onerror = nein;
      r.onsuccess = () => {
        const q = r.result.transaction('kv').objectStore('kv').get(k);
        q.onsuccess = () => { r.result.close(); ok(q.result); };
      };
    }), k);
    const o = p.locator('.dlg');
    const zeilen = (n, was) => bis(async () => (await o.locator('tbody tr').count()) === n, `${was}: nicht ${n} Partien`);
    const hinzu = async (was) => {
      await o.getByRole('button', { name: /^Hinzufügen/ }).click();
      await o.getByRole('button', { name: was }).click();
    };
    await gehe(p, 'analysis/games');
    await zeilen(1, 'Anfang');
    await hinzu('PGN hochladen oder einfügen');
    await o.locator('input[type=file]').setInputFiles({ name: 'verein.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from(TURNIER) });
    await o.getByText('3 Partien gefunden').waitFor();
    soll(await o.getByRole('button', { name: /Partien? hinzufügen/ }).isDisabled(), 'ohne Namen darf nichts dazukommen');
    await o.getByLabel(/Beispiel, Anna/).check();
    await o.getByText('1 ohne dich bleiben draußen').waitFor();
    await bild('1-hinzu');
    await o.getByRole('button', { name: '2 Partien hinzufügen' }).click();
    await p.getByText('2 Partien hinzugefügt.').waitFor();
    await p.getByRole('button', { name: 'OK', exact: true }).click();
    await zeilen(3, 'nach dem Hochladen');
    soll((await kv('analyses'))?.length === 1, 'Anmerkungen aus der PGN fehlen');
    const partien = Object.values((await kv('games')).partien);
    const bl = partien.find((g) => g.gegner === 'Muster, Max');
    soll(/Ruy Lopez/.test(bl.opening) && bl.tempo === 'Classical' && bl.gegnerElo === 1650, 'Partiedaten: ' + JSON.stringify(bl));
    await bild('2-liste');
    // zweimal dieselbe Datei: nichts doppelt, der Name ist gemerkt
    await hinzu('PGN hochladen oder einfügen');
    await o.locator('textarea').fill(TURNIER);
    await o.getByRole('button', { name: 'Weiter' }).click();
    soll(await o.getByLabel(/Beispiel, Anna/).isChecked(), 'Name nicht gemerkt');
    await o.getByRole('button', { name: '2 Partien hinzufügen' }).click();
    await p.getByText('2 waren schon da.').waitFor();
    await p.getByRole('button', { name: 'OK', exact: true }).click();
    await zeilen(3, 'nach dem zweiten Hochladen');
    // Filter nach Quelle und Turnier
    await o.getByRole('button', { name: /^Filter/ }).click();
    await o.getByLabel('Plattform').selectOption('eigen');
    await zeilen(2, 'selbst hinzugefügt');
    await o.getByLabel('Veranstaltung').selectOption('Bezirksliga');
    await zeilen(1, 'Bezirksliga');
    // Partiedaten ändern
    await o.getByRole('button', { name: 'Partiedaten ändern' }).click();
    const md = p.getByRole('dialog', { name: 'Partiedaten ändern' });
    await md.getByLabel('Veranstaltung').fill('Kreisliga');
    const felder = await md.locator('input').evaluateAll((l) => l.slice(0, 2).map((x) => x.value));
    soll(felder[1] === 'Kreisliga', 'Eingabe landet im falschen Feld: ' + JSON.stringify(felder));
    await bild('3-daten');
    await md.locator('button.primary').click();
    await bis(async () => Object.values((await kv('games')).partien).some((g) => g.meta?.event === 'Kreisliga'), 'Partiedaten nicht gespeichert');
    if (await o.getByRole('button', { name: 'Zurücksetzen' }).count()) await o.getByRole('button', { name: 'Zurücksetzen' }).click();
    await zeilen(3, 'ohne Filter');

    // von Hand
    await hinzu('Von Hand eingeben');
    await p.getByText('Gib die Züge auf dem Brett').waitFor();
    const fertig = p.getByRole('button', { name: 'Fertig: Partie speichern' });
    soll(await fertig.isDisabled(), 'leere Partie lässt sich speichern');
    const b = await p.locator('main cg-board:visible').first().boundingBox();
    const mitte = (f) => [b.x + (f.charCodeAt(0) - 96.5) * (b.width / 8), b.y + (8.5 - +f[1]) * (b.width / 8)];
    for (const f of ['d2', 'd4', 'd7', 'd5', 'c1', 'f4']) {
      await p.mouse.click(...mitte(f));
      await p.waitForTimeout(150);
      // erst weiter, wenn der Zug steht: Auf langsamen Rechnern gingen die nächsten Klicks sonst ins Leere
      const san = { d4: 'd4', d5: 'd5', f4: 'Lf4' }[f];
      if (san) await bis(async () => flach(await p.locator('main').innerText()).includes(san), 'Zug fehlt: ' + san);
    }
    await bild('4-hand');
    await fertig.click();
    const dlg = p.getByRole('dialog', { name: 'Als eigene Partie aufnehmen' });
    soll(await dlg.locator('button.primary').isDisabled(), 'ohne Farbe darf nicht gespeichert werden');
    await dlg.getByLabel('Deine Farbe').selectOption('black');
    soll((await dlg.getByLabel('Schwarz', { exact: true }).inputValue()) === 'Beispiel, Anna', 'eigener Name fehlt');
    await dlg.getByLabel('Weiß', { exact: true }).fill('Handgegner');
    await dlg.getByLabel('Ergebnis').selectOption('0-1');
    await dlg.locator('button.primary').click();
    await p.getByText('eigene Partie, speichert sich selbst').waitFor();
    const hand = Object.values((await kv('games')).partien).find((g) => g.gegner === 'Handgegner');
    soll(hand?.moves === 'd4 d5 Bf4' && hand.farbe === 'black' && hand.ergebnis === '0-1', 'von Hand: ' + JSON.stringify(hand));
    soll(await p.getByRole('button', { name: 'Löschen', exact: true }).first().isDisabled(), 'Züge nach dem Speichern noch löschbar');
    soll((await kv('analyses')).length === 1, 'Partie ohne Anmerkung liegt doppelt als Analyse');

    // Löschen, Papierkorb, Zurückholen
    await p.getByRole('button', { name: 'Datenbank öffnen' }).click();
    await zeilen(4, 'vor dem Löschen');
    await o.getByRole('button', { name: 'Auswählen' }).click();
    await o.locator('tbody tr', { hasText: 'Onlinegegner' }).click();
    await o.locator('tbody tr', { hasText: 'Schmidt' }).click();
    await bild('5-auswahl');
    await o.getByRole('button', { name: 'Löschen' }).click();
    await p.getByText('2 Partien aus der Datenbank löschen?').waitFor();
    await dialogOk(p, /^Löschen$/).catch(() => p.getByRole('button', { name: 'Löschen', exact: true }).last().click());
    await zeilen(2, 'nach dem Löschen');
    const g = await kv('games');
    soll(!g.partien.spielaaa && g.geloescht.spielaaa.weg, 'Löschen nicht vermerkt');
    await o.getByRole('button', { name: '2', exact: true }).click();
    await zeilen(2, 'Papierkorb');
    await o.locator('tbody tr', { hasText: 'Onlinegegner' }).click();
    await bild('6-papierkorb');
    await o.getByRole('button', { name: 'Zurückholen' }).click();
    await bis(async () => !!(await kv('games')).partien.spielaaa, 'nicht zurückgeholt');

    // weitere Datenbank: fremde Partien ansehen und öffnen
    await o.getByRole('tab', { name: 'Weitere Datenbanken' }).click();
    await o.locator('input[type=file]').setInputFiles({ name: 'fremd.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from(TURNIER) });
    await o.getByRole('button', { name: 'Einlesen' }).click();
    await p.getByRole('button', { name: 'OK', exact: true }).click();
    await zeilen(3, 'weitere Datenbank');
    await bild('7-weitere');
    await o.getByRole('button', { name: 'X – Y' }).click();
    await p.locator('.tabs .tab.akt', { hasText: 'X – Y' }).waitFor();
    soll(!p.fehler.length, p.fehler.join());
    await p.context().close();
  }
  return seite();
};

// Leon 27.12.: Der Haken lag beim Scrollen über der Überschrift, und in der englischen Ansicht stand „Schnellschach“
ABLAEUFE['Prognose: Titelleiste deckt den Inhalt ab, Grundlage in der Sprache der Ansicht'] = async () => {
  const partien = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ['p' + i, { id: 'p' + i, link: 'https://lichess.org/p' + i, zeit_ms: Date.now() - i * 1000, farbe: 'white', gegner: 'G' + i, gegnerElo: 1500, eigeneElo: 1500, ergebnis: i % 2 ? '1-0' : '0-1', tempo: i % 4 ? 'Blitz' : 'Rapid', plattform: 'lichess', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4', evals: [30, 30, 30, 30, 30, 30, 30], check: { status: 'ende', halbzuege: 5 } }]));
  const prognose = { version: 2, filterKey: 'blitz,rapid|1600,1800,2000', filterText: 'Lichess, Blitz, Schnellschach; Elo 1600, 1800, 2000', evals: {}, beste: {}, wurzel: {}, stats: {}, start: 52, ende: Object.fromEntries(Object.keys(partien).map((k) => [k, 55])) };
  const p = await seite({ kv: { lang: 'en', 'lc-autostart': false, games: { partien }, prognose } });
  await gehe(p, 'games/tab-forecast');
  await p.getByText('(Lichess, Blitz, Rapid; Elo 1600, 1800, 2000)').waitFor();
  soll(!/Schnellschach/.test(await p.locator('main').innerText()), 'deutscher Text in der englischen Ansicht');
  await p.evaluate(() => {
    const h = document.documentElement;
    h.classList.add('wco');
    for (const [k, v] of Object.entries({ '--tb-w': '1140px', '--tb-h': '33px' })) h.style.setProperty(k, v);
    const u = [...document.querySelectorAll('main h2, main h3')].find((e) => /winning chance after/.test(e.textContent));
    scrollBy(0, u.getBoundingClientRect().top - 6);
  });
  const oben = await p.evaluate(() => {
    const u = [...document.querySelectorAll('main h2, main h3')].find((e) => /winning chance after/.test(e.textContent)).getBoundingClientRect();
    const y = u.top + 10;
    const streifen = document.querySelector('.shell > .kopf');
    // von oben nach unten: Der deckende Streifen muss vor der Überschrift kommen
    const lage = document.elementsFromPoint(u.left + 150, y);
    return { y, grund: getComputedStyle(streifen).backgroundColor, davor: lage.indexOf(streifen) >= 0 && !lage.slice(0, lage.indexOf(streifen)).some((e) => /^H[23]$/.test(e.tagName)) };
  });
  if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/prognose-titelleiste.png` });
  soll(oben.y < 33 && oben.davor && oben.grund !== 'rgba(0, 0, 0, 0)', 'Überschrift scheint durch die Titelleiste: ' + JSON.stringify(oben));
  return p;
};

// Leon 27.12. (iPhone): Prozess-Fenster verdeckte die Leiste, die Drive-Meldung ließ sich nicht verkleinern, Export war nicht zu finden
for (const [name, geraet] of [['iPhone', IPHONE], ['Android', ANDROID]])
  ABLAEUFE[`Handy (${name}): Meldungen über der Leiste, verkleinern, Export nach der Partie`] = async () => {
    const drive = new DriveAttrappe();
    const p = await seite({ geraet, drive, ls: { ...DRIVE_LS, 'sp-stufe': '9', 'sp-zufall': '0' }, kv: generator({ anzahl: 500 }) });
    const bild = (n) => process.env.BILDER && p.screenshot({ path: `${process.env.BILDER}/${name}-${n}.png` });
    // Stand vom anderen Gerät holen
    const pc = await seite({ drive, ls: DRIVE_LS, kv: lernDaten('pc') });
    await gleicheAb(pc, drive);
    await pc.context().close();
    await gleicheAb(p, drive);
    const meldung = p.locator('.sync-meldung');
    await meldung.waitFor();
    // ein langer Lauf hält das Neuladen auf
    await gehe(p, 'generator');
    await p.getByRole('button', { name: 'Erzeugen', exact: true }).click();
    await p.locator('.schwebend').waitFor();
    await meldung.getByRole('button', { name: 'Neu laden' }).click();
    await p.getByText('Lädt neu, sobald nichts mehr läuft').waitFor();
    await gehe(p, 'trainer/play');
    const kasten = (s) => p.locator(s).boundingBox();
    const frei = async () => {
      const [e, n] = [await kasten('.ecke'), await kasten('nav')];
      soll(e.y + e.height <= n.y, 'Meldungen verdecken die Leiste: ' + JSON.stringify([e, n]));
    };
    await frei();
    await bild('meldung');
    await meldung.getByRole('button', { name: 'Verkleinern' }).click();
    soll((await meldung.count()) === 0, 'Meldung lässt sich nicht verkleinern');
    await frei();
    // das Ende der Seite lässt sich über die Meldungen hinaus schieben
    await p.evaluate(() => { for (const e of [document.documentElement, document.querySelector('.ansicht:not([hidden]) > .ed')]) e.scrollTop = 1e6; });
    const start = p.getByRole('button', { name: 'Neue Partie' });
    const [s, e] = [await start.boundingBox(), await kasten('.ecke')];
    soll(s.y + s.height <= e.y, 'Meldungen verdecken „Neue Partie“');
    await bild('klein');
    await start.click();
    await p.locator('.ed-m cg-board').scrollIntoViewIfNeeded();
    const feld = async (f) => {
      const b = await p.locator('.ed-m cg-board').boundingBox();
      await p.touchscreen.tap(b.x + ((f.charCodeAt(0) - 97 + 0.5) * b.width) / 8, b.y + ((8.5 - +f[1]) * b.height) / 8);
    };
    await feld('a2');
    await feld('a3');
    await bis(async () => (await p.locator('.sp-zuege .z').count()) === 2, 'kein Gegnerzug');
    await p.getByRole('button', { name: 'Aufgeben' }).click();
    const exp = p.getByRole('button', { name: 'Partie exportieren' });
    soll((await exp.innerText()).trim() === 'Exportieren', 'Export ohne Namen');
    await exp.scrollIntoViewIfNeeded();
    await bild('export');
    await exp.click();
    await p.getByRole('dialog').getByRole('button', { name: 'PDF', exact: true }).waitFor();
    await bild('dialog');
    if (name === 'iPhone') {
      // iOS druckt nicht aus Apps vom Homebildschirm: dort entsteht eine PDF-Datei
      await p.getByRole('dialog').getByRole('button', { name: 'PDF', exact: true }).click();
      await p.getByLabel('Figurinen').check();
      await p.getByRole('button', { name: 'PDF erstellen' }).click();
      const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Teilen oder drucken' }).click()]);
      const pdf = readFileSync(await d.path());
      if (process.env.BILDER) writeFileSync(`${process.env.BILDER}/partie.pdf`, pdf);
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const dok = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
      const text = (await (await dok.getPage(1)).getTextContent()).items.map((x) => x.str).join(' ');
      soll(/1\. \s*a3/.test(text) && /Rule-Bot Stufe 9/.test(text) && /0-1/.test(text), 'PDF-Inhalt: ' + text);
      await exp.click();
    }
    await p.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
    await p.locator('.sync-klein').click();
    await meldung.waitFor();
    return p;
  };

// Leon 29.12.: Die Zeit im Trainingsplan läuft nur, solange die App das aktive Fenster ist
ABLAEUFE['Trainingsplan: anderes Fenster davor hält die Zeit an'] = async () => {
  const d = new Date();
  const heute = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const p = await seite({
    kv: { trainingsplan: { an: true, uebertragen: false, buecher: [], seit: heute, zeit: 1, aufgaben: [{ id: 't', art: 'taktik', ziel: 60, zeitraum: 'tag', tage: [] }] } },
    // Playwright meldet jede Seite als aktiv, deshalb hier umschaltbar
    vorher: () => (document.hasFocus = () => !window.__davor),
  });
  await gehe(p, 'trainer/tactics');
  await p.waitForTimeout(500);
  await p.clock.install();
  await p.reload();
  await p.locator('.tabs').first().waitFor();
  await p.clock.runFor(1000);
  const sek = () => p.evaluate(() => new Promise((ok) => (indexedDB.open('horsey-analytics').onsuccess = (e) => (e.target.result.transaction('kv').objectStore('kv').get('plan-log').onsuccess = (x) => ok(Object.values(x.target.result ?? {})[0]?.['@taktik']?.sek ?? 0)))));
  const lauf = async (n) => {
    await p.clock.runFor(10000);
    await p.keyboard.press('Shift'); // zählt nur mit einer Eingabe während des Besuchs
    await p.clock.runFor((n - 10) * 1000);
    await p.clock.runFor(4000); // Speichern wartet 3 s
    await p.waitForTimeout(300);
    return sek();
  };
  const an = await lauf(90);
  soll(an >= 85, `aktive App: nur ${an} s gezählt`);
  await p.evaluate(() => (window.__davor = true));
  const davor = await lauf(90);
  soll(davor - an <= 5, `Fenster davor: ${davor - an} s gezählt`);
  await p.evaluate(() => (window.__davor = false));
  const wieder = await lauf(60);
  soll(wieder - davor >= 55, `wieder aktiv: nur ${wieder - davor} s gezählt`);
  return p;
};

// Leon 30.12.: „Jetzt üben“ führt zur nächsten Aufgabe im Plan, wenn die Eröffnungen erledigt sind
ABLAEUFE['Startseite: „Jetzt üben“ führt nach den Eröffnungen zur nächsten Aufgabe im Plan'] = async () => {
  const d = new Date();
  const heute = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const auf = (id, art, ziel) => ({ id, art, ziel, zeitraum: 'tag', tage: [] });
  let p;
  for (const geraet of [IPHONE, PC]) {
    if (p) await p.context().close();
    p = await seite({
      geraet,
      kv: {
        trainingsplan: { an: true, uebertragen: false, buecher: [], seit: heute, zeit: 1, aufgaben: [auf('e', 'eroeffnungen', 15), auf('t', 'taktik', 20)] },
        'plan-log': { [heute]: { '@eroeffnungen': { sek: 900 }, '@taktik': { sek: 300 } } },
      },
    });
    await gehe(p, 'start');
    await bis(async () => /noch 15 Min/.test(await p.locator('.hkopf').innerText()), 'nächste Aufgabe steht nicht oben');
    if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/plan-weiter-${geraet === PC ? 'pc' : 'handy'}.png` });
    await p.locator('.gross', { hasText: 'Jetzt üben' }).click();
    await bis(() => p.evaluate(() => location.hash.startsWith('#trainer/tactics')), 'führt nicht zur Taktik');
  }
  // Ansicht mit Spalten: derselbe Knopf
  await p.evaluate(() => localStorage.setItem('op-gruppe', 'dar'));
  await gehe(p, 'settings');
  await p.locator('.st-ansicht').selectOption('spalten');
  await bis(() => p.locator('.einst').getByText('Gespeichert').first().isVisible(), 'nicht gespeichert');
  await gehe(p, 'start');
  await p.locator('.sp a.los.button').click();
  await bis(() => p.evaluate(() => location.hash.startsWith('#trainer/tactics')), 'Spalten: führt nicht zur Taktik');
  // Taktik auch geschafft: wieder die Eröffnungen
  await gehe(p, 'start');
  await p.locator('.ph li', { hasText: 'Taktik' }).locator('input[type=checkbox]').click();
  await bis(async () => (await p.locator('.sp a.los.button[href="#trainer/tactics"]').count()) === 0, 'zeigt auf eine erledigte Aufgabe');
  return p;
};

// Leon 30.12.: kein Popup nach dem Eröffnungstraining. Nach dem (Neu-)Laden galt alles als „schon vorher geschafft“,
// was bei der ersten Gutschrift fertig war, also auch ein Ziel, das genau mit dieser ersten Minute erreicht wurde
ABLAEUFE['Trainingsplan: Meldung auch, wenn das Ziel in der ersten Minute nach dem Laden erreicht wird'] = async () => {
  const d = new Date();
  const heute = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const p = await seite({
    kv: {
      trainingsplan: { an: true, uebertragen: false, buecher: [], seit: heute, zeit: 1, aufgaben: [{ id: 'e', art: 'eroeffnungen', ziel: 15, zeitraum: 'tag', tage: [] }, { id: 't', art: 'taktik', ziel: 5, zeitraum: 'tag', tage: [] }] },
      'plan-log': { [heute]: { '@eroeffnungen': { sek: 14.5 * 60 }, '@taktik': { sek: 300 } } },
    },
  });
  await gehe(p, 'trainer/openings');
  await p.waitForTimeout(500);
  await p.clock.install();
  const ueben = async () => {
    await p.reload();
    await p.locator('.tabs').first().waitFor();
    await p.clock.runFor(10000);
    await p.keyboard.press('Shift');
    await p.clock.runFor(56000);
  };
  await ueben();
  const karte = p.locator('.pm .karte');
  await karte.first().waitFor({ timeout: 5000 * LANGSAM });
  soll((await karte.count()) === 1 && /Eröffnungen/.test(await karte.innerText()), 'nur die eben geschaffte Aufgabe melden: ' + (await karte.allInnerTexts()).join(' | '));
  // bleibt eine Minute stehen, dann weg (das Speichern nach 3 s ist damit auch durch)
  await p.clock.runFor(45000);
  soll((await karte.count()) === 1, 'Meldung verschwindet zu früh');
  await p.clock.runFor(20000);
  await bis(async () => !(await karte.count()), 'Meldung bleibt stehen');
  await p.waitForTimeout(300);
  // nach dem nächsten Laden ist sie schon geschafft: keine zweite Meldung
  await ueben();
  await p.waitForTimeout(300);
  soll(!(await karte.count()), 'meldet nach dem Neuladen noch einmal');
  return p;
};

// ---- Prüfung vom 30.12., Funde 11 bis 18: nichts scheitert mehr stumm
/** Fehler von Speicher und Dateien auf Abruf: window.__voll (true oder Zahl der noch erlaubten Schreibvorgänge), sonst localStorage */
const STOERUNG = () => {
  const lies = (k, n) => {
    const f = localStorage.getItem(k);
    return f && new RegExp(f).test(n);
  };
  const { put, get } = IDBObjectStore.prototype;
  IDBObjectStore.prototype.put = function (v, k) {
    if (window.__voll === true || (typeof window.__voll === 'number' && window.__voll-- <= 0)) throw new DOMException('voll', 'QuotaExceededError');
    return put.call(this, v, k);
  };
  IDBObjectStore.prototype.get = function (k) {
    if (lies('__lesen', k)) throw new DOMException('kaputt', 'DataError');
    return get.call(this, k);
  };
  const { getFile, createWritable } = FileSystemFileHandle.prototype;
  FileSystemFileHandle.prototype.getFile = function () {
    return lies('__datei', this.name) ? Promise.reject(new DOMException('nicht lesbar', 'NotReadableError')) : getFile.call(this);
  };
  FileSystemFileHandle.prototype.createWritable = function (...a) {
    return lies('__schreiben', this.name) ? Promise.reject(new DOMException('kein Platz', 'QuotaExceededError')) : createWritable.apply(this, a);
  };
};
const ausDb = (p, k) =>
  p.evaluate((k) => new Promise((ok) => {
    const r = indexedDB.open('horsey-analytics');
    r.onsuccess = () => {
      const s = r.result.transaction('kv').objectStore('kv');
      const q = k ? s.get(k) : s.getAllKeys();
      q.onsuccess = () => (r.result.close(), ok(q.result));
    };
  }), k);
const meldungen = (p) => p.locator('.dm');
const loesungKnopf = (p) => p.getByRole('button', { name: 'Lösung zeigen' });
const aufloesen = async (p) => {
  // solange die Züge davor ablaufen, nimmt der Trainer nichts an
  await bis(async () => {
    if (await loesungKnopf(p).isVisible()) await loesungKnopf(p).click();
    await p.waitForTimeout(100);
    return !(await loesungKnopf(p).isVisible());
  }, 'Lösung kommt nicht');
};
const naechsteKarte = async (p) => {
  await p.locator('.tr-r button.primary:visible').first().click();
  await loesungKnopf(p).waitFor();
};

ABLAEUFE['Zwei Fenster: der Lernstand beider bleibt'] = async () => {
  const a = await seite();
  await gehe(a, 'trainer/openings');
  await loesungKnopf(a).waitFor();
  const b = await a.context().newPage();
  await b.goto(url + '#trainer/openings');
  await loesungKnopf(b).waitFor();
  const karten = async () => Object.keys((await ausDb(a, 'trainer'))?.karten ?? {}).length;
  for (let i = 1; i <= 3; i++) {
    await aufloesen(a);
    await bis(async () => (await karten()) === i, `Antwort ${i} nicht gespeichert`);
    await naechsteKarte(a);
  }
  await aufloesen(b);
  await b.waitForTimeout(500);
  soll((await karten()) === 3, 'das zweite Fenster hat Antworten überschrieben: ' + (await karten()));
  return a;
};
ABLAEUFE['Speicher voll: Trainer läuft weiter, Meldung mit „Platz schaffen“'] = async () => {
  const p = await seite({ vorher: STOERUNG, kv: { 'ex|alt': { t: 1 }, 'wiki|alt': 'x' } });
  await gehe(p, 'trainer/openings');
  await p.getByRole('button', { name: 'Lösung zeigen' }).waitFor();
  await p.evaluate(() => (window.__voll = true));
  await aufloesen(p);
  await meldungen(p).getByText('Speichern fehlgeschlagen').waitFor();
  if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/voll.png` });
  await meldungen(p).getByRole('button', { name: 'Platz schaffen' }).click();
  await meldungen(p).getByText('Platz ist geschaffen').waitFor();
  soll(!(await ausDb(p)).some((k) => /^(ex|wiki)\|alt/.test(k)), 'Zwischenspeicher nicht geleert');
  // wieder Platz: Die nächste Antwort speichert die vorige mit, die Meldung geht
  await p.evaluate(() => (window.__voll = false));
  await naechsteKarte(p);
  await aufloesen(p);
  await bis(async () => Object.keys((await ausDb(p, 'trainer'))?.karten ?? {}).length === 2, 'erste Antwort verloren');
  await bis(async () => !(await meldungen(p).count()), 'Meldung bleibt');
  return p;
};
ABLAEUFE['Speicher voll beim Start: Partien erscheinen trotzdem'] = async () => {
  const p = await seite({ vorher: `(${STOERUNG})(); window.__voll = !!localStorage.getItem('voll');`, kv: { 'lichess-name': 'Test', 'lc-autostart': true } });
  await p.evaluate(() => localStorage.setItem('voll', '1'));
  let versuche = 0; // der Partien-Check beim Start speichert auch, wenn er scheitert
  p.on('console', (m) => (versuche += m.text().includes('(schreiben, games)') ? 1 : 0));
  await p.reload();
  await gehe(p, 'games');
  await bis(() => versuche > 0, 'Partien nicht gespeichert', 15000);
  await p.waitForTimeout(500);
  await meldungen(p).getByText('Speichern fehlgeschlagen').waitFor();
  await bis(async () => /Partien laden/.test(await p.locator('main').innerText()), 'Auswertung bleibt leer', 10000);
  soll(!p.fehler.some((x) => /voll/.test(x)), 'unbehandelter Schreibfehler: ' + p.fehler);
  return p;
};
ABLAEUFE['Speicher voll: Analyse gilt nicht als gespeichert'] = async () => {
  const p = await seite({ vorher: STOERUNG });
  await gehe(p, 'analysis');
  await p.waitForTimeout(800);
  await p.evaluate(() => (window.__voll = true));
  await p.keyboard.press('Control+s');
  await p.locator('.dlg input').first().fill('Meine Analyse');
  await p.locator('.dlg button', { hasText: 'Speichern' }).click();
  await meldungen(p).getByText('Speichern fehlgeschlagen').waitFor();
  p.fehler = p.fehler.filter((x) => !/voll/.test(x));
  return p;
};
ABLAEUFE['Wiederherstellen: ganz oder gar nicht'] = async () => {
  const p = await seite({ vorher: STOERUNG, kv: { trainer: { karten: { 'taktik|alt': { zuletzt: 1 } } }, 'ex|alt': { t: 1 } }, ls: { meins: 'alt' } });
  await gehe(p, 'settings');
  await p.getByText('Abgleich, alte Daten & App').first().click();
  const db = [['lang', 'de'], ['repertoire-intern', 'Repertoires'], ['trainer', { karten: { 'taktik|neu': { zuletzt: 2 } } }], ['stufe-x', 1]];
  const datei = { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'horsey-analytics-sicherung', version: 1, zeit: Date.now(), db, ls: [['init', '1'], ['willkommen', '1'], ['ansicht-profile', '["alles"]'], ['meins', 'neu']], dateien: [] })) };
  const laden = async () => {
    await p.locator('input[type=file][accept*="gz"]').nth(1).setInputFiles(datei);
    await p.locator('.dlg button', { hasText: 'Ersetzen' }).click();
  };
  const stand = async () => [Object.keys((await ausDb(p, 'trainer')).karten).join(), await p.evaluate(() => localStorage.getItem('meins')), (await ausDb(p)).includes('stufe-x')].join('|');
  await p.evaluate(() => (window.__voll = 2));
  await laden();
  await p.getByText('Es wurde nichts geändert').waitFor();
  soll((await stand()) === 'taktik|alt|alt|false', 'halber Stand: ' + (await stand()));
  await p.evaluate(() => (window.__voll = false));
  await Promise.all([p.waitForEvent('load'), laden()]);
  soll((await stand()) === 'taktik|neu|neu|true', 'nicht wiederhergestellt: ' + (await stand()));
  soll((await ausDb(p)).includes('ex|alt') && (await ausDb(p, 'lichess-token')) === 'test', 'Zwischenspeicher oder Anmeldung weg');
  return p;
};
ABLAEUFE['Wiederherstellen: scheitert das zweite Profil, bekommt auch das erste seinen Stand zurück; eigener Ordner → ZIP'] = async () => {
  const p = await seite({ kv: lernDaten('a') });
  await profilDazu(p, 'b', 'Verein');
  const db = (n) => Object.entries(lernDaten(n));
  const inhalt = { format: 'horsey-analytics-sicherung', version: 2, zeit: 1, aktiv: 'b', global: [['lang', 'de']], ls: [['willkommen', '1'], ['init', '1'], ['ansicht-profile', '["alles"]']], profile: [{ id: 'standard', name: 'A', db: db('neuA'), dateien: [{ pfad: 'Weiß.pgn', text: 'anders' }, { pfad: 'Neu.pgn', text: PGN }], ordner: 'Repertoires' }, { id: 'b', name: 'B', db: [...db('neuB'), ['stoer', 1]], dateien: [], ordner: 'Repertoires b' }] };
  const f = { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(inhalt)) };
  // eigener Ordner im Standardprofil
  await p.evaluate(async () => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Repertoires');
    await new Promise((ok) => {
      const r = indexedDB.open('horsey-analytics');
      r.onsuccess = () => {
        const tx = r.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(d, 'repertoire-dir');
        tx.oncomplete = () => (r.result.close(), ok());
      };
    });
  });
  const z = await sicherungZeile(p);
  await p.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (v, k) {
      if (k === 'stoer') throw new DOMException('voll', 'QuotaExceededError');
      return put.call(this, v, k);
    };
  });
  await z.locator('input[type=file]').setInputFiles(f);
  await p.locator('.dlg button', { hasText: 'Ersetzen' }).click();
  await p.getByText('Es wurde nichts geändert').waitFor();
  const [a, b] = [await profilDaten(p, 'standard'), await profilDaten(p, 'b')];
  soll(a.karten.join() === 'white|a' && b.karten.join() === 'white|b', 'halber Stand: ' + JSON.stringify([a, b]));
  await p.reload();
  await (await sicherungZeile(p)).locator('input[type=file]').setInputFiles(f);
  const [zip] = await Promise.all([p.waitForEvent('download'), p.locator('.dlg button', { hasText: 'Ersetzen' }).click()]);
  await Promise.all([p.waitForEvent('load'), p.locator('.dlg', { hasText: 'ZIP' }).getByRole('button', { name: 'OK' }).click()]);
  await p.waitForTimeout(500);
  soll(/\.zip$/.test(zip.suggestedFilename()) && readFileSync(await zip.path()).includes('Neu.pgn'), 'kein ZIP: ' + zip.suggestedFilename());
  soll((await datei(p, 'Weiß.pgn')) !== 'anders' && (await profilDaten(p, 'standard')).karten.join() === 'white|neuA', 'eigener Ordner überschrieben');
  return p;
};
ABLAEUFE['Sicherungskopie scheitert: Optionen und Meldung sagen es, keine leere Datei bleibt'] = async () => {
  const p = await seite({ vorher: STOERUNG, ls: { __schreiben: 'pgn.bak$' } });
  await gehe(p, 'settings');
  await p.getByText('Sicherungskopien der Repertoires').first().click();
  const k = p.getByRole('button', { name: 'Jetzt sichern' });
  await k.click();
  await k.locator('..').getByText('Sicherungskopie fehlgeschlagen: Weiß').waitFor();
  await meldungen(p).getByText('Sicherungskopie fehlgeschlagen: Weiß').waitFor();
  const dateien = () => p.evaluate(async () => {
    const alle = [];
    const lauf = async (d) => {
      for await (const [n, h] of d.entries()) h.kind === 'directory' ? await lauf(h) : alle.push(n);
    };
    await lauf(await navigator.storage.getDirectory());
    return alle.filter((n) => n.endsWith('.bak')).length;
  });
  soll((await dateien()) === 0, 'leere Sicherung bleibt liegen');
  await p.evaluate(() => localStorage.removeItem('__schreiben'));
  await k.click();
  await k.locator('..').getByText('1 neue Sicherung').waitFor();
  soll((await dateien()) === 1 && !(await meldungen(p).count()), 'nach Erfolg stimmt etwas nicht');
  return p;
};
ABLAEUFE['Unlesbares: Repertoire-Datei, Partien und ungültige Züge werden genannt'] = async () => {
  const zwei = '[Event "Z"]\n\n1. d4 d5 2. c4 e6 3. Ke3 Nf6 *\n';
  const p = await seite({ vorher: STOERUNG, dateien: { 'Zwei.pgn': zwei }, ls: { __datei: '^Zwei' } });
  await gehe(p, 'trainer/openings');
  await meldungen(p).getByText('Nicht lesbar: Zwei').waitFor();
  if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/unlesbar.png` });
  await p.evaluate(() => localStorage.setItem('__datei', ''));
  await p.reload();
  await gehe(p, 'editor');
  await p.locator('.nk-b, .ed').first().waitFor();
  if (!(await p.getByText('Ungültige Züge in dieser Datei: 1 (Ke3)').count())) await p.locator('select', { has: p.locator('option', { hasText: 'Zwei' }) }).first().selectOption({ label: 'Zwei' });
  await p.getByText('Ungültige Züge in dieser Datei: 1 (Ke3)').first().waitFor();
  soll(!(await meldungen(p).count()), 'Meldung bleibt, obwohl alles lesbar ist');
  await p.evaluate(() => localStorage.setItem('__lesen', '^games$'));
  await p.reload();
  await gehe(p, 'games');
  await meldungen(p).getByText('Gespeicherte Daten nicht lesbar').waitFor();
  p.fehler = p.fehler.filter((x) => !/kaputt/.test(x));
  return p;
};
ABLAEUFE['Startseite: Erinnerung an die Komplett-Sicherung, „Später“ und „Jetzt sichern“'] = async () => {
  const vor = (tage) => String(Date.now() - tage * 86400000);
  const p = await seite({ ls: { 'ks-erster-start': vor(5) } });
  await gehe(p, 'start');
  const karte = meldungen(p).filter({ hasText: 'noch nie gesichert' });
  await karte.waitFor();
  if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/erinnerung.png` });
  await gehe(p, 'trainer/openings');
  soll(!(await meldungen(p).count()), 'Erinnerung auch außerhalb der Startseite');
  await gehe(p, 'start');
  await karte.getByRole('button', { name: 'Später' }).click();
  await p.reload();
  await p.waitForTimeout(800);
  soll(!(await meldungen(p).count()), '„Später“ wirkt nicht');
  await p.evaluate((z) => (localStorage.setItem('ks-spaeter', '0'), localStorage.setItem('ks-zuletzt', z)), vor(9));
  await p.reload();
  const [d] = await Promise.all([p.waitForEvent('download'), meldungen(p).getByRole('button', { name: 'Jetzt sichern' }).click()]);
  soll(/Sicherung/.test(d.suggestedFilename()), 'keine Datei');
  await bis(async () => !(await meldungen(p).count()), 'Erinnerung bleibt nach dem Sichern');
  return p;
};

// ---- Prüfung vom 31.12.: Ausfälle (kein Internet, Lichess, Google) und ältere Safari-Fassungen
/** Fremde Dienste sind weg (WLAN ohne Internet: navigator.onLine bleibt true) */
const OHNE_NETZ = () => undefined;
ABLAEUFE['Ausfall: Drive leitet ohne Internet nicht zu Google weiter und nennt den Grund'] = async () => {
  const drive = new DriveAttrappe();
  const alt = String(Date.now() - 3 * 86400000);
  const p = await seite({ netz: OHNE_NETZ, ls: { ...DRIVE_LS, 'drive-token': JSON.stringify({ token: 'x', ablauf: 1 }), 'drive-profile': JSON.stringify({ standard: { datei: 'horsey-abgleich.json.gz', zuletzt: +alt } }) } });
  let weg = 0;
  p.on('request', (r) => r.url().startsWith('https://accounts.google.com') && weg++);
  await p.reload();
  await p.waitForTimeout(1500);
  await gehe(p, 'settings');
  await p.evaluate(() => { localStorage.setItem('op-gruppe', 'web'); dispatchEvent(new Event('op-gruppe')); });
  await p.getByRole('button', { name: 'Jetzt abgleichen' }).click();
  await p.getByText('Keine Verbindung zu Google').first().waitFor();
  soll(!weg && p.url().startsWith(url), 'zu Google weitergeleitet');
  // Google ist wieder da: jetzt darf die Anmeldung kommen
  await p.context().route('https://www.googleapis.com/**', (r) => drive.antworten(r));
  await p.context().route('https://accounts.google.com/**', (r) => r.fulfill({ body: 'Anmeldung' }));
  await p.getByRole('button', { name: 'Jetzt abgleichen' }).click();
  await p.getByText('Anmeldung').waitFor();
  return p;
};
ABLAEUFE['Ausfall: Safari vor 26 legt Repertoires an'] = async () => {
  const p = await seite({ vorher: () => { if (localStorage.getItem('alt')) delete FileSystemFileHandle.prototype.createWritable; } });
  await p.evaluate(() => localStorage.setItem('alt', '1'));
  await p.reload();
  soll((await p.evaluate(() => 'createWritable' in FileSystemFileHandle.prototype)) === false, 'createWritable noch da');
  await gehe(p, 'editor');
  await p.locator('.nk-b, .ed').first().waitFor();
  const neu = p.locator('.am-inhalt').getByRole('button', { name: '+ Repertoire' });
  await p.locator('.am-knopf').click();
  await neu.click();
  await p.locator('.dlg input').fill('Alt');
  await p.locator('.dlg .primary').click();
  await p.locator('.dlg button', { hasText: 'Weiß' }).click();
  await bis(async () => /\[Event "Alt"\]/.test((await datei(p, 'Alt.pgn')) ?? ''), 'Repertoire nicht angelegt');
  return p;
};
ABLAEUFE['Ausfall: Stockfish nicht zu laden, sagt es und läuft nach „Erneut versuchen“'] = async () => {
  const p = await seite({ leer: false });
  let zu = true;
  await p.context().route('**/engine/*.wasm', (r) => (zu ? r.abort() : r.continue()));
  await p.reload();
  await gehe(p, 'analysis');
  await p.getByRole('tab', { name: 'Stockfish' }).or(p.getByRole('button', { name: 'Stockfish', exact: true })).first().click();
  await p.getByText('Keine Verbindung zu Stockfish').first().waitFor();
  zu = false;
  await p.waitForTimeout(2100);
  await p.getByRole('main').getByRole('button', { name: 'Erneut versuchen' }).click();
  await p.getByText('Keine Verbindung zu Stockfish').first().waitFor({ state: 'detached' });
  await bis(async () => !(await p.getByText('Stockfish wird geladen').count()), 'lädt noch immer');
  p.fehler = [];
  return p;
};
ABLAEUFE['Ausfall: Lichess antwortet nicht, Partien von Chess.com kommen trotzdem'] = async () => {
  const cc = (i) => ({ url: 'https://www.chess.com/game/live/' + i, rules: 'chess', time_class: 'blitz', end_time: Math.round(Date.now() / 1000) - i * 3600, white: { username: 'ich', result: i % 3 ? 'win' : 'resigned' }, black: { username: 'er', result: i % 3 ? 'resigned' : 'win' }, pgn: '[Event "x"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0' });
  const jetzt = new Date();
  const m = `https://api.chess.com/pub/player/ich/games/${jetzt.getUTCFullYear()}/${String(jetzt.getUTCMonth() + 1).padStart(2, '0')}`;
  const netz = (u) => {
    if (u.pathname.endsWith('/games/archives')) return { archives: [m] };
    if (u.href === m) return { games: Array.from({ length: 12 }, (_, i) => cc(i + 1)) };
  };
  // Einstieg
  const q = await seite({ netz, kv: { 'lichess-token': '', 'repertoire-intern': false } });
  await gehe(q, 'start');
  const f = q.locator('.einstieg form').first();
  await f.waitFor();
  await f.locator('input').nth(0).fill('ich');
  await f.locator('input').nth(1).fill('ich');
  await f.locator('.primary').click();
  await q.getByText(/Von Lichess kamen keine Partien: Keine Verbindung zu Lichess/).waitFor({ timeout: 30000 * LANGSAM });
  soll(!q.fehler.length, q.fehler.join());
  await q.context().close();
  // Partien-Check
  const p = await seite({ netz, kv: { 'lichess-name': 'ich', 'chesscom-name': 'ich', 'lc-autostart': false } });
  await gehe(p, 'games');
  await p.locator('.pruefen:visible').first().click();
  await p.getByText('Keine Verbindung zu Lichess').first().waitFor({ timeout: 30000 * LANGSAM });
  await bis(async () => Object.keys((await profilDaten(p, 'standard')).partien).length === 12, 'Chess.com fehlt');
  return p;
};

// ---------- Wiederholungszeiten (Prüfung vom 31.12.)
const eintrag = (p, k) => p.evaluate((k) => new Promise((ok) => { const r = indexedDB.open('horsey-analytics'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get(k); g.onsuccess = () => (r.result.close(), ok(g.result)); }; }), k);
const eintragSetzen = (p, k, v) => p.evaluate(([k, v]) => new Promise((ok) => { const r = indexedDB.open('horsey-analytics'); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => (r.result.close(), ok()); }; }), [k, v]);
const epdNach = (sans) => {
  const q = Chess.default();
  for (const s of sans) q.play(parseSan(q, s));
  return makeFen(q.toSetup()).split(' ').slice(0, 4).join(' ');
};
const OHNE_TAG = { datum: '2020-01-01', neu: 0, richtig: 0, falsch: 0 };
ABLAEUFE['Eröffnungen: Falsches kommt nach einer Minute wieder, am nächsten Tag geht es ohne Neuladen weiter'] = async () => {
  const p = await seite({ kv: { 'trainer-settings': { rating: false, newPerDay: 1, vorspielen: 'aus', haeufigZuerst: false } } });
  await p.clock.install();
  await p.reload();
  await gehe(p, 'trainer/openings');
  const kasten = p.locator('.kasten:visible').filter({ has: p.locator('.gross') }).first();
  const zeigen = p.getByRole('button', { name: 'Lösung zeigen' });
  await zeigen.click();
  await p.waitForTimeout(400);
  await p.keyboard.press('Space');
  await kasten.getByText('Falsch Gespieltes kommt gleich').waitFor();
  soll(!(await p.getByText('für heute geschafft').count()), '„geschafft“, obwohl gleich eine wiederkommt');
  await p.clock.fastForward(70e3);
  await zeigen.waitFor();
  // richtig beantworten: für heute fertig, morgen fällig samt einer neuen
  const r = await p.locator('cg-board:visible').first().boundingBox();
  for (const [x, y] of [[4.5, 6.5], [4.5, 4.5]]) await p.mouse.click(r.x + (r.width * x) / 8, r.y + (r.height * y) / 8);
  await p.waitForTimeout(400);
  await p.keyboard.press('Space');
  await p.getByText('für heute geschafft').waitFor();
  await p.clock.fastForward(24 * 3600e3);
  await zeigen.waitFor();
  await p.getByText('noch 2 heute').waitFor();
  return p;
};
ABLAEUFE['Eröffnungen: geänderter Repertoirezug kommt wieder dran, der alte Lernstand bleibt bis zur Antwort'] = async () => {
  const s = Date.now() / 1000;
  const K = { intervall: 50, ease: 2.5, richtig: 5, falsch: 0, faellig: s + 50 * 86400, zuletzt: s };
  const k = 'white|' + epdNach(['e4', 'e5']);
  const p = await seite({ kv: { trainer: { karten: { ['white|' + epdNach([])]: K, [k]: { ...K } }, tag: OHNE_TAG }, 'trainer-settings': { newPerDay: 0, haeufigZuerst: false, vorspielen: 'aus' } } });
  // Die Startseite trägt die Züge zu alten Karten nach
  await gehe(p, 'start');
  await bis(async () => (await eintrag(p, 'trainer')).karten[k].zuege?.includes('g1f3'), 'Zug nicht nachgetragen');
  await p.evaluate(async () => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Repertoires');
    const w = await (await d.getFileHandle('Weiß.pgn')).createWritable();
    await w.write('[Event "W"]\n[Orientation "white"]\n\n1. e4 e5 2. d4 *\n');
    await w.close();
  });
  await p.reload();
  await gehe(p, 'trainer/openings');
  await p.getByText('noch 1 heute').waitFor();
  soll((await eintrag(p, 'trainer')).karten[k].intervall === 50, 'Lernstand schon vor der Antwort geändert');
  return p;
};
ABLAEUFE['Startseite zählt gelöschte Taktik nicht als fällig'] = async () => {
  const K = { intervall: 1, ease: 2.5, richtig: 1, falsch: 0, faellig: 100, zuletzt: Date.now() / 1000 - 9e4 };
  const p = await seite({ kv: { trainer: { karten: { ['white|' + epdNach([])]: K, 'taktik|weg': K }, tag: OHNE_TAG }, tactics: { partien: {}, aufgaben: {}, geloescht: { weg: {} } }, optionen: { start_ansicht: 'spalten' } } });
  await gehe(p, 'start');
  const z = p.locator('a[href="#trainer/tactics"] b');
  await z.first().waitFor();
  await bis(async () => (await z.allInnerTexts()).every((x) => x === '0'), 'gelöschte Taktik zählt noch');
  return p;
};
ABLAEUFE['Lektionen: Speichern behält, was ein anderes Fenster eingetragen hat'] = async () => {
  const p = await seite();
  await gehe(p, 'trainer/endgames');
  const beginnen = p.getByRole('button', { name: 'Lektion beginnen' }).first();
  await beginnen.waitFor();
  await eintragSetzen(p, 'es-schule', { fremd: { sterne: 3, versuche: 1, geschafft: 1, zuletzt: 1 } });
  await beginnen.click();
  await p.locator('button.u').first().waitFor();
  const schritte = await p.locator('button.u').count();
  for (let i = 0; i < schritte; i++) {
    await p.locator('button.u').nth(i).click();
    await p.waitForTimeout(400);
    if (await p.getByText('3. Reihe ist gesperrt').count()) break;
  }
  for (const zug of ['b1b4', 'a3a5', 'b4b6', 'a5a7', 'b6b8']) {
    const r = await p.locator('cg-board:visible').first().boundingBox();
    for (const q of [zug.slice(0, 2), zug.slice(2)]) await p.mouse.click(r.x + (r.width * (q.charCodeAt(0) - 96.5)) / 8, r.y + (r.height * (8.5 - +q[1])) / 8);
    await p.waitForTimeout(1100);
  }
  await bis(async () => Object.keys((await eintrag(p, 'es-schule')) ?? {}).length === 2, 'Schritt nicht gespeichert oder fremder Eintrag weg');
  soll((await eintrag(p, 'es-schule')).fremd, 'fremder Eintrag überschrieben');
  return p;
};

ABLAEUFE['Eröffnungen: Hinweis senkt die Bewertung, gezeigter Zug kommt gleich wieder'] = async () => {
  const p = await seite({ kv: { 'trainer-settings': { rating: true, vorspielen: 'aus', haeufigZuerst: false } } });
  await gehe(p, 'trainer/openings');
  const hinweis = p.getByRole('button', { name: 'Hinweis', exact: true });
  const ziehen = async (a, b) => {
    const r = await p.locator('cg-board:visible').first().boundingBox();
    for (const q of [a, b]) await p.mouse.click(r.x + (r.width * (q.charCodeAt(0) - 96.5)) / 8, r.y + (r.height * (8.5 - +q[1])) / 8);
  };
  await hinweis.click();
  await p.waitForTimeout(300);
  await ziehen('e2', 'e4');
  await p.getByText('zählt höchstens als „Schwer“').waitFor();
  soll((await p.locator('.noten button').count()) === 2, 'mehr als Nochmal und Schwer wählbar');
  await p.keyboard.press('Space');
  const start = 'white|' + epdNach([]);
  await bis(async () => (await eintrag(p, 'trainer')).karten[start]?.ease === 2.35, 'zählt nicht als Schwer');
  // nächste Stellung: Zug zeigen lassen und wieder ausblenden, das zählt trotzdem
  await hinweis.waitFor();
  await p.waitForTimeout(600);
  for (let i = 0; i < 3; i++) await hinweis.click();
  await p.waitForTimeout(300);
  await ziehen('g1', 'f3');
  await p.getByText('zählt als „Nochmal“').waitFor();
  soll(!(await p.locator('.noten button').count()), 'Bewertung trotz gezeigtem Zug');
  const k = (await eintrag(p, 'trainer')).karten['white|' + epdNach(['e4', 'e5'])];
  soll(k.intervall === 0 && k.faellig < Date.now() / 1000 + 100, 'kommt nicht gleich wieder: ' + JSON.stringify(k));
  return p;
};

ABLAEUFE['Taktik: gezeigter Zug zählt als „Nochmal“, nur die Figur als „Schwer“'] = async () => {
  const a = { id: 'a:41', partie: 'a', link: '', gegner: 'Gegner', zeit: 1, tempo: 'Rapid', farbe: 'black', art: 'verpasst', gegner_fand: null, gespielt: 'Kf6', gespielt_uci: 'g5f6', fen0: '8/1p6/p1p1r3/2Pp1pkp/1P1P4/P2R1PP1/5K2/8 w - - 0 41', letzter: 'd3e3', fen: '8/1p6/p1p1r3/2Pp1pkp/1P1P4/P3RPP1/5K2/8 b - - 1 41', loesung: ['e6e3'], loesung_san: ['Rxe3'], endeGeprueft: true, matt: false, wert: 500, wert0: 500, halbzug: 81, motive: ['kurz'] };
  for (const [klicks, text, knoepfe] of [[1, 'zählt höchstens als „Schwer“', 2], [2, 'zählt als „Nochmal“', 0]]) {
    const p = await seite({ kv: { 'trainer-settings': { rating: true }, 'tk-settings': { stufe: 'locker' }, tactics: { partien: { a: 1 }, aufgaben: { 'a:41': a }, geloescht: {} } } });
    await gehe(p, 'trainer/tactics');
    const hinweis = p.getByRole('button', { name: 'Hinweis', exact: true });
    await hinweis.waitFor();
    await p.waitForTimeout(900);
    for (let i = 0; i < klicks; i++) await hinweis.click();
    await p.waitForTimeout(200);
    const b = await p.locator('.tr cg-board').boundingBox();
    for (const q of ['e6', 'e3']) await p.mouse.click(b.x + (b.width * (104.5 - q.charCodeAt(0))) / 8, b.y + (b.height * (+q[1] - 0.5)) / 8);
    await p.getByText(text).waitFor();
    soll((await p.locator('.noten button').count()) === knoepfe, `falsche Zahl an Bewertungen nach ${klicks} Hinweisen`);
    if (klicks === 1) await p.keyboard.press('Space');
    await bis(async () => (await eintrag(p, 'trainer')).karten['taktik|a:41']?.ease === (klicks === 1 ? 2.35 : 2.3), 'Bewertung nicht gespeichert');
    if (klicks === 2) return p;
    await p.context().close();
  }
};

const nur = process.argv.slice(2).join(' ').toLowerCase();
const fehler = [];
let gut = 0;
const liste = Object.entries(ABLAEUFE).filter(([n]) => n.toLowerCase().includes(nur));
await Promise.all(
  [0, 1, 2].map(async () => {
    for (let x = liste.shift(); x; x = liste.shift()) {
      const [name, f] = x;
      const offen = [];
      try {
        const p = await seiten.run(offen, f);
        if (p.fehler.length) throw new Error('Seitenfehler: ' + p.fehler.join(' | '));
        await p.context().close();
        gut++;
      } catch (e) {
        const gesehen = [];
        for (const p of offen.filter((x) => !x.isClosed())) {
          gesehen.push('\n  ' + (await zuSehen(p)));
          await p.context().close();
        }
        fehler.push(`✗ ${name}\n  ${String(e.message ?? e).split('\n').slice(0, 6).join('\n  ')}${gesehen.join('')}`);
      }
    }
  }),
);
await browser.close();
await server.close();
if (fehler.length) console.error(fehler.join('\n'));
console.log(`Ablauftest: ${gut} Abläufe in Ordnung, ${fehler.length} mit Fehler`);
process.exit(fehler.length ? 1 : 0);
