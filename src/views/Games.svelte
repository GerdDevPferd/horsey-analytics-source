<script lang="ts">
  import { adresse } from '../lib/adressen';
  import KeinOrdner from '../lib/KeinOrdner.svelte';
  import { sichereUrl } from '../lib/sicher';
  import TabLeiste from '../lib/TabLeiste.svelte';
  import { schritt } from '../lib/verlauf.svelte';
  import LichessLogo from '../lib/LichessLogo.svelte';
  import Paarung from '../lib/Paarung.svelte';
  import Icon from '../lib/Icon.svelte';
  import { hat } from '../lib/modus.svelte';
  // Reiter „Partien“ (Partien-Check) wie im alten Programm: Kopfleiste mit Prüfen, Optionen ▾, Repertoires ▾,
  // Zeitraum ▾, Abbrechen und Zugfolgen-Suche; darunter der Bericht mit seinen Reitern.
  import { partieAdresse } from '../lib/partieDb';
  import { partieOeffnen } from '../lib/partieLink';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { vorrechnen } from '../lib/fehlerKarte';
  import { beimErreichen } from '../lib/nachladen';
  import { Chess } from 'chessops/chess';
  import { parseSan } from 'chessops/san';
  import { makeSquare } from 'chessops/util';
  import type { NormalMove } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import Menu from '../lib/Menu.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { istAktiv } from '../lib/ansicht.svelte';
  import { platz } from '../lib/handy.svelte';
  import Help from '../lib/Help.svelte';
  import { t, zeigeZuege as zz } from '../lib/i18n.svelte';
  import { folder, chooseFolder, regrant } from '../lib/files.svelte';
  import * as G from '../lib/games';
  import * as LC from '../lib/lc';
  import * as R from '../lib/report';
  import * as B from '../lib/batch.svelte';
  import { run, berichtPartien, aeltereFehlen, ensureLoaded, pruefen, saveLc, names, cancel, kontoNamen, kontoFilterSetzen } from '../lib/gamesRun.svelte';
  import { openInEditor } from '../lib/nav';
  import LcBewertung from './LcBewertung.svelte';
  import LcFehlerKarte from './LcFehlerKarte.svelte';
  import LcFazit from './LcFazit.svelte';
  import LcPhasen from './LcPhasen.svelte';
  import LcZeit from './LcZeit.svelte';
  import LcUeberblick from './LcUeberblick.svelte';
  import LcEroeffnungen from './LcEroeffnungen.svelte';
  import Prognose from './Prognose.svelte';
  import LcRanks from './LcRanks.svelte';
  import LcStellungen from './LcStellungen.svelte';
  import LcVerlauf from './LcVerlauf.svelte';
  import LcVolumen from './LcVolumen.svelte';
  import LcSpielzeiten from './LcSpielzeiten.svelte';
  import LcSerien from './LcSerien.svelte';
  import Stats from './Stats.svelte';
  import Check from './Check.svelte';
  import Progress from './Progress.svelte';
  import { loadAll, type LoadedRep as Rep } from '../lib/repertoires';
  import * as TR from '../lib/trainer';

  // Leon 15.12. („Auswertung“): Partien, Neue Züge, Verlauf & Ausbeute, Bewertung, Stellungen & Eröffnungen,
  // Volumen & Fortschritt (Fortschritt aus dem Trainer), Prognose, dazu Abdeckung und Repertoire-Check aus dem Repertoire
  type Tab = 'ueber' | 'partien' | 'neu' | 'verlauf' | 'bew' | 'fehler' | 'phasen' | 'zeit' | 'fazit' | 'stell' | 'vol' | 'prog' | 'stats' | 'check';
  // Reihenfolge (Leon 23.12.): erst die Partien (Leon 25.12.: „Partien“ bleibt vorn), der Überblick und was du aus den Partien lernst (Fehler, Phasen, Zeit, Fazit), dann das
  // Repertoire (Neuerungen, Stellungen, Abdeckung, Check), zuletzt die Zahlen auf lange Sicht
  // Leon 22.12.: kurze Namen, damit alle in eine Zeile passen; der volle Name steht im Tooltip
  const TABS: [Tab, () => string][] = [
    ['partien', () => t('gm.tabList')],
    ['ueber', () => t('gm.tabUeber')],
    ['fehler', () => t('gm.tabFehler')],
    ['phasen', () => t('gm.tabPhasen')],
    ['zeit', () => t('gm.tabZeit')],
    ['fazit', () => t('gm.tabFazit')],
    ['neu', () => t('gm.tabNov')],
    ['stell', () => t('gm.tabStellEr')],
    ['stats', () => t('gm.tabAbdeckung')],
    ['check', () => t('gm.tabCheck')],
    ['bew', () => t('gm.tabBew')],
    ['verlauf', () => t('gm.tabVerlauf')],
    ['vol', () => t('gm.tabVolFort')],
    ['prog', () => t('gm.tabProg')],
  ];
  const VOLL: Partial<Record<Tab, () => string>> = {
    ueber: () => t('gm.tabUeberT'),
    phasen: () => t('gm.tabPhasenT'),
    zeit: () => t('gm.tabZeitT'),
    fazit: () => t('gm.tabFazitT'),
    neu: () => t('gm.tabNovT'),
    verlauf: () => t('gm.tabVerlaufT'),
    stell: () => t('gm.tabStellErT'),
    vol: () => t('gm.tabVolFortT'),
    check: () => t('gm.tabCheckT'),
  };
  const ALT: Record<string, Tab> = { eroeff: 'stell' };
  let tab = $state<Tab>(((v) => ALT[v] ?? (v as Tab))(sessionStorage.getItem('lc-reiter') ?? '') || 'partien');
  // Anwendungsprofile (Leon 14.12.): Basis = nur die Partienliste mit den Abweichungen vom Repertoire;
  // Vorbereiten = Partien + Eröffnungen mit allen Filtern; Eröffnungen = alles
  const voll = $derived(hat('eroeffnungen', 'vorbereiten'));
  const erlaubt = $derived<string[]>(
    hat('eroeffnungen') ? TABS.map(([k]) => k) : [...(hat('vorbereiten') ? ['partien', 'stell'] : ['partien']), ...(hat('lernen', 'vorbereiten') ? ['ueber', 'fehler', 'phasen', 'zeit', 'fazit'] : [])],
  );
  const tabsSichtbar = $derived(TABS.filter(([k]) => erlaubt.includes(k)));
  // Leon 22.12.: Reiter aus anderen Profilen unten im Menü ⚙︎
  const weitere = $derived(TABS.filter(([k]) => !erlaubt.includes(k)).map(([k, label]) => ({ k: k as string, label, profil: 'eroeffnungen' as const })));
  $effect(() => {
    if (!erlaubt.includes(tab)) tab = 'partien';
  });
  if (!TABS.some(([k]) => k === tab)) tab = 'partien';
  function showTab(k: Tab) {
    tab = k;
    sessionStorage.setItem('lc-reiter', k);
    if ((location.hash.startsWith('#games') || location.hash === '#check' || location.hash === '#stats') && !/partie-|filter-/.test(adresse())) schritt(`#games/tab-${k}`);
  }

  let user = $state('');
  // Fortschritt (aus dem Trainer hierher, Leon 15.12.): Repertoires und Lernstand erst laden, wenn der Tab offen ist
  let fortschritt = $state<{ reps: Rep[]; data: TR.TrainerData } | null>(null);
  $effect(() => {
    if (tab === 'vol' && !fortschritt && folder.status === 'ready')
      Promise.all([loadAll(), TR.loadData()]).then(([reps, data]) => (fortschritt = { reps, data }));
  });

  let ccUser = $state('');
  let optOpen = $state(false);
  // Leon 29.12.: Am PC stehen Filter und Prüfen immer sichtbar rechts, am Handy bleibt alles im Menü ⚙︎.
  // Ohne die Berichte über das Repertoire selbst: Für sie gelten die Partienfilter nicht.
  const breit = new MediaQuery('min-width: 1200px');
  const aktiv = istAktiv();
  run.sichtbar = aktiv;
  onDestroy(() => (run.sichtbar = null));
  const filterbar = $derived(!['prog', 'stats', 'check'].includes(tab));
  // einklappbar: Der Bericht bekommt die ganze Breite, vom Prüfen bleibt der Haken in der Reiterzeile
  let filterZu = $state(localStorage.getItem('lc-filter-zu') === '1');
  function filterKlappen() {
    filterZu = !filterZu;
    localStorage.setItem('lc-filter-zu', filterZu ? '1' : '');
  }
  const seitlich = $derived(breit.current && filterbar && !filterZu);
  let inhaltBreite = $state(0);
  $effect(() => {
    if (!aktiv()) return;
    platz.b = breit.current ? Math.floor(inhaltBreite) : 0;
    return () => (platz.b = 0);
  });
  /** Die Reiter passen in eine Zeile, auch in der Titelleiste der installierten App: notfalls enger und kleiner */
  function passend(leiste: HTMLElement) {
    const messen = () => {
      const kinder = [...leiste.children] as HTMLElement[];
      const letzter = kinder.at(-1);
      if (!breit.current || !letzter || !leiste.clientWidth) return leiste.removeAttribute('data-eng');
      for (const stufe of ['0', '1', '2', '3']) {
        leiste.dataset.eng = stufe;
        const st = getComputedStyle(leiste);
        if (letzter.offsetLeft + letzter.offsetWidth - kinder[0].offsetLeft <= leiste.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight)) break;
      }
    };
    const groesse = new ResizeObserver(messen);
    const inhalt = new MutationObserver(messen);
    groesse.observe(leiste);
    inhalt.observe(leiste, { childList: true, subtree: true, characterData: true });
    messen();
    return { destroy: () => (groesse.disconnect(), inhalt.disconnect()) };
  }
  /** Filterfelder sind zu sehen: Werte (neu) aus den gespeicherten Einstellungen füllen */
  const filterOffen = $derived(optOpen || (seitlich && aktiv()));

  // Filter der Partienliste (Einfach: nur eigene und gegnerische Abweichungen vom Repertoire)
  const EINFACH_ZEIGT = ['abweichung', 'neuerung'];
  let show = $state<Record<string, boolean>>({ abweichung: true, neuerung: true, ende: true, nicht_im_rep: true });
  let fColor = $state<'' | G.Color>('');
  let fOpening = $state('');
  // Zugfolge: gilt kurz nach dem Tippen in jedem Reiter
  let zf = $state(run.zf);
  let zfUhr: ReturnType<typeof setTimeout>;
  function zfSetzen(v: string, warten = 0) {
    zf = v;
    clearTimeout(zfUhr);
    zfUhr = setTimeout(() => (run.zf = v), warten);
  }
  let limit = $state(60);

  // Diese Berichte brauchen jeden Zug jeder Partie. Beim ersten Mal dauert das: in Stücken rechnen und solange den Stand zeigen
  const NACHSPIELEN: Tab[] = ['fehler', 'phasen', 'ueber'];
  let nachgespielt = $state(false);
  let nachStand = $state(0);
  let nachZahl = $state(0);
  const wartet = $derived.by(() => !nachgespielt && NACHSPIELEN.includes(tab) && berichtPartien().length > 200);
  $effect(() => {
    if (!wartet || !aktiv()) return;
    let weg = false;
    const partien = untrack(berichtPartien);
    nachZahl = partien.length;
    vorrechnen(partien, (n) => (nachStand = n), () => !weg).then((ok) => ok && (nachgespielt = true));
    return () => (weg = true);
  });

  const list = $derived(berichtPartien().sort((a, b) => b.zeit_ms - a.zeit_ms));
  /** alle geladenen Partien; ohne Datum stehen sie nur in der Datenbank */
  const geladen = $derived.by(() => {
    void run.bericht;
    return Object.values(run.data?.partien ?? {}).filter((g) => g.zeit_ms || g.plattform !== 'eigen');
  });
  /** von der Startseite angesprungene Partie: steht auch dann in der Liste, wenn die Filter sie weglassen */
  let sprung = $state('');
  const jeStatus = $derived.by(() => {
    const n = { abweichung: 0, neuerung: 0, ende: 0, nicht_im_rep: 0 };
    for (const g of list) if (g.check) n[g.check.status]++;
    return n;
  });
  const lauf = $derived.by(() => {
    void run.bericht;
    return run.data?.lauf;
  });
  const counters = $derived(run.index ? R.counters(list, run.index) : new Map<string, R.Counter>());
  const groups = $derived(LC.eroeffnungenZuordnen(list));
  const groupOf = $derived.by(() => {
    const m = new Map<string, string>();
    for (const gr of groups.values()) for (const g of gr.games) m.set(g.id, gr.name);
    return m;
  });
  /** Auswahlliste „Eröffnung“: Gruppen der gewählten Farbe (bzw. beider) mit Zahl */
  const openingOptions = $derived.by(() => {
    const sum = new Map<string, number>();
    for (const gr of groups.values()) if (!fColor || gr.farbe === fColor) sum.set(gr.name, (sum.get(gr.name) ?? 0) + gr.games.length);
    return [...sum.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  });
  $effect(() => {
    if (fOpening && !openingOptions.some(([n]) => n === fOpening)) fOpening = '';
  });
  function passtOpening(g: G.GameEntry): boolean {
    if (!fOpening) return true;
    if (groupOf.get(g.id) === fOpening) return true;
    // Rückfall: Name beginnt so (Gruppe gibt es in dieser Farbe nicht)
    if (groups.has(`${g.farbe}|${fOpening}`)) return false;
    const basis = fOpening.replace(/ \(übrige\)$/, '');
    const op = LC.eroeffnungName(g);
    return op === basis || op.startsWith(basis + ':') || op.startsWith(basis + ',');
  }
  const imFilter = $derived(
    list.filter(
      (g) =>
        (!voll ? EINFACH_ZEIGT.includes(g.check?.status ?? 'nicht_im_rep') : show[g.check?.status ?? 'nicht_im_rep'] !== false) &&
        (!fColor || g.farbe === fColor) &&
        passtOpening(g),
    ),
  );
  const zusatz = $derived(sprung && !imFilter.some((g) => g.id === sprung) ? geladen.find((g) => g.id === sprung) : undefined);
  const filtered = $derived(zusatz ? [...imFilter, zusatz].sort((a, b) => b.zeit_ms - a.zeit_ms) : imFilter);
  const zfCount = $derived(run.zfZuege.length ? list.length : null);
  /** nur ein anderer Filter beginnt die Liste von vorn; neue Bewertungen aus dem Hintergrund lassen sie, wo sie ist */
  const filterStand = $derived(JSON.stringify([run.lc.von, run.lc.bis, run.lc.konten, run.lc.ratingVon, run.lc.ratingBis, run.zf, show, voll, fColor, fOpening]));
  $effect(() => {
    void filterStand;
    limit = 60;
  });

  // Kopfleiste
  const allReps = $derived(run.reps);
  let repSel = $state<string[]>([]);
  $effect(() => {
    if (filterOffen) repSel = run.lc.repertoires.length ? [...run.lc.repertoires] : allReps.map((r) => r.file.path);
  });
  const repLabel = $derived.by(() => {
    const sel = run.lc.repertoires.filter((p) => allReps.some((r) => r.file.path === p));
    return !sel.length || sel.length === allReps.length ? t('gm.all') : t('gm.nOf', { n: sel.length, m: allReps.length });
  });
  let zrVon = $state('');
  let zrBis = $state('');
  $effect(() => {
    if (filterOffen) {
      zrVon = run.lc.von;
      zrBis = run.lc.bis;
    }
  });
  function quick(n: number) {
    if (!n) {
      zrVon = zrBis = '';
      return;
    }
    const d = new Date();
    d.setMonth(d.getMonth() - n + 1);
    zrVon = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    zrBis = '';
  }
  /** ein Knopf für Repertoires, Zeitraum, Gegner-Rating und Konten (Leon 22.12.) */
  async function uebernehmen() {
    optOpen = false;
    sprung = '';
    const reps = repSel.length === allReps.length ? [] : [...repSel];
    const vorher = $state.snapshot(run.lc.repertoires);
    const repsNeu = reps.length !== vorher.length || reps.some((p) => !vorher.includes(p));
    run.lc.repertoires = reps;
    run.lc.von = zrVon;
    run.lc.bis = zrBis;
    if (voll) {
      run.lc.ratingVon = rtVon && rtVon > 0 ? Math.round(rtVon) : 0;
      run.lc.ratingBis = rtBis && rtBis > 0 ? Math.round(rtBis) : 0;
      if (konten.length > 1) run.lc.konten = ktSel.length === konten.length ? [] : [...ktSel];
    }
    kontoFilterSetzen();
    await saveLc();
    // „von“ vor dem, was geladen ist: ältere Partien nachladen
    if (await aeltereFehlen()) {
      const off = run.lc.offline;
      run.lc.offline = false;
      await pruefen('voll', afterRun);
      run.lc.offline = off;
    } else if (repsNeu) await pruefen('repertoires');
  }
  const zrShort = $derived(
    run.lc.von || run.lc.bis ? `: ${LC.monatText(run.lc.von, navigator.language) || t('gm.start')} – ${LC.monatText(run.lc.bis, navigator.language) || t('gm.today')}` : '',
  );

  // Leon 20.12.: Taktik-Aufgaben und Blunder-Übungen der neuesten Partien gleich mitrechnen
  const afterRun = B.nachPartienCheck;
  async function check() {
    optOpen = false;
    await pruefen('voll', afterRun);
  }
  function abort() {
    cancel();
    B.cancel();
  }
  const working = $derived(run.busy || B.job.kind === 'rate');

  // Konten ▾ (Leons Liste 26): mehrere Lichess-/Chess.com-Konten, Berichte nach Konto filtern
  let konten = $state<[string, string][]>([]);
  async function kontenLaden() {
    const k = await kontoNamen();
    konten = [...k.lichess.map((n) => ['li:' + n.toLowerCase(), 'Lichess ' + n] as [string, string]), ...k.chesscom.map((n) => ['cc:' + n.toLowerCase(), 'Chess.com ' + n] as [string, string]), ...(Object.values(run.data?.partien ?? {}).some((g) => g.plattform === 'eigen') ? [['eigen', t('ep.eigen')] as [string, string]] : [])];
  }
  const kontenSel = $derived(run.lc.konten ?? []);
  const kontenShort = $derived(kontenSel.length ? ': ' + konten.filter(([k]) => kontenSel.includes(k)).map(([k, n]) => (k === 'eigen' ? n : n.replace(/^\S+ /, ''))).join(', ') : '');
  let ktSel = $state<string[]>([]);
  $effect(() => {
    if (filterOffen) void kontenLaden().then(() => (ktSel = kontenSel.length ? [...kontenSel] : konten.map(([k]) => k)));
  });

  // Gegner-Rating ▾ (Openingtree, Leon 13.12.): gilt für alle Berichte, die Startseite und die Lücken
  let rtVon = $state<number | null>(null);
  let rtBis = $state<number | null>(null);
  $effect(() => {
    if (filterOffen) {
      rtVon = run.lc.ratingVon || null;
      rtBis = run.lc.ratingBis || null;
    }
  });
  const rtShort = $derived(run.lc.ratingVon || run.lc.ratingBis ? `: ${run.lc.ratingVon || '…'}–${run.lc.ratingBis || '…'}` : '');
  const eigeneElo = $derived.by(() => {
    const r = geladen.reduce<G.GameEntry | null>((a, g) => (g.eigeneElo && g.zeit_ms > (a?.zeit_ms ?? -1) ? g : a), null)?.eigeneElo;
    return r ? Math.round(r / 50) * 50 : 0;
  });
  function rtWahl(v: number, b: number) {
    rtVon = v || null;
    rtBis = b || null;
  }

  /** Filter rechts: etwas ausgewählt, das noch nicht gilt */
  const geaendert = $derived.by(() => {
    const gleich = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
    const alle = allReps.map((r) => r.file.path);
    if (!gleich(repSel, run.lc.repertoires.length ? run.lc.repertoires : alle)) return true;
    if (zrVon !== run.lc.von || zrBis !== run.lc.bis) return true;
    if (!voll) return false;
    if ((rtVon || 0) !== (run.lc.ratingVon || 0) || (rtBis || 0) !== (run.lc.ratingBis || 0)) return true;
    return konten.length > 1 && !gleich(ktSel, kontenSel.length ? kontenSel : konten.map(([k]) => k));
  });
  /** gespeicherte Filter, die gerade Partien weglassen: auch eingeklappt am Knopf zu erkennen */
  const gefiltert = $derived(!!(run.lc.von || run.lc.bis || zf || run.lc.repertoires.length || (voll && (run.lc.ratingVon || run.lc.ratingBis || kontenSel.length))));
  const ungueltig = $derived((!!allReps.length && !repSel.length) || (konten.length > 1 && !ktSel.length));

  onMount(async () => {
    void kontenLaden();
    const nn = await names();
    user = nn.lichess;
    ccUser = nn.chesscom.trim();
    await ensureLoaded();
    hashSprung();
  });
  // Sprünge von der Startseite – beim ersten Öffnen und, da der Reiter im Speicher bleibt, bei jedem Hash-Wechsel
  let eroeffZiel = $state.raw<{ farbe: G.Color; name: string } | null>(null);
  function hashSprung() {
    // alte Adressen aus dem Repertoire-Reiter
    if (location.hash === '#check' || location.hash === '#stats') {
      if (erlaubt.includes(location.hash.slice(1))) showTab(location.hash.slice(1) as Tab);
      return;
    }
    if (!location.hash.startsWith('#games')) return;
    // Sprung von der Startseite: #games/game-<id>
    const m = /partie-([\w-]+)/.exec(adresse());
    if (m) jumpTo(m[1]);
    // Sprung von der Startseite: #games/tab-volume, #games/filter-w-<Eröffnung>
    const tb = /#games\/tab-(\w+)/.exec(adresse());
    const tk = tb ? (ALT[tb[1]] ?? tb[1]) : '';
    // Leon 25.12.: aus dem ersten Ergebnis direkt zu den Abweichungen bzw. zur Eröffnungstabelle
    const ziel = /#games\/tab-\w+\/(deviations|openings-([ws])-(.*))$/.exec(adresse());
    if (tk && TABS.some(([k]) => k === tk) && erlaubt.includes(tk)) showTab(tk as Tab);
    if (ziel?.[1] === 'deviations') {
      show = { abweichung: true, neuerung: false, ende: false, nicht_im_rep: false };
      fColor = fOpening = '';
    } else if (ziel) {
      const farbe: G.Color = ziel[2] === 'w' ? 'white' : 'black';
      const name = decodeURIComponent(ziel[3]);
      if (erlaubt.includes('stell')) eroeffZiel = { farbe, name };
      else {
        // ohne den Reiter Stellungen: die Partien dieser Eröffnung
        showTab('partien');
        fColor = farbe;
        fOpening = name;
      }
    }
    const fl = /#games\/filter-([ws])-(.+)$/.exec(adresse());
    if (fl) {
      showTab('partien');
      fColor = fl[1] === 'w' ? 'white' : 'black';
      fOpening = decodeURIComponent(fl[2]);
    }
  }
  $effect(() => {
    if (folder.status === 'ready') ensureLoaded();
  });

  function jumpTo(id: string) {
    showTab('partien');
    sprung = id;
    const i = filtered.findIndex((g) => g.id === id);
    if (i < 0) return;
    limit = Math.max(limit, i + 20);
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-k="${CSS.escape(id)}"]`) as HTMLElement | null;
      if (!el) return;
      el.scrollIntoView({ block: 'center' });
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 2500);
    });
  }
  function filterOpening(g: G.GameEntry) {
    fColor = g.farbe;
    fOpening = groupOf.get(g.id) ?? '';
    document.querySelector('.pfilter')?.scrollIntoView({ block: 'start' });
  }

  // ------------------------------------------------------------------ Karten

  const fmtDate = (ms: number) =>
    ms ? new Date(ms).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '?';
  const laufText = $derived(lauf ? t('gm.lastRun', { d: fmtDate(lauf.zeit), n: lauf.neu }) + (lauf.geaendert ? t('gm.changedN', { n: lauf.geaendert }) : '') : '');
  const zugnr = (ply: number) => `${Math.floor(ply / 2) + 1}.${ply % 2 ? '..' : ''}`;
  function verlauf(g: G.GameEntry, n: number): string {
    return R.pathText(g.moves.split(' ').filter(Boolean), n);
  }
  const SYM: Record<G.Status, string> = { abweichung: '✗', neuerung: '?', ende: '✓', nicht_im_rep: '–' };
  const statusName = (s: G.Status) => ({ abweichung: t('gm.dev'), neuerung: t('gm.nov'), ende: t('gm.end'), nicht_im_rep: t('gm.notInRep') })[s];

  function zugInfo(c: G.CheckResult): string {
    const n = c.halbzuege;
    if (c.status === 'abweichung' || c.status === 'neuerung') return t('gm.move', { n: Math.floor(n / 2) + 1 });
    if (c.status === 'ende' && n > 0) return t('gm.uptoMove', { n: Math.floor((n - 1) / 2) + 1 });
    return '';
  }
  function link(g: G.GameEntry, c: G.CheckResult | undefined): string {
    if (!c || c.status === 'nicht_im_rep') return g.link;
    return G.linkAt(g, c.status === 'neuerung' ? c.halbzuege + 1 : c.halbzuege);
  }
  /** Halbzug, bis zu dem die Stelle reicht (Editor, Analysebrett): bei Neuerungen einschließlich des neuen Gegnerzugs */
  const bis = (g: G.GameEntry) => Math.min(LC.plyCount(g), (g.check?.halbzuege ?? 0) + (g.check?.status === 'neuerung' ? 1 : 0));

  /** Pfeilziel; Rochade (chessops: König schlägt Turm) zeigt wie üblich auf das Zielfeld des Königs */
  function arrowDest(pos: Chess, m: NormalMove): Key {
    const p = pos.board.get(m.from);
    const r = pos.board.get(m.to);
    if (p?.role === 'king' && r?.role === 'rook' && r.color === p.color) return makeSquare(((m.to & 7) > (m.from & 7) ? 6 : 2) + (m.from & ~7)) as Key;
    return makeSquare(m.to) as Key;
  }

  /** Momentaufnahme einer Karte: die Partien sind „roh“ (ohne Proxy), deshalb hängt die Anzeige an run.bericht */
  function card(g: G.GameEntry, _v: number) {
    return { c: g.check ? { ...g.check } : undefined, neu: g.neu, vorher: g.vorher, bew: g.check && g.check.status !== 'nicht_im_rep' ? bewText(g) : [] };
  }

  function diagram(g: G.GameEntry, c: G.CheckResult) {
    const sans = g.moves.split(' ').filter(Boolean);
    const pos = Chess.default();
    const upto = c.status === 'neuerung' ? c.halbzuege + 1 : c.halbzuege;
    let last: [string, string] | undefined;
    for (let i = 0; i < upto && i < sans.length; i++) {
      const m = parseSan(pos, sans[i]) as NormalMove | undefined;
      if (!m) break;
      last = [makeSquare(m.from), makeSquare(m.to)];
      pos.play(m);
    }
    const shapes: DrawShape[] = [];
    if (c.status === 'abweichung') {
      last = undefined; // Stellung VOR deinem Zug: grüne Pfeile = Repertoire, roter Pfeil = gespielt
      for (const e of c.erwartet ?? []) {
        const mm = parseSan(pos, e) as NormalMove | undefined;
        if (mm) shapes.push({ orig: makeSquare(mm.from) as Key, dest: arrowDest(pos, mm), brush: 'green' });
      }
      const m = parseSan(pos, c.gespielt ?? '') as NormalMove | undefined;
      if (m) shapes.push({ orig: makeSquare(m.from) as Key, dest: arrowDest(pos, m), brush: 'red' });
    }
    return { pos, last, shapes };
  }

  function bewText(g: G.GameEntry) {
    return LC.MESSPUNKTE.map((mp) => {
      const ply = LC.messPly(g, mp);
      let kurz = mp === 'rep' ? t('gm.mpRep') : mp === 'z10' ? t('gm.mpZ10') : t('gm.mpLi');
      if (ply > 0 && mp !== 'z10') kurz += ` (${Math.floor((ply + 1) / 2)}.)`;
      const b = LC.bewertung(g, mp);
      if (!b) return { kurz, w: null as string | null, cls: 'leer', lokal: false };
      const w = Math.round(b.w * 100) === 0 ? 0 : b.w;
      return { kurz, w: (w >= 0 ? '+' : '') + LC.fx(w, 2), cls: w >= 0 ? 'plus' : 'minus', lokal: b.lokal };
    });
  }

  const toAnalysis = (g: G.GameEntry) => partieOeffnen(g.id, bis(g));
  function toEditor(g: G.GameEntry) {
    openInEditor(g.farbe, g.moves.split(' ').filter(Boolean).slice(0, bis(g)));
  }

  // Diagramme erst zeichnen, wenn die Karte ins Bild kommt
  let visible = $state(new Set<string>());
  function lazy(node: HTMLElement, id: string) {
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          visible = new Set(visible).add(id);
          io.disconnect();
        }
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(node);
    return { destroy: () => io.disconnect() };
  }
  const PLATTFORM = (g: G.GameEntry) => (g.plattform === 'chesscom' ? 'Chess.com' : 'Lichess');
</script>

<svelte:window onhashchange={hashSprung} />

{#snippet standText()}
      {#if working}
        {run.progress}{run.progress && B.job.kind === 'rate' ? ' · ' : ''}{B.job.kind === 'rate' ? B.job.text : ''}
      {:else if lauf}
        {laufText}
      {/if}
{/snippet}
{#snippet zfFilter()}
      <!-- Leon 19.12.: Zugfolgen-Filter (Move order) im Optionen-Knopf statt daneben -->
      <div class="zf-zeile">
        <input type="search" class="zf" value={zf} placeholder={t('gm.zf')} title={t('gm.zfT')} oninput={(e) => { zfSetzen(e.currentTarget.value, 250); if (zf && !filterbar) showTab('partien'); }} />
        {#if zfCount !== null}<span class="small muted">{t('gm.count', { n: zfCount })}</span>{/if}
      </div>
{/snippet}
{#snippet repFilter()}
        <div class="opt-sp">
          <b class="small">{t('gm.reps', { x: repLabel })}</b>
          {#each [['white', t('ed.white')], ['black', t('ed.black')]] as [c, title]}
            {@const rs = allReps.filter((r) => r.color === c)}
            {#if rs.length}
              <span class="small muted">{title}</span>
              {#each rs as r}
                <label><input type="checkbox" checked={repSel.includes(r.file.path)} onchange={(e) => (repSel = e.currentTarget.checked ? [...repSel, r.file.path] : repSel.filter((p) => p !== r.file.path))} /> {r.file.path.replace(/\.pgn$/i, '')}</label>
              {/each}
            {/if}
          {/each}
          {#if !allReps.length}<span class="small muted">{t('gm.noReps')}</span>{/if}
          <span class="small">
            <a href="#games" onclick={(e) => { e.preventDefault(); repSel = allReps.map((r) => r.file.path); }}>{t('gm.all')}</a> ·
            <a href="#games" onclick={(e) => { e.preventDefault(); repSel = []; }}>{t('gm.none2')}</a>
          </span>
        </div>
{/snippet}
{#snippet partienFilter()}
        <div class="opt-sp">
          <b class="small" title={t('gm.periodT')}>{t('gm.period') + zrShort}</b>
          <div class="zeile" title={t('gm.emptyNoLimit')}>
            {t('gm.from')} <input type="month" aria-label={t('gm.from')} bind:value={zrVon} />
            {t('gm.to')} <input type="month" aria-label={t('gm.to')} bind:value={zrBis} />
          </div>
          <span class="small">{t('gm.quick')}
            <a href="#games" onclick={(e) => { e.preventDefault(); quick(12); }}>{t('gm.m12')}</a> ·
            <a href="#games" onclick={(e) => { e.preventDefault(); quick(6); }}>{t('gm.m6')}</a> ·
            <a href="#games" onclick={(e) => { e.preventDefault(); quick(0); }}>{t('gm.allTime')}</a>
          </span>
          {#if voll}
            <b class="small abst" title={t('gm.ratingT')}>{t('gm.rating') + rtShort}</b>
            <div class="zeile">
              {t('gm.from')} <input type="number" min="0" max="3500" step="50" style="width:80px" aria-label={t('gm.from')} bind:value={rtVon} />
              {t('gm.to')} <input type="number" min="0" max="3500" step="50" style="width:80px" aria-label={t('gm.to')} bind:value={rtBis} />
            </div>
            {#if eigeneElo}
              <span class="small">{t('gm.quick')}
                <a href="#games" onclick={(e) => { e.preventDefault(); rtWahl(eigeneElo - 200, eigeneElo + 200); }}>{t('gm.ratingUm', { r: eigeneElo })}</a> ·
                <a href="#games" onclick={(e) => { e.preventDefault(); rtWahl(eigeneElo, 0); }}>{t('gm.ratingStaerker')}</a> ·
                <a href="#games" onclick={(e) => { e.preventDefault(); rtWahl(0, 0); }}>{t('gm.ratingAlle')}</a>
              </span>
            {/if}
          {/if}
          {#if konten.length > 1 && voll}
            <b class="small abst" title={t('gm.kontenT')}>{t('gm.konten') + kontenShort}</b>
            {#each konten as [k, n] (k)}
              <label><input type="checkbox" checked={ktSel.includes(k)} onchange={(e) => (ktSel = e.currentTarget.checked ? [...ktSel, k] : ktSel.filter((x) => x !== k))} /> {n}</label>
            {/each}
          {/if}
        </div>
{/snippet}
{#snippet filterKnopf()}
  <button class="ik filter-kn" class:an={seitlich} class:wirkt={gefiltert} aria-pressed={seitlich} onclick={filterKlappen} title={t(seitlich ? 'gm.filterZu' : gefiltert ? 'gm.filterAufAn' : 'gm.filterAuf')} aria-label={t('gm.filter')}><Icon name="filter" size={18} /></button>
{/snippet}
<!-- Leon 29.12.: am PC rechts neben jeder Auswertung -->
{#snippet filterLeiste()}
  <aside class="seitlich" aria-label={t('gm.filter')}>
    <div class="kopf-z">
      <button class="primary pruefen gross" onclick={check} disabled={working} title={t('gm.checkT')}><Icon name="check" size={20} stroke={2.4} /> {t('gm.pruefenLang')}</button>
      {@render filterKnopf()}
    </div>
    <div class="stand-z">
      <span class="small muted" title={t('gm.title', { name: user || '–' })}>{@render standText()}</span>
      <Help text={t('gm.help')} />
    </div>
    {#if working}<button class="warn" onclick={abort} title={t('gm.cancelT')}>{t('gm.cancel')}</button>{/if}
    {@render partienFilter()}
    {@render repFilter()}
    {@render zfFilter()}
    {#if gefiltert && !geaendert}<p class="small muted uebrig">{t('gm.uebrig', { n: LC.tsd(list.length), m: LC.tsd(geladen.length) })}</p>{/if}
    {#if geaendert}<div class="opt-fuss"><button class="primary" onclick={uebernehmen} disabled={ungueltig || working} title={t('gm.applyT')}>{t('gm.apply')}</button></div>{/if}
  </aside>
{/snippet}

{#if folder.status === 'none'}
  <KeinOrdner bereich="games" />
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow"><button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button></div>
{:else}
  <Menu label={t('gm.options')} oben bind:open={optOpen}>
    {#if !seitlich}{@render zfFilter()}{/if}
    <div class="opt-raster">
      {#if !seitlich}
        {@render repFilter()}
        {@render partienFilter()}
      {/if}
      {#if voll}
        <div class="opt-sp">
          <b class="small">{t('gm.options')}</b>
          <label><input type="checkbox" bind:checked={run.lc.ohneStockfish} /> {t('gm.optNoSf')}</label>
          <label><input type="checkbox" bind:checked={run.lc.bewertungenNeu} /> {t('gm.optEvalsNew')}</label>
          <label><input type="checkbox" bind:checked={run.lc.offline} /> {t('gm.optOffline')}</label>
          <b class="small abst" title={t('gm.bewEinheitT')}>{t('gm.bewEinheit')}</b>
          <label><input type="radio" name="bew_einheit" value="gewinn" bind:group={run.lc.bewEinheit} onchange={saveLc} /> {t('gm.bewChance')}</label>
          <label><input type="radio" name="bew_einheit" value="cp" bind:group={run.lc.bewEinheit} onchange={saveLc} /> {t('gm.bewCp')}</label>
          <b class="small abst">{t('gm.bewMass')}</b>
          <label><input type="radio" name="bew_mass" value="mittel" bind:group={run.lc.bewMass} onchange={saveLc} /> {t('lb.mean')}</label>
          <label><input type="radio" name="bew_mass" value="median" bind:group={run.lc.bewMass} onchange={saveLc} /> Median</label>
        </div>
      {/if}
    </div>
    <div class="opt-fuss"><button class="primary" onclick={uebernehmen} disabled={ungueltig} title={t('gm.applyT')}>{t('gm.apply')}</button></div>
  </Menu>
  {#if !breit.current}
  <div class="leiste titelzeile">
    <!-- Leon 15.12.: Prüfen ist ein Haken-Knopf, alle Einstellungen hinter dem Zahnrad -->
    <button class="primary ik pruefen" onclick={check} disabled={working} title={t('gm.check') + ': ' + t('gm.checkT')} aria-label={t('gm.check')}><Icon name="check" size={18} stroke={2.4} /></button>
    {#if working}<button class="warn" onclick={abort} title={t('gm.cancelT')}>{t('gm.cancel')}</button>{/if}
    {#if zf && filterbar}<button class="zf-chip small" title={t('gm.zfT')} onclick={() => zfSetzen('')}>{zf} · {t('gm.count', { n: zfCount ?? 0 })} ✕</button>{/if}
    <!-- Stand des letzten Laufs bzw. Fortschritt rechts in derselben Zeile statt eigener Zeilen (Leon 13.12.) -->
    <span class="stand" title={t('gm.title', { name: user || '–' })}>
      {@render standText()}
    </span>
    <Help text={t('gm.help')} />
  </div>
  {/if}
  {#if run.error || B.job.error}
    <div class="log small">
      {#if run.error}<span class="error">{run.error}</span>{/if}
      {#if B.job.error}<span class="error">{B.job.error}</span>{/if}
    </div>
  {/if}

  <div class="bericht">

    <div class="lc-tabs reiterleiste" class:titelzeile={breit.current} class:oben={breit.current} use:passend>
      {#key erlaubt.join()}
      <TabLeiste tabs={tabsSichtbar} aktiv={tab} onwahl={(k) => showTab(k as Tab)} speicher={hat('eroeffnungen') ? 'lc-tabs2' : 'lc-tabs2-' + erlaubt.join('-')} weitere={weitere}>
        {#snippet knopf(k: string, label: string, aktiv: boolean, klick: () => void)}<button class:akt={aktiv} onclick={klick} data-tab={k} title={VOLL[k as Tab]?.()}>{label}</button>{/snippet}
      </TabLeiste>
      {/key}
    </div>
    {#if breit.current && !seitlich && (working || (zf && filterbar))}
      <div class="lauf-zeile">
        {#if working}<button class="warn" onclick={abort} title={t('gm.cancelT')}>{t('gm.cancel')}</button><span class="small muted">{@render standText()}</span>{/if}
        {#if zf && filterbar}<button class="zf-chip small" title={t('gm.zfT')} onclick={() => zfSetzen('')}>{zf} · {t('gm.count', { n: zfCount ?? 0 })} ✕</button>{/if}
      </div>
    {/if}

    <div class="flaeche" class:mit={seitlich}>
    <div class="inhalt" bind:clientWidth={inhaltBreite}>
    {#if breit.current && !seitlich}
      <!-- Leon 29.12.: eingeklappt ist Prüfen nur ein Haken, unter der Kopfleiste ganz rechts neben der Hauptaussage -->
      <div class="eck">
        <button class="primary ik pruefen" onclick={check} disabled={working} title={[t('gm.pruefenLang') + ': ' + t('gm.checkT'), lauf ? laufText : ''].filter(Boolean).join('\n')} aria-label={t('gm.pruefenLang')}><Icon name="check" size={18} stroke={2.4} /></button>
        {#if filterbar}{@render filterKnopf()}{/if}
      </div>
    {/if}
    {#if wartet}
      <p class="muted" role="status">{t('gm.nachspielen', { i: nachStand, n: nachZahl })}</p>
    {:else if tab === 'prog'}
      <div class="lc-pane"><Prognose /></div>
    {:else if tab === 'neu'}
      <div class="lc-pane"><LcRanks /></div>
    {:else if tab === 'stell'}
      <div class="lc-pane"><LcStellungen /></div>
      <div class="lc-pane abschnitt"><LcEroeffnungen ziel={eroeffZiel} onfilter={(f, n) => { showTab('partien'); fColor = f; fOpening = n; }} /></div>
    {:else if tab === 'stats'}
      <div class="lc-pane"><Stats /></div>
    {:else if tab === 'check'}
      <div class="lc-pane"><Check /></div>
    {:else if tab === 'bew'}
      <div class="lc-pane"><LcBewertung /></div>
    {:else if tab === 'fehler'}
      <div class="lc-pane"><LcFehlerKarte /></div>
    {:else if tab === 'ueber'}
      <div class="lc-pane"><LcUeberblick {erlaubt} /></div>
    {:else if tab === 'phasen'}
      <div class="lc-pane"><LcPhasen /></div>
    {:else if tab === 'zeit'}
      <div class="lc-pane"><LcZeit /></div>
      <div class="lc-pane"><LcSpielzeiten /></div>
      <div class="lc-pane"><LcSerien /></div>
    {:else if tab === 'fazit'}
      <div class="lc-pane"><LcFazit /></div>
    {:else if tab === 'verlauf'}
      <div class="lc-pane"><LcVerlauf /></div>
    {:else if tab === 'vol'}
      <div class="lc-pane"><LcVolumen /></div>
      <div class="lc-pane abschnitt">
        <h3 class="abschnitt-t">{t('tr.progress')}</h3>
        {#if fortschritt}<Progress reps={fortschritt.reps} data={fortschritt.data} />{:else}<p class="muted">…</p>{/if}
      </div>
    {:else}
      {#if list.length}
        <div class="leit"><b>{jeStatus.abweichung}</b><span>{t('gz.abw')}</span></div>
        <div class="neben">
          <span><b>{list.length}</b> {t('gz.partien')}</span>
          <span><b>{jeStatus.neuerung}</b> {t('gm.fNov')}</span>
          <span><b>{jeStatus.ende}</b> {t('gm.fEnd')}</span>
        </div>
      {/if}
      <!-- Leon 15.12.: Filter in einer Zeile – Status als Schalter-Chips, Farbe als Symbole, Eröffnung schrumpft mit -->
      <div class="filter pfilter">
        {#if voll}
          {#each [['abweichung', '✗', t('gm.fDev')], ['neuerung', '?', t('gm.fNov')], ['ende', '✓', t('gm.fEnd')], ['nicht_im_rep', '–', t('gm.fNa')]] as [k, z, label]}
            <button class="chip st-{k}" class:an={show[k]} aria-pressed={show[k]} title={label} onclick={() => (show[k] = !show[k])}><b>{z}</b> {label}</button>
          {/each}
          <Help text={t('gm.legend')} />
          <span class="trenn"></span>
        {/if}
        <span class="seg" title={t('gm.color')}>
          <button class:akt={fColor === ''} onclick={() => (fColor = '')}>{t('gm.both')}</button>
          <button class:akt={fColor === 'white'} title={t('ed.white')} onclick={() => (fColor = 'white')}>♔</button>
          <button class:akt={fColor === 'black'} title={t('ed.black')} onclick={() => (fColor = 'black')}>♚</button>
        </span>
        <select bind:value={fOpening} title={t('gm.opening')}>
          <option value="">{t('gm.allOpenings')}</option>
          {#each openingOptions as [n, k]}
            <option value={n}>{n === LC.EROEFFNUNG_UNBEKANNT ? t('gm.other') : n.replace(/ \(übrige\)$/, ' ' + t('gm.rest'))} ({k})</option>
          {/each}
        </select>
        {#if fColor || fOpening}<span class="n">{t('gm.nOfGames', { n: imFilter.length, m: list.length })}</span>{/if}
      </div>

      {#if !list.length}
        <p class="muted">{t(geladen.length ? 'gm.keineImFilter' : 'gm.none')}</p>
      {:else if !voll && !filtered.length}
        <p class="muted">{t('gm.keineAbw')}</p>
      {/if}
      {#each filtered.slice(0, limit) as g (g.id)}
        {@const vm = card(g, run.bericht)}
        {@const c = vm.c}
        {@const st = c?.status ?? 'nicht_im_rep'}
        {@const cnt = counters.get(g.id)}
        {@const hasBild = st !== 'nicht_im_rep' && !!c}
        <div class="partie {st}" data-k={g.id}>
          {#if hasBild}
            <a class="bild" href={partieAdresse(g.id, bis(g))} title={t('gm.anT')} use:lazy={g.id}>
              {#if visible.has(g.id)}
                {@const b = diagram(g, c!)}
                <Board pos={b.pos} orientation={g.farbe} lastMove={b.last} shapes={b.shapes} interactive={false} keyinput={false} coords={false} />
              {/if}
            </a>
          {/if}
          <div class="text">
            <div class="kopf">
              <span class="sym" title={c ? statusName(st) : ''}>{SYM[st]}</span>
              {#if c && zugInfo(c)}<span class="zugnr">{zugInfo(c)}</span>{/if}
              {fmtDate(g.zeit_ms)} · <Paarung farbe={g.farbe} gegner={g.gegner} ergebnis={g.ergebnis} ich={g.meta?.[g.farbe] ?? (g.plattform === 'chesscom' ? ccUser : user)} /> · {g.ergebnis} · {g.tempo}
              {#if g === zusatz}<span class="badge">{t('gm.ausserhalb')}</span>{/if}
              {#if vm.neu}<span class="badge neu">{t('gm.new')}</span>{/if}
              {#if vm.vorher}<span class="badge geaendert">{t('gm.changed', { s: statusName(vm.vorher) })}</span>{/if}
              <span class="pk">
                <button data-rg="an" title={t('gm.anT')} onclick={() => toAnalysis(g)} aria-label={t('gm.anT')}>
                  <Icon name="brett" size={17} />
                </button>
                <button data-rg="ed" title={t('gm.edT')} onclick={() => toEditor(g)} aria-label={t('gm.edT')}>
                  <Icon name="baum" size={17} />
                </button>
                {#if g.link}
                  <a class="li" href={sichereUrl(link(g, c)) || undefined} target="_blank" rel="noopener" title={t('gm.onSite', { p: PLATTFORM(g) })}>
                    {#if g.plattform === 'lichess'}<LichessLogo size={14} />{:else}<Icon name="ext" size={14} />{/if}
                  </a>
                {/if}
              </span>
            </div>
            {#if cnt}
              <div class="wdh" class:oft={cnt.ges >= run.lc.schwelle} title={t(cnt.art === 'neuerung' ? 'gm.cNovT' : cnt.art === 'abweichung' ? 'gm.cDevT' : 'gm.cEndT')}>
                {t(cnt.art === 'neuerung' ? 'gm.cNov' : cnt.art === 'abweichung' ? 'gm.cDev' : 'gm.cEnd')} {cnt.n}×
              </div>
            {/if}
            <div class="oplabel">
              <button class="op" title={t('gm.opT')} onclick={() => filterOpening(g)}>{LC.eroeffnungName(g) === LC.EROEFFNUNG_UNBEKANNT ? t('gm.other') : LC.eroeffnungName(g)}</button>
            </div>
            <div class="detail">
              {#if st === 'abweichung' && c}
                {zz(verlauf(g, c.halbzuege))} → <b>{zugnr(c.halbzuege)} {zz(c.gespielt ?? '')}</b> {t('gm.played')}
                <span class="soll">({t('gm.repIs')}: {zz((c.erwartet ?? []).join(', '))})</span>
              {:else if st === 'neuerung' && c}
                {zz(verlauf(g, c.halbzuege))} → {t('gm.oppPlayed')} <b>{zugnr(c.halbzuege)} {zz(c.gespielt ?? '')}</b>
                <span class="soll">({t('gm.repKnows')}: {zz((c.erwartet ?? []).join(', '))})</span>
              {:else if st === 'ende' && c}
                {t('gm.okDetail', { n: c.halbzuege, h: c.halbzuege >= LC.plyCount(g) ? t('gm.okEnded') : t('gm.okPrep') })}
              {:else}
                {t('gm.naDetail')}
              {/if}
            </div>
            {#if hasBild}
              <div class="bewertungen">
                {#each vm.bew as b, i}
                  {#if i}{' · '}{/if}
                  {#if b.w === null}<span class="leer">{b.kurz}: –</span>
                  {:else}<span title={b.lokal ? t('gm.srcSf') : t('gm.srcLi')}>{b.kurz}: <b class={b.cls}>{b.w}</b>{b.lokal ? '*' : ''}</span>{/if}
                {/each}
              </div>
            {/if}
          </div>
        </div>
      {/each}
      {#if filtered.length > limit}<div class="sentinel" use:beimErreichen={() => (limit += 60)}></div>{/if}
    {/if}
    </div>
    {#if seitlich}{@render filterLeiste()}{/if}
    </div>
  </div>
{/if}

<style>
  .narrow {
    max-width: 560px;
  }
  .leiste {
    position: sticky;
    top: max(var(--ios-kopf, 0px), var(--tb-h));
    z-index: 20;
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
    padding: 8px 0;
    background: var(--bg);
    border-bottom: 1px solid var(--line);
  }
  .leiste .zf {
    width: 170px;
    padding: 4px 8px;
  }
  .leiste .stand {
    margin-left: auto;
    min-width: 0;
    flex: 0 1 auto;
    color: var(--muted);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .zeile {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .warn {
    background: #c62828;
    color: #fff;
    border-color: #c62828;
  }
  .log {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
    padding: 4px 0;
    color: var(--muted);
  }
  .small {
    font-size: 12px;
  }
  .inhalt > .leit {
    margin-top: 16px;
  }
  .bericht {
    /* breiter, damit die Statistik-Tabellen ohne Querscrollen passen */
    max-width: 1400px;
    margin: 0 auto;
  }
  /* Leon 29.12.: PC mit Filterleiste rechts */
  .flaeche.mit {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 232px;
    column-gap: 32px;
    align-items: start;
  }
  .flaeche.mit :global(.bericht-tab th) {
    white-space: normal;
    vertical-align: bottom;
  }
  .inhalt {
    min-width: 0;
  }
  .seitlich {
    position: sticky;
    top: calc(var(--tb-h) + 8px);
    max-height: calc(100vh - var(--tb-h) - 16px);
    overflow-y: auto;
    scrollbar-width: thin;
    box-sizing: border-box;
    margin-top: 16px;
    padding: 0 4px 0 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .seitlich :global(.opt-sp) {
    min-width: 0;
  }
  .seitlich .opt-sp > label,
  .seitlich .opt-sp > span {
    overflow-wrap: anywhere;
  }
  .seitlich .opt-sp > .zeile {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 4px 8px;
  }
  .seitlich .opt-sp > .zeile input {
    width: 100% !important;
  }
  .seitlich .zf-zeile {
    flex-wrap: wrap;
    padding: 0;
    margin: 0;
    border: 0;
  }
  .seitlich .zf {
    width: 100%;
    flex: none;
  }
  .seitlich .opt-fuss {
    bottom: 0;
    margin: 0;
    background: var(--bg);
  }
  .seitlich .opt-fuss button {
    width: 100%;
  }
  .seitlich .gross {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    flex: 1;
    min-height: 48px;
    border-radius: 12px;
    font-size: 16px;
    font-weight: 600;
  }
  /* Reiter ganz oben wie in den anderen Bereichen */
  .lc-tabs.oben {
    margin: -8px 0 0;
    padding-right: 48px; /* ⚙︎ */
    flex-wrap: nowrap;
    gap: 16px;
  }
  :global(html.wco) .lc-tabs.oben {
    padding-right: 0;
  }
  .lc-tabs.oben > :global(*) {
    flex: none;
  }
  :global(.lc-tabs.oben:not([data-eng='0'])) {
    gap: 8px;
  }
  .lc-tabs.oben > :global(button) {
    font-size: 14.5px;
  }
  :global(.lc-tabs.oben[data-eng='2'] > button) {
    font-size: 13px;
  }
  :global(.lc-tabs.oben[data-eng='3']) {
    gap: 4px;
  }
  :global(.lc-tabs.oben[data-eng='3'] > button) {
    font-size: 12.5px;
  }
  /* schwebt rechts: Überschrift, Kacheln oder Kopfzeile des Berichts rücken daneben zusammen */
  .eck {
    float: right;
    display: flex;
    gap: 8px;
    margin: 16px 0 8px 16px;
  }
  .kopf-z {
    display: flex;
    gap: 8px;
    flex: none;
  }
  .eck .ik,
  .kopf-z .ik {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 4px 8px;
  }
  .filter-kn.an {
    background: var(--accent-soft);
  }
  .filter-kn.wirkt {
    color: var(--accent);
    border-color: var(--accent);
  }
  .lauf-zeile {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 8px 0 0;
  }
  .stand-z {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }
  .lc-tabs {
    margin: 8px 0 0;
  }
  .lc-pane {
    padding: 8px 0 16px;
    margin-bottom: 16px;
  }
  .zf-zeile {
    display: flex;
    gap: 8px;
    align-items: center;
    padding-bottom: 8px;
    margin-bottom: 8px;
    border-bottom: 1px solid var(--line);
  }
  .zf-zeile .zf {
    flex: 1;
  }
  .zf-chip {
    border-radius: 12px;
    padding: 2px 10px;
  }
  .opt-raster {
    display: flex;
    gap: 16px;
    align-items: flex-start;
  }
  .opt-sp {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 180px;
  }
  @media (max-width: 700px) {
    .opt-raster {
      flex-direction: column;
    }
  }
  .opt-sp input[type='month'] {
    width: 130px;
    box-sizing: border-box;
  }
  .opt-fuss {
    position: sticky;
    bottom: -8px;
    margin: 8px 0 -8px;
    padding: 8px 0 8px;
    border-top: 1px solid var(--line);
    background: var(--panel);
    text-align: right;
  }
  .lc-tabs {
    gap: clamp(8px, 2.6vw - 21px, 22px);
  }
  /* 14 Reiter in einer Zeile, auch mit einer breiteren Systemschrift */
  @media (min-width: 701px) and (max-width: 1200px) {
    .lc-tabs > :global(button) {
      font-size: 13.5px;
    }
  }
  .opt-sp .abst {
    margin-top: 8px;
  }
  .pruefen {
    padding: 4px 10px;
  }
  .lc-pane.abschnitt {
    border-top: 1px solid var(--line);
    padding-top: 16px;
  }
  .abschnitt-t {
    font-size: 1rem;
    margin: 0 0 8px;
  }
  .filter {
    margin: 4px 0 16px;
    padding: 0 0 8px;
    border-bottom: 1px solid var(--line);
    display: flex;
    align-items: center;
    gap: 8px 8px;
    flex-wrap: wrap;
  }
  .chip {
    font-size: 12.5px;
    padding: 2px 9px;
    border-radius: 12px;
    color: var(--muted);
    white-space: nowrap;
  }
  .chip.an {
    color: var(--text);
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .pfilter select {
    flex: 1 1 140px;
    min-width: 0;
    max-width: 280px;
  }
  .trenn {
    width: 1px;
    align-self: stretch;
    background: var(--line);
  }
  select {
    font: inherit;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--text);
    padding: 3px 6px;
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 6px;
    overflow: hidden;
  }
  .seg button {
    border: 0;
    border-radius: 0;
    padding: 3px 10px;
    background: var(--panel);
  }
  .seg button + button {
    border-left: 1px solid var(--line);
  }
  .seg button.akt {
    background: var(--accent);
    color: var(--accent-text);
  }
  .n {
    color: var(--muted);
    font-size: 0.8rem;
  }
  /* Leon 15.12.: ohne Kachel, Partien durch Linien getrennt; Farbstreifen links zeigt den Status */
  .partie {
    display: flex;
    gap: 16px;
    border-left: 3px solid #bbb;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 45%, transparent); /* Leon 19.12.: nur blass */
    padding: 16px 0 16px 16px;
    transition: box-shadow 0.4s;
  }
  /* Handy: Gegner und Ergebnis über die ganze Breite, darunter ein kleines Brett mit den Infos daneben.
     So passen drei bis vier Partien auf den Bildschirm statt einer. */
  @media (max-width: 700px) {
    .leiste {
      flex-wrap: nowrap;
    }
    .leiste .stand {
      flex: 1 1 0;
    }
    .partie {
      display: grid;
      grid-template-columns: 132px minmax(0, 1fr);
      grid-template-rows: auto auto auto auto 1fr;
      gap: 0 8px;
      padding: 8px 0 8px 8px;
    }
    .partie:not(:has(> .bild)) {
      grid-template-columns: minmax(0, 1fr);
    }
    .partie > .text {
      display: contents;
    }
    .partie .kopf {
      grid-column: 1 / -1;
      margin-bottom: 4px;
    }
    .partie .bild {
      grid-row: 2 / span 4;
      width: 132px;
      height: 132px;
    }
    .partie .wdh {
      margin-top: 0;
    }
    .partie .op {
      text-align: left;
    }
    .partie .pk button,
    .partie .pk a {
      padding: 8px;
      margin: -4px 0;
    }
  }
  .partie:global(.flash) {
    box-shadow: 0 0 0 3px #f0b400;
  }
  .partie.abweichung {
    border-left-color: #c62828;
  }
  .partie.abweichung .sym {
    color: #c62828;
  }
  .partie.neuerung {
    border-left-color: #2e7d32;
  }
  .partie.neuerung .sym {
    color: var(--gut);
  }
  .partie.ende {
    border-left-color: #1565c0;
  }
  .partie.ende .sym {
    color: var(--neu);
  }
  .bild {
    flex: 0 0 340px;
    width: 340px;
    height: 340px;
    border-radius: 4px;
    background: var(--line);
    overflow: hidden;
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  .sym {
    font-weight: bold;
    font-size: 1.1rem;
  }
  .zugnr {
    font-weight: 600;
    margin: 0 4px;
  }
  .badge {
    font-size: 0.85rem;
    font-weight: 600;
    margin-left: 4px;
  }
  .badge.neu {
    color: var(--neu);
  }
  .badge.geaendert {
    color: #6a1b9a;
  }
  .pk {
    float: right;
    display: inline-flex;
    gap: 2px;
    margin-left: 8px;
    align-items: center;
  }
  .pk button,
  .pk a {
    border: 0;
    background: none;
    padding: 2px 3px;
    color: inherit;
    opacity: 0.65;
    line-height: 0;
  }
  .pk button:hover,
  .pk a:hover {
    opacity: 1;
    background: rgba(128, 128, 128, 0.15);
    border-radius: 4px;
  }
  .pk a {
    color: var(--accent);
    opacity: 1;
  }
  .wdh {
    font-size: 0.85rem;
    color: var(--muted);
    margin-top: 4px;
  }
  .wdh.oft {
    color: #c62828;
    font-weight: 600;
  }
  .oplabel {
    margin: 4px 0 2px;
  }
  .op {
    font-size: 0.85rem;
    color: var(--muted);
    border: 0;
    border-bottom: 1px dotted #aaa;
    border-radius: 0;
    background: none;
    padding: 0;
  }
  .op:hover {
    color: var(--accent);
    border-bottom-color: var(--accent);
  }
  .detail {
    font-size: 0.9rem;
    margin-top: 4px;
  }
  .soll {
    color: var(--muted);
  }
  .bewertungen {
    font-size: 0.85rem;
    margin-top: 8px;
    color: var(--muted);
  }
  .bewertungen .plus {
    color: var(--plus);
  }
  .bewertungen .minus {
    color: var(--minus);
  }
  .bewertungen .leer {
    color: #aaa;
  }
  .sentinel {
    height: 40px;
  }
</style>
