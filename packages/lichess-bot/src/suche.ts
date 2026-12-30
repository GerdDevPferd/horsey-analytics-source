// Sucht selbst gewertete Partien gegen andere Bots: solange ein Platz für Menschen frei bleibt, mit Tagesgrenze und wechselnden Gegnern.
import { Lichess, LichessFehler } from './lichess';
import type { Plaetze } from './konto';
import type { Messung } from './messung';
import { ABGEBROCHEN } from './menschen';
import { stufe } from '../../regel-engine/src/engine';

const STUNDE = 3_600_000;
export const TAG = 24 * STUNDE;
/** So lange kommt derselbe Bot nach einer Partie im selben Tempo oder einem „später“ nicht dran. Ein ganzer Tag ließe bei 70 Partien
 *  zu wenige nahe Gegner übrig; Wiederholungen bremst schon die Formel. */
const WIEDER = 6 * STUNDE;

/** Steht in bot-suche.json, damit ein Neustart weder Tageszähler noch Sperren zurücksetzt */
export interface SucheStand {
  /** Partien gegen Bots: id → Beginn, Gegner und Tempo (fehlt in älteren Dateien, bis Lichess es nachliefert) */
  partien: Record<string, { zeit: number; gegner: string; tempo?: string }>;
  /** „name@blitz“ → alle bisherigen Partien gegeneinander in diesem Tempo, egal wer herausgefordert hat (Leon 30.12.);
   *  fehlt in älteren Dateien und wird dann einmal aus den Partien auf Lichess gezählt */
  jeTempo?: Record<string, number>;
  /** Bots, die abgelehnt oder nicht geantwortet haben: Name → gesperrt bis; „name@blitz“ nur für dieses Tempo */
  gesperrt: Record<string, number>;
  /** Bots, die nicht geantwortet haben: Name → wie oft in Folge; eine Partie löscht den Eintrag */
  stumm?: Record<string, number>;
  /** vorher keine neue Herausforderung */
  fruehestens: number;
  /** die Pause bis dahin verlangt Lichess; nur dann gilt sie auch nach einem Neustart */
  gebremst?: boolean;
  /** Fehlversuche in Folge, für wachsende Pausen */
  fehlversuche: number;
}
export const leererStand = (): SucheStand => ({ partien: {}, jeTempo: {}, gesperrt: {}, fruehestens: 0, fehlversuche: 0 });

export interface BotProfil {
  username: string;
  disabled?: boolean;
  tosViolation?: boolean;
  perfs?: Record<string, { games: number; rating: number; prov?: boolean } | undefined>;
}

/** „10+0“ → Sekunden; null, wenn es kein Format ist, das der Bot auch selbst annimmt */
export interface Bedenkzeit { limit: number; increment: number; tempo: 'bullet' | 'blitz' | 'rapid' | 'classical' }
/** Kürzeste erwartete Dauer in Sekunden (Startzeit + 40 Züge Zuschlag): 2+1. Bei weniger entscheidet die Leitung, nicht die Spielstärke */
export const KUERZESTE = 160;
export function liesBedenkzeit(s: string): Bedenkzeit | null {
  const m = s.trim().match(/^(\d{1,2})\s*\+\s*(\d{1,2})$/);
  if (!m) return null;
  const limit = Number(m[1]) * 60, increment = Number(m[2]);
  const dauer = limit + 40 * increment;
  if (limit < 60 || dauer < KUERZESTE || limit > 1800 || increment > 30) return null;
  return { limit, increment, tempo: dauer < 180 ? 'bullet' : dauer < 480 ? 'blitz' : dauer < 1500 ? 'rapid' : 'classical' };
}
/** „10+0, 5+0, 2+1“ → alle; null, wenn eine davon nicht stimmt */
export function liesBedenkzeiten(s: string): Bedenkzeit[] | null {
  const l = s.split(',').map(liesBedenkzeit);
  return l.every((x) => x !== null) ? l : null;
}
/** Welche Bedenkzeit als Nächstes: erst die mit vorläufigem Rating, dann die mit weniger Partien am letzten Tag. So bekommt jedes Rating,
 *  unter dem Menschen den Bot fordern können, einen echten Wert (Leon 25.12.), und ein neues Tempo verdrängt danach die anderen nicht. */
