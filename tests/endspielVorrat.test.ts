import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import vorratJson from '../src/lib/endspielPool.json';
import paareJson from '../src/lib/endspielPaare.json';
import { alleLektionen } from '../src/lib/endspielLektionen';
import * as S from '../src/lib/endspielSchule';
import { ausschnitt, eintragen, MERKSATZ, neueFrage, neueUebung, stellung, type Paare, type Vorrat } from '../src/lib/endspielVorrat';

const vorrat = vorratJson as Vorrat;
const paare = paareJson as unknown as Paare;
const lege = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const lektion = (id: string) => alleLektionen().find((x) => x.l.id === id)!.l;

describe('Vorrat der Endspielschule', () => {
  it('hat zu jeder Lektion neue Stellungen und kennt keine fremden', () => {
    const ids = alleLektionen().map((x) => x.l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(vorrat).sort()).toEqual([...ids].sort());
    for (const id of ids) expect((vorrat[id].g?.length ?? 0) + (vorrat[id].r?.length ?? 0), id).toBeGreaterThanOrEqual(25);
    expect(Object.keys(paare).filter((l) => !ids.includes(l) || !MERKSATZ[l])).toEqual([]);
  });

  it('enthält nur erlaubte, laufende Stellungen, auch gespiegelt und mit vertauschten Farben', () => {
    const alle = [
      ...Object.values(vorrat).flatMap((x) => [...(x.g ?? []).map((k) => [k, 'w']), ...(x.r ?? []).map((k) => [k, 'b'])]),
      ...Object.values(paare).flat(2).map((k) => [k, k.split(' ')[1]]),
    ];
    expect(alle.length).toBeGreaterThan(8000);
    alle.forEach(([k, dran], i) => {
      expect(k.split(' ')[1]).toBe(dran);
      const p = lege(stellung(k, i % 2 === 0, i % 4 > 1)); // unwrap wirft bei unerlaubten Stellungen
      if (p.isEnd()) throw new Error('schon zu Ende: ' + k);
    });
  });

  it('spiegelt und tauscht richtig', () => {
    expect(stellung('R7/P4k2/8/8/8/r7/3K4/8 w', false, false)).toBe('R7/P4k2/8/8/8/r7/3K4/8 w - - 0 1');
    expect(stellung('R7/P4k2/8/8/8/r7/3K4/8 w', true, false)).toBe('7R/2k4P/8/8/8/7r/4K3/8 w - - 0 1');
    expect(stellung('R7/P4k2/8/8/8/r7/3K4/8 w', false, true)).toBe('8/3k4/R7/8/8/8/p4K2/r7 b - - 0 1');
  });

  it('beginnt leicht und wird schwerer', () => {
    expect(ausschnitt(200, 0)).toEqual([0, 68]);
    expect(ausschnitt(200, 5)[1]).toBeGreaterThan(120);
    expect(ausschnitt(200, 50)).toEqual([65, 200]);
    const u = neueUebung(vorrat, 'turm-siebte', 0, 'remis')!;
    expect(u.ziel).toBe('remis');
    expect(neueUebung(vorrat, 'turm-philidor', 0, 'gewinn')).toBeNull();
  });

  it('fragt gewonnene und remise Stellungen gleich oft und schwache Themen öfter', () => {
    let gewonnen = 0;
    let schwach = 0;
    const d = { 'bauer-rand': { n: 20, richtig: 20, zeit: 1, zuletzt: 1 }, 'bauer-quadrat': { n: 20, richtig: 4, zeit: 1, zuletzt: 1 } };
    for (let i = 0; i < 2000; i++) {
      const f = neueFrage(paare, d, ['bauer-rand', 'bauer-quadrat', 'turm-bauer'], 'turm-bauer')!;
      expect(f.lektion).not.toBe('turm-bauer');
      if (f.gewonnen) gewonnen++;
      if (f.lektion === 'bauer-quadrat') schwach++;
    }
    expect(Math.abs(gewonnen - 1000)).toBeLessThan(150);
    expect(schwach).toBeGreaterThan(1200);
  });

  it('zählt Antworten; Zeit nur bei richtigen', () => {
    const a = eintragen(eintragen({}, 'x', true, 4000, 1), 'x', false, 9000, 2);
    expect(a.x).toEqual({ n: 2, richtig: 1, zeit: 4000, zuletzt: 2 });
  });
});

describe('Lernstand neuer Stellungen', () => {
  const l = lektion('turm-siebte');
  const u = { fen: stellung('R7/P4k2/8/8/8/r7/3K4/8 w', false, false), ziel: 'gewinn' as const };
  it('merkt sich einzeln nur, was schiefging, bis es ohne Hilfe klappt', () => {
    let d = S.vermerkeNeu({}, l, u, true, 3);
    expect(Object.keys(d)).toEqual(['turm-siebte#neu']);
    expect(S.faellige(d, Date.now() + 1e12)).toEqual([]);
    d = S.vermerkeNeu(d, l, u, false, 0);
    const [id] = S.faellige(d, Date.now() + 3600e3);
    expect(S.finde(id)?.u).toEqual(u);
    expect(S.finde(id)?.l.id).toBe(l.id);
    d = S.vermerkeNeu(d, l, u, true, 3); // gleich noch einmal: morgen wieder
    expect(S.faellige(d, Date.now() + 3600e3)).toEqual([]);
    expect(S.faellige(d, Date.now() + 2 * 86400e3)).toEqual([id]);
    // vor dem Termin noch einmal: bleibt morgen dran
    expect(S.faellige(S.vermerkeNeu(d, l, u, true, 3), Date.now() + 2 * 86400e3)).toEqual([id]);
    d = S.vermerkeNeu({ ...d, [id]: { ...d[id], faellig: Date.now() - 1 } }, l, u, true, 3);
    expect(S.faellige(d, Date.now() + 1e12)).toEqual([]);
    expect(S.naechsteFaellig(d)).toBeNull();
    expect(d['turm-siebte#neu']).toMatchObject({ versuche: 4, geschafft: 3 });
    expect(S.lektionSterne(d, l).fertig).toBe(0);
  });
});
