// Sucht selbst gewertete Partien gegen andere Bots: nur im Leerlauf, eine zur Zeit, mit Tagesgrenze und wechselnden Gegnern.
import { Lichess, LichessFehler } from './lichess';
import type { Plaetze } from './konto';

const STUNDE = 3_600_000;
export const TAG = 24 * STUNDE;

/** Steht in bot-suche.json, damit ein Neustart weder Tageszähler noch Sperren zurücksetzt */
export interface SucheStand {
  /** Partien gegen Bots: id → Beginn und Gegner */
  partien: Record<string, { zeit: number; gegner: string }>;
  /** Name → alle bisherigen Partien gegeneinander, egal wer herausgefordert hat; fehlt in Dateien der ersten Fassung */
  gespielt?: Record<string, number>;
  /** Bots, die abgelehnt oder nicht geantwortet haben: Name → gesperrt bis */
  gesperrt: Record<string, number>;
  /** vorher keine neue Herausforderung */
  fruehestens: number;
  /** Fehlversuche in Folge, für wachsende Pausen */
  fehlversuche: number;
}
export const leererStand = (): SucheStand => ({ partien: {}, gesperrt: {}, fruehestens: 0, fehlversuche: 0 });

export interface BotProfil {
  username: string;
  disabled?: boolean;
  tosViolation?: boolean;
  perfs?: Record<string, { games: number; rating: number; prov?: boolean } | undefined>;
}

/** „10+0“ → Sekunden; null, wenn es kein Format ist, das der Bot auch selbst annimmt */
export function liesBedenkzeit(s: string): { limit: number; increment: number; tempo: 'blitz' | 'rapid' | 'classical' } | null {
  const m = s.trim().match(/^(\d{1,2})\s*\+\s*(\d{1,2})$/);
  if (!m) return null;
  const limit = Number(m[1]) * 60, increment = Number(m[2]);
  const dauer = limit + 40 * increment;
  if (limit < 60 || dauer < 180 || limit > 1800 || increment > 30) return null;
  return { limit, increment, tempo: dauer < 480 ? 'blitz' : dauer < 1500 ? 'rapid' : 'classical' };
}

/** Jede bisherige Partie gegeneinander zählt so viel wie dieser Rating-Abstand */
const JE_PARTIE = 100;
const WEITESTER = 500;

/** Gegner mit wenigen bisherigen Partien und nahem Rating. Solange das eigene Rating vorläufig ist,
 *  gibt es keinen Höchstabstand: Es kann weit über allen Bots liegen und fiele sonst nie. */
export function waehleGegner(bots: BotProfil[], tempo: string, ich: { rating: number; prov?: boolean }, gesperrt: (name: string) => boolean, gespielt: (name: string) => number = () => 0): BotProfil | null {
  const abstand = (b: BotProfil) => Math.abs(b.perfs![tempo]!.rating - ich.rating);
  const kosten = (b: BotProfil) => abstand(b) + JE_PARTIE * gespielt(b.username.toLowerCase());
  const geeignet = bots.filter((b) => {
    const p = b.perfs?.[tempo];
    // Nur gefestigte Ratings: ein Gegner mit vorläufigem Rating sagt wenig über die eigene Stärke
    return p && !p.prov && p.games >= 30 && !b.disabled && !b.tosViolation && !gesperrt(b.username.toLowerCase()) && (ich.prov || abstand(b) <= WEITESTER);
  });
  return geeignet.reduce<BotProfil | null>((best, b) => (best && kosten(best) <= kosten(b) ? best : b), null);
}

/** Pause nach dem n-ten Fehlversuch in Folge: 1, 2, 4, 8, dann 15 Minuten */
export const pause = (n: number) => Math.min(60_000 * 2 ** (n - 1), 15 * 60_000);

export interface SucheOpt {
  ich: string;
  /** alle eigenen Konten; gegen sie wird nie gespielt (das wäre Rating-Schieberei) */
  eigene: string[];
  lichess: Lichess;
  plaetze: Plaetze;
  bedenkzeit: string;
  amTag: number;
  stand: SucheStand;
  speichere: () => void;
  melde: (s: string) => void;
  jetzt?: () => number;
}

