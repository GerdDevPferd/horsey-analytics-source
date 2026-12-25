// Der gebaute Lichess-Bot als echter Prozess gegen ein nachgestelltes Lichess (HTTP, ndjson-Streams).
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Chess, normalizeMove } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lies, teile, MAX_LAENGE, TEXT } from '../packages/lichess-bot/src/chat';
import { ablehnen, type Herausforderung } from '../packages/lichess-bot/src/konto';
import { kurzschrift } from '../packages/lichess-bot/src/partie';
import { STUFEN, waehle } from '../packages/regel-engine/src/engine';
import { erklaere, erklaereKurz } from '../packages/regel-engine/src/texte';

describe('Chat', () => {
  it('erkennt die Stufenwahl', () => {
    for (const t of ['5', 'level 5', 'Level 5!', '!level 5', 'lvl5', 'level: 5', ' skill 5 ']) expect(lies(t), t).toEqual({ art: 'stufe', nr: 5 });
    expect(lies('Stufe 12')).toEqual({ art: 'stufe', nr: 12, sprache: 'de' });
  });
  it('erkennt die übrigen Befehle', () => {
    expect(lies('why?')).toEqual({ art: 'warum' });
    expect(lies('Warum?')).toEqual({ art: 'warum', sprache: 'de' });
    expect(lies('Quiet!')).toEqual({ art: 'ruhig' });
    expect(lies('ruhig')).toEqual({ art: 'ruhig', sprache: 'de' });
    expect(lies('talk')).toEqual({ art: 'reden' });
    expect(lies('hilfe')).toEqual({ art: 'hilfe', sprache: 'de' });
  });
  it('lässt normale Unterhaltung in Ruhe', () => {
    for (const t of ['gg', 'I am 5 years old', 'why did you play that', 'level', '5 min?', '']) expect(lies(t)?.art === 'stufe', t).toBe(false);
  });
  it('hält jede Nachricht unter der Lichess-Grenze', () => {
    for (const l of ['en', 'de'] as const) for (const s of STUFEN) {
      const t = TEXT[l];
      for (const x of [...t.grussFrei(s.nr, 13), ...t.grussFrei(s.nr, 13, true), t.ruhig, t.reden, t.redenGewertet, ...t.grussGewertet(s.nr), t.stufe(s.nr, 13), t.fest(s.nr)]) expect(x.length, x).toBeLessThanOrEqual(MAX_LAENGE);
    }
    const lang = teile('Wort '.repeat(200));
    expect(lang).toHaveLength(3);
    for (const x of lang) expect(x.length).toBeLessThanOrEqual(MAX_LAENGE);
  });
});

describe('Zugerklärung', () => {
  it('nennt Züge in Kurzschrift, auch Rochaden in beiden Schreibweisen', () => {
    const vor = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'];
    expect(kurzschrift('startpos', vor.slice(0, 2), 'g1f3', 'de')).toBe('Sf3');
    for (const r of ['e1g1', 'e1h1']) expect(kurzschrift('startpos', vor, r, 'en')).toBe('O-O');
  });
  it('sagt auf Stufe 1, was geschlagen wird, und lässt in der Kurzfassung die Zusätze weg', () => {
    const pos = Chess.default();
    for (const u of ['e2e4', 'd7d5']) pos.play(parseUci(u)!);
    const e = waehle(pos, 1, { zufall: false, aus: STUFEN[0].aus })!;
    expect(erklaere(e, 'en')).toContain('takes a pawn');
    expect(erklaereKurz({ ...e, gleich: 3, auch: ['e4d5', 'a2a3'] }, 'en')).toBe('If you can capture, do it: pawn e4–d5 takes a pawn.');
  });
});

