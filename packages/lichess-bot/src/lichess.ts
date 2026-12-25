// Zugriff auf die Lichess-API: Anfragen nacheinander (so verlangt es Lichess), Streams mit Wächter gegen tote Verbindungen.

export const warte = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class LichessFehler extends Error {
  constructor(readonly status: number, text: string) { super(`Lichess antwortet ${status}: ${text}`); }
}

/** Eine Warteschlange für alle Konten, denn Lichess zählt die Anfragen auch je Internetanschluss */
let schlange: Promise<unknown> = Promise.resolve();
function nacheinander<T>(f: () => Promise<T>): Promise<T> {
  const p = schlange.then(f, f);
  schlange = p.catch(() => {});
  return p;
}

export interface Zeiten { /** Pause nach „zu viele Anfragen“ */ pause429: number; /** so lange darf ein Stream stumm sein (Lichess schickt alle 7 s eine Leerzeile) */ stumm: number; /** Mindestabstand zwischen einer Nachricht und der nächsten Zugerklärung */ chat: number; /** so lange muss Ruhe sein, bevor er selbst einen Bot sucht */ leerlauf: number; /** so lange wartet er auf Antwort; Lichess lässt Herausforderungen nach 20 s verfallen */ antwort: number; /** erste Wartezeit vor dem Neuverbinden */ neu: number }
export const ZEITEN: Zeiten = { pause429: 60_000, stumm: 30_000, chat: 4_000, leerlauf: 30_000, antwort: 25_000, neu: 1_000 };

export class Lichess {
  constructor(private token: string, private basis = 'https://lichess.org', readonly zeiten: Zeiten = ZEITEN) {}

  private kopf() { return { Authorization: `Bearer ${this.token}`, 'User-Agent': 'rule-bot-lichess' }; }

  /** Einzelne Anfrage. Bei 429 wird einmal gewartet und wiederholt, bei Netzfehlern und 5xx bis zu dreimal.
   *  nebenbei: nur ein Versuch, damit Beiwerk wie der Chat keine Züge aufhält */
  anfrage<T = unknown>(methode: 'GET' | 'POST', pfad: string, form?: Record<string, string>, nebenbei = false): Promise<T> {
    return nacheinander(async () => {
      for (let versuch = 1; ; versuch++) {
        let r: Response;
        try {
          r = await fetch(this.basis + pfad, {
            method: methode, headers: this.kopf(), signal: AbortSignal.timeout(nebenbei ? 5_000 : 15_000),
            body: methode === 'POST' ? new URLSearchParams(form ?? {}) : undefined,
          });
        } catch (e) {
          if (nebenbei || versuch >= 3) throw e;
          await warte(this.zeiten.neu * versuch);
          continue;
        }
        if (r.ok) return (await r.json()) as T;
        const text = (await r.text()).slice(0, 200);
        if (nebenbei) throw new LichessFehler(r.status, text);
        if (r.status === 429 && versuch < 2) { await warte(this.zeiten.pause429); continue; }
        if (r.status >= 500 && versuch < 3) { await warte(this.zeiten.neu * versuch); continue; }
        throw new LichessFehler(r.status, text);
      }
    });
  }

  /** Zeilen eines ndjson-Streams; endet, wenn Lichess ihn schließt, und wirft, wenn er verstummt.
   *  verbunden: sofort beim Verbinden, auch wenn lange keine Zeile kommt */
  async *stream<T>(pfad: string, ende?: AbortSignal, verbunden?: () => void): AsyncGenerator<T> {
    const ab = new AbortController();
    const stopp = () => ab.abort();
    ende?.addEventListener('abort', stopp);
    let uhr = setTimeout(stopp, this.zeiten.stumm);
    try {
      const r = await fetch(this.basis + pfad, { headers: { ...this.kopf(), Accept: 'application/x-ndjson' }, signal: ab.signal });
      if (!r.ok) throw new LichessFehler(r.status, (await r.text()).slice(0, 200));
      verbunden?.();
      const dekoder = new TextDecoder();
      let rest = '';
      for await (const teil of r.body as unknown as AsyncIterable<Uint8Array>) {
        clearTimeout(uhr);
        uhr = setTimeout(stopp, this.zeiten.stumm);
        rest += dekoder.decode(teil, { stream: true });
        const zeilen = rest.split('\n');
        rest = zeilen.pop()!;
        for (const z of zeilen) if (z.trim()) yield JSON.parse(z) as T;
      }
    } finally {
      clearTimeout(uhr);
      ende?.removeEventListener('abort', stopp);
      ab.abort();
    }
  }
}

/** Wie lange vor dem nächsten Verbindungsversuch warten */
export function wartezeit(l: Lichess, fehler: unknown, versuch: number): number {
  if (fehler instanceof LichessFehler && fehler.status === 429) return l.zeiten.pause429;
  return Math.min(l.zeiten.neu * 2 ** versuch, 60_000);
}
