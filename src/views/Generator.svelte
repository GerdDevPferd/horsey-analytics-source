<script lang="ts" module>
  import type * as G from '../lib/generator';
  import type { Engine as EngineT } from '../lib/engine';
  import { mitCloud } from '../lib/cloud';
  import { guteZahl } from '../lib/praxis';
  import { get, set, del } from '../lib/db';
  // Lauf-Zustand auf Modulebene: bleibt erhalten, wenn das Werkzeug gewechselt wird (Leon 20.12.)
  let laeuft = $state('');
  let stopp = false;
  /** Leon 22.12.: „Beenden“ – aufhören, aber das bisher Erzeugte verwenden */
  let beenden = $state(false);
  interface Ergebnis {
    /** beim Ergänzen: Name der Datei */
    quelle?: string;
    farbe: G.Farbe;
    pgn: string;
    /** beim Ergänzen: Text der ganzen neuen Datei */
    datei?: string;
    eigene: number;
    vorhanden: number;
    linien: number;
    anfragen: number;
    gekappt: boolean;
    beendet: boolean;
    startAnteil: number;
    gespeichert?: string;
  }
  let ergebnisse = $state.raw<Ergebnis[]>([]);
  // Leon 22.12.: Ergebnis überlebt ein Neuladen der App
  const ERG = 'generator-erg';
  function ergebnisSetzen(l: Ergebnis[]) {
    ergebnisse = l;
    void set(ERG, l);
  }
  get<Ergebnis[]>(ERG).then((l) => l && !ergebnisse.length && !laeuft && (ergebnisse = l));
  let engine: EngineT | null = null;
  let sfWerte: Record<string, number> | null = null;
  let sfNeu = 0;
</script>

