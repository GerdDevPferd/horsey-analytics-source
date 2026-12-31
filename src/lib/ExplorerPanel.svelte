<script lang="ts">
  import LichessLogo from './LichessLogo.svelte';
  import { fehlerText } from './netz';
  import type { Position } from 'chessops/chess';
  import { makeFen } from 'chessops/fen';
  import { parseUci } from 'chessops/util';
  import type { Move } from 'chessops/types';
  import { explore, explorerFilter, saveExplorerFilter, NeedsLogin, SPEEDS, RATINGS, masterGames, masterPgn, type ExplorerResult, type MasterGame } from './explorer.svelte';
  import { makeSan, parseSan } from 'chessops/san';
  import { parsePgn, startingPosition } from 'chessops/pgn';
  import { makeUci } from 'chessops/util';
  import { openInAnalysis } from './analysis';
  import { message } from './dialog.svelte';
  import { lichess, login } from './lichess.svelte';
  import { t, zeigeSan } from './i18n.svelte';
  import { eigeneZuege, EIGENE_MAX_PLY } from './eigene';
  import { eroeffnungsTabelle } from './eroeffnungsTabelle';
  import { epd } from './trainer';
  import { opt, saveOptionen } from './options.svelte';
  import { quoten, type Quote } from './fehlerquote';
  import { schlaf } from './takt.svelte';
  import { istAktiv } from './ansicht.svelte';

  interface Props {
    pos: Position;
    /** Züge, die schon im Repertoire stehen (SAN ohne +/#), werden markiert. */
    known?: string[];
    onplay?: (m: Move) => void;
    /** Maus über einem Datenbank-Zug (UCI) bzw. null beim Verlassen – zeigt ihn als Pfeil (Leon, 09.12.) */
    onhover?: (uci: string | null) => void;
    /** Musterpartien von selbst aufklappen (am Ende deiner Linie) */
    musterAuto?: boolean;
    /** Musterpartie öffnen (Standard: neuer Tab im Analysebrett) */
    onmaster?: (startFen: string, ucis: string[], bis: number, name: string, dreh: boolean) => void;
    /** Farbe der Datei: dann lässt sich als Quelle auch „Meine Partien“ wählen (Editor) */
    farbe?: 'white' | 'black';
    /** Schlüssel, unter dem An/Aus und Quelle gemerkt werden (alt: ed, an, st) */
    ls?: string;
    /** Quelle von außen festgelegt (Umschalter im Tab „Züge“, Leon 15.12.): dann ohne eigene Auswahl */
    quelleFest?: 'l' | 'm' | 'muster';
  }
  let { pos, known = [], onplay, onhover, musterAuto = false, onmaster, farbe, ls = 'ed', quelleFest }: Props = $props();

  // An/Aus und Quelle (Lichess-Datenbank / Meine Partien) wie im alten Programm je Ansicht gemerkt
  const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* egal */ } };
  // svelte-ignore state_referenced_locally
  let an = $state(lsGet(ls + '-db') !== '0');
  // svelte-ignore state_referenced_locally
  let quelle = $state(lsGet(ls + '-dbq') === 'm' ? 'm' : 'l');
  const eigen = $derived((quelleFest ?? quelle) === 'm' && !!farbe);
  // Leon 19.12.: Musterpartien als eigener Tab (Umschalter Datenbank | Meine Partien | Maia | Musterpartien);
  // mit festem Umschalter stehen sie nicht mehr unter der Datenbank
  const nurMuster = $derived(quelleFest === 'muster');
  const musterUnten = $derived(!quelleFest);

  // ---- Musterpartien (wie im alten Programm: aufklappbar, Zustand gemerkt, am Linien-Ende von selbst offen)
  let musterOffen = $state((() => { try { return localStorage.getItem('muster-offen') === '1'; } catch { return false; } })());
  let muster = $state<MasterGame[] | null>(null);
  let musterFehler = $state('');
  const offen = $derived(nurMuster || (musterUnten && (musterOffen || musterAuto)));
  $effect(() => {
    const f = fen;
    const p = pos;
    muster = null;
    musterFehler = '';
    if (!offen || !an || eigen) return;
    let cancelled = false;
    masterGames(f, (u) => makeSan(p, parseUci(u)!))
      .then((m) => { if (!cancelled) muster = m; })
      .catch((e) => { if (!cancelled) musterFehler = e instanceof NeedsLogin ? t('ex.login') : fehlerText(e, 'Lichess'); });
    return () => { cancelled = true; };
  });
  function toggleMuster(e: Event) {
    const o = (e.currentTarget as HTMLDetailsElement).open;
    if (musterAuto) return;
    musterOffen = o;
    try { localStorage.setItem('muster-offen', o ? '1' : '0'); } catch { /* egal */ }
  }
  async function openMaster(g: MasterGame) {
    try {
      const { pgn, name } = await masterPgn(g.id);
      const game = parsePgn(pgn)[0];
      const p = startingPosition(game.headers).unwrap();
      const ucis: string[] = [];
      for (const n of game.moves.mainline()) {
        const m = parseSan(p, n.san);
        if (!m) break;
        ucis.push(makeUci(m));
        p.play(m);
      }
      const bis = (pos.fullmoves - 1) * 2 + (pos.turn === 'black' ? 1 : 0);
      const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
      (onmaster ?? ((s, u, b, n, d) => openInAnalysis(s, u, b, n, d)))(start, ucis, bis, name, pos.turn === 'black');
    } catch (e) {
      message(fehlerText(e, 'Lichess'));
    }
  }

  let result = $state<ExplorerResult | null>(null);
  let error = $state('');
  let needsLogin = $state(false);
  let loading = $state(false);
  let showFilter = $state(false);

  const fen = $derived(makeFen(pos.toSetup()));
  // Eröffnungsname für den Studien-Link in jeder Ansicht (Leon 13.12.): Lichess-Antwort, sonst Lichess-Eröffnungsliste;
  // ohne eigenen Namen gilt der zuletzt bekannte weiter (tiefere Stellung derselben Eröffnung), am Anfang keiner
  let tabelle = $state.raw<Record<string, string> | null>(null);
  let letzterName = '';
  const eroeffnung = $derived.by(() => {
    if (pos.fullmoves <= 1 && pos.turn === 'white') return (letzterName = '');
    const n = result?.opening?.name ?? tabelle?.[epd(pos)];
    if (n) letzterName = n;
    return letzterName;
  });
  $effect(() => {
    if (eigen && !tabelle) eroeffnungsTabelle().then((x) => (tabelle = x)).catch(() => {});
  });
  const total = (r: { white: number; draws: number; black: number }) => r.white + r.draws + r.black;
  const pct = (a: number, n: number) => (n ? Math.round((a * 100) / n) : 0);
  // Leon 20.12.: Milliarden-Zahlen machten die Liste breiter als die Spalte → ab 10 Mio. kurz (1,6 Mrd.)
  const fmt = (n: number) =>
    n >= 1e7 ? new Intl.NumberFormat(navigator.language, { notation: 'compact', maximumFractionDigits: n >= 1e9 ? 2 : 1 }).format(n) : n.toLocaleString(navigator.language);

  $effect(() => {
    const f = fen;
    const p = pos;
    // Filter als Abhängigkeit lesen, damit eine Änderung neu lädt
    void explorerFilter.db, explorerFilter.speeds.length, explorerFilter.ratings.length, lichess.token;
    const e = eigen;
    const fb = farbe;
    let cancelled = false;
    onhover?.(null);
    result = null;
    error = '';
    needsLogin = false;
    if (!an) {
      loading = false;
      return;
    }
    loading = true;
    const timer = setTimeout(async () => {
      try {
        let r: ExplorerResult | null;
        if (e) {
          r = await eigeneZuege(p, fb!);
          if (!r) throw new Error(t('ex.keineEigenen'));
        } else r = await explore(f);
        if (!cancelled) result = r;
      } catch (e) {
        if (cancelled) return;
        result = null;
        if (e instanceof NeedsLogin) needsLogin = true;
        else error = fehlerText(e, 'Lichess');
      } finally {
        if (!cancelled) loading = false;
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  // Fehlerquote (Leon 29.12.): kommt nach und nach, sobald die Stellung kurz steht
  const ansichtAktiv = istAktiv();
  let kasten = $state<HTMLElement>();
  let fehler = $state<Record<string, Quote | null>>({});
  $effect(() => {
    const r = result;
    const f = fen;
    fehler = {};
    if (!r || eigen || nurMuster || !opt.ex_fehler || !ansichtAktiv()) return;
    let weg = false;
    const uhr = setTimeout(async () => {
      // am Handy zugeklappt: erst fragen, wenn die Tabelle zu sehen ist
      while (!kasten?.offsetParent) {
        await schlaf(500);
        if (weg) return;
      }
      quoten(f, r, () => weg, (u, q) => (fehler = { ...fehler, [u]: q })).catch(() => {}); // z. B. Lichess bremst: dann fehlen die Zahlen
    }, 700);
    return () => {
      weg = true;
      clearTimeout(uhr);
    };
  });
  const fehlerT = (q: Quote) => t('ex.fehlerZ', { p: Math.round(q.q * 100), n: fmt(q.n) }) + (q.zug ? ' ' + t('ex.fehlerH', { zug: zeigeSan(q.zug), p: Math.round(q.anteil! * 100) }) : '');

  function toggle<T>(list: T[], v: T): T[] {
    return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  }
  function changed() {
    saveExplorerFilter();
  }
  const strip = (s: string) => s.replace(/[+#!?]/g, '');
  const kurzDatum = (ms: number) => {
    const d = new Date(ms);
    const jetzt = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return d.getFullYear() === jetzt.getFullYear() ? `${String(d.getDate()).padStart(2, '0')}.${mm}.` : `${mm}/${String(d.getFullYear()).slice(2)}`;
  };
</script>

<section class="panel" bind:this={kasten}>
  <header>
    {#if quelleFest}
      <h2>{quelleFest === 'm' ? t('ex.meine') : quelleFest === 'muster' ? t('ex.muster') : t('ex.title')}</h2>
    {:else if farbe}
      <select class="quelle" title={t('ex.quelleT')} bind:value={quelle} onchange={() => lsSet(ls + '-dbq', quelle)}>
        <option value="l">{t('ex.title')}</option>
        <option value="m">{t('ex.meine')}</option>
      </select>
    {:else}
      <h2>{t('ex.title')}</h2>
    {/if}
    <input type="checkbox" class="an" title={t('ex.anT')} bind:checked={an} onchange={() => lsSet(ls + '-db', an ? '1' : '0')} />
    {#if !eigen && !nurMuster}<button class="small" onclick={() => (showFilter = !showFilter)}>{t('ex.filter')} ▾</button>{/if}
    {#if loading}<span class="muted">…</span>{/if}
    <!-- Partienzahl und Studien-Link übereinander (Leon 13.12.), Studien in jeder Datenbank-Ansicht -->
    <span class="kopf-r">
      {#if result && !needsLogin && !error}<span class="muted total" title={eigen ? t(farbe === 'white' ? 'ex.meineW' : 'ex.meineS', { n: EIGENE_MAX_PLY / 2 }) : ''}><span>{fmt(total(result))}</span> <span class="einheit">{t('ex.games')}</span></span>{/if}
      {#if eroeffnung}<a class="studien" href={`https://lichess.org/study/search?q=${encodeURIComponent(eroeffnung)}`} target="_blank" rel="noopener" title={t('ex.studienT')}><LichessLogo size={11} /> {t('ex.studien')}</a>{/if}
    </span>
  </header>

  {#if showFilter && !eigen && an}
    <div class="filter">
      <div>
        <label><input type="radio" bind:group={explorerFilter.db} value="lichess" onchange={changed} /> Lichess</label>
        <label><input type="radio" bind:group={explorerFilter.db} value="masters" onchange={changed} /> {t('ex.masters')}</label>
      </div>
      {#if explorerFilter.db === 'lichess'}
        <div>
          {#each SPEEDS as s}
            <label><input type="checkbox" checked={explorerFilter.speeds.includes(s)} onchange={() => { explorerFilter.speeds = toggle(explorerFilter.speeds, s); changed(); }} /> {t(`ex.${s}` as never)}</label>
          {/each}
        </div>
        <div>
          {#each RATINGS as r}
            <label><input type="checkbox" checked={explorerFilter.ratings.includes(r)} onchange={() => { explorerFilter.ratings = toggle(explorerFilter.ratings, r); changed(); }} /> {r}</label>
          {/each}
        </div>
      {/if}
      <div>
        <label title={t('ex.fehlerT')}><input type="checkbox" checked={opt.ex_fehler} onchange={() => saveOptionen({ ...opt, ex_fehler: !opt.ex_fehler })} /> {t('ex.fehlerL')}</label>
      </div>
    </div>
  {/if}

  {#snippet musterTabelle()}
    {#if musterFehler}<p class="muted">{musterFehler}</p>
    {:else if !muster}<p class="muted">{t('ex.loading')}</p>
    {:else if !muster.length}<p class="muted">{t('ex.noMuster')}</p>
    {:else}
      <table class="mt">
        <tbody>
          {#each muster as g (g.id)}
            <tr title={t('ex.musterK')} onclick={() => openMaster(g)}>
              <td class="san">{zeigeSan(g.zug)}</td>
              <td class="spieler">{g.w}{#if g.we} <span class="muted">{g.we}</span>{/if} – {g.b}{#if g.be} <span class="muted">{g.be}</span>{/if}</td>
              <td class="num kurz">{g.erg}</td>
              <td class="num kurz">{g.jahr}</td>
              <td class="num li"><a href={`https://lichess.org/${g.id}`} target="_blank" rel="noopener" title="Lichess" onclick={(e) => e.stopPropagation()}><LichessLogo size={12} /></a></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/snippet}

  {#if nurMuster && an}
    {@render musterTabelle()}
  {:else if needsLogin}
    <p class="muted">{t('ex.login')}</p>
    <button class="primary" onclick={login}>{t('set.login')}</button>
  {:else if error}
    <p class="error">{error}</p>
  {:else if result}
    {#if result.moves.length === 0}
      <p class="muted">{eigen ? t('ex.keinE') : t('ex.none')}</p>
    {:else}
      <table>
        {#if eigen}
          <thead><tr><th></th><th></th><th></th><th class="num" title={t('ex.perfK')}>{t('ex.perf')}</th><th class="num" title={t('ex.zuletztT')}>{t('ex.zuletzt')}</th><th></th></tr></thead>
        {:else if opt.ex_fehler}
          <thead><tr><th></th><th></th><th></th><th class="num" title={t('ex.fehlerT')}>{t('ex.fehler')}</th><th></th></tr></thead>
        {/if}
        <tbody>
          {#each result.moves as m (m.uci)}
            {@const n = total(m)}
            <tr class:known={known.includes(strip(m.san))} onclick={() => { onhover?.(null); onplay?.(parseUci(m.uci)!); }} onmouseenter={() => onhover?.(m.uci)} onmouseleave={() => onhover?.(null)}>
              <td class="san">{zeigeSan(m.san)}</td>
              <td class="num">{pct(n, total(result))}%</td>
              <td class="num" title={n.toLocaleString(navigator.language)}>{fmt(n)}</td>
              {#if eigen}
                <td class="num perf" title={m.perf ? t('ex.perfT', { p: m.perf, g: m.gegnerSchnitt ?? '–' }) : ''}>{m.perf ?? '–'}</td>
                <td class="num zul" title={t('ex.zuletztT')}>{m.zuletzt ? kurzDatum(m.zuletzt) : ''}</td>
              {:else if opt.ex_fehler}
                {@const q = fehler[m.uci]}
                <td class="num fq" class:viel={q && q.q >= 0.2} title={q ? fehlerT(q) : ''}>{q ? Math.round(q.q * 100) + '%' : ''}</td>
              {/if}
              <td class="bar">
                <div class="wdl" title={`${pct(m.white, n)} / ${pct(m.draws, n)} / ${pct(m.black, n)}`}>
                  <span class="w" style:width="{pct(m.white, n)}%">{pct(m.white, n) >= 12 ? pct(m.white, n) + '%' : ''}</span>
                  <span class="d" style:width="{pct(m.draws, n)}%">{pct(m.draws, n) >= 12 ? pct(m.draws, n) + '%' : ''}</span>
                  <span class="b" style:width="{pct(m.black, n)}%">{pct(m.black, n) >= 12 ? pct(m.black, n) + '%' : ''}</span>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    {#if !eigen && musterUnten}<details class="muster" open={offen} ontoggle={toggleMuster}>
      <summary title={t('ex.musterT')}>{t('ex.muster')}</summary>
      {@render musterTabelle()}
    </details>{/if}
    {#if result.opening}<div class="opening"><span title={t('ex.openingT')}>{result.opening.name}</span></div>{/if}
  {/if}
</section>

<style>
  header {
    display: flex;
    gap: 16px;
    align-items: baseline;
  }
  h2 {
    font-size: 15px;
    margin: 0;
  }
  .quelle {
    font: inherit;
    font-size: 15px;
    font-weight: 600;
    border: none;
    background: transparent;
    color: inherit;
    padding: 0;
    cursor: pointer;
  }
  .an {
    margin: 0;
    align-self: center;
  }
  .small {
    padding: 1px 8px;
    font-size: 12px;
  }
  .filter {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 8px 0;
    font-size: 13px;
  }
  .filter label {
    margin-right: 8px;
    white-space: nowrap;
  }
  .kopf-r {
    margin-left: auto;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    line-height: 1.25;
  }
  .studien {
    font-size: 11.5px;
    text-decoration: none;
    white-space: nowrap;
    color: var(--accent);
  }
  .opening {
    font-size: 12px;
    color: var(--muted);
    border-top: 1px solid var(--line);
    margin-top: 8px;
    padding-top: 4px;
  }
  th {
    font-size: 11px;
    font-weight: 500;
    color: var(--muted);
    padding: 0 4px 2px;
  }
  .fq {
    width: 44px;
  }
  .fq.viel {
    color: var(--accent);
    font-weight: 600;
  }
  .perf,
  .zul {
    font-size: 12px;
    color: var(--muted);
    white-space: nowrap;
  }
  .total {
    font-size: 12px;
    white-space: nowrap;
  }
  .muster {
    margin-top: 8px;
    font-size: 13px;
  }
  .muster summary {
    cursor: pointer;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    margin-top: 8px;
  }
  /* Leon 19.12.: Tabellen passen in die Spalte statt waagerecht zu scrollen */
  section.panel {
    container-type: inline-size;
    min-width: 0;
  }
  table.mt {
    table-layout: fixed;
  }
  table.mt .san {
    width: 52px;
  }
  table.mt .kurz {
    width: 44px;
  }
  table.mt .li {
    width: 22px;
  }
  .spieler {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  @container (max-width: 480px) {
    .total .einheit {
      display: block;
      text-align: right;
    }
  }
  @container (max-width: 360px) {
    .san {
      width: 52px;
    }
    .num {
      width: 40px;
      padding-left: 2px;
      padding-right: 2px;
    }
    .fq,
    .perf,
    .zul {
      display: none;
    }
    th.num {
      display: none;
    }
  }
  tr {
    cursor: pointer;
  }
  tr:hover {
    background: var(--accent-soft);
  }
  tr.known .san {
    font-weight: 700;
    color: var(--accent);
  }
  td {
    padding: 3px 4px;
  }
  .san {
    width: 64px;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    width: 56px;
  }
  .wdl {
    display: flex;
    height: 16px;
    border-radius: 3px;
    overflow: hidden;
    font-size: 10px;
    line-height: 16px;
    border: 1px solid var(--line);
  }
  .wdl span {
    text-align: center;
    overflow: hidden;
  }
  .w {
    background: #fff;
    color: #333;
  }
  .d {
    background: #a0a0a0;
    color: #fff;
  }
  .b {
    background: #333;
    color: #fff;
  }
</style>
