<script lang="ts" module>
  import type { Engine as EngineT } from '../lib/engine';
  // Lauf-Zustand auf Modulebene: bleibt erhalten, wenn das Werkzeug gewechselt wird (Leon 20.12.)
  let laeuft = $state('');
  let stopp = false;
  let erg = $state.raw<{ pgn: string; eigene: number; linien: number; anfragen: number; gekappt: boolean; startAnteil: number } | null>(null);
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
  import { get, set, del } from '../lib/db';
  import { schlaf } from '../lib/takt.svelte';
  import { message, promptText } from '../lib/dialog.svelte';
  import { explore, NeedsLogin, RateLimited, type ExplorerResult } from '../lib/explorer.svelte';
  import { RB_FILTER_STD, type RbFilter } from '../lib/builder.svelte';
  import { Engine } from '../lib/engine';
  import { starte, einreihen } from '../lib/prozesse.svelte';
  import { loadAll } from '../lib/repertoires';
  import { buildIndex } from '../lib/games';
  import { neuesRepertoire, folder } from '../lib/files.svelte';
  import { lichess, login } from '../lib/lichess.svelte';
  import * as G from '../lib/generator';
  import { Chess } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';

  const en = $derived(i18n.lang === 'en');
  let e = $state<G.Einst>(JSON.parse(JSON.stringify(G.STD)));
  let filter = $state<RbFilter>({ ...RB_FILTER_STD, ratings: [1600, 1800, 2000], speeds: ['blitz', 'rapid', 'classical'] });
  let vorgabe = $state('solide');
  let mitRep = $state(true);
  type Gespeichert = { e: G.Einst; filter: RbFilter; vorgabe: string; mitRep: boolean };
  function uebernehmen(x: Gespeichert, lauf = false) {
    e = G.einstMigrieren(x.e);
    if (lauf && (x.e.v ?? 1) < 2) {
      // unterbrochener Lauf von vor dem 22.12.: Umfang behalten, nur die Tiefe auf „Zug in der Partie“ umrechnen
      const vorab = G.startZuege(x.e.start).filter((_, i) => (i % 2 === 0) === (x.e.farbe === 'white')).length;
      const { modus, abdeckung, tiefer, maxStellungen } = { ...G.STD, ...x.e, modus: x.e.modus ?? ('abdeckung' as const) };
      Object.assign(e, { modus, abdeckung, tiefer, maxStellungen, tiefe: x.e.tiefe + vorab, minGewinn: 0 });
    }
    filter = x.filter;
    vorgabe = x.vorgabe;
    mitRep = x.mitRep;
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
  const speichern = () => set('generator-einst', JSON.parse(JSON.stringify({ e, filter, vorgabe, mitRep })));

  function vorgabeWaehlen() {
    if (vorgabe !== 'eigen') e.gewichte = { ...e.gewichte, ...G.VORGABEN[vorgabe] };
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
    const vorab = G.startZuege(e.start).filter((_, i) => (i % 2 === 0) === (e.farbe === 'white')).length;
    if (e.modus === 'abdeckung' && vorab >= e.tiefe) return void message(t('gen.tiefeZuKlein', { n: vorab }));
    speichern();
    erg = null;
    stopp = false;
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
    const lauf = { ...JSON.parse(JSON.stringify({ e, filter, vorgabe, mitRep })), zeit: Date.now(), eigene: 0 };
    await set(LAUF, lauf);
    unterbrochen = null;
    let fertig = false;
    try {
      await sfLaden();
      let bekannt: Set<string> | undefined;
      if (mitRep && e.gewichte.transposition) {
        const idx = buildIndex((await loadAll()).filter((r) => r.color === e.farbe));
        bekannt = new Set(idx[e.farbe].keys());
      }
      if (e.sfMs && (e.gewichte.stockfish || e.minGewinn)) engine ??= new Engine();
      const f = $state.snapshot(filter) as RbFilter;
      // Spielstärke für Maia: gewählte Maia-Stärke, sonst Mitte der Rating-Gruppen im Filter (Gruppe 1600 = 1600–1799)
      const rs = f.ratings.filter((x) => x > 0);
      const maiaElo = e.gegner === 'maia' ? e.maiaElo : rs.length ? Math.round(rs.reduce((a, b) => a + b, 0) / rs.length + 100) : 1600;
      const r = await G.erzeugen($state.snapshot(e) as G.Einst, {
        explore: async (fen): Promise<ExplorerResult | null> => {
          for (;;) {
            try {
              return await explore(fen, f);
            } catch (x) {
              if (x instanceof RateLimited) {
                laeuft = t('pg.wait');
                for (let s = 0; s < 61 && !stopp; s++) await schlaf(1000);
                if (stopp) throw new G.Abgebrochen();
                continue;
              }
              throw x;
            }
          }
        },
        sf: engine
          ? async (fen) => {
              const k = e.sfMs + '|' + fen.split(' ').slice(0, 4).join(' ');
              if (sfWerte![k] !== undefined) return sfWerte![k];
              const v = await engine!.evalOnce(fen, e.sfMs);
              const cp = Math.max(-1000, Math.min(1000, v.cp));
              const w = 1 / (1 + Math.exp(-0.00368208 * cp));
              sfWerte![k] = w;
              if (++sfNeu >= 25) await sfSichern();
              return w;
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
              const r = await engine!.evalOnce(fen, Math.max(300, e.sfMs * 2), undefined, n);
              return r.lines.map((l) => l.u);
            }
          : undefined,
        fortschritt: (txt) => {
          const [s, a] = txt.split(' / ');
          laeuft = t('gen.laeuft', { s, a });
          pr.status(laeuft);
          eigene = +s;
          if (eigene % 5 === 0) void set(LAUF, { ...lauf, eigene });
        },
        abbruch: () => stopp,
        bekannt,
      });
      const z = G.zaehlen(r.wurzel);
      erg = { pgn: G.alsPgn(r.wurzel, en), eigene: r.stellungen, linien: z.linien, anfragen: r.anfragen, gekappt: r.gekappt, startAnteil: r.startAnteil };
      if (!r.stellungen) message(e.modus === 'wahrscheinlich' && r.startAnteil < 1 / e.einsVon ? t('gen.startZuSelten', { n: Math.round(1 / r.startAnteil) }) : t('gen.nichts'));
      fertig = true;
      pr.fertig(t('gen.ergebnis', { e: r.stellungen, l: z.linien }));
    } catch (x) {
      if (x instanceof G.Abgebrochen) {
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

  async function alsRepertoire() {
    if (!erg) return;
    const name = await promptText(t('gen.nameF'), `${t('gen.name')} ${e.farbe === 'white' ? t('ed.white') : t('ed.black')} ${e.start}`.trim());
    if (!name || typeof name !== 'string') return;
    const r = await neuesRepertoire(name, e.farbe, erg.pgn);
    if (r.fehler) message(r.fehler.startsWith('exists:') ? t('gen.gibtEs') : r.fehler === 'name' ? t('gen.nameFalsch') : r.fehler);
    else message(t('gen.gespeichert', { name: r.pfad! }));
  }
  async function kopieren() {
    if (erg) await navigator.clipboard.writeText(erg.pgn);
  }

  const prozent = (x: number) => (x >= 0.1 ? Math.round(x * 100) : (x * 100).toPrecision(2)).toString().replace('.', t('rv.komma'));
  const KRIT: (keyof G.Gewichte)[] = ['ausbeute', 'stockfish', 'praxis', 'selten', 'wenigTheorie', 'transposition', 'stil'];
</script>

<div class="gen">
  <div class="einst">
    <h3>{t('gen.titel')}<Help text={t('gen.hilfe')} /></h3>
    <div class="zeile">
      <label>{t('gen.farbe')}
        <select bind:value={e.farbe}>
          <option value="white">{t('ed.white')}</option>
          <option value="black">{t('ed.black')}</option>
        </select>
      </label>
      <label class="breit">{t('gen.start')}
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
        <label>{t('gen.sfMs')} <input type="number" min="0" max="5000" step="100" bind:value={e.sfMs} /></label>
      </div>
    </details>
    <div class="zeile">
      {#if laeuft}
        <button onclick={() => (stopp = true)}>{t('pq.cancel')}</button> <span class="muted">{laeuft}</span>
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

  {#if erg}
    <div class="erg">
      <p><b>{t('gen.ergebnis', { e: erg.eigene, l: erg.linien })}</b> <span class="muted klein">{t('gen.anfragen', { n: erg.anfragen })}</span></p>
      {#if erg.startAnteil < 1}<p class="muted klein">{t('gen.startAnteil', { p: prozent(erg.startAnteil) })}</p>{/if}
      {#if erg.gekappt}<p class="klein">{t('gen.gekappt')}</p>{/if}
      <div class="zeile">
        <button class="primary" disabled={folder.status !== 'ready'} onclick={alsRepertoire}>{t('gen.speichern')}</button>
        <button onclick={kopieren}>{t('gen.kopieren')}</button>
      </div>
      <pre class="pgn">{erg.pgn}</pre>
    </div>
  {/if}
</div>

<style>
  .gen {
    display: grid;
    grid-template-columns: minmax(320px, 460px) minmax(300px, 1fr);
    gap: 28px;
    align-items: start;
  }
  .einst,
  .erg {
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: 13px;
    min-width: 0;
  }
  h3 {
    margin: 0;
    font-size: 16px;
  }
  .zeile {
    display: flex;
    gap: 10px;
    align-items: end;
    flex-wrap: wrap;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  label.h {
    flex-direction: row;
    gap: 6px;
    align-items: center;
  }
  .breit {
    flex: 1;
  }
  details {
    border-top: 1px solid var(--line);
    padding-top: 6px;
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
    gap: 8px 14px;
    margin-top: 6px;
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