describe('Kurzfassung auf den geprüften Stufen', () => {
  it('nennt nur, warum der Regelzug durchfiel, und passt meist in eine Nachricht', () => {
    let geprueft = 0;
    for (const st of STUFEN.filter((x) => x.pruefTiefe === 2)) {
      const pos = Chess.default();
      let saat = 7;
      const rng = () => (saat = (saat * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 50 && !pos.isEnd(); i++) {
        const e = waehle(pos, st.level, { zufall: true, rng, aus: st.aus, pruefTiefe: i % 2 ? 0 : st.pruefTiefe })!;
        if (e.pruefung) {
          geprueft++;
          for (const l of ['en', 'de'] as const) {
            const k = erklaereKurz(e, l);
            expect(k).not.toMatch(/Deshalb|Therefore|[{}]/);
            expect(erklaere(e, l).startsWith(k), k).toBe(true);
          }
        }
        pos.play(e.move);
      }
    }
    expect(geprueft).toBeGreaterThan(0);
  });
  it('nennt ein drohendes Abzugsschach statt einer leeren Figur', () => {
    const pos = Chess.fromSetup(parseFen('2k3r1/pp4pp/4P3/2b1Bp2/1pbr4/5P2/P6P/R4RK1 w - - 3 20').unwrap()).unwrap();
    const e = waehle(pos, STUFEN[8].level, { zufall: false })!;
    expect(e.p.bedroht).toBe('');
    expect(erklaereKurz(e, 'en')).toContain('discovered check (piece to d1)');
    expect(erklaereKurz(e, 'de')).toContain('Abzugsschach nach d1');
  });
});

describe('Herausforderungen', () => {
  const h = (o: Partial<Herausforderung> = {}): Herausforderung => ({ id: 'x', challenger: { id: 'mensch', name: 'Mensch' }, variant: { key: 'standard' }, rated: false, timeControl: { type: 'clock', limit: 300, increment: 0 }, ...o });
  it('nimmt an und lehnt ab', () => {
    expect(ablehnen(h(), null, false)).toBe(null);
    expect(ablehnen(h({ rated: true }), 9, false)).toBe(null);
    expect(ablehnen(h({ rated: true }), null, false)).toBe('casual');
    expect(ablehnen(h({ rated: true, challenger: { id: 'b', name: 'b', title: 'BOT' } }), 9, false)).toBe('casual');
    expect(ablehnen(h({ variant: { key: 'chess960' } }), 9, false)).toBe('standard');
    expect(ablehnen(h({ timeControl: { type: 'clock', limit: 60, increment: 0 } }), 9, false)).toBe('tooFast');
    expect(ablehnen(h({ timeControl: { type: 'clock', limit: 120, increment: 2 } }), 9, false)).toBe(null);
    expect(ablehnen(h({ timeControl: { type: 'correspondence' } }), 9, false)).toBe('tooSlow');
    expect(ablehnen(h(), 9, true)).toBe('later');
  });
});

/** Ein Stück Lichess: Konten (Token = Name), Partien und alles, was der Bot geschickt hat */
class Schein {
  server!: Server;
  url = '';
  ereignisse = new Map<string, ServerResponse>();
  partien = new Map<string, { bot: string; rated: boolean; moves: string[]; status: string; strom?: ServerResponse; verbunden: number }>();
  chat: { id: string; text: string }[] = [];
  posts: string[] = [];
  konto = { title: 'BOT' as string | undefined, spiele: 0 };
  chatFehler = 0;

  async start() {
    this.server = createServer((q, a) => {
      let k = '';
      q.on('data', (d) => (k += d)).on('end', () => this.antworte(q.method!, q.url!, (q.headers.authorization ?? '').replace('Bearer ', ''), new URLSearchParams(k), a));
    });
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  stopp() { this.server.closeAllConnections(); this.server.close(); }
  stand(id: string) { const p = this.partien.get(id)!; return { type: 'gameState', moves: p.moves.join(' '), status: p.status, wtime: 1, btime: 1, winc: 0, binc: 0 }; }
  sende(id: string, e: unknown) { this.partien.get(id)!.strom!.write(JSON.stringify(e) + '\n'); }
  /** Der Mensch spielt Weiß */
  mensch(id: string, zug: string) { this.partien.get(id)!.moves.push(zug); this.sende(id, this.stand(id)); }
  schreibt(id: string, text: string, wer = 'Mensch') { this.sende(id, { type: 'chatLine', room: 'player', username: wer, text }); }
  fordere(bot: string, id: string, rated = false) {
    this.partien.set(id, { bot, rated, moves: [], status: 'started', verbunden: 0 });
    this.ereignisse.get(bot)!.write(JSON.stringify({ type: 'challenge', challenge: { id, challenger: { id: 'mensch', name: 'Mensch' }, variant: { key: 'standard' }, rated, timeControl: { type: 'clock', limit: 300, increment: 0 } } }) + '\n');
  }

  antworte(m: string, url: string, wer: string, form: URLSearchParams, a: ServerResponse) {
    const json = (s: number, o: unknown) => { a.writeHead(s, { 'content-type': 'application/json' }); a.end(JSON.stringify(o)); };
    const strom = () => { a.writeHead(200, { 'content-type': 'application/x-ndjson' }); a.write('\n'); };
    if (m === 'POST') this.posts.push(`${wer} ${url}${form.get('reason') ? ' ' + form.get('reason') : ''}`);
    if (url === '/api/account') return json(200, { username: wer, title: this.konto.title, count: { all: this.konto.spiele } });
    if (url === '/api/bot/account/upgrade') { this.konto.title = 'BOT'; return json(200, { ok: true }); }
    if (url === '/api/stream/event') { strom(); this.ereignisse.set(wer, a); return; }
    const [, art, id, was, zug] = url.match(/^\/api\/(challenge|bot\/game)\/(?:stream\/)?(\w+)(?:\/(\w+))?(?:\/(\w+))?$/) ?? [];
    const p = this.partien.get(id);
    if (art === 'challenge') {
      json(200, { ok: true });
      if (was === 'accept') this.ereignisse.get(wer)!.write(JSON.stringify({ type: 'gameStart', game: { gameId: id } }) + '\n');
      return;
    }
    if (!p) return json(404, { error: 'Not found' });
    if (m === 'GET') {
      strom();
      p.strom = a; p.verbunden++;
      this.sende(id, { type: 'gameFull', rated: p.rated, white: { id: 'mensch', name: 'Mensch' }, black: { id: p.bot.toLowerCase(), name: p.bot, title: 'BOT' }, initialFen: 'startpos', state: this.stand(id) });
      return;
    }
    if (was === 'chat') { if (this.chatFehler) return json(this.chatFehler, { error: 'nein' }); this.chat.push({ id, text: form.get('text')! }); return json(200, { ok: true }); }
    if (was === 'move') {
      const pos = Chess.default();
      for (const u of p.moves) pos.play(normalizeMove(pos, parseUci(u)!));
      const z = parseUci(zug);
      if (!z || !pos.isLegal(normalizeMove(pos, z)) || p.moves.length % 2 === 0) return json(400, { error: 'Not your turn, or illegal' });
      p.moves.push(zug);
      json(200, { ok: true });
      this.sende(id, this.stand(id));
      return;
    }
    json(404, { error: 'Not found' });
  }
}

describe('Bot-Programm', () => {
  let ordner: string;
  let paket: string;
  let schein: Schein;
  let prozess: ChildProcess;
  let ausgabe = '';

  beforeAll(() => {
    paket = join(mkdtempSync(join(tmpdir(), 'rule-bot-')), 'paket');
    execFileSync(process.execPath, ['packages/lichess-bot/bauen.mjs', paket]);
  }, 60_000);
  afterAll(() => rmSync(join(paket, '..'), { recursive: true, force: true }));
  beforeEach(async () => { ordner = mkdtempSync(join(tmpdir(), 'rule-bot-daten-')); schein = new Schein(); await schein.start(); ausgabe = ''; });
  afterEach(() => { prozess?.kill('SIGKILL'); schein.stopp(); rmSync(ordner, { recursive: true, force: true }); });

  const los = (...arg: string[]) => {
    prozess = spawn(process.execPath, [join(paket, 'rule-bot.mjs'), ...arg], { env: { ...process.env, LICHESS_URL: schein.url, RULE_BOT_ORDNER: ordner } });
    for (const s of [prozess.stdout!, prozess.stderr!]) s.on('data', (d) => (ausgabe += d));
  };
  const konten = (...k: { name: string; gewerteteStufe: number | null }[]) =>
    writeFileSync(join(ordner, 'konten.json'), JSON.stringify({ gleichzeitigePartien: 2, konten: k.map((x) => ({ ...x, token: x.name, freieStufe: 6 })) }));
  const bis = async (f: () => unknown, was: string) => {
    for (let i = 0; i < 400; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 25)); }
    throw new Error(`Nicht passiert: ${was}\n${ausgabe}\n${JSON.stringify(schein.posts)}\n${JSON.stringify(schein.chat)}`);
  };
  const zuege = (id: string) => schein.partien.get(id)!.moves.length;
  const sagt = (id: string, r: RegExp) => schein.chat.some((c) => c.id === id && r.test(c.text));

  it('spielt, lässt im Chat die Stufe wählen, erklärt Züge und merkt sich die Stufe', async () => {
    konten({ name: 'BotA', gewerteteStufe: null });
    los();
    await bis(() => schein.ereignisse.has('BotA'), 'online');
    schein.fordere('BotA', 'frei1');
    await bis(() => sagt('frei1', /now on level 6 of/) && sagt('frei1', /1 to \d+/), 'Gruß');
    schein.schreibt('frei1', 'why');
    await bis(() => sagt('frei1', /not made a move/), 'noch kein Zug');
    schein.mensch('frei1', 'e2e4');
    await bis(() => zuege('frei1') === 2, 'erster Zug');
    schein.schreibt('frei1', '3');
    await bis(() => sagt('frei1', /level 3 of/), 'Stufe 3');
    schein.schreibt('frei1', '99');
    await bis(() => sagt('frei1', /I have levels 1 to/), 'Grenze');
    schein.schreibt('frei1', '8', 'Zuschauer');
    schein.chat.length = 0;
    schein.schreibt('frei1', 'warum');
    await bis(() => sagt('frei1', /.{10}/), 'Erklärung');
    expect(schein.chat[0].text).not.toMatch(/noch keinen Zug/);
    schein.mensch('frei1', 'g1f3');
    await bis(() => zuege('frei1') === 4, 'zweiter Zug');
    schein.partien.get('frei1')!.status = 'resign';
    schein.sende('frei1', schein.stand('frei1'));
    await bis(() => /beendet: resign/.test(ausgabe), 'Ende');
    expect(JSON.parse(readFileSync(join(ordner, 'gewaehlte-stufen.json'), 'utf8'))).toEqual({ 'bota/mensch': { stufe: 3 } });
    schein.fordere('BotA', 'frei2');
    await bis(() => sagt('frei2', /now on level 3 of/), 'gemerkte Stufe');
  }, 30_000);

  it('erklärt jeden Zug von selbst, gebremst und abschaltbar', async () => {
    konten({ name: 'BotA', gewerteteStufe: null });
    // Eintrag der ersten Fassung: nur die Stufe als Zahl
    writeFileSync(join(ordner, 'gewaehlte-stufen.json'), JSON.stringify({ 'bota/mensch': 9 }));
    los();
    await bis(() => schein.ereignisse.has('BotA'), 'online');
    schein.fordere('BotA', 'erkl');
    await bis(() => sagt('erkl', /now on level 9 of/) && sagt('erkl', /"quiet" stops it/), 'Gruß');
    const vorher = Date.now();
    schein.mensch('erkl', 'e2e4');
    const grund = /^[a-hNBRQKO][^ ]*: \S/;
    await bis(() => sagt('erkl', grund), 'Erklärung');
    expect(Date.now() - vorher).toBeGreaterThan(3000);
    for (const c of schein.chat) expect(c.text.length).toBeLessThanOrEqual(MAX_LAENGE);
    schein.schreibt('erkl', String(STUFEN.length));
    await bis(() => sagt('erkl', new RegExp(`level ${STUFEN.length} of ${STUFEN.length}`)), 'oberste Stufe');
    schein.schreibt('erkl', 'ruhig');
    await bis(() => sagt('erkl', /ich bin still/), 'ruhig');
    schein.chat.length = 0;
    schein.mensch('erkl', 'a2a3');
    await bis(() => zuege('erkl') === 4, 'zweiter Zug');
    await new Promise((r) => setTimeout(r, 4500));
    expect(schein.chat).toEqual([]);
    expect(JSON.parse(readFileSync(join(ordner, 'gewaehlte-stufen.json'), 'utf8'))).toEqual({ 'bota/mensch': { stufe: STUFEN.length, ruhig: true } });
  }, 30_000);

  it('bedient zwei Konten, jedes gewertet auf seiner festen Stufe', async () => {
    konten({ name: 'BotA', gewerteteStufe: 4 }, { name: 'BotB', gewerteteStufe: 9 });
    los();
    await bis(() => schein.ereignisse.size === 2, 'beide online');
    schein.fordere('BotA', 'gA', true);
    schein.fordere('BotB', 'gB', true);
    await bis(() => sagt('gA', /always on level 4/) && sagt('gB', /always on level 9/), 'Gruß');
    schein.schreibt('gA', 'level 2');
    await bis(() => sagt('gA', /casual game to choose/), 'Stufe bleibt');
    schein.schreibt('gA', 'talk');
    await bis(() => sagt('gA', /only explain a move when you ask/), 'gewertet nur auf Nachfrage');
    schein.mensch('gA', 'd2d4');
    schein.mensch('gB', 'e2e4');
    await bis(() => zuege('gA') === 2 && zuege('gB') === 2, 'beide ziehen');
    // Beide Plätze belegt
    schein.fordere('BotA', 'g3');
    await bis(() => schein.posts.includes('BotA /api/challenge/g3/decline later'), 'voll');
  }, 30_000);

  it('macht nach einem Verbindungsabbruch weiter, auch wenn der Chat streikt', async () => {
    konten({ name: 'BotA', gewerteteStufe: null });
    schein.chatFehler = 429;
    los();
    await bis(() => schein.ereignisse.has('BotA'), 'online');
    schein.fordere('BotA', 'ab1');
    await bis(() => schein.partien.get('ab1')!.verbunden === 1, 'verbunden');
    schein.partien.get('ab1')!.strom!.destroy();
    schein.partien.get('ab1')!.moves.push('e2e4');
    await bis(() => zuege('ab1') === 2, 'Zug nach Neuverbinden');
    expect(schein.partien.get('ab1')!.verbunden).toBe(2);
  }, 30_000);

  it('wandelt nur ein unbenutztes Konto um, und nur nach Eingabe des Namens', async () => {
    const umgewandelt = () => schein.posts.some((p) => p.includes('upgrade'));
    const lauf = async (eingabe: string) => { los('hinzufuegen'); prozess.stdin!.end(eingabe); await new Promise((r) => prozess.on('exit', r)); };
    schein.konto = { title: undefined, spiele: 12 };
    await lauf('NeuBot\nNeuBot\n\n');
    expect(ausgabe).toMatch(/schon gespielt \(12 Partien\)/);
    schein.konto.spiele = 0;
    await lauf('NeuBot\nja\n\n');
    expect(ausgabe).toMatch(/Abgebrochen/);
    expect(umgewandelt()).toBe(false);
    expect(existsSync(join(ordner, 'konten.json'))).toBe(false);
    await lauf('NeuBot\nneubot\n7\n');
    expect(umgewandelt()).toBe(true);
    expect(JSON.parse(readFileSync(join(ordner, 'konten.json'), 'utf8')).konten).toEqual([{ name: 'NeuBot', token: 'NeuBot', gewerteteStufe: 7, freieStufe: 6, erklaereGewertet: false }]);
  }, 30_000);
});
