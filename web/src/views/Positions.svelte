<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import type { NormalMove, Role, Move } from 'chessops/types';
  import { parseUci, makeUci } from 'chessops/util';
  import { makeSan } from 'chessops/san';
  import Board from '../lib/Board.svelte';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import EnginePanel from '../lib/EnginePanel.svelte';
  import ExplorerPanel from '../lib/ExplorerPanel.svelte';
  import { t } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { folder, chooseFolder, regrant } from '../lib/files.svelte';
  import { run, ensureLoaded, recheck } from '../lib/gamesRun.svelte';
  import { explore, NeedsLogin, RateLimited } from '../lib/explorer.svelte';
  import { lichess } from '../lib/lichess.svelte';
  import * as PS from '../lib/positions';

  let settings = $state<PS.PosSettings>({ ...PS.DEFAULT_SETTINGS });
  let store = $state<PS.PosStore>({ ignored: {} });
  let counted = $state.raw(new Map<string, PS.Counted>());
  let ahead = $state.raw(new Map<string, PS.Ahead>());
  let aheadState = $state<'idle' | 'running' | 'done' | 'login' | 'error'>('idle');
  let aheadText = $state('');
  let selected = $state<string | null>(null);
  let pending = $state<string | null>(null); // gewählter Zug (UCI), noch nicht übernommen
  let message = $state('');
  let busy = $state(false);
  let showIgnored = $state(false);
  let gen = 0;
  let started = false;

  const ignoredSet = $derived(new Set(Object.keys(store.ignored)));
  const list = $derived(run.index ? PS.candidates(counted, ahead, run.index, ignoredSet, settings) : []);
  const cur = $derived(list.find((c) => c.key === selected) ?? list[0] ?? null);
  const line = $derived(cur ? PS.replayUci(cur.pfad) : null);
  const pos = $derived(line?.pos);
  const title = (sans: string[]) => sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.${s}` : s)).join(' ') || t('pg.start');
  const sanOf = (u: string) => {
    const m = parseUci(u);
    try {
      return m && pos ? makeSan(pos, m) : u;
    } catch {
      return u;
    }
  };
  const pendingShapes = $derived<DrawShape[]>(pending ? [{ orig: pending.slice(0, 2) as Key, dest: pending.slice(2, 4) as Key, brush: 'green' }] : []);
  const fmt1 = (x: number) => x.toLocaleString(navigator.language, { maximumFractionDigits: 1 });

  $effect(() => {
    if (folder.status === 'ready' && !started) {
      started = true;
      init();
    }
  });
  // anderer Eintrag gewählt → Entwurf verwerfen
  $effect(() => {
    void cur?.key;
    pending = null;
  });

  onMount(async () => {
    settings = (await get<PS.PosSettings>('positions-settings')) ?? { ...PS.DEFAULT_SETTINGS };
    store = await PS.loadStore();
  });
  onDestroy(() => gen++);

  async function init() {
    await ensureLoaded();
    recount();
    startAhead();
  }

  function recount() {
    if (!run.index) return;
    counted = PS.countGames(run.data ? Object.values(run.data.partien) : [], run.index, ignoredSet);
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function startAhead() {
    if (!run.index) return;
    const my = ++gen;
    if (!lichess.token) {
      aheadState = 'login';
      return;
    }
    aheadState = 'running';
    const found = new Map<string, PS.Ahead>();
    ahead = found;
    let requests = 0;
    let lastFlush = 0;
    try {
      await PS.lookahead(
        run.index,
        ignoredSet,
        $state.snapshot(settings),
        async (fen) => {
          for (;;) {
            try {
              const r = await explore(fen);
              requests++;
              aheadText = t('ps.requests', { n: requests });
              return { total: r.white + r.draws + r.black, moves: r.moves.map((m) => ({ uci: m.uci, n: m.white + m.draws + m.black })) };
            } catch (e) {
              if (e instanceof RateLimited) {
                aheadText = t('pg.wait');
                for (let s = 0; s < 60 && my === gen; s++) await sleep(1000);
                if (my !== gen) return null;
                continue;
              }
              throw e;
            }
          }
        },
        (k, a) => {
          found.set(k, a);
          if (Date.now() - lastFlush > 500) {
            lastFlush = Date.now();
            ahead = new Map(found);
          }
        },
        () => my !== gen,
      );
      if (my !== gen) return;
      ahead = new Map(found);
      aheadState = 'done';
    } catch (e) {
      if (my !== gen) return;
      ahead = new Map(found);
      aheadState = e instanceof NeedsLogin ? 'login' : 'error';
      aheadText = String((e as Error).message ?? e);
    }
  }

  async function saveSettings() {
    await set('positions-settings', $state.snapshot(settings));
    recount();
    startAhead();
  }

  async function ignore(k: string, ttl: string) {
    store.ignored[k] = { title: ttl, t: Date.now() };
    await PS.saveStore($state.snapshot(store));
    recount();
  }
  async function unignore(k: string) {
    delete store.ignored[k];
    await PS.saveStore($state.snapshot(store));
    recount();
    startAhead();
  }

  function pick(u: string) {
    pending = u;
    message = '';
  }
  function onBoardMove(orig: string, dest: string, promotion?: Role) {
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    pick(makeUci(m));
  }
  const fromMove = (m: Move) => pick(makeUci(m));

  async function accept() {
    if (!cur || !pending || busy) return;
    busy = true;
    message = '';
    try {
      const r = await PS.insertLine(cur.farbe, [...cur.pfad, pending]);
      message = r.added ? t('ps.added', { mv: sanOf(pending), file: r.name }) : t('ps.already');
      pending = null;
      selected = null;
      run.checkedFor = null;
      await recheck();
      recount();
      startAhead();
    } catch (e) {
      const msg = (e as Error).message;
      message = msg === 'no-file' ? t('ps.noFile') : String(msg ?? e);
    } finally {
      busy = false;
    }
  }

  function onKey(e: KeyboardEvent) {
    const tg = e.target as HTMLElement;
    if (tg.closest('input, textarea, select')) return;
    const i = cur ? list.indexOf(cur) : -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      if (list[i + 1]) selected = list[i + 1].key;
      e.preventDefault();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      if (i > 0) selected = list[i - 1].key;
      e.preventDefault();
    } else if (e.key === 'Enter' && pending) accept();
    else if (e.key === 'Escape') pending = null;
  }
</script>

<svelte:window onkeydown={onKey} />

{#if folder.status === 'none'}
  <div class="panel narrow"><p>{t('ed.intro')}</p><button class="primary" onclick={chooseFolder}>{t('ed.choose')}</button></div>
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow"><button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button></div>
{:else}
  <div class="ps">
    <aside class="panel side">
      <div class="settings">
        <label title={t('ps.schwelleTip')}>{t('ps.schwelle')} <input type="number" min="1" max="100" bind:value={settings.schwelle} onchange={saveSettings} class="n" />×</label>
        <label title={t('ps.horizontTip')}>{t('ps.horizont')} <input type="number" min="50" max="100000" step="50" bind:value={settings.horizont} onchange={saveSettings} class="n wide" /></label>
      </div>
      <p class="muted small status">
        {#if aheadState === 'running'}{t('ps.running')} {aheadText}
        {:else if aheadState === 'login'}{t('ps.login')}
        {:else if aheadState === 'error'}<span class="error">{aheadText}</span>
        {:else if aheadState === 'done'}{t('ps.done')}{/if}
      </p>
      {#if !list.length}
        <p class="muted">{run.index ? t('ps.none') : '…'}</p>
      {/if}
      <div class="list">
        {#each list as c (c.key)}
          {@const r = PS.replayUci(c.pfad)}
          <div class="item" class:active={cur?.key === c.key}>
            <button class="pick" onclick={() => (selected = c.key)}>
              <span class="ttl">{c.farbe === 'white' ? '♔' : '♚'} {title(r.sans)}</span>
              <span class="muted small">{t('ps.seenExp', { n: c.anzahl, e: fmt1(c.erwartet) })}</span>
            </button>
            <button class="x" title={t('ps.ignore')} onclick={() => ignore(c.key, title(r.sans))}>×</button>
          </div>
        {/each}
      </div>
      {#if Object.keys(store.ignored).length}
        <button class="link small" onclick={() => (showIgnored = !showIgnored)}>{t('ps.ignored', { n: Object.keys(store.ignored).length })}</button>
        {#if showIgnored}
          {#each Object.entries(store.ignored) as [k, v]}
            <div class="ign small"><span>{v.title}</span><button class="x" title={t('ps.restore')} onclick={() => unignore(k)}>↺</button></div>
          {/each}
        {/if}
      {/if}
    </aside>

    {#if cur && pos}
      <div class="center">
        <Board {pos} orientation={cur.farbe} shapes={pendingShapes} onmove={onBoardMove} />
        <div class="accept">
          {#if pending}
            <button class="primary" onclick={accept} disabled={busy} title="Enter">{t('ps.accept', { mv: sanOf(pending) })}</button>
            <button onclick={() => (pending = null)} title="Esc">{t('ps.discard')}</button>
          {:else}
            <span class="muted small">{t('ps.howTo')}</span>
          {/if}
        </div>
        {#if message}<p class="small">{message}</p>{/if}
      </div>
      <div class="right">
        <section class="panel">
          <p>{@html t('ps.info', { n: cur.anzahl, e: fmt1(cur.erwartet) })}</p>
          {#if cur.zuege.size}
            <p class="small">{t('ps.youPlayed')}
              {#each [...cur.zuege.entries()].sort((a, b) => b[1] - a[1]) as [u, n]}
                <button class="chip" onclick={() => pick(u)}>{sanOf(u)} ({n}×)</button>
              {/each}
            </p>
            <p class="small muted">
              {#each cur.partien.slice(0, 8) as g}<a href={g.link + (g.link.includes('lichess') ? '#' + (g.ply + 1) : '')} target="_blank" rel="noreferrer">{new Date(g.zeit).toLocaleDateString()}</a>{' '}{/each}
            </p>
          {/if}
        </section>
        <EnginePanel {pos} onplay={fromMove} />
        <ExplorerPanel {pos} onplay={fromMove} />
      </div>
    {/if}
  </div>
{/if}

<style>
  .ps { display: flex; gap: 16px; align-items: flex-start; }
  .side { width: 300px; flex: none; max-height: calc(100vh - 120px); overflow: auto; }
  .center { flex: 0 1 min(560px, calc(100vh - 190px)); min-width: 280px; }
  .right { flex: 1 1 300px; display: flex; flex-direction: column; gap: 12px; min-width: 260px; }
  .settings { display: flex; gap: 10px; flex-wrap: wrap; font-size: 13px; }
  input.n { width: 52px; margin: 0 4px; }
  input.n.wide { width: 70px; }
  .status { min-height: 18px; }
  .list { display: flex; flex-direction: column; }
  .item { display: flex; align-items: stretch; border-bottom: 1px solid var(--line); }
  .item.active { background: var(--accent-soft); border-radius: 4px; }
  .pick { flex: 1; text-align: left; border: none; background: none; padding: 6px 4px; display: flex; flex-direction: column; gap: 2px; }
  .ttl { font-size: 13px; }
  .x { border: none; background: none; color: var(--muted); padding: 0 6px; }
  .x:hover { color: var(--text); }
  .ign { display: flex; justify-content: space-between; align-items: center; color: var(--muted); }
  .link { border: none; background: none; padding: 6px 0; color: var(--accent); }
  .accept { display: flex; gap: 8px; align-items: center; margin-top: 10px; min-height: 34px; }
  .chip { padding: 1px 8px; margin: 2px; font-size: 13px; }
  .error { color: #c62828; }
  .narrow { max-width: 480px; }
  @media (max-width: 1000px) { .ps { flex-wrap: wrap; } .side { width: 100%; max-height: 240px; } }
</style>
