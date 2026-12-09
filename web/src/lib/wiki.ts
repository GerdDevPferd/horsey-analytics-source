// Eröffnungserklärungen aus dem Wikibook „Chess Opening Theory“ – wie Lichess (ui/analyse wiki.ts):
// Seitentitel aus der Zugfolge („1._e4/1...c5“), höchstens 30 Halbzüge, fehlende Seiten bleiben leer.
import { get, set } from './db';

const WIKI = 'https://en.wikibooks.org';
const ARGS = 'redirects&origin=*&action=query&prop=extracts&formatversion=2&format=json&stable=1';
const MAX_PLY = 30;
const TAGE = 30;

const mem = new Map<string, string>();

/** Lichess plyPrefix: Halbzug 1 → „1._“, Halbzug 2 → „1...“ */
const prefix = (ply: number) => `${Math.floor((ply + 1) / 2)}${ply % 2 === 1 ? '._' : '...'}`;

export function wikiPfad(sans: string[]): string {
  return sans.map((s, i) => prefix(i + 1) + s).join('/').replace(/[+!#?]/g, '');
}

/** Gibt es für diese Zugfolge überhaupt eine Erklärung? (Lichess blendet ab 30 Halbzügen aus) */
export const wikiMoeglich = (sans: string[]) => sans.length > 0 && sans.length <= MAX_PLY && wikiPfad(sans).length <= 255 - 21;

function sicher(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const ERLAUBT = new Set(['P', 'B', 'I', 'EM', 'STRONG', 'UL', 'OL', 'LI', 'H2', 'H3', 'H4', 'A', 'BR', 'SPAN', 'SUP', 'SUB', 'DL', 'DT', 'DD', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'DIV']);
  const gehe = (el: Element) => {
    for (const k of [...el.children]) {
      if (!ERLAUBT.has(k.tagName)) {
        k.remove();
        continue;
      }
      for (const a of [...k.attributes]) {
        if (k.tagName === 'A' && a.name === 'href' && /^https:\/\//.test(a.value)) continue;
        k.removeAttribute(a.name);
      }
      if (k.tagName === 'A') {
        k.setAttribute('target', '_blank');
        k.setAttribute('rel', 'noreferrer');
      }
      gehe(k);
    }
  };
  const root = doc.body.firstElementChild!;
  gehe(root);
  return root.innerHTML;
}

/** Aufbereitung wie Lichess (removeH1, leere Absätze, Theorietabelle, „Read more“). */
function aufbereiten(html: string, titel: string): string {
  const url = `${WIKI}/wiki/${titel}`;
  html = html
    .replace(/<h1>.+<\/h1>/g, '')
    .replace(/<p>(<br \/>|\s)*<\/p>/g, '')
    .replace(/<h2><span id="Theory_table">Theory table<\/span><\/h2>/, '')
    .replace(/For explanation of theory tables see theory table and for notation see algebraic notation.?/, '')
    .replace('When contributing to this Wikibook, please follow the Conventions for organization.', '');
  // „Read more on WikiBooks“ vor der ersten Unterüberschrift (wie Lichess), sonst am Ende
  const mehr = `<p><a href="${url}">Wikibooks ↗</a></p>`;
  html = /<h2[ >]/.test(html) ? html.replace(/<h2/, mehr + '<h2') : html + mehr;
  return sicher(html);
}

/** HTML der Erklärung oder '' (keine Seite). null = nicht erreichbar. */
export async function wikiLaden(sans: string[]): Promise<string | null> {
  if (!wikiMoeglich(sans)) return '';
  const pfad = wikiPfad(sans);
  if (mem.has(pfad)) return mem.get(pfad)!;
  // kürzere Zugfolge ohne Seite → längere auch nicht (wie Lichess)
  for (let n = sans.length - 1; n > 0; n--) if (mem.get(wikiPfad(sans.slice(0, n))) === '') return '';
  const gespeichert = await get<{ t: number; html: string }>(`wiki|${pfad}`);
  if (gespeichert && Date.now() - gespeichert.t < TAGE * 864e5) {
    mem.set(pfad, gespeichert.html);
    return gespeichert.html;
  }
  const titel = `Chess_Opening_Theory/${pfad}`;
  try {
    const res = await fetch(`${WIKI}/w/api.php?titles=${encodeURIComponent(titel).replace(/%2F/g, '/')}&${ARGS}`);
    let html = '';
    if (res.ok) {
      const page = (await res.json())?.query?.pages?.[0];
      if (page && !page.missing && !page.invalid && page.extract) html = aufbereiten(page.extract, titel);
    }
    mem.set(pfad, html);
    set(`wiki|${pfad}`, { t: Date.now(), html });
    return html;
  } catch {
    return null;
  }
}
