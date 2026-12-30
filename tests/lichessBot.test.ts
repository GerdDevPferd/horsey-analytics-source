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
import type { Ergebnis } from '../packages/lichess-bot/src/auswertung';
import { leereMessung, leistung, liesStufen, Messung } from '../packages/lichess-bot/src/messung';
import { ablehnen, bediene, Plaetze, type Herausforderung, type KontoEinstellung } from '../packages/lichess-bot/src/konto';
import { Lichess, LichessFehler, ZEITEN } from '../packages/lichess-bot/src/lichess';
import { leererStand, liesBedenkzeit, liesBedenkzeiten, pause, Suche, TAG, waehleBedenkzeit, waehleGegner, zielRating, type BotProfil } from '../packages/lichess-bot/src/suche';
import { kurzschrift, stufeNachUhr } from '../packages/lichess-bot/src/partie';
import { stufe, STUFEN, waehle } from '../packages/regel-engine/src/engine';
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
  it('passt auf jeder Stufe ungekürzt in den Chat: höchstens zwei Nachrichten, mit Prüfung fast immer eine', () => {
    let geprueft = 0, zwei = 0;
    const arten = new Set<string>();
    for (const st of STUFEN) {
      const pos = Chess.default();
      let saat = 7 + st.nr;
      const rng = () => (saat = (saat * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 40 && !pos.isEnd(); i++) {
        // 4 Halbzüge reichen hier und gehen schneller; die Gegenseite spielt Stufe 6
        const e = i % 2 ? waehle(pos, STUFEN[5].level, { zufall: true, rng, aus: STUFEN[5].aus })! : waehle(pos, st.level, { zufall: true, rng, aus: st.aus, pruefTiefe: Math.min(4, st.pruefTiefe ?? 0), nachsicht: st.nachsicht })!;
        for (const l of ['en', 'de'] as const) {
          const k = erklaereKurz(e, l);
          expect(k).not.toMatch(/Deshalb|Therefore|[{}]/);
          const nachricht = `${kurzschrift(e.fen!, [], e.uci, l)}: ${k}`;
          expect(teile(nachricht, 99).length, nachricht).toBeLessThanOrEqual(2);
          expect(teile(nachricht, 2).join(' ')).toBe(nachricht);
          if (!e.pruefung) continue;
          geprueft++;
          arten.add(e.pruefung.art);
          if (nachricht.length > MAX_LAENGE) zwei++;
        }
        pos.play(e.move);
      }
    }
    expect(geprueft).toBeGreaterThan(20);
    expect(arten).toContain('verpasst');
    expect(arten).toContain('stellung');
    expect(zwei / geprueft).toBeLessThan(0.05);
  }, 30_000);
  it('nennt zuerst, was schiefgeht, und kürzt die Zugfolge', () => {
    const pos = Chess.fromSetup(parseFen('3r4/p4p1p/1p3kp1/3P1n2/5K2/1P1B1P2/P5PP/3R4 w - - 3 33').unwrap()).unwrap();
    const g = waehle(pos, 9, { zufall: false, pruefTiefe: 1, nachsicht: 50 })!;
    expect(erklaereKurz(g, 'de')).toMatch(/^Nicht g4 \(Regel „[^“]+“\): Danach erzwingt …g5\+ matt$/);
    // mit Vorausschau zeigt die Prüfung die ganze Zugfolge
    const e = waehle(pos, 9, { zufall: false, pruefTiefe: 6 })!;
    expect(erklaereKurz(e, 'en')).toBe('Not g4 (rule “What is threatened? Defend”): checkmate after …g5+ Ke4 Re8#');
    expect(erklaereKurz(e, 'de')).toMatch(/^Nicht g4 \(Regel „[^“]+“\): matt nach …g5\+ Ke4 Te8#$/);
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
    expect(ablehnen(h({ timeControl: { type: 'clock', limit: 120, increment: 0 } }), 9, false)).toBe('tooFast');
    expect(ablehnen(h({ timeControl: { type: 'clock', limit: 120, increment: 1 } }), 9, false)).toBe(null);
    expect(ablehnen(h({ timeControl: { type: 'correspondence' } }), 9, false)).toBe('tooSlow');
    expect(ablehnen(h(), 9, true)).toBe('later');
    // Mit Bot-Suche: gewertet gegen Bots ja, aber nur, solange ein Platz für Menschen frei bleibt; Menschen sind davon nicht betroffen
    const bot = { challenger: { id: 'b', name: 'b', title: 'BOT' }, rated: true };
    expect(ablehnen(h(bot), 11, false, { voll: false })).toBe(null);
    expect(ablehnen(h(bot), 11, false, { voll: true })).toBe('later');
    expect(ablehnen(h({ rated: true }), 11, false, { voll: true })).toBe(null);
  });
});