export class Suche {
  private offen: { id: string; name: string; bis: number } | null = null;
  /** Absagen, die schneller da waren als die Antwort auf die Herausforderung selbst */
  private frueh = new Map<string, string | undefined>();
  private laeuft = false;
  private bots: { zeit: number; liste: BotProfil[] } | null = null;
  private vollGemeldet = false;
  private jetzt: () => number;
  constructor(private o: SucheOpt) {
    this.jetzt = o.jetzt ?? Date.now;
    if (!o.stand.gespielt) {
      o.stand.gespielt = {};
      for (const p of Object.values(o.stand.partien)) this.zaehle(p.gegner, 1);
    }
  }

  private zaehle(gegner: string, n: number) {
    const g = this.o.stand.gespielt!, name = gegner.toLowerCase();
    g[name] = Math.max(0, (g[name] ?? 0) + n);
  }

  /** Partien gegen Bots in den letzten 24 Stunden (so zählt auch Lichess) */
  heute(): number { return Object.values(this.o.stand.partien).filter((p) => p.zeit > this.jetzt() - TAG).length; }
  get tagVoll() { return this.heute() >= this.o.amTag; }

  /** Eine Partie gegen einen Bot hat begonnen, gesucht oder angenommen */
  beginnt(id: string, gegner: string) {
    const s = this.o.stand;
    if (!s.partien[id]) { s.partien[id] = { zeit: this.jetzt(), gegner: gegner.toLowerCase() }; this.zaehle(gegner, 1); }
    for (const [k, p] of Object.entries(s.partien)) if (p.zeit < this.jetzt() - 7 * TAG) delete s.partien[k];
    for (const [k, bis] of Object.entries(s.gesperrt)) if (bis < this.jetzt()) delete s.gesperrt[k];
    if (this.offen?.id === id) { this.offen = null; s.fehlversuche = 0; }
    this.o.speichere();
  }

  /** Abgebrochen: zählt nicht als Partie gegeneinander, und derselbe Bot kommt eine Woche nicht dran */
  abgebrochen(gegner: string) { this.zaehle(gegner, -1); this.sperre(gegner, 7 * TAG); this.o.speichere(); }

  private sperre(name: string, dauer: number) { this.o.stand.gesperrt[name.toLowerCase()] = this.jetzt() + dauer; }
  private fehlschlag(mindestens = 0) {
    const s = this.o.stand;
    s.fehlversuche++;
    s.fruehestens = this.jetzt() + Math.max(mindestens, pause(s.fehlversuche));
    this.o.speichere();
  }

  abgelehnt(id: string, grund?: string) {
    if (this.offen?.id !== id) { this.frueh.set(id, grund); return; }
    const { name } = this.offen;
    this.offen = null;
    this.o.plaetze.gib(id);
    this.o.melde(`${name} lehnt ab${grund ? ` (${grund})` : ''}`);
    // „später“ heißt nur gerade nicht; andere Gründe gelten auch morgen noch
    this.sperre(name, grund === 'later' ? TAG : 7 * TAG);
    this.fehlschlag();
  }

  /** Einmal je Sekunde aufrufen, solange die Verbindung steht. laeuft(id): Hat diese Partie begonnen? */
  async schritt(laeuft: (id: string) => boolean): Promise<void> {
    const { o } = this;
    if (this.laeuft) return;
    this.laeuft = true;
    try {
      if (this.offen) {
        if (laeuft(this.offen.id)) return;
        if (this.jetzt() < this.offen.bis) return;
        const { id, name } = this.offen;
        // Keine Antwort: zurückziehen. Wurde sie im selben Moment angenommen, bricht Lichess die Partie dadurch ab.
        await o.lichess.anfrage('POST', `/api/challenge/${id}/cancel`, {}, true).catch(() => {});
        if (!this.offen || laeuft(id)) return;
        this.offen = null;
        o.plaetze.gib(id);
        o.melde(`${name} antwortet nicht`);
        this.sperre(name, TAG);
        this.fehlschlag();
        return;
      }
      if (this.jetzt() < o.stand.fruehestens || !o.plaetze.leerSeit(o.lichess.zeiten.leerlauf)) return;
      if (this.tagVoll) {
        if (!this.vollGemeldet) o.melde(`${o.amTag} Partien gegen Bots in 24 Stunden sind gespielt, er sucht später weiter.`);
        this.vollGemeldet = true;
        return;
      }
      this.vollGemeldet = false;
      await this.fordereHeraus();
    } finally { this.laeuft = false; }
  }