export function waehleBedenkzeit(l: Bedenkzeit[], perfs: BotProfil['perfs'], heute: (tempo: string) => number = () => 0): Bedenkzeit {
  const rang = (b: Bedenkzeit) => { const p = perfs?.[b.tempo]; return (p && !p.prov ? 1e9 + heute(b.tempo) * 1e6 : 0) + (p?.games ?? 0); };
  return l.reduce((a, b) => (rang(b) < rang(a) ? b : a));
}

/** Messpartien nur im Schnellschach, denn dafür gelten die Ratings der Stufen */
const MESSZEIT: Bedenkzeit = { limit: 600, increment: 0, tempo: 'rapid' };

const WEITESTER = 500;
/** Kleinster Wert gewinnt (Leon 25.12.: Abstand mal Partienzahl, quadriert). Ohne die 50 wäre ein Bot mit genau gleichem
 *  Rating immer dran, ohne die 1 zählte bei neuen Gegnern der Abstand nicht. */
const kostenAus = (abstand: number, partien: number) => (abstand + 50) * (partien + 1) ** 2;

/** Um dieses Rating herum wird gesucht. Neue Bot-Konten beginnen bei 3000: Solange das Rating vorläufig ist,
 *  zählt darum die gemessene Stärke der Stufe (im Blitz rund 230 niedriger, siehe STUFEN).
 *  Bullet: Bei 135 Bots mit gefestigten Ratings lag es am 30.12. im Mittel 50 unter dem Schnellschach. */
const ABSCHLAG: Record<string, number> = { blitz: 230, bullet: 50 };
export const zielRating = (nr: number, tempo: string, p?: { rating: number; prov?: boolean }) =>
  p && !p.prov ? p.rating : stufe(nr).elo - (ABSCHLAG[tempo] ?? 0);

/** Gegner mit wenigen bisherigen Partien und nahem Rating */
export function waehleGegner(bots: BotProfil[], tempo: string, ziel: number, gesperrt: (name: string) => boolean, gespielt: (name: string) => number = () => 0): BotProfil | null {
  const abstand = (b: BotProfil) => Math.abs(b.perfs![tempo]!.rating - ziel);
  const kosten = (b: BotProfil) => kostenAus(abstand(b), gespielt(b.username.toLowerCase()));
  const geeignet = bots.filter((b) => {
    const p = b.perfs?.[tempo];
    // Nur gefestigte Ratings: ein Gegner mit vorläufigem Rating sagt wenig über die eigene Stärke
    return p && !p.prov && p.games >= 30 && !b.disabled && !b.tosViolation && !gesperrt(b.username.toLowerCase()) && abstand(b) <= WEITESTER;
  });
  return geeignet.reduce<BotProfil | null>((best, b) => (best && kosten(best) <= kosten(b) ? best : b), null);
}

/** Lichess nennt Fehler als {"error":"…"} */
const klartext = (e: Error) => e.message.match(/"error"\s*:\s*"([^"]+)"/)?.[1] ?? e.message;

/** So viele Bots, die ihre 100 Partien schon hatten, überspringt er am Stück */
const AM_STUECK = 5;

/** Sperre nach dem n-ten Schweigen desselben Bots in Folge */
const STUMM_TAGE = [1, 3, 7];

/** Pause nach dem n-ten Fehlversuch in Folge. Lichess erlaubt 200 Herausforderungen an Bots am Tag (lila, Limiters.scala),
 *  darum nach zehn vergeblichen langsamer */
export const pause = (n: number) => (n < 10 ? 30_000 : 5 * 60_000);

export interface SucheOpt {
  ich: string;
  /** alle eigenen Konten; gegen sie wird nie gespielt (das wäre Rating-Schieberei) */
  eigene: string[];
  lichess: Lichess;
  plaetze: Plaetze;
  /** Stufe, auf der er gewertet spielt */
  stufe: number;
  bedenkzeit: string;
  amTag: number;
  stand: SucheStand;
  /** misst nebenbei untere Stufen in ungewerteten Partien */
  messung?: Messung;
  speichere: () => void;
  melde: (s: string) => void;
  jetzt?: () => number;
}

