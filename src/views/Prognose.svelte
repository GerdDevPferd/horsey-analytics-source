<script lang="ts">
  import { grafikBreite } from '../lib/handy.svelte';
  import { partieLink } from '../lib/partieLink';
  // Reiter „Prognose“ wie im alten Bericht (prognose_abschnitt): Teil 1 Gewinnchance am Repertoire-Ende und Punkte
  // mit Kalibrierung, Teil 2 „fehlerfreies Repertoire“ mit Menü „Datenbank ▾“.
  import { onMount } from 'svelte';
  import { t, i18n, zeigeZuege as zz } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { run, selectedReps } from '../lib/gamesRun.svelte';
  import * as P from '../lib/prognose';
  import * as B from '../lib/batch.svelte';
  import * as LC from '../lib/lc';
  import Help from '../lib/Help.svelte';
  import { unsicher } from '../lib/unsicher';
  import type { GameEntry } from '../lib/games';

  let data = $state.raw<P.ProgData | null>(null);
  let filter = $state<B.ProgFilter>({ speeds: ['blitz', 'rapid'], ratings: B.RATINGS_ALL, von: '', bis: '' });
  let quelle = $state<'db' | 'sf'>('db');
  let dbOpen = $state(false);
  const en = $derived(i18n.lang === 'en');
  const grundlage = $derived(data?.filterKey ? B.keyText(data.filterKey, en) : '');

  const games = $derived.by(() => {
    void run.version;
    // nur Partien im Zeitraum der Kopfleiste (wie im alten Programm)
    return run.data ? Object.values(run.data.partien).filter((g) => LC.imZeitraum(g, run.lc.von, run.lc.bis)) : [];
  });
  const p1 = $derived(P.part1(games, data?.ende ?? {}));
  const nb = $derived(P.nutzenBisher(p1, typeof data?.start === 'number' ? data.start / 100 : null));
  const nbName = (k: string) => {
    const [tp, f] = k.split('|');
    return f ? `${tp} · ${t(f === 'white' ? 'pq.white' : 'pq.black')}` : label(k);
  };
  const p2 = $derived(data?.spiele && data.version === P.VERSION ? P.part2(p1, data, quelle) : null);
  const repNamen = $derived(run.reps.length ? selectedReps().map((r) => r.name).join(', ') : '');
  const rapid = $derived(B.rapidRating(games));

  onMount(async () => {
    data = await B.loadProg();
    filter = { von: '', bis: '', ...(await B.loadFilter(games)) };
    quelle = (await get<'db' | 'sf'>('prog-quelle')) ?? 'db';
  });

  async function start() {
    const d = await B.runPrognosis($state.snapshot(filter), quelle);
    if (d) data = { ...d };
  }
  async function applyFilter(std: boolean) {
    if (std) filter = B.defaultFilter(games);
    await B.saveFilter($state.snapshot(filter));
    dbOpen = false;
  }
  function toggle<T>(list: T[], v: T) {
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1);
    else list.push(v);
  }

  const f1 = (x: number) => LC.fx(x, 1);
  const s1 = (x: number) => (x >= 0 ? '+' : '') + LC.fx(x, 1);
  const s0 = (x: number) => (x >= 0 ? '+' : '') + LC.fx(x, 0);
  const NAMES: Record<string, string> = $derived({
    'pg.all': t('pq.all'),
    'ed.white': t('pq.white'),
    'ed.black': t('pq.black'),
    'pg.stDev': t('pq.stDev'),
    'pg.stNov': t('pq.stNov'),
    'pg.stEnd': t('pq.stEnd'),
  });
  const label = (k: string) => NAMES[k] ?? k;
  const DEPTH = $derived([t('pq.d1'), t('pq.d2'), t('pq.d3')]);
  const mt = (m: string) => (m ? LC.monatKurz(m, en, true) : '');
  const standZeit = (z: number) => {
    const d = new Date(z);
    const p2_ = (n: number) => String(n).padStart(2, '0');
    return `${p2_(d.getDate())}.${p2_(d.getMonth() + 1)}.${d.getFullYear()} ${p2_(d.getHours())}:${p2_(d.getMinutes())}`;
  };

  // ---------------------------------------------------------------- Kalibrierung (kalibrierung_svg)
  const KL = 46, KO = 12;
  // schmal: Legende unter statt neben der Grafik
  const KW = $derived(grafikBreite(640));
  const eng = $derived(KW < 640);
  const KH = $derived(eng ? 420 : 330), KR = $derived(eng ? 12 : 180), KU = $derived(eng ? 130 : 40);
  const legende = $derived(eng ? { x: KL, y: KH - KU + 38 } : { x: KW - KR + 14, y: KO });
  const kal = $derived.by(() => {
    const g = p1.groups;
    if (!g.length) return null;
    const alle = [...g.map((x) => x.w), ...g.map((x) => x.p), ...g.filter((x) => x.dbMean !== null).map((x) => x.dbMean!)];
    let lo = Math.max(0, Math.floor(Math.min(...alle) * 10) / 10 - 0.05);
    let hi = Math.min(1, Math.ceil(Math.max(...alle) * 10) / 10 + 0.05);
    lo = Math.min(lo, 0.4);
    hi = Math.max(hi, 0.6);
    const pb = KW - KL - KR, ph = KH - KO - KU;
    const xv = (p: number) => KL + ((p - lo) / (hi - lo)) * pb;
    const yv = (p: number) => KO + (1 - (p - lo) / (hi - lo)) * ph;
    const stufe = hi - lo > 0.45 ? 0.1 : 0.05;
    const ticks: number[] = [];
    for (let p = Math.ceil(lo / stufe) * stufe; p <= hi + 1e-9; p += stufe) ticks.push(p);
    const clip = (c: [number, number][]) => c.filter(([x]) => lo <= x && x <= hi).map(([x, y]) => [x, Math.min(hi, Math.max(lo, y))] as [number, number]);
    const reihen = [{ name: t('pq.kalMe'), farbe: '#1565c0', pk: g.map((x) => ({ x: x.w, y: x.p, n: x.n, st: gname(x) })), kurve: clip(p1.curve) }];
    if (p1.mitDb)
      reihen.push({
        name: t('pq.kalDbL'),
        farbe: '#ef6c00',
        pk: g.filter((x) => x.dbMean !== null).map((x) => ({ x: x.w, y: x.dbMean!, n: x.n, st: gname(x) })),
        kurve: clip(p1.curveDb),
      });
    return { lo, hi, pb, ph, xv, yv, ticks, reihen };
  });
  const gname = (x: { from: number; to: number }) => `${LC.fx(x.from * 100, 0)}–${LC.fx(x.to * 100, 0)} %`;
  const dbZelle = (db: { v: number; n: number } | null, n: number) => (db ? `${f1(db.v)} %` : '–');
