// Partiedaten einer eigenen Partie (aus der Auswertung) für die gespeicherte Analyse (Leon 23.12.: gleich beim Speichern)
import type { Knoten, Meta } from './analysis';
import { hauptEpds } from './analysis';
import { ecoVon } from './eroeffnungsTabelle';
import type { GameEntry } from './games';
import { kontoNamen } from './gamesRun.svelte';
import { tempoVon } from './lc';

const ERGEBNISSE = ['1-0', '0-1', '1/2-1/2'];
export function metaAusPartie(g: GameEntry, ich: string): Meta {
  const weiss = g.farbe === 'white';
  const elo = (e: number | undefined) => (e ? String(e) : undefined);
  const d = new Date(g.zeit_ms);
  const z = (n: number) => String(n).padStart(2, '0');
  const tempo = tempoVon(g);
  const m: Meta = {
    event: tempo === '?' ? undefined : tempo,
    site: g.plattform === 'chesscom' ? 'Chess.com' : 'Lichess',
    date: g.zeit_ms ? `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}` : undefined,
    white: weiss ? ich : g.gegner,
    black: weiss ? g.gegner : ich,
    whiteElo: elo(weiss ? g.eigeneElo : g.gegnerElo),
    blackElo: elo(weiss ? g.gegnerElo : g.eigeneElo),
    result: ERGEBNISSE.includes(g.ergebnis) ? (g.ergebnis as Meta['result']) : undefined,
    timeControl: g.tc && g.tc !== '-' ? g.tc : undefined,
    farbe: g.farbe,
  };
  return Object.fromEntries(Object.entries(m).filter(([, v]) => v)) as Meta;
}

/** mit eigenem Namen (Konto der Partie) und Eröffnung */
export async function metaZurPartie(g: GameEntry, knoten: (Knoten | null)[]): Promise<Meta> {
  if (g.meta) {
    const e = g.meta.eco || g.meta.opening ? null : await ecoVon(hauptEpds(knoten));
    return { ...g.meta, ...(e ? { eco: e.eco, opening: e.name } : {}) };
  }
  const k = await kontoNamen();
  const namen = g.plattform === 'chesscom' ? k.chesscom : k.lichess;
  const ich = namen.find((n) => g.konto?.slice(3) === n.toLowerCase()) ?? g.konto?.slice(3) ?? namen[0] ?? '';
  const e = await ecoVon(hauptEpds(knoten));
  const name = g.opening?.replace(/^[A-E]\d\d\s+/, '').trim();
  return { ...metaAusPartie(g, ich), ...(e ? { eco: e.eco, opening: e.name } : name ? { opening: name } : {}) };
}