describe('Bot-Suche', () => {
  const bot = (username: string, rating: number, extra = {}): BotProfil => ({ username, perfs: { rapid: { games: 100, rating, ...extra } } });
  it('liest die Bedenkzeit', () => {
    expect(liesBedenkzeit('10+0')).toEqual({ limit: 600, increment: 0, tempo: 'rapid' });
    expect(liesBedenkzeit('3+2')?.tempo).toBe('blitz');
    expect(liesBedenkzeit('2+1')).toEqual({ limit: 120, increment: 1, tempo: 'bullet' });
    for (const s of ['1+0', '2+0', '60+0', '10', 'zehn']) expect(liesBedenkzeit(s), s).toBe(null);
  });
  it('spielt erst das Tempo mit vorläufigem Rating, dann das mit weniger Partien', () => {
    expect(liesBedenkzeiten('10+0, zehn')).toBe(null);
    const l = liesBedenkzeiten('10+0, 5+0')!;
    const p = (games: number, prov = false) => ({ games, rating: 1900, prov });
    const tempo = (rapid?: ReturnType<typeof p>, blitz?: ReturnType<typeof p>) => waehleBedenkzeit(l, { rapid, blitz }).tempo;
    expect(tempo(p(10, true), p(0, true))).toBe('blitz');
    expect(tempo(p(10, true), p(12, true))).toBe('rapid');
    expect(tempo(p(20), p(25, true))).toBe('blitz');
    expect(tempo(p(20), p(25))).toBe('rapid');
    expect(tempo(p(20))).toBe('blitz');
    // Ein neues Tempo holt den Rückstand nicht auf einmal auf: Gefestigt zählen die Partien am letzten Tag
    const drei = liesBedenkzeiten('10+0, 5+0, 2+1')!;
    const heute = (n: Record<string, number>) => waehleBedenkzeit(drei, { rapid: p(150), blitz: p(157), bullet: p(20) }, (t) => n[t] ?? 0).tempo;
    expect([heute({}), heute({ bullet: 1 }), heute({ bullet: 1, rapid: 1 }), heute({ bullet: 1, rapid: 1, blitz: 1 })]).toEqual(['bullet', 'rapid', 'blitz', 'bullet']);
  });
  it('rechnet bei knapper Uhr weniger Züge voraus', () => {
    expect([undefined, 60_000, 29_000, 9_000].map((r) => stufeNachUhr(13, r))).toEqual([13, 13, 12, 11]);
    expect(stufeNachUhr(6, 5_000)).toBe(6);
  });
  it('zählt Partien und Wartezeit je Gegner nach Tempo getrennt, ältere Dateien aus den Partien auf Lichess', async () => {
    const g = (id: string, speed: string, gegner: string, title: string | undefined = 'BOT', status = 'mate') => ({ id, speed, status, players: { white: { user: { id: 'ich', title: 'BOT' } }, black: { user: { id: gegner, title } } } });
    const fertige = [g('a', 'rapid', 'b1'), g('b', 'blitz', 'b1'), g('c', 'blitz', 'b1'), g('d', 'blitz', 'b2', 'BOT', 'aborted'), g('e', 'blitz', 'mensch', undefined)];
    const alt = { partien: { c: { zeit: 1_000_000_000 - 3_600_000, gegner: 'b1' } }, gespielt: { b1: 3 }, gesperrt: {}, fruehestens: 0, fehlversuche: 0 };
    const a = aufbau(() => 'ok', alt, 20, undefined, fertige);
    // b1 hat gerade Blitz gespielt und kommt im Schnellschach erst nach allen dran, die dort noch keine Partie haben
    for (const n of ['B2', 'B3', 'B4', 'B5', 'B6', 'B1']) { await a.schritt(); expect(a.gefordert.at(-1)).toBe(n); a.s.beginnt(a.nr(), n, 'rapid'); a.plaetze.gib(a.nr()); a.vor(1000); }
    expect(a.stand.jeTempo).toMatchObject({ 'b1@rapid': 2, 'b1@blitz': 2, 'b2@rapid': 1 });
    expect(a.stand.partien.c.tempo).toBe('blitz');
    expect(a.stand).not.toHaveProperty('gespielt');
    // jetzt hat jeder in den letzten 6 Stunden Schnellschach gespielt
    await a.schritt();
    expect(a.gefordert).toHaveLength(6);
  });
  it('sperrt bei „falsche Bedenkzeit“ nur dieses Tempo', async () => {
    const a = aufbau(() => 'ok');
    await a.schritt();
    a.s.abgelehnt(a.nr(), 'timecontrol');
    expect(Object.keys(a.stand.gesperrt)).toEqual(['B1@rapid'.toLowerCase()]);
    a.vor(pause(1));
    await a.schritt();
    expect(a.gefordert).toEqual(['B1', 'B2']);
    expect(a.zeilen.at(-1)).toContain('10+0');
  });
  it('wählt nahe, gefestigte Gegner', () => {
    const nah = ['a', 'b', 'c', 'd', 'e'].map((n, i) => bot(n, 1950 + i * 20));
    const l = [bot('weit', 2200), bot('neu', 1960, { prov: true }), ...nah];
    const wahl = (rating: number, gesperrt = '', gespielt: Record<string, number> = {}) => waehleGegner(l, 'rapid', rating, (n) => !!gesperrt && gesperrt.includes(n), (n) => gespielt[n] ?? 0)?.username;
    expect(wahl(1975)).toBe('b');
    expect(wahl(1975, 'abcde')).toBe('weit');
    expect(wahl(1000)).toBe(undefined);
    // Wer schon oft dran war, muss warten, auch wenn sein Rating am nächsten liegt
    expect(wahl(1975, '', { b: 1 })).toBe('c');
    expect(wahl(1975, '', { a: 1, b: 1, c: 1, d: 1, e: 2 })).toBe('b');
    expect(wahl(1975, '', { a: 2, b: 2, c: 2, d: 2, e: 2 })).toBe('weit');
  });
  it('sucht mit vorläufigem Rating um die Stärke der Stufe', () => {
    expect(zielRating(11, 'rapid', { rating: 2421, prov: true })).toBe(stufe(11).elo);
    expect(zielRating(11, 'blitz')).toBe(stufe(11).elo - 230);
    expect(zielRating(11, 'rapid', { rating: 2050 })).toBe(2050);
  });

  /** Suche mit eigener Uhr; antwort bestimmt, was Lichess auf eine Herausforderung sagt */
  const aufbau = (antwort: (name: string) => unknown, stand = leererStand(), amTag = 20, messung?: Messung, fertige: unknown[] = []) => {
    let uhr = 1_000_000_000;
    let nr = 0;
    const gefordert: string[] = [];
    const gewertet: string[] = [];
    const zeilen: string[] = [];
    const lichess = {
      zeiten: { ...ZEITEN, leerlauf: 0 },
      anfrage: async (_m: string, pfad: string, form?: Record<string, string>) => {
        if (pfad === '/api/account') return { username: 'Ich', perfs: { rapid: { games: 50, rating: 1900 } } };
        if (pfad.endsWith('/cancel')) return {};
        const name = pfad.split('/').pop()!;
        gefordert.push(name);
        gewertet.push(form!.rated);
        const r = antwort(name);
        if (r instanceof Error) throw r;
        return { id: `p${++nr}` };
      },
      stream: async function* (pfad: string) { if (pfad.startsWith('/api/games/user/')) { yield* fertige; return; } for (const n of ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'Zweitkonto']) yield bot(n, 1900); },
    } as unknown as Lichess;
    const plaetze = new Plaetze(3);
    const s = new Suche({ ich: 'Ich', eigene: ['Ich', 'Zweitkonto'], lichess, plaetze, stufe: 11, bedenkzeit: '10+0', amTag, stand, messung, speichere: () => {}, melde: (z) => { zeilen.push(z); }, jetzt: () => uhr });
    return { s, stand, gefordert, gewertet, zeilen, plaetze, vor: (ms: number) => { uhr += ms; }, jetzt: () => uhr, schritt: () => s.schritt(() => false), nr: () => `p${nr}` };
  };

  it('macht nach Absagen und Schweigen kurze Pausen und fragt denselben Bot nicht gleich wieder', async () => {
    const a = aufbau(() => 'ok');
    for (let i = 1; i <= 6; i++) {
      await a.schritt();
      expect(a.gefordert).toHaveLength(i);
      if (i % 2) a.s.abgelehnt(a.nr(), 'later'); else { a.vor(ZEITEN.antwort); await a.schritt(); }
      expect(a.plaetze.laufend).toBe(0);
      a.vor(pause(i) - 1);
      await a.schritt();
      expect(a.gefordert).toHaveLength(i);
      a.vor(1);
    }
    expect(new Set(a.gefordert).size).toBe(6);
    expect(a.gefordert).not.toContain('Zweitkonto');
    // Alle gesperrt: kein weiterer Versuch, bis die Sperren ablaufen
    await a.schritt();
    expect(a.gefordert).toHaveLength(6);
    expect([1, 9, 10, 30].map(pause).map((x) => x / 60_000)).toEqual([0.5, 0.5, 5, 5]);
    expect(a.zeilen.at(-1)).toMatch(/^Nächste Suche nach einem Bot um \d\d:\d\d Uhr\.$/);
  });
  it('misst untere Stufen ungewertet, sucht danach gewertet weiter und merkt sich „nur gewertet“ getrennt', async () => {
    const stand = leereMessung();
    let bereit = false;
    const gemeldet: string[] = [];
    // Stufe 1 findet unter lauter 1900ern keinen Gegner, Stufe 9 (1725) schon
    const m = new Messung({ stufen: [1, 9], partien: 1, stand, speichere: () => {}, melde: (z) => { gemeldet.push(z); }, bereit: () => bereit });
    const a = aufbau(() => 'ok', leererStand(), 20, m);
    const naechste = async () => { const n = a.gefordert.length; a.vor(pause(1)); await a.schritt(); expect(a.gefordert).toHaveLength(n + 1); return a.gefordert[n]; };
    await naechste();
    expect(a.gewertet).toEqual(['true']);
    a.s.abgelehnt(a.nr(), 'later');
    bereit = true;
    const nein = await naechste();
    expect(a.gewertet.at(-1)).toBe('false');
    expect(a.zeilen.at(-1)).toContain('ungewertet, Messung Stufe 9');
    a.s.abgelehnt(a.nr(), 'rated');
    expect(a.stand.gesperrt).toHaveProperty(`${nein.toLowerCase()}@frei`);
    expect(m.beginnt('fremd', nein)).toBe(undefined);
    const gegner = await naechste();
    expect(m.beginnt(a.nr(), gegner)).toBe(9);
    a.s.beginnt(a.nr(), gegner, 'rapid');
    // Stufe 9 ist versorgt: gewertet weiter. Nach einem Neustart bleibt die laufende Partie auf ihrer Stufe
    expect(m.offen().map((x) => x.stufe)).toEqual([1]);
    const neu = new Messung({ stufen: [1, 9], partien: 1, stand: JSON.parse(JSON.stringify(stand)), speichere: () => {}, melde: () => {}, bereit: () => true });
    expect(neu.beginnt(a.nr(), 'egal')).toBe(9);
    const e = (stufe: number): Ergebnis => ({ zeit: '', konto: 'Ich', gegner, bot: true, tempo: 'rapid', stufe, gegnerRating: 1900, punkte: 1 });
    m.fertig(a.nr(), e(9));
    expect(gemeldet).toEqual([]);
    m.merkeVor('Schwach', 1);
    expect(m.beginnt('s1', 'schwach')).toBe(1);
    m.fertig('s1', null);
    expect(m.offen().map((x) => x.stufe)).toEqual([1]);
    m.merkeVor('Schwach', 1);
    m.beginnt('s2', 'schwach');
    m.fertig('s2', e(1));
    expect(gemeldet).toHaveLength(1);
    expect(m.offen()).toEqual([]);
  });
  it('wechselt bei Messpartien die Gegner allein über die Formel, je Stufe gezählt', async () => {
    const stand = leereMessung();
    const m = new Messung({ stufen: [9, 10], partien: 20, stand, speichere: () => {}, melde: () => {}, bereit: () => true });
    const a = aufbau(() => 'ok', leererStand(), 90, m);
    const wer: Record<number, string[]> = { 9: [], 10: [] };
    for (let i = 0; i < 40; i++) {
      a.vor(pause(1));
      await a.schritt();
      expect(a.gefordert).toHaveLength(i + 1);
      const id = a.nr(), gegner = a.gefordert[i];
      const nr = m.beginnt(id, gegner)!;
      expect(m.spieltGerade(gegner.toLowerCase())).toBe(true);
      a.s.beginnt(id, gegner, 'rapid');
      wer[nr].push(gegner);
      m.fertig(id, { zeit: '', konto: 'Ich', gegner, bot: true, tempo: 'rapid', stufe: nr, gegnerRating: 1900, punkte: i % 4 < 2 ? 1 : 0 });
      a.plaetze.gib(id);
    }
    // sechs gleich starke Bots, je Stufe 20 Partien: alle kommen reihum dran, keiner mehr als viermal
    for (const nr of [9, 10]) {
      expect(new Set(wer[nr].slice(0, 6)).size).toBe(6);
      for (const n of new Set(wer[nr])) expect(wer[nr].filter((x) => x === n).length).toBeLessThanOrEqual(4);
    }
    expect(a.gewertet.every((x) => x === 'false')).toBe(true);
  });
  it('liest die Messstufen und schätzt die Leistung', () => {
    expect(liesStufen('1, 3,3, 9', 13)).toEqual([1, 3, 9]);
    expect(liesStufen('', 13)).toEqual([]);
    for (const s of ['0', '14', '1;3', '1,,3', 'alle']) expect(liesStufen(s, 13), s).toBe(null);
    expect(leistung(1000, [])).toBe(1000);
    // zehnmal halbe Punkte gegen 700: weit von der Schätzung weg, aber noch nicht ganz dort
    const l = leistung(1000, Array.from({ length: 20 }, (_, i) => ({ gegnerRating: 700, punkte: i % 2 })));
    expect(l).toBeGreaterThan(700);
    expect(l).toBeLessThan(760);
  });
  it('hält die Tagesgrenze auch nach einem Neustart ein', async () => {
    const a = aufbau(() => 'ok', leererStand(), 2);
    for (let i = 0; i < 2; i++) { await a.schritt(); a.s.beginnt(a.nr(), a.gefordert[i], 'rapid'); a.plaetze.gib(a.nr()); a.vor(1000); }
    const b = aufbau(() => 'ok', JSON.parse(JSON.stringify(a.stand)), 2);
    b.vor(2000);
    await b.schritt();
    expect(b.gefordert).toHaveLength(0);
    b.vor(TAG);
    await b.schritt();
    expect(b.gefordert).toHaveLength(1);
  });
  it('zählt Partien gegeneinander dauerhaft, übernimmt alte Dateien und lässt Abbrüche weg', async () => {
    const alt = { ...leererStand(), partien: { p0: { zeit: 1_000_000_000 - 2 * TAG, gegner: 'b1', tempo: 'rapid' } }, jeTempo: { 'b1@rapid': 1 } };
    const a = aufbau(() => 'ok', alt);
    a.s.beginnt('fremd', 'B2', 'rapid');
    a.s.beginnt('fremd', 'B2', 'rapid');
    a.s.beginnt('ab', 'B3', 'rapid');
    a.s.abgebrochen('ab', 'B3', 'rapid');
    a.vor(30 * TAG);
    a.s.beginnt('neu', 'B1', 'rapid');
    expect(a.stand.partien).not.toHaveProperty('p0');
    expect(a.stand.jeTempo).toEqual({ 'b1@rapid': 2, 'b2@rapid': 1, 'b3@rapid': 0 });
    a.vor(2 * TAG);
    for (const n of ['B3', 'B4', 'B5', 'B6', 'B2', 'B1']) { await a.schritt(); expect(a.gefordert.at(-1)).toBe(n); a.s.abgelehnt(a.nr(), 'later'); a.vor(pause(9)); }
  });
  it('pausiert eine Stunde, wenn Lichess uns bremst, aber nicht, wenn nur der Gegner voll ist', async () => {
    const wir = aufbau(() => new LichessFehler(429, '{"error":"You played 100 games against other bots today, please wait before challenging another bot."}'));
    await wir.schritt(); wir.vor(59 * 60_000); await wir.schritt();
    expect(wir.gefordert).toHaveLength(1);
    wir.vor(60_000); await wir.schritt();
    expect(wir.gefordert).toHaveLength(2);
    // Wortlaut vom echten Lichess (25.12.): sofort der Nächste, gesperrt nur bis zur genannten Zeit
    const er = aufbau((n) => (n === 'B3' ? 'ok' : new LichessFehler(400, `{"error":"${n} played 100 games against other bots today, please wait until 2026-12-25T19:34:22.089Z to challenge them.","ratelimit":{"key":"bot.vsBot.day","seconds":3600}}`)));
    await er.schritt();
    expect(er.gefordert).toEqual(['B1', 'B2', 'B3']);
    expect(er.stand.fehlversuche).toBe(0);
    expect(er.stand.gesperrt).toEqual({ b1: 1_000_000_000 + 3_600_000, b2: 1_000_000_000 + 3_600_000 });
    expect(er.zeilen[0]).toMatch(/^B1 hat heute schon 100 Partien gegen Bots gespielt und ist bis (morgen )?\d\d:\d\d Uhr gesperrt/);
    expect(er.zeilen.join()).not.toMatch(/error|[{}]/);
    // Sind alle voll, hört er nach fünf auf und macht eine Pause
    const alle = aufbau((n) => new LichessFehler(400, `{"error":"${n} played 100 games against other bots today"}`));
    await alle.schritt();
    expect(alle.gefordert).toHaveLength(5);
    expect(alle.plaetze.laufend).toBe(0);
    await alle.schritt();
    expect(alle.gefordert).toHaveLength(5);
  });
  it('nimmt beim Neustart nur Pausen mit, die Lichess verlangt', async () => {
    const lang = { ...leererStand(), fruehestens: 1_000_000_000 + 15 * 60_000, fehlversuche: 5 };
    const alt = aufbau(() => 'ok', { ...lang });
    await alt.schritt();
    expect(alt.gefordert).toHaveLength(1);
    const gebremst = aufbau(() => 'ok', { ...lang, gebremst: true });
    await gebremst.schritt();
    expect(gebremst.gefordert).toHaveLength(0);
    gebremst.vor(15 * 60_000);
    await gebremst.schritt();
    expect(gebremst.gefordert).toHaveLength(1);
  });
  it('verkraftet eine Absage, die vor der Antwort auf die Herausforderung kommt', async () => {
    const a: ReturnType<typeof aufbau> = aufbau(() => { a.s.abgelehnt('p1', 'generic'); return 'ok'; });
    await a.schritt();
    expect(a.plaetze.laufend).toBe(0);
    expect(a.stand.fehlversuche).toBe(1);
  });
  it('sperrt stumme Bots länger, wenn sie wieder schweigen, bis eine Partie zustande kommt', async () => {
    // Nur B1 ist frei; der Stand stammt aus einer Datei der vorigen Fassung, ohne den Zähler
    const alt = { ...leererStand(), gesperrt: Object.fromEntries(['b2', 'b3', 'b4', 'b5', 'b6'].map((n) => [n, 1e15])) };
    let a = aufbau(() => 'ok', alt);
    const schweigt = async (tage: number) => {
      await a.schritt(); a.vor(ZEITEN.antwort); await a.schritt();
      const n = a.gefordert.length;
      a.vor(tage * TAG - 1); await a.schritt();
      expect(a.gefordert).toHaveLength(n);
      a.vor(15 * 60_000 + 1);
    };
    await schweigt(1);
    await schweigt(3);
    // Neustart mit der gespeicherten Datei
    const uhr = a.jetzt();
    a = aufbau(() => 'ok', JSON.parse(JSON.stringify(a.stand)));
    a.vor(uhr - a.jetzt());
    await schweigt(7);
    await schweigt(7);
    a.s.beginnt('partie', 'B1', 'rapid');
    a.vor(TAG);
    await schweigt(1);
    expect(a.stand.stumm).toEqual({ b1: 1 });
    expect(new Set(a.gefordert)).toEqual(new Set(['B1']));
  });
  it('hält einen von drei Plätzen für Menschen frei', async () => {
    const los = async (a: ReturnType<typeof aufbau>) => { await a.schritt(); if (a.gefordert.length) a.s.beginnt(a.nr(), a.gefordert.at(-1)!, 'rapid'); };
    const allein = aufbau(() => 'ok');
    for (let i = 0; i < 4; i++) await los(allein);
    expect(allein.gefordert).toHaveLength(2);
    expect(new Set(allein.gefordert).size).toBe(2);
    const einer = aufbau(() => 'ok');
    einer.plaetze.nimm('mensch');
    for (let i = 0; i < 3; i++) await los(einer);
    expect(einer.gefordert).toHaveLength(1);
    const zwei = aufbau(() => 'ok');
    zwei.plaetze.nimm('m1'); zwei.plaetze.nimm('m2');
    await los(zwei);
    expect(zwei.gefordert).toHaveLength(0);
    // Eine offene Herausforderung belegt den Platz schon, und es ist immer nur eine offen
    const offen = aufbau(() => 'ok');
    await offen.schritt(); await offen.schritt();
    expect(offen.gefordert).toHaveLength(1);
    expect(offen.plaetze.laufend).toBe(1);
  });
});

