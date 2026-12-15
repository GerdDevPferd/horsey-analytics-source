<script lang="ts">
  import { tippt } from '../lib/tippen';
  import { istAktiv, beiWechsel } from '../lib/ansicht.svelte';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  import NavKachel from '../lib/NavKachel.svelte';
  import LichessLogo from '../lib/LichessLogo.svelte';
  import * as TB from '../lib/tasten.svelte';
  // Analysebrett wie im alten Programm (ANALYSE_HTML/ANALYSE_JS): Tabs, Variantenbaum, gespeicherte Analysen,
  // Stockfish mit eigener Grenze, Lichess-Datenbank, „In Lichess öffnen“ mit allen Varianten.
  import { onMount } from 'svelte';
  import { Chess, type Position } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';
  import { parseUci, makeUci } from 'chessops/util';
  import type { Move, NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import { hat, type Profil } from '../lib/modus.svelte';
  import SichtPanel from '../lib/SichtPanel.svelte';
  import MaiaPanel from '../lib/MaiaPanel.svelte';
  import PlanPanel from '../lib/PlanPanel.svelte';
  import { planShapes } from '../lib/arrows';
  import type { PlanVorschau } from '../lib/plaene';
  import * as VS from '../lib/sichtbar';
  import Icon from '../lib/Icon.svelte';
  import type { EngineLine } from '../lib/engine';
  import EnginePanel from '../lib/EnginePanel.svelte';
  import ExplorerPanel from '../lib/ExplorerPanel.svelte';
  import ReviewPanel from '../lib/ReviewPanel.svelte';
  import * as RV from '../lib/review';
  import { t, zeigeSan, zeigeZuege as zz } from '../lib/i18n.svelte';
  import { ask, promptText } from '../lib/dialog.svelte';
  import { sfArrows, hoverArrow } from '../lib/arrows';
  import * as A from '../lib/analysis';
  import * as D from '../lib/analyseDruck';
  import AnalyseMetaDialog from '../lib/AnalyseMetaDialog.svelte';
  import AnalyseOeffnen from '../lib/AnalyseOeffnen.svelte';
  import AnalyseExport from '../lib/AnalyseExport.svelte';
  import KommentarPanel from '../lib/KommentarPanel.svelte';
  import { ecoVon } from '../lib/eroeffnungsTabelle';

  let tabs = $state<A.Tab[]>([A.newTab()]);
  let ti = $state(0);
  let saved = $state<A.Saved[]>([]);
  let ready = $state(false);
  let engineOn = $state(true);
  // Standard Tiefe 22 (Leon 15.12.); neuer Schlüssel, damit der alte Standard „bis Tiefe 40“ nicht hängen bleibt
  let limit = $state<string | null>('d22');
  let lines = $state<EngineLine[]>([]);
  let hover = $state<string | null>(null);
  let planVorschau = $state<PlanVorschau | null>(null);
  let steuerEl = $state<HTMLDivElement | null>(null);
  let meldung = $state('');

  const tab = $derived(tabs[ti]);
  const rvErg = $derived(RV.auswerten(tab.knoten, tab.review));
  const rvUrteil = $derived(new Map(rvErg.zuege.filter((z) => z.urteil).map((z) => [z.id, z.urteil!])));
  const N = $derived(tab.knoten);
  const akt = $derived(N[tab.akt] ? tab.akt : 0);
  const node = $derived(N[akt]!);
  const pos = $derived.by((): Position => Chess.fromSetup(parseFen(node.f).unwrap()).unwrap());
  const orientation = $derived<'white' | 'black'>(tab.dreh ? 'black' : 'white');
  const lastMove = $derived.by((): [string, string] | undefined => {
    if (!node.u) return undefined;
    return [node.u.slice(0, 2), node.u.slice(2, 4)];
  });
  // Sichtbare Bewertung (Feldkontrolle, starke Felder, hängende Figuren), Schalter gemerkt
  let sicht = $state<VS.Sicht>((() => {
    try {
      return { kontrolle: false, vorposten: false, haengend: false, ...JSON.parse(localStorage.getItem('an-sicht') ?? '{}') };
    } catch {
      return { kontrolle: false, vorposten: false, haengend: false };
    }
  })());
  $effect(() => {
    try {
      localStorage.setItem('an-sicht', JSON.stringify(sicht));
    } catch { /* egal */ }
  });
  // Chessground setzt je Feld eine Klasse; Rahmen (Feldkontrolle) und Schein (Figurenbewertung) können zusammen stehen
  const felder = $derived.by(() => {
    if (!wzErlaubt.includes('sicht')) return new Map<string, string>();
    const m = sicht.kontrolle ? VS.kontrollFelder(pos) : new Map<string, string>();
    if (sicht.haengend) for (const [sq, b] of VS.figurenBewertung(pos)) m.set(sq, ((m.get(sq) ?? '') + ' fb-' + b).trim());
    return m;
  });
  const sichtKreise = $derived.by((): DrawShape[] => {
    if (!wzErlaubt.includes('sicht')) return [];
    const out: DrawShape[] = [];
    if (sicht.angreifer)
      for (const b of VS.beziehungen(pos, lastMove?.[1]))
        out.push({ orig: b.von as Key, dest: b.nach as Key, brush: b.art === 'an' ? 'angr' : 'vert' });
    return out;
  });
  const shapes = $derived.by((): DrawShape[] => {
    if (planVorschau && werkzeug === 'plan' && wzErlaubt.includes('plan')) return planShapes(planVorschau);
    const basis = hover ? hoverArrow(hover) : engineOn ? sfArrows(lines, pos.turn) : [];
    return [...sichtKreise, ...basis];
  });

  // ---------------- Laden / Sichern
  onMount(async () => {
    const d = await A.loadTabs();
    tabs = d.tabs;
    ti = d.aktiv;
    saved = await A.loadSaved();
    // wie seite_analyse: ältere gespeicherte Analysen einmalig als PGN in <Ordner>/Analyses
    void (async () => {
      const ohne = saved.filter((a) => !a.datei);
      if (!ohne.length) return;
      for (const a of ohne) await A.anPgnSchreiben(a, saved);
      if (ohne.some((a) => a.datei)) await A.storeSaved(saved);
    })();
    try {
      const l = localStorage.getItem('an-sflim2');
      if (l) limit = l;
      const s = localStorage.getItem('an-sf');
      if (s !== null) engineOn = s === '1';
    } catch { /* egal */ }
    ready = true;
  });

  let saveT: ReturnType<typeof setTimeout> | undefined;
  function sichern() {
    clearTimeout(saveT);
    saveT = setTimeout(() => A.saveTabs(tabs, ti), 600);
  }
  // Reiter bleibt im Speicher: beim Verlassen sofort sichern; beim Zurückkommen Tabs übernehmen,
  // die andere Reiter inzwischen angelegt haben („In der Analyse öffnen“ schreibt in den Speicher)
  beiWechsel(
    async () => {
      if (!ready) return;
      const d = await A.loadTabs();
      if (d.tabs.length > tabs.length) {
        tabs.push(...d.tabs.slice(tabs.length));
        tabWahl(d.aktiv < tabs.length ? d.aktiv : tabs.length - 1);
      }
    },
    () => {
      if (!ready) return;
      clearTimeout(saveT);
      void A.saveTabs(tabs, ti);
    },
  );
  $effect(() => {
    if (!ready) return;
    try {
      localStorage.setItem('an-sflim2', limit ?? 'd22');
      localStorage.setItem('an-sf', engineOn ? '1' : '0');
    } catch { /* egal */ }
  });

  // ---------------- Navigation
  function waehle(id: number) {
    if (!N[id]) return;
    tab.akt = id;
    hover = null;
    meldung = '';
    sichern();
  }
  const zurueck = () => node.p !== undefined && waehle(node.p);
  const vor = () => node.k.length && waehle(node.k[0]);
  const anfang = () => waehle(0);
  function ende() {
    let c = akt;
    while (N[c]!.k.length) c = N[c]!.k[0];
    waehle(c);
  }
  function nachbar(d: 1 | -1) {
    if (node.p === undefined) return;
    const g = N[node.p]!.k;
    const j = g.indexOf(akt) + d;
    if (g[j] !== undefined) waehle(g[j]);
  }
  function drehen() {
    tab.dreh = !tab.dreh;
    sichern();
  }
  // gezeichnete Pfeile/Kreise gehören zur Stellung und werden mit der Analyse gespeichert (Leon 15.12.: Pfeile im PDF)
  const zeichnung = $derived(A.zeichnungVonText(node.a) as DrawShape[]);
  function zeichnen(s: DrawShape[]) {
    const neu = A.zeichnungZuText(s);
    if ((node.a ?? []).join() === neu.join()) return;
    if (neu.length) node.a = neu;
    else delete node.a;
    geaendert();
  }
  function geaendert() {
    tab.geaendert = true;
    sichern();
  }

  // ---------------- Züge
  function spielen(u: string) {
    const n = node;
    const r = A.playUci(n.f, u);
    if (!r) return;
    const kind = n.k.find((c) => N[c]!.u === r.u);
    if (kind !== undefined) {
      waehle(kind);
      return;
    }
    N.push({ ...r, p: akt, k: [] });
    const id = N.length - 1;
    n.k.push(id);
    (tab.neu ??= []).push(id);
    tab.akt = id;
    hover = null;
    geaendert();
  }
  function onBoardMove(orig: string, dest: string, promotion?: Role) {
    spielen(orig + dest + (promotion ? promotion === 'knight' ? 'n' : promotion[0] : ''));
  }
  const playMove = (m: Move) => spielen(makeUci(m));

  function rueckgaengig() {
    const st = tab.neu ?? [];
    while (st.length) {
      const id = st.pop()!;
      const n = N[id];
      if (!n || n.k.length || n.p === undefined) continue;
      N[n.p]!.k = N[n.p]!.k.filter((c) => c !== id);
      N[id] = null;
      tab.akt = n.p;
      geaendert();
      return;
    }
  }
  function loeschen() {
    if (!akt) return;
    const p = node.p!;
    const st = [akt];
    while (st.length) {
      const x = st.pop()!;
      if (!N[x]) continue;
      st.push(...N[x]!.k);
      N[x] = null;
    }
    N[p]!.k = N[p]!.k.filter((c) => c !== akt);
    tab.akt = p;
    geaendert();
  }
  function zurHauptlinie() {
    let c = akt;
    while (c) {
      const p = N[c]!.p!;
      const k = N[p]!.k;
      const i = k.indexOf(c);
      if (i > 0) {
        k.splice(i, 1);
        k.unshift(c);
      }
      c = p;
    }
    geaendert();
  }
  function hochstufen() {
    let c = akt;
    while (c) {
      const p = N[c]!.p!;
      const k = N[p]!.k;
      const i = k.indexOf(c);
      if (i > 0) {
        k.splice(i, 1);
        k.splice(i - 1, 0, c);
        geaendert();
        break;
      }
      c = p;
    }
  }

  // ---------------- Tabs
  function tabWahl(i: number) {
    ti = i;
    hover = null;
    sichern();
  }
  function tabNeu() {
    tabs.push(A.newTab());
    tabWahl(tabs.length - 1);
  }
  async function tabZu(i: number) {
    const tt = tabs[i];
    const zuege = tt.knoten.some((n, j) => j > 0 && n);
    if (tt.geaendert && zuege && !(await ask(t('an.closeAsk')))) return;
    tabs.splice(i, 1);
    if (!tabs.length) tabs.push(A.newTab());
    if (i < ti) ti--;
    if (ti >= tabs.length) ti = tabs.length - 1;
    sichern();
  }

  // ---------------- Speichern / Öffnen / Partiedaten (Leon 14.12.: Öffnen-Fenster statt Kachel, Metadaten)
  let metaDlg = $state.raw<{ titel: string; name: string; meta: A.Meta; knoten?: (A.Knoten | null)[]; fertig: (name: string, meta: A.Meta) => void } | null>(null);
  let oeffnenOffen = $state(false);
  let exportArt = $state<'pgn' | 'pdf' | null>(null);
  const eindeutig = (l: (string | undefined)[]) => [...new Set(l.map((x) => x?.trim()).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b));
  const vorschlaege = $derived({
    spieler: eindeutig(saved.flatMap((a) => [a.meta?.white, a.meta?.black])),
    events: eindeutig(saved.map((a) => a.meta?.event)),
    orte: eindeutig(saved.map((a) => a.meta?.site)),
    tags: eindeutig(saved.flatMap((a) => A.tagListe(a.meta))),
  });

  async function speichern() {
    if (tab.id) return speichernAls(tab.name, tab.meta ?? {});
    metaDlg = {
      titel: t('am.speichernT'),
      name: tab.name,
      meta: tab.meta ?? {},
      knoten: N,
      fertig: (nm, meta) => speichernAls(nm, meta),
    };
  }
  async function speichernAls(nm: string, meta: A.Meta) {
    if (!meta.eco && !meta.opening) {
      const e = await ecoVon(A.hauptEpds(N));
      if (e) meta = { ...meta, eco: e.eco, opening: e.name };
    }
    const k = A.kompakt(N, akt);
    if (k.knoten.length < 1) return;
    let a = tab.id ? saved.find((x) => x.id === tab.id) : undefined;
    if (!a) {
      a = { id: crypto.randomUUID().replace(/-/g, '').slice(0, 10), name: '', knoten: [], akt: 0, dreh: false, zeit: 0 };
      saved.push(a);
    }
    const datum = new Date();
    a.name = nm.trim().slice(0, 120) || A.tabName(tab, '') || `${datum.toLocaleDateString('de-DE')} ${datum.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
    a.knoten = k.knoten;
    a.akt = k.akt;
    a.dreh = tab.dreh;
    a.zeit = Date.now() / 1000;
    if (Object.keys(meta).length) a.meta = meta;
    else delete a.meta;
    if (tab.review) {
      const cp: Record<number, number> = {};
      for (const [i, v] of Object.entries(tab.review.cp)) if (k.map[+i] !== undefined) cp[k.map[+i]] = v;
      tab.review = { sek: tab.review.sek, cp };
      a.review = $state.snapshot(tab.review);
    } else delete a.review;
    await A.anPgnSchreiben(a, saved);
    await A.storeSaved(saved);
    tab.knoten = k.knoten;
    tab.akt = k.akt;
    tab.neu = [];
    tab.id = a.id;
    tab.name = a.name;
    tab.meta = a.meta;
    tab.geaendert = false;
    sichern();
  }
  /** Stift: Name und Partiedaten einer gespeicherten Analyse ändern */
  function aendern(a: A.Saved) {
    metaDlg = {
      titel: t('am.aendernT'),
      name: a.name,
      meta: a.meta ?? {},
      knoten: a.knoten,
      fertig: async (nm, meta) => {
        a.name = (nm || a.name).slice(0, 120);
        if (Object.keys(meta).length) a.meta = meta;
        else delete a.meta;
        for (const x of tabs) if (x.id === a.id) {
          x.name = a.name;
          x.meta = a.meta;
        }
        await A.anPgnSchreiben(a, saved);
        await A.storeSaved(saved);
        saved = [...saved];
        sichern();
      },
    };
  }
  /** Stift oben: Partiedaten des offenen Tabs (gespeichert → wie im Öffnen-Fenster) */
  function aendernAktuell() {
    const a = tab.id ? saved.find((x) => x.id === tab.id) : undefined;
    if (a) return aendern(a);
    metaDlg = {
      titel: t('am.aendernT'),
      name: tab.name,
      meta: tab.meta ?? {},
      knoten: N,
      fertig: (nm, meta) => {
        tab.name = nm;
        tab.meta = Object.keys(meta).length ? meta : undefined;
        geaendert();
      },
    };
  }
  async function loeschenGespeichert(a: A.Saved) {
    if (!(await ask(t('an.delAsk')))) return;
    await A.anPgnLoeschen(a);
    saved = saved.filter((x) => x.id !== a.id);
    await A.storeSaved(saved);
    for (const x of tabs) if (x.id === a.id) {
      x.id = '';
      x.geaendert = true;
    }
    sichern();
  }
  function oeffnen(a: A.Saved) {
    oeffnenOffen = false;
    const i = tabs.findIndex((x) => x.id === a.id);
    if (i >= 0) {
      tabWahl(i);
      return;
    }
    tabs.push({ name: a.name, id: a.id, knoten: JSON.parse(JSON.stringify(a.knoten)), akt: a.akt, dreh: a.dreh, geaendert: false, ...(a.meta ? { meta: { ...a.meta } } : {}), ...(a.review ? { review: JSON.parse(JSON.stringify(a.review)) } : {}) });
    tabWahl(tabs.length - 1);
  }
  // ---------------- Export (PGN) und PDF
  const pgnFuerExport = (mitKom: boolean) => A.anPgn({ name: A.tabName(tab, t('an.start')), knoten: N, meta: tab.meta }, mitKom);
  const exportName = $derived((A.tabName(tab, 'Analyse').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 80) || 'Analyse') + '.pgn');
  const druckTexte = () => ({
      titel: t('an.start'),
      weiss: t('rv.weiss'),
      schwarz: t('rv.schwarz'),
      genau: t('rv.genau'),
      ungenau: t('rv.ungenau'),
      fehler: t('rv.fehler'),
      patzer: t('rv.patzer'),
      erstellt: t('ax.fuss', { d: new Date().toLocaleDateString() }),
      inhalt: t('ax.heftInhalt'),
  });
  function pdfErstellen(o: D.DruckOptionen, heftTitel: string) {
    exportArt = null;
    if (heftAuswahl) {
      const liste = heftAuswahl;
      heftAuswahl = null;
      D.drucken(D.heftHtml(liste.map((a) => ({ name: a.name, knoten: a.knoten, akt: a.akt, meta: a.meta, review: a.review })), heftTitel, o, druckTexte()));
      return;
    }
    D.drucken(D.druckHtml({ name: tab.name || A.tabName(tab, t('an.start')), knoten: N, akt, meta: tab.meta, review: tab.review }, o, druckTexte()));
  }
  // Turnierheft: im Öffnen-Fenster ausgewählte Analysen
  let heftAuswahl = $state<A.Saved[] | null>(null);
  function heftDrucken(liste: A.Saved[]) {
    oeffnenOffen = false;
    heftAuswahl = liste;
    exportArt = 'pdf';
  }
  // Musterpartie: neuer Tab an der Stellung, aus der sie kam
  function masterTab(start: string, ucis: string[], bis: number, name: string, dreh: boolean) {
    const kn = A.lineKnoten(start, ucis);
    tabs.push({ ...A.newTab(start), name, knoten: kn, akt: Math.min(bis, kn.length - 1), dreh });
    tabWahl(tabs.length - 1);
  }

  function lichess() {
    window.open(A.lichessUrl(N), '_blank', 'noopener');
  }

  // ---------------- PGN importieren (Leon 13.12.): einfügen, Datei wählen oder auf die Seite ziehen
  let pgnOffen = $state(false);
  let pgnText = $state('');
  function pgnImport(text: string) {
    const neu = A.pgnZuTabs(text);
    if (!neu.length) {
      meldung = t('an.pgnNichts');
      return false;
    }
    // ein leerer Start-Tab wird ersetzt statt stehen zu bleiben
    const leer = !tab.id && tab.knoten.filter(Boolean).length === 1 && tab.knoten[0]!.f === A.START;
    if (leer) tabs.splice(ti, 1, ...neu);
    else tabs.push(...neu);
    tabWahl(leer ? ti : tabs.length - neu.length);
    meldung = neu.length > 1 ? t('an.pgnN', { n: neu.length }) : '';
    pgnText = '';
    pgnOffen = false;
    return true;
  }
  async function pgnDateien(fl: FileList | null | undefined) {
    if (!fl?.length) return;
    const texte = await Promise.all([...fl].map((f) => f.text()));
    pgnImport(texte.join('\n\n'));
  }

  // ---------------- Tasten
  function onKey(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    if (!ready || tippt(e.target)) return;
    const a = TB.welche(e, ['speichern', 'tabNeu', 'tabZu', 'reiterVor', 'reiterZurueck', 'rueckgaengig', 'besterZug', 'stockfish', 'zurueck', 'vor', 'anfang', 'ende', 'drehen', 'loeschen', 'varHoch', 'varRunter']);
    if (!a) return;
    e.preventDefault();
    if (a === 'speichern') speichern();
    else if (a === 'tabNeu') tabNeu();
    else if (a === 'tabZu') tabZu(ti);
    else if (a === 'reiterVor' || a === 'reiterZurueck') tabWahl((ti + (a === 'reiterVor' ? 1 : -1) + tabs.length) % tabs.length);
    else if (a === 'rueckgaengig') rueckgaengig();
    else if (a === 'besterZug') { if (engineOn && lines[0]?.pv[0]) spielen(lines[0].pv[0]); }
    else if (a === 'stockfish') engineOn = !engineOn;
    else if (a === 'zurueck') zurueck();
    else if (a === 'vor') vor();
    else if (a === 'anfang') anfang();
    else if (a === 'ende') ende();
    else if (a === 'drehen') drehen();
    else if (a === 'loeschen') loeschen();
    else nachbar(a === 'varRunter' ? 1 : -1);
  }

  const zugNr = (f: string, w: boolean) => (w ? +f.split(' ')[5] + '.' : +f.split(' ')[5] + '…');
  const status = $derived(tab.id ? (tab.geaendert ? '· ' + t('an.unsaved') : '· ' + t('an.saved') + ' ✓') : '');
  /** rechte Spalte nur so hoch wie das Fenster ab ihrer Oberkante; die Datenbank darin scrollt selbst */
  // Werkzeug-Leiste rechts (Leon 13.12.: mit allen Kästen rutschte die Datenbank aus dem Bild)
  type Wz = '' | 'kommentar' | 'review' | 'maia' | 'plan' | 'sicht';
  const WZ: [Wz, () => string, () => string][] = [
    ['kommentar', () => t('ak.titel'), () => t('ak.titelT')],
    ['review', () => t('rv.titel'), () => t('wz.reviewT')],
    ['maia', () => 'Maia 3', () => t('mx.titelT')],
    ['plan', () => t('pl.titel'), () => t('pl.titelT')],
    ['sicht', () => t('vs.titel'), () => t('vs.titelT')],
  ];
  // Anwendungsprofile (Leon 14.12.): Kommentar/Review für Vorbereiten, Maia für Lernen und Vorbereiten,
  // Pläne für Eröffnungen, Sichtbare Bewertung fürs Lernen
  const WZ_PROFIL: Record<Exclude<Wz, ''>, Profil[]> = { kommentar: ['vorbereiten'], review: ['vorbereiten'], maia: ['lernen', 'vorbereiten'], plan: ['eroeffnungen'], sicht: ['lernen'] };
  const wzListe = $derived(WZ.filter(([k]) => hat(...WZ_PROFIL[k as Exclude<Wz, ''>])));
  const wzErlaubt = $derived(wzListe.map(([k]) => k));
  let werkzeug = $state<Wz>(((w) => (['kommentar', 'review', 'maia', 'plan', 'sicht'].includes(w) ? (w as Wz) : ''))(localStorage.getItem('an-wz') ?? ''));
  const wzAktiv = $derived(wzErlaubt.includes(werkzeug) ? werkzeug : '');
  function wzWahl(k: Wz) {
    werkzeug = werkzeug === k ? '' : k;
    localStorage.setItem('an-wz', werkzeug);
  }

</script>

<svelte:window onkeydown={onKey} />

{#snippet zug(id: number, mitNr: boolean)}
  {@const n = N[id]!}
  {@const p = N[n.p!]!}
  {@const w = p.f.split(' ')[1] === 'w'}
  <button class="z" class:akt={id === akt} onclick={() => waehle(id)}>{#if mitNr || w}<span class="nr">{zugNr(p.f, w)}</span>{/if}{zeigeSan(n.s ?? '')}{#if rvUrteil.get(id)}<span class="rv rv-{rvUrteil.get(id)}">{RV.URTEIL_ZEICHEN[rvUrteil.get(id)!]}</span>{/if}{#if n.d}<span class="dia-m" title={t('ak.dia')}>▦</span>{/if}</button>{' '}{#if n.c}<span class="kom">{n.c}</span>{' '}{/if}
{/snippet}

{#snippet linie(id: number, erste: boolean)}
  {@const k = N[id]!.k}
  {#if k.length}
    {@render zug(k[0], erste)}
    {#each k.slice(1) as v (v)}
      <span class="var">{@render zug(v, true)}{@render linie(v, false)}</span>
    {/each}
    {@render linie(k[0], k.length > 1)}
  {/if}
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="an" ondragover={(e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }} ondrop={(e) => { if (e.dataTransfer?.files.length) { e.preventDefault(); pgnDateien(e.dataTransfer.files); } }}>
  <div class="kopf titelzeile">
    <div class="tabs">
      {#each tabs as tt, i (i)}
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div class="tab" class:akt={i === ti} onclick={() => tabWahl(i)} onauxclick={(e) => { if (e.button === 1) { e.preventDefault(); tabZu(i); } }}>
          {#if tt.geaendert && tt.id}<span class="mod" title={t('an.unsaved')}>●</span>{/if}
          <span class="nm" title={zz(A.tabName(tt, t('an.start')))}>{zz(A.tabName(tt, t('an.start')))}</span>
          <button class="x" title={t('an.closeTab')} onclick={(e) => { e.stopPropagation(); tabZu(i); }}>×</button>
        </div>
      {/each}
      <button class="plus" title={t('an.newTab')} onclick={tabNeu}>+</button>
    </div>
    <div class="kopf-r">
      <span class="muted small">{status}</span>
      <button class="ikon primary" title={t('an.save')} aria-label={t('an.save')} onclick={speichern}>
        <Icon name="save" />
      </button>
      <button class="ikon" title={t('ao.titelT')} aria-label={t('ao.titel')} onclick={() => (oeffnenOffen = true)}>
        <Icon name="open" />
      </button>
      <button class="ikon" title={t('am.aendernKopfT')} aria-label={t('an.rename')} onclick={aendernAktuell}>
        <Icon name="edit" />
      </button>
      <button class="ikon" class:an={pgnOffen} title={t('an.pgnT')} aria-label={t('an.pgnT')} onclick={() => (pgnOffen = !pgnOffen)}>
        <Icon name="import" />
      </button>
      <button class="ikon" title={t('ax.exportT')} aria-label={t('ax.exportT')} onclick={() => (exportArt = 'pgn')}>
        <Icon name="export" />
      </button>
      <button class="ikon" title={t('ax.pdfT')} aria-label={t('ax.pdfT')} onclick={() => (exportArt = 'pdf')}>
        <Icon name="printer" />
      </button>
      <button class="ikon" title={t('an.lichessT')} aria-label={t('an.lichessT')} onclick={lichess}>
        <LichessLogo size={18} />
      </button>
    </div>
  </div>

  {#if pgnOffen}
    <div class="panel pgn-imp">
      <textarea bind:value={pgnText} rows="5" placeholder={t('an.pgnPh')}></textarea>
      <div class="pgn-z">
        <button class="primary" disabled={!pgnText.trim()} onclick={() => pgnImport(pgnText)}>{t('an.pgnImp')}</button>
        <label class="datei">{t('an.pgnDatei')}<input type="file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" multiple onchange={(e) => pgnDateien(e.currentTarget.files)} /></label>
        <span class="muted small">{t('an.pgnHinweis')}</span>
        <button onclick={() => (pgnOffen = false)}>{t('dlg.cancel')}</button>
      </div>
    </div>
  {/if}

  <div class="ed">
    <div class="links">
      <section class="panel baum">
        {#if !N[0]!.k.length}<span class="muted small">{N[0]!.f === A.START ? t('an.start') : 'FEN: ' + N[0]!.f}</span>{/if}
        {#if N[0]!.c}<span class="kom">{N[0]!.c}</span>{' '}{/if}
        {@render linie(0, true)}
      </section>
      <NavKachel bind:eingabe={steuerEl} {anfang} {zurueck} {vor} {ende} {drehen} {lichess} pfad={zz(A.wegText(N, akt) || t('an.start'))} {meldung}>
        {#snippet extra()}
          <span></span>
          <button class="nk-b" onclick={rueckgaengig} title={t('an.undo')} aria-label={t('an.undo')}><Icon name="undo" size={16} /></button>
          <button class="nk-b" onclick={hochstufen} title={t('an.up') + ': ' + t('an.upT')} aria-label={t('an.up')}><Icon name="up" size={16} /></button>
          <button class="nk-b" onclick={loeschen} title={t('an.delMove') + ': ' + t('an.delMoveT')} aria-label={t('an.delMove')}><Icon name="del" size={16} /></button>
          <button class="nk-b" onclick={zurHauptlinie} title={t('an.main') + ': ' + t('an.mainT')} aria-label={t('an.main')}><Icon name="main" size={16} /></button>
        {/snippet}
      </NavKachel>
    </div>

    <div class="mitte">
      <Board {pos} {orientation} {lastMove} {shapes} {felder} blass={!!planVorschau && werkzeug === 'plan' && wzErlaubt.includes('plan')} onmove={onBoardMove} inputZiel={steuerEl} gross zeichnung={zeichnung} onzeichnung={zeichnen} />
    </div>

    <div class="rechts">
      {#if ready}
        <EnginePanel {pos} bind:on={engineOn} bind:lines bind:limit onplay={playMove} />
        <!-- seltener gebraucht: eine Leiste, nur das gewählte Werkzeug klappt auf – die Datenbank bleibt im Bild -->
        <!-- Einfach: nur Brett, Stockfish und Datenbank -->
        {#if wzListe.length}
        <div class="wz">
          {#each wzListe as [k, name, tip] (k)}
            <button class:akt={werkzeug === k} title={tip()} onclick={() => wzWahl(k)}>{name()}</button>
          {/each}
        </div>
        <div class="wz-inhalt">
        {#if wzAktiv === 'kommentar'}
          <KommentarPanel {node} zug={akt ? zz(A.wegText(N, akt).split(' ').slice(-2).join(' ')) : t('an.start')} onaendern={geaendert} />
        {:else if wzAktiv === 'review'}
          <ReviewPanel {N} {akt} review={tab.review} erg={rvErg} onwaehle={waehle} onaendern={(r) => { tab.review = r; sichern(); }} />
        {:else if wzAktiv === 'maia'}
          <MaiaPanel {pos} onplay={playMove} onhover={(u) => (hover = u)} />
        {:else if wzAktiv === 'plan'}
          <PlanPanel {pos} onvorschau={(v) => (planVorschau = v)} onoeffne={(st, z, bis, name, dreh) => masterTab(st || A.START, z, bis, name, dreh)} />
        {:else if wzAktiv === 'sicht'}
          <SichtPanel bind:sicht />
        {/if}
        </div>
        {/if}
      {/if}
      <div class="db-scroll">
        <ExplorerPanel {pos} ls="an" onplay={playMove} onhover={(u) => (hover = u)} onmaster={masterTab} />
      </div>
    </div>
  </div>
</div>

{#if metaDlg}
  <AnalyseMetaDialog titel={metaDlg.titel} name={metaDlg.name} meta={metaDlg.meta} spieler={vorschlaege.spieler} events={vorschlaege.events} orte={vorschlaege.orte} tags={vorschlaege.tags} knoten={metaDlg.knoten} onabbruch={() => (metaDlg = null)} onok={(nm, meta) => { const f = metaDlg!.fertig; metaDlg = null; f(nm, meta); }} />
{/if}
{#if oeffnenOffen}
  <AnalyseOeffnen {saved} aktiv={tab.id} onheft={heftDrucken} onoeffne={oeffnen} onaendern={aendern} onloeschen={loeschenGespeichert} onzu={() => (oeffnenOffen = false)} />
{/if}
{#if exportArt}
  {#if heftAuswahl}
    <AnalyseExport art="pdf" heft={heftAuswahl.length} hatReview={heftAuswahl.some((a) => a.review && Object.keys(a.review.cp).length > 0)} hatMarkiert={heftAuswahl.some((a) => a.knoten.some((n) => n?.d))} hatKommentare dreh={false} pgn={pgnFuerExport} dateiname={exportName} onpdf={pdfErstellen} onzu={() => { exportArt = null; heftAuswahl = null; }} />
  {:else}
    <AnalyseExport art={exportArt} hatReview={!!tab.review && Object.keys(tab.review.cp).length > 0} hatMarkiert={N.some((n) => n?.d)} hatKommentare={N.some((n) => n?.c)} dreh={tab.dreh} pgn={pgnFuerExport} dateiname={exportName} onpdf={pdfErstellen} onzu={() => (exportArt = null)} />
  {/if}
{/if}

<style>
  .an {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .kopf {
    display: flex;
    align-items: flex-end;
    border-bottom: 1px solid var(--line);
    margin: -8px 0 0;
  }
  .tabs {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: flex-end;
    gap: 2px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tab {
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 220px;
    padding: 5px 8px 5px 12px;
    border: 1px solid var(--line);
    border-bottom: none;
    border-radius: 7px 7px 0 0;
    background: var(--accent-soft);
    cursor: pointer;
    font-size: 13px;
    white-space: nowrap;
    opacity: 0.8;
  }
  .tab.akt {
    background: var(--panel);
    font-weight: 600;
    margin-bottom: -1px;
    padding-bottom: 6px;
    opacity: 1;
  }
  .tab .nm {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .tab .x {
    border: none;
    background: none;
    padding: 0 3px;
    font-size: 14px;
    line-height: 14px;
    color: var(--muted);
  }
  .tab .x:hover {
    color: #c62828;
  }
  .mod {
    color: #e65100;
  }
  .plus {
    border: none;
    background: none;
    font-size: 18px;
    padding: 2px 10px;
    color: var(--muted);
  }
  .kopf-r {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 3px 0 5px 8px;
  }
  .ikon {
    width: 34px;
    height: 30px;
    padding: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .ikon :global(svg) {
    width: 20px;
    height: 20px;
  }
  .ikon.an {
    background: var(--accent-soft);
  }
  .pgn-imp {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .pgn-imp textarea {
    width: 100%;
    box-sizing: border-box;
    font: 13px/1.4 ui-monospace, monospace;
    resize: vertical;
  }
  .pgn-z {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .pgn-z .muted {
    flex: 1;
  }
  .datei {
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 4px 10px;
    cursor: pointer;
    background: var(--panel);
  }
  .datei input {
    display: none;
  }
  .ed {
    --spalten-h: max(var(--brett-fit), calc(var(--vh) - 90px));
    display: grid;
    grid-template-columns: 300px auto minmax(280px, 1fr);
    gap: 10px 26px; /* Platz für den Bewertungsbalken links am Brett */
    align-items: start;
  }
  .links {
    display: flex;
    flex-direction: column;
    gap: 10px;
    /* Leon 13.12.: Seitenspalten bis ganz nach unten, nicht nur bis zur Brettunterkante */
    height: var(--spalten-h);
  }
  .steuer {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: center;
    padding: 6px 8px;
  }
  .reihe {
    display: flex;
    gap: 3px;
    align-items: center;
    justify-content: center;
  }
  .linie {
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    direction: rtl;
    text-align: center;
  }
  .eingabe :global(.brett-tasten) {
    width: 112px;
    margin: 0 4px 0 0;
  }
  .ik {
    padding: 3px 6px;
    line-height: 0;
  }
  .baum {
    flex: 1;
    overflow: auto;
    font-size: 14px;
    line-height: 1.7;
  }
  .z {
    border: none;
    background: none;
    padding: 0 3px;
    border-radius: 4px;
    font-weight: 500;
  }
  .z:hover {
    background: var(--accent-soft);
  }
  .z.akt {
    background: var(--accent);
    color: var(--accent-text);
  }
  .nr {
    color: var(--muted);
    font-size: 12px;
    margin-right: 2px;
  }
  .z.akt .nr {
    color: #fff;
  }
  .var {
    display: block;
    margin: 2px 0 2px 6px;
    padding-left: 8px;
    border-left: 2px solid var(--line);
  }
  .var .z {
    font-weight: 400;
  }
  .kom {
    font-style: italic;
    color: var(--muted);
    font-size: 13px;
  }
  .dia-m {
    font-size: 10px;
    margin-left: 2px;
    color: var(--muted);
  }
  .mitte {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: var(--brett-fit);
    min-width: 280px;
  }
  .nav {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
  }
  .rechts {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    /* Leon: die Datenbank soll ins Bild passen und selbst scrollen; Spalte bis ganz nach unten (13.12.) */
    height: var(--spalten-h);
  }
  /* Leon 13.12.: mit voller Datenbank wurde das Werkzeug (Maia, Pläne …) auf ein paar Pixel gequetscht –
     jetzt bekommt es seine volle Höhe (bis gut die Hälfte der Spalte), die Datenbank den Rest */
  .wz-inhalt {
    flex: 0 0 auto;
    max-height: 58%;
    overflow-y: auto;
  }
  .wz-inhalt:empty {
    display: none;
  }
  .wz {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    flex: none;
  }
  .wz button {
    font-size: 12.5px;
    padding: 3px 9px;
    border-radius: 14px;
  }
  .wz button.akt {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text, #fff);
  }
  .db-scroll {
    flex: 1 1 0;
    min-height: 120px;
    overflow-y: auto;
  }
  .small {
    font-size: 12px;
  }
  .rv {
    font-weight: 700;
    margin-left: 1px;
  }
  .rv-ungenau {
    color: #56b4e9;
  }
  .rv-fehler {
    color: #e69f00;
  }
  .rv-patzer {
    color: #df5353;
  }
  /* Handy (Leon 15.12.): eine Spalte, Brett zuerst und bildschirmbreit; Zugbaum und Datenbank darunter mit eigener Bildlaufleiste. Am PC unverändert. */
  @media (max-width: 700px) {
    .ed { grid-template-columns: minmax(0, 1fr); gap: 8px; }
    .mitte { order: -1; width: var(--brett-fit); min-width: 0; justify-self: center; }
    .links { height: auto !important; max-height: 50vh; min-width: 0; }
    .rechts { height: auto !important; max-height: none; min-width: 0; }
    .rechts .db { max-height: 50vh; }
  }
</style>
