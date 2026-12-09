<script lang="ts">
  import { openInAnalysis as openAnalysisTab } from '../lib/analysis';
  import { onMount } from 'svelte';
  import { Chess } from 'chessops/chess';
  import { parseSan } from 'chessops/san';
  import { makeSquare } from 'chessops/util';
  import type { NormalMove } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import { t } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { folder, chooseFolder, regrant } from '../lib/files.svelte';
  import * as G from '../lib/games';
  import { run, ensureLoaded, fetchNew, names } from '../lib/gamesRun.svelte';
  import { trSettings } from '../lib/trainerSettings.svelte';
  import Report from './Report.svelte';
  import Prognose from './Prognose.svelte';

  let tab = $state<'list' | 'nov' | 'dev' | 'open' | 'prog'>('list');

  let open = $state<string | null>(null);
  let limit = $state(100);

  let fColor = $state<'all' | 'white' | 'black'>('all');
  let fStatus = $state<'all' | G.Status>('all');
  let fTempo = $state('all');
  let fMoves = $state('');

  let lichessName = $state('');

  const list = $derived.by(() => {
    void run.version;
    const data = run.data;
    return data ? Object.values(data.partien).sort((a, b) => b.zeit_ms - a.zeit_ms) : [];
  });
  const repeats = $derived(G.repeatCounts(list));
  const tempos = $derived([...new Set(list.map((g) => g.tempo))].sort());
  const movePrefix = $derived(normalizeMoves(fMoves));
  const filtered = $derived(
    list.filter(
      (g) =>
        (fColor === 'all' || g.farbe === fColor) &&
        (fStatus === 'all' || g.check?.status === fStatus) &&
        (fTempo === 'all' || g.tempo === fTempo) &&
        (!movePrefix || g.moves.startsWith(movePrefix)),
    ),
  );
  const summary = $derived.by(() => {
    const s = { ende: 0, abweichung: 0, neuerung: 0, nicht_im_rep: 0 } as Record<G.Status, number>;
    for (const g of filtered) if (g.check) s[g.check.status]++;
    return s;
  });

  /** Eingabe wie „1.e4 c5 2.Sf3“ → „e4 c5 Nf3“ (deutsche Figurenbuchstaben erlaubt) */
  function normalizeMoves(s: string): string {
    const de: Record<string, string> = { S: 'N', L: 'B', T: 'R', D: 'Q', K: 'K' };
    return s
      .replace(/\d+\.(\.\.)?/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map((m) => m.replace(/^[SLTDK]/, (c) => de[c]).replace(/=([SLTD])/, (_, c) => `=${de[c]}`))
      .join(' ');
  }

  onMount(async () => {
    lichessName = (await names()).lichess;
    await ensureLoaded();
  });

  $effect(() => {
    if (folder.status === 'ready') ensureLoaded();
  });

  function saveName() {
    set('lichess-name', lichessName.trim());
  }

  const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(navigator.language, { day: '2-digit', month: '2-digit', year: '2-digit' });

  function moveNo(ply: number) {
    return `${Math.floor(ply / 2) + 1}.${ply % 2 ? '..' : ''}`;
  }

  function statusText(g: G.GameEntry): string {
    const c = g.check;
    if (!c) return '';
    const n = repeats.get(g.id) ?? 1;
    const times = n > 1 ? ` (${n}×)` : '';
    if (c.status === 'abweichung') return t('gm.devText', { mv: moveNo(c.halbzuege) + c.gespielt, exp: (c.erwartet ?? []).join(', ') }) + times;
    if (c.status === 'neuerung') return t('gm.novText', { mv: moveNo(c.halbzuege) + c.gespielt }) + times;
    if (c.status === 'ende') return t('gm.endText', { n: Math.ceil(c.halbzuege / 2) }) + times;
    return t('gm.notInRep');
  }

  function boardFor(g: G.GameEntry) {
    const pos = Chess.default();
    const sans = g.moves.split(' ');
    const c = g.check!;
    const upto = c.status === 'abweichung' || c.status === 'neuerung' ? c.halbzuege : c.halbzuege;
    let last: [string, string] | undefined;
    for (let i = 0; i < upto && i < sans.length; i++) {
      const m = parseSan(pos, sans[i]) as NormalMove | undefined;
      if (!m) break;
      last = [makeSquare(m.from), makeSquare(m.to)];
      pos.play(m);
    }
    const shapes: DrawShape[] = [];
    if (c.gespielt) {
      const m = parseSan(pos, c.gespielt) as NormalMove | undefined;
      if (m) shapes.push({ orig: makeSquare(m.from) as Key, dest: makeSquare(m.to) as Key, brush: c.status === 'abweichung' ? 'red' : 'yellow' });
      for (const e of c.erwartet ?? []) {
        const mm = parseSan(pos, e) as NormalMove | undefined;
        if (mm) shapes.push({ orig: makeSquare(mm.from) as Key, dest: makeSquare(mm.to) as Key, brush: 'green' });
      }
    }
    return { pos, last, shapes };
  }

  async function openInAnalysis(g: G.GameEntry) {
    const sans = g.moves.split(' ');
    const pos = Chess.default();
    const ucis: string[] = [];
    for (const s of sans) {
      const m = parseSan(pos, s) as NormalMove | undefined;
      if (!m) break;
      ucis.push(makeSquare(m.from) + makeSquare(m.to) + (m.promotion ? m.promotion[0] : ''));
      pos.play(m);
    }
    const cursor = Math.min(ucis.length, (g.check?.halbzuege ?? 0) + 1);
    await openAnalysisTab('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ucis, cursor, '', g.farbe === 'black');
  }
</script>

{#if folder.status === 'none'}
  <div class="panel narrow">
    <p>{t('ed.intro')}</p>
    <button class="primary" onclick={chooseFolder}>{t('ed.choose')}</button>
  </div>
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow"><button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button></div>
{:else}
  <div class="games">
    <section class="panel bar">
      <label>Lichess <input bind:value={lichessName} onchange={saveName} placeholder={t('gm.name')} size="14" /></label>
      <button class="primary" onclick={fetchNew} disabled={run.busy}>{t('gm.fetch')}</button>
      <label class="small"><input type="checkbox" bind:checked={trSettings.fromGames} onchange={() => set('trainer-settings', $state.snapshot(trSettings))} /> {t('gm.asReview')}</label>
      <span class="muted">{run.progress}</span>
      {#if run.data?.zuletzt_geladen && !run.busy}<span class="muted small">{t('gm.last')} {new Date(run.data.zuletzt_geladen).toLocaleString(navigator.language, { dateStyle: 'short', timeStyle: 'short' })}</span>{/if}
      {#if run.error}<span class="error">{run.error}</span>{/if}
    </section>

    <div class="tabs">
      {#each [['list', t('gm.tabList')], ['nov', t('gm.tabNov')], ['dev', t('gm.tabDev')], ['open', t('gm.tabOpen')], ['prog', t('gm.tabProg')]] as [id, label]}
        <button class:active={tab === id} onclick={() => (tab = id as typeof tab)}>{label}</button>
      {/each}
    </div>

    {#if tab === 'prog'}
      <Prognose />
    {:else if tab !== 'list'}
      <Report tab={tab as 'nov' | 'dev' | 'open'} />
    {:else}
    <section class="panel filters">
      <select bind:value={fColor}>
        <option value="all">{t('gm.allColors')}</option>
        <option value="white">♔ {t('ed.white')}</option>
        <option value="black">♚ {t('ed.black')}</option>
      </select>
      <select bind:value={fStatus}>
        <option value="all">{t('gm.allStatus')}</option>
        <option value="abweichung">{t('gm.dev')} ({summary.abweichung})</option>
        <option value="neuerung">{t('gm.nov')} ({summary.neuerung})</option>
        <option value="ende">{t('gm.end')} ({summary.ende})</option>
        <option value="nicht_im_rep">{t('gm.notInRep')} ({summary.nicht_im_rep})</option>
      </select>
      <select bind:value={fTempo}>
        <option value="all">{t('gm.allTempo')}</option>
        {#each tempos as tp}<option value={tp}>{tp}</option>{/each}
      </select>
      <input bind:value={fMoves} placeholder={t('gm.movesFilter')} size="24" />
      <span class="muted">{t('gm.count', { n: filtered.length })}</span>
    </section>

    {#if !list.length}
      <div class="panel"><p class="muted">{t('gm.none')}</p></div>
    {:else}
      <div class="panel list">
        {#each filtered.slice(0, limit) as g (g.id)}
          {@const r = G.ownResult(g)}
          <div class="row" class:open={open === g.id}>
            <button class="line" onclick={() => (open = open === g.id ? null : g.id)}>
              <span class="date">{fmtDate(g.zeit_ms)}</span>
              <span class="res {r}">{r === 'S' ? '1' : r === 'N' ? '0' : r === 'R' ? '½' : '–'}</span>
              <span class="who">{g.farbe === 'white' ? '♔' : '♚'} {g.gegner}{g.gegnerElo ? ` (${g.gegnerElo})` : ''}</span>
              <span class="tempo muted">{g.tempo}</span>
              <span class="status {g.check?.status}">{statusText(g)}</span>
              {#if g.neu}<span class="badge">{t('gm.new')}</span>{/if}
            </button>
            {#if open === g.id && g.check}
              {@const b = boardFor(g)}
              <div class="detail">
                <div class="mini"><Board pos={b.pos} orientation={g.farbe} lastMove={b.last} shapes={b.shapes} interactive={false} /></div>
                <div class="info">
                  {#if g.opening}<p>{g.opening}</p>{/if}
                  {#if g.check.linie}<p class="muted">{g.check.linie}</p>{/if}
                  <p class="links">
                    <a class="button" href={G.linkAt(g, g.check.halbzuege + 1)} target="_blank" rel="noopener">{g.plattform === 'lichess' ? 'Lichess' : 'Chess.com'}</a>
                    <button onclick={() => openInAnalysis(g)}>{t('tr.analysis')}</button>
                  </p>
                </div>
              </div>
            {/if}
          </div>
        {/each}
        {#if filtered.length > limit}<button class="more" onclick={() => (limit += 200)}>{t('gm.more')}</button>{/if}
      </div>
    {/if}
    {/if}
  </div>
{/if}

<style>
  .narrow {
    max-width: 560px;
  }
  .tabs {
    display: flex;
    gap: 4px;
  }
  .tabs button {
    border: none;
    background: none;
    padding: 6px 12px;
    border-radius: 6px;
    font-weight: 500;
    color: var(--muted);
  }
  .tabs button.active {
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 0 0 1px var(--line);
  }
  .games {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 1100px;
  }
  .bar,
  .filters {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  .small {
    font-size: 12px;
  }
  select {
    font: inherit;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--text);
    padding: 4px 6px;
  }
  .list {
    padding: 4px 0;
  }
  .row {
    border-bottom: 1px solid var(--line);
  }
  .row:last-child {
    border-bottom: none;
  }
  .line {
    width: 100%;
    display: flex;
    gap: 12px;
    align-items: baseline;
    border: none;
    background: none;
    border-radius: 0;
    padding: 7px 14px;
    text-align: left;
  }
  .line:hover {
    background: var(--accent-soft);
  }
  .date {
    width: 70px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .res {
    width: 18px;
    text-align: center;
    font-weight: 700;
  }
  .res.S {
    color: #2e7d32;
  }
  .res.N {
    color: var(--error);
  }
  .who {
    width: 220px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tempo {
    width: 80px;
  }
  .status {
    flex: 1;
  }
  .status.abweichung {
    color: var(--error);
  }
  .status.neuerung {
    color: #b26a00;
  }
  .status.nicht_im_rep {
    color: var(--muted);
  }
  .badge {
    font-size: 11px;
    background: var(--accent);
    color: #fff;
    border-radius: 8px;
    padding: 0 6px;
  }
  .detail {
    display: flex;
    gap: 18px;
    padding: 8px 14px 14px;
    flex-wrap: wrap;
  }
  .mini {
    width: 300px;
  }
  .info {
    flex: 1;
    min-width: 200px;
  }
  .links {
    display: flex;
    gap: 8px;
  }
  .more {
    margin: 8px 14px;
  }
</style>
