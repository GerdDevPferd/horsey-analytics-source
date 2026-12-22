import { describe, expect, it } from 'vitest';
import { freieStaende, HAUPT, neuerName, uebernehmen, zielDatei, type Stand } from '../src/lib/driveProfile';

const EIGEN = 'horsey-analytics-abgleich-abc1.json.gz';
const stand = (name: string): Stand => ({ id: name, name, modifiedTime: '2026-12-22T12:00:00Z' });

describe('Zuordnung Profil → Datei in Drive', () => {
  it('ein einziges Profil behält die bisherige Datei ohne Hinweis', () => {
    expect(uebernehmen(['standard'], 5)).toEqual({ standard: { datei: HAUPT, zuletzt: 5 } });
  });
  it('bei mehreren behält das erste die Datei, die übrigen bekommen eine eigene', () => {
    const z = uebernehmen(['standard', 'b'], 5);
    expect(z.standard).toEqual({ datei: HAUPT, zuletzt: 5, gemischt: true });
    expect(z.b).toEqual({ gemischt: true });
    expect(zielDatei(z, [stand(HAUPT)], 'b')).toMatch(/^horsey-analytics-abgleich-\w+\.json\.gz$/);
  });
  it('neues Gerät: Standard nimmt die bisherige Datei, andere Profile fragen', () => {
    expect(zielDatei({}, [stand(EIGEN), stand(HAUPT)], 'standard')).toBe(HAUPT);
    expect(zielDatei({}, [stand(EIGEN), stand(HAUPT)], 'b')).toBeNull();
    expect(zielDatei({}, [stand(EIGEN)], 'standard')).toBeNull();
  });
  it('leeres Drive: Standard legt die bisherige Datei an, andere eine eigene', () => {
    expect(zielDatei({}, [], 'standard')).toBe(HAUPT);
    expect(zielDatei({}, [], 'b')).not.toBe(HAUPT);
  });
  it('nie die Datei eines anderen Profils dieses Geräts', () => {
    const z = { b: { datei: HAUPT } };
    expect(zielDatei(z, [stand(HAUPT)], 'standard')).not.toBe(HAUPT);
    expect(neuerName(z, [], 'standard')).not.toBe(HAUPT);
    expect(freieStaende(z, [stand(HAUPT), stand(EIGEN), stand(EIGEN), stand('anderes.txt')], 'standard').map((s) => s.name)).toEqual([EIGEN]);
  });
});
