<script lang="ts">
  // Trainer › Bücher (Leon 19.12., Punkt 30, wie foliochess): Schachbuch als PDF lesen, ein Diagramm mit der Maus
  // umrahmen (oder doppelt antippen); die Stellung steht dann sofort auf dem Brett neben der Seite (Leon 28.12.). Nur wenn
  // Figuren oder die Seite am Zug unsicher sind, geht vorher „Stellung aufbauen“ auf.
  // Aus Korrekturen lernt die Erkennung für dieses Buch.
  import { onDestroy, tick } from 'svelte';
  import { t } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import Icon from '../lib/Icon.svelte';
  import { get, set, del } from '../lib/db';
  import { ask, message } from '../lib/dialog.svelte';
  import { openInAnalysis, openBaumInAnalysis } from '../lib/analysis';
  import { istAktiv } from '../lib/ansicht.svelte';
  import { tippt } from '../lib/tippen';
  import BuchBrett, { type BuchStand } from '../lib/BuchBrett.svelte';
  import StellungAufbauen from '../lib/StellungAufbauen.svelte';
  import * as D from '../lib/diagramm';
  import { grau } from '../lib/brettSuche';
  import { amZugFinden, untenFinden, volleFen, zeichenFinden, zifferSicht, UMGEBUNG, type Seite, type Textstueck } from '../lib/amZug';
  import { Chess } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';
  import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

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
  const schliessen = () => {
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
    /** fehlt bei Brettern aus einer früheren Sitzung: dann gibt es nichts zu lernen */
    lesung?: { felder: D.Felder; erg: D.Ergebnis; bild?: string; zugSicher: boolean };
  }
  /** „Stellung aufbauen“ ist offen; neu = die Stellung steht noch nicht auf dem Brett */
  let pruefen = $state.raw<(Erkannt & { neu: boolean }) | null>(null);
  /** zuletzt gelesenes Diagramm, damit „Stellung aufbauen“ es noch einmal zeigen kann */
  let letzte: Erkannt | null = null;
  const ansichtAktiv = istAktiv();
  let renderTask: RenderTask | null = null;
  let zeichnet = $state(false);
  let zeichenLauf = 0;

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
    // Bretter ohne Züge nur behalten, solange sie offen sind
    for (const [f, s] of Object.entries(bretter.liste)) if (f !== bretter.offen && !s.knoten[0]!.k.length) delete bretter.liste[f];
    set('buch-brett|' + buch.id, bretter);
  }
  function brettOeffnen(fen: string, von: number, dreh: boolean) {
    // Bis 28.12. standen die Bretter ohne Rochaderechte in der Liste
    const alt = bretter.liste[fen] ?? bretter.liste[fen.split(' ').slice(0, 2).join(' ') + ' - - 0 1'];
    stand = alt ? structuredClone(alt) : { knoten: [{ f: fen, k: [] }], akt: 0, dreh, seite: von };
    buchTasten = false;
    brettSichern();
    // am Handy steht das Brett unter der Seite: beides ins Bild holen
    if (matchMedia('(max-width: 700px)').matches) tick().then(() => arbeitEl?.scrollIntoView({ block: 'start' }));
  }
  /** Das offene Diagramm noch einmal prüfen (Figuren, Zugrecht, Rochade) */
  function nochmalAufbauen() {
    if (!stand) return;
    const fen = stand.knoten[0]!.f;
    pruefen = { ...(letzte?.fen === fen ? letzte : { fen, dreh: stand.dreh, seite: stand.seite }), neu: false };
  }
  function brettZu() {
    stand = null;
    bretter.offen = null;
    brettSichern();
  }

  // ---- rechte Spalte: Stellung prüfen oder Brett. Solange sie offen ist, passt sich die Seite in den Rest ein.
  const spalte = $derived(!!pruefen || !!stand);
  let arbeitB = $state(0);
  let arbeitEl = $state<HTMLDivElement>();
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
    const lib = await import('pdfjs-dist');
    const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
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
    await oeffnen(b);
  }

  async function oeffnen(b: Buch) {
    laedt = t('bu.laedt');
    try {
      const blob = await get<Blob>('buch|' + b.id);
      if (!blob) {
        message(t('bu.fehlt'));
        return;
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
      doc = await aufgabe.promise;
      b.seiten = doc.numPages;
      buch = b;
      // Gelerntes der alten Erkennung (bis 28.12.) passt nicht mehr
      for (const k of ['buch-vorlagen|' + b.id, 'buch-rahmen|' + b.id, 'buch-vorlagen|_alle']) del(k);
      bretter = (await get<typeof bretter>('buch-brett|' + b.id)) ?? { offen: null, liste: {} };
      stand = bretter.offen ? (bretter.liste[bretter.offen] ?? null) : null;
      seite = Math.min(Math.max(1, b.seite), doc.numPages);
      buecher = [{ ...b, zeit: Date.now() }, ...buecher.filter((x) => x.id !== b.id)];
      await listeSpeichern();
      await tick();
      await zeichnen();
    } catch (x) {
      message(String((x as Error).message ?? x));
    } finally {
      laedt = '';
    }
  }
  async function entfernen(b: Buch) {
    if (!(await ask(t('bu.wegF', { name: b.name }), t('bu.weg'), undefined, undefined, true))) return;
    await del('buch|' + b.id);
    await del('buch-felder|' + b.id);
    await del('buch-brett|' + b.id);
    buecher = buecher.filter((x) => x.id !== b.id);
    await listeSpeichern();
  }

  async function zeichnen() {
    if (!doc || !canvas) return;
    renderTask?.cancel();
    auswahl = null;
    // schon ab hier gesperrt: Ein Doppelklick gleich nach dem Blättern träfe sonst eine leere Seite
    const ich = ++zeichenLauf;
    zeichnet = true;
    const page = await doc.getPage(seite).catch(() => null);
    if (ich !== zeichenLauf || !canvas) return;
    if (!page) {
      zeichnet = false;
      return;
    }
    const vp = page.getViewport({ scale: zoom * (window.devicePixelRatio || 1) });
    canvas.width = vp.width;
    canvas.height = vp.height;
    blattB = vp.width / (window.devicePixelRatio || 1);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    renderTask = page.render({ canvas, canvasContext: ctx, viewport: vp });
    try {
      await renderTask.promise;
    } catch {
      /* abgebrochen */
    } finally {
      if (ich === zeichenLauf) zeichnet = false;
    }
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
  function runter(e: PointerEvent) {
    if (!canvas || e.button !== 0 || zeichnet) return;
    const p = punkt(e);
    auswahl = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    ziehen = true;
    canvas.setPointerCapture(e.pointerId);
  }
  function bewegen(e: PointerEvent) {
    if (!ziehen || !auswahl) return;
    const p = punkt(e);
    auswahl = { ...auswahl, x1: p.x, y1: p.y };
  }
  function hoch() {
    if (!ziehen || !auswahl) return;
    ziehen = false;
    const w = Math.abs(auswahl.x1 - auswahl.x0);
    const h = Math.abs(auswahl.y1 - auswahl.y0);
    if (w < 40 || h < 40) auswahl = null;
    else erkennen();
  }
  /** Doppelklick: Brett unter dem Punkt suchen */
  function doppelt(e: MouseEvent) {
    if (!canvas || zeichnet) return;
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

  /** Seite noch einmal zeichnen, nur Brett und Rand (Anteil der Brettbreite), mit etwa kante Bildpunkten für das Brett */
  async function nahaufnahme(b: { x: number; y: number; w: number; h: number }, kante: number, rand: number): Promise<{ img: ImageData; s: number; m: number }> {
    const s = Math.min(6, kante / Math.max(1, Math.min(b.w, b.h)));
    const m = Math.min(b.w, b.h) * rand;
    const page = await doc!.getPage(seite);
    const vp = page.getViewport({ scale: zoom * (window.devicePixelRatio || 1) * s, offsetX: -(b.x - m) * s, offsetY: -(b.y - m) * s });
    const c = document.createElement('canvas');
    c.width = Math.round((b.w + 2 * m) * s);
    c.height = Math.round((b.h + 2 * m) * s);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
    return { img: ctx.getImageData(0, 0, c.width, c.height), s, m };
  }
  /** Text der Seite in Brettbreiten um das Diagramm b */
  async function textUm(b: { x: number; y: number; w: number }): Promise<Textstueck[]> {
    const page = await doc!.getPage(seite);
    const vp = page.getViewport({ scale: zoom * (window.devicePixelRatio || 1) });
    const { items } = await page.getTextContent();
    return items.flatMap((i) => {
      if (!('str' in i) || !i.str) return [];
      const [x, y] = vp.convertToViewportPoint(i.transform[4], i.transform[5]);
      const f = vp.scale / b.w;
      return [{ str: i.str, x: (x - b.x) / b.w, y: (y - b.y) / b.w, w: i.width * f, h: Math.hypot(i.transform[2], i.transform[3]) * f }];
    });
  }

  /** Stellung erkennen: unter dem angeklickten Punkt oder in der umrahmten Auswahl */
  async function erkennen(punkt?: { x: number; y: number }) {
    if (!canvas || !buch || (!punkt && !auswahl)) return;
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
    // Lage auf der gezeichneten Seite
    const b = { x: x + gefunden.x / f, y: y + gefunden.y / f, w: gefunden.w / f, h: gefunden.h / f };
    auswahl = { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h };
    const kante = Math.min(b.w, b.h);
    // Leon 20.12.: das Diagramm auch im Aufbau-Fenster zeigen (das Fenster verdeckt die Buchseite)
    let bild: string | undefined;
    try {
      const rand = Math.round(kante * 0.06);
      const bx = Math.max(0, Math.round(b.x) - rand);
      const by = Math.max(0, Math.round(b.y) - rand);
      const bw = Math.min(canvas.width - bx, Math.round(b.w) + 2 * rand);
      const bh = Math.min(canvas.height - by, Math.round(b.h) + 2 * rand);
      const c3 = document.createElement('canvas');
      c3.width = bw;
      c3.height = bh;
      c3.getContext('2d')!.drawImage(canvas, bx, by, bw, bh, 0, 0, bw, bh);
      bild = c3.toDataURL('image/png');
    } catch {
      /* ohne Vorlage */
    }
    // Für die Figuren das Brett mit etwa 45 Pixeln je Feld zeichnen, unabhängig vom Zoom der Seite
    let felder: D.Felder | null = null;
    let zeichen: Seite | null = null;
    let ziffern: Seite | null = null;
    let text: Textstueck[] = [];
    const lauf = zeichenLauf;
    const von = seite;
    if (doc) {
      try {
        const n = await nahaufnahme(b, 360, 0.05);
        felder = D.felder(n.img, { x: n.m * n.s, y: n.m * n.s, w: b.w * n.s, h: b.h * n.s, schiefX: (gefunden.schiefX / f) * n.s, schiefY: (gefunden.schiefY / f) * n.s, wert: gefunden.wert });
      } catch {
        /* dann in Bildschirmauflösung */
      }
      try {
        text = await textUm(b);
        const n = await nahaufnahme(b, 420, UMGEBUNG + 0.03);
        const brett = { x: n.m * n.s, y: n.m * n.s, w: b.w * n.s, h: b.h * n.s };
        const g = grau(n.img);
        zeichen = zeichenFinden(g, brett, text);
        ziffern = zifferSicht(g, brett);
      } catch {
        /* ohne Umgebung */
      }
    }
    // inzwischen geblättert oder geschlossen
    if (lauf !== zeichenLauf || !buch) return;
    felder ??= D.felder(img, gefunden);
    const gelernt = (await get<D.Vorlagen>('buch-felder|' + buch.id)) ?? {};
    let erg = D.erkennen(felder, gelernt);
    const hoehe = b.h / b.w;
    const dreh = (untenWahl || untenFinden(erg.boardFen, text, hoehe, ziffern)) === 'b';
    if (dreh) erg = D.erkennen(felder, gelernt, true);
    const zug = zugWahl ? { zug: zugWahl, sicher: true } : amZugFinden(erg.boardFen, text, hoehe, zeichen);
    const fen = volleFen(erg.boardFen, zug.zug ?? 'w');
    const lesung = { felder, erg, bild, zugSicher: zug.sicher };
    letzte = { fen, dreh, seite: von, lesung };
    // Leon 28.12.: Nur bei Zweifeln nachfragen, sonst sofort neben dem Buch zeigen
    const setup = parseFen(fen);
    const erlaubt = setup.isOk && Chess.fromSetup(setup.value).isOk;
    if (zug.sicher && erlaubt && !erg.unsicher.length) {
      pruefen = null;
      brettOeffnen(fen, von, dreh);
    } else pruefen = { ...letzte, neu: true };
    // die Seite wird für die Spalte schmaler: das Diagramm im Blick behalten
    await tick();
    rahmenEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const pruefHinweis = $derived.by(() => {
    const l = pruefen?.lesung;
    if (!pruefen?.neu || !l) return undefined;
    const teile = [l.erg.kopf && t('bu.kopf'), l.erg.unsicher.length ? t('bu.unsicher') : l.zugSicher && t('bu.erkannt'), !l.zugSicher && t('bu.werZieht')];
    return teile.filter(Boolean).join(' ');
  });

  async function uebernehmen(fen: string, ziel: 'brett' | 'analyse') {
    if (!pruefen || !buch) return;
    const { lesung, dreh, seite: von } = pruefen;
    if (lesung) {
      const k = 'buch-felder|' + buch.id;
      const gelernt = D.lernen(lesung.felder, fen.split(' ')[0], lesung.erg, dreh, (await get<D.Vorlagen>(k)) ?? {});
      if (gelernt) await set(k, gelernt);
      letzte = { fen, dreh, seite: von, lesung };
    }
    pruefen = null;
    auswahl = null;
    if (ziel === 'brett') brettOeffnen(fen, von, dreh);
    else await openInAnalysis(fen, [], 0, tabName(von), fen.split(' ')[1] === 'b');
  }

  const tabName = (von: number) => `${buch!.name} · ${t('bu.s')} ${von}`;
  let rahmenEl = $state<HTMLDivElement>();

  const kasten = $derived.by(() => {
    if (!auswahl || !canvas) return null;
    const f = (blattB * faktor) / canvas.width;
    return { l: Math.min(auswahl.x0, auswahl.x1) * f, t: Math.min(auswahl.y0, auswahl.y1) * f, w: Math.abs(auswahl.x1 - auswahl.x0) * f, h: Math.abs(auswahl.y1 - auswahl.y0) * f };
  });
  function taste(e: KeyboardEvent) {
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
  <div class="kopf">
    {#if buch}
      <button class="ik" title={t('bu.liste')} aria-label={t('bu.liste')} onclick={() => { buch = null; stand = null; pruefen = null; schliessen(); }}><Icon name="prev" size={16} /></button>
      <b class="name">{buch.name}</b>
      <span class="nav">
        <button onclick={() => blaettern(-1)} disabled={seite <= 1} aria-label={t('bu.zurueck')}>‹</button>
        <input type="number" min="1" max={buch.seiten} bind:value={seite} onchange={zeichnen} /> / {buch.seiten}
        <button onclick={() => blaettern(1)} disabled={seite >= buch.seiten} aria-label={t('bu.weiter')}>›</button>
      </span>
      <span class="nav">
        <button onclick={() => zoomen(1 / 1.15)} aria-label="−">−</button>
        <span class="muted">{Math.round(zoom * faktor * 100)} %</span>
        <button onclick={() => zoomen(1.15)} aria-label="+">+</button>
      </span>
      <label class="h">{t('bu.unten')}
        <select bind:value={untenWahl}><option value="">{t('bu.selbst')}</option><option value="w">{t('ed.white')}</option><option value="b">{t('ed.black')}</option></select>
      </label>
      <label class="h">{t('sa.amZug')}
        <select bind:value={zugWahl}><option value="">{t('bu.selbst')}</option><option value="w">{t('ed.white')}</option><option value="b">{t('ed.black')}</option></select>
      </label>
      <Help text={t('bu.hilfe')} />
    {:else}
      <h3>{t('bu.titel')}<Help text={t('bu.hilfe')} /></h3>
    {/if}
  </div>

  {#if !buch}
    <div class="liste">
      <label class="datei"><input type="file" accept="application/pdf,.pdf" onchange={oeffnenDatei} /> </label>
      {#if laedt}<p class="muted">{laedt}</p>{/if}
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
    <div class="arbeit" class:geteilt={spalte} bind:this={arbeitEl} bind:clientWidth={arbeitB}>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="seite" class:tasten={stand && !pruefen && buchTasten} onpointerdown={() => (buchTasten = true)} bind:this={seiteEl} bind:clientWidth={seiteB}>
      <div class="blatt">
        <canvas bind:this={canvas} style:width="{blattB * faktor}px" onpointerdown={runter} onpointermove={bewegen} onpointerup={hoch} ondblclick={doppelt}></canvas>
        {#if zeichnet}<div class="zeichnet muted">{t('bu.laedt')}</div>{/if}
        {#if kasten}<div class="rahmen" bind:this={rahmenEl} style:left="{kasten.l}px" style:top="{kasten.t}px" style:width="{kasten.w}px" style:height="{kasten.h}px"></div>{/if}
      </div>
    </div>
    {#if spalte}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="teiler" title={t('bu.breite')} onpointerdown={spalteZiehen} ondblclick={() => { spalteWahl = 0; localStorage.removeItem('bl-spalte'); }}></div>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="neben" class:pruefen={!!pruefen} class:tasten={stand && !pruefen && !buchTasten} onpointerdown={() => (buchTasten = false)} onfocusin={() => (buchTasten = false)} style:--spalte="{spalteB}px">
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
              okText={t('bu.daneben')}
              onok={(f) => uebernehmen(f, 'brett')}
              zweiter={{ text: t('bu.inAnalyse'), onok: (f) => uebernehmen(f, 'analyse') }}
              onzu={() => { pruefen = null; auswahl = null; }}
            />
          {/key}
        {:else if stand}
          <BuchBrett bind:stand tasten={!buchTasten} onaendern={brettSichern} onzu={brettZu} onaufbauen={nochmalAufbauen} onanalyse={() => stand && openBaumInAnalysis(stand.knoten, stand.akt, tabName(stand.seite), stand.dreh)} />
        {/if}
      </div>
    {/if}
    </div>
  {/if}
</div>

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
  @media (max-width: 700px) {
    .arbeit {
      flex-direction: column;
      gap: 8px;
      scroll-margin-top: calc(8px + env(safe-area-inset-top, 0px));
    }
    .geteilt .seite {
      width: 100%;
      max-height: 34vh;
    }
    .teiler {
      display: none;
    }
    .neben {
      width: 100%;
      height: auto;
    }
    /* am Handy liegt das Prüfen über der ganzen Seite */
    .neben.pruefen {
      --platz: calc(100dvh - 20px);
      position: fixed;
      inset: 0;
      z-index: 1000;
      box-sizing: border-box;
      height: 100dvh;
      padding: calc(10px + env(safe-area-inset-top, 0px)) 10px 10px;
      background: var(--bg);
    }
  }
  .blatt {
    position: relative;
    display: inline-block;
  }
  canvas {
    display: block;
    cursor: crosshair;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.15);
    touch-action: none;
  }
  .zeichnet {
    position: absolute;
    top: 8px;
    right: 10px;
    font-size: 12px;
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
