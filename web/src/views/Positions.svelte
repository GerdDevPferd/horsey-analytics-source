<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import type { NormalMove, Role, Move } from 'chessops/types';
  import { parseUci, makeUci } from 'chessops/util';
  import { makeSan } from 'chessops/san';
  import Board from '../lib/Board.svelte';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import EnginePanel from '../lib/EnginePanel.svelte';
  import { sfArrows, hoverArrow } from '../lib/arrows';
  import type { EngineLine } from '../lib/engine';
  import ExplorerPanel from '../lib/ExplorerPanel.svelte';
  import { t } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { folder, chooseFolder, regrant } from '../lib/files.svelte';
  import { run, ensureLoaded, recheck } from '../lib/gamesRun.svelte';
  import { explore, NeedsLogin, RateLimited } from '../lib/explorer.svelte';
  import { lichess } from '../lib/lichess.svelte';
  import { openInEditor } from '../lib/nav';
  import * as PS from '../lib/positions';
  import * as RA from '../lib/rare';
  import * as WK from '../lib/weak';
  import * as FA from '../lib/traps';
  import { explorerFilter } from '../lib/explorer.svelte';
  import * as B from '../lib/batch.svelte';
  import { loadAll } from '../lib/repertoires';
  import { SPEEDS, RATINGS } from '../lib/explorer.svelte';
  import type { Color } from '../lib/games';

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

  type Kat = 'neu' | 'selten' | 'schwach' | 'fallen';
  let kat = $state<Kat>('neu');
  let rare = $state.raw<RA.RareResult | null>(null);
  let rareN = $state(10000);
  let rareS = $state(0.69);
  let rareState = $state<'idle' | 'running' | 'error'>('idle');
  let rareText = $state('');
  let weak = $state.raw<WK.WeakData>({ zuege: {}, enden: {} });
  let weakBasis = $state.raw<WK.Basis[]>([]);
  let maxLoss = $state(10);
  let maxEnd = $state(40);
  let traps = $state.raw<FA.TrapData>({ filter: '', stellungen: {} });
  let trapPos = $state.raw<FA.OppPos[]>([]);
  let faShare = $state(10);
  let faLoss = $state(15);

  interface Item {
    key: string;
    farbe: Color;
    weg: string[];
    small: string;
    cand?: PS.Candidate;
    cut?: RA.Cut;
    gap?: RA.NoData;
    wk?: WK.WeakEntry;
    fa?: FA.TrapEntry;
  }

  const ignoredSet = $derived(new Set(Object.keys(store.ignored)));
  const items = $derived.by((): Item[] => {
    if (kat === 'neu') {
      if (!run.index) return [];
      return PS.candidates(counted, ahead, run.index, ignoredSet, settings).map((c) => ({ key: c.key, farbe: c.farbe, weg: c.pfad, small: t('ps.seenExp', { n: c.anzahl, e: fmt1(c.erwartet) }), cand: c }));
    }
    if (kat === 'selten') {
      if (!rare) return [];
      const out: Item[] = [];
      for (const f of ['white', 'black'] as Color[]) {
        const r = rare.farben[f];
        if (!r) continue;
        for (const c of r.schnitte) out.push({ key: `s|${f}|${c.ucis.join(',')}`, farbe: f, weg: c.ucis, small: t('ra.small', { e: fmtE(c.erwartet), n: c.darunter }), cut: c });
        for (const g of r.luecken) out.push({ key: `s|${f}|${g.ucis.join(',')}`, farbe: f, weg: g.ucis, small: t('ra.noDataSmall', { n: g.darunter }), gap: g });
      }
      return out.filter((x) => !ignoredSet.has(x.key));
    }
    if (kat === 'fallen') {
      return FA.entries(trapPos, traps, run.index, faShare, faLoss)
        .filter((x) => !ignoredSet.has(x.key))
        .map((x) => ({ key: x.key, farbe: x.farbe, weg: x.weg, small: t('fa.small', { mv: x.san, a: Math.round(x.m.anteil * 100), l: Math.round(x.m.verlust) }) + (x.antwort.length ? '' : ' · ' + t('fa.noReply')), fa: x }));
    }
    return WK.entries(weakBasis, weak, maxLoss, maxEnd)
      .filter((w) => !ignoredSet.has(w.key))
      .map((w) => ({
        key: w.key,
        farbe: w.farbe,
        weg: w.weg,
        small: w.kind === 'move' ? t('wk.moveSmall', { mv: WK.sanAt(w.weg, w.mine!), loss: Math.round(w.loss), best: WK.sanAt(w.weg, w.best!) }) : t('wk.endSmall', { g: Math.round(w.chance), cp: fmtCp(w.cp) }),
        wk: w,
      }));
  });
  const list = $derived(items);
  const cur = $derived(list.find((c) => c.key === selected) ?? list[0] ?? null);
  const line = $derived(cur ? PS.replayUci(cur.weg) : null);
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
  let sfLines = $state<EngineLine[]>([]);
  let hover = $state<string | null>(null);
  const pendingShapes = $derived<DrawShape[]>([
    ...(pending ? [{ orig: pending.slice(0, 2) as Key, dest: pending.slice(2, 4) as Key, brush: 'green' }] : []),
    ...(hover ? hoverArrow(hover) : pos ? sfArrows(sfLines, pos.turn) : []),
  ]);
  const fmt1 = (x: number) => x.toLocaleString(navigator.language, { maximumFractionDigits: 1 });
  const fmtE = (x: number) => (x === 0 ? '0' : x < 0.01 ? '< 0,01' : x.toLocaleString(navigator.language, { maximumFractionDigits: 2 }));
  const fmtCp = (cp: number) => (Math.round(cp) > 0 ? '+' : Math.round(cp) < 0 ? '−' : '') + (Math.abs(Math.round(cp)) / 100).toLocaleString(navigator.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  $effect(() => {
    if (folder.status === 'ready' && !started) {
      started = true;
      init();
    }
  });
  // Startseite: Zahl der offenen Stellungen merken, sobald die Vorausschau fertig ist
  $effect(() => {
    if (aheadState === 'done' && run.index) set('start-offen', PS.candidates(counted, ahead, run.index, ignoredSet, settings).length);
  });
  // Sprung von der Startseite: #positions/selten
  {
    const hk = /#positions\/(neu|selten|schwach|fallen)/.exec(location.hash);
    if (hk) kat = hk[1] as Kat;
  }
  // anderer Eintrag gewählt → Entwurf verwerfen
  $effect(() => {
    void cur?.key;
    pending = null;
  });

  onMount(async () => {
    settings = (await get<PS.PosSettings>('positions-settings')) ?? { ...PS.DEFAULT_SETTINGS };
    store = await PS.loadStore();
    rare = (await get<RA.RareResult>('rare')) ?? null;
    if (rare) {
      rareN = rare.partien;
      rareS = rare.schwelle;
    }
    weak = await WK.loadWeak();
    const w = await get<{ loss: number; end: number }>('weak-settings');
    if (w) ({ loss: maxLoss, end: maxEnd } = w);
    traps = await FA.loadTraps();
    const fs = await get<{ share: number; loss: number }>('traps-settings');
    if (fs) ({ share: faShare, loss: faLoss } = fs);
  });

  async function refreshBasis() {
    weakBasis = WK.basis(await loadAll());
  }
  $effect(() => {
    if (kat === 'schwach' && folder.status === 'ready') refreshBasis();
  });
  const weakTodo = $derived(WK.todo(weakBasis, weak).length);

  const filterSig = () => JSON.stringify($state.snapshot(explorerFilter));
  async function refreshTraps() {
    trapPos = FA.oppPositions(await loadAll());
  }
  $effect(() => {
    if (kat === 'fallen' && folder.status === 'ready') refreshTraps();
  });
  const trapTodo = $derived(traps.filter && traps.filter !== JSON.stringify(explorerFilter) ? trapPos.length : FA.todo(trapPos, traps).length);
  async function startTraps() {
    await refreshTraps();
    await B.runTraps(await loadAll(), filterSig(), (d) => (traps = d));
  }
  function saveTrapSettings() {
    set('traps-settings', { share: faShare, loss: faLoss });
  }

  async function startWeak() {
    await refreshBasis();
    await B.runWeak(await loadAll(), (d) => (weak = d));
  }
  function saveWeakSettings() {
    set('weak-settings', { loss: maxLoss, end: maxEnd });
  }

  async function startRare() {
    if (!run.index) return;
    if (!lichess.token) {
      rareState = 'error';
      rareText = t('ps.login');
      return;
    }
    const my = ++rareGen;
    rareState = 'running';
    const conv = (r: { white: number; draws: number; black: number; moves: { uci: string; white: number; draws: number; black: number }[] }) => ({ total: r.white + r.draws + r.black, moves: r.moves.map((m) => ({ uci: m.uci, n: m.white + m.draws + m.black })) });
    const withWait = async (f: () => Promise<PS.Stat | null>) => {
      for (;;) {
        try {
          return await f();
        } catch (e) {
          if (!(e instanceof RateLimited)) throw e;
          rareText = t('pg.wait');
          for (let i = 0; i < 60 && my === rareGen; i++) await sleep(1000);
          if (my !== rareGen) return null;
        }
      }
    };
    try {
      const r = await RA.computeRare(
        run.index,
        rareN,
        rareS,
        (fen) => withWait(async () => conv(await explore(fen))),
        (fen) => withWait(async () => conv(await explore(fen, { db: 'lichess', speeds: [...SPEEDS], ratings: [0, ...RATINGS] }))),
        (n) => (rareText = t('ps.requests', { n })),
        () => my !== rareGen,
      );
      if (my !== rareGen || !r) return;
      rare = r;
      await set('rare', r);
      rareState = 'idle';
    } catch (e) {
      if (my !== rareGen) return;
      rareState = 'error';
      rareText = String((e as Error).message ?? e);
    }
  }
  let rareGen = 0;
  onDestroy(() => {
    gen++;
    rareGen++;
  });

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
      const r = await PS.insertLine(cur.farbe, [...cur.weg, pending]);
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
      <div class="kats">
        <button class:active={kat === 'neu'} onclick={() => (kat = 'neu')}>{t('ps.katNeu')}</button>
        <button class:active={kat === 'selten'} onclick={() => (kat = 'selten')}>{t('ps.katSelten')}</button>
        <button class:active={kat === 'schwach'} onclick={() => (kat = 'schwach')}>{t('ps.katSchwach')}</button>
        <button class:active={kat === 'fallen'} onclick={() => (kat = 'fallen')}>{t('ps.katFallen')}</button>
      </div>
      {#if kat === 'neu'}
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
      {:else if kat === 'selten'}
        <div class="settings">
          <label title={t('ra.nTip')}>{t('ra.n')} <input type="number" min="100" step="1000" bind:value={rareN} class="n wide" /></label>
          <label title={t('ra.sTip')}>{t('ra.s')} <input type="number" min="0.01" step="0.1" bind:value={rareS} class="n" />×</label>
          {#if rareState === 'running'}<button onclick={() => { rareGen++; rareState = 'idle'; }}>{t('pg.cancel')}</button>
          {:else}<button class="primary" onclick={startRare} disabled={!run.index}>{rare ? t('pg.recompute') : t('pg.compute')}</button>{/if}
        </div>
        <p class="muted small status">
          {#if rareState === 'running'}{t('ps.running')} {rareText}
          {:else if rareState === 'error'}<span class="error">{rareText}</span>
          {:else if rare}{t('ra.stand', { n: (rare.farben.white?.gesamt ?? 0) + (rare.farben.black?.gesamt ?? 0), s: (rare.farben.white?.selten ?? 0) + (rare.farben.black?.selten ?? 0) })}
          {:else}{t('ra.hint')}{/if}
        </p>
      {:else if kat === 'fallen'}
        <div class="settings">
          <label title={t('fa.shareTip')}>{t('fa.share')} <input type="number" min="5" max="100" bind:value={faShare} onchange={saveTrapSettings} class="n" />%</label>
          <label title={t('fa.lossTip')}>{t('fa.loss')} <input type="number" min="10" max="100" bind:value={faLoss} onchange={saveTrapSettings} class="n" />Pp</label>
        </div>
        <p class="muted small status">
          {#if B.job.kind === 'traps'}{B.job.text} <button onclick={B.cancel}>{t('pg.cancel')}</button>
          {:else if !lichess.token}{t('fa.needLogin')}
          {:else if trapTodo}<button class="primary" onclick={startTraps} disabled={B.job.busy}>{t('fa.start', { n: trapTodo })}</button>
          {:else}{t('fa.done')}{/if}
          {#if B.job.error}<span class="error">{B.job.error}</span>{/if}
        </p>
      {:else}
        <div class="settings">
          <label title={t('wk.lossTip')}>{t('wk.loss')} <input type="number" min="1" max="100" bind:value={maxLoss} onchange={saveWeakSettings} class="n" />Pp</label>
          <label title={t('wk.endTip')}>{t('wk.end')} <input type="number" min="1" max="100" bind:value={maxEnd} onchange={saveWeakSettings} class="n" />%</label>
        </div>
        <p class="muted small status">
          {#if B.job.kind === 'weak'}{B.job.text} <button onclick={B.cancel}>{t('pg.cancel')}</button>
          {:else if weakTodo}<button class="primary" onclick={startWeak} disabled={B.job.busy}>{t('wk.start', { n: weakTodo })}</button>
          {:else}{t('wk.done')}{/if}
          {#if B.job.error}<span class="error">{B.job.error}</span>{/if}
        </p>
      {/if}
      {#if !list.length}
        <p class="muted">{kat === 'neu' ? (run.index ? t('ps.none') : '…') : kat === 'selten' ? (rare ? t('ra.none') : '') : kat === 'fallen' ? (traps.zeit ? t('fa.none') : t('fa.hint')) : t('wk.none')}</p>
      {/if}
      <div class="list">
        {#each list as c (c.key)}
          {@const r = PS.replayUci(c.weg)}
          <div class="item" class:active={cur?.key === c.key}>
            <button class="pick" onclick={() => (selected = c.key)}>
              <span class="ttl">{c.farbe === 'white' ? '♔' : '♚'} {title(r.sans)}</span>
              <span class="muted small">{c.small}</span>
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
          {#if cur.cand}
            {@const cd = cur.cand}
            <p>{@html t('ps.info', { n: cd.anzahl, e: fmt1(cd.erwartet) })}</p>
            {#if cd.zuege.size}
              <p class="small">{t('ps.youPlayed')}
                {#each [...cd.zuege.entries()].sort((a, b) => b[1] - a[1]) as [u, n]}
                  <button class="chip" onclick={() => pick(u)}>{sanOf(u)} ({n}×)</button>
                {/each}
              </p>
              <p class="small muted">
                {#each cd.partien.slice(0, 8) as g}<a href={g.link + (g.link.includes('lichess') ? '#' + (g.ply + 1) : '')} target="_blank" rel="noreferrer">{new Date(g.zeit).toLocaleDateString()}</a>{' '}{/each}
              </p>
            {/if}
          {:else if cur.cut}
            {@const c = cur.cut}
            <p>{@html t('ra.info', { N: rare?.partien.toLocaleString(navigator.language) ?? '', e: fmtE(c.erwartet), p: Math.round(c.p1 * 100) })}</p>
            <p>{@html t('ra.info2', { n: c.darunter, mv: c.eigen.join(', ') })}</p>
            <p class="small muted">{t('ra.cand')}</p>
          {:else if cur.gap}
            <p>{t('ra.noData')}</p>
          {:else if cur.fa}
            {@const x = cur.fa}
            <p>{@html t('fa.info', { mv: x.san, a: Math.round(x.m.anteil * 100), n: x.m.n, l: Math.round(x.m.verlust), best: x.best || '?' })}</p>
            <p>{@html t('fa.info2', { p: Math.round(x.m.punkte * 100) }) + (x.strafe ? ' · ' + t('fa.refute', { mv: x.strafe }) : '')}</p>
            {#if x.antwortSan.length}<p>{@html t('fa.answer', { mv: x.antwortSan.join(', ') })}</p>
            {:else}<p class="small muted">{t('fa.noAnswer')}</p>{/if}
            {#if x.strafe && !x.antwort.includes(x.strafeUci)}<p class="small"><button class="chip" onclick={() => pick(x.strafeUci)}>{x.strafe}</button> <span class="muted">{x.file}</span></p>{/if}
          {:else if cur.wk}
            {@const w = cur.wk}
            {#if w.kind === 'move'}
              <p>{@html t('wk.info', { mv: WK.sanAt(w.weg, w.mine!), g: Math.round(w.chance), cp: fmtCp(w.cp) })}</p>
              <p>{@html t('wk.info2', { mv: WK.sanAt(w.weg, w.best!), g: Math.round(w.bestChance!), cp: fmtCp(w.bestCp!) })}</p>
              <p>{@html t('wk.info3', { loss: Math.round(w.loss) })}</p>
              <p class="small"><button class="chip" onclick={() => pick(w.best!)}>{WK.sanAt(w.weg, w.best!)}</button> <span class="muted">{w.file}</span></p>
            {:else}
              <p>{@html t('wk.endInfo', { g: Math.round(w.chance), cp: fmtCp(w.cp) })}</p>
              <p class="small muted">{t('wk.endHint')} · {w.file}</p>
            {/if}
          {/if}
          <p class="small"><button onclick={() => openInEditor(cur.farbe, line?.sans ?? [])}>{t('rp.editor')}</button></p>
        </section>
        <EnginePanel {pos} bind:lines={sfLines} onplay={fromMove} />
        <ExplorerPanel {pos} ls="st" farbe={cur.farbe} onplay={fromMove} onhover={(u) => (hover = u)} />
      </div>
    {/if}
  </div>
{/if}

<style>
  .ps { display: flex; gap: 16px; align-items: flex-start; }
  .side { width: 300px; flex: none; max-height: calc(100vh - 120px); overflow: auto; }
  .center { flex: 0 1 min(560px, calc(100vh - 190px)); min-width: 280px; }
  .right { flex: 1 1 300px; display: flex; flex-direction: column; gap: 12px; min-width: 260px; }
  .kats { display: flex; gap: 2px; margin-bottom: 8px; }
  .kats button { flex: 1; border: none; background: none; padding: 4px 6px; border-bottom: 2px solid transparent; color: var(--muted); }
  .kats button.active { color: var(--text); border-bottom-color: var(--accent); }
  .settings { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 13px; }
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
