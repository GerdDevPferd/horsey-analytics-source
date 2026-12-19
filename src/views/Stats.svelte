<script lang="ts">
  import { starte } from '../lib/prozesse.svelte';
  // Repertoire › Auswertung (wie seite_repstat im alten Programm).
  import { onMount, onDestroy } from 'svelte';
  import { t, zeigeSan } from '../lib/i18n.svelte';
  import FilterMenu from '../lib/FilterMenu.svelte';
  import { rbEinst, rbFarbe, loadBuilder, filterText as rbFilterText, type RbFilter } from '../lib/builder.svelte';
  import { i18n } from '../lib/i18n.svelte';
  import { get, set, del } from '../lib/db';
  import { folder, chooseFolder } from '../lib/files.svelte';
  import { loadAll } from '../lib/repertoires';
  import { lichess, login } from '../lib/lichess.svelte';
  import { explore, peek, NeedsLogin, RateLimited, type ExplorerResult } from '../lib/explorer.svelte';
  import { openInEditor } from '../lib/nav';
  import { moveText } from '../lib/check';
  import * as S from '../lib/stats';
  import { eigeneZuege } from '../lib/eigene';
  import { Chess } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';
  import type { Color } from '../lib/games';

  interface Settings {
    nZug: number;
    ziel: number;
    zielZug: number;
    median: boolean;
    covQuelle?: 'db' | 'eigene';
  }
  // Leon 15.12.: Abdeckungsziel standardmäßig 50 % bis Zug 4
  let st = $state<Settings>({ nZug: 8, ziel: 50, zielZug: 4, median: false, covQuelle: 'db' });
  let bs = $state.raw<S.FileBasis[]>([]);
  let stats = $state.raw(new Map<string, ExplorerResult>());
  let missing = $state.raw<string[]>([]);
  let loading = $state(true);
  let fetching = $state(false);
  let fetchText = $state('');
  let error = $state('');
  let fileSel = $state('');
  let gen = 0;
  // eigener Filter der Auswertung (EINST rs_db_filter); ohne eigene Wahl wie unter „Neue Stellungen“
  let rsFilter = $state<RbFilter | null>(null);
  const filt = (): RbFilter => $state.snapshot(rsFilter ?? rbEinst.filter) as RbFilter;
  let zEin = $state({ ziel: 50, zug: 4 });

  const saveSt = () => set('stats-settings', $state.snapshot(st));

  async function prepare() {
    loading = true;
    error = '';
    await loadBuilder();
    // Farbe wie unter Stellungen (⇄ von Hand korrigiert geht vor)
    const reps = (await loadAll()).map((r) => (rbFarbe(r) === r.color ? r : { ...r, color: rbFarbe(r) }));
    bs = S.basis([...reps.filter((r) => r.color === 'white'), ...reps.filter((r) => r.color === 'black')]);
    await refreshStats();
    loading = false;
  }
  async function refreshStats() {
    const need = S.needed(bs, st.nZug, st.zielZug);
    const m = new Map<string, ExplorerResult>();
    const miss: string[] = [];
    await Promise.all(
      need.map(async (fen) => {
        const r = await peek(fen, filt());
        if (r) m.set(fen, r);
        else miss.push(fen);
      }),
    );
    stats = m;
    missing = miss;
    await refreshEigene();
  }
  // Abdeckungsziel „nach meinen Partien“: Gegnerzüge mit ihrem Anteil in deinen eigenen Partien
  let eigene = $state.raw<Map<string, ExplorerResult | null>>(new Map());
  async function refreshEigene() {
    if (st.covQuelle !== 'eigene') return;
    const m = new Map<string, ExplorerResult | null>();
    for (const fen of S.needed(bs, st.nZug, st.zielZug)) {
      const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
      for (const c of ['white', 'black'] as Color[]) m.set(c + '|' + fen, await eigeneZuege(pos, c));
    }
    eigene = m;
  }
  async function quelleSetzen(q: 'db' | 'eigene') {
    st.covQuelle = q;
    saveSt();
    await refreshEigene();
  }
  onMount(async () => {
    const s = await get<Partial<Settings>>('stats-settings');
    if (s) Object.assign(st, s);
    zEin = { ziel: st.ziel, zug: st.zielZug };
    await loadBuilder();
    rsFilter = (await get<RbFilter>('rs-filter')) ?? null;
    if (folder.status === 'ready') prepare();
    else loading = false;
  });
  $effect(() => {
    if (folder.status === 'ready' && !bs.length && !loading) prepare();
  });
  async function filterSetzen(f: RbFilter | null) {
    cancel();
    rsFilter = f;
    if (f) await set('rs-filter', f);
    else await del('rs-filter');
    await refreshStats();
  }
  onDestroy(() => gen++);

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function fetchMissing() {
    const my = ++gen;
    fetching = true;
    error = '';
    const todo = [...missing];
    const m = new Map(stats);
    const pr = starte(t('pr.zahlen'), cancel);
    try {
      for (let i = 0; i < todo.length && my === gen; i++) {
        fetchText = t('rs.fetching', { i: i + 1, n: todo.length });
        pr.status(fetchText);
        for (;;) {
          try {
            m.set(todo[i], await explore(todo[i], filt()));
            break;
          } catch (e) {
            if (!(e instanceof RateLimited)) throw e;
            fetchText = t('pg.wait');
            for (let k = 0; k < 60 && my === gen; k++) await sleep(1000);
            if (my !== gen) break;
          }
        }
        if (i % 20 === 19) {
          stats = new Map(m);
          missing = todo.slice(i + 1);
        }
      }
      pr.fertig(my === gen ? t('rs.fetching', { i: todo.length, n: todo.length }) : t('pr.abgebrochen'));
    } catch (e) {
      error = e instanceof NeedsLogin ? t('rs.needLogin') : String((e as Error).message ?? e);
      pr.fehler(error);
    } finally {
      if (my === gen) {
        stats = m;
        missing = todo.filter((f) => !m.has(f));
        fetching = false;
        fetchText = '';
      }
    }
  }
  function cancel() {
    gen++;
    fetching = false;
    fetchText = '';
    missing = missing.filter((f) => !stats.has(f));
  }

  const statOf: S.StatOf = (fen) => stats.get(fen) ?? null;
  const covQ = $derived<S.CovQuelle | null>(st.covQuelle === 'eigene' ? { of: (fen, c) => eigene.get(c + '|' + fen) ?? null, min: S.MIN_EIGENE } : null);
  const res = $derived(bs.length ? S.evaluate(bs, statOf, st.nZug, st.zielZug, covQ) : null);
  const files = $derived(res?.files ?? []);
  // Startseite › Repertoire zeigt die Abdeckung je Farbe (Leon 15.12.): nach jeder fertigen Rechnung merken
  let abdGemerkt = '';
  $effect(() => {
    if (!res || fetching || missing.length) return;
    const w = res.colorCov.find((c) => c.color === 'white')?.cov.value ?? null;
    const b = res.colorCov.find((c) => c.color === 'black')?.cov.value ?? null;
    if (w === null && b === null) return;
    const sig = JSON.stringify([w, b, st.ziel, st.zielZug]);
    if (sig === abdGemerkt) return;
    abdGemerkt = sig;
    set('start-abdeckung', { zeit: Date.now(), w, b, ziel: st.ziel, zug: st.zielZug });
  });
  const allGames = $derived.by(() => {
    const r = stats.get('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    return r ? r.white + r.draws + r.black : 0;
  });
  const gaps = $derived(files.flatMap((f) => f.cov.gaps.map((g) => ({ g, f }))).sort((a, b) => b.g.mass - a.g.mass).slice(0, 60));

  // Tabellen sortieren
  type LineKey = 'moves' | 'rarest' | 'product' | 'afterN' | 'end';
  let lSort = $state<{ k: LineKey; asc: boolean }>({ k: 'afterN', asc: false });
  type MoveKey = 'share' | 'typical' | 'rank' | 'total';
  let mSort = $state<{ k: MoveKey; asc: boolean }>({ k: 'share', asc: true });
  const cmp = (a: number | null, b: number | null, asc: boolean) => {
    if (a === null) return b === null ? 0 : 1;
    if (b === null) return -1;
    return asc ? a - b : b - a;
  };
  const lines = $derived(
    (res?.lines ?? []).filter((l) => !l.short && (!fileSel || l.file === fileSel)).sort((a, b) => cmp(a[lSort.k], b[lSort.k], lSort.asc)).slice(0, 300),
  );
  const shortCount = $derived((res?.lines ?? []).filter((l) => l.short).length);
  const moves = $derived((res?.moves ?? []).filter((m) => !fileSel || m.file === fileSel).sort((a, b) => cmp(a[mSort.k], b[mSort.k], mSort.asc)).slice(0, 300));
  function sortL(k: LineKey) {
    lSort = { k, asc: lSort.k === k ? !lSort.asc : false };
  }
  function sortM(k: MoveKey) {
    mSort = { k, asc: mSort.k === k ? !mSort.asc : k === 'share' || k === 'typical' };
  }
  const arrow = (on: boolean, asc: boolean) => (on ? (asc ? ' ▲' : ' ▼') : '');

  // Stellungen je Zug (Grafik)
  const COLORS = ['#2f6fd6', '#e0a43a', '#58a86f', '#c2185b', '#7e57c2', '#00838f', '#8d6e63', '#9e9e9e'];
  const maxMove = $derived(Math.min(40, Math.max(0, ...bs.flatMap((f) => [...f.perMove.keys()]))));
  const maxCount = $derived(Math.max(1, ...bs.flatMap((f) => [...f.perMove.values()])));
  const W = 880;
  const H = 200;
  const PAD = { l: 40, r: 10, t: 10, b: 24 };
  const xOf = (n: number) => PAD.l + ((n - 1) / Math.max(1, maxMove - 1)) * (W - PAD.l - PAD.r);
  const yOf = (v: number) => H - PAD.b - (v / maxCount) * (H - PAD.t - PAD.b);
  const ticks = $derived.by(() => {
    const step = Math.pow(10, Math.floor(Math.log10(maxCount)));
    const s = maxCount / step > 5 ? step * 2 : maxCount / step > 2 ? step : step / 2;
    const out: number[] = [];
    for (let v = 0; v <= maxCount; v += Math.max(1, s)) out.push(v);
    return out;
  });
  let hover = $state<number | null>(null);

  const loc = () => navigator.language;
  const pz = (v: number | null) => (v === null ? '–' : v > 0 && v < 0.005 ? '<1 %' : `${Math.round(v * 100)} %`);
  const num = (v: number | null) => (v === null ? '–' : v.toLocaleString(loc()));
  const dec = (v: number) => v.toLocaleString(loc(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const icon = (c: Color) => (c === 'white' ? '♔' : '♚');
  const open = (c: Color, weg: string[]) => openInEditor(c, S.sansOf(weg));
  const deText = (weg: string[]) => moveText(S.sansOf(weg).map(zeigeSan));
  function lineHtml(weg: string[], mark: number | null) {
    const sans = S.sansOf(weg).map(zeigeSan);
    return moveText(sans)
      .split(' ')
      .map((x, i) => {
        const e = x.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        return i === mark ? `<b>${e}</b>` : e;
      })
      .join(' ');
  }
  async function setZiel() {
    saveSt();
    await refreshStats();
  }
  async function zielAnwenden(e: SubmitEvent) {
    e.preventDefault();
    st.ziel = Math.max(1, Math.min(100, Math.round(zEin.ziel || 50)));
    st.zielZug = Math.max(2, Math.min(30, Math.round(zEin.zug || 4)));
    zEin = { ziel: st.ziel, zug: st.zielZug };
    await setZiel();
  }
</script>

{#if folder.status !== 'ready'}
  <p class="muted">{t('rs.noFolder')} <button onclick={chooseFolder}>{t('ed.choose')}</button></p>
{:else if loading}
  <p class="muted">{t('rs.loading')}</p>
{:else if !files.length}
  <p class="muted">{t('rs.noFiles')}</p>
{:else}
  <section class="panel head">
    <FilterMenu filter={rsFilter ?? rbEinst.filter} onapply={(f) => filterSetzen(f)} onstd={() => filterSetzen(null)} />
    {#if fetching}
      <button onclick={cancel}>{t('pg.cancel')}</button> <span class="muted small">{fetchText}</span>
    {:else if missing.length}
      {#if lichess.token}
        <button class="primary" onclick={fetchMissing} title={t('rs.fetchTip')}>{t('rs.fetch')}</button>
      {:else}
        <button class="primary" onclick={login}>{t('rs.login')}</button>
      {/if}
      <span class="muted small">{t('rs.missing', { n: missing.length.toLocaleString(loc()) })}</span>
    {:else}
      <span class="muted small">{t('rs.complete')}</span>
    {/if}
    {#if error}<span class="error small">{error}</span>{/if}
  </section>

  <h3>{t('rs.overview')}</h3>
  <div class="wrap">
    <table>
      <thead>
        <tr>
          <th>{t('rs.rep')}</th>
          <th class="num" title={t('rs.posTip')}>{t('rs.pos')}</th>
          <th class="num" title={t('rs.linesTip')}>{t('rs.lines')}</th>
          <th class="num click" title={t('rs.lenTip')} onclick={() => { st.median = !st.median; saveSt(); }}>{st.median ? t('rs.lenMed') : t('rs.lenAvg')}</th>
          <th class="num" title={t('rs.longestTip')}>{t('rs.longest')}</th>
          <th class="num" title={t('rs.commonTip')}>{t('rs.common')}</th>
          <th class="num" title={t('rs.typicalTip')}>{t('rs.typical')}</th>
          <th class="num" title={t('rs.rareTip')}>{t('rs.rare')}</th>
        </tr>
      </thead>
      <tbody>
        {#each files as f}
          <tr>
            <td>{icon(f.b.color)} {f.b.name}</td>
            <td class="num">{num(f.b.own.size)}</td>
            <td class="num">{num(f.b.lines.length)}</td>
            <td class="num">{dec((st.median ? f.b.depthMedian : f.b.depthAvg) / 2)}</td>
            <td class="num">{(f.b.depthMax + 1) >> 1}</td>
            <td class="num" class:less={f.common !== null && f.typical !== null && f.common < f.typical * 0.8} title={t('rs.fromDb', { n: f.nDb })}><b>{pz(f.common)}</b></td>
            <td class="num">{pz(f.typical)}</td>
            <td class="num">{f.nDb ? f.rare : '–'}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <div class="muted small basis">{t('rs.basis', { f: rbFilterText(rsFilter ?? rbEinst.filter, i18n.lang === 'en'), n: S.MIN_GAMES })}</div>

  <h3>
    {t('rs.cover')}
    <form class="form small" onsubmit={zielAnwenden}>
      {t('rs.target')} <input type="number" min="1" max="100" bind:value={zEin.ziel} class="n" /> %
      {t('rs.toMove')} <input type="number" min="2" max="30" bind:value={zEin.zug} class="n" />
      <button>{t('rs.anwenden')}</button>
      <select value={st.covQuelle ?? 'db'} title={t('rs.quelleT')} onchange={(e) => quelleSetzen(e.currentTarget.value as 'db' | 'eigene')}>
        <option value="db">{t('rs.quelleDb')}</option>
        <option value="eigene">{t('rs.quelleEigene')}</option>
      </select>
    </form>
  </h3>
  <div class="wrap">
    <table>
      <thead>
        <tr><th>{t('rs.rep')}</th><th class="num" title={t(st.covQuelle === 'eigene' ? 'rs.coverTipE' : 'rs.coverTip', { n: st.zielZug })}>{t('rs.coverTo', { n: st.zielZug })}</th><th class="num">{t('rs.target')}</th><th class="bar-h"></th><th>{t('rs.biggest')}</th></tr>
      </thead>
      <tbody>
        {#each [...(res?.colorCov ?? []).map((c) => ({ name: t(c.color === 'white' ? 'rs.allWhite' : 'rs.allBlack'), color: c.color, cov: c.cov, all: true })), ...files.map((f) => ({ name: f.b.name, color: f.b.color, cov: f.cov, all: false }))] as z}
          {#if z.cov.value !== null}
            {@const ok = z.cov.value * 100 >= st.ziel}
            {@const g0 = z.cov.gaps[0]}
            <tr>
              <td>{icon(z.color)} {#if z.all}<b>{z.name}</b>{:else}{z.name}{/if}
                {#if z.cov.entry.length}<span class="muted small" title={t('rs.entryTip')}>{t('rs.from')} {deText(z.cov.entry)}</span>{/if}</td>
              <td class="num"><b>{pz(z.cov.value)}</b>{#if z.cov.noDb}<span class="muted small" title={t('rs.noDbTip')}>{' '}({t('rs.noDb', { n: z.cov.noDb })})</span>{/if}</td>
              <td class="num">{st.ziel} % {ok ? '✓' : ''}</td>
              <td class="bar-h"><div class="bar"><div class="fill" class:ok style:width="{Math.min(100, z.cov.value * 100)}%"></div><div class="mark" style:left="{st.ziel}%"></div></div></td>
              <td class="line">
                {#if g0}
                  <button class="link" onclick={() => open(z.color, g0.kind === 'fehlt' ? g0.weg.slice(0, -1) : g0.weg)}>{@html lineHtml(g0.weg, g0.kind === 'fehlt' ? g0.weg.length - 1 : null)}</button>
                  {#if g0.kind === 'ende'}<span class="muted small">{t('rs.lineEnds')}</span>{/if}
                  <span class="muted small">{pz(g0.mass)}</span>
                {/if}
              </td>
            </tr>
          {/if}
        {/each}
      </tbody>
    </table>
  </div>
  {#if gaps.length}
    <details>
      <summary><b>{t('rs.gaps')}</b> <span class="muted small">{t('rs.clickEditor')}</span></summary>
      <div class="wrap">
        <table>
          <thead><tr><th title={t('rs.gapLineTip')}>{t('ab.line')}</th><th class="num" title={t('rs.gapGamesTip')}>{t('rp.games')}</th><th>{t('rs.kind')}</th><th>{t('rs.file')}</th></tr></thead>
          <tbody>
            {#each gaps as { g, f }}
              <tr class="click" onclick={() => open(f.b.color, g.kind === 'fehlt' ? g.weg.slice(0, -1) : g.weg)}>
                <td class="line">{@html lineHtml(g.weg, g.kind === 'fehlt' ? g.weg.length - 1 : null) || t('rs.startPos')}</td>
                <td class="num">{pz(g.mass)}</td>
                <td>{g.kind === 'fehlt' ? t('rs.oppMissing') : t('rs.endsBefore', { n: st.zielZug })}</td>
                <td>{icon(f.b.color)} {f.b.name}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </details>
  {/if}

  <h3>{t('rs.perMove')} <span class="muted small">{t('rs.perMoveHint')}</span></h3>
  <div class="chart panel">
    <svg viewBox="0 0 {W} {H}" role="img" aria-label={t('rs.perMove')} onmouseleave={() => (hover = null)}>
      {#each ticks as v}
        <line x1={PAD.l} x2={W - PAD.r} y1={yOf(v)} y2={yOf(v)} class="grid" />
        <text x={PAD.l - 6} y={yOf(v) + 4} text-anchor="end" class="ax">{v}</text>
      {/each}
      {#each Array.from({ length: maxMove }, (_, i) => i + 1) as n}
        {#if maxMove <= 20 || n % 2 === 1}<text x={xOf(n)} y={H - 6} text-anchor="middle" class="ax">{n}</text>{/if}
        <rect x={xOf(n) - (W - PAD.l - PAD.r) / Math.max(1, maxMove - 1) / 2} y={PAD.t} width={(W - PAD.l - PAD.r) / Math.max(1, maxMove - 1)} height={H - PAD.t - PAD.b} fill="transparent" role="presentation" onmouseenter={() => (hover = n)} />
      {/each}
      {#if hover}<line x1={xOf(hover)} x2={xOf(hover)} y1={PAD.t} y2={H - PAD.b} class="hl" />{/if}
      {#each files as f, i}
        <polyline fill="none" stroke={COLORS[i % COLORS.length]} stroke-width="2" points={Array.from({ length: Math.min(maxMove, Math.max(0, ...f.b.perMove.keys())) }, (_, k) => `${xOf(k + 1)},${yOf(f.b.perMove.get(k + 1) ?? 0)}`).join(' ')} />
      {/each}
    </svg>
    <div class="legend small">
      {#each files as f, i}<span><i style:background={COLORS[i % COLORS.length]}></i>{icon(f.b.color)} {f.b.name}{#if hover}: <b>{f.b.perMove.get(hover) ?? 0}</b>{/if}</span>{/each}
      {#if hover}<span class="muted">{t('rs.move')} {hover}</span>{/if}
    </div>
    <details class="tab">
      <summary class="small">{t('rs.alsTabelle')}</summary>
      <table class="klein-t">
        <thead><tr><th class="num">{t('rs.move')}</th>{#each files as f}<th class="num">{icon(f.b.color)} {f.b.name}</th>{/each}</tr></thead>
        <tbody>
          {#each Array.from({ length: maxMove }, (_, i) => i + 1) as n}
            <tr><td class="num">{n}</td>{#each files as f}<td class="num">{f.b.perMove.get(n) || ''}</td>{/each}</tr>
          {/each}
        </tbody>
      </table>
    </details>
  </div>

  <details open>
    <summary><b>{t('rs.lines')}</b> <span class="muted small">{t('rs.sortHint')}</span></summary>
    <div class="form small bar-row">
      <select bind:value={fileSel} title={t('rs.dateiT')}>
        <option value="">{t('rs.allFiles')}</option>
        {#each ['white', 'black'] as const as c}
          {@const fs = files.filter((f) => f.b.color === c)}
          {#if fs.length}<optgroup label={t(c === 'white' ? 'ed.white' : 'ed.black')}>{#each fs as f}<option value={f.b.name}>{f.b.name}</option>{/each}</optgroup>{/if}
        {/each}
      </select>
      <select bind:value={st.nZug} onchange={setZiel} title={t('rs.afterNTip2')}>
        {#each [4, 5, 6, 8, 10, 12, 15] as n}<option value={n}>{t('rs.afterMove', { n })}</option>{/each}
      </select>
      {#if shortCount}<span class="muted">{t('rs.shortHidden', { k: shortCount, n: st.nZug })}</span>{/if}
    </div>
    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th title={t('rs.lineTip')}>{t('ab.line')}</th>
            <th class="num click" onclick={() => sortL('moves')}>{t('rs.moves')}{arrow(lSort.k === 'moves', lSort.asc)}</th>
            <th class="num click" title={t('rs.rarestTip')} onclick={() => sortL('rarest')}>{t('rs.rarest')}{arrow(lSort.k === 'rarest', lSort.asc)}</th>
            <th class="num click" title={t('rs.productTip')} onclick={() => sortL('product')}>{t('rs.product')}{arrow(lSort.k === 'product', lSort.asc)}</th>
            <th class="num click" title={t('rs.afterNTip', { n: st.nZug })} onclick={() => sortL('afterN')}>{t('rs.afterN', { n: st.nZug })}{arrow(lSort.k === 'afterN', lSort.asc)}</th>
            <th class="num click" title={t('rs.endTip')} onclick={() => sortL('end')}>{t('rs.end')}{arrow(lSort.k === 'end', lSort.asc)}</th>
            <th>{t('rs.file')}</th>
          </tr>
        </thead>
        <tbody>
          {#each lines as l}
            <tr class="click" onclick={() => open(l.color, l.weg)}>
              <td class="line">{@html lineHtml(l.weg, l.rarestAt)}</td>
              <td class="num">{l.moves}</td>
              <td class="num">{pz(l.rarest)}</td>
              <td class="num">{pz(l.product)}</td>
              <td class="num" title={l.afterN && allGames ? pz(l.afterN / allGames) + ' ' + t('rs.ofAll') : ''}>{num(l.afterN)}</td>
              <td class="num" title={l.end && allGames ? pz(l.end / allGames) + ' ' + t('rs.ofAll') : ''}>{num(l.end)}</td>
              <td>{icon(l.color)} {l.file}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </details>

  <details>
    <summary><b>{t('rs.ownMoves')}</b> <span class="muted small">{t('rs.ownMovesHint')}</span></summary>
    <div class="form small bar-row">
      <select bind:value={fileSel} title={t('rs.dateiT')}>
        <option value="">{t('rs.allFiles')}</option>
        {#each ['white', 'black'] as const as c}
          {@const fs = files.filter((f) => f.b.color === c)}
          {#if fs.length}<optgroup label={t(c === 'white' ? 'ed.white' : 'ed.black')}>{#each fs as f}<option value={f.b.name}>{f.b.name}</option>{/each}</optgroup>{/if}
        {/each}
      </select>
    </div>
    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th>{t('rs.lineSoFar')}</th>
            <th>{t('rs.yourMove')}</th>
            <th class="num click" title={t('rs.shareTip')} onclick={() => sortM('share')}>{t('gg.share')}{arrow(mSort.k === 'share', mSort.asc)}</th>
            <th class="num click" title={t('rs.typMoveTip')} onclick={() => sortM('typical')}>{t('rs.typical')}{arrow(mSort.k === 'typical', mSort.asc)}</th>
            <th class="num click" title={t('rs.rankTip')} onclick={() => sortM('rank')}>{t('rs.rank')}{arrow(mSort.k === 'rank', mSort.asc)}</th>
            <th>{t('rs.mostCommon')}</th>
            <th class="num click" title={t('rs.totalTip')} onclick={() => sortM('total')}>{t('rp.games')}{arrow(mSort.k === 'total', mSort.asc)}</th>
            <th>{t('rs.file')}</th>
          </tr>
        </thead>
        <tbody>
          {#each moves as m}
            <tr class="click" onclick={() => open(m.color, m.weg)}>
              <td class="line">{deText(m.weg) || t('rs.startPos')}</td>
              <td><b>{zeigeSan(m.san)}</b></td>
              <td class="num">{pz(m.share)}</td>
              <td class="num">{pz(m.typical)}</td>
              <td class="num">{m.rank}</td>
              <td>{zeigeSan(m.best)} <span class="muted small">{pz(m.bestShare)}</span></td>
              <td class="num">{num(m.total)}</td>
              <td>{icon(m.color)} {m.file}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </details>
{/if}

<style>
  .head { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  h3 { font-size: 15px; margin: 18px 0 8px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  h3 .small { font-weight: 400; }
  .form { display: inline-flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .bar-row { display: flex; margin: 6px 0; }
  input.n { width: 56px; }
  .wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; color: var(--muted); font-weight: 500; border-bottom: 1px solid var(--line); padding: 4px 6px; white-space: nowrap; }
  th.click { cursor: pointer; user-select: none; }
  td { padding: 3px 6px; border-bottom: 1px solid var(--line); }
  td.line { min-width: 260px; }
  tr.click { cursor: pointer; }
  tr.click:hover td { background: var(--accent-soft); }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  td.less b { color: #c2185b; }
  .bar-h { min-width: 180px; }
  .bar { position: relative; height: 12px; background: color-mix(in srgb, currentColor 10%, transparent); border-radius: 6px; }
  .fill { height: 12px; border-radius: 6px; background: #e0a43a; }
  .fill.ok { background: #58a86f; }
  .mark { position: absolute; top: -3px; width: 2px; height: 18px; background: currentColor; opacity: 0.6; }
  .link { border: none; background: none; padding: 0; color: inherit; text-align: left; cursor: pointer; }
  .link:hover { text-decoration: underline; }
  details { margin-top: 14px; }
  summary { cursor: pointer; }
  .chart svg { width: 100%; height: auto; display: block; }
  .chart .grid { stroke: var(--line); }
  .chart .hl { stroke: var(--muted); stroke-dasharray: 3 3; }
  .chart .ax { fill: var(--muted); font-size: 11px; }
  .legend { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 6px; }
  .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; }
  .error { color: #c62828; }
  .basis { margin-top: 4px; }
  .tab { margin-top: 6px; }
  .klein-t { width: auto; margin-top: 6px; }
</style>