/** Ein Stück Lichess: Konten (Token = Name), Partien und alles, was der Bot geschickt hat */
class Schein {
  server!: Server;
  url = '';
  ereignisse = new Map<string, ServerResponse>();
  partien = new Map<string, { bot: string; rated: boolean; moves: string[]; status: string; strom?: ServerResponse; verbunden: number; gegner?: string }>();
  chat: { id: string; text: string; raum: string }[] = [];
  posts: string[] = [];
  konto = { title: 'BOT' as string | undefined, spiele: 0 };
  chatFehler = 0;
  /** beendete Partien, wie /api/games/user sie liefert */
  frueher: unknown[] = [];
  gesamtabfragen: string[] = [];

  async start() {
    this.server = createServer((q, a) => {
      let k = '';
      q.on('data', (d) => (k += d)).on('end', () => this.antworte(q.method!, q.url!, (q.headers.authorization ?? '').replace('Bearer ', ''), new URLSearchParams(k), a));
    });
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  stopp() { this.server.closeAllConnections(); this.server.close(); }
  stand(id: string) { const p = this.partien.get(id)!; return { type: 'gameState', moves: p.moves.join(' '), status: p.status, wtime: 300_000, btime: 300_000, winc: 0, binc: 0 }; }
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
    if (url === '/api/account') return json(200, { username: wer, title: this.konto.title, count: { all: this.konto.spiele }, perfs: { rapid: { games: 40, rating: 1900 }, blitz: { games: 90, rating: 1700 } } });
    if (url.startsWith('/api/bot/online')) { strom(); a.end(JSON.stringify({ username: 'FremderBot', perfs: { rapid: { games: 500, rating: 1950 } } }) + '\n'); return; }
    if (url === '/api/bot/account/upgrade') { this.konto.title = 'BOT'; return json(200, { ok: true }); }
    if (url.startsWith('/api/games/user/')) { this.gesamtabfragen.push(url); strom(); a.end(this.frueher.map((g) => JSON.stringify(g) + '\n').join('')); return; }
    if (url === '/api/stream/event') { strom(); this.ereignisse.set(wer, a); return; }
    const [, art, id, was, zug] = url.match(/^\/api\/(challenge|bot\/game)\/(?:stream\/)?(\w+)(?:\/(\w+))?(?:\/(\w+))?$/) ?? [];
    const p = this.partien.get(id);
    if (art === 'challenge' && !was) {
      // Der Bot fordert selbst heraus; der andere nimmt sofort an
      this.partien.set('gesucht', { bot: wer, rated: form.get('rated') === 'true', moves: [], status: 'started', verbunden: 0, gegner: id });
      this.ereignisse.get(wer)!.write(JSON.stringify({ type: 'gameStart', game: { gameId: 'gesucht' } }) + '\n');
      return json(200, { id: 'gesucht' });
    }
    if (art === 'challenge') {
      json(200, { ok: true });
      if (was === 'accept') this.ereignisse.get(wer)!.write(JSON.stringify({ type: 'gameStart', game: { gameId: id } }) + '\n');
      return;
    }
    if (!p) return json(404, { error: 'Not found' });
    if (m === 'GET') {
      strom();
      p.strom = a; p.verbunden++;
      this.sende(id, { type: 'gameFull', rated: p.rated, speed: 'rapid', clock: { initial: 300000, increment: 3000 }, createdAt: Date.UTC(2026, 11, 28, 12), white: p.gegner ? { id: p.gegner.toLowerCase(), name: p.gegner, title: 'BOT', rating: 1950 } : { id: 'mensch', name: 'Mensch', rating: 1700 }, black: { id: p.bot.toLowerCase(), name: p.bot, title: 'BOT' }, initialFen: 'startpos', state: this.stand(id) });
      return;
    }
    if (was === 'chat') { if (this.chatFehler) return json(this.chatFehler, { error: 'nein' }); this.chat.push({ id, text: form.get('text')!, raum: form.get('room')! }); return json(200, { ok: true }); }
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

  it('hebt die alte Tagesgrenze von 20 einmal auf 70 an', async () => {
    const datei = join(ordner, 'konten.json');
    const k = { name: 'BotA', token: 'BotA', gewerteteStufe: 11, freieStufe: 6, sucheBots: false, bedenkzeit: '10+0' };
    const liesN = () => JSON.parse(readFileSync(datei, 'utf8')).konten.map((x: { botPartienAmTag?: number }) => x.botPartienAmTag);
    writeFileSync(datei, JSON.stringify({ gleichzeitigePartien: 3, konten: [{ ...k, botPartienAmTag: 20 }, { ...k, name: 'BotB', token: 'BotB', botPartienAmTag: 35 }] }));
    los();
    await bis(() => schein.ereignisse.size === 2, 'online');
    expect(liesN()).toEqual([70, 35]);
    prozess.kill('SIGKILL');
    schein.ereignisse.clear();
    const e = JSON.parse(readFileSync(datei, 'utf8'));
    expect(e.konten[0].bedenkzeit).toBe('10+0, 5+0, 2+1');
    e.konten[0].botPartienAmTag = 20;
    e.konten[1].bedenkzeit = '10+0';
    // so sieht die Datei der vorigen Zip aus
    e.fassung = 2;
    writeFileSync(datei, JSON.stringify(e));
    los();
    await bis(() => schein.ereignisse.size === 2, 'wieder online');
    expect(liesN()).toEqual([20, 35]);
    expect(JSON.parse(readFileSync(datei, 'utf8')).konten[1].bedenkzeit).toBe('10+0, 5+0, 2+1');
  }, 30_000);

  it('misst die Stufen mit neuen Regeln neu und hebt die alten Messpartien auf', async () => {
    const partie = (stufe: number) => ({ stufe, punkte: 1, gegner: 'x', gegnerRating: 1200 });
    const alt = { bota: { ergebnisse: { a: partie(5), b: partie(9) }, laufend: {}, gemeldet: true } };
    writeFileSync(join(ordner, 'konten.json'), JSON.stringify({ fassung: 4, gleichzeitigePartien: 3, konten: [{ name: 'BotA', token: 'BotA', gewerteteStufe: 11, freieStufe: 6, sucheBots: false }] }));
    writeFileSync(join(ordner, 'messung.json'), JSON.stringify(alt));
    los();
    await bis(() => schein.ereignisse.size === 1, 'online');
    const lies = (n: string) => JSON.parse(readFileSync(join(ordner, n), 'utf8'));
    expect(Object.keys(lies('messung.json').bota.ergebnisse)).toEqual(['a']);
    expect(lies('messung.json').bota.gemeldet).toBeUndefined();
    expect(lies('messung-alte-stufen.json')).toEqual(alt);
    // Fassung 4 hat die Stufe schon angehoben, eine selbst gewählte 11 bleibt
    expect(lies('konten.json').konten[0].gewerteteStufe).toBe(11);
  }, 30_000);

  it('listet alle Partien gegen Menschen und zählt sie', async () => {
    konten({ name: 'BotA', gewerteteStufe: 4 });
    const er = (name: string, title?: string) => ({ user: { id: name.toLowerCase(), name, title }, rating: 1700 });
    const f = (id: string, tag: number, gegner: object, rest: object = {}) => ({ id, rated: false, speed: 'rapid', createdAt: Date.UTC(2026, 11, tag), status: 'mate', winner: 'white', players: { white: gegner, black: er('BotA', 'BOT') }, clock: { initial: 600, increment: 0 }, ...rest });
    schein.frueher = [f('alt1', 25, er('Anna')), f('alt2', 26, er('Bert'), { rated: true, winner: 'black' }), f('bot', 26, er('Fremd', 'BOT')), f('ab', 26, er('Cora'), { status: 'aborted', winner: undefined })];
    writeFileSync(join(ordner, 'ergebnisse.json'), JSON.stringify({ alt2: { stufe: 13 } }));
    los();
    await bis(() => /Menschen bisher: 2 \(1 gewertet, 1 ungewertet\)/.test(ausgabe) && schein.ereignisse.has('BotA'), 'alte Partien');
    schein.fordere('BotA', 'neu');
    await bis(() => sagt('neu', /now on level 6/), 'Gruß');
    schein.partien.get('neu')!.status = 'draw';
    schein.sende('neu', schein.stand('neu'));
    const lies = () => JSON.parse(readFileSync(join(ordner, 'partien-gegen-menschen.json'), 'utf8')).BotA;
    await bis(() => lies().gesamt.partien === 3, 'neue Partie eingetragen');
    const l = lies();
    expect(l.gesamt).toEqual({ partien: 3, gewonnen: 1, remis: 1, verloren: 1 });
    expect([l.gewertet.partien, l.ungewertet.partien]).toEqual([1, 2]);
    expect(l.partien.map((p: { gegner: string; stufe: number | null; bedenkzeit: string }) => [p.gegner, p.stufe, p.bedenkzeit])).toEqual([['Mensch', 6, '5+3'], ['Bert', 13, '10+0'], ['Anna', null, '10+0']]);
    expect(l.partien[0]).toMatchObject({ zeit: '2026-12-28T12:00:00.000Z', gewertet: false, ergebnis: 'remis', farbe: 'schwarz', link: `${schein.url}/neu` });
    // Neustart: nichts doppelt, und Lichess wird nur nach den letzten Partien gefragt
    prozess.kill('SIGKILL');
    ausgabe = '';
    schein.frueher.push(f('neu', 28, er('Mensch'), { winner: undefined, status: 'draw' }));
    los();
    await bis(() => /Menschen bisher: 3 /.test(ausgabe), 'nach Neustart');
    expect(lies().partien[0].stufe).toBe(6);
    expect(schein.gesamtabfragen.map((u) => /since=/.test(u))).toEqual([false, true]);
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
    // Ungefragt erklärt er gewertet nur den Zuschauern
    const grund = (id: string) => schein.chat.filter((c) => c.id === id && /^[a-hNBRQKO][^ ]*: \S/.test(c.text));
    await bis(() => grund('gA').length && grund('gB').length, 'Erklärung für Zuschauer');
    expect([...grund('gA'), ...grund('gB')].every((c) => c.raum === 'spectator')).toBe(true);
    // Beide Plätze belegt
    schein.fordere('BotA', 'g3');
    await bis(() => schein.posts.includes('BotA /api/challenge/g3/decline later'), 'voll');
  }, 30_000);

  it('sucht im Leerlauf selbst eine Bot-Partie, lässt Menschen dazu und wertet getrennt aus', async () => {
    const ende = new AbortController();
    const zeilen: string[] = [];
    const neu: Ergebnis[] = [];
    const stand = leererStand();
    const konto: KontoEinstellung = { name: 'BotA', token: 'BotA', gewerteteStufe: 9, freieStufe: 6, sucheBots: true, botPartienAmTag: 1 };
    const lauf = bediene({
      konto, eigene: ['BotA'],
      lichess: new Lichess('BotA', schein.url, { ...ZEITEN, leerlauf: 300 }), engine: join(paket, 'engine.mjs'), hoechste: 11, plaetze: new Plaetze(3),
      suche: { stand, speichere: () => {} }, messung: { stand: leereMessung(), speichere: () => {}, bereit: () => false }, ergebnisNeu: (_id, e) => { neu.push(e); },
      wuensche: { lies: () => ({}), merke: () => {} }, melde: (s) => { zeilen.push(s); }, ende: ende.signal,
    });
    try {
      await bis(() => schein.partien.get('gesucht')?.verbunden, 'Bot-Partie');
      expect(schein.partien.get('gesucht')!.rated).toBe(true);
      schein.mensch('gesucht', 'e2e4');
      await bis(() => zuege('gesucht') === 2, 'zieht gegen den Bot');
      // Der andere Bot bekommt die Erklärung erst nach seiner Antwort
      await new Promise((r) => setTimeout(r, 4500));
      expect(schein.chat).toEqual([]);
      schein.mensch('gesucht', 'a2a3');
      await bis(() => schein.chat.some((c) => c.id === 'gesucht' && c.raum === 'spectator'), 'Erklärung nach der Antwort');
      expect(schein.chat.some((c) => c.raum === 'player')).toBe(false);
      schein.fordere('BotA', 'mensch1', true);
      await bis(() => sagt('mensch1', /always on level 9/), 'Mensch darf dazu');
      const botFordert = (id: string) => schein.ereignisse.get('BotA')!.write(JSON.stringify({ type: 'challenge', challenge: { id, challenger: { id: 'x', name: 'X', title: 'BOT' }, variant: { key: 'standard' }, rated: true, timeControl: { type: 'clock', limit: 600, increment: 0 } } }) + '\n');
      botFordert('bot2');
      await bis(() => schein.posts.includes('BotA /api/challenge/bot2/decline later'), 'zweiter Bot muss warten');
      schein.partien.get('gesucht')!.status = 'draw';
      schein.sende('gesucht', schein.stand('gesucht'));
      await bis(() => neu.length === 1, 'Ergebnis');
      expect(neu[0]).toMatchObject({ gegner: 'FremderBot', bot: true, tempo: 'rapid', stufe: 9, gegnerRating: 1950, punkte: 0.5 });
      expect(zeilen.at(-1)).toMatch(/^Partie gesucht gegen FremderBot beendet: draw$/);
      // Platz ist wieder frei, aber die eigene Tagesgrenze erreicht
      botFordert('bot3');
      await bis(() => schein.posts.includes('BotA /api/challenge/bot3/decline later'), 'Tagesgrenze');
      konto.nachTagesgrenze = 'annehmen';
      botFordert('bot4');
      await bis(() => schein.posts.some((p) => p.startsWith('BotA /api/challenge/bot4/accept')), 'nimmt trotz Tagesgrenze an');
      expect(Object.values(stand.partien).map((p) => p.gegner)).toEqual(['fremderbot']);
      expect(schein.posts.filter((p) => p === 'BotA /api/challenge/FremderBot')).toHaveLength(1);
      expect(schein.posts.some((p) => p.includes('/cancel'))).toBe(false);
      schein.partien.get('mensch1')!.status = 'aborted';
      schein.sende('mensch1', schein.stand('mensch1'));
    } finally { ende.abort(); await lauf; }
    expect(neu).toHaveLength(1);
  }, 20_000);

  it('spielt Messpartien ungewertet auf ihrer Stufe und speichert sie getrennt', async () => {
    const ende = new AbortController();
    const zeilen: string[] = [];
    const neu: Ergebnis[] = [];
    const messung = leereMessung();
    const lauf = bediene({
      konto: { name: 'BotA', token: 'BotA', gewerteteStufe: 11, freieStufe: 6, sucheBots: true, botPartienAmTag: 1, messStufen: '9', messPartien: 1 }, eigene: ['BotA'],
      lichess: new Lichess('BotA', schein.url, { ...ZEITEN, leerlauf: 300 }), engine: join(paket, 'engine.mjs'), hoechste: 11, plaetze: new Plaetze(3),
      suche: { stand: leererStand(), speichere: () => {} }, messung: { stand: messung, speichere: () => {}, bereit: () => true }, ergebnisNeu: (_id, e) => { neu.push(e); },
      wuensche: { lies: () => ({ stufe: 2 }), merke: () => {} }, melde: (s) => { zeilen.push(s); }, ende: ende.signal,
    });
    try {
      await bis(() => schein.partien.get('gesucht')?.verbunden, 'Messpartie');
      expect(schein.partien.get('gesucht')!.rated).toBe(false);
      await bis(() => zeilen.some((z) => /FremderBot, Messung, Stufe 9$/.test(z)), 'feste Stufe');
      schein.partien.get('gesucht')!.status = 'draw';
      schein.sende('gesucht', schein.stand('gesucht'));
      await bis(() => messung.ergebnisse.gesucht, 'Ergebnis');
      expect(messung).toMatchObject({ ergebnisse: { gesucht: { stufe: 9, gegnerRating: 1950, punkte: 0.5 } }, laufend: {}, gemeldet: true });
    } finally { ende.abort(); await lauf; }
    expect(neu).toEqual([]);
  }, 20_000);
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
