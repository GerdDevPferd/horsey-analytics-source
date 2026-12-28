// Links zu eigenen Partien führen ins Analysebrett (Leon 28.12.). Fremde Partien (aus einer PGN-Datei, anderes Profil)
// kennt die Auswertung nicht; dann bleibt es beim Link zu Lichess oder Chess.com.
import { run } from './gamesRun.svelte';
import { idAusLink, partieAdresse } from './partieDb';
import { escHtml, sichereUrl } from './sicher';

export interface Ziel {
  href: string | undefined;
  target?: '_blank';
  rel?: 'noopener';
}
export interface Quelle {
  id?: string;
  link?: string;
  /** sicher eine eigene Partie: Der Link stimmt dann auch, bevor die Partien geladen sind */
  eigen?: boolean;
}
/** Attribute für <a {...partieLink(…)}>; ply = Halbzüge bis zur gezeigten Stellung */
export function partieLink(x: Quelle, ply?: number): Ziel {
  const ids = [x.id, idAusLink(x.link)].filter((i): i is string => !!i);
  const id = run.data ? ids.find((i) => run.data!.partien[i]) : x.eigen ? ids[0] : undefined;
  if (id) return { href: partieAdresse(id, ply) };
  const url = sichereUrl(x.link);
  return url ? { href: ply && url.includes('lichess.org/') && !url.includes('#') ? `${url}#${ply}` : url, target: '_blank', rel: 'noopener' } : { href: undefined };
}
/** dasselbe für selbst gebautes HTML; ohne Ziel nur der Inhalt (schon maskiert übergeben) */
export function partieLinkHtml(x: Quelle, ply: number | undefined, inhalt: string, titel = ''): string {
  const z = partieLink(x, ply);
  if (!z.href) return inhalt;
  return `<a href="${escHtml(z.href)}"${z.target ? ' target="_blank" rel="noopener"' : ''}${titel ? ` title="${escHtml(titel)}"` : ''}>${inhalt}</a>`;
}
export const partieOeffnen = (id: string, ply?: number) => void (location.hash = partieAdresse(id, ply));
