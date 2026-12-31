// Buchleser: liest beim Blättern selbst die Diagramme und Züge der Seite (Leon 29.12.). Erst die offene Seite; nur wenn dort
// Züge ohne Stellung bleiben, auch die Seiten davor und die, auf denen das genannte Diagramm steht („Lösung zu Aufgabe 1-3“).
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { get, set } from './db';
import { rechnen } from './buchArbeit';
import { brettBilder, flaechen, seitenBild, textLesen, type Flaeche } from './buchSeite';
import { teilbaum } from './buchBaum';
import type { Knoten } from './analysis';
import { nummern } from './buchLexer';
import type { Lesung } from './buchRechnen';
import type { Brett } from './brettSuche';
import type { Vorlagen } from './diagramm';
import type { Stueck } from './buchText';
import type { BuchDiagramm, Gelesen, Zeichen } from './buchZuege';

export interface SeitenDiagramm extends BuchDiagramm, Brett {
  dreh: boolean;
  fen: string;
  /** zweifelhafte Felder */
  unsicher: string[];
  /** ohne Zweifel, kann sofort aufs Brett */
  klar: boolean;
}
export interface Gesammelt {
  seite: number;
  /** Nummer auf der Seite, in Lesefolge */
  nr: number;
  d: SeitenDiagramm;
  knoten: Knoten[];
}
interface Gemerkt {
  v: number;
  seiten: Record<number, SeitenDiagramm[]>;
  zeichen: Zeichen;
}
/** erhöhen, wenn die Erkennung besser wird: dann liest die App die Bücher neu */
const FASSUNG = 2;
/** so viele Seiten zurück sucht die App nach dem Anfang der Partie */
const ZURUECK = 8;

/** Diagramm in die Liste einer Seite setzen, an die Stelle eines schon erkannten am selben Ort */
export function einsetzen(liste: SeitenDiagramm[], d: SeitenDiagramm): SeitenDiagramm[] {
  const i = liste.findIndex((x) => Math.abs(x.x + x.w / 2 - d.x - d.w / 2) < x.w / 2 && Math.abs(x.y + x.h / 2 - d.y - d.h / 2) < x.h / 2);
  return i < 0 ? [...liste, d] : liste.map((x, j) => (j === i ? d : x));
}

export class BuchLesung {
  /** Diagramme der offenen Seite */
  diagramme = $state.raw<SeitenDiagramm[]>([]);
  gelesen = $state.raw<Gelesen | null>(null);
  /** Lage der Züge auf der Seite */
  flaechen = $state.raw<Flaeche[]>([]);
  /** Seite, zu der diagramme und gelesen gehören */
  seite = $state(0);
  liest = $state(false);
  /** Was der Leser über die offene Seite wissen muss: kein Text (reines Bild) oder Lesen gescheitert */
  hinweis = $state<'ohneText' | 'fehler' | null>(null);
  /** Dass Text fehlt, sagt die App nur auf der ersten solchen Seite */
  #ohneText = 0;
  #texte = new Map<number, Stueck[]>();
  #merk: Gemerkt = { v: FASSUNG, seiten: {}, zeichen: {} };
  #bereit: Promise<void>;
  #lauf = 0;
  #zu = false;
  /** Seiten mit den Diagrammen zu jeder Nummer, aus dem Text des ganzen Buchs */
  #nummern: Promise<Map<string, number[]>> | null = null;

