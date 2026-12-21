<script lang="ts">
  // Trainer › Bücher (Leon 19.12., Punkt 30, wie foliochess): Schachbuch als PDF lesen, ein Diagramm mit der Maus
  // umrahmen (oder doppelt antippen), erkannte Stellung prüfen/korrigieren und im Analysebrett mit Stockfish öffnen.
  // Die Erkennung lernt aus jeder Korrektur (Vorlagen je Buch).
  import { onDestroy, tick } from 'svelte';
  import { t } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import Icon from '../lib/Icon.svelte';
  import { get, set, del } from '../lib/db';
  import { ask, message } from '../lib/dialog.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import StellungAufbauen from '../lib/StellungAufbauen.svelte';
  import * as D from '../lib/diagramm';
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
  let dreh = $state(false);
  let amZug = $state<'w' | 'b'>('w');
  let auswahl = $state<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  let ziehen = false;
  let seiteEl = $state<HTMLDivElement>();
  let pruefen = $state<{ fen: string; zellen: D.Zelle[]; erg: D.Ergebnis; bild?: string } | null>(null);
  let renderTask: RenderTask | null = null;
  let zeichnet = $state(false);
  /** gelernte Brettkante als Anteil der Seitenbreite (0 = noch nichts gelernt) und die der zuletzt erkannten Auswahl */
  let rahmenRel = 0;
  let letzteKante = 0;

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
      rahmenRel = D.rahmenGroesse(await get<D.RahmenWissen>('buch-rahmen|' + b.id));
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
    await del('buch-vorlagen|' + b.id);
    buecher = buecher.filter((x) => x.id !== b.id);
    await listeSpeichern();
  }

  async function zeichnen() {
    if (!doc || !canvas) return;
    renderTask?.cancel();
    auswahl = null;
    const page = await doc.getPage(seite);
    const vp = page.getViewport({ scale: zoom * (window.devicePixelRatio || 1) });
    canvas.width = vp.width;
    canvas.height = vp.height;
    canvas.style.width = `${vp.width / (window.devicePixelRatio || 1)}px`;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    renderTask = page.render({ canvas, canvasContext: ctx, viewport: vp });
    zeichnet = true;
    try {
      await renderTask.promise;
    } catch {
      /* abgebrochen */
    } finally {
      zeichnet = false;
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
    zoom = Math.min(4, Math.max(0.5, Math.round(zoom * f * 10) / 10));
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
  /** Doppelklick: Brett um den Punkt herum suchen (Rahmenlinien in einem großzügigen Ausschnitt) */
  function doppelt(e: MouseEvent) {
    if (!canvas || zeichnet) return;
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * canvas.width;
    const y = ((e.clientY - r.top) / r.height) * canvas.height;
    // gelernte Brettgröße: Suchausschnitt passend dazu statt fast der halben Seite
    const gr = rahmenRel * canvas.width;
    const s = gr ? Math.min(Math.min(canvas.width, canvas.height) * 0.42, gr * 0.85) : Math.min(canvas.width, canvas.height) * 0.42;
    auswahl = { x0: Math.max(0, x - s), y0: Math.max(0, y - s), x1: Math.min(canvas.width, x + s), y1: Math.min(canvas.height, y + s) };
    erkennen(true);
  }

  async function erkennen(eng = false) {
    if (!canvas || !auswahl || !buch) return;
    const x = Math.round(Math.min(auswahl.x0, auswahl.x1));
    const y = Math.round(Math.min(auswahl.y0, auswahl.y1));
    const w = Math.round(Math.abs(auswahl.x1 - auswahl.x0));
    const h = Math.round(Math.abs(auswahl.y1 - auswahl.y0));
    const img = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, w, h);
    const gr = Math.round(rahmenRel * canvas.width);
    let rahmen = D.brettRahmen(img, gr);
    if (gr && rahmen.w === w && rahmen.h === h && eng) rahmen = D.brettRahmen(img);
    // Doppelklick: ohne gefundenen Rahmen lieber nichts erkennen
    if (eng && rahmen.w === w && rahmen.h === h) {
      auswahl = null;
      message(t('bu.keinBrett'));
      return;
    }
    auswahl = { x0: x + rahmen.x, y0: y + rahmen.y, x1: x + rahmen.x + rahmen.w, y1: y + rahmen.y + rahmen.h };
    letzteKante = Math.min(rahmen.w, rahmen.h) / canvas.width;
    // Leon 20.12.: das Diagramm auch im Aufbau-Fenster zeigen (das Fenster verdeckt die Buchseite)
    let bild: string | undefined;
    try {
      const rand = Math.round(Math.min(rahmen.w, rahmen.h) * 0.06);
      const bx = Math.max(0, x + rahmen.x - rand);
      const by = Math.max(0, y + rahmen.y - rand);
      const bw = Math.min(canvas.width - bx, rahmen.w + 2 * rand);
      const bh = Math.min(canvas.height - by, rahmen.h + 2 * rand);
      const c3 = document.createElement('canvas');
      c3.width = bw;
      c3.height = bh;
      c3.getContext('2d')!.drawImage(canvas, bx, by, bw, bh, 0, 0, bw, bh);
      bild = c3.toDataURL('image/png');
    } catch {
      /* ohne Vorlage */
    }
    // für die Erkennung das Brett schärfer rendern (etwa 45 Pixel je Feld), sonst verschwimmen Bauern und Läufer
    let zellen = D.zellen(img, rahmen);
    const f = Math.min(4, 360 / Math.max(1, Math.min(rahmen.w, rahmen.h)));
    if (f > 1.15 && doc) {
      try {
        const m = Math.round(Math.min(rahmen.w, rahmen.h) * 0.04);
        const bx = x + rahmen.x - m;
        const by = y + rahmen.y - m;
        const bw = rahmen.w + 2 * m;
        const bh = rahmen.h + 2 * m;
        const page = await doc.getPage(seite);
        const vp = page.getViewport({ scale: zoom * (window.devicePixelRatio || 1) * f, offsetX: -bx * f, offsetY: -by * f });
        const c2 = document.createElement('canvas');
        c2.width = Math.round(bw * f);
        c2.height = Math.round(bh * f);
        const ctx2 = c2.getContext('2d', { willReadFrequently: true })!;
        ctx2.fillStyle = '#fff';
        ctx2.fillRect(0, 0, c2.width, c2.height);
        await page.render({ canvas: c2, canvasContext: ctx2, viewport: vp }).promise;
        const img2 = ctx2.getImageData(0, 0, c2.width, c2.height);
        const r2 = D.brettRahmen(img2);
        if (r2.w < c2.width * 0.98) zellen = D.zellen(img2, r2);
      } catch {
        /* dann in Bildschirmauflösung */
      }
    }
    const v = (await get<D.Vorlagen>('buch-vorlagen|' + buch.id)) ?? (await get<D.Vorlagen>('buch-vorlagen|_alle')) ?? {};
    const erg = D.erkennen(zellen, v, dreh);
    const rechte = '-';
    pruefen = { fen: `${erg.boardFen} ${amZug} ${rechte} - 0 1`, zellen, erg, bild };
  }

  async function uebernehmen(fen: string) {
    if (!pruefen || !buch) return;
    const boardFen = fen.split(' ')[0];
    // lernen: Vorlagen des Buchs und gemeinsamer Vorrat (für neue Bücher)
    for (const k of ['buch-vorlagen|' + buch.id, 'buch-vorlagen|_alle']) {
      const v = (await get<D.Vorlagen>(k)) ?? {};
      await set(k, D.lernen(pruefen.zellen, boardFen, dreh, v));
    }
    // auch die Brettgröße lernen (Anteil der Seitenbreite), damit Doppelklicks nicht zu viel der Seite einbeziehen
    if (letzteKante > 0.05 && letzteKante < 1) {
      const wissen = D.rahmenMerken(await get<D.RahmenWissen>('buch-rahmen|' + buch.id), letzteKante);
      await set('buch-rahmen|' + buch.id, wissen);
      rahmenRel = D.rahmenGroesse(wissen);
    }
    pruefen = null;
    auswahl = null;
    await openInAnalysis(fen, [], 0, `${buch.name} · ${t('bu.s')} ${seite}`, fen.split(' ')[1] === 'b');
  }

  const kasten = $derived.by(() => {
    if (!auswahl || !canvas) return null;
    const f = canvas.clientWidth / canvas.width;
    return { l: Math.min(auswahl.x0, auswahl.x1) * f, t: Math.min(auswahl.y0, auswahl.y1) * f, w: Math.abs(auswahl.x1 - auswahl.x0) * f, h: Math.abs(auswahl.y1 - auswahl.y0) * f };
  });
  function taste(e: KeyboardEvent) {
    if (!buch || pruefen || (e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') blaettern(1);
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') blaettern(-1);
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && seiteEl) {
      // Leon 20.12.: Pfeil hoch/runter scrollen die Seite
      const ziel = seiteEl.scrollHeight > seiteEl.clientHeight + 2 ? seiteEl : (document.scrollingElement as HTMLElement);
      ziel.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * 80 });
    } else return;
    e.preventDefault();
  }