export class Suche {
  private offen: { id: string; name: string; tempo: string; frei: boolean; bis: number } | null = null;
  /** Absagen, die schneller da waren als die Antwort auf die Herausforderung selbst */
  private frueh = new Map<string, string | undefined>();
  private laeuft = false;
  private bots: { zeit: number; liste: BotProfil[] } | null = null;
  private vollGemeldet = false;
  private jetzt: () => number;
  constructor(private o: SucheOpt) {
    this.jetzt = o.jetzt ?? Date.now;
    if (!o.stand.gebremst) { o.stand.fruehestens = 0; o.stand.fehlversuche = 0; }
  }

  private zaehle(gegner: string, tempo: string, n: number) {
    // Noch nicht von Lichess geholt: holeAlte zählt diese Partie dann mit
    const g = this.o.stand.jeTempo, name = `${gegner}@${tempo}`.toLowerCase();
    if (g) g[name] = Math.max(0, (g[name] ?? 0) + n);
  }

  /** Ältere Dateien kennen das Tempo der Partien nicht. Einmal alle Partien des Kontos durchgehen und je Tempo zählen */
  private async holeAlte() {
    const { o } = this, s = o.stand;
    const alle = new Map<string, { gegner: string; tempo: string }>();
    type Seite = { user?: { id: string; title?: string } };
    for await (const g of o.lichess.stream<{ id: string; speed: string; status: string; players: { white: Seite; black: Seite } }>(`/api/games/user/${o.ich}?moves=false`)) {
      const er = [g.players.white.user, g.players.black.user].find((u) => u && u.id !== o.ich.toLowerCase());
      if (er?.title === 'BOT' && !ABGEBROCHEN.has(g.status)) alle.set(g.id, { gegner: er.id, tempo: g.speed });
    }
    for (const [id, p] of Object.entries(s.partien)) {
      p.tempo ??= alle.get(id)?.tempo;
      // läuft gerade und fehlt darum noch auf Lichess
      if (p.tempo && !alle.has(id)) alle.set(id, { gegner: p.gegner, tempo: p.tempo });
    }
    s.jeTempo = {};
    for (const p of alle.values()) this.zaehle(p.gegner, p.tempo, 1);
    delete (s as { gespielt?: unknown }).gespielt;
    o.speichere();
    o.melde(`Bisherige Partien gegen Bots je Tempo gezählt (${alle.size}).`);
  }

  /** Partien gegen Bots in den letzten 24 Stunden (so zählt auch Lichess) */
  heute(): number { return Object.values(this.o.stand.partien).filter((p) => p.zeit > this.jetzt() - TAG).length; }
  get tagVoll() { return this.heute() >= this.o.amTag; }

  /** Eine Partie gegen einen Bot hat begonnen, gesucht oder angenommen */
  beginnt(id: string, gegner: string, tempo: string) {
    const s = this.o.stand;
    delete s.stumm?.[gegner.toLowerCase()];
    if (!s.partien[id]) { s.partien[id] = { zeit: this.jetzt(), gegner: gegner.toLowerCase(), tempo }; this.zaehle(gegner, tempo, 1); }
    for (const [k, p] of Object.entries(s.partien)) if (p.zeit < this.jetzt() - 7 * TAG) delete s.partien[k];
    for (const [k, bis] of Object.entries(s.gesperrt)) if (bis < this.jetzt()) delete s.gesperrt[k];
    if (this.offen?.id === id) { this.offen = null; s.fehlversuche = 0; }
    this.o.speichere();
  }

  /** Abgebrochen: zählt nicht als Partie gegeneinander, und derselbe Bot kommt eine Woche nicht dran */
  abgebrochen(id: string, gegner: string, tempo: string) { this.zaehle(gegner, tempo, -1); delete this.o.stand.partien[id]?.tempo; this.sperre(gegner, 7 * TAG); this.o.speichere(); }

  private sperre(name: string, dauer: number) { this.o.stand.gesperrt[name.toLowerCase()] = this.jetzt() + dauer; }
  private fehlschlag(mindestens = 0, gebremst = false) {
    const s = this.o.stand;
    s.fehlversuche++;
    s.fruehestens = this.jetzt() + Math.max(mindestens, pause(s.fehlversuche));
    s.gebremst = gebremst;
    if (s.fruehestens - this.jetzt() > 60_000) this.o.melde(`Nächste Suche nach einem Bot um ${this.uhrzeit(s.fruehestens)}.`);
    this.o.speichere();
  }

