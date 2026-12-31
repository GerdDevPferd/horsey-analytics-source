// Eröffnungserklärungen aus dem Wikibook „Chess Opening Theory“ – wie Lichess (ui/analyse wiki.ts):
// Seitentitel aus der Zugfolge („1._e4/1...c5“), höchstens 30 Halbzüge, fehlende Seiten bleiben leer.
import { get, set } from './db';
import { holen } from './netz';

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
  const gespeichert = await get<{ t: number; html: string; v?: number }>(`wiki|${pfad}`);
  // ohne v und leer: kann von einer Störung stammen, die früher als „keine Seite“ gemerkt wurde
  if (gespeichert && (gespeichert.html || gespeichert.v) && Date.now() - gespeichert.t < TAGE * 864e5) {
    const html = sicher(String(gespeichert.html)); // kann aus einer fremden Sicherung stammen
    mem.set(pfad, html);
    return html;
  }
  const titel = `Chess_Opening_Theory/${pfad}`;
  try {
    const res = await holen(`${WIKI}/w/api.php?titles=${encodeURIComponent(titel).replace(/%2F/g, '/')}&${ARGS}`, {}, 'Wikibooks');
    if (!res.ok) return null; // Störung heißt nicht „keine Seite“: nichts merken
    const page = (await res.json())?.query?.pages?.[0];
    if (!page) return null;
    const html = !page.missing && !page.invalid && page.extract ? aufbereiten(page.extract, titel) : '';
    mem.set(pfad, html);
    set(`wiki|${pfad}`, { t: Date.now(), html, v: 1 });
    return html;
  } catch {
    return null;
  }
}

// ---------------- Übersetzung (Leon 13.12.): eingebauter Übersetzer von Chrome/Edge, läuft auf dem Rechner, ohne Server.
// Firefox hat ihn nicht – dort bleibt der Text englisch.
type Uebersetzer = { translate(text: string): Promise<string> };
type TranslatorApi = {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(o: { sourceLanguage: string; targetLanguage: string }): Promise<Uebersetzer>;
};
const api = (): TranslatorApi | null => (globalThis as unknown as { Translator?: TranslatorApi }).Translator ?? null;
let tr: Uebersetzer | null = null;

/** 'bereit' (sofort), 'laden' (Modell muss erst nach einem Klick geladen werden) oder 'nein' (Browser kann es nicht). */
export async function uebersetzerStatus(): Promise<'bereit' | 'laden' | 'nein'> {
  const a = api();
  if (!a) return 'nein';
  try {
    const s = await a.availability({ sourceLanguage: 'en', targetLanguage: 'de' });
    return s === 'available' ? 'bereit' : s === 'unavailable' ? 'nein' : 'laden';
  } catch {
    return 'nein';
  }
}

/** Erklärung ins Deutsche: jeder Textknoten einzeln, das HTML (Links, Fettdruck) bleibt. Gespeichert wie das Original. */
/** schon gespeicherte Übersetzung (braucht keinen Übersetzer, also auch in Browsern ohne Translator-API) */
export async function wikiDeutschGespeichert(html: string, sans: string[]): Promise<string | null> {
  const g = await get<{ t: number; html: string; quelle: string }>(`wiki-de|${wikiPfad(sans)}`);
  return g && g.quelle === html ? sicher(String(g.html)) : null;
}

export async function wikiDeutsch(html: string, sans: string[]): Promise<string | null> {
  const key = `wiki-de|${wikiPfad(sans)}`;
  const fertig = await wikiDeutschGespeichert(html, sans);
  if (fertig) return fertig;
  const a = api();
  if (!a) return null;
  try {
    tr ??= await a.create({ sourceLanguage: 'en', targetLanguage: 'de' });
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    // ganze Absätze übersetzen (Satzzusammenhang), Fettdruck innerhalb eines Absatzes geht dabei verloren
    const BLOCK = 'p,li,h1,h2,h3,h4,h5,h6,dd,dt,td,th,blockquote,caption';
    for (const el of doc.body.querySelectorAll<HTMLElement>(BLOCK)) {
      if (el.querySelector(BLOCK)) continue;
      const a = el.querySelector('a');
      const text = (el.textContent ?? '').trim();
      if (text.length < 2 || (a && (a.textContent ?? '').trim() === text)) continue;
      el.textContent = await tr.translate(text);
    }
    const out = sicher(doc.body.firstElementChild!.innerHTML);
    set(key, { t: Date.now(), html: out, quelle: html });
    return out;
  } catch {
    return null;
  }
}
