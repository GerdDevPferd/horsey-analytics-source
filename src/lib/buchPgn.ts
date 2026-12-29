// Diagramme eines Buchs als PGN: je Diagramm eine „Partie“ mit Stellung, Seite und den Zügen, die das Buch dazu nennt.
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { anPgn } from './analysis';
import { t } from './i18n.svelte';
import type { Gesammelt } from './buchLesung.svelte';

const gueltig = (f: string) => {
  const s = parseFen(f);
  return s.isOk && Chess.fromSetup(s.value).isOk;
};

export function diagrammePgn(name: string, eintraege: Gesammelt[]): { pgn: string; anzahl: number; ausgelassen: number } {
  const teile: string[] = [];
  for (const { seite, nr, d, knoten } of eintraege) {
    if (!gueltig(knoten[0].f)) continue;
    const zweifel = [d.unsicher.length && knoten.length === 1 ? t('bu.pgnFelder', { felder: d.unsicher.join(', ') }) : '', !d.sicher && knoten.length === 1 ? t('bu.pgnZug') : ''].filter(Boolean).join(' ');
    const [wurzel, ...rest] = knoten;
    teile.push(anPgn({ name, knoten: [zweifel ? { ...wurzel, c: zweifel } : wurzel, ...rest], meta: { event: name, white: t('bu.pgnSeite', { n: seite }), black: t('bu.pgnDiagramm', { n: nr }) } }));
  }
  return { pgn: teile.join('\n'), anzahl: teile.length, ausgelassen: eintraege.length - teile.length };
}