<script lang="ts">
  // Repertoire › Werkzeuge › Generator (Leon 19.12., Punkt 4): Vorgaben, Kriterien als Gewichte, Rating/Tempo,
  // Stil offen/geschlossen, Transpositionen, Vorausschau. Ergebnis als PGN, als neues Repertoire speicherbar.
  import { onDestroy } from 'svelte';
  import { t, i18n } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import FilterMenu from '../lib/FilterMenu.svelte';
  import { schlaf } from '../lib/takt.svelte';
  import { message, promptText } from '../lib/dialog.svelte';
  import { explore, exploreWarten, lichessStau, NeedsLogin, type ExplorerResult } from '../lib/explorer.svelte';
  import { RB_FILTER_STD, type RbFilter } from '../lib/builder.svelte';
  import { Engine } from '../lib/engine';
  import { starte, einreihen } from '../lib/prozesse.svelte';
  import { loadAll, type LoadedRep } from '../lib/repertoires';
  import { buildIndex } from '../lib/games';
  import { neuesRepertoire, folder } from '../lib/files.svelte';
  import { lichess, login } from '../lib/lichess.svelte';
  import * as GEN from '../lib/generator';
  import { einfuegen, repBaum } from '../lib/ergaenzen';
  import { parseFile, writeFile } from '../lib/pgntree';
  import { rbFarbe, loadBuilder } from '../lib/builder.svelte';
  import { Chess, normalizeMove } from 'chessops/chess';
  import { makeFen, parseFen } from 'chessops/fen';
  import { parseSan } from 'chessops/san';
  import { makeUci } from 'chessops/util';

  const en = $derived(i18n.lang === 'en');
  let e = $state<G.Einst>(JSON.parse(JSON.stringify(GEN.STD)));
  let filter = $state<RbFilter>({ ...RB_FILTER_STD, ratings: [1600, 1800, 2000], speeds: ['blitz', 'rapid', 'classical'] });
  let vorgabe = $state('solide');
  let mitRep = $state(true);
  // Leon 22.12.: neues Repertoire oder bestehende ergänzen (je Datei entsteht eine neue, das Original bleibt)
  let ziel = $state<'neu' | 'ergaenzen'>('neu');
  let gewaehlt = $state<string[]>([]);
  let reps = $state.raw<LoadedRep[]>([]);
  $effect(() => {
    void folder.files;
    if (folder.status === 'ready') loadBuilder().then(loadAll).then((l) => (reps = l));
  });
  const wahlReps = $derived(reps.filter((r) => gewaehlt.includes(r.file.path)));
  type Gespeichert = { e: G.Einst; filter: RbFilter; vorgabe: string; mitRep: boolean; ziel?: 'neu' | 'ergaenzen'; gewaehlt?: string[] };
  function uebernehmen(x: Gespeichert, lauf = false) {
    e = GEN.einstMigrieren(x.e);
    if (lauf && (x.e.v ?? 1) < 2) {
      // unterbrochener Lauf von vor dem 22.12.: Umfang behalten, nur die Tiefe auf „Zug in der Partie“ umrechnen
      const vorab = GEN.startZuege(x.e.start).filter((_, i) => (i % 2 === 0) === (x.e.farbe === 'white')).length;
      const { modus, abdeckung, tiefer, maxStellungen } = { ...GEN.STD, ...x.e, modus: x.e.modus ?? ('abdeckung' as const) };
      Object.assign(e, { modus, abdeckung, tiefer, maxStellungen, tiefe: x.e.tiefe + vorab, minGewinn: 0 });
    }
    filter = x.filter;
    vorgabe = x.vorgabe;
    mitRep = x.mitRep;
    ziel = x.ziel ?? 'neu';
    gewaehlt = x.gewaehlt ?? [];
  }
  get<Gespeichert>('generator-einst').then((x) => x && uebernehmen(x));
  // unterbrochener Lauf (Leon 20.12.): Einstellungen merken; Lichess-Antworten liegen im Explorer-Cache und
  // Stockfish-Werte in generator-sf, ein neuer Lauf mit denselben Einstellungen ist bis zur Abbruchstelle schnell
  const LAUF = 'generator-lauf';
  let unterbrochen = $state<(Gespeichert & { zeit: number; eigene: number }) | null>(null);
  get<Gespeichert & { zeit: number; eigene: number }>(LAUF).then((x) => (unterbrochen = x ?? null));
  function stilWaehlen() {
    if (e.stilZiel && !e.gewichte.stil) e.gewichte.stil = 1;
  }
  const stand = (): Gespeichert => JSON.parse(JSON.stringify({ e, filter, vorgabe, mitRep, ziel, gewaehlt }));
  const speichern = () => set('generator-einst', stand());

  // Leon 22.12.: ungefähre Zahl der Stellungen vorab. Für Startzüge zählt, wie oft die Gegnerzüge darin vorkommen.
  let anteilStart = $state(1);
  $effect(() => {
    const zuege = GEN.startZuege(e.start);
    const farbe = e.farbe;
    const f = $state.snapshot(filter) as RbFilter;
    const maia = e.gegner === 'maia';
    let aktuell = true;
    const zeit = setTimeout(async () => {
      const pos = Chess.default();
      let p = 1;
      try {
        for (const s of zuege) {
          const m = parseSan(pos, s);
          if (!m) break;
          if (pos.turn !== farbe && !maia && lichess.token) {
            const r = await explore(makeFen(pos.toSetup()), f);
            const uci = makeUci(normalizeMove(pos, m));
            const z = r.moves.find((x) => x.uci === uci);
            const n = r.white + r.draws + r.black;
            if (n) p *= Math.max(0.0001, z ? (z.white + z.draws + z.black) / n : 0);
          }
          pos.play(m);
        }
      } catch {
        /* ohne Lichess: Schätzung wie für ein ganzes Repertoire */
      }
      if (aktuell) anteilStart = p;
    }, 700);
    return () => ((aktuell = false), clearTimeout(zeit));
  });
  const geschaetzt = $derived(GEN.schaetzung(e, anteilStart));
  const rund = (n: number) => (n < 20 ? n : n < 100 ? Math.round(n / 5) * 5 : Number(n.toPrecision(2))).toLocaleString(en ? 'en' : 'de');

  function vorgabeWaehlen() {
    if (vorgabe !== 'eigen') e.gewichte = { ...e.gewichte, ...GEN.VORGABEN[vorgabe] };
  }

  // Leon 20.12.: Beim Wechsel des Werkzeugs läuft der Generator weiter (Stand liegt im Modul, s. oben)
  onDestroy(() => void sfSichern());

  // Stockfish-Werte dauerhaft (für Fortsetzen und weitere Läufe), je Rechenzeit
  const SF = 'generator-sf';
  async function sfLaden() {
    sfWerte ??= (await get<Record<string, number>>(SF)) ?? {};
  }
  async function sfSichern() {
    if (!sfWerte || !sfNeu) return;
    sfNeu = 0;
    const k = Object.keys(sfWerte);
    if (k.length > 20000) for (const x of k.slice(0, k.length - 20000)) delete sfWerte[x];
    await set(SF, sfWerte);
  }

  async function fortsetzen() {
    if (!unterbrochen) return;
    uebernehmen(unterbrochen, true);
    await starten();
  }

  async function starten() {
    if (laeuft) return;
    const vorab = GEN.startZuege(e.start).filter((_, i) => (i % 2 === 0) === (e.farbe === 'white')).length;
    if (e.modus === 'abdeckung' && vorab >= e.tiefe) return void message(t('gen.tiefeZuKlein', { n: vorab }));
    if (ziel === 'ergaenzen' && !wahlReps.length) return void message(t('gen.keineWahl'));
    speichern();
    ergebnisSetzen([]);
    stopp = false;
    beenden = false;
    laeuft = t('pr.wartet');
    // Leon 20.12.: eigener Eintrag im Prozess-Fenster, reiht sich in die Warteschlange ein
    const ok = await einreihen(t('pr.generator'), startenInnen);
    if (ok === undefined && laeuft === t('pr.wartet')) laeuft = '';
  }
  async function startenInnen(): Promise<true> {
    const pr = starte(t('pr.generator'), () => (stopp = true));
    laeuft = t('gen.laeuft', { s: 0, a: 0 });
    pr.status(laeuft);
    let eigene = 0;
    const lauf: Gespeichert & { zeit: number; eigene: number } = { ...stand(), zeit: Date.now(), eigene: 0 };
    await set(LAUF, lauf);
    unterbrochen = null;
    let fertig = false;
    try {
      await sfLaden();
      const alle = await loadAll();
      // Einstellungen des Laufs festhalten: man darf währenddessen schon den nächsten vorbereiten
      const auftraege: { e: G.Einst; rep?: LoadedRep }[] =
        lauf.ziel === 'ergaenzen'
          ? alle.filter((r) => lauf.gewaehlt!.includes(r.file.path)).map((rep) => ({ rep, e: { ...lauf.e, farbe: rbFarbe(rep) } }))
          : [{ e: lauf.e }];
      if (lauf.e.sfMs && (lauf.e.gewichte.stockfish || lauf.e.gewichte.genau || lauf.e.minGewinn)) engine ??= new Engine();
      const f = lauf.filter;
      // Spielstärke für Maia: gewählte Maia-Stärke, sonst Mitte der Rating-Gruppen im Filter (Gruppe 1600 = 1600–1799)
      const rs = f.ratings.filter((x) => x > 0);
      const maiaElo = lauf.e.gegner === 'maia' ? lauf.e.maiaElo : rs.length ? Math.round(rs.reduce((a, b) => a + b, 0) / rs.length + 100) : 1600;
      // Stockfish rechnet mindestens sfMs. Ist er schneller als Lichess, nutzt er die Wartezeit für genauere Werte.
      let sfWartend = 0;
      let sfKette: Promise<unknown> = Promise.resolve();
      const rechne = <T,>(g: (ms: number) => Promise<T>): Promise<T> => {
        sfWartend++;
        const p = sfKette.then(() => {
          const { wartend, pause } = lichessStau();
          return g(lauf.e.sfMs * (sfWartend > 1 ? 1 : pause ? 6 : wartend ? 3 : 1));
        });
        sfKette = p.catch(() => {}).finally(() => sfWartend--);
        return p;
      };
      let name = '';
      let gesamt = 0;
      const dienste: G.Abhaengig = {
        explore: async (fen): Promise<ExplorerResult | null> => {
          const r = await exploreWarten(fen, f, () => stopp || beenden, (an) => an && (laeuft = t('pg.wait')));
          if (!r) throw new GEN.Abgebrochen();
          return r;
        },
        sf: engine
          ? (fen) => {
              const k = lauf.e.sfMs + '|' + fen.split(' ').slice(0, 4).join(' ');
              if (sfWerte![k] !== undefined) return Promise.resolve(sfWerte![k]);
              return rechne(async (ms) => {
                const v = await mitCloud((...a) => engine!.evalOnce(...a))(fen, ms);
                const cp = Math.max(-1000, Math.min(1000, v.cp));
                const w = 1 / (1 + Math.exp(-0.00368208 * cp));
                sfWerte![k] = w;
                if (++sfNeu >= 25) await sfSichern();
                return w;
              });
            }
          : undefined,
        // Maia: für Gegnerzüge (wenn gewählt) und für Stellungen mit kaum Partien (Leon 21.12.)
        maia: async (fen) => {
          const M = await import('../lib/maia');
          const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
          const r = await M.vorhersage(pos, maiaElo, maiaElo);
          return { zuege: r.zuege.map((z) => ({ uci: z.uci, p: z.p })), wdl: r.wdl };
        },
        sfBeste: engine
          ? async (fen, n) => {
              const r = await rechne((ms) => mitCloud((...a) => engine!.evalOnce(...a))(fen, Math.max(300, ms * 2), undefined, n));
              return r.lines.map((l) => l.u);
            }
          : undefined,
        guteAntworten: engine
          ? async (fen) => {
              const r = await rechne((ms) => mitCloud((...a) => engine!.evalOnce(...a))(fen, Math.max(300, ms * 2), undefined, 5));
              if (!r.best) return null;
              const n = guteZahl(r.lines, fen.split(' ')[1] !== 'b');
              // alle legalen Züge sind gut (z. B. der einzige nach einem Schach): dann kann der Gegner nichts falsch machen
              const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
              const legal = [...pos.allDests().values()].reduce((s, d) => s + d.size(), 0);
              return { n: n >= legal ? 5 : n, beste: r.best };
            }
          : undefined,
        fortschritt: (txt) => {
          const [s, a] = txt.split(' / ');
          laeuft = (name ? name + ': ' : '') + t('gen.laeuft', { s, a });
          pr.status(laeuft);
          eigene = +s;
          if (eigene % 5 === 0) void set(LAUF, { ...lauf, eigene });
        },
        abbruch: () => stopp,
        beenden: () => beenden,
      };
      for (const auftrag of auftraege) {
        if (beenden) break;
        name = auftrag.rep?.name ?? '';
        // das Original bleibt unverändert: eingefügt wird in eine frisch gelesene Kopie
        const kopie = auftrag.rep ? parseFile(writeFile(auftrag.rep.games)) : null;
        const baum = kopie ? repBaum(kopie, auftrag.e.farbe) : null;
        if (kopie && !baum) continue; // nur Kapitel mit eigener Startstellung
        let bekannt: Set<string> | undefined;
        if (baum) bekannt = new Set(baum.eigene.keys());
        else if (lauf.mitRep && auftrag.e.gewichte.transposition) bekannt = new Set(buildIndex(alle.filter((r) => r.color === auftrag.e.farbe))[auftrag.e.farbe].keys());
        const r = await GEN.erzeugen(auftrag.e, { ...dienste, bekannt, repertoire: baum });
        if (baum) einfuegen(baum, r.wurzel, (k) => GEN.kommentarText(k, en));
        const linien = GEN.zaehlen(r.wurzel).linien;
        gesamt += r.stellungen;
        ergebnisSetzen([
          ...ergebnisse,
          { quelle: auftrag.rep?.name, farbe: auftrag.e.farbe, pgn: kopie ? writeFile(kopie) : GEN.alsPgn(r.wurzel, en), datei: kopie ? writeFile(kopie) : undefined, eigene: r.stellungen, vorhanden: r.vorhanden, linien, anfragen: r.anfragen, gekappt: r.gekappt, beendet: r.beendet, startAnteil: r.startAnteil },
        ]);
        if (!r.stellungen && !baum && !r.beendet) message(auftrag.e.modus === 'wahrscheinlich' && r.startAnteil < 1 / auftrag.e.einsVon ? t('gen.startZuSelten', { n: Math.round(1 / r.startAnteil) }) : t('gen.nichts'));
      }
      // beendet: Einstellungen bleiben zum Weiterrechnen gemerkt
      eigene = gesamt;
      fertig = !beenden;
      pr.fertig(beenden ? t('gen.beendetN', { n: gesamt }) : t('gen.fertigN', { n: gesamt }));
    } catch (x) {
      if (x instanceof GEN.Abgebrochen) {
        pr.fertig(t('pr.abgebrochen'));
        return true;
      }
      pr.fehler(x);
      if (x instanceof NeedsLogin) message(t('ex.login'));
      else message(String((x as Error).message ?? x));
    } finally {
      laeuft = '';
      await sfSichern();
      if (fertig) await del(LAUF);
      else unterbrochen = { ...lauf, eigene };
    }
    return true;
  }

  async function alsRepertoire(x: Ergebnis) {
    const vorschlag = x.quelle ? t('gen.nameErg', { n: x.quelle }) : `${t('gen.name')} ${x.farbe === 'white' ? t('ed.white') : t('ed.black')} ${e.start}`.trim();
    const name = await promptText(t('gen.nameF'), vorschlag);
    if (!name || typeof name !== 'string') return;
    const r = await neuesRepertoire(name, x.farbe, x.pgn, x.datei);
    if (r.fehler) return void message(r.fehler.startsWith('exists:') ? t('gen.gibtEs') : r.fehler === 'name' ? t('gen.nameFalsch') : r.fehler);
    ergebnisSetzen(ergebnisse.map((y) => (y === x ? { ...y, gespeichert: r.pfad } : y)));
    message(t('gen.gespeichert', { name: r.pfad! }));
  }

  const prozent = (x: number) => (x >= 0.1 ? Math.round(x * 100) : (x * 100).toPrecision(2)).toString().replace('.', t('rv.komma'));
  const KRIT: (keyof G.Gewichte)[] = ['ausbeute', 'stockfish', 'praxis', 'selten', 'wenigTheorie', 'genau', 'transposition', 'stil'];