  abgelehnt(id: string, grund?: string) {
    if (this.offen?.id !== id) { this.frueh.set(id, grund); return; }
    const { name, tempo, frei } = this.offen;
    this.offen = null;
    this.o.messung?.vergiss(name);
    this.o.plaetze.gib(id);
    this.o.melde(`${name} lehnt ab${grund ? ` (${grund})` : ''}`);
    // „später“ heißt nur gerade nicht; andere Gründe gelten auch morgen noch
    const nurTempo = /^(timecontrol|toofast|tooslow)$/i.test(grund ?? '');
    // „nur gewertet“ sperrt ihn nicht für die gewertete Suche
    const nurGewertet = frei && /^rated$/i.test(grund ?? '');
    this.sperre(nurTempo ? `${name}@${tempo}` : nurGewertet ? `${name}@frei` : name, grund === 'later' ? WIEDER : 7 * TAG);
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
        o.messung?.vergiss(name);
        o.plaetze.gib(id);
        const stumm = (o.stand.stumm ??= {}), n = (stumm[name.toLowerCase()] ?? 0) + 1;
        stumm[name.toLowerCase()] = n;
        const tage = STUMM_TAGE[Math.min(n, STUMM_TAGE.length) - 1];
        o.melde(`${name} antwortet nicht und kommt ${tage === 1 ? 'einen Tag' : `${tage} Tage`} nicht mehr dran`);
        this.sperre(name, tage * TAG);
        this.fehlschlag();
        return;
      }
      if (this.jetzt() < o.stand.fruehestens || !o.plaetze.platzFuerBot || !o.plaetze.ruheSeit(o.lichess.zeiten.leerlauf)) return;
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
    // Platz sofort belegen, damit nicht zwei Konten gleichzeitig suchen
    const platz = `suche-${o.ich}`;
    o.plaetze.nimm(platz);
    try {
      for (let i = 1; await this.versuche(); i++) if (i === AM_STUECK) { this.fehlschlag(); break; }
    } finally { o.plaetze.gib(platz); }
  }

  private uhrzeit(ms: number) {
    const d = new Date(ms);
    const uhr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    return `${d.toDateString() === new Date(this.jetzt()).toDateString() ? '' : 'morgen '}${uhr} Uhr`;
  }

  /** true: Der gewählte Bot hatte seine 100 Partien schon, gleich den nächsten nehmen */
  private async versuche(): Promise<boolean> {
    const { o } = this;
    let name = '';
    try {
      if (!o.stand.jeTempo) await this.holeAlte();
      const ich = await o.lichess.anfrage<BotProfil>('GET', '/api/account', undefined, true);
      if (!this.bots || this.bots.zeit < this.jetzt() - 5 * 60_000) {
        const liste: BotProfil[] = [];
        for await (const b of o.lichess.stream<BotProfil>('/api/bot/online?nb=512')) liste.push(b);
        this.bots = { zeit: this.jetzt(), liste };
      }
      const bots = this.bots.liste;
      const s = o.stand;
      const eigene = new Set(o.eigene.map((x) => x.toLowerCase()));
      const seit = (ms: number) => Object.values(s.partien).filter((p) => p.zeit > this.jetzt() - ms);
      const neulich = new Set(seit(WIEDER).map((p) => `${p.gegner}@${p.tempo}`));
      // Messpartien kennen keine Wartezeit bis zum nächsten Mal gegen denselben Bot, dort sorgt allein die Formel für Abwechslung
      const waehle = (tempo: string, ziel: number, messStufe?: number) => waehleGegner(bots, tempo, ziel,
        (n) => eigene.has(n) || (messStufe === undefined ? neulich.has(`${n}@${tempo}`) : o.messung!.spieltGerade(n))
          || [n, `${n}@${tempo}`, ...(messStufe === undefined ? [] : [`${n}@frei`])].some((x) => (s.gesperrt[x] ?? 0) > this.jetzt()),
        (n) => (messStufe === undefined ? s.jeTempo![`${n}@${tempo}`] ?? 0 : o.messung!.gespielt(messStufe, n)));
      // Fehlen Messpartien, gehen sie vor; findet sich für keine Stufe ein Gegner, sucht er gewertet weiter
      let zeit = MESSZEIT, g: BotProfil | null = null, mess: number | undefined;
      for (const m of o.messung?.offen() ?? []) if ((g = waehle(zeit.tempo, m.ziel, m.stufe))) { mess = m.stufe; break; }
      // Ist im fälligen Tempo niemand passend, kommt das nächste
      for (let l = liesBedenkzeiten(o.bedenkzeit)!; !g && l.length; l = l.filter((x) => x !== zeit)) {
        zeit = waehleBedenkzeit(l, ich.perfs, (tempo) => seit(TAG).filter((p) => p.tempo === tempo).length);
        g = waehle(zeit.tempo, zielRating(o.stufe, zeit.tempo, ich.perfs?.[zeit.tempo]));
      }
      if (!g) { o.melde('Gerade ist kein passender Bot online.'); this.fehlschlag(15 * 60_000); return false; }
      // Ist inzwischen jemand gekommen, geht der vor (der eigene Platz ist hier schon mitgezählt)
      if (o.plaetze.schluss || o.plaetze.laufend >= o.plaetze.anzahl) return false;
      name = g.username;
      if (mess !== undefined) o.messung!.merkeVor(name, mess);
      const h = await o.lichess.anfrage<{ id?: string; challenge?: { id: string } }>('POST', `/api/challenge/${encodeURIComponent(name)}`, {
        rated: String(mess === undefined), 'clock.limit': String(zeit.limit), 'clock.increment': String(zeit.increment), color: 'random', variant: 'standard',
      }, true);
      const id = h.id ?? h.challenge?.id;
      if (!id) throw new Error('Lichess nennt keine Partie-Kennung');
      const bisher = mess === undefined ? s.jeTempo![`${name.toLowerCase()}@${zeit.tempo}`] ?? 0 : o.messung!.gespielt(mess, name.toLowerCase());
      o.melde(`fordert ${name} heraus (${g.perfs![zeit.tempo]!.rating}, ${zeit.limit / 60}+${zeit.increment}, ${mess === undefined ? 'gewertet' : `ungewertet, Messung Stufe ${mess}`}, bisher ${bisher} ${bisher === 1 ? 'Partie' : 'Partien'} gegeneinander${mess === undefined ? ' in diesem Tempo' : ''})`);
      // Die Partie kann schon laufen, bevor diese Antwort da ist
      if (s.partien[id]) { s.fehlversuche = 0; o.speichere(); return false; }
      o.plaetze.nimm(id);
      this.offen = { id, name, tempo: zeit.tempo, frei: mess !== undefined, bis: this.jetzt() + o.lichess.zeiten.antwort };
      if (this.frueh.has(id)) this.abgelehnt(id, this.frueh.get(id));
      this.frueh.clear();
    } catch (e) {
      if (name) o.messung?.vergiss(name);
      const text = (e as Error).message;
      const sekunden = Number(text.match(/"seconds"\s*:\s*(\d+)/)?.[1] ?? 0);
      const wirSelbst = /\byou played\b/i.test(text);
      if (name && !wirSelbst && /"[^"]+ played \d+ games/i.test(text)) {
        const bis = this.jetzt() + (sekunden * 1000 || TAG);
        o.melde(`${name} hat heute schon 100 Partien gegen Bots gespielt und ist bis ${this.uhrzeit(bis)} gesperrt, er nimmt den nächsten.`);
        o.stand.gesperrt[name.toLowerCase()] = bis;
        o.speichere();
        return true;
      }
      o.melde(wirSelbst ? `Lichess erlaubt gerade keine weiteren Partien gegen Bots (höchstens 100 am Tag).` : `Suche nach einem Bot: ${klartext(e as Error)}`);
      if (e instanceof LichessFehler && (e.status === 401 || e.status === 403)) { this.fehlschlag(STUNDE); return false; }
      const nurErr = !!name && !wirSelbst && e instanceof LichessFehler && e.status === 400;
      if (nurErr) this.sperre(name, TAG);
      const gebremst = wirSelbst || (!nurErr && e instanceof LichessFehler && e.status === 429);
      this.fehlschlag(gebremst ? Math.max(STUNDE, sekunden * 1000) : 0, gebremst);
    }
    return false;
  }
}