  constructor(
    readonly id: string,
    readonly doc: PDFDocumentProxy,
  ) {
    this.#bereit = get<Gemerkt>('buch-lesen|' + id).then((m) => {
      if (m?.v === FASSUNG) this.#merk = m;
    });
  }
  schliessen() {
    this.#zu = true;
    this.#lauf++;
  }

  async text(nr: number, page?: PDFPageProxy): Promise<Stueck[]> {
    let t = this.#texte.get(nr);
    if (!t) {
      t = await textLesen(page ?? (await this.doc.getPage(nr)));
      this.#texte.set(nr, t);
    }
    return t;
  }

  /** Ein Diagramm lesen (auch für den Klick mit Vorgaben) */
  async diagramm(nr: number, b: Brett, vorgabe: { unten?: 'w' | 'b' | ''; zug?: 'w' | 'b' | '' } = {}): Promise<Lesung> {
    const page = await this.doc.getPage(nr);
    const gelernt = (await get<Vorlagen>('buch-felder|' + this.id)) ?? {};
    return rechnen('diagramm', { bilder: await brettBilder(page, b), b, text: await this.text(nr, page), gelernt, ...vorgabe });
  }
  /** Alle Diagramme einer Seite, gemerkt */
  async diagrammeVon(nr: number, weiter: () => boolean = () => true): Promise<SeitenDiagramm[] | null> {
    await this.#bereit;
    const da = this.#merk.seiten[nr];
    if (da) return da;
    const page = await this.doc.getPage(nr);
    if (!weiter()) return null;
    const orte = await rechnen('bretter', await seitenBild(page));
    const aus: SeitenDiagramm[] = [];
    for (const b of orte) {
      if (!weiter()) return null;
      const l = await this.diagramm(nr, b);
      aus.push({ ...b, brett: l.erg.boardFen, zug: l.zug, sicher: l.zugSicher, dreh: l.dreh, fen: l.fen, unsicher: l.erg.unsicher, klar: l.sicher });
    }
    // Was du inzwischen von Hand geprüft hast, gilt; das Lesen dauert länger als ein Klick
    this.#merk.seiten[nr] ??= (this.#vonHand.get(nr) ?? []).reduce(einsetzen, aus);
    this.#speichern();
    return this.#merk.seiten[nr];
  }
  #vonHand = new Map<number, SeitenDiagramm[]>();
  #uhr: ReturnType<typeof setTimeout> | undefined;
  #speichern() {
    clearTimeout(this.#uhr);
    this.#uhr = setTimeout(() => set('buch-lesen|' + this.id, this.#merk), 1500);
  }
  /** Ein von Hand geprüftes oder umrahmtes Diagramm eintragen */
  async eintragen(nr: number, d: SeitenDiagramm, gelernt: boolean) {
    this.#vonHand.set(nr, einsetzen(this.#vonHand.get(nr) ?? [], d));
    await this.#bereit;
    const s = this.#merk.seiten;
    // Unsichere Diagramme anderer Seiten liest die App mit dem Gelernten noch einmal
    if (gelernt) for (const k of Object.keys(s)) if (+k !== nr && s[+k].some((x) => x.unsicher.length)) delete s[+k];
    // noch nicht gelesene Seite: ganz lesen, sonst fehlten ihre anderen Diagramme
    if (s[nr]) s[nr] = einsetzen(s[nr], d);
    else await this.diagrammeVon(nr);
    this.#speichern();
    if (this.seite === nr) await this.lesen(nr);
  }

  /** Text einer anderen Seite; ist sie beschädigt, geht es ohne sie weiter */
  #textDaneben = (nr: number): Promise<Stueck[]> => this.text(nr).catch(() => []);

  async #deuten(nrn: number[], mit?: number) {
    const seiten = [];
    for (const nr of nrn) seiten.push({ nr, stuecke: await (nr === mit ? this.text(nr) : this.#textDaneben(nr)), diagramme: (this.#merk.seiten[nr] ?? []).map(({ x, y, w, h, brett, zug, sicher }) => ({ x, y, w, h, brett, zug, sicher })) });
    return rechnen('zuege', { seiten, zeichen: this.#merk.zeichen, mit });
  }

  /** Seite lesen; Zwischenstände stehen sofort in diagramme und gelesen */
  async lesen(nr: number) {
    const ich = ++this.#lauf;
    const weiter = () => ich === this.#lauf && !this.#zu;
    if (this.seite !== nr) {
      this.diagramme = [];
      this.gelesen = null;
      this.flaechen = [];
      this.seite = nr;
    }
    this.hinweis = null;
    this.liest = true;
    // Seiten davor und danach: Eine beschädigte darf diese hier nicht aufhalten
    const daneben = (s: number) => this.diagrammeVon(s, weiter).catch(() => (weiter() ? [] : null));
    try {
      // schnelles Blättern soll nichts anstoßen
      await new Promise((r) => setTimeout(r, 180));
      if (!weiter()) return;
      await this.#bereit;
      const ab = Math.max(1, nr - ZURUECK);
      const nrn = Array.from({ length: nr - ab + 1 }, (_, i) => ab + i);
      const leer = !(await this.text(nr)).some((x) => /[\p{L}\d]/u.test(x.s));
      if (!weiter()) return;
      if (leer && (!this.#ohneText || this.#ohneText === nr)) {
        this.#ohneText = nr;
        this.hinweis = 'ohneText';
      }
      // Text allein geht schnell und reicht für ganze Partien
      let g!: Gelesen;
      const neu = async (mit: number[]) => {
        const r = await this.#deuten(mit, nr);
        if (!weiter()) return false;
        g = r.g;
        this.flaechen = r.fluss ? flaechen(nr, g.zuege, r.fluss, await this.text(nr)) : [];
        this.gelesen = g;
        return true;
      };
      if (!(await neu(nrn))) return;
      const hier = await this.diagrammeVon(nr, weiter);
      if (!hier || !weiter()) return;
      this.diagramme = hier;
      if (hier.length && !(await neu(nrn))) return;
      const luecken = () => g.offen.filter((o) => o.seite === nr).length;
      // Lösungsteil: das genannte Diagramm steht weiter vorn
      const extra = new Set<number>();
      if (g.fehlt.length && luecken()) {
        const wo = await this.#wo(weiter);
        if (!wo) return;
        for (const n of g.fehlt.slice(0, 14)) {
          const s = wo.get(n)?.filter((x) => x < nr).at(-1);
          if (s && !nrn.includes(s)) extra.add(s);
        }
        for (const s of extra) if (!(await daneben(s)) || !weiter()) return;
        if (extra.size && !(await neu([...[...extra].sort((a, b) => a - b), ...nrn]))) return;
      }
      for (let z = nr - 1; z >= ab && luecken() > 2; z--) {
        if (this.#merk.seiten[z]) continue;
        const d = await daneben(z);
        if (!d || !weiter()) return;
        if (d.length && !(await neu([...[...extra].sort((a, b) => a - b), ...nrn]))) return;
      }
      if (Object.keys(g.zeichen).length) {
        this.#merk.zeichen = g.zeichen;
        this.#speichern();
      }
      this.liest = false;
      // die nächste Seite schon vorbereiten
      if (nr < this.doc.numPages) await daneben(nr + 1);
    } catch (e) {
      if (weiter()) {
        console.warn('Buchseite nicht gelesen', e);
        this.hinweis = 'fehler';
      }
    } finally {
      if (ich === this.#lauf) this.liest = false;
    }
  }

  /** Alle Diagramme von Seite von bis bis mit den Zügen, die das Buch dazu nennt (für PGN) */
  async sammeln(von: number, bis: number, melde: (seite: number) => void, weiter: () => boolean): Promise<Gesammelt[]> {
    for (let p = von; p <= bis; p++) {
      melde(p);
      if (!(await this.diagrammeVon(p, weiter)) || !weiter()) return [];
    }
    const baeume = new Map<string, Knoten[]>();
    for (let c = von; c <= bis; c += 10) {
      const ab = Math.max(1, c - 2);
      const nrn = Array.from({ length: Math.min(this.doc.numPages, c + 11) - ab + 1 }, (_, i) => ab + i);
      let { g } = await this.#deuten(nrn);
      // Lösungsteil: die Aufgaben dazu stehen weiter vorn
      const wo = g.fehlt.length ? await this.#wo(weiter) : null;
      const extra = [...new Set(g.fehlt.flatMap((n) => wo?.get(n)?.filter((x) => x < ab && x >= von).at(-1) ?? []))].sort((a, b) => a - b);
      if (extra.length) g = (await this.#deuten([...extra, ...nrn])).g;
      if (!weiter()) return [];
      for (const [k, id] of Object.entries(g.diagramme)) {
        const b = teilbaum(g, id);
        if (b.length > (baeume.get(k)?.length ?? 0)) baeume.set(k, b);
      }
    }
    const aus: Gesammelt[] = [];
    for (let p = von; p <= bis; p++) {
      const s = this.#merk.seiten[p] ?? [];
      const reihe = s.map((d, i) => ({ d, i })).sort((a, b) => (Math.abs(a.d.y - b.d.y) < a.d.h / 2 ? a.d.x - b.d.x : a.d.y - b.d.y));
      reihe.forEach(({ d, i }, n) => aus.push({ seite: p, nr: n + 1, d, knoten: baeume.get(`${p}|${i}`) ?? [{ f: d.fen, k: [] }] }));
    }
    return aus;
  }

  /** Auf welchen Seiten steht „Diagramm 1-3“? */
  async #wo(weiter: () => boolean): Promise<Map<string, number[]> | null> {
    this.#nummern ??= (async () => {
      const m = new Map<string, number[]>();
      for (let i = 1; i <= this.doc.numPages && !this.#zu; i++) {
        const t = await this.#textDaneben(i);
        const zeilen = t.map((x) => x.s).join(' ');
        for (const { nr } of nummern(zeilen)) if (m.get(nr)?.at(-1) !== i) m.set(nr, [...(m.get(nr) ?? []), i]);
      }
      return m;
    })();
    const m = await this.#nummern;
    return weiter() ? m : null;
  }
}
