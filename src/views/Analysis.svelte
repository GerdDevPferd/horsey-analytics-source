<script lang="ts">
  // Handy: welcher der zwei Tab-Bereiche offen ist (auf dem PC sind immer beide offen, die Klasse wirkt nur ≤700px)
  let bereich = $state<'oben' | 'unten'>(localStorage.getItem('an-bereich') === 'oben' ? 'oben' : 'unten');
  function bereichSetzen(b: 'oben' | 'unten') {
    bereich = b;
    localStorage.setItem('an-bereich', b);
  }
  // Leon 20.12. (Handy): Tippen auf den offenen Tab bzw. die gewählte Zugquelle schließt den oberen Bereich wieder
  const handy = () => matchMedia('(max-width: 700px)').matches;
  function segKlick(e: MouseEvent) {
    const b = (e.target as HTMLElement).closest('button');
    if (handy() && bereich === 'oben' && b?.classList.contains('an')) bereichSetzen('unten');
    else bereichSetzen('oben');
  }

  import { tippt } from '../lib/tippen';
  import { analyseJetzt } from '../lib/plan.svelte';
  import { istAktiv, beiWechsel } from '../lib/ansicht.svelte';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  import NavKachel from '../lib/NavKachel.svelte';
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
  import { sichereUrl } from '../lib/sicher';
  import type { EngineLine } from '../lib/engine';
  import EnginePanel from '../lib/EnginePanel.svelte';
  import ExplorerPanel from '../lib/ExplorerPanel.svelte';
  import EigeneDbPanel from '../lib/EigeneDbPanel.svelte';
  import ReviewPanel from '../lib/ReviewPanel.svelte';
  import { spaltenZeilen } from '../lib/notation';
  import * as RV from '../lib/review';
  import * as RR from '../lib/regelReview';
  import RegelReviewPanel from '../lib/RegelReviewPanel.svelte';
  import Durcharbeiten from '../lib/Durcharbeiten.svelte';
  import { ensureLoaded, run } from '../lib/gamesRun.svelte';
  import { ganzBewertet } from '../lib/phasen';
  import { nachspielen } from '../lib/durcharbeiten';
  import * as PD from '../lib/partieDb';
  import { farbeVon, hatAnmerkungen, partieAus } from '../lib/partieAufnahme';
  import { datenAendern, hinzufuegen, meineNamen, namenMerken } from '../lib/partienAendern';
  import { ucisVon, type Partie as DbPartie } from '../lib/eigeneDbs.svelte';
  import { adresse, url } from '../lib/adressen';
  import { istLinie, linieAdresse, linieAus, type Linie } from '../lib/stellungsLink';
  import { linkWeitergeben } from '../lib/weitergeben';
  import type { GameEntry } from '../lib/games';
  import { standLaden } from '../lib/durcharbeiten';
  import { fazitNachholen } from '../lib/fazitNachholen';
  import * as FZ from '../lib/fazit.svelte';
  import { metaZurPartie } from '../lib/partieMeta';
  import { get, set } from '../lib/db';
  import { t, i18n, zeigeSan, zeigeZuege as zz } from '../lib/i18n.svelte';
  import { ask, promptText } from '../lib/dialog.svelte';
  import { sfArrows, hoverArrow } from '../lib/arrows';
  import * as A from '../lib/analysis';
  import * as D from '../lib/analyseDruck';
  import AnalyseMetaDialog from '../lib/AnalyseMetaDialog.svelte';
  import AnalyseOeffnen from '../lib/AnalyseOeffnen.svelte';
  import AnalyseExport from '../lib/AnalyseExport.svelte';
  import KommentarPanel from '../lib/KommentarPanel.svelte';
  import { ecoVon, eroeffnungsTabelle } from '../lib/eroeffnungsTabelle';
  import Reiter from '../lib/Reiter.svelte';
  import Menu from '../lib/Menu.svelte';
  import StellungAufbauen from '../lib/StellungAufbauen.svelte';
  import { wikiLaden } from '../lib/wiki';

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
  // Trainingsplan: welche eigene Partie gerade analysiert wird (Leon 20.12.: Partien statt Minuten)
  $effect(() => {
    analyseJetzt.partie = tab?.partie ?? '';
  });
  const rvErg = $derived(RV.auswerten(tab.knoten, tab.review));
  const rvUrteil = $derived(new Map(rvErg.zuege.filter((z) => z.urteil).map((z) => [z.id, z.urteil!])));
  const N = $derived(tab.knoten);
  // „Partie durcharbeiten“ (Leon 23.12.): ersetzt Brett, Kurve und Notation, solange es läuft, sonst wären die Lösungen zu sehen
  let durchPartie = $state.raw<GameEntry | null>(null);
  const durch = $derived(durchPartie && tab.partie === durchPartie.id ? durchPartie : null);
  async function durchStarten() {
    const id = tab.partie;
    const d = await ensureLoaded().catch(() => null);
    const g = id ? d?.partien[id] : undefined;
    if (g) {
      // gelöschte Züge jetzt entfernen: Beim Speichern mittendrin änderten sich sonst die Nummern der Züge
      verdichten(tab, A.kompakt(tab.knoten, tab.akt));
      durchPartie = g;
    }
    else meldung = t('dw.fehlt');
  }
  function durchZu() {
    durchPartie = null;
    obenSetzen('engine');
  }
  /** Ein Fazitsatz speichert gleich die ganze Review mit Partiedaten (Leon 23.12.). */
  async function fazitSichern(partie: string, text: string) {
    const tt = tab.partie === partie ? tab : tabs.find((x) => x.partie === partie);
    if (!tt) return;
    await FZ.fazitLaden();
    const c = FZ.imKommentar(tt.knoten[0]!.c, FZ.satzVon(partie)?.text, text);
    if (c) tt.knoten[0]!.c = c;
    else delete tt.knoten[0]!.c;
    await FZ.satzSetzen(partie, text);
    await partieSichern(tt);
  }
  async function partieSichern(tt: A.Tab) {
    await speichernAls(tt.name, await metaFuer(tt), tt);
    if (tt.partie && FZ.satzVon(tt.partie)) await FZ.analyseMerken(tt.partie, tt.id);
  }
  /** gehört fest zu diesem Tab: Der Lauf rechnet weiter, wenn man inzwischen einen anderen öffnet */
  const reviewSetzer = (tt: A.Tab) => (r: RV.ReviewDaten | undefined) => {
    tt.review = r;
    sichern();
  };
  /** Die Review ist fertig gerechnet: gehört sie zu einer Partie mit Fazitsatz, die gespeicherte Fassung nachziehen */
  async function reviewFertig(partie: string) {
    await FZ.fazitLaden();
    if (tab.partie === partie && tab.id && FZ.satzVon(partie)) await partieSichern(tab);
  }
  /** Partiedaten eines Tabs; bei eigenen Partien ergänzt aus der Auswertung */
  async function metaFuer(tt: A.Tab): Promise<A.Meta> {
    if (!tt.partie || (tt.id && Object.keys(tt.meta ?? {}).length)) return tt.meta ?? {};
    const g = (await ensureLoaded().catch(() => null))?.partien[tt.partie];
    return g ? { ...(await metaZurPartie(g, tt.knoten)), ...tt.meta } : (tt.meta ?? {});
  }
  /** Sätze aus älteren gespeicherten Analysen aufnehmen; Analyse und offener Tab kennen danach ihre Partie */
  function gespeicherteNachholen(): Promise<void> {
    const p = speicherKette.then(async () => {
      const funde = await fazitNachholen(saved);
      for (const { a, g } of funde) {
        a.partie = g.id;
        if (!Object.keys(a.meta ?? {}).length) a.meta = await metaZurPartie(g, a.knoten);
        for (const x of tabs) if (x.id === a.id) {
          x.partie = g.id;
          x.meta ??= a.meta;
        }
      }
      if (!funde.length) return;
      await A.storeSaved(saved);
      sichern();
    });
    speicherKette = p.catch((e) => console.log('Fazitsätze nachholen:', e));
    return p.catch(() => {});
  }
  // Bis 23.12. standen die Sätze nur als Kommentar im offenen Tab: einmal übernehmen.
  // Der Ablauf hatte anfangs drei Schritte, wer damals fertig war, steht auf 3.
  async function tabsNachholen() {
    if (await get('fazit-nachgeholt2')) return;
    await FZ.fazitLaden();
    for (const tt of tabs) {
      const c = tt.knoten[0]?.c;
      if (!tt.partie || !c || FZ.fazit.d.saetze[tt.partie] || ((await standLaden(tt.partie))?.schritt ?? 0) < 3) continue;
      await FZ.satzSetzen(tt.partie, c);
      await partieSichern(tt);
    }
    await set('fazit-nachgeholt2', true);
  }
  // ---------------- Eigene Partie (Leon 28.12.): Die gespielten Züge bleiben, wie sie sind; Varianten und Kommentare speichern sich selbst
  $effect(() => {
    if (tab?.partie && !run.data) void ensureLoaded().catch(() => {});
  });
  const eigenePartie = $derived.by(() => {
    void run.version;
    return tab.partie ? run.data?.partien[tab.partie] : undefined;
  });
  /** getrennt, weil die Partie dasselbe Objekt bleibt, wenn im Hintergrund Werte dazukommen */
  const partieBewertet = $derived((void run.version, !!eigenePartie && ganzBewertet(eigenePartie)));
  const partieZuege = $derived(eigenePartie ? eigenePartie.moves : '');
  const partieUcis = $derived(nachspielen(partieZuege).uci);
  const fest = $derived(new Set(partieUcis.length ? PD.partieKnoten(N, partieUcis) : []));
  let partieTimer: ReturnType<typeof setTimeout> | undefined;
  /** geänderte eigene Partien speichern, ohne zu fragen */
  async function partienSichern() {
    clearTimeout(partieTimer);
    for (const tt of tabs) if (tt.partie && tt.geaendert) await partieSichern(tt);
  }
  /** Partie im Analysebrett zeigen: offener Tab, sonst die gespeicherte Fassung, sonst neu */
  async function partieZeigen(g: GameEntry, ply?: number) {
    oeffnenOffen = false;
    const ucis = nachspielen(g.moves).uci;
    const ganz = (x: { partie?: string; knoten: (A.Knoten | null)[] }) => x.partie === g.id && x.knoten[0]?.f === A.START && PD.partieKnoten(x.knoten, ucis).length === ucis.length + 1;
    let i = tabs.findIndex(ganz);
    if (i < 0) {
      const da = saved.filter(ganz).sort((a, b) => b.zeit - a.zeit)[0];
      let neu: A.Tab;
      if (da) neu = A.tabAus(da);
      else {
        const knoten = A.lineKnoten(A.START, ucis);
        const meta = await metaZurPartie(g, knoten);
        const d = g.zeit_ms ? new Date(g.zeit_ms).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE') : '';
        neu = { ...A.newTab(), name: `${meta.white || t('gm.you')} – ${meta.black || t('gm.you')}${d ? ', ' + d : ''}`, knoten, dreh: g.farbe === 'black', partie: g.id, meta };
      }
      i = leererTab() ? ti : tabs.length;
      tabs.splice(i, 1, neu);
    }
    tabWahl(i);
    if (ply !== undefined) waehle(PD.partieKnoten(tabs[i].knoten, ucis)[Math.min(ply, ucis.length)] ?? 0);
    if (matchMedia('(max-width: 700px)').matches) bereichSetzen('unten');
  }
  // ---------------- Selbst hinzugefügte Partien (Leon 28.12.): am Brett eingeben, dann gelten Züge und Partiedaten als Partie
  function vonHand() {
    oeffnenOffen = false;
    const neu: A.Tab = { ...A.newTab(), name: t('ep.neuePartie'), eingabe: true };
    const i = leererTab() ? ti : tabs.length;
    tabs.splice(i, 1, neu);
    tabWahl(i);
    if (matchMedia('(max-width: 700px)').matches) bereichSetzen('unten');
  }
  const aufnehmbar = $derived(!tab.partie && N[0]?.f === A.START && !!N[0].k.length);
  async function alsEigene() {
    const tt = tab;
    const { keys, name } = await meineNamen();
    const farbe = tt.meta?.farbe ?? farbeVon(tt.meta, keys) ?? undefined;
    const d = new Date();
    const heute = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    metaDlg = {
      titel: t('ep.alsEigene'),
      name: tt.eingabe ? '' : tt.name,
      meta: { ...(tt.eingabe ? { date: heute } : {}), ...tt.meta, ...(farbe ? { farbe } : {}) },
      knoten: tt.knoten,
      eigene: { ich: name },
      fertig: async (nm, meta) => {
        const farbe = meta.farbe!;
        const g = partieAus({ knoten: tt.knoten, meta, quelle: tt.quelle }, farbe, 0);
        if (!g) return;
        const r = await hinzufuegen([{ tab: { ...tt, meta, eingabe: true }, farbe }]);
        const ich = farbe === 'white' ? meta.white : meta.black;
        if (ich) await namenMerken([ich]);
        tt.partie = g.id;
        tt.meta = meta;
        tt.name = nm || A.metaName(meta) || tt.name;
        tt.dreh = farbe === 'black';
        delete tt.eingabe;
        // Nur mit eigenen Anmerkungen braucht es neben der Partie auch eine gespeicherte Analyse
        tt.geaendert = !!tt.id || hatAnmerkungen(tt.knoten);
        sichern();
        await partienSichern();
        if (r.doppelt) meldung = t('ep.schonDa');
      },
    };
  }
  /** Partiedaten in der Datenbank ändern; offener Tab und gespeicherte Fassung ziehen mit */
  async function partieDatenSetzen(id: string, meta: A.Meta) {
    if (run.data?.partien[id]?.plattform !== 'eigen') return;
    await datenAendern(id, meta);
    let anders = false;
    for (const a of saved) if (a.partie === id && a.meta !== meta) {
      a.meta = meta;
      a.zeit = Date.now() / 1000;
      anders = true;
      await A.anPgnSchreiben(a, saved);
    }
    if (anders) await A.storeSaved(saved);
    for (const x of tabs) if (x.partie === id) x.meta = meta;
    sichern();
  }
  function partieDaten(g: GameEntry) {
    metaDlg = {
      titel: t('ep.datenT'),
      name: A.metaName(g.meta),
      meta: { ...g.meta, farbe: g.farbe },
      knoten: A.lineKnoten(A.START, nachspielen(g.moves).uci),
      eigene: { ich: '' },
      fertig: (_, meta) => partieDatenSetzen(g.id, meta),
    };
  }
  function fremdZeigen(g: DbPartie) {
    oeffnenOffen = false;
    masterTab(A.START, ucisVon(g[7].split(' ')), 0, `${g[0]} – ${g[1]}${/^\d{4}/.test(g[5]) ? ' ' + g[5].slice(0, 4) : ''}`, false);
  }
  /** Ansicht offen und Tabs übernommen; vorher folgt das Öffnen der Ansicht selbst der Adresse */
  let drin = false;
  /** Geteilte Stellung (Leon 29.12.): eigener Tab, bei demselben Link nicht noch einer */
  function linieZeigen(l: Linie) {
    oeffnenOffen = false;
    const knoten = A.lineKnoten(l.start, l.ucis);
    const gleich = (x: A.Tab) => !x.id && !x.partie && x.knoten.length === knoten.length && x.knoten.every((n, i) => n?.f === knoten[i].f && n.u === knoten[i].u && n.p === knoten[i].p);
    let i = tabs.findIndex(gleich);
    if (i < 0) {
      i = leererTab() ? ti : tabs.length;
      tabs.splice(i, 1, { ...A.newTab(l.start), knoten });
    }
    tabs[i].dreh = l.dreh;
    tabWahl(i);
    waehle(knoten.length - 1);
    if (matchMedia('(max-width: 700px)').matches) bereichSetzen('unten');
  }
  /** #analysis/game-<id>/<Halbzug>, #analysis/line-<Züge>/<Farbe> und #analysis/games */
  async function adresseFolgen() {
    if (!ready || !location.hash.startsWith('#analysis/')) return;
    const a = adresse();
    const ziel = PD.ausAdresse(a);
    history.replaceState(history.state, '', url('#analysis'));
    if (a === '#analysis/partien' || a === '#analysis/datenbanken') {
      teilSetzen(a === '#analysis/partien' ? 'partien' : 'weitere');
      oeffnenOffen = true;
    }
    if (istLinie(a)) {
      const l = linieAus(a);
      if (l) linieZeigen(l);
      else meldung = t('an.linkKaputt');
      return;
    }
    if (!ziel) return;
    const g = (await ensureLoaded().catch(() => null))?.partien[ziel.id];
    if (g) await partieZeigen(g, ziel.ply);
    else meldung = t('ep.fehlt');
  }
  const teilAlt = localStorage.getItem('an-oeffnen-teil');
  let teil = $state<PD.DbTeil>(teilAlt === 'gespeichert' || teilAlt === 'weitere' ? teilAlt : 'partien');
  function teilSetzen(x: PD.DbTeil) {
    teil = x;
    localStorage.setItem('an-oeffnen-teil', x);
  }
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
    if (!sichtAn) return new Map<string, string>();
    const m = sicht.kontrolle ? VS.kontrollFelder(pos) : new Map<string, string>();
    if (sicht.haengend) for (const [sq, b] of VS.figurenBewertung(pos)) m.set(sq, ((m.get(sq) ?? '') + ' fb-' + b).trim());
    return m;
  });
  const sichtKreise = $derived.by((): DrawShape[] => {
    if (!sichtAn) return [];
    const out: DrawShape[] = [];
    if (sicht.angreifer)
      for (const b of VS.beziehungen(pos, lastMove?.[1]))
        out.push({ orig: b.von as Key, dest: b.nach as Key, brush: b.art === 'an' ? 'angr' : 'vert' });
    return out;
  });
  const shapes = $derived.by((): DrawShape[] => {
    if (planVorschau && planAn) return planShapes(planVorschau);
    const basis = hover ? hoverArrow(hover) : engineOn ? sfArrows(lines, pos.turn) : obenTab === 'engine' ? erklPfeile : [];
    return [...sichtKreise, ...basis, ...labelPlakette];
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
    await adresseFolgen();
    drin = true;
    void gespeicherteNachholen().then(tabsNachholen).then(partienSichern);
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
      } else if (d.tabs.length === tabs.length && (d.aktiv !== ti || d.tabs[d.aktiv].akt !== tabs[d.aktiv].akt)) {
        // eine schon offene Analyse wurde von außen gewählt
        tabs[d.aktiv].akt = d.tabs[d.aktiv].akt;
        tabWahl(d.aktiv);
      }
      saved = await A.loadSaved();
      await adresseFolgen();
      drin = true;
      void gespeicherteNachholen();
    },
    () => {
      if (!ready) return;
      clearTimeout(saveT);
      void A.saveTabs(tabs, ti);
      void partienSichern();
      drin = false;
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
    if (tab.partie) {
      clearTimeout(partieTimer);
      partieTimer = setTimeout(partienSichern, 2000);
    }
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
    meldung = '';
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
      if (!n || n.k.length || n.p === undefined || fest.has(id)) continue;
      N[n.p]!.k = N[n.p]!.k.filter((c) => c !== id);
      N[id] = null;
      tab.akt = n.p;
      geaendert();
      return;
    }
  }
  function loeschen() {
    if (!akt) return;
    if (fest.has(akt)) {
      meldung = t('ep.festT');
      return;
    }
    // akt springt auf 0, sobald es den Zug nicht mehr gibt: vorher festhalten
    const id = akt;
    const p = node.p!;
    const st = [id];
    while (st.length) {
      const x = st.pop()!;
      if (!N[x]) continue;
      st.push(...N[x]!.k);
      N[x] = null;
    }
    N[p]!.k = N[p]!.k.filter((c) => c !== id);
    tab.akt = p;
    meldung = '';
    geaendert();
  }
  /** Eigene Partie: Eine Variante kommt nie vor die gespielten Züge */
  const nichtHoeher = () => (fest.size && !fest.has(akt) ? t('ep.hochT') : '');
  function zurHauptlinie() {
    let c = akt;
    let anders = false;
    while (c) {
      const p = N[c]!.p!;
      const k = N[p]!.k;
      const i = k.indexOf(c);
      const nach = PD.vorderster(k, i, fest);
      if (i > nach) {
        k.splice(i, 1);
        k.splice(nach, 0, c);
        anders = true;
      }
      c = p;
    }
    meldung = nichtHoeher();
    if (anders) geaendert();
  }
  function hochstufen() {
    let c = akt;
    while (c) {
      const p = N[c]!.p!;
      const k = N[p]!.k;
      const i = k.indexOf(c);
      if (i > PD.vorderster(k, i, fest)) {
        k.splice(i, 1);
        k.splice(i - 1, 0, c);
        meldung = '';
        geaendert();
        return;
      }
      c = p;
    }
    meldung = nichtHoeher();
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
    if (tt.geaendert && tt.partie) await partieSichern(tt);
    else if (tt.geaendert && zuege && !(await ask(t('an.closeAsk')))) return;
    i = tabs.indexOf(tt);
    if (i < 0) return;
    tabs.splice(i, 1);
    if (!tabs.length) tabs.push(A.newTab());
    if (i < ti) ti--;
    if (ti >= tabs.length) ti = tabs.length - 1;
    sichern();
  }

  // ---------------- Speichern / Öffnen / Partiedaten (Leon 14.12.: Öffnen-Fenster statt Kachel, Metadaten)
  let metaDlg = $state.raw<{ titel: string; name: string; meta: A.Meta; knoten?: (A.Knoten | null)[]; eigene?: { ich: string }; fertig: (name: string, meta: A.Meta) => void } | null>(null);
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
    const tt = tab;
    const meta = await metaFuer(tt);
    if (tt.id || tt.partie) return speichernAls(tt.name, meta, tt);
    metaDlg = {
      titel: t('am.speichernT'),
      name: tt.name,
      meta,
      knoten: tt.knoten,
      fertig: (nm, meta) => speichernAls(nm, meta, tt),
    };
  }
  /** gelöschte Züge aus dem Tab entfernen; Bewertungen der Review und Erklärungen des Rule-Bots ziehen mit um */
  function verdichten(tt: A.Tab, k: ReturnType<typeof A.kompakt>) {
    const um = <T,>(x: Record<number, T> = {}) => Object.fromEntries(Object.entries(x).flatMap(([i, v]) => (k.map[+i] !== undefined ? [[k.map[+i], v]] : []))) as Record<number, T>;
    if (tt.regel) tt.regel = { ...tt.regel, z: um(tt.regel.z) };
    if (tt.review) {
      tt.review = { sek: tt.review.sek, cp: um(tt.review.cp), best: um(tt.review.best), zweit: um(tt.review.zweit) };
    }
    tt.knoten = k.knoten;
    tt.akt = k.akt;
    tt.neu = (tt.neu ?? []).flatMap((i) => k.map[i] ?? []);
  }
  // nacheinander: Zwei Speichervorgänge zugleich legten sonst zwei Analysen an
  let speicherKette: Promise<unknown> = Promise.resolve();
  function speichernAls(nm: string, meta: A.Meta, tt: A.Tab): Promise<void> {
    const p = speicherKette.then(() => speichernJetzt(nm, meta, tt));
    speicherKette = p.catch(() => {});
    return p;
  }
  async function speichernJetzt(nm: string, meta: A.Meta, tt: A.Tab) {
    if (!meta.eco && !meta.opening) {
      const e = await ecoVon(A.hauptEpds(tt.knoten));
      if (e) meta = { ...meta, eco: e.eco, opening: e.name };
    }
    const k = A.kompakt(tt.knoten, tt.knoten[tt.akt] ? tt.akt : 0);
    if (k.knoten.length < 1) return;
    let a = tt.id ? saved.find((x) => x.id === tt.id) : undefined;
    if (!a) {
      a = { id: crypto.randomUUID().replace(/-/g, '').slice(0, 10), name: '', knoten: [], akt: 0, dreh: false, zeit: 0 };
      saved.push(a);
    }
    const datum = new Date();
    a.name = nm.trim().slice(0, 120) || A.tabName(tt, '') || `${datum.toLocaleDateString('de-DE')} ${datum.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
    a.knoten = k.knoten;
    a.akt = k.akt;
    a.dreh = tt.dreh;
    if (tt.partie) a.partie = tt.partie;
    a.zeit = Date.now() / 1000;
    if (Object.keys(meta).length) a.meta = meta;
    else delete a.meta;
    // Tab sofort umstellen: Was während des Schreibens dazukommt, gilt als neue Änderung
    verdichten(tt, k);
    if (tt.review) a.review = $state.snapshot(tt.review);
    else delete a.review;
    if (tt.regel) a.regel = $state.snapshot(tt.regel);
    else delete a.regel;
    tt.id = a.id;
    tt.name = a.name;
    tt.meta = a.meta;
    tt.geaendert = false;
    await A.anPgnSchreiben(a, saved);
    try {
      await A.storeSaved(saved);
    } catch (e) {
      tt.geaendert = true; // nicht gespeichert: Der Tab zeigt es weiter an, die Meldung kommt von db.ts
      throw e;
    }
    // gleich, nicht erst nach der Tipp-Pause: Nach einem Neuladen wüsste der Tab sonst nichts von seiner Analyse
    clearTimeout(saveT);
    await A.saveTabs(tabs, ti);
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
        a.zeit = Date.now() / 1000; // sonst gälte in einem anderen Fenster oder Gerät die alte Fassung als gleich neu
        for (const x of tabs) if (x.id === a.id) {
          x.name = a.name;
          x.meta = a.meta;
        }
        await A.anPgnSchreiben(a, saved);
        await A.storeSaved(saved);
        saved = [...saved];
        sichern();
        if (a.partie && a.meta) await partieDatenSetzen(a.partie, a.meta);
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
        if (tab.partie) void partieDatenSetzen(tab.partie, meta);
      },
    };
  }
  async function loeschenGespeichert(a: A.Saved) {
    if (!(await ask(t('an.delAsk')))) return;
    await A.anPgnLoeschen(a);
    saved = saved.filter((x) => x.id !== a.id);
    await A.geloeschtMerken(a.id);
    await A.storeSaved(saved);
    for (const x of tabs) if (x.id === a.id) {
      x.id = '';
      // eine eigene Partie bleibt in der Datenbank und würde sich sonst gleich wieder speichern
      x.geaendert = !x.partie;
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
    tabs.push(A.tabAus(a));
    tabWahl(tabs.length - 1);
  }
  // ---------------- Export (PGN) und PDF
  const pgnFuerExport = (mitKom: boolean, mitRegel: boolean) => A.anPgn({ name: A.tabName(tab, t('an.start')), knoten: N, meta: tab.meta }, mitKom, mitRegel ? RR.regelTexte(tab.regel, i18n.lang) : undefined);
  const exportName = $derived((A.tabName(tab, 'Analyse').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 80) || 'Analyse') + '.pgn');
  function pdfErstellen(o: D.DruckOptionen, heftTitel: string) {
    exportArt = null;
    if (heftAuswahl) {
      const liste = heftAuswahl;
      heftAuswahl = null;
      D.drucken(D.heftHtml(liste.map((a) => ({ name: a.name, knoten: a.knoten, akt: a.akt, meta: a.meta, review: a.review, regel: RR.regelTexte(a.regel, i18n.lang) })), heftTitel, o, D.druckTexte()));
      return;
    }
    D.drucken(D.druckHtml({ name: tab.name || A.tabName(tab, t('an.start')), knoten: N, akt, meta: tab.meta, review: tab.review, regel: RR.regelTexte(tab.regel, i18n.lang) }, o, D.druckTexte()));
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
  const leererTab = () => !tab.id && tab.knoten.filter(Boolean).length === 1 && tab.knoten[0]!.f === A.START && !tab.knoten[0]!.c;
  function pgnImport(text: string) {
    const neu = A.pgnZuTabs(text);
    if (!neu.length) {
      meldung = t('an.pgnNichts');
      return false;
    }
    // ein leerer Start-Tab wird ersetzt statt stehen zu bleiben
    const leer = leererTab();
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
    if (!ready || durch || tippt(e.target)) return;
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
  const status = $derived(tab.partie && !tab.geaendert ? '· ' + t('ep.status') : tab.id ? (tab.geaendert ? '· ' + t('an.unsaved') : '· ' + t('an.saved') + ' ✓') : '');
  /** rechte Spalte nur so hoch wie das Fenster ab ihrer Oberkante; die Datenbank darin scrollt selbst */
  // Leon 15.12.: rechts Tabs wie im Editor – Züge (Datenbank/eigene Partien/Maia) · Stockfish mit Game Review ·
  // Pläne/Sichtbare Bewertung; unten Züge (PGN) · Erklärung · Kommentar. Werkzeuge je Anwendungsprofil wie bisher.
  type Wz = 'kommentar' | 'review' | 'maia' | 'plan' | 'sicht';
  const WZ_PROFIL: Record<Wz, Profil[]> = { kommentar: ['vorbereiten'], review: ['vorbereiten'], maia: ['lernen', 'vorbereiten'], plan: ['eroeffnungen'], sicht: ['lernen'] };
  const darf = (k: Wz) => hat(...WZ_PROFIL[k]);
  type Oben = 'zuege' | 'engine' | 'plan';
  type Unten = 'moves' | 'wiki' | 'kom';
  let obenWahl = $state<Oben>(((v) => (['zuege', 'engine', 'plan'].includes(v) ? (v as Oben) : 'zuege'))(localStorage.getItem('an-oben') ?? ''));
  let zugQuelle = $state<'l' | 'm' | 'maia' | 'muster' | 'edb'>(((v) => (v === 'm' || v === 'maia' || v === 'muster' || v === 'edb' ? v : 'l'))(localStorage.getItem('an-zq') ?? ''));
  let planArtWahl = $state<'plan' | 'sicht'>(localStorage.getItem('an-pa') === 'sicht' ? 'sicht' : 'plan');
  let untenWahl = $state<Unten>(((v) => (['moves', 'wiki', 'kom'].includes(v) ? (v as Unten) : 'moves'))(localStorage.getItem('an-unten') ?? ''));
  const planArten = $derived((['plan', 'sicht'] as const).filter((k) => darf(k)));
  const planArt = $derived(planArten.includes(planArtWahl) ? planArtWahl : planArten[0]);
  const obenTabs = $derived<[string, string][]>([
    ['zuege', t('ed.tZuege')],
    ['engine', t('an.engine')],
    ...(planArten.length ? [['plan', planArten.length > 1 || planArt === 'plan' ? t('ed.tPlan') : t('vs.titel')] as [string, string]] : []),
  ]);
  const obenTab = $derived(obenTabs.some(([k]) => k === obenWahl) ? obenWahl : 'zuege');
  const quelle = $derived(zugQuelle === 'maia' && !darf('maia') ? 'l' : zugQuelle);
  const untenTabs = $derived<[string, string, string?][]>([
    ['moves', t('ed.wikiPgn')],
    ['wiki', t('ed.wiki'), t('ed.wikiT')],
    ...(darf('kommentar') ? [['kom', t('ak.titel'), t('ak.titelT')] as [string, string, string]] : []),
  ]);
  const untenTab = $derived(untenTabs.some(([k]) => k === untenWahl) ? untenWahl : 'moves');
  const planAn = $derived(obenTab === 'plan' && planArt === 'plan');
  const sichtAn = $derived(obenTab === 'plan' && planArt === 'sicht');
  function obenSetzen(k: string) {
    obenWahl = k as Oben;
    localStorage.setItem('an-oben', k);
  }
  function untenSetzen(k: string) {
    untenWahl = k as Unten;
    localStorage.setItem('an-unten', k);
  }
  function quelleSetzen(q: 'l' | 'm' | 'maia' | 'muster' | 'edb') {
    zugQuelle = q;
    localStorage.setItem('an-zq', q);
  }
  function planArtSetzen(a: 'plan' | 'sicht') {
    planArtWahl = a;
    if (a === 'sicht') planVorschau = null;
    localStorage.setItem('an-pa', a);
  }
  let optOffen = $state(false);
  let aufbauOffen = $state(false);
  function stellungUebernehmen(fen: string) {
    aufbauOffen = false;
    pgnImport(fen);
  }
  async function fenKopieren() {
    try {
      await navigator.clipboard.writeText(node.f);
      meldung = t('an.fenKopiert');
    } catch {
      meldung = node.f;
    }
  }

  async function linkTeilen() {
    const h = linieAdresse({ start: N[0]!.f, ucis: linienZuege, dreh: tab.dreh });
    if (!h) return;
    const link = location.origin + location.pathname + h;
    const r = await linkWeitergeben(link);
    meldung = r === 'kopiert' ? t('an.linkKopiert') : r === 'fehler' ? link : '';
  }

  // ---- Game Review: Labels (Buch, Bester, … Patzer) auf dem Brett und in der Zugliste (Leon 15.12.)
  let buchTab = $state<Record<string, string> | null>(null);
  $effect(() => {
    if (tab.review && !buchTab) eroeffnungsTabelle().then((x) => (buchTab = x)).catch(() => {});
  });
  const plabels = $derived(RV.partieLabels(N, rvErg, buchTab));
  const labels = $derived(plabels.alle);
  const listenLabel = (id: number): RV.Label | undefined => (zeigEv ? plabels.liste.get(id) : undefined);
  // Knöpfe wie im Editor (Leon 25.12.): Bewertung, Kommentare und Erklärungen des Rule-Bots ein- und ausblenden
  const merkWahl = (k: string) => localStorage.getItem(k) !== '0';
  let zeigEv = $state(merkWahl('an-ev'));
  let zeigKom = $state(merkWahl('an-kom'));
  let zeigRegel = $state(merkWahl('an-regel'));
  $effect(() => {
    for (const [k, v] of [['an-ev', zeigEv], ['an-kom', zeigKom], ['an-regel', zeigRegel]] as const) localStorage.setItem(k, v ? '1' : '0');
  });
  const hatRegel = $derived(Object.keys(tab.regel?.z ?? {}).length > 0);
  let regelPanel = $state<{ starten: () => void } | null>(null);
  /** ohne Erklärungen startet der Knopf die Prüfung, sonst blendet er sie ein und aus */
  function regelKnopf() {
    if (hatRegel) return void (zeigRegel = !zeigRegel);
    zeigRegel = true;
    regelPanel?.starten();
  }
  // Zugliste in Spalten wie auf Lichess (Leon 21.12.): Hauptlinie Zeile für Zeile, Kommentare und Varianten dazwischen
  const spalten = $derived(
    spaltenZeilen(0, {
      kids: (i) => N[i]?.k ?? [],
      weissAmZug: (i) => N[i]!.f.split(' ')[1] === 'w',
      nummer: (i) => Number(N[i]!.f.split(' ')[5]) || 1,
      kom: (i) => (zeigKom && N[i]?.c) || (zeigRegel && tab.regel?.z[i] ? ' ' : ''),
    }),
  );
  // eigene Seite = Brett unten
  const kurvenPunkte = $derived(RV.kurvenPunkte(rvErg, plabels, orientation === 'white'));
  // Leon 21.12.: Nebenvarianten einklappbar (die Variante mit dem aktuellen Zug bleibt offen)
  let zuVar = $state(new Set<number>());
  const aktPfad = $derived.by(() => {
    const out = new Set<number>();
    for (let id: number | undefined = akt; id !== undefined && N[id]; id = N[id]!.p) out.add(id);
    return out;
  });
  const varOffen = (v: number) => !zuVar.has(v) || aktPfad.has(v);
  const varKlappen = (v: number) => {
    const n = new Set(zuVar);
    if (n.has(v)) n.delete(v);
    else {
      n.add(v);
      // steht der aktuelle Zug in dieser Variante, springt er an ihren Anfang zurück, sonst bliebe sie offen
      if (aktPfad.has(v) && N[v]!.p !== undefined) waehle(N[v]!.p!);
    }
    zuVar = n;
  };
  const alleVarianten = () => {
    const out: number[] = [];
    const geh = (id: number) => {
      const k = N[id]?.k ?? [];
      k.slice(1).forEach((v) => out.push(v));
      k.forEach(geh);
    };
    geh(0);
    return out;
  };
  const alleKlappen = () => (zuVar = zuVar.size ? new Set() : new Set(alleVarianten()));
  let spaltenAn = $state(localStorage.getItem('an-spalten') !== '0');
  const spaltenSetzen = (v: boolean) => {
    spaltenAn = v;
    localStorage.setItem('an-spalten', v ? '1' : '0');
  };
  // Klartext zum aktuellen Zug + Pfeile (besserer Zug grün, starke Antwort rot) – Leon 20.12.
  const rvErkl = $derived(tab.review ? RV.erklaeren(N, rvErg, tab.review, akt, labels.get(akt), i18n.lang === 'en') : null);
  const erklPfeile = $derived.by((): DrawShape[] => (rvErkl ? rvErkl.pfeile.map(([o, d, b]) => ({ orig: o as Key, dest: d as Key, brush: b })) : []));
  const labelPlakette = $derived.by((): DrawShape[] => {
    const l = labels.get(akt);
    if (!l || !node.u) return [];
    return [{ orig: node.u.slice(2, 4) as Key, customSvg: { html: RV.plakette(l) } }];
  });

  // ---- Erklärung (Wikibooks) auch in der Analyse, wenn die Partie in der Grundstellung beginnt
  let wikiHtml = $state('');
  const wikiSans = $derived.by(() => {
    if (N[0]!.f !== A.START) return null;
    const out: string[] = [];
    for (let id = akt; id && N[id]?.p !== undefined; id = N[id]!.p!) out.unshift(N[id]!.s ?? '');
    return out;
  });
  $effect(() => {
    const s = wikiSans;
    if (untenTab !== 'wiki' || !s) {
      if (!s) wikiHtml = '';
      return;
    }
    let weg = false;
    const tm = setTimeout(async () => {
      const h = await wikiLaden(s);
      if (!weg) wikiHtml = h ?? '';
    }, 250);
    return () => {
      weg = true;
      clearTimeout(tm);
    };
  });
  /** Für die Notation: Beim Löschen rechnet Svelte einen Zug noch einmal, bevor er aus der Anzeige verschwindet. Ohne
   *  Ersatz bräche das Zeichnen dort ab, und der gelöschte Zug bliebe markiert stehen (Leon 29.12.). */
  const WEG: A.Knoten = { f: A.START, k: [] };
  const knoten = (id: number): A.Knoten => N[id] ?? WEG;
  const linienZuege = $derived(A.wegIds(N, akt).map((x) => N[x]!.u!));
</script>

<svelte:window onkeydown={onKey} onhashchange={() => drin && adresseFolgen()} />

{#snippet zug(id: number, mitNr: boolean)}
  {@const n = knoten(id)}
  {@const p = knoten(n.p ?? 0)}
  {@const w = p.f.split(' ')[1] === 'w'}
  {@const l = listenLabel(id)}
  <button class="z" class:akt={id === akt} style:color={l && l !== 'buch' && id !== akt ? RV.LABEL_FARBE[l] : null} onclick={() => waehle(id)}>{#if mitNr || w}<span class="nr">{zugNr(p.f, w)}</span>{/if}{zeigeSan(n.s ?? '')}{@render glyphe(l)}{#if n.d}<span class="dia-m" title={t('ak.dia')}>▦</span>{/if}</button>{@render bewertung(id)}{' '}{@render texte(id)}
{/snippet}

{#snippet bewertung(id: number)}{#if zeigEv && tab.review?.cp[id] !== undefined}<span class="ev">{RV.evText(tab.review.cp[id])}</span>{/if}{/snippet}

{#snippet texte(id: number)}
  {@const r = zeigRegel ? tab.regel?.z[id] : undefined}
  {#if zeigKom && knoten(id).c}<span class="kom">{knoten(id).c}</span>{' '}{/if}
  {#if r}<span class="rb {r.art}"><Icon name="robot" size={13} />{RR.notizText(r, i18n.lang)}</span>{' '}{/if}
{/snippet}

{#snippet glyphe(l: RV.Label | undefined)}{#if l === 'buch'}<span class="gl buch" title={t('rv.l.buch')}><Icon name="buch" size={11} stroke={2.2} /></span>{:else if l}<span class="gl" title={t(('rv.l.' + l) as never)}>{RV.LABEL_ZEICHEN[l]}</span>{/if}{/snippet}

{#snippet zelle(id: number | null)}
  {#if id === null}<span class="nt-z leer">…</span>{:else}
    {@const n = knoten(id)}
    {@const l = listenLabel(id)}
    <button class="nt-z" class:akt={id === akt} style:color={l && l !== 'buch' && id !== akt ? RV.LABEL_FARBE[l] : null} onclick={() => waehle(id)}>{zeigeSan(n.s ?? '')}{@render glyphe(l)}{#if n.d}<span class="dia-m" title={t('ak.dia')}>▦</span>{/if}{@render bewertung(id)}</button>
  {/if}
{/snippet}

{#snippet variante(v: number)}
  {@const offen = varOffen(v)}
  <span class="var" class:zu={!offen}><button type="button" class="vk" title={offen ? t('an.varZu') : t('an.varAuf')} aria-label={offen ? t('an.varZu') : t('an.varAuf')} onclick={() => varKlappen(v)}>{offen ? '−' : '+'}</button>{@render zug(v, true)}{#if offen}{@render linie(v, false)}{:else}<button type="button" class="vmehr" onclick={() => varKlappen(v)}>…</button>{/if}</span>
{/snippet}

{#snippet linie(id: number, erste: boolean)}
  {@const k = knoten(id).k}
  {#if k.length}
    {@render zug(k[0], erste)}
    {#each k.slice(1) as v (v)}
      {@render variante(v)}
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

  {#if durch}
    {#key durch.id}
      <Durcharbeiten g={durch} knoten={tab.knoten} review={tab.review} onreview={(r) => { tab.review = r; sichern(); }} onfazit={fazitSichern} onbewertet={() => reviewFertig(durch.id)} onzu={durchZu} />
    {/key}
  {:else}
  <div class="ed">
    <div class="mitte">
      <Board {pos} {orientation} {lastMove} {shapes} {felder} blass={!!planVorschau && planAn} onmove={onBoardMove} inputZiel={steuerEl} gross zeichnung={zeichnung} onzeichnung={zeichnen} />
      <NavKachel bind:eingabe={steuerEl} {anfang} {zurueck} {vor} {ende} {drehen} {lichess} menue={[{ icon: 'undo', text: t('nk.undo'), taste: 'rueckgaengig', titel: t('an.undo'), tun: rueckgaengig }]} pfad={zz(A.wegText(N, akt) || t('an.start'))} zuege={linienZuege} start={N[0]?.f} {meldung} />
    </div>

    <div class="rechts">
      <!-- Knopfleiste rechts (Leon 15.12.) -->
      <div class="leiste">
        <span class="muted small">{status}</span>
        <span class="knoepfe">
          <button class="ikon primary" title={t('an.save')} aria-label={t('an.save')} onclick={speichern}><Icon name="save" /></button>
          <button class="ikon" title={t('ao.oeffnenT')} aria-label={t('ao.oeffnen')} onclick={() => (oeffnenOffen = true)}><Icon name="open" /></button>
          <!-- Leon 22.12.: Selteneres mit Namen im Menü statt als weitere Symbole -->
          <Menu label={t('nav.analysis')} oben bind:open={optOffen}>
            <button class="m-b" title={t('am.aendernKopfT')} onclick={() => { optOffen = false; aendernAktuell(); }}><Icon name="edit" size={15} /> {t('an.kopfdaten')}</button>
            {#if eigenePartie && sichereUrl(eigenePartie.link)}<a class="m-b" href={sichereUrl(eigenePartie.link)} target="_blank" rel="noopener" onclick={() => (optOffen = false)}><Icon name="ext" size={15} /> {t('ep.original', { p: eigenePartie.plattform === 'chesscom' ? 'Chess.com' : 'Lichess' })}</a>{/if}
            {#if aufnehmbar}<button class="m-b" title={t('ep.alsEigeneT')} onclick={() => { optOffen = false; void alsEigene(); }}><Icon name="save" size={15} /> {t('ep.alsEigene')}</button>{/if}
            <button class="m-b" title={t('sa.titelT')} onclick={() => { optOffen = false; aufbauOffen = true; }}><Icon name="aufbau" size={15} /> {t('sa.titel')}</button>
            <button class="m-b" title={t('an.pgnFenT')} onclick={() => { optOffen = false; pgnOffen = !pgnOffen; }}><Icon name="import" size={15} /> {t('an.importKurz')}</button>
            <button class="m-b" title={t('ax.exportT')} onclick={() => { optOffen = false; exportArt = 'pgn'; }}><Icon name="export" size={15} /> {t('an.expPgn')}</button>
            <button class="m-b" title={t('an.linkT')} onclick={() => { optOffen = false; void linkTeilen(); }}><Icon name="teilen" size={15} /> {t('an.link')}</button>
            <button class="m-b" onclick={() => { optOffen = false; fenKopieren(); }}><Icon name="copy" size={15} /> {t('an.fenKopieren')}</button>
            <button class="m-b" title={t('ax.pdfT')} onclick={() => { optOffen = false; exportArt = 'pdf'; }}><Icon name="printer" size={15} /> {t('an.expPdf')}</button>
          </Menu>
        </span>
      </div>
      {#if tab.eingabe}
        <div class="vonhand">
          <span>{t('ep.eingabe')}</span>
          <button class="primary" disabled={!aufnehmbar} onclick={alsEigene}>{t('ep.fertig')}</button>
        </div>
      {/if}
      {#if ready}
        <section class="oben" class:zu={bereich !== 'oben'}>
          <Reiter tabs={obenTabs} aktiv={obenTab} onwahl={(k) => { if (handy() && bereich === 'oben' && k === obenTab) return bereichSetzen('unten'); obenSetzen(k); bereichSetzen('oben'); }}>
            {#snippet rechts()}
              {#if obenTab === 'zuege'}
                <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<span class="seg-ik txt" onclickcapture={segKlick}>
                  <button class:an={quelle === 'l'} onclick={() => quelleSetzen('l')}>{t('ed.qDb')}</button>
                  <button class:an={quelle === 'm'} onclick={() => quelleSetzen('m')}>{t('ex.meine')}</button>
                  {#if darf('maia')}<button class:an={quelle === 'maia'} onclick={() => quelleSetzen('maia')}>Maia</button>{/if}
                  <button class:an={quelle === 'muster'} title={t('ex.musterT')} onclick={() => quelleSetzen('muster')}>{t('ex.musterKurz')}</button>
                  <button class:an={quelle === 'edb'} title={t('edb.titelT')} onclick={() => quelleSetzen('edb')}>{t('edb.kurz')}</button>
                </span>
              {:else if obenTab === 'plan' && planArten.length > 1}
                <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<span class="seg-ik txt" onclickcapture={segKlick}>
                  <button class:an={planArt === 'plan'} onclick={() => planArtSetzen('plan')}>{t('ed.plaene')}</button>
                  <button class:an={planArt === 'sicht'} onclick={() => planArtSetzen('sicht')}>{t('vs.titel')}</button>
                </span>
              {/if}
            {/snippet}
          </Reiter>
          <div class="tab-inhalt">
            <!-- Stockfish bleibt geladen (Pfeile, Bewertungsbalken), Game Review darunter (nur Analyse) -->
            <div hidden={obenTab !== 'engine'}>
              <EnginePanel {pos} bind:on={engineOn} bind:lines bind:limit onplay={playMove} />
              {#if darf('review')}
                <ReviewPanel {N} {akt} review={tab.review} erg={rvErg} punkte={kurvenPunkte} onwaehle={waehle} partieId={tab.partie} ondurch={tab.partie ? durchStarten : undefined} onfazit={fazitSichern} onbewertet={reviewFertig} fertig={partieBewertet ? () => PD.reviewAus(eigenePartie!, N) : undefined} onaendern={reviewSetzer(tab)} />
                <RegelReviewPanel bind:this={regelPanel} {tab} {akt} onaendern={sichern} />
              {/if}
            </div>
            {#if obenTab === 'zuege'}
              {#if quelle === 'maia'}
                <MaiaPanel {pos} onplay={playMove} onhover={(u) => (hover = u)} />
              {:else if quelle === 'edb'}
                <EigeneDbPanel {pos} ls="an" onplay={playMove} onhover={(u) => (hover = u)} onpartie={masterTab} />
              {:else}
                <ExplorerPanel {pos} ls="an" farbe={orientation} quelleFest={quelle} onplay={playMove} onhover={(u) => (hover = u)} onmaster={masterTab} />
              {/if}
            {:else if obenTab === 'plan'}
              {#if planArt === 'plan'}
                <PlanPanel {pos} eingebettet onvorschau={(v) => (planVorschau = v)} onoeffne={(st, z, bis, name, dreh) => masterTab(st || A.START, z, bis, name, dreh)} />
              {:else}
                <SichtPanel bind:sicht />
              {/if}
            {/if}
          </div>
        </section>
      {/if}

      <section class="unten" class:zu={bereich !== 'unten'}>
        <Reiter klein tabs={untenTabs} aktiv={untenTab} onwahl={(k) => { untenSetzen(k); bereichSetzen('unten'); }}>
          {#snippet rechts()}
            {#if untenTab === 'moves'}
              <button class="ik" class:an={zeigEv} title={t('ed.showEval') + ': ' + t('an.showEvalT')} aria-label={t('ed.showEval')} onclick={() => (zeigEv = !zeigEv)}><Icon name="gauge" size={16} /></button>
              <button class="ik" class:an={zeigKom} title={t('ed.showComments') + ': ' + t('an.showCommentsT')} aria-label={t('ed.showComments')} onclick={() => (zeigKom = !zeigKom)}><Icon name="message" size={16} /></button>
              {#if hatRegel || darf('review')}<button class="ik" class:an={hatRegel && zeigRegel} title={t('rr.zeig') + ': ' + t(hatRegel ? 'rr.zeigT' : 'rr.zeigLeer')} aria-label={t('rr.zeig')} disabled={!hatRegel && !N[0]!.k.length} onclick={regelKnopf}><Icon name="robot" size={16} /></button>{/if}
            {/if}
            <button class="ik" class:an={zuVar.size > 0} onclick={alleKlappen} title={t('an.alleVarT')} aria-label={t('an.alleVarT')}><Icon name={zuVar.size ? 'unfold' : 'fold'} size={16} /></button>
            <button class="ik" class:an={spaltenAn} onclick={() => spaltenSetzen(!spaltenAn)} title={t('an.spaltenT')} aria-label={t('an.spaltenT')}><Icon name="table" size={16} /></button>
            <button class="ik" onclick={hochstufen} title={t('an.up') + ': ' + t('an.upT')} aria-label={t('an.up')}><Icon name="up" size={16} /></button>
            <button class="ik" onclick={zurHauptlinie} title={t('an.main') + ': ' + t('an.mainT')} aria-label={t('an.main')}><Icon name="main" size={16} /></button>
            <button class="ik" onclick={loeschen} title={t('an.delMove') + ': ' + t('an.delMoveT')} aria-label={t('an.delMove')} disabled={fest.has(akt)}><Icon name="del" size={16} /></button>
          {/snippet}
        </Reiter>
        {#if untenTab === 'moves'}
          <div class="baum">
            {#if !N[0]!.k.length}<span class="muted small">{N[0]!.f === A.START ? t('an.start') : 'FEN: ' + N[0]!.f}</span>{/if}
            {#if N[0]!.c && zeigKom}<span class="kom">{N[0]!.c}</span>{' '}{/if}
            {#if spaltenAn}
              <div class="nt-spalten">
                {#each spalten as z, i (i)}
                  {#if z.art === 'z'}
                    <span class="nt-nr">{z.nr}</span>{@render zelle(z.w)}{#if z.b !== null || z.w === null}{@render zelle(z.b)}{:else if spalten[i + 1]?.art === 'e'}{@render zelle(null)}{:else}<span class="nt-z leer"></span>{/if}
                  {:else}
                    <div class="nt-ein">
                      {@render texte(z.nach)}
                      {#each z.vars as v (v)}{@render variante(v)}{/each}
                    </div>
                  {/if}
                {/each}
              </div>
            {:else}
              {@render linie(0, true)}
            {/if}
          </div>
        {:else if untenTab === 'wiki'}
          <div class="baum wiki">
            {#if wikiHtml}{@html wikiHtml}{:else}<span class="muted small">{t('ed.keinWiki')}</span>{/if}
          </div>
        {:else}
          <div class="baum">
            <KommentarPanel {node} zug={akt ? zz(A.wegText(N, akt).split(' ').slice(-2).join(' ')) : t('an.start')} onaendern={geaendert} />
          </div>
        {/if}
      </section>
    </div>
  </div>
  {/if}
</div>

{#if aufbauOffen}
  <StellungAufbauen fen={node.f} onok={stellungUebernehmen} onzu={() => (aufbauOffen = false)} />
{/if}
{#if metaDlg}
  <AnalyseMetaDialog titel={metaDlg.titel} name={metaDlg.name} meta={metaDlg.meta} spieler={vorschlaege.spieler} events={vorschlaege.events} orte={vorschlaege.orte} tags={vorschlaege.tags} knoten={metaDlg.knoten} eigene={metaDlg.eigene} onabbruch={() => (metaDlg = null)} onok={(nm, meta) => { const f = metaDlg!.fertig; metaDlg = null; f(nm, meta); }} />
{/if}
{#if oeffnenOffen}
  <AnalyseOeffnen {saved} aktiv={tab.id} aktivPartie={tab.partie} {teil} onteil={teilSetzen} onpartie={(g) => partieZeigen(g, 0)} onpartiedaten={partieDaten} onvonhand={vonHand} onneu={async () => (saved = await A.loadSaved())} onfremd={fremdZeigen} onheft={heftDrucken} onoeffne={oeffnen} onaendern={aendern} onloeschen={loeschenGespeichert} onzu={() => (oeffnenOffen = false)} />
{/if}
{#if exportArt}
  {#if heftAuswahl}
    <AnalyseExport art="pdf" heft={heftAuswahl.length} hatReview={heftAuswahl.some((a) => a.review && Object.keys(a.review.cp).length > 0)} hatRegel={heftAuswahl.some((a) => Object.keys(a.regel?.z ?? {}).length > 0)} hatMarkiert={heftAuswahl.some((a) => a.knoten.some((n) => n?.d))} hatKommentare dreh={false} pgn={pgnFuerExport} dateiname={exportName} onpdf={pdfErstellen} onzu={() => { exportArt = null; heftAuswahl = null; }} />
  {:else}
    <AnalyseExport art={exportArt} hatReview={!!tab.review && Object.keys(tab.review.cp).length > 0} {hatRegel} hatMarkiert={N.some((n) => n?.d)} hatKommentare={N.some((n) => n?.c)} dreh={tab.dreh} pgn={pgnFuerExport} dateiname={exportName} onpdf={pdfErstellen} onzu={() => (exportArt = null)} />
  {/if}
{/if}

<style>
  .an {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  /* Leon 19.12.: Tabs im Look der anderen Reiter (Text, Unterstrich am aktiven, Linie darunter); Brett auf gleicher Höhe */
  .kopf {
    display: flex;
    align-items: flex-end;
    border-bottom: 1px solid var(--line);
    margin: -8px 0 4px;
  }
  .tabs {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: flex-end;
    gap: 16px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
  }
  .tab {
    display: flex;
    align-items: center;
    gap: 4px;
    max-width: 240px;
    padding: 8px 0 8px;
    margin-bottom: -1px;
    border-bottom: 2px solid transparent;
    cursor: pointer;
    font-size: 14.5px;
    color: var(--muted);
    white-space: nowrap;
  }
  .tab:hover {
    color: var(--text);
    border-bottom-color: var(--line);
  }
  .tab.akt {
    color: var(--text);
    font-weight: 600;
    border-bottom-color: var(--text);
  }
  .tab .nm {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .tab .x {
    border: none;
    background: none;
    padding: 0 2px;
    font-size: 14px;
    line-height: 14px;
    color: var(--muted);
    opacity: 0;
  }
  @media (pointer: coarse) {
    .tab .x {
      min-width: 28px;
      min-height: 28px;
      margin: -4px -4px -4px 0;
    }
  }
  .tab:hover .x,
  .tab.akt .x {
    opacity: 1;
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
    padding: 2px 4px 8px;
    color: var(--muted);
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
  .pgn-imp {
    display: flex;
    flex-direction: column;
    gap: 8px;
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
  /* Leon 15.12.: Brett links mit Navigation darunter, rechts Knopfleiste, oben Tabs, unten Züge/Erklärung/Kommentar */
  .ed {
    --fit: min(var(--brett-fit), calc(var(--vh) - 200px));
    --spalten-h: calc(var(--vh) - 110px);
    display: grid;
    grid-template-columns: auto minmax(360px, 1fr);
    gap: 8px 32px;
    align-items: start;
  }
  .ik {
    padding: 4px 8px;
    line-height: 0;
  }
  .ik.an {
    color: var(--accent);
  }
  .leiste {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-bottom: 8px;
  }
  .leiste .knoepfe {
    margin-left: auto;
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .oben,
  .unten {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .oben {
    flex: 1 1 50%;
  }
  .unten {
    flex: 1 1 50%;
    border-top: 1px solid var(--line);
    padding-top: 8px;
  }
  .tab-inhalt {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  .tab-inhalt :global(section.panel) {
    padding-top: 0;
  }
  .seg-ik.txt button {
    font-size: 12px;
    padding: 2px 9px;
  }
  .gl {
    margin-left: 1px;
    font-weight: 700;
  }
  .gl.buch {
    display: inline-block;
    color: #a8865f;
    margin-left: 4px;
    line-height: 0;
    vertical-align: -1px;
  }
  .z.akt .gl.buch,
  .nt-z.akt .gl.buch {
    color: inherit;
  }

  .wiki {
    font-size: 13px;
    line-height: 1.5;
  }
  .wiki :global(p) {
    margin: 0 0 8px;
  }
  .baum {
    flex: 1;
    min-height: 0;
    overflow: auto;
    font-size: 14px;
    line-height: 1.7;
  }
  .z {
    border: none;
    background: none;
    padding: 0 4px;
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
    margin: 2px 0 2px 8px;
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
  .ev {
    margin-left: 4px;
    font-size: 11.5px;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .nt-z.akt .ev {
    color: inherit;
  }
  /* Rule-Bot: aufrecht, damit sich die Erklärung von eigenen Kommentaren abhebt */
  .rb {
    font-size: 13px;
    color: var(--muted);
  }
  .rb :global(svg) {
    display: inline-block;
    vertical-align: -2px;
    margin-right: 4px;
  }
  .rb.schlecht :global(svg) {
    color: var(--error);
  }
  .rb.gut :global(svg) {
    color: #2e7d32;
  }
  .nt-ein .rb {
    display: block;
  }
  .dia-m {
    font-size: 10px;
    margin-left: 2px;
    color: var(--muted);
  }
  .mitte {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    width: var(--fit);
    min-width: 280px;
    /* Leon 19.12.: kein Extra-Platz links – der Bewertungsbalken steht im schmalen Rand vor dem Brett */
  }
  .rechts {
    display: flex;
    flex-direction: column;
    min-width: 0;
    max-width: 760px;
    height: var(--spalten-h);
  }
  .small {
    font-size: 12px;
  }
  /* Handy (Leon 15.12.): eine Spalte, Brett zuerst und bildschirmbreit; Zugbaum und Datenbank darunter mit eigener Bildlaufleiste. Am PC unverändert. */
  @media (max-width: 700px) {
    .ed { grid-template-columns: minmax(0, 1fr); gap: 8px; }
    .mitte { width: var(--brett-fit); min-width: 0; justify-self: center; margin-left: 0; }
    .rechts { height: auto; min-width: 0; }
    .tab-inhalt, .baum { max-height: 32vh; }
    /* Handy (Leon 15.12.): kein langes Scrollen – beide Tab-Bereiche scrollen selbst, Umschalter kleiner */
    /* Handy (Leon 15.12.): nur ein Bereich offen – der andere zeigt nur seine Tableiste; Tippen auf einen Tab öffnet ihn */
    section.zu > :not(:first-child) { display: none !important; }
    section.oben:not(.zu) .tab-inhalt, section.unten:not(.zu) > :not(:first-child) { max-height: max(220px, calc(var(--vh) - var(--brett-fit) - 250px)); overflow: auto; }
    .seg-ik.txt button { font-size: 12px; padding: 3px 7px; white-space: nowrap; }
    .leiste .knoepfe { gap: 4px; flex-wrap: wrap; }
    .leiste .knoepfe :global(button) { padding: 4px 6px; }
  }
  .vonhand {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding: 8px;
    margin-bottom: 8px;
    border-radius: 8px;
    background: var(--accent-soft);
  }
</style>