  private async fordereHeraus() {
    const { o } = this;
    const zeit = liesBedenkzeit(o.bedenkzeit)!;
    // Platz sofort belegen, damit nicht zwei Konten gleichzeitig suchen
    const platz = `suche-${o.ich}`;
    o.plaetze.nimm(platz);
    o.plaetze.bots.add(platz);
    let name = '';
    try {
      const ich = await o.lichess.anfrage<BotProfil>('GET', '/api/account', undefined, true);
      if (!this.bots || this.bots.zeit < this.jetzt() - 5 * 60_000) {
        const liste: BotProfil[] = [];
        for await (const b of o.lichess.stream<BotProfil>('/api/bot/online?nb=512')) liste.push(b);
        this.bots = { zeit: this.jetzt(), liste };
      }
      const s = o.stand;
      const eigene = new Set(o.eigene.map((x) => x.toLowerCase()));
      const neulich = new Set(Object.values(s.partien).filter((p) => p.zeit > this.jetzt() - TAG).map((p) => p.gegner));
      const g = waehleGegner(this.bots.liste, zeit.tempo, ich.perfs?.[zeit.tempo] ?? { rating: 1500, prov: true }, (n) => eigene.has(n) || neulich.has(n) || (s.gesperrt[n] ?? 0) > this.jetzt(), (n) => s.gespielt![n] ?? 0);
      if (!g) { o.melde('Gerade ist kein passender Bot online.'); this.fehlschlag(15 * 60_000); return; }
      // Ist inzwischen jemand gekommen, geht der vor
      if (o.plaetze.schluss || o.plaetze.laufend > 1) return;
      name = g.username;
      const h = await o.lichess.anfrage<{ id?: string; challenge?: { id: string } }>('POST', `/api/challenge/${encodeURIComponent(name)}`, {
        rated: 'true', 'clock.limit': String(zeit.limit), 'clock.increment': String(zeit.increment), color: 'random', variant: 'standard',
      }, true);
      const id = h.id ?? h.challenge?.id;
      if (!id) throw new Error('Lichess nennt keine Partie-Kennung');
      const bisher = s.gespielt![name.toLowerCase()] ?? 0;
      o.melde(`fordert ${name} heraus (${g.perfs![zeit.tempo]!.rating}, ${o.bedenkzeit}, gewertet, bisher ${bisher} ${bisher === 1 ? 'Partie' : 'Partien'} gegeneinander)`);
      // Die Partie kann schon laufen, bevor diese Antwort da ist
      if (s.partien[id]) { s.fehlversuche = 0; o.speichere(); return; }
      o.plaetze.nimm(id);
      o.plaetze.bots.add(id);
      this.offen = { id, name, bis: this.jetzt() + o.lichess.zeiten.antwort };
      if (this.frueh.has(id)) this.abgelehnt(id, this.frueh.get(id));
      this.frueh.clear();
    } catch (e) {
      const text = (e as Error).message;
      o.melde(`Suche nach einem Bot: ${text}`);
      if (e instanceof LichessFehler && (e.status === 401 || e.status === 403)) { this.fehlschlag(STUNDE); return; }
      // „Dieser Bot hat heute schon 100 Partien gespielt“ betrifft nur ihn, sonst sind wir selbst gebremst
      const wirSelbst = /\byou played\b/i.test(text);
      const nurErr = !!name && !wirSelbst && e instanceof LichessFehler && (e.status === 400 || new RegExp(`\\b${name} played`, 'i').test(text));
      if (nurErr) this.sperre(name, TAG);
      const sekunden = Number(text.match(/"seconds"\s*:\s*(\d+)/)?.[1] ?? 0);
      this.fehlschlag(wirSelbst || (!nurErr && e instanceof LichessFehler && e.status === 429) ? Math.max(STUNDE, sekunden * 1000) : 0);
    } finally { o.plaetze.gib(platz); }
  }
}