</script>

{#snippet sp(x: [number, number] | null)}{#if x}<span class="spanne" title={t('pq.spanne')}>{t('pq.von', { a: s0(x[0]), b: s0(x[1]) })}</span>{/if}{/snippet}

<div class="bericht-tab" use:unsicher>
  {#if run.lc.von || run.lc.bis}
    <p class="klein"><b>{t('pq.zr', { von: mt(run.lc.von) || t('pq.zrFrom'), bis: mt(run.lc.bis) || t('pq.zrTo') })}</b> ({p1.all.length})</p>
  {/if}
  {#if nb.rows.length}
    {@const g = nb.rows[0]}
    <div class="leit"><b>{s0(g.elo)}</b><span>{t('gz.elo')}</span></div>
    <div class="neben">{#if g.spanne}<span title={t('pq.spanne')}>{t('pq.von', { a: s0(g.spanne[0]), b: s0(g.spanne[1]) })}</span>{/if}<span><b>{g.n}</b> {t('gz.partien')}</span></div>
  {/if}
  <h3>{t('pq.nbT')}<Help text={t('pq.nbH', { cp: LC.fx(P.START_CP / 100, 1) })} /></h3>
  <p class="klein">{nb.mitDb ? t('pq.nbQDb', { f: grundlage }) : t('pq.nbQ')}</p>
  {#if !nb.rows.length}
    <p class="klein">{t('pq.noEval')}</p>
  {:else}
    <table class="nutzen">
      <thead>
        <tr>
          <th></th>
          <th>{t('pq.games')}</th>
          <th title={t(nb.mitDb ? 'pq.nbWDbT' : 'pq.wT')}>{@html t(nb.mitDb ? 'pq.nbWDb' : 'pq.w')}</th>
          <th>{@html t('pq.nbW0')}</th>
          <th>{@html t('pq.nbPkt')}</th>
          <th>{@html t('pq.nbElo')}</th>
        </tr>
      </thead>
      <tbody>
        {#each nb.rows as r}
          <tr class:unter={r.key.includes('|')}>
            <td>{nbName(r.key)}</td>
            <td>{r.n}{#if nb.mitDb && r.nDb < r.n} <span class="n" title={t('pq.nbNDb', { n: r.nDb })}>({r.nDb})</span>{/if}</td>
            <td>{f1(r.w * 100)} %</td>
            <td>{f1(r.w0 * 100)} %</td>
            <td>{s1(r.pkt)}</td>
            <td><b style="color:{r.elo >= 0 ? 'var(--plus)' : 'var(--minus)'}">{s0(r.elo)}</b>{@render sp(r.spanne)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if !nb.mitDb}<p class="klein">{t('pq.nbOhneDb')}</p>{/if}
    <p class="klein">{t('pq.spanne')} {nb.kGeschaetzt ? t('pq.nbK1') : t('pq.nbK', { k: f1(nb.k * 10) })}</p>
  {/if}

  <h3>{t('pq.t1')}<Help text={t('pq.h1')} /></h3>
  <p class="klein">{t('pq.q1')}</p>
  {#if !p1.werte.length}
    <p class="klein">{t('pq.noEval')}</p>
  {:else}
    <table>
      <thead>
        <tr>
          <th></th>
          <th>{t('pq.games')}</th>
          <th title={t('pq.wT')}>{@html t('pq.w')}</th>
          {#if p1.mitDb}<th title={t('pq.dbT')}>{@html t('pq.db')}</th>{/if}
          <th title={t('pq.eloT')}>{@html t('pq.elo')}</th>
          <th>{t('pq.pts')}</th>
          <th title={t('pq.dT')}>{@html t('pq.d')}</th>
        </tr>
      </thead>
      <tbody>
        {#each p1.rows as r}
          <tr>
            <td>{label(r.key)}</td>
            <td>{r.n}</td>
            <td>{f1(r.w * 100)} %</td>
            {#if p1.mitDb}<td>{dbZelle(r.db, r.n)}{#if r.db && r.db.n < r.n} <span class="n">({r.db.n})</span>{/if}</td>{/if}
            <td>{r.elo === null ? '–' : f1(r.elo * 100) + ' %'}</td>
            <td><b>{f1(r.p * 100)} %</b></td>
            <td><b style="color:{r.d >= 0 ? 'var(--plus)' : 'var(--minus)'}">{s1(r.d)}</b></td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p>
      {#if p1.k !== null}{@html t('pq.slope', { k: f1(p1.k * 10), n: p1.werte.length })}{:else}{t('pq.slopeFew')}{/if}<Help text={t('pq.depthHint')} />
    </p>
    <table>
      <thead>
        <tr>
          <th>{t('pq.repEnd')}</th>
          <th>{t('pq.games')}</th>
          <th title={t('pq.kT')}>{@html t('pq.k')}</th>
          {#if p1.mitDb}<th title={t('pq.kDbT')}>{@html t('pq.kDb')}</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each p1.byDepth as d, i}
          <tr>
            <td>{DEPTH[i]}</td>
            <td>{d.n}</td>
            <td>{d.k === null ? '–' : f1(d.k * 10)}</td>
            {#if p1.mitDb}<td>{d.kDb === null ? '–' : f1(d.kDb * 10)}</td>{/if}
          </tr>
        {/each}
      </tbody>
    </table>
    {#if kal}
      <p class="klein"><b>{t('pq.kal')}</b><Help text={t('pq.kalHint') + (p1.mitDb ? t('pq.kalDb') : t('pq.kalNoDb'))} /></p>
      <svg viewBox="0 0 {KW} {KH}" class="chart" role="img" overflow="hidden" style="max-width:{KW}px">
        <defs><clipPath id="kalclip"><rect x={KL} y={KO} width={kal.pb} height={kal.ph} /></clipPath></defs>
        {#each kal.ticks as p, i}
          <line x1={KL} x2={KL + kal.pb} y1={kal.yv(p)} y2={kal.yv(p)} class="grid" />
          <text x={KL - 6} y={kal.yv(p) + 4} class="ax" text-anchor="end">{LC.fx(p * 100, 0)} %</text>
          <line x1={kal.xv(p)} x2={kal.xv(p)} y1={KO} y2={KO + kal.ph} class="grid" />
          <!-- schmal: nur jede zweite Zahl, sonst stoßen sie aneinander -->
          <text visibility={eng && i % 2 ? 'hidden' : undefined} x={kal.xv(p)} y={KO + kal.ph + 14} class="ax" text-anchor="middle">{LC.fx(p * 100, 0)} %</text>
        {/each}
        <line x1={kal.xv(kal.lo)} y1={kal.yv(kal.lo)} x2={kal.xv(kal.hi)} y2={kal.yv(kal.hi)} stroke="#999" stroke-dasharray="4 4" />
        <text x={KL + kal.pb / 2} y={KH - KU + 36} class="ax" text-anchor="middle">{t('pq.kalX')}</text>
        <text x={KL + 4} y={KO + 10} class="ax">{t('pq.kalY')}</text>
        {#each kal.reihen as r}
          {#if r.kurve.length}
            <polyline points={r.kurve.map(([x, y]) => `${kal.xv(x)},${kal.yv(y)}`).join(' ')} fill="none" stroke={r.farbe} stroke-width="2.5" stroke-linejoin="round" clip-path="url(#kalclip)" />
          {/if}
          {#each r.pk as q}
            <g class="bar">
              <title>{t('pq.kalTip', { name: r.name, st: q.st, n: q.n, w: LC.fx(q.x * 100, 0), p: LC.fx(q.y * 100, 0) })}</title>
              <circle cx={kal.xv(q.x)} cy={kal.yv(q.y)} r="4" fill={r.farbe} fill-opacity=".55" stroke={r.farbe} />
            </g>
          {/each}
        {/each}
        {#each [...kal.reihen.map((r) => [r.name, r.farbe]), [t('pq.kalPerfect'), '#999']] as [name, farbe], j}
          {@const y = legende.y + 14 + j * 18}
          {@const lx = legende.x}
          <line x1={lx} x2={lx + 18} y1={y - 4} y2={y - 4} stroke={farbe} stroke-width="2" stroke-dasharray={farbe === '#999' ? '4 4' : undefined} />
          <text x={lx + 24} {y} class="ax">{name}</text>
        {/each}
        <text x={eng ? KL + 150 : legende.x} y={legende.y + (eng ? 14 : 90)} class="ax">{t('pq.kalAbove')}</text>
        <text x={eng ? KL + 150 : legende.x} y={legende.y + (eng ? 28 : 104)} class="ax">{t('pq.kalBetter')}</text>
      </svg>
      <details>
        <summary>{t('pq.table')}</summary>
        <table>
          <thead><tr><th>{t('pq.kalCol')}</th><th>{t('pq.games')}</th><th>{t('pq.pts')}</th>{#if p1.mitDb}<th>{t('pq.dbCol')}</th>{/if}</tr></thead>
          <tbody>
            {#each p1.groups as g}
              <tr>
                <td>{gname(g)}</td><td>{g.n}</td><td><b>{LC.fx(g.p * 100, 0)} %</b></td>
                {#if p1.mitDb}<td>{dbZelle(g.db, g.n)}{#if g.db && g.db.n < g.n} <span class="n">({g.db.n})</span>{/if}</td>{/if}
              </tr>
            {/each}
          </tbody>
        </table>
      </details>
    {/if}
  {/if}

  <h3>{t('pq.t2')}<Help text={t('pq.h2')} /></h3>
  <p class="klein">{t('pq.q2')}</p>
  <div class="leiste">
    {#if B.job.kind === 'prog'}
      <button onclick={B.cancel}>{t('pq.cancel')}</button> <span class="klein">{B.job.text}</span>
    {:else}
      <button class="primary" onclick={start} disabled={!run.index}>{data?.spiele ? t('pq.recompute') : t('pq.compute')}</button>
    {/if}
    <details class="prog-db" bind:open={dbOpen}>
      <summary>{t('pq.dbMenu')} <span class="klein">{B.filterText(filter, en)}</span></summary>
      <form
        onsubmit={(e) => {
          e.preventDefault();
          applyFilter(false);
        }}
      >
        <div>
          <b>{t('pq.tempo')}</b>
          {#each B.SPEEDS_ALL as s}
            <label><input type="checkbox" checked={filter.speeds.includes(s)} onchange={() => toggle(filter.speeds, s)} /> {B.SPEED_NAMES[s][en ? 1 : 0]}</label>
          {/each}
        </div>
        <div class="mt">
          <b>{t('pq.eloL')}</b>
          {#each B.RATINGS_ALL as r}
            <label><input type="checkbox" checked={filter.ratings.includes(r)} onchange={() => toggle(filter.ratings, r)} /> {r ? r : '<1000'}</label>
          {/each}
          <span class="klein">{t('pq.eloNote')}</span>
        </div>
        <div class="mt">
          <b>{t('pq.period')}</b> {t('pq.from')} <input type="month" aria-label={t('pq.from')} bind:value={filter.von} /> {t('pq.to')}
          <input type="month" aria-label={t('pq.to')} bind:value={filter.bis} /> <span class="klein">{t('pq.empty')}</span>
        </div>
        <div class="mt">
          <button>{t('pq.apply')}</button> <button type="button" onclick={() => applyFilter(true)}>{t('pq.std')}</button>
          <span class="klein">{t('pq.stdText', { r: rapid ? ` (${rapid})` : '' })}</span>
        </div>
      </form>
    </details>
    <label>
      {t('pq.src')}
      <select bind:value={quelle} onchange={() => set('prog-quelle', quelle)}>
        <option value="db">{t('pq.srcDb')}</option>
        <option value="sf">Stockfish</option>
      </select>
    </label>
    {#if data?.zeit && !B.job.busy}<span class="klein">{t('pq.stand', { z: standZeit(data.zeit), f: grundlage })}</span>{/if}
    {#if repNamen}
      <!-- Leon 22.12.: sichtbar machen, welche Repertoires zählen -->
      <span class="klein" title={t('pq.repsT')}>{t('pq.reps', { r: data?.reps?.join(', ') ?? repNamen })}</span>
      {#if data?.reps && data.reps.join(', ') !== repNamen}<span class="klein">{t('pq.repsNeu', { r: repNamen })}</span>{/if}
    {/if}
  </div>
  {#if B.job.error}<pre class="fehler">{B.job.error}</pre>{/if}

  {#if !data?.spiele}
    <p class="klein">{t('pq.notYet')}</p>
  {:else if data.version !== P.VERSION}
    <p class="klein">{t('pq.version')}</p>
  {:else if p2}
    {#if p2.summary}
      {@const s = p2.summary}
      <p>
        {@html t('pq.sum1', { n: s.n, total: s.total, fikt: f1(s.fikt), nach: f1(s.nach) })}<span class="bg-tip" title={t('pq.bgTip')}>{t('pq.bg')}</span
        >{@html t('pq.sum2', { fiktSf: f1(s.fiktSf), nachSf: f1(s.nachSf), dAll: s1(s.dAll), dPkt: s1(s.dPkt), pNow: f1(s.pNow), pNew: f1(s.pNew), elo: s0(s.elo) })}
      </p>
      {#if quelle === 'db' && data.mit_db === false}
        <p class="klein">{t('pq.sfOnly')}</p>
      {:else if quelle === 'db'}
        <p class="klein">{@html t('pq.dbCount', { n: s.nDb, total: s.n })}</p>
      {/if}
    {:else}
      <p>{t('pq.noDev')}</p>
    {/if}
    <table>
      <thead>
        <tr><th></th><th>{t('pq.games')}</th><th>{t('pq.devN')}</th><th>{t('pq.dPer')}</th><th>{t('pq.pNow')}</th><th>{t('pq.pNew')}</th><th>≈ Elo</th></tr>
      </thead>
      <tbody>
        {#each p2.blocks as b}
          <tr>
            <td>{label(b.key)}</td>
            <td>{b.n}</td>
            <td>{b.dev} <span class="n">({LC.fx((b.dev / b.n) * 100, 0)} %)</span></td>
            <td>{b.dAbw === null ? '–' : s1(b.dAbw)}</td>
            <td>{f1(b.p * 100)} %</td>
            <td>{f1(b.pNew * 100)} %</td>
            <td><b style="color:{b.pNew - b.p >= 0 ? 'var(--plus)' : 'var(--minus)'}">{s0(b.elo)}</b>{@render sp(b.spanne)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if p2.costly.length}
      <p><b>{t('pq.costly')}</b> <span class="klein">{t('pq.costlyNote')}</span></p>
      <table>
        <thead>
          <tr>
            <th>{t('pq.pos')}</th><th>{t('pq.color')}</th><th>{t('pq.rep')}</th><th>{t('pq.played')}</th><th>{t('pq.games')}</th>
            <th>{t('pq.dW')}</th><th title={t('pq.bgTip')}>{t('pq.dSf')}</th><th title={t('pq.shareT')}>{t('pq.share')}</th>
            <th title={t('pq.eloAloneT')}>{t('pq.eloAlone')}</th>
          </tr>
        </thead>
        <tbody>
          {#each p2.costly as c}
            <tr>
              <td style="text-align:left">{zz(c.stellung) || t('pg.start')}</td>
              <td>{c.farbe === 'white' ? '♔' : '♚'}</td>
              <td>{c.rep}</td>
              <td>
                {c.played.map(([m, n]) => m + (n > 1 ? ` (${n}×)` : '')).join(', ')}<br />
                <span class="klein">{#each c.games as g, i}{i ? ' ' : ''}<a {...partieLink(g, g.ply)}>{zz(g.san)}</a>{/each}</span>
              </td>
              <td>{c.n}</td>
              <td>{s1(c.d)}</td>
              <td>{s1(c.dSf)}</td>
              <td><b>{P.fmt(c.share, false, en)} %</b></td>
              <td>{P.fmt(c.elo, true, en)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</div>

<style>
  .spanne {
    display: block;
    font-size: 0.75rem;
    color: var(--muted);
    white-space: nowrap;
  }
  .klein {
    font-size: 0.8rem;
    color: var(--muted);
  }
  p.klein b {
    color: var(--text);
  }
  .leiste {
    margin: 8px 0;
    display: flex;
    gap: 8px;
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .prog-db {
    display: inline-block;
    vertical-align: top;
    margin-left: 8px;
  }
  .prog-db summary {
    cursor: pointer;
  }
  .prog-db form {
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px 8px;
    margin-top: 8px;
    max-width: 640px;
    background: var(--panel);
  }
  .prog-db label {
    white-space: nowrap;
    margin-right: 8px;
  }
  .mt {
    margin-top: 4px;
  }
  .bg-tip {
    text-decoration: underline dotted;
    cursor: help;
  }
  .fehler {
    white-space: pre-wrap;
    color: var(--error);
  }
  th {
    white-space: nowrap;
  }
  .nutzen tr.unter td:first-child {
    padding-left: 1.2em;
    opacity: 0.8;
  }
  /* Handy: die Elo-Spalte muss ohne Wischen zu sehen sein; die Differenz der zwei Spalten davor entfällt */
  @media (max-width: 700px) {
    table.nutzen :is(th, td) {
      padding: 6px 4px;
      font-size: 13px;
    }
    table.nutzen :is(th, td):nth-child(5) {
      display: none;
    }
  }
</style>
