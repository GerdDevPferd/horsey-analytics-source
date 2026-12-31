// Anfragen mit Zeitlimit und Fehlermeldungen, die man versteht. Kommt so lange nichts Neues an, gilt die Verbindung als
// weg; ohne Limit bliebe „lädt …“ für immer stehen. Gemessen wird nur, solange wir warten: Ein langer, laufender Strom
// (Partien von Lichess) darf beliebig lange dauern.
import { t } from './i18n.svelte';

export const WARTEN_MS = 30_000;

/** Ein Dienst war nicht zu erreichen; message ist schon der Satz für den Nutzer */
export class NetzFehler extends Error {
  override name = 'NetzFehler';
  constructor(public dienst = '', public zeit = false) {
    super(zeit ? t('nf.zeit', { d: dienst || t('nf.gegenstelle') }) : dienst ? t('nf.dienst', { d: dienst }) : t('nf.internet'));
  }
}

const abbruch = (e: unknown) => (e as Error)?.name === 'AbortError';
/** Texte von Chrome, Firefox und Safari, wenn eine Anfrage oder ein Programmteil nicht durchkommt */
const NETZ = /failed to fetch|load failed|networkerror|network error|network connection was lost|internet connection appears to be offline|error loading dynamically imported module|importing a module script failed|unable to preload css|error in input stream|network changed/i;
export const istNetzFehler = (e: unknown): boolean =>
  e instanceof NetzFehler || (e as Error)?.name === 'TimeoutError' || (!abbruch(e) && NETZ.test(String((e as Error)?.message ?? e)));

/** Fehler als Satz für den Nutzer. dienst: mit wem gerade gesprochen wurde, falls bekannt („Lichess“) */
export function fehlerText(e: unknown, dienst = ''): string {
  if (e instanceof NetzFehler) return e.message;
  if ((e as Error)?.name === 'TimeoutError') return new NetzFehler(dienst, true).message;
  if (istNetzFehler(e)) return new NetzFehler(dienst).message;
  return String((e as Error)?.message || e);
}

/** Körper der Antwort durchreichen; bleibt er ms lang stumm, endet er mit einem NetzFehler */
function mitLimit(body: ReadableStream<Uint8Array>, dienst: string, ms: number, ende: () => void): ReadableStream<Uint8Array> {
  const leser = body.getReader();
  return new ReadableStream<Uint8Array>(
    {
      async pull(c) {
        let uhr: ReturnType<typeof setTimeout> | undefined;
        const zuSpaet = new Promise<never>((_, nein) => (uhr = setTimeout(() => nein(new NetzFehler(dienst, true)), ms)));
        try {
          const { done, value } = await Promise.race([leser.read(), zuSpaet]);
          if (done) c.close();
          else c.enqueue(value);
        } catch (e) {
          c.error(abbruch(e) || e instanceof NetzFehler ? e : new NetzFehler(dienst));
          ende();
        } finally {
          clearTimeout(uhr);
        }
      },
      cancel: (grund) => leser.cancel(grund),
    },
    { highWaterMark: 0 },
  );
}

/** wie fetch, aber mit Zeitlimit (auch während der Antwort) und NetzFehler statt „Failed to fetch“ */
export async function holen(url: string, init: RequestInit = {}, dienst = '', ms = WARTEN_MS): Promise<Response> {
  const ctl = new AbortController();
  const von = init.signal;
  von?.throwIfAborted();
  const weiter = () => ctl.abort(von?.reason);
  von?.addEventListener('abort', weiter, { once: true });
  let zuSpaet = false;
  const uhr = setTimeout(() => ((zuSpaet = true), ctl.abort()), ms);
  let r: Response;
  try {
    r = await fetch(url, { ...init, signal: ctl.signal });
  } catch (e) {
    von?.removeEventListener('abort', weiter);
    if (zuSpaet) throw new NetzFehler(dienst, true);
    if (von?.aborted || abbruch(e)) throw e;
    console.warn(`${dienst || url}: ${String(e)}`);
    throw new NetzFehler(dienst);
  } finally {
    clearTimeout(uhr);
  }
  // 204 usw. dürfen keinen Körper haben, Chrome liefert trotzdem einen leeren Strom
  if (!r.body || [204, 205, 304].includes(r.status)) return r;
  return new Response(mitLimit(r.body as ReadableStream<Uint8Array>, dienst, ms, () => ctl.abort()), { status: r.status, statusText: r.statusText, headers: r.headers });
}
