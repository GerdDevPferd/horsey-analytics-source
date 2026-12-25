// Stellung zu einem Eröffnungsnamen: die früheste, ab der sie so heißt
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { eroeffnungsStellung } from '../src/lib/eroeffnungsBrett';
import { epd } from '../src/lib/trainer';

const nach = (zuege: string) => {
  const pos = Chess.default();
  for (const san of zuege.split(' ')) pos.play(parseSan(pos, san)!);
  return epd(pos);
};
const tab = {
  [nach('e4 c5')]: 'Sicilian Defense',
  [nach('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6')]: 'Sicilian Defense: Najdorf Variation',
  [nach('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2')]: 'Sicilian Defense: Najdorf Variation, Opocensky Variation',
};
const najdorf = 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5';
const umgestellt = 'Nf3 c5 e4 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5';
const brett = (name: string, l: string[], t: Record<string, string> = tab) => {
  const pos = eroeffnungsStellung(name, l, t);
  return pos && epd(pos);
};

describe('Stellung einer Eröffnung', () => {
  it('nimmt die früheste mit dem Namen, auch bei Zugumstellung', () => {
    expect(brett('Sicilian Defense', [umgestellt, najdorf])).toBe(nach('e4 c5'));
    expect(brett('Sicilian Defense: Najdorf Variation', [umgestellt])).toBe(nach('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'));
  });
  it('nimmt sonst die früheste einer Untervariante', () => {
    const { [nach('e4 c5')]: _, ...ohne } = tab;
    expect(brett('Sicilian Defense', [najdorf], ohne)).toBe(nach('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'));
  });
  it('kennt die Liste den Namen nicht, zählt die gemeinsame Stellung', () => {
    expect(brett('Unbekannt', ['e4 c5 Nf3 d6', 'e4 c5 Nc3 d6'], {})).toBe(nach('e4 c5'));
    expect(brett('Unbekannt', [], {})).toBeNull();
  });
});
