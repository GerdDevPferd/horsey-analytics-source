// Welche Züge spielen Menschen auf deinem Level in dieser Stellung? (Leon 23.12.: „Besserer Zug“ soll austricksen)
// Maia überall, dazu in der Eröffnung die Lichess-Datenbank. blunder.ts prüft die Züge dann mit Stockfish.
import { normalizeMove } from 'chessops/chess';
import { makeUci, parseUci } from 'chessops/util';
import type { Fall, Menschlich } from './blunder';
import { stellung } from './durcharbeiten';
import { explore, RATINGS, SPEEDS } from './explorer.svelte';
import { lichess } from './lichess.svelte';
import * as M from './maia';
import { staerkeLesen } from './staerke';

/** bis zu diesem Halbzug fragt die App auch die Datenbank, später gibt es dort kaum noch Partien */
const DB_BIS = 20;
const DB_MIN = 50;
const FRIST = 10_000;

const frist = <T>(p: Promise<T>, ms: number) => Promise.race([p.catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);
const elo = (f: Fall) => Math.max(800, Math.min(2600, f.partie.eigeneElo ?? staerkeLesen() ?? 1500));

async function ausDatenbank(f: Fall): Promise<Menschlich[] | null> {
  if (f.ply >= DB_BIS || !lichess.token) return null;
  const stufe = [...RATINGS].reverse().find((r) => r <= elo(f)) ?? RATINGS[0];
  let weg = false;
  const r = await frist(
    explore(f.fens[f.ply], { db: 'lichess', speeds: SPEEDS.filter((s) => s !== 'bullet' && s !== 'correspondence'), ratings: [stufe] }, { hintergrund: true, abbruch: () => weg }),
    FRIST / 2,
  );
  weg = true;
  if (!r) return null;
  const pos = stellung(f.fens[f.ply]);
  const n = r.white + r.draws + r.black;
  return n < DB_MIN ? null : r.moves.map((m) => ({ u: makeUci(normalizeMove(pos, parseUci(m.uci)!)), p: (m.white + m.draws + m.black) / n, quelle: 'db' as const }));
}
/** häufigste zuerst; null = gerade weder Maia noch Datenbank erreichbar */
export async function menschlich(f: Fall): Promise<Menschlich[] | null> {
  const e = elo(f);
  const [db, maia] = await Promise.all([ausDatenbank(f), frist(M.vorhersage(stellung(f.fens[f.ply]), e, f.partie.gegnerElo ?? e), FRIST)]);
  if (!db && !maia) return null;
  const m = new Map<string, Menschlich>();
  for (const z of maia?.zuege ?? []) m.set(z.uci, { u: z.uci, p: z.p, quelle: 'maia' });
  for (const z of db ?? []) m.set(z.u, z);
  return [...m.values()].sort((a, b) => b.p - a.p);
}
/** Für Läufe, die niemand angestoßen hat: Maia (11 MB) nur, wenn es schon auf dem Gerät liegt */
export const menschlichWennDa = async (f: Fall) => ((await M.geladen()) ? menschlich(f) : null);