</script>

<svelte:window onkeydown={taste} />

<div class="bl">
  <div class="kopf">
    {#if buch}
      <button class="ik" title={t('bu.liste')} aria-label={t('bu.liste')} onclick={() => { buch = null; schliessen(); }}><Icon name="prev" size={16} /></button>
      <b class="name">{buch.name}</b>
      <span class="nav">
        <button onclick={() => blaettern(-1)} disabled={seite <= 1} aria-label={t('bu.zurueck')}>‹</button>
        <input type="number" min="1" max={buch.seiten} bind:value={seite} onchange={zeichnen} /> / {buch.seiten}
        <button onclick={() => blaettern(1)} disabled={seite >= buch.seiten} aria-label={t('bu.weiter')}>›</button>
      </span>
      <span class="nav">
        <button onclick={() => zoomen(1 / 1.15)} aria-label="−">−</button>
        <span class="muted">{Math.round(zoom * 100)} %</span>
        <button onclick={() => zoomen(1.15)} aria-label="+">+</button>
      </span>
      <label class="h"><input type="checkbox" bind:checked={dreh} /> {t('bu.dreh')}</label>
      <label class="h">{t('sa.amZug')}
        <select bind:value={amZug}><option value="w">{t('ed.white')}</option><option value="b">{t('ed.black')}</option></select>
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
    <div class="seite" bind:this={seiteEl}>
      <div class="blatt">
        <canvas bind:this={canvas} onpointerdown={runter} onpointermove={bewegen} onpointerup={hoch} ondblclick={doppelt}></canvas>
        {#if zeichnet}<div class="zeichnet muted">{t('bu.laedt')}</div>{/if}
        {#if kasten}<div class="rahmen" style:left="{kasten.l}px" style:top="{kasten.t}px" style:width="{kasten.w}px" style:height="{kasten.h}px"></div>{/if}
      </div>
    </div>
  {/if}
</div>

{#if pruefen}
  <StellungAufbauen fen={pruefen.fen} bild={pruefen.bild} onok={uebernehmen} onzu={() => { pruefen = null; auswahl = null; }} />
  <div class="erk-info">
    {#if pruefen.erg.sicher > 0.9}{t('bu.erkannt')}{:else if pruefen.erg.sicher > 0}{t('bu.teils', { p: Math.round(pruefen.erg.sicher * 100) })}{:else}{t('bu.ersteMal')}{/if}
  </div>
{/if}

<style>
  .bl {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .kopf {
    display: flex;
    gap: 14px;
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
    gap: 5px;
    align-items: center;
  }
  .liste {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: 560px;
    font-size: 13px;
  }
  .zeile {
    display: flex;
    gap: 10px;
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
  .seite {
    overflow: auto;
    max-height: calc(100vh - 150px);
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
  .erk-info {
    position: fixed;
    left: 50%;
    top: 10px;
    transform: translateX(-50%);
    z-index: 1001;
    background: var(--bg, #fff);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 6px 12px;
    font-size: 13px;
    max-width: 90vw;
  }
  .klein {
    font-size: 12px;
  }
</style>