</script>

<div class="gen">
  <div class="einst">
    <h3>{t('gen.titel')}<Help text={t('gen.hilfe')} /></h3>
    <label class="schmal"><span>{t('gen.ziel')}<Help text={t('gen.zielT')} /></span>
      <select bind:value={ziel}>
        <option value="neu">{t('gen.zielNeu')}</option>
        <option value="ergaenzen">{t('gen.zielErg')}</option>
      </select>
    </label>
    {#if ziel === 'ergaenzen'}
      <div class="reps">
        {#each reps as r (r.file.path)}
          <label class="h"><input type="checkbox" value={r.file.path} bind:group={gewaehlt} /> {rbFarbe(r) === 'white' ? '♔' : '♚'} {r.name}</label>
        {:else}
          <span class="muted">{t('gen.keineReps')}</span>
        {/each}
      </div>
    {/if}
    <div class="zeile">
      {#if ziel === 'neu'}<label>{t('gen.farbe')}
        <select bind:value={e.farbe}>
          <option value="white">{t('ed.white')}</option>
          <option value="black">{t('ed.black')}</option>
        </select>
      </label>{/if}
      <label class="breit" title={ziel === 'ergaenzen' ? t('gen.startErgT') : undefined}>{t('gen.start')}
        <input bind:value={e.start} placeholder={e.farbe === 'white' ? '1. e4' : '1. e4 c5'} spellcheck="false" />
      </label>
    </div>
    <div class="zeile">
      <label>{t('gen.vorgabe')}
        <select bind:value={vorgabe} onchange={vorgabeWaehlen}>
          <option value="solide">{t('gen.v.solide')}</option>
          <option value="praktisch">{t('gen.v.praktisch')}</option>
          <option value="ueberraschung">{t('gen.v.ueberraschung')}</option>
          <option value="wenigTheorie">{t('gen.v.wenigTheorie')}</option>
          <option value="eigen">{t('gen.v.eigen')}</option>
        </select>
      </label>
      <label>{t('gen.stil')}
        <select bind:value={e.stilZiel} onchange={stilWaehlen}>
          <option value="">{t('gen.stilEgal')}</option>
          <option value="offen">{t('gen.stilOffen')}</option>
          <option value="halboffen">{t('gen.stilHalb')}</option>
          <option value="geschlossen">{t('gen.stilZu')}</option>
        </select>
      </label>
      <span class="db"><FilterMenu {filter} onapply={(f) => (filter = f)} onstd={() => (filter = { ...RB_FILTER_STD })} gegner={{ quelle: e.gegner, elo: e.maiaElo }} ongegner={(g) => ((e.gegner = g.quelle), (e.maiaElo = g.elo))} /></span>
    </div>
    <details>
      <summary>{t('gen.kriterien')}</summary>
      {#each KRIT as k (k)}
        {#if k !== 'stil' || e.stilZiel}
          <div class="regler">
            <span>{t(('gen.k.' + k) as never)}<Help text={t(('gen.kh.' + k) as never)} /></span>
            <input type="range" min="0" max="3" step="0.5" aria-label={t(('gen.k.' + k) as never)} bind:value={e.gewichte[k]} oninput={() => (vorgabe = 'eigen')} />
            <span class="wert">{e.gewichte[k]}</span>
          </div>
        {/if}
      {/each}
      <label class="h" class:aus={!e.sfMs}>{t('gen.minGewinn')} <input class="kurz" type="number" min="0" max="60" bind:value={e.minGewinn} disabled={!e.sfMs} /> %<Help text={t('gen.minGewinnT')} /></label>
      {#if e.gewichte.transposition}<label class="h"><input type="checkbox" bind:checked={mitRep} /> {t('gen.mitRep')}</label>{/if}
    </details>
    <details>
      <summary>{t('gen.umfang')}</summary>
      <div class="raster">
        <label class="ganz" title={t('gen.modusT')}><span>{t('gen.modus')}<Help text={t('gen.groessen')} /></span>
          <select bind:value={e.modus}>
            <option value="wahrscheinlich">{t('gen.modusWahr')}</option>
            <option value="abdeckung">{t('gen.modusAbd')}</option>
            <option value="anzahl">{t('gen.modusAnz')}</option>
          </select>
        </label>
        {#if e.modus === 'anzahl'}
          <label title={t('gen.anzahlT')}>{t('gen.anzahl')} <input type="number" min="1" max="1000" bind:value={e.anzahl} /></label>
        {:else if e.modus === 'wahrscheinlich'}
          <label title={t('gen.einsVonT')}>{t('gen.einsVon')} <input type="number" min="10" max="100000" step="100" bind:value={e.einsVon} /></label>
          <label title={t('gen.maxStellungenT')}>{t('gen.maxStellungen')} <input type="number" min="5" max="5000" bind:value={e.maxStellungen} /></label>
        {:else}
          <label title={t('gen.tiefeT')}>{t('gen.tiefe')} <input type="number" min="1" max="20" bind:value={e.tiefe} /></label>
          <label title={t('gen.abdeckungT')}>{t('gen.abdeckung')} <input type="number" min="10" max="99" step="5" bind:value={e.abdeckung} /></label>
          <label title={t('gen.maxStellungenT')}>{t('gen.maxStellungen')} <input type="number" min="5" max="5000" bind:value={e.maxStellungen} /></label>
          <label class="h ganz" title={t('gen.tieferT')}><input type="checkbox" bind:checked={e.tiefer} /> {t('gen.tiefer')}</label>
        {/if}
        <label title={t('gen.kandidatenT')}>{t('gen.kandidaten')} <input type="number" min="1" max="6" bind:value={e.kandidaten} /></label>
        <label title={t('gen.vorausschauT')}>{t('gen.vorausschau')} <input type="number" min="1" max="3" bind:value={e.vorausschau} /></label>
        <label title={t('gen.sfMsT')}>{t('gen.sfMs')} <input type="number" min="0" max="5000" step="100" bind:value={e.sfMs} /></label>
        <label class="h ganz"><input type="checkbox" bind:checked={e.gruendlich} /> {t('gen.gruendlich')}<Help text={t('gen.gruendlichT')} /></label>
      </div>
    </details>
    {#if geschaetzt !== null}
      <p class="klein schaetz" title={t('gen.schaetzT')}>
        {#if e.modus === 'abdeckung' && e.tiefer}{@html t('gen.schaetzTiefer', { m: `<b>${rund(e.maxStellungen)}</b>` })}
        {:else if geschaetzt > e.maxStellungen}{@html t('gen.schaetzMax', { n: `<b>${rund(geschaetzt)}</b>`, m: rund(e.maxStellungen) })}
        {:else}{@html t(geschaetzt === 1 ? 'gen.schaetz1' : 'gen.schaetz', { n: `<b>${rund(geschaetzt)}</b>` })}{/if}
        {#if ziel === 'ergaenzen'}{t('gen.schaetzErg')}{/if}
      </p>
    {/if}
    <div class="zeile">
      {#if laeuft}
        <button class="primary" title={t('gen.beendenT')} disabled={beenden} onclick={() => (beenden = true)}>{t('gen.beenden')}</button>
        <button title={t('gen.abbrechenT')} onclick={() => (stopp = true)}>{t('pq.cancel')}</button> <span class="muted">{laeuft}</span>
      {:else if !lichess.token}
        <button class="primary" onclick={() => login()}>{t('set.login')}</button> <span class="muted">{t('gen.login')}</span>
      {:else}
        <button class="primary" onclick={starten}>{t('gen.start2')}</button>
        <span class="muted klein">{t('gen.dauer')}</span>
      {/if}
    </div>
    {#if unterbrochen && !laeuft}
      <div class="zeile fortsetzen">
        <button onclick={fortsetzen}>{t('gen.fortsetzen')}</button>
        <span class="muted klein">{t('gen.unterbrochen', { z: new Date(unterbrochen.zeit).toLocaleString(), n: unterbrochen.eigene })}</span>
        <button class="link" onclick={() => (del(LAUF), (unterbrochen = null))}>{t('gen.verwerfen')}</button>
      </div>
    {/if}
  </div>

  {#if ergebnisse.length}
    <div class="erg">
      {#each ergebnisse as x}
        <div class="datei">
          {#if x.quelle}<h4>{x.quelle}</h4>{/if}
          <p><b>{x.quelle ? t('gen.ergErg', { e: x.eigene, v: x.vorhanden }) : t('gen.ergebnis', { e: x.eigene, l: x.linien })}</b> <span class="muted klein">{t('gen.anfragen', { n: x.anfragen })}</span></p>
          {#if x.startAnteil < 1}<p class="muted klein">{t('gen.startAnteil', { p: prozent(x.startAnteil) })}</p>{/if}
          {#if x.gekappt}<p class="klein">{t('gen.gekappt')}</p>{/if}
          {#if x.beendet}<p class="klein">{t('gen.beendet')}</p>{/if}
          {#if x.eigene}
            <div class="zeile">
              <button class="primary" disabled={folder.status !== 'ready' || !!x.gespeichert} onclick={() => alsRepertoire(x)}>{x.gespeichert ? t('gen.istGespeichert') : t('gen.speichern')}</button>
              <button onclick={() => navigator.clipboard.writeText(x.pgn)}>{t('gen.kopieren')}</button>
            </div>
            <pre class="pgn">{x.pgn}</pre>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .reps {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 180px;
    overflow: auto;
  }
  .schmal select {
    width: fit-content;
  }
  .schaetz {
    margin: 0;
    font-size: 14px;
  }
  .schaetz :global(b) {
    font-size: 28px;
    letter-spacing: -0.02em;
    color: var(--text);
  }
  h4 {
    margin: 0;
    font-size: 14px;
  }
  .gen {
    display: grid;
    grid-template-columns: minmax(320px, 460px) minmax(300px, 1fr);
    gap: 32px;
    align-items: start;
  }
  .einst,
  .erg {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 13px;
    min-width: 0;
  }
  h3 {
    margin: 0;
    font-size: 16px;
  }
  .zeile {
    display: flex;
    gap: 8px;
    align-items: end;
    flex-wrap: wrap;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  label.h {
    flex-direction: row;
    gap: 8px;
    align-items: center;
  }
  .breit {
    flex: 1;
  }
  details {
    border-top: 1px solid var(--line);
    padding-top: 8px;
  }
  summary {
    cursor: pointer;
    color: var(--muted);
  }
  .regler {
    display: grid;
    grid-template-columns: 1fr 140px 28px;
    align-items: center;
    margin: 4px 0;
  }
  .regler > span:first-child {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .fortsetzen {
    flex-wrap: wrap;
    align-items: center;
  }
  .wert {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .raster {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px 16px;
    margin-top: 8px;
  }
  .raster input {
    width: 80px;
  }
  .raster input[type='checkbox'] {
    width: auto;
  }
  .kurz {
    width: 56px;
  }
  .aus {
    opacity: 0.55;
  }
  .raster .ganz {
    grid-column: 1 / -1;
  }
  .raster select {
    width: fit-content;
  }
  .pgn {
    white-space: pre-wrap;
    font-size: 12.5px;
    line-height: 1.5;
    background: var(--panel, transparent);
    border-top: 1px solid var(--line);
    padding-top: 8px;
    margin: 0;
    max-height: 70vh;
    overflow: auto;
  }
  .klein {
    font-size: 12px;
  }
  @media (max-width: 900px) {
    .gen {
      grid-template-columns: 1fr;
    }
  }
</style>
