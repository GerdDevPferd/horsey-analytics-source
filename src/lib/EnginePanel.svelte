<script lang="ts" module>
  import { fehlerText } from './netz';
  import type { EngineLine as EL } from './engine';
  const besitzer: { von: object | null } = { von: null };
  /** Stockfish-Ergebnisse je Stellung (Reiterwechsel, Zurückblättern): nichts doppelt rechnen. fertig = erreichtes Ziel */
  const sfCache = new Map<string, { lines: EL[]; fertig: string }>();
  function merke(key: string, e: { lines: EL[]; fertig: string }) {
    sfCache.delete(key);
    sfCache.set(key, e);
    if (sfCache.size > 400) sfCache.delete(sfCache.keys().next().value!);
  }
  let einstOffen = $state(false);
</script>

<script lang="ts">
  import { tippt } from './tippen';
  import { gewinnchance } from './gewinn';
  import Menu from './Menu.svelte';
  import { istAktiv, beiWechsel } from './ansicht.svelte';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  import { onMount, onDestroy } from 'svelte';
  import type { Position } from 'chessops/chess';
  import { makeFen } from 'chessops/fen';
  import { makeSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import type { Move } from 'chessops/types';
  import { formatScore, type EngineLine } from './engine';
  import { getEngine } from './engineStore';
  import { cloudLinien, lohnt } from './cloud';
  import { t, zeigeSan, i18n } from './i18n.svelte';
  import { sfGrenze, opt, saveOptionen } from './options.svelte';
  import { anzeige, bedrohungRechnen, tablebase, type TbErgebnis } from './analyseAnzeige.svelte';
  import * as TB from './tasten.svelte';
  import { kandidaten, praxisRechnen, praxisStop, type PraxisErgebnis } from './praxis';

  interface Props {
    pos: Position;
    on?: boolean;
    lines?: EngineLine[];
    onplay?: (m: Move) => void;
    /** Auswahl „bis Tiefe 40 / Tiefe 18 … / 1 s …“ (nur Analysebrett; wird gemerkt) */
    limit?: string | null;
  }
  let { pos, on = $bindable(true), lines = $bindable([]), onplay, limit = $bindable(null) }: Props = $props();
  const LIMITS: [string, string][] = [['frei', 'an.lim.frei'], ['d18', 'an.lim.d'], ['d22', 'an.lim.d'], ['d26', 'an.lim.d'], ['d30', 'an.lim.d'],
    ['t1', 'an.lim.t'], ['t3', 'an.lim.t'], ['t5', 'an.lim.t'], ['t10', 'an.lim.t'], ['t30', 'an.lim.t'], ['t60', 'an.lim.t']];
  const limLabel = (v: string, k: string) => t(k as never).replace('{n}', v.slice(1));

  /** Erwartung (Gewinn + halbes Remis) aus Sicht der Seite am Zug; ohne WDL nach der Lichess-Formel aus cp */
  function gewinnChance(l: EngineLine): { p: number; t: string } {
    const weiss = pos.turn === 'white';
    const seite = t(weiss ? 'ed.white' : 'ed.black');
    if (l.wdl) {
      const [w, d, v] = weiss ? l.wdl : [l.wdl[2], l.wdl[1], l.wdl[0]];
      const p = Math.round((w + d / 2) / 10);
      return { p, t: t('an.wdlZ', { s: seite, w: Math.round(w / 10), d: Math.round(d / 10), v: Math.round(v / 10) }) };
    }
    const cp = l.mate !== undefined ? (l.mate > 0 ? 10000 : -10000) : (l.cp ?? 0);
    const ws = gewinnchance(cp);
    const p = Math.round(weiss ? ws : 100 - ws);
    return { p, t: t('an.wdlT') };
  }

  let ready = $state(false);
  let zielJetzt = '';
  const cacheKey = (f: string) => `${f}|${Math.max(1, Math.min(5, opt.sf_linien || 3))}${opt.sf_cloud ? '|c' : ''}`;
  const engine = getEngine();
  const fen = $derived(makeFen(pos.toSetup()));

  // wer zuletzt gerechnet hat; wird die Ansicht versteckt und übernimmt kein anderes Panel, hält Stockfish an
  const ich = {};
  beiWechsel(
    () => {},
    () =>
      setTimeout(() => {
        if (besitzer.von !== ich) return;
        engine.stop();
        anzeige.linie = null;
        anzeige.fen = '';
      }),
  );
  let ausfall = $state('');
  let laedt = false;
  async function engineLaden() {
    if (ready || laedt) return;
    laedt = true;
    ausfall = '';
    try {
      await engine.whenReady();
      ready = true;
    } catch (e) {
      ausfall = fehlerText(e, 'Stockfish');
    } finally {
      laedt = false;
    }
  }
  onMount(() => void engineLaden());
  // eine Stockfish-Instanz für alle: nur das Panel der sichtbaren Ansicht hört zu (Reiter bleiben im Speicher)
  $effect(() => {
    if (!ansichtAktiv()) return;
    engine.onUpdate((l, f) => {
      if (f !== fen) return;
      const k = cacheKey(f);
      const c = sfCache.get(k);
      // tiefer gerechnetes Ergebnis aus dem Speicher stehen lassen, bis die neue Rechnung es einholt
      if (c?.lines[0] && l[0] && c.lines[0].depth > l[0].depth && c.lines.length >= l.length) return;
      lines = l;
      merke(k, { lines: l, fertig: '' });
    });
    engine.onFertig((f) => {
      const c = sfCache.get(cacheKey(f));
      if (c && f === fen) c.fertig = zielJetzt;
    });
  });
  onDestroy(() => {
    if (!ansichtAktiv()) return;
    engine.onUpdate(null);
    engine.onFertig(null);
    engine.stop();
    anzeige.linie = null;
    anzeige.fen = '';
  });

  // Bewertungsbalken: beste Linie für das Brett
  $effect(() => {
    if (!ansichtAktiv()) return;
    anzeige.fen = fen;
    anzeige.linie = on && lines[0] ? lines[0] : null;
  });
  // Bedrohung (Taste X): bester Zug der Gegenseite, wenn sie jetzt am Zug wäre
  $effect(() => {
    if (ansichtAktiv() && anzeige.bedrohungAn && !pos.isEnd()) bedrohungRechnen(fen, pos.isCheck());
  });
  function tasteDroh(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    if (tippt(e.target) || !TB.ist(e, 'bedrohung')) return;
    e.preventDefault();
    anzeige.bedrohungAn = !anzeige.bedrohungAn;
  }
  // Lichess-Tablebase bis 7 Steine
  let tb = $state<TbErgebnis | null>(null);
  let tbLaedt = $state(false);
  const steine = $derived(pos.board.occupied.size());
  $effect(() => {
    const f = fen;
    tb = null;
    if (steine > 7 || pos.isEnd()) return;
    tbLaedt = true;
    tablebase(f).then((d) => {
      if (f === fen) {
        tb = d;
        tbLaedt = false;
      }
    });
  });
  // Kategorie aus Sicht der Seite am Zug; Zug-Kategorien gibt Lichess aus Sicht des Gegners nach dem Zug
  const UMKEHR: Record<string, string> = { win: 'loss', loss: 'win', 'cursed-win': 'blessed-loss', 'blessed-loss': 'cursed-win', 'maybe-win': 'maybe-loss', 'maybe-loss': 'maybe-win' };
  const kat = (c: string, umkehren = false) => t(('tb.' + (umkehren ? (UMKEHR[c] ?? c) : c)) as never);
  const katKlasse = (c: string, umkehren = false) => {
    const k = umkehren ? (UMKEHR[c] ?? c) : c;
    return k === 'win' || k === 'maybe-win' || k === 'cursed-win' ? 'tb-g' : k === 'loss' || k === 'maybe-loss' || k === 'blessed-loss' ? 'tb-v' : 'tb-r';
  };
  const dtx = (m: { dtz?: number | null; dtm?: number | null }) =>
    m.dtm !== null && m.dtm !== undefined ? `DTM ${Math.abs(m.dtm)}` : m.dtz !== null && m.dtz !== undefined && m.dtz !== 0 ? `DTZ ${Math.abs(m.dtz)}` : '';

  $effect(() => {
    const f = fen;
    if (!ansichtAktiv()) return; // versteckt: rechnet nicht, beim Zurückkommen aus dem Speicher
    if (!ready) {
      lines = [];
      return;
    }
    const lim = limit ?? 'frei';
    engine.multiPv = Math.max(1, Math.min(5, opt.sf_linien || 3));
    besitzer.von = ich;
    const g0 = limit === null ? sfGrenze() : null;
    zielJetzt = g0 ? `g${g0.depth ?? ''}/${g0.ms ?? ''}` : lim;
    const c = sfCache.get(cacheKey(f));
    lines = c?.lines ?? [];
    if (on && !pos.isEnd() && c?.fertig === zielJetzt) {
      engine.stop();
      return;
    }
    if (on && !pos.isEnd()) {
      if (limit === null) {
        // Editor und Repertoire-Reiter halten an „Stockfish: begrenzen nach“ (Optionen); nur das Analysebrett rechnet frei
        const g = sfGrenze();
        if (g.depth) engine.analyse(f, g.depth);
        else engine.analyse(f, 99, g.ms);
      } else if (lim.startsWith('d')) engine.analyse(f, +lim.slice(1));
      else if (lim.startsWith('t')) engine.analyse(f, 99, +lim.slice(1) * 1000);
      else engine.analyse(f);
      if (!lohnt(f)) return;
      // Fertige Bewertung von Lichess: Stockfish läuft sofort los und hört auf, sobald sie da und tief genug ist
      const g = g0?.depth ?? (lim.startsWith('d') ? +lim.slice(1) : lim === 'frei' && !g0 ? 40 : 30);
      const n = engine.multiPv;
      let weg = false;
      // beim schnellen Durchklicken nicht für jede Stellung fragen
      const uhr = setTimeout(async () => {
        const l = await cloudLinien(f, n, () => weg);
        if (weg || !l) return;
        const da = sfCache.get(cacheKey(f))?.lines;
        if (da?.[0] && da[0].depth >= l[0].depth && da.length >= l.length) return;
        lines = l;
        const reicht = l[0].depth >= g;
        merke(cacheKey(f), { lines: l, fertig: reicht ? zielJetzt : '' });
        if (reicht) engine.stop();
      }, 120);
      return () => {
        weg = true;
        clearTimeout(uhr);
      };
    } else engine.stop();
  });

  // Praktische Züge (Punkt 23): fast so gut wie der beste, Gegner hat nur eine gute Antwort
  let praxisAn = $state(localStorage.getItem('an-praxis') === '1');
  let praxis = $state<Record<string, PraxisErgebnis>>({});
  let praxisFen = '';
  let praxisSatz = '';
  const PRAXIS_TIEFE = 14;
  $effect(() => {
    const f = fen;
    if (f !== praxisFen) {
      praxisFen = f;
      praxisSatz = '';
      praxis = {};
    }
    if (!praxisAn || !on || !lines[0] || pos.isEnd()) return;
    if (lines[0].depth < PRAXIS_TIEFE && (limit === null || limit === 'frei')) return;
    const k = kandidaten(f, lines);
    if (k.length < 2) return;
    const satz = k.join(' ');
    if (satz === praxisSatz) return;
    praxisSatz = satz;
    praxisRechnen(f, k, (u, e) => {
      if (f === fen) praxis = { ...praxis, [u]: e };
    }).catch(() => {}); // Stockfish ausgefallen: steht schon da
  });
  $effect(() => {
    if (!praxisAn) praxisStop();
  });
  onDestroy(praxisStop);
  function praxisUmschalten() {
    praxisAn = !praxisAn;
    localStorage.setItem('an-praxis', praxisAn ? '1' : '0');
    praxisSatz = '';
  }
  const praxisText = (e: PraxisErgebnis) => (e.gut >= 5 && e.legal > 5 ? '5+' : String(e.gut));

  const pvSan = (l: EngineLine) => {
    try {
      // wie im alten Programm: Zugnummer nur vorn, dann die Züge (auf Deutsch mit S, L, T, D)
      const p = pos.clone();
      const sans: string[] = [];
      for (const u of l.pv.slice(0, 10)) {
        const m = parseUci(u);
        if (!m || !p.isLegal(m)) break;
        sans.push(zeigeSan(makeSan(p, m)));
        p.play(m);
      }
      return (pos.turn === 'white' ? `${pos.fullmoves}. ` : `${pos.fullmoves}… `) + sans.join(' ');
    } catch {
      return l.pv.join(' ');
    }
  };
</script>

<section class="panel">
  <header>
    <h2>{t('an.engine')}</h2>
    <label title={t('an.sfToggle')}><input type="checkbox" bind:checked={on} /></label>
    {#if on && lines[0]}<span class="muted depth" title={lines[0].cloud ? t('an.cloudT') : undefined}>{lines[0].cloud ? 'Lichess · ' : ''}{t('an.depth')} {lines[0].depth}</span>{/if}
    <!-- Leon 20.12.: die kleinen Einstellungen hinter einem Zahnrad -->
    <span class="sf-menu">
      <Menu label={t('an.sfEinst')} oben ord={4} bind:open={einstOffen}>
        <div class="sf-einst">
          {#if limit !== null}
            <label title={t('an.limTitle')}>{t('an.limL')}
              <select class="small" bind:value={limit}>
                {#each LIMITS as [v, k]}<option value={v}>{limLabel(v, k)}</option>{/each}
              </select>
            </label>
          {/if}
          <label title={t('an.linienT')}>{t('an.linienL')}
            <select class="small" value={opt.sf_linien || 3} onchange={(e) => saveOptionen({ ...opt, sf_linien: +e.currentTarget.value })}>
              {#each [1, 2, 3, 4, 5] as n}<option value={n}>{t(n === 1 ? 'an.linie1' : 'an.linienN', { n })}</option>{/each}
            </select>
          </label>
          <label title={t('op.cloudH')}><input type="checkbox" checked={opt.sf_cloud} onchange={() => saveOptionen({ ...opt, sf_cloud: !opt.sf_cloud })} /> {t('an.cloudL')}</label>
          <label title={t('an.wdlT')}><input type="checkbox" checked={!!opt.sf_wdl} onchange={() => saveOptionen({ ...opt, sf_wdl: !opt.sf_wdl })} /> {t('an.wdlL')}</label>
          <label title={t('an.praxisT')}><input type="checkbox" checked={praxisAn} onchange={praxisUmschalten} /> {t('an.praxis')}</label>
          <label title={t('an.drohT', { k: TB.zeige(TB.belegung('bedrohung'), i18n.lang === 'en') })}><input type="checkbox" bind:checked={anzeige.bedrohungAn} /> {t('an.droh')}</label>
        </div>
      </Menu>
    </span>
  </header>
  {#if !ready}
    {#if ausfall}
      <p class="muted" role="alert">{ausfall}</p>
      <button type="button" class="small" onclick={engineLaden}>{t('an.nochmal')}</button>
    {:else}<p class="muted">{t('an.loading')}</p>{/if}
  {:else if on}
    <ol>
      {#each lines as l (l.multipv)}
        <li>
          <button class="score" onclick={() => onplay?.(parseUci(l.pv[0])!)}>{formatScore(l)}</button>
          {#if opt.sf_wdl}
            {@const w = gewinnChance(l)}
            <span class="wdl-z" title={w.t}>{w.p} %</span>
          {/if}
          {#if praxisAn && praxis[l.pv[0]]}
            {@const e = praxis[l.pv[0]]}
            <span class="antw" class:einzig={e.gut === 1 && e.legal > 1} title={t(e.gut === 1 && e.legal > 1 ? 'an.praxisEinzig' : 'an.praxisN', { n: praxisText(e) })}>{praxisText(e)}</span>
          {/if}
          <span class="pv">{pvSan(l)}</span>
        </li>
      {/each}
    </ol>
  {/if}
  {#if steine <= 7 && !pos.isEnd()}
    <div class="tb">
      <div class="tb-kopf">
        <b>{t('tb.titel')}</b>
        {#if tb}<span class={katKlasse(tb.category)}>{kat(tb.category)}</span> <span class="muted">{dtx(tb)}</span>
        {:else if tbLaedt}<span class="muted">{t('ex.loading')}</span>
        {:else}<span class="muted">{t('tb.fehlt')}</span>{/if}
      </div>
      {#if tb?.moves?.length}
        <ul>
          {#each tb.moves.slice(0, 8) as m (m.uci)}
            <li>
              <button class="tb-zug" onclick={() => onplay?.(parseUci(m.uci)!)}>{zeigeSan(m.san)}</button>
              <span class={katKlasse(m.category, true)}>{kat(m.category, true)}</span>
              <span class="muted">{dtx(m)}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}
</section>

<svelte:window ononline={() => ausfall && setTimeout(engineLaden, 500)} onkeydown={tasteDroh} />

<style>
  .sf-menu {
    margin-left: auto;
  }
  .sf-einst {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 13px;
    min-width: 220px;
  }
  .sf-einst label {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }
  .sf-einst label:has(input[type='checkbox']) {
    justify-content: flex-start;
  }
  header {
    display: flex;
    gap: 8px 8px;
    align-items: center;
    flex-wrap: wrap;
    min-width: 0;
  }
  h2 {
    font-size: 15px;
    margin: 0;
  }
  /* so dicht wie die Datenbankzeilen (Leon 13.12.) */
  ol {
    list-style: none;
    padding: 0;
    margin: 8px 0 0;
    font-size: 13px;
  }
  li {
    display: flex;
    gap: 8px;
    padding: 1px 0;
    align-items: center;
    line-height: 20px;
  }
  .depth {
    margin-left: auto;
  }
  select.small {
    font-size: 12px;
    padding: 1px 20px 1px 6px;
    background-position: calc(100% - 10px) 55%, calc(100% - 6px) 55%;
  }
  .score {
    min-width: 52px;
    padding: 0 4px;
    font-size: 12.5px;
    line-height: 18px;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .wdl-z {
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    color: var(--muted, #666);
    margin-right: 8px;
    white-space: nowrap;
  }
  .pv {
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .droh {
    font-size: 12px;
    padding: 1px 8px;
  }
  .droh.praxis-an {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text);
  }
  .antw {
    min-width: 22px;
    text-align: center;
    font-size: 11px;
    line-height: 16px;
    border-radius: 8px;
    border: 1px solid var(--line);
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .antw.einzig {
    background: #2e7d32;
    border-color: #2e7d32;
    color: #fff;
    font-weight: 700;
  }
  .droh.akt {
    background: #c62828;
    border-color: #c62828;
    color: #fff;
  }
  .tb {
    margin-top: 8px;
    border-top: 1px solid var(--line);
    padding-top: 8px;
    font-size: 13px;
  }
  .tb-kopf {
    display: flex;
    gap: 8px;
    align-items: baseline;
  }
  .tb ul {
    list-style: none;
    padding: 0;
    margin: 8px 0 0;
  }
  .tb li {
    display: flex;
    gap: 8px;
    align-items: baseline;
    padding: 1px 0;
  }
  .tb-zug {
    min-width: 62px;
    font-weight: 600;
  }
  .tb-g {
    color: #2e7d32;
    font-weight: 600;
  }
  .tb-v {
    color: #c62828;
    font-weight: 600;
  }
  .tb-r {
    color: var(--muted);
    font-weight: 600;
  }
</style>
