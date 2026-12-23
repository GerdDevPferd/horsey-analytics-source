// Erklärung zu „Welcher Zug ist besser?“ nach der Antwort (Trainer, „Partie durcharbeiten“ und dessen Rückschau)
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import type * as BL from './blunder';
import { bewText } from './bewText';
import { nachZug, stellung } from './durcharbeiten';
import { t, zeigeSan } from './i18n.svelte';

export function wahlSaetze(fall: BL.Fall, vor: BL.Vorbereitet, wahl: BL.Wahl): string[] {
  const fen = fall.fens[fall.ply];
  const dein = fall.uci[fall.ply];
  const san = (u: string, f = fen) => zeigeSan(makeSan(stellung(f), parseUci(u)!));
  const w = (u: string) => bewText(vor.werte[u], fall.partie.farbe);
  const pct = (x: number) => Math.round(x) + ' %';
  const out: string[] = [];
  if (wahl.richtig === dein) out.push(t('bl.warRichtig', { z: san(dein), w: w(dein) }));
  else out.push(t('bl.inPartie', { e: san(dein), we: w(dein), b: san(wahl.richtig), wb: w(wahl.richtig), vor: pct(fall.vor), nach: pct(fall.nach) }));
  if (vor.best && vor.best !== wahl.richtig && vor.best in vor.werte) out.push(t('bl.auch', { z: san(vor.best), w: w(vor.best) }));
  // jeder falsche Zug zur Wahl bekommt seinen Satz (Leon 23.12.), der Partiezug hat ihn schon
  for (const f of (vor.falsch ?? []).filter((x) => wahl.optionen.includes(x.u))) {
    const x = { z: san(f.u), p: pct((f.p ?? 0) * 100), w: w(f.u) };
    out.push(t(f.quelle === 'db' ? 'bl.falleDb' : f.quelle ? 'bl.falleMaia' : 'bl.falschAuch', x) + (f.antwort ? ' ' + t('bl.falleAntwort', { a: san(f.antwort, nachZug(fen, f.u)) }) : ''));
  }
  return out;
}
