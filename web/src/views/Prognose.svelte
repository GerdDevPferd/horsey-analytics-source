<script lang="ts">
  import { onMount } from 'svelte';
  import { t, type Key } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { run } from '../lib/gamesRun.svelte';
  import { lichess } from '../lib/lichess.svelte';
  import * as P from '../lib/prognose';
  import * as B from '../lib/batch.svelte';
  import { imZeitraum } from '../lib/lc';

  let data = $state.raw<P.ProgData | null>(null);
  let filter = $state<B.ProgFilter>({ speeds: ['blitz', 'rapid'], ratings: B.RATINGS_ALL });
  let quelle = $state<'db' | 'sf'>('db');

  const games = $derived.by(() => {
    void run.version;
    // nur Partien im Zeitraum der Kopfleiste (wie im alten Programm)
    return run.data ? Object.values(run.data.partien).filter((g) => imZeitraum(g, run.lc.von, run.lc.bis)) : [];
  });
  const p1 = $derived(P.part1(games));
  const p2 = $derived(data?.spiele ? P.part2(p1, data, quelle) : null);
  const missing = $derived(B.unrated(games).length);

  onMount(async () => {
    data = await B.loadProg();
    filter = await B.loadFilter(games);
    quelle = (await get<'db' | 'sf'>('prog-quelle')) ?? 'db';
  });

  async function start() {
    await B.saveFilter($state.snapshot(filter));
    const d = await B.runPrognosis($state.snapshot(filter));
    if (d) data = { ...d };
  }
  function toggle<T>(list: T[], v: T) {
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1);
    else list.push(v);
  }

  const label = (k: string) => (k.includes('.') ? t(k as Key) : k);
  const pc = (x: number) => (x * 100).toLocaleString(navigator.language, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' %';
  const pp = (x: number) => (x > 0 ? '+' : '') + x.toLocaleString(navigator.language, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const n1 = (x: number) => x.toLocaleString(navigator.language, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const DEPTH_KEYS: Key[] = ['pg.d1', 'pg.d2', 'pg.d3'];

  // Diagramm 0–100 % × 0–100 %
  const W = 320;
  const H = 220;
  const sx = (x: number) => 30 + x * (W - 40);
  const sy = (y: number) => H - 24 - y * (H - 34);
</script>

<section class="panel">
  <h2>{t('pg.t1')} <span class="q" title={t('pg.h1')}>?</span></h2>
  <p class="muted">{t('pg.q1')}</p>
  {#if missing}
    <p class="small">
      {t('pg.missing', { n: missing })}
      {#if B.job.kind === 'rate'}
        <span class="muted">{B.job.text}</span> <button onclick={B.cancel}>{t('pg.cancel')}</button>
      {:else}
        <button onclick={B.rateGames} disabled={B.job.busy} title={t('pg.rateHint')}>{t('pg.rate')}</button>
      {/if}
    </p>
  {/if}
  {#if !p1.werte.length}
    <p class="muted">{t('pg.noEval')}</p>
  {:else}
    <table>
      <thead>
        <tr>
          <th></th>
          <th class="num">{t('rp.games')}</th>
          <th class="num" title={t('pg.wTip')}>{t('pg.w')}</th>
          <th class="num" title={t('pg.eloTip')}>{t('pg.elo')}</th>
          <th class="num">{t('rp.points')}</th>
          <th class="num" title={t('pg.dTip')}>{t('pg.d')}</th>
        </tr>
      </thead>
      <tbody>
        {#each p1.rows as r}
          <tr class:unsure={r.n < 10}>
            <td>{label(r.key)}</td>
            <td class="num">{r.n}</td>
            <td class="num">{pc(r.w)}</td>
            <td class="num">{r.elo === null ? '–' : pc(r.elo)}</td>
            <td class="num"><b>{pc(r.p)}</b></td>
            <td class="num"><b class={r.d >= 0 ? 'good' : 'bad'}>{pp(r.d)}</b></td>
          </tr>
        {/each}
      </tbody>
    </table>
    <div class="two">
      <div>
        <p>
          {#if p1.k !== null}
            {@html t('pg.slope', { k: (p1.k * 10).toLocaleString(navigator.language, { maximumFractionDigits: 1 }), n: p1.werte.length })}
          {:else}
            {t('pg.slopeFew')}
          {/if}
        </p>
        <table class="narrow">
          <thead>
            <tr>
              <th title={t('pg.depthTip')}>{t('pg.depth')}</th>
              <th class="num">{t('rp.games')}</th>
              <th class="num" title={t('pg.kTip')}>{t('pg.k')}</th>
            </tr>
          </thead>
          <tbody>
            {#each p1.byDepth as d, i}
              <tr>
                <td>{t(DEPTH_KEYS[i])}</td>
                <td class="num">{d.n}</td>
                <td class="num">{d.k === null ? '–' : (d.k * 10).toLocaleString(navigator.language, { maximumFractionDigits: 1 })}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <svg viewBox="0 0 {W} {H}" class="chart" role="img" aria-label={t('pg.chart')}>
        {#each [0, 0.25, 0.5, 0.75, 1] as v}
          <line x1={sx(0)} x2={sx(1)} y1={sy(v)} y2={sy(v)} class="grid" />
          <text x={sx(0) - 4} y={sy(v) + 3} text-anchor="end">{v * 100}</text>
          <text x={sx(v)} y={H - 8} text-anchor="middle">{v * 100}</text>
        {/each}
        <line x1={sx(0)} y1={sy(0)} x2={sx(1)} y2={sy(1)} class="diag" />
        {#if p1.curve.length}
          <polyline points={p1.curve.map(([x, y]) => `${sx(x)},${sy(y)}`).join(' ')} class="curve" />
        {/if}
        {#each p1.groups as g}
          <circle cx={sx(g.w)} cy={sy(g.p)} r={3 + Math.sqrt(g.n)} class="dot"><title>{pc(g.from)}–{pc(g.to)}: {g.n} · {pc(g.p)}</title></circle>
        {/each}
      </svg>
    </div>
    <p class="muted small">{t('pg.chartHint')}</p>
  {/if}
</section>

<section class="panel">
  <h2>{t('pg.t2')} <span class="q" title={t('pg.h2')}>?</span></h2>
  <p class="muted">{t('pg.q2')}</p>
  <div class="bar">
    {#if B.job.kind === 'prog'}
      <button onclick={B.cancel}>{t('pg.cancel')}</button>
      <span class="muted small">{B.job.text}</span>
    {:else}
      <button class="primary" onclick={start} disabled={B.job.busy || !run.index}>{data?.spiele ? t('pg.recompute') : t('pg.compute')}</button>
    {/if}
    <details>
      <summary>{t('pg.db')}</summary>
      <div class="menu">
        <div>
          {#each B.SPEEDS_ALL as s}
            <label><input type="checkbox" checked={filter.speeds.includes(s)} onchange={() => toggle(filter.speeds, s)} /> {s}</label>
          {/each}
        </div>
        <div>
          {#each B.RATINGS_ALL as r}
            <label><input type="checkbox" checked={filter.ratings.includes(r)} onchange={() => toggle(filter.ratings, r)} /> {r}</label>
          {/each}
        </div>
        <p class="muted small">{t('pg.dbHint')}</p>
      </div>
    </details>
    <label class="small">{t('pg.source')}
      <select bind:value={quelle} onchange={() => set('prog-quelle', quelle)}>
        <option value="db">{t('pg.srcDb')}</option>
        <option value="sf">Stockfish</option>
      </select>
    </label>
    {#if data?.zeit && !B.job.busy}<span class="muted small">{t('pg.stand')} {new Date(data.zeit).toLocaleString(navigator.language, { dateStyle: 'short', timeStyle: 'short' })}</span>{/if}
  </div>
  {#if !lichess.token}<p class="muted small">{t('pg.needLogin')}</p>{/if}
  {#if B.job.error}<p class="error">{B.job.error}</p>{/if}

  {#if !data?.spiele}
    <p class="muted">{t('pg.notYet')}</p>
  {:else if p2}
    {#if p2.summary}
      {@const s = p2.summary}
      <p>
        {@html t('pg.sum', {
          n: s.n, total: s.total, fikt: n1(s.fikt), nach: n1(s.nach), fiktSf: n1(s.fiktSf), nachSf: n1(s.nachSf),
          dAll: pp(s.dAll), dPkt: pp(s.dPkt), pNow: n1(s.pNow), pNew: n1(s.pNew), elo: (s.elo >= 0 ? '+' : '') + Math.round(s.elo),
        })}
      </p>
      {#if quelle === 'db'}<p class="muted small">{t('pg.dbCount', { n: s.nDb, total: s.n })}</p>{/if}
    {:else}
      <p>{t('pg.noDev')}</p>
    {/if}
    <table>
      <thead>
        <tr>
          <th></th>
          <th class="num">{t('rp.games')}</th>
          <th class="num">{t('pg.devN')}</th>
          <th class="num">{t('pg.dPer')}</th>
          <th class="num">{t('pg.pNow')}</th>
          <th class="num">{t('pg.pNew')}</th>
          <th class="num">≈ Elo</th>
        </tr>
      </thead>
      <tbody>
        {#each p2.blocks as b}
          <tr class:unsure={b.n < 10}>
            <td>{label(b.key)}</td>
            <td class="num">{b.n}</td>
            <td class="num">{b.dev} <span class="muted">({Math.round((b.dev / b.n) * 100)} %)</span></td>
            <td class="num">{b.dAbw === null ? '–' : pp(b.dAbw)}</td>
            <td class="num">{pc(b.p)}</td>
            <td class="num">{pc(b.pNew)}</td>
            <td class="num"><b class={b.elo >= 0 ? 'good' : 'bad'}>{(b.elo >= 0 ? '+' : '') + Math.round(b.elo)}</b></td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if p2.costly.length}
      <h3>{t('pg.costly')}</h3>
      <table>
        <thead>
          <tr>
            <th>{t('pg.pos')}</th>
            <th></th>
            <th>{t('pg.rep')}</th>
            <th>{t('pg.played')}</th>
            <th class="num">{t('rp.games')}</th>
            <th class="num">{t('pg.dW')}</th>
            <th class="num" title={t('pg.bestTip')}>{t('pg.dSf')}</th>
            <th class="num" title={t('pg.shareTip')}>{t('pg.share')}</th>
            <th class="num" title={t('pg.eloAloneTip')}>{t('pg.eloAlone')}</th>
          </tr>
        </thead>
        <tbody>
          {#each p2.costly as c}
            <tr>
              <td>{c.stellung || t('pg.start')}</td>
              <td>{c.farbe === 'white' ? '♔' : '♚'}</td>
              <td>{c.rep}</td>
              <td>
                {c.played.map(([m, n]) => m + (n > 1 ? ` (${n}×)` : '')).join(', ')}<br />
                <span class="small">{#each c.games as g}<a href={g.link} target="_blank" rel="noreferrer">{g.san}</a>{' '}{/each}</span>
              </td>
              <td class="num">{c.n}</td>
              <td class="num">{pp(c.d)}</td>
              <td class="num">{pp(c.dSf)}</td>
              <td class="num"><b>{P.fmt(c.share)} %</b></td>
              <td class="num">{P.fmt(c.elo, true)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</section>

<style>
  h2 { font-size: 15px; margin: 0 0 4px; }
  h3 { font-size: 14px; margin: 16px 0 0; }
  .q { display: inline-block; width: 16px; height: 16px; line-height: 16px; text-align: center; border-radius: 50%; border: 1px solid var(--line); font-size: 11px; color: var(--muted); cursor: help; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
  table.narrow { width: auto; }
  th { text-align: left; color: var(--muted); font-weight: 500; border-bottom: 1px solid var(--line); padding: 4px 6px; }
  td { padding: 4px 6px; border-bottom: 1px solid var(--line); vertical-align: top; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  tr.unsure td { color: var(--muted); }
  .good { color: #00897b; }
  .bad { color: #e65100; }
  .two { display: flex; gap: 24px; align-items: flex-start; flex-wrap: wrap; margin-top: 8px; }
  .two > div { flex: 1; min-width: 260px; }
  .chart { width: 340px; max-width: 100%; }
  .chart text { font-size: 9px; fill: var(--muted); }
  .grid { stroke: var(--line); }
  .diag { stroke: var(--muted); stroke-dasharray: 3 3; }
  .curve { fill: none; stroke: var(--accent); stroke-width: 2; }
  .dot { fill: color-mix(in srgb, var(--accent) 35%, transparent); stroke: var(--accent); }
  .bar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin: 8px 0; }
  details { position: relative; }
  summary { cursor: pointer; font-size: 13px; }
  .menu { position: absolute; z-index: 5; background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 8px; width: 340px; }
  .menu label { display: inline-block; margin: 2px 8px 2px 0; font-size: 13px; }
  select { font: inherit; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--text); padding: 3px 6px; }
  .error { color: #c62828; }
</style>
