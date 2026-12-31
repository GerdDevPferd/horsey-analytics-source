<script lang="ts">
  // Trainer › Bücher (Leon 19.12., Punkt 30, wie foliochess): Schachbuch als PDF lesen. Züge und Diagramme der Seite sind
  // antippbar (Leon 29.12.); die Stellung steht dann auf dem Brett neben der Seite. Nur wenn Figuren oder die Seite am Zug
  // unsicher sind, geht vorher „Stellung aufbauen“ auf. Übersehene Diagramme: umrahmen oder doppelt antippen.
  // Aus Korrekturen lernt die Erkennung für dieses Buch.
  import { onDestroy, tick, untrack, type ComponentProps } from 'svelte';
  import { fehlerText } from '../lib/netz';
  import { t, zeigeSan } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import Icon from '../lib/Icon.svelte';
  import { get, set, del } from '../lib/db';
  import { ask, message } from '../lib/dialog.svelte';
  import { openInAnalysis, openBaumInAnalysis } from '../lib/analysis';
  import { istAktiv } from '../lib/ansicht.svelte';
  import { tippt } from '../lib/tippen';
  import { anmelden } from '../lib/ansichtMenue.svelte';
  import { mitProzess } from '../lib/prozesse.svelte';
  import { weitergeben } from '../lib/weitergeben';
  import { BuchLesung, type SeitenDiagramm } from '../lib/buchLesung.svelte';
  import { eigenes, finden, mitBuch, weg } from '../lib/buchBaum';
  import { diagrammePgn } from '../lib/buchPgn';
  import type { Lesung } from '../lib/buchRechnen';
  import type { Brett } from '../lib/brettSuche';
  import { MediaQuery } from 'svelte/reactivity';
  import { Chess } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';
  import { HANDY } from '../lib/handy.svelte';
  import Schwebend, { type Ort } from '../lib/Schwebend.svelte';
  import BuchBrett, { GROESSEN, type BuchStand, type Raten } from '../lib/BuchBrett.svelte';
  import StellungAufbauen from '../lib/StellungAufbauen.svelte';
  import * as D from '../lib/diagramm';
  import type { Seite } from '../lib/amZug';
  import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';

  interface Buch {
    id: string;
    name: string;
    seite: number;
    seiten: number;
    zeit: number;
  }
  let buecher = $state<Buch[]>([]);
  let buch = $state<Buch | null>(null);
  let doc: PDFDocumentProxy | null = null;
  let ladeAufgabe: { destroy: () => Promise<void> } | null = null;
  /** liest Züge und Diagramme der offenen Seite */
  let lesung = $state.raw<BuchLesung | null>(null);
  const schliessen = () => {
    lesung?.schliessen();
    lesung = null;
    ladeAufgabe?.destroy();
    ladeAufgabe = null;
    doc = null;
  };
  let seite = $state(1);
  let zoom = $state(Number(localStorage.getItem('bl-zoom') || '1.4'));
  let canvas = $state<HTMLCanvasElement>();
  let laedt = $state('');
  /** Vorgabe des Nutzers; '' = die App findet es selbst */
  let untenWahl = $state<Seite | ''>('');
  let zugWahl = $state<Seite | ''>('');
  let auswahl = $state<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  let ziehen = false;
  let seiteEl = $state<HTMLDivElement>();
  interface Erkannt {
    fen: string;
    dreh: boolean;
    seite: number;
    geprueft?: boolean;
    /** fehlt bei Brettern aus einer früheren Sitzung: dann gibt es nichts zu lernen */
    lesung?: Lesung & { bild?: string; b: Brett };
  }
  /** „Stellung aufbauen“ ist offen; neu = die Stellung steht noch nicht auf dem Brett */
  let pruefen = $state.raw<(Erkannt & { neu: boolean }) | null>(null);
  /** zuletzt gelesenes Diagramm, damit „Stellung aufbauen“ es noch einmal zeigen kann */
  let letzte = $state.raw<Erkannt | null>(null);
  const ansichtAktiv = istAktiv();
  let renderTask: RenderTask | null = null;
  let zeichnet = $state(false);
  let zeichenLauf = 0;

  // ---- Handy (Leon 30.12.): Bücher öffnen im Vollbild, das Brett schwebt ziehbar über der Seite
  const klein = new MediaQuery(`(${HANDY}), (max-height: 500px) and (pointer: coarse)`);
  const finger = new MediaQuery('(pointer: coarse)');
  let voll = $state(false);
  const schwebt = $derived(voll || klein.current);
  let ort = $state<Ort>({ x: 1, y: 1 });
  let bedeckt = $state({ oben: 0, unten: 0 });
  let groesse = $state<number>(GROESSEN.find(([g]) => g === Number(localStorage.getItem('bl-brett')))?.[0] ?? GROESSEN[1][0]);
  /** Vergrößerung im Vollbild; 1 = Textbreite füllt den Bildschirm */
  let lupe = 1;
  /** Anteil des leeren Rands links und rechts, im Vollbild abgeschnitten */
  let rand = $state<[number, number]>([0, 0]);
  let fensterEl = $state<HTMLDivElement>();
  let gezeichnet = 0;
  let breiteFuer = 0;
  async function vollbild(an: boolean) {
    voll = an;
    lupe = 1;
    await tick();
    await zeichnen();
  }
  // Handy gedreht: Seite wieder auf Bildschirmbreite
  $effect(() => {
    const b = seiteB;
    untrack(() => voll && b && breiteFuer && Math.abs(b - breiteFuer) > 2 && zeichnen());
  });
  function seiteWaehlen(e: Event) {
    const f = e.currentTarget as HTMLInputElement;
    const n = Math.round(Number(f.value));
    if (doc && n) blaettern(Math.min(doc.numPages, Math.max(1, n)) - seite);
    f.value = String(seite);
  }
  let raender = new Map<number, [number, number]>();
  /** Leere Ränder links und rechts der Seite, an einem kleinen Bild gemessen */
  async function raenderVon(page: PDFPageProxy, nr: number): Promise<[number, number]> {
    const da = raender.get(nr);
    if (da) return da;
    const vp = page.getViewport({ scale: 240 / page.getViewport({ scale: 1 }).width });
    const c = document.createElement('canvas');
    const [w, h] = [(c.width = Math.round(vp.width)), (c.height = Math.round(vp.height))];
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
    const d = ctx.getImageData(0, 0, w, h).data;
    const hell = Uint8Array.from({ length: w * h }, (_, i) => d[i * 4 + 1]);
    const dunkel = hell.slice().sort()[Math.floor(w * h * 0.8)] - 40;
    const voll = Array.from({ length: w }, (_, x) => {
      let n = 0;
      for (let y = 0; y < h; y++) if (hell[y * w + x] < dunkel) n++;
      return n > 1;
    });
    const l = voll.indexOf(true);
    // höchstens 14 %, damit Seiten mit wenig Text nicht riesig werden
    const anteil = (x: number) => Math.min(0.14, Math.max(0, x / w - 0.02));
    const aus: [number, number] = l < 0 ? [0, 0] : [anteil(l), anteil(w - 1 - voll.lastIndexOf(true))];
    raender.set(nr, aus);
    return aus;
  }
  /** Mit zwei Fingern vergrößern; der Zoom des Browsers nähme Brett und Tasten mit */
  function zweiFinger(el: HTMLElement) {
    let z: { d: number; x: number; y: number; k: number; mx: number; my: number } | null = null;
    const mitte = (t: TouchList) => ({ d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), mx: (t[0].clientX + t[1].clientX) / 2, my: (t[0].clientY + t[1].clientY) / 2 });
    const an = (e: TouchEvent) => {
      if (!voll || e.touches.length !== 2 || !fensterEl) return;
      const m = mitte(e.touches);
      const r = fensterEl.getBoundingClientRect();
      z = { ...m, x: m.mx - r.left, y: m.my - r.top, k: 1 };
    };
    const zug = (e: TouchEvent) => {
      if (!z || e.touches.length !== 2 || !fensterEl) return;
      e.preventDefault();
      const m = mitte(e.touches);
      z.k = Math.min(5, Math.max(1, (lupe * m.d) / z.d)) / lupe;
      fensterEl.style.transformOrigin = `${z.x}px ${z.y}px`;
      fensterEl.style.transform = `translate(${m.mx - z.mx}px, ${m.my - z.my}px) scale(${z.k})`;
      z = { ...z, ...{ zx: m.mx, zy: m.my } };
    };
    const aus = async () => {
      if (!z || !fensterEl) return;
      const { x, y, k, mx, my, zx = mx, zy = my } = z as typeof z & { zx?: number; zy?: number };
      z = null;
      const r = el.getBoundingClientRect();
      lupe *= k;
      // der Punkt zwischen den Fingern bleibt, wo er ist
      await zeichnen(async () => {
        await tick();
        if (!fensterEl) return;
        fensterEl.style.transform = '';
        el.scrollTo(x * k - (zx - r.left), y * k - (zy - r.top));
      });
    };
    el.addEventListener('touchstart', an, { passive: true });
    el.addEventListener('touchmove', zug, { passive: false });
    el.addEventListener('touchend', aus);
    el.addEventListener('touchcancel', aus);
  }

  // ---- Brett neben dem Buch: je Buch die Züge zu jedem Diagramm (Schlüssel = FEN), damit nichts verloren geht
  let stand = $state<BuchStand | null>(null);
  /** Leon 24.12.: Mit offenem Brett gehören die Pfeiltasten dem zuletzt angeklickten Bereich */
  let buchTasten = $state(false);
  const blaettertMitPfeil = $derived(!stand || buchTasten);
  let bretter: { offen: string | null; liste: Record<string, BuchStand> } = { offen: null, liste: {} };
  function brettSichern() {
    if (!buch) return;
    if (stand) {
      bretter.offen = stand.knoten[0]!.f;
      bretter.liste[bretter.offen] = $state.snapshot(stand) as BuchStand;
    }
    // Bretter ohne eigene Züge nur behalten, solange sie offen sind
    for (const [f, s] of Object.entries(bretter.liste)) if (f !== bretter.offen && !eigenes(s)) delete bretter.liste[f];
    set('buch-brett|' + buch.id, bretter);
  }
  function brettOeffnen(fen: string, von: number, dreh: boolean) {
    // Bis 28.12. standen die Bretter ohne Rochaderechte in der Liste
    const alt = bretter.liste[fen] ?? bretter.liste[fen.split(' ').slice(0, 2).join(' ') + ' - - 0 1'];
    platzWaehlen();
    stand = alt ? structuredClone(alt) : { knoten: [{ f: fen, k: [] }], akt: 0, dreh, seite: von };
    raten = null;
    buchTasten = false;
    brettSichern();
  }
  let tippY = 0;
  /** neues Brett dorthin, wo es das Angetippte nicht verdeckt; ein offenes bleibt, wo es ist */
  const platzWaehlen = () => {
    if (!stand) ort = { x: 1, y: tippY > innerHeight / 2 ? 0 : 1 };
  };

  // ---- Züge und Diagramme im Buch antippen (Leon 29.12.)
  let raten = $state<Raten | null>(null);
  const zuegeHier = (wurzel: number) => {
    const g = lesung!.gelesen!;
    return [...new Set(lesung!.flaechen.map((f) => f.id))].filter((id) => weg(g.knoten, id).wurzel === wurzel);
  };
  /** Stellung aus dem Buch mit den Zügen der Seite aufs Brett; eigene Züge bleiben */
  function buchOeffnen(id: number, dreh?: boolean) {
    const g = lesung?.gelesen;
    if (!g) return;
    const { wurzel } = weg(g.knoten, id);
    const w = g.knoten[wurzel];
    if (stand && stand.knoten[0]!.f !== w.f) brettSichern();
    const alt = stand?.knoten[0]!.f === w.f ? ($state.snapshot(stand) as BuchStand) : bretter.liste[w.f];
    dreh ??= alt?.dreh ?? lesung!.diagramme.find((_, i) => g.diagramme[`${seite}|${i}`] === wurzel)?.dreh ?? false;
    platzWaehlen();
    stand = { ...mitBuch(alt, g, wurzel, zuegeHier(wurzel), id), dreh, seite, ab: w.nr };
    pruefen = null;
    auswahl = null;
    buchTasten = false;
    brettSichern();
  }
  let letzterKlick = 0;
  function zugKlick(e: MouseEvent, id: number) {
    // zweiter Klick eines Doppelklicks: die Seite kann inzwischen schmaler sein
    if (e.detail > 1 || raten) return;
    letzterKlick = Date.now();
    buchOeffnen(id);
  }
  const moeglich = (fen: string) => {
    const s = parseFen(fen);
    return s.isOk && Chess.fromSetup(s.value).isOk;
  };
  function diagrammKlick(e: MouseEvent, d: SeitenDiagramm, i: number) {
    if (e.detail > 1) return;
    letzterKlick = Date.now();
    const g = lesung?.gelesen;
    const id = g?.diagramme[`${seite}|${i}`];
    raten = null;
    if (untenWahl || zugWahl) return void erkennen(undefined, d);
    const da = bretter.liste[d.fen];
    // Leon 30.12.: am Handy steht das Brett sofort da, auch bei Zweifeln; das Brett weist darauf hin
    const direkt = d.klar || (schwebt && moeglich(d.fen));
    if (id === undefined || !g || (da && eigenes(da) && g.knoten[id].u)) return void (direkt ? brettOeffnen(d.fen, seite, d.dreh) : erkennen(undefined, d));
    // steht im Text genau diese Stellung oder passen die Züge dahinter, sind auch Zweifel am Zugrecht ausgeräumt
    const belegt = g.knoten[id].u || (g.knoten[id].k.length > 0 && !d.unsicher.length);
    if (belegt || d.klar) buchOeffnen(id, d.dreh);
    else if (direkt) brettOeffnen(d.fen, seite, d.dreh);
    else erkennen(undefined, d);
  }
  // Neue Seite gelesen: ihre Züge kommen auch aufs offene Brett, wenn sie zur selben Partie gehören
  $effect(() => {
    const g = lesung?.gelesen;
    if (g) untrack(() => {
      if (!stand) return;
      const f = stand.knoten[0]!.f;
      let best = -1;
      let n = 0;
      g.knoten.forEach((k, i) => {
        if (k.u || k.f !== f) return;
        const z = zuegeHier(i).length;
        if (z > n) [best, n] = [i, z];
      });
      if (best >= 0) stand = { ...stand, ...mitBuch($state.snapshot(stand) as BuchStand, g, best, zuegeHier(best)), ab: g.knoten[best].nr };
    });
  });
  /** Zug am Brett, wie er auf dieser Seite steht */
  const aktIds = $derived(stand && (stand.akt || raten) && lesung?.gelesen ? finden(lesung.gelesen, stand) : []);
  /** beim Raten verdeckt: was auf der Seite nach dem aktuellen Zug kommt */
  const verdecktAb = $derived.by(() => {
    if (!raten || !lesung?.gelesen || !stand) return Infinity;
    const g = lesung.gelesen;
    const i = lesung.flaechen.findIndex((f) => aktIds.includes(f.id));
    if (i >= 0) return i + 1;
    const f0 = stand.knoten[0]!.f;
    const erste = lesung.flaechen.findIndex((f) => g.knoten[weg(g.knoten, f.id).wurzel].f === f0);
    return erste < 0 ? Infinity : erste;
  });
  /** Diagramme, die eine spätere Stellung zeigen, verraten sonst die Lösung */
  function verdeckt(i: number): boolean {
    const g = lesung?.gelesen;
    let id = raten && g ? g.diagramme[`${seite}|${i}`] : undefined;
    if (id === undefined || aktIds.includes(id)) return false;
    while ((id = g!.knoten[id].p) !== undefined) if (aktIds.includes(id)) return true;
    return false;
  }
  let blattEl = $state<HTMLDivElement>();
  $effect(() => {
    void aktIds;
    tick().then(() => blattEl?.querySelector('.zug.akt')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  });

  // ---- Diagramme als PGN
  async function pgnSpeichern(von: number, bis: number) {
    const l = lesung;
    const name = buch?.name;
    if (!l || !name) return;
    let ab = false;
    try {
      await mitProzess(
        t('bu.pgnTitel', { name }),
        async (g) => {
          const alle = await l.sammeln(von, bis, (p) => g.status(t('bu.pgnStand', { n: p - von + 1, m: bis - von + 1 })), () => !ab && lesung === l);
          if (ab || lesung !== l) throw new DOMException('', 'AbortError');
          const { pgn, anzahl, ausgelassen } = diagrammePgn(name, alle);
          if (!anzahl) {
            message(t('bu.pgnLeer'));
            return g.fertig(t('bu.pgnLeer'));
          }
          const datei = name.replace(/[<>:"/\\|?*]/g, '_') + (von === bis ? ` ${t('bu.s')} ${von}` : '') + '.pgn';
          await weitergeben(new File([pgn], datei, { type: 'application/x-chess-pgn' }));
          g.fertig([t('bu.pgnFertig', { n: anzahl }), ausgelassen && t('bu.pgnAusgelassen', { n: ausgelassen })].filter(Boolean).join(', '));
        },
        () => (ab = true),
      );
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') message(fehlerText(e));
    }
  }
  /** am Handy: der nächste Wisch umrahmt ein Diagramm, statt die Seite zu schieben */
  let umrahmen = $state(false);
  anmelden({
    titel: () => t('bu.titel'),
    ord: 2,
    punkte: () =>
      buch
        ? [
            { icon: 'aufbau', text: t('bu.umrahmen'), titel: t('bu.umrahmenT'), tun: () => (umrahmen = true) },
            { icon: 'export', text: t('bu.pgnHier'), tun: () => pgnSpeichern(seite, seite) },
            { icon: 'export', text: t('bu.pgnBuch'), tun: () => pgnSpeichern(1, buch!.seiten) },
          ]
        : [],
  });
  // ---- Optionen am schwebenden Brett
  /** Diagramm der Seite, dessen Stellung auf dem Brett steht */
  const amBrett = $derived.by(() => {
    const f = stand?.knoten[0]!.f;
    const i = f && lesung ? lesung.diagramme.findIndex((d) => d.brett === f.split(' ')[0]) : -1;
    return i < 0 ? null : { d: lesung!.diagramme[i], id: lesung!.gelesen?.diagramme[`${seite}|${i}`] };
  });
  const zweifel = $derived.by(() => {
    const f = stand?.knoten[0]!.f;
    let z = { zug: false, felder: [] as string[] };
    if (letzte?.fen === f && letzte?.lesung && !letzte.geprueft) z = { zug: !letzte.lesung.zugSicher, felder: letzte.lesung.erg.unsicher };
    else if (amBrett && amBrett.d.fen === f && !amBrett.d.klar) {
      const k = amBrett.id === undefined ? undefined : lesung!.gelesen!.knoten[amBrett.id];
      // passen die Züge dahinter, steht das Zugrecht fest
      z = { zug: !amBrett.d.sicher && !k?.k.length, felder: amBrett.d.unsicher };
    }
    return z.zug || z.felder.length ? z : null;
  });
  function zugFestlegen(s: Seite) {
    if (!stand) return;
    const alt = stand.knoten[0]!.f;
    const teile = alt.split(' ');
    const fen = [teile[0], s, teile[2], s === teile[1] ? teile[3] : '-', '0', '1'].join(' ');
    if (!moeglich(fen)) return void message(t('sa.ungueltig'));
    const { dreh, seite: von } = stand;
    if (amBrett) {
      const { unsicher } = amBrett.d;
      lesung!.eintragen(seite, { ...amBrett.d, fen, zug: s, sicher: true, klar: !unsicher.length }, false);
    }
    const l = letzte?.fen === alt ? letzte : null;
    letzte = l?.lesung ? { ...l, fen, lesung: { ...l.lesung, fen, zug: s, zugSicher: true } } : null;
    if (fen !== alt) brettOeffnen(fen, von, dreh);
  }
  /** Im Buch steht die andere Seite unten: Diagramm neu lesen */
  async function untenFestlegen(s: Seite) {
    const p = pruefen;
    if (!p?.lesung || !lesung) return;
    const l = await lesung.diagramm(p.seite, p.lesung.b, { unten: s }).catch(() => null);
    if (l && pruefen === p) pruefen = { fen: l.fen, dreh: l.dreh, seite: p.seite, lesung: { ...l, b: p.lesung.b, bild: p.lesung.bild }, neu: true };
  }
  /** Das offene Diagramm noch einmal prüfen (Figuren, Zugrecht, Rochade) */
  async function nochmalAufbauen() {
    if (!stand) return;
    const wurzel = stand.knoten[0]!.f;
    const amDiagramm = (f: string) => lesung?.diagramme.find((x) => x.brett === f.split(' ')[0]);
    // Steht das Diagramm mitten in einer Zugfolge des Buchs, ist es gemeint und nicht deren Anfang
    let i: number | null | undefined = stand.akt;
    while (i && !amDiagramm(stand.knoten[i]!.f)) i = stand.knoten[i]!.p;
    const fen = stand.knoten[i ?? 0]!.f;
    // Diagramm dieser Seite: noch einmal lesen, damit die App aus der Korrektur lernen kann
    const d = amDiagramm(fen);
    if (d && letzte?.fen !== fen) {
      const l = await lesung!.diagramm(seite, d).catch(() => null);
      if (stand?.knoten[0]!.f !== wurzel) return;
      if (l) letzte = { fen, dreh: l.dreh, seite, lesung: { ...l, b: d, bild: vorlage(d) } };
    }
    pruefen = { ...(letzte?.fen === fen ? letzte : { fen, dreh: stand.dreh, seite: stand.seite }), neu: schwebt && !!zweifel };
  }
  function brettZu() {
    raten = null;
    stand = null;
    bretter.offen = null;
    brettSichern();
  }

  // ---- rechte Spalte: Stellung prüfen oder Brett. Solange sie offen ist, passt sich die Seite in den Rest ein.
  const spalte = $derived(!schwebt && (!!pruefen || !!stand));
  let arbeitB = $state(0);
  let fensterH = $state(innerHeight);
  /** gezogene Breite der Spalte; 0 = so breit, wie neben der Seite und unter der Fensterhöhe für das Brett Platz ist */
  let spalteWahl = $state(Number(localStorage.getItem('bl-spalte')) || 0);
  let seiteB = $state(0);
  /** Breite der gezeichneten Seite in CSS-Pixeln */
  let blattB = $state(0);
  const spalteB = $derived(spalteWahl || Math.max(400, Math.min(arbeitB - blattB - 30, fensterH - 320)));
  let einpassen = $state(true);
  const faktor = $derived(spalte && einpassen && blattB && seiteB ? Math.min(1, seiteB / blattB) : 1);
  $effect(() => {
    if (!spalte) einpassen = true;
  });
  function spalteZiehen(e: PointerEvent) {
    const g = e.currentTarget as HTMLElement;
    const x0 = e.clientX;
    const b0 = spalteB;
    g.setPointerCapture(e.pointerId);
    g.onpointermove = (ev) => (spalteWahl = Math.round(Math.max(300, Math.min(innerWidth * 0.6, b0 + x0 - ev.clientX))));
    g.onpointerup = g.onpointercancel = () => {
      g.onpointermove = g.onpointerup = g.onpointercancel = null;
      localStorage.setItem('bl-spalte', String(spalteWahl));
    };
  }

  get<Buch[]>('buecher').then((b) => (buecher = b ?? []));
  const listeSpeichern = () => set('buecher', JSON.parse(JSON.stringify(buecher)));

  async function pdfjs() {
    // die Fassung für ältere Browser: Die normale braucht Safari 26.2, davor blieb jedes Buch bei „lade …“ stehen
    const lib = await import('pdfjs-dist/legacy/build/pdf.min.mjs');
    const worker = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
    lib.GlobalWorkerOptions.workerSrc = worker;
    return lib;
  }

  async function oeffnenDatei(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!f) return;
    const id = Date.now().toString(36);
    await set('buch|' + id, f);
    const b: Buch = { id, name: f.name.replace(/\.pdf$/i, ''), seite: 1, seiten: 0, zeit: Date.now() };
    buecher = [b, ...buecher];
    await listeSpeichern();
    // was sich nicht öffnen lässt, bleibt nicht als totes Buch in der Liste stehen
    if (!(await oeffnen(b))) await vergessen(b);
  }

  /** Passwortgeschütztes PDF: wartet auf die Eingabe, null = abgebrochen */
  let passwort = $state<{ name: string; falsch: boolean; fertig: (p: string | null) => void } | null>(null);
  let passwortWert = $state('');
  function passwortAb(e: Event) {
    e.preventDefault();
    if (passwortWert) passwort?.fertig(passwortWert);
  }

  /** false: Mit dieser Datei lässt sich nichts anfangen */
  async function oeffnen(b: Buch): Promise<boolean> {
    passwort?.fertig(null);
    laedt = t('bu.laedt');
    let abgebrochen = false;
    try {
      const blob = await get<Blob>('buch|' + b.id);
      if (!blob) {
        message(t('bu.fehlt'));
        return true;
      }
      const lib = await pdfjs();
      schliessen();
      // Zusatzdateien für gescannte Bücher (JBIG2/JPEG 2000 per WASM), Schriften und CMaps – ohne sie bleiben solche Seiten weiß
      const pfad = (o: string) => new URL(`pdfjs/${o}/`, document.baseURI).href;
      const aufgabe = lib.getDocument({
        data: new Uint8Array(await blob.arrayBuffer()),
        wasmUrl: pfad('wasm'),
        standardFontDataUrl: pfad('standard_fonts'),
        cMapUrl: pfad('cmaps'),
        cMapPacked: true,
        iccUrl: pfad('iccs'),
      });
      ladeAufgabe = aufgabe;
      aufgabe.onPassword = (weiter: (p: string) => void, grund: number) => {
        laedt = '';
        passwortWert = '';
        passwort = {
          name: b.name,
          falsch: grund === lib.PasswordResponses.INCORRECT_PASSWORD,
          fertig: (p) => {
            passwort = null;
            if (p !== null) {
              laedt = t('bu.laedt');
              return weiter(p);
            }
            abgebrochen = true;
            aufgabe.destroy();
          },
        };
      };
      doc = await aufgabe.promise;
      b.seiten = doc.numPages;
      buch = b;
      lesung = new BuchLesung(b.id, doc);
      // Gelerntes der alten Erkennung (bis 28.12.) passt nicht mehr
      for (const k of ['buch-vorlagen|' + b.id, 'buch-rahmen|' + b.id, 'buch-vorlagen|_alle']) del(k);
      bretter = (await get<typeof bretter>('buch-brett|' + b.id)) ?? { offen: null, liste: {} };
      stand = bretter.offen ? (bretter.liste[bretter.offen] ?? null) : null;
      raender = new Map();
      gezeichnet = 0;
      letzte = null;
      ort = { x: 1, y: 1 };
      voll = klein.current;
      lupe = 1;
      seite = Math.min(Math.max(1, b.seite), doc.numPages);
      buecher = [{ ...b, zeit: Date.now() }, ...buecher.filter((x) => x.id !== b.id)];
      await listeSpeichern();
      await tick();
      await zeichnen();
      return true;
    } catch (x) {
      if (abgebrochen) return false;
      const kaputt = (x as Error)?.name === 'InvalidPDFException';
      message(kaputt ? t('bu.kaputt', { name: b.name }) : fehlerText(x));
      return !kaputt;
    } finally {
      laedt = '';
    }
  }
  async function entfernen(b: Buch) {
    if (await ask(t('bu.wegF', { name: b.name }), t('bu.weg'), undefined, undefined, true)) await vergessen(b);
  }
  async function vergessen(b: Buch) {
    await del('buch|' + b.id);
    await del('buch-felder|' + b.id);
    await del('buch-brett|' + b.id);
    await del('buch-lesen|' + b.id);
    buecher = buecher.filter((x) => x.id !== b.id);
    await listeSpeichern();
  }

  /** CSS-Pixel und Bildpunkte je Punkt im PDF, wie gezeichnet */
  let gez = $state(1);
  let bildPunkte = 1;
  /** bereit: läuft, sobald die neue Größe feststeht */
  async function zeichnen(bereit?: () => void) {
    if (!doc || !canvas) return;
    renderTask?.cancel();
    auswahl = null;
    umrahmen = false;
    // Vollbild, nur andere Größe: Die alte Zeichnung bleibt gestreckt stehen, bis die neue fertig ist
    const still = voll && gezeichnet === seite;
    // schon ab hier gesperrt: Ein Doppelklick gleich nach dem Blättern träfe sonst eine leere Seite
    const ich = ++zeichenLauf;
    zeichnet = !still;
    const page = await doc.getPage(seite).catch(() => null);
    if (ich !== zeichenLauf || !canvas) return;
    if (!page) {
      zeichnet = false;
      return;
    }
    const { width, height } = page.getViewport({ scale: 1 });
    const dpr = window.devicePixelRatio || 1;
    let g = zoom;
    let r: [number, number] = [0, 0];
    if (voll && seiteEl) {
      r = await raenderVon(page, seite).catch(() => r);
      if (ich !== zeichenLauf || !canvas || !seiteEl) return;
      breiteFuer = seiteEl.clientWidth;
      g = (breiteFuer / (width * (1 - r[0] - r[1]))) * lupe;
      if (!still) seiteEl.scrollTop = 0;
    }
    // iOS zeichnet zu große Flächen gar nicht
    const p = Math.min(g * dpr, schwebt ? Math.sqrt(12e6 / (width * height)) : Infinity);
    const vp = page.getViewport({ scale: p });
    const ziel = still ? document.createElement('canvas') : canvas;
    ziel.width = vp.width;
    ziel.height = vp.height;
    if (!still) bildPunkte = p;
    rand = r;
    gez = g;
    blattB = width * g;
    bereit?.();
    const ctx = ziel.getContext('2d', { willReadFrequently: true })!;
    renderTask = page.render({ canvas: ziel, canvasContext: ctx, viewport: vp });
    try {
      await renderTask.promise;
      if (ich === zeichenLauf && canvas) {
        if (still) {
          canvas.width = ziel.width;
          canvas.height = ziel.height;
          canvas.getContext('2d')!.drawImage(ziel, 0, 0);
          ziel.width = 0;
          bildPunkte = p;
          auswahl = null;
        }
        gezeichnet = seite;
      }
    } catch {
      /* abgebrochen */
    } finally {
      if (ich === zeichenLauf) zeichnet = false;
    }
    if (ich === zeichenLauf && lesung && lesung.seite !== seite) lesung.lesen(seite);
    if (buch && buch.seite !== seite) {
      buch.seite = seite;
      buecher = buecher.map((x) => (x.id === buch!.id ? { ...x, seite } : x));
      listeSpeichern();
    }
  }
  function blaettern(d: number) {
    if (!doc) return;
    const n = Math.min(doc.numPages, Math.max(1, seite + d));
    if (n === seite) return;
    seite = n;
    zeichnen();
  }
  function zoomen(f: number) {
    zoom = Math.min(4, Math.max(0.5, Math.round(zoom * faktor * f * 10) / 10));
    einpassen = false;
    localStorage.setItem('bl-zoom', String(zoom));
    zeichnen();
  }
  onDestroy(() => {
    renderTask?.cancel();
    schliessen();
  });

  // ---------------------------------------------------------------- Auswahl
  const punkt = (e: PointerEvent) => {
    const r = canvas!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * canvas!.width, y: ((e.clientY - r.top) / r.height) * canvas!.height };
  };
  let start: { x: number; y: number; id: number } | null = null;
  function runter(e: PointerEvent) {
    // Mit dem Finger schiebt man die Seite; umrahmen dort erst nach dem Menüpunkt
    if (!canvas || e.button !== 0 || zeichnet || (e.pointerType === 'touch' && !umrahmen)) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }
  function bewegen(e: PointerEvent) {
    if (!start) return;
    const p = punkt(e);
    if (!ziehen) {
      // erst ab ein paar Pixeln ein Rahmen, sonst ist es ein Klick auf Zug oder Diagramm
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
      ziehen = true;
      blattEl?.setPointerCapture(start.id);
      const f = canvas!.width / canvas!.getBoundingClientRect().width;
      auswahl = { x0: p.x - (e.clientX - start.x) * f, y0: p.y - (e.clientY - start.y) * f, x1: p.x, y1: p.y };
    } else if (auswahl) auswahl = { ...auswahl, x1: p.x, y1: p.y };
  }
  function hoch() {
    start = null;
    if (!ziehen || !auswahl) return;
    ziehen = false;
    umrahmen = false;
    letzterKlick = Date.now();
    const w = Math.abs(auswahl.x1 - auswahl.x0);
    const h = Math.abs(auswahl.y1 - auswahl.y0);
    if (w < 40 || h < 40) auswahl = null;
    else erkennen();
  }
  /** Doppelklick: Brett unter dem Punkt suchen */
  function doppelt(e: MouseEvent) {
    if (!canvas || zeichnet || Date.now() - letzterKlick < 700) return;
    const r = canvas.getBoundingClientRect();
    erkennen({ x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height });
  }

  /** Ausschnitt der Seite als Bild, höchstens SUCHBREITE breit (große Zoomstufen kosten sonst viel Speicher und Zeit) */
  const SUCHBREITE = 900;
  function ausschnitt(x: number, y: number, w: number, h: number): { img: ImageData; f: number } {
    const f = Math.min(1, SUCHBREITE / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * f));
    c.height = Math.max(1, Math.round(h * f));
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas!, x, y, w, h, 0, 0, c.width, c.height);
    return { img: ctx.getImageData(0, 0, c.width, c.height), f };
  }
  /** Bildpunkte der gezeichneten Seite je Punkt im PDF */
  const jePunkt = () => bildPunkte;
  /** Leon 20.12.: das Diagramm auch im Aufbau-Fenster zeigen (das Fenster verdeckt die Buchseite) */
  function vorlage(b: Brett): string | undefined {
    try {
      const s = jePunkt();
      const rand = Math.min(b.w, b.h) * 0.06;
      const bx = Math.max(0, Math.round((b.x - rand) * s));
      const by = Math.max(0, Math.round((b.y - rand) * s));
      const c = document.createElement('canvas');
      c.width = Math.min(canvas!.width - bx, Math.round((b.w + 2 * rand) * s));
      c.height = Math.min(canvas!.height - by, Math.round((b.h + 2 * rand) * s));
      c.getContext('2d')!.drawImage(canvas!, bx, by, c.width, c.height, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    } catch {
      return undefined; // ohne Vorlage
    }
  }

  /** Stellung erkennen: gefundenes Diagramm, unter dem angeklickten Punkt oder in der umrahmten Auswahl */
  async function erkennen(punkt?: { x: number; y: number }, bekannt?: SeitenDiagramm) {
    if (!canvas || !buch || !lesung || (!punkt && !auswahl && !bekannt)) return;
    const s = jePunkt();
    let b: Brett | undefined = bekannt;
    if (!b) {
      const a = punkt || !auswahl ? { x0: 0, y0: 0, x1: canvas.width, y1: canvas.height } : auswahl;
      const x = Math.round(Math.min(a.x0, a.x1));
      const y = Math.round(Math.min(a.y0, a.y1));
      const { img, f } = ausschnitt(x, y, Math.round(Math.abs(a.x1 - a.x0)), Math.round(Math.abs(a.y1 - a.y0)));
      const gefunden = punkt ? D.brettAn(img, punkt.x * f, punkt.y * f) : D.brettIn(img);
      if (!gefunden) {
        auswahl = null;
        message(t('bu.keinBrett'));
        return;
      }
      b = { x: (x + gefunden.x / f) / s, y: (y + gefunden.y / f) / s, w: gefunden.w / f / s, h: gefunden.h / f / s, schiefX: gefunden.schiefX / f / s, schiefY: gefunden.schiefY / f / s, wert: gefunden.wert };
    }
    auswahl = { x0: b.x * s, y0: b.y * s, x1: (b.x + b.w) * s, y1: (b.y + b.h) * s };
    const bild = vorlage(b);
    const lauf = zeichenLauf;
    const von = seite;
    let l: Lesung;
    try {
      l = await lesung.diagramm(von, b, { unten: untenWahl, zug: zugWahl });
    } catch (e) {
      message(fehlerText(e));
      return;
    }
    // inzwischen geblättert oder geschlossen
    if (lauf !== zeichenLauf || !buch) return;
    letzte = { fen: l.fen, dreh: l.dreh, seite: von, lesung: { ...l, bild, b } };
    // Leon 28.12.: Nur bei Zweifeln nachfragen, sonst sofort neben dem Buch zeigen
    if (l.sicher) {
      pruefen = null;
      brettOeffnen(l.fen, von, l.dreh);
      if (!bekannt || untenWahl || zugWahl) eintragen(von, b, l.fen, l.dreh, false);
    } else if (schwebt && moeglich(l.fen)) {
      pruefen = null;
      brettOeffnen(l.fen, von, l.dreh);
    } else pruefen = { ...letzte, neu: true };
    // die Seite wird für die Spalte schmaler: das Diagramm im Blick behalten
    await tick();
    rahmenEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const eintragen = (von: number, b: Brett, fen: string, dreh: boolean, gelernt: boolean) =>
    lesung?.eintragen(von, { ...b, brett: fen.split(' ')[0], zug: fen.split(' ')[1] as Seite, sicher: true, dreh, fen, unsicher: [], klar: true }, gelernt);
  const pruefHinweis = $derived.by(() => {
    const l = pruefen?.lesung;
    if (!pruefen?.neu || !l) return undefined;
    const teile = [l.erg.kopf && t('bu.kopf'), l.erg.unsicher.length ? t('bu.unsicher') : l.zugSicher && t('bu.erkannt'), !l.zugSicher && t('bu.werZieht')];
    return teile.filter(Boolean).join(' ');
  });

  async function uebernehmen(fen: string, ziel: 'brett' | 'analyse') {
    if (!pruefen || !buch) return;
    const { lesung: l, dreh, seite: von } = pruefen;
    if (l) {
      const k = 'buch-felder|' + buch.id;
      const gelernt = D.lernen(l.felder, fen.split(' ')[0], l.erg, dreh, (await get<D.Vorlagen>(k)) ?? {});
      if (gelernt) await set(k, gelernt);
      letzte = { fen, dreh, seite: von, lesung: l, geprueft: true };
      eintragen(von, l.b, fen, dreh, !!gelernt);
    }
    pruefen = null;
    auswahl = null;
    if (ziel === 'brett') brettOeffnen(fen, von, dreh);
    else await openInAnalysis(fen, [], 0, tabName(von), fen.split(' ')[1] === 'b');
  }

  const tabName = (von: number) => `${buch!.name} · ${t('bu.s')} ${von}`;
  let rahmenEl = $state<HTMLDivElement>();

  /** CSS-Pixel je Punkt im PDF */
  const mass = $derived(gez * faktor);
  const kasten = $derived.by(() => {
    if (!auswahl || !canvas) return null;
    const f = (blattB * faktor) / canvas.width;
    return { l: Math.min(auswahl.x0, auswahl.x1) * f, t: Math.min(auswahl.y0, auswahl.y1) * f, w: Math.abs(auswahl.x1 - auswahl.x0) * f, h: Math.abs(auswahl.y1 - auswahl.y0) * f };
  });
  function taste(e: KeyboardEvent) {
    if (voll && e.key === 'Escape' && ansichtAktiv() && !pruefen && !tippt(e.target)) return void vollbild(false);
    if (!ansichtAktiv() || !buch || pruefen || tippt(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
    // Bild↑/Bild↓ blättern immer, ← → nur, wenn sie nicht dem Brett gehören
    if ((e.key === 'ArrowRight' && blaettertMitPfeil) || e.key === 'PageDown') blaettern(1);
    else if ((e.key === 'ArrowLeft' && blaettertMitPfeil) || e.key === 'PageUp') blaettern(-1);
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && seiteEl) {
      // Leon 20.12.: Pfeil hoch/runter scrollen die Seite
      const ziel = seiteEl.scrollHeight > seiteEl.clientHeight + 2 ? seiteEl : (document.scrollingElement as HTMLElement);
      ziel.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * 80 });
    } else return;
    e.preventDefault();
  }
</script>

<svelte:window onkeydown={taste} bind:innerHeight={fensterH} />

<div class="bl">
  <div class="kopf" style:display={voll ? 'none' : undefined}>
    {#if buch}
      <button class="ik" title={t('bu.liste')} aria-label={t('bu.liste')} onclick={() => { buch = null; stand = null; raten = null; pruefen = null; schliessen(); }}><Icon name="prev" size={16} /></button>
      <b class="name">{buch.name}</b>
      <span class="nav">
        <button onclick={() => blaettern(-1)} disabled={seite <= 1} aria-label={t('bu.zurueck')}>‹</button>
        <input type="number" min="1" max={buch.seiten} value={seite} aria-label={t('bu.seiteNr')} onchange={seiteWaehlen} /> / {buch.seiten}
        <button onclick={() => blaettern(1)} disabled={seite >= buch.seiten} aria-label={t('bu.weiter')}>›</button>
      </span>
      <span class="nav">
        <button onclick={() => zoomen(1 / 1.15)} aria-label="−">−</button>
        <span class="muted">{Math.round(zoom * faktor * 100)} %</span>
        <button onclick={() => zoomen(1.15)} aria-label="+">+</button>
      </span>
      {#if finger.current || klein.current}<button class="ik" title={t('bu.voll')} aria-label={t('bu.voll')} onclick={() => vollbild(true)}><Icon name="voll" size={16} /></button>{/if}
      {#if !schwebt}
      <label class="h">{t('bu.unten')}
        <select bind:value={untenWahl}><option value="">{t('bu.selbst')}</option><option value="w">{t('ed.white')}</option><option value="b">{t('ed.black')}</option></select>
      </label>
      <label class="h">{t('sa.amZug')}
        <select bind:value={zugWahl}><option value="">{t('bu.selbst')}</option><option value="w">{t('ed.white')}</option><option value="b">{t('ed.black')}</option></select>
      </label>
      {/if}
      <Help text={t('bu.hilfe')} />
    {:else}
      <h3>{t('bu.titel')}<Help text={t('bu.hilfe')} /></h3>
    {/if}
  </div>

  {#if !buch}
    <div class="liste">
      <label class="datei"><input type="file" accept="application/pdf,.pdf" onchange={oeffnenDatei} /> </label>
      {#if laedt}<p class="muted">{laedt}</p>{/if}
      {#if passwort}
        <form class="passwort" onsubmit={passwortAb}>
          <label for="bu-passwort">{t(passwort.falsch ? 'bu.passwortFalsch' : 'bu.passwort', { name: passwort.name })}</label>
          <!-- svelte-ignore a11y_autofocus -->
          <input id="bu-passwort" type="password" autocomplete="off" autofocus bind:value={passwortWert} />
          <button class="primary" disabled={!passwortWert}>{t('bu.passwortOk')}</button>
          <button type="button" onclick={() => passwort?.fertig(null)}>{t('bu.passwortAb')}</button>
        </form>
      {/if}
      {#if !buecher.length}<p class="muted">{t('bu.leer')}</p>{/if}
      {#each buecher as b (b.id)}
        <div class="zeile">
          <button class="link" onclick={() => oeffnen(b)}>{b.name}</button>
          <span class="muted">{t('bu.s')} {b.seite}{b.seiten ? ` / ${b.seiten}` : ''}</span>
          <button class="ik" title={t('bu.weg')} aria-label={t('bu.weg')} onclick={() => entfernen(b)}><Icon name="del" size={14} /></button>
        </div>
      {/each}
      <p class="muted klein">{t('bu.lokal')}</p>
    </div>
  {:else}
    <div class="arbeit" class:voll class:geteilt={spalte} bind:clientWidth={arbeitB}>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="seite" class:tasten={stand && !pruefen && buchTasten} onpointerdown={(e) => { buchTasten = true; tippY = e.clientY; }} bind:this={seiteEl} bind:clientWidth={seiteB} use:zweiFinger style:--oben="{bedeckt.oben}px" style:--unten="{stand ? bedeckt.unten : 0}px">
      <div class="fenster" bind:this={fensterEl} style:width={voll ? `${blattB * (1 - rand[0] - rand[1])}px` : undefined}>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="blatt" style:margin-left={voll ? `${-rand[0] * blattB}px` : undefined} class:umrahmen bind:this={blattEl} onpointerdown={runter} onpointermove={bewegen} onpointerup={hoch} onpointercancel={() => { start = null; ziehen = false; auswahl = null; }} ondblclick={doppelt}>
        <canvas bind:this={canvas} style:width="{blattB * faktor}px"></canvas>
        {#if lesung?.seite === seite && !zeichnet}
          {#each lesung.diagramme as d, i (i)}
            <button class="dia" class:zu={verdeckt(i)} disabled={verdeckt(i)} title={t('bu.zeigen')} aria-label={t('bu.zeigen')} style:left="{d.x * mass}px" style:top="{d.y * mass}px" style:width="{d.w * mass}px" style:height="{d.h * mass}px" onclick={(e) => diagrammKlick(e, d, i)}><span><Icon name="brett" size={14} /><em>{t('bu.zeigen')}</em></span></button>
          {/each}
          {#each lesung.flaechen as f, i (i)}
            {#if i >= verdecktAb}
              <div class="zug zu" style:left="{f.x * mass}px" style:top="{f.y * mass}px" style:width="{f.w * mass}px" style:height="{f.h * mass}px"></div>
            {:else}
              <button class="zug" class:akt={aktIds.includes(f.id)} class:unsicher={f.unsicher} tabindex="-1" title={t(f.unsicher ? 'bu.zugUnsicher' : 'bu.zugT')} aria-label={zeigeSan(lesung.gelesen?.knoten[f.id]?.s ?? '')} style:left="{f.x * mass}px" style:top="{f.y * mass}px" style:width="{f.w * mass}px" style:height="{f.h * mass}px" onclick={(e) => zugKlick(e, f.id)}></button>
            {/if}
          {/each}
        {/if}
        {#if zeichnet || umrahmen || lesung?.liest}<div class="muted {zeichnet ? 'zeichnet' : 'liest'}" style:right={voll ? `${rand[1] * blattB + 10}px` : undefined}>{t(umrahmen ? 'bu.umrahmenT' : zeichnet ? 'bu.laedt' : 'bu.liest')}</div>
        {:else if lesung?.seite === seite && lesung.hinweis}<div class="muted seitenhinweis" role="status" style:right={voll ? `${rand[1] * blattB + 10}px` : undefined}>{t(lesung.hinweis === 'fehler' ? 'bu.leseFehler' : 'bu.ohneText')}</div>{/if}
        {#if kasten}<div class="rahmen" bind:this={rahmenEl} style:left="{kasten.l}px" style:top="{kasten.t}px" style:width="{kasten.w}px" style:height="{kasten.h}px"></div>{/if}
      </div>
      </div>
    </div>
    {#if spalte}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="teiler" title={t('bu.breite')} onpointerdown={spalteZiehen} ondblclick={() => { spalteWahl = 0; localStorage.removeItem('bl-spalte'); }}></div>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="neben" class:pruefen={!!pruefen} class:tasten={stand && !pruefen && !buchTasten} onpointerdown={() => (buchTasten = false)} onfocusin={() => (buchTasten = false)} style:--spalte="{spalteB}px">
        {#if pruefen}
          {@render pruefTeil()}
        {:else if stand}
          {@render brettTeil(null)}
        {/if}
      </div>
    {/if}
    {#if schwebt}
      {#if stand && !pruefen}
        <Schwebend bind:ort breite="min({groesse * 100}vw, calc(100dvh - 170px), 460px)" onverdeckt={(oben, unten) => (bedeckt = { oben, unten })}>
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div onpointerdown={() => (buchTasten = false)}>
            {@render brettTeil({ zweifel, onzug: amBrett || letzte?.fen === stand.knoten[0]!.f ? zugFestlegen : undefined, groesse, ongroesse: (g: number) => localStorage.setItem('bl-brett', String((groesse = g))) })}
          </div>
        </Schwebend>
      {/if}
      {#if pruefen}<div class="neben pruefen">{@render pruefTeil()}</div>{/if}
    {/if}
    {#if voll}
      <div class="leiste">
        <button title={t('bu.vollAus')} aria-label={t('bu.vollAus')} onclick={() => vollbild(false)}><Icon name="vollAus" size={22} /></button>
        <button class="weit" disabled={seite <= 1} title={t('bu.zurueck')} aria-label={t('bu.zurueck')} onclick={() => blaettern(-1)}><Icon name="prev" size={26} /></button>
        <label><input type="number" inputmode="numeric" min="1" max={buch.seiten} value={seite} aria-label={t('bu.seiteNr')} onchange={seiteWaehlen} onfocus={(e) => e.currentTarget.select()} /> / {buch.seiten}</label>
        <button class="weit" disabled={seite >= buch.seiten} title={t('bu.weiter')} aria-label={t('bu.weiter')} onclick={() => blaettern(1)}><Icon name="next" size={26} /></button>
      </div>
    {/if}
    </div>
  {/if}
</div>

{#snippet pruefTeil()}
  {#if pruefen}
    {#key pruefen}
      <StellungAufbauen
        seitlich
        fen={pruefen.fen}
        bild={pruefen.lesung?.bild}
        schwarzUnten={pruefen.dreh}
        unsicher={pruefen.neu ? pruefen.lesung?.erg.unsicher : undefined}
        zugOffen={pruefen.neu && pruefen.lesung?.zugSicher === false}
        hinweis={pruefHinweis}
        okText={t(schwebt ? 'bu.stellungOk' : 'bu.daneben')}
        onunten={schwebt && pruefen.lesung ? untenFestlegen : undefined}
        onok={(f) => uebernehmen(f, 'brett')}
        zweiter={{ text: t('bu.inAnalyse'), onok: (f) => uebernehmen(f, 'analyse') }}
        onzu={() => { pruefen = null; auswahl = null; }}
      />
    {/key}
  {/if}
{/snippet}

{#snippet brettTeil(schwebend: ComponentProps<typeof BuchBrett>['schwebend'])}
  {#if stand}
    <BuchBrett bind:stand bind:raten {schwebend} tasten={!buchTasten} onaendern={brettSichern} onzu={brettZu} onaufbauen={nochmalAufbauen} onanalyse={() => stand && openBaumInAnalysis(stand.knoten, stand.akt, tabName(stand.seite), stand.dreh)} />
  {/if}
{/snippet}

<style>
  .bl {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .kopf {
    display: flex;
    gap: 16px;
    align-items: center;
    flex-wrap: wrap;
    font-size: 13px;
    border-bottom: 1px solid var(--line);
    padding-bottom: 8px;
  }
  .kopf h3 {
    margin: 0;
    font-size: 16px;
  }
  .name {
    max-width: 280px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nav {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  .nav input {
    width: 56px;
  }
  .nav button {
    padding: 1px 9px;
  }
  label.h {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  .liste {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 560px;
    font-size: 13px;
  }
  .zeile {
    display: flex;
    gap: 8px;
    align-items: center;
    border-bottom: 1px solid var(--line);
    padding: 4px 0;
  }
  .zeile .link {
    flex: 1;
    text-align: left;
    border: none;
    background: none;
    color: var(--accent);
    padding: 0;
    cursor: pointer;
    font: inherit;
  }
  .arbeit {
    --platz: calc(100vh - 150px);
    display: flex;
    align-items: flex-start;
  }
  .seite {
    overflow: auto;
    max-height: var(--platz);
    min-width: 0;
  }
  .geteilt .seite {
    flex: 1;
  }
  /* Strich oben: hierhin gehen gerade die Pfeiltasten */
  .tasten {
    box-shadow: 0 -2px 0 var(--accent);
  }
  .teiler {
    align-self: stretch;
    flex: none;
    width: 14px;
    cursor: col-resize;
    touch-action: none;
    background: linear-gradient(var(--line), var(--line)) center / 1px 100% no-repeat;
  }
  .teiler:hover {
    background-image: linear-gradient(var(--accent), var(--accent));
    background-size: 3px 100%;
  }
  .neben {
    flex: none;
    width: min(var(--spalte), 60vw);
    height: var(--platz);
  }
  .fenster {
    display: inline-block;
    vertical-align: top;
  }
  /* am Handy liegt das Prüfen über der ganzen Seite */
  .neben.pruefen:not(.geteilt *) {
    --platz: calc(100dvh - 20px);
    position: fixed;
    inset: 0;
    z-index: 1000;
    box-sizing: border-box;
    width: 100%;
    height: 100dvh;
    padding: calc(10px + env(safe-area-inset-top, 0px)) calc(10px + env(safe-area-inset-right, 0px)) calc(10px + env(safe-area-inset-bottom, 0px)) calc(10px + env(safe-area-inset-left, 0px));
    overflow-y: auto;
    background: var(--bg);
  }
  /* Vollbild: nur die Seite und eine schmale Leiste */
  .voll {
    position: fixed;
    inset: 0;
    z-index: 900;
    flex-direction: column;
    align-items: stretch;
    padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) 0 env(safe-area-inset-left, 0px);
    background: var(--bg);
  }
  .voll .seite {
    flex: 1;
    min-height: 0;
    max-height: none;
    overscroll-behavior: contain;
    touch-action: pan-x pan-y;
    box-shadow: none;
    /* der gespielte Zug rollt neben das Brett, nicht darunter */
    scroll-padding: var(--oben) 0 var(--unten);
  }
  .voll .fenster {
    display: block;
    overflow: hidden;
    margin-bottom: var(--unten);
  }
  .voll .blatt {
    touch-action: pan-x pan-y;
  }
  .leiste {
    flex: none;
    display: flex;
    align-items: center;
    box-sizing: border-box;
    height: calc(52px + env(safe-area-inset-bottom, 0px));
    padding: 0 4px env(safe-area-inset-bottom, 0px);
    border-top: 1px solid var(--line);
    background: var(--panel);
    touch-action: manipulation;
  }
  .leiste button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 44px;
    padding: 0;
    border: none;
    background: none;
  }
  .leiste .weit {
    flex: 1;
  }
  .leiste label {
    white-space: nowrap;
    font-size: 14px;
  }
  .leiste input {
    width: 58px;
    text-align: center;
    font-size: 16px;
  }
  .blatt {
    position: relative;
    display: inline-block;
    user-select: none;
    -webkit-user-select: none;
    touch-action: manipulation;
  }
  .blatt.umrahmen {
    touch-action: none;
  }
  canvas {
    display: block;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.15);
  }
  /* Knöpfe auf der Buchseite: fast unsichtbar, damit das Buch ein Buch bleibt. Das Papier ist immer hell, auch im
     dunklen Farbschema; multiply lässt den Druck darunter stehen. */
  .dia,
  .zug {
    position: absolute;
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    min-width: 0;
    min-height: 0;
    border: none;
    border-radius: 2px;
    background: none;
    mix-blend-mode: multiply;
    cursor: pointer;
  }
  .zug {
    border-bottom: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  }
  .zug.unsicher {
    border-bottom-style: dotted;
  }
  .zug:hover {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
  }
  .zug.akt {
    background: color-mix(in srgb, var(--accent) 38%, transparent);
  }
  .zug.zu {
    /* die Breite der Zeichen ist geschätzt: beim Verdecken etwas Zugabe */
    box-sizing: content-box;
    margin-left: -4px;
    padding-right: 8px;
  }
  .zu {
    mix-blend-mode: normal;
    background: rgba(240, 240, 240, 0.6);
    backdrop-filter: blur(6px);
    border-bottom-style: dashed;
    cursor: default;
  }
  /* größere Tippfläche als der gedruckte Zug */
  .zug:not(.zu)::after {
    content: '';
    position: absolute;
    inset: -3px 0;
  }
  .dia:not(.zu) {
    mix-blend-mode: normal;
  }
  .dia.zu {
    backdrop-filter: blur(16px);
  }
  .dia.zu span {
    display: none;
  }
  .dia span {
    position: absolute;
    top: 0;
    left: 100%;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px;
    border-radius: 0 4px 4px 0;
    background: var(--accent);
    color: var(--accent-text);
    font-size: 12px;
    white-space: nowrap;
    opacity: 0.55;
  }
  .dia em {
    display: none;
    font-style: normal;
  }
  /* am Handy bliebe der Hinweis nach dem Antippen stehen */
  @media (hover: hover) {
    .dia:hover,
    .dia:focus-visible {
      outline: 2px solid var(--accent);
    }
    .dia:hover span,
    .dia:focus-visible span {
      top: auto;
      bottom: 100%;
      left: auto;
      right: -2px;
      border-radius: 4px 4px 0 0;
      padding: 2px 8px;
      opacity: 1;
    }
    .dia:hover em,
    .dia:focus-visible em {
      display: inline;
    }
  }
  .umrahmen {
    cursor: crosshair;
  }
  .umrahmen .dia,
  .umrahmen .zug {
    pointer-events: none;
  }
  .zeichnet,
  .seitenhinweis,
  .liest {
    position: absolute;
    top: 8px;
    right: 10px;
    font-size: 12px;
  }
  .seitenhinweis {
    max-width: min(300px, 70%);
    padding: 4px 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    pointer-events: none;
  }
  .passwort {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .passwort label {
    flex: 1 0 100%;
  }
  .rahmen {
    position: absolute;
    border: 2px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    pointer-events: none;
  }
  .klein {
    font-size: 12px;
  }
</style>
