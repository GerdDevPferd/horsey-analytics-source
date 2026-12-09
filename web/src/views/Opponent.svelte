<script lang="ts">
  // Repertoire › Gegner: Partien eines Lichess-Spielers gegen dein Repertoire (wie seite_gegner im alten Programm).
  import { onMount } from 'svelte';
  import { parseUci, makeUci } from 'chessops/util';
  import { normalizeMove } from 'chessops/chess';
  import type { Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import { t } from '../lib/i18n.svelte';
  import { lichess } from '../lib/lichess.svelte';
  import { folder, chooseFolder } from '../lib/files.svelte';
  import { loadAll } from '../lib/repertoires';
  import { buildIndex, type RepIndex } from '../lib/games';
  import { openInEditor } from '../lib/nav';
  import { moveText } from '../lib/check';
  import * as D from '../lib/derive';
  import * as O from '../lib/opponent';

  let accounts = $state.raw<Record<string, D.Account>>({});
  let s = $state<O.OppSettings>({ ...O.OPP_DEFAULTS });
  let name = $state('');
  let heWhite = $state(true);
  let weg = $state<string[]>([]);
  let idx = $state.raw<RepIndex | null>(null);
  let loading = $state(false);
  let progress = $state('');
  let error = $state('');
  let ctrl: AbortController | null = null;

  onMount(async () => {
    accounts = await O.loadOpponents();
    s = await O.loadOppSettings();
    if (!accounts[s.sel]) s.sel = Object.keys(accounts)[0] ?? '';
    name = accounts[s.sel]?.name ?? '';
    if (folder.status === 'ready') idx = buildIndex(await loadAll());
  });
  $effect(() => {
    if (folder.status === 'ready' && !idx) loadAll().then((r) => (idx = buildIndex(r)));
  });
  const save = () => O.saveOppSettings($state.snapshot(s));

  const acc = $derived(accounts[s.sel] ?? null);
  const w = $derived(O.weightFn(s));
  const ex = $derived(acc ? O.explorer(acc, heWhite, weg, idx, w) : null);
  const line = $derived(O.replay(weg));
  const sum = $derived(acc && idx ? O.summarize(acc, idx, w) : null);
  const leaks = $derived(sum ? sum.leaks.filter((l) => l.farbe === (heWhite ? 'black' : 'white')) : []);
  const nWhite = $derived(acc ? acc.spiele.filter((g) => g.w).length : 0);
  const ourColor = $derived<'white' | 'black'>(heWhite ? 'black' : 'white');

  const shapes = $derived.by<DrawShape[]>(() => {
    if (!ex) return [];
    return ex.rows.slice(0, 5).map((r) => {
      const m = parseUci(r.uci) as { from: number; to: number };
      const sq = (n: number) => ('abcdefgh'[n % 8] + (Math.floor(n / 8) + 1)) as Key;
      return { orig: sq(m.from), dest: sq(m.to), brush: r.rep ? 'paleGreen' : ex.hisTurn ? 'paleRed' : 'paleBlue' };
    });
  });

  async function load() {
    error = '';
    loading = true;
    ctrl = new AbortController();
    const anzahl = Math.min(O.OPP_MAX, Math.max(10, s.anzahl || 200));
    const store = async (a: D.Account) => {
      accounts = { ...accounts, [a.name.toLowerCase()]: { ...a, spiele: [...a.spiele] } };
      await O.saveOpponents(accounts);
    };
    try {
      const a = await D.fetchAccount(name.trim(), { anzahl, tempi: [], von: '', bis: '' }, lichess.token, ctrl.signal, (n) => (progress = t('ab.progress', { n, max: anzahl })), store);
      if (!a.spiele.length) throw new Error(t('ab.noGames'));
      await store(a);
      s.sel = a.name.toLowerCase();
      weg = [];
      save();
    } catch (e) {
      const m = (e as Error).message;
      error = m === 'name' ? t('ab.badName') : m === 'notfound' ? t('ab.notFound') : m;
    } finally {
      loading = false;
      progress = '';
      ctrl = null;
    }
  }
  async function remove() {
    const { [s.sel]: _, ...rest } = accounts;
    accounts = rest;
    await O.saveOpponents(rest);
    s.sel = Object.keys(rest)[0] ?? '';
    weg = [];
    save();
  }
  function side(white: boolean) {
    heWhite = white;
    weg = [];
  }
  function play(uci: string) {
    weg = [...line.weg, uci];
  }
  function onBoardMove(orig: string, dest: string, promotion?: Role) {
    const m = parseUci(orig + dest + (promotion ? promotion[0] : ''));
    if (!m) return;
    const nm = normalizeMove(line.pos, m);
    if (line.pos.isLegal(nm)) play(makeUci(nm));
  }
  function back(i: number) {
    weg = line.weg.slice(0, i);
  }
  function keys(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest('input,select,textarea')) return;
    if (e.key === 'ArrowLeft' && line.weg.length) {
      back(line.weg.length - 1);
      e.preventDefault();
    } else if (e.key === 'ArrowRight' && ex?.rows.length) {
      play(ex.rows[0].uci);
      e.preventDefault();
    }
  }
  function openLeak(l: O.Leak) {
    heWhite = l.farbe === 'black';
    weg = [...l.weg, l.uci];
  }
  const pc = (x: number) => (x * 100).toLocaleString(navigator.language, { maximumFractionDigits: x < 0.1 ? 1 : 0 }) + ' %';
</script>

<svelte:window onkeydown={keys} />

<section class="panel form">
  <label>Lichess <input bind:value={name} placeholder={t('gm.name')} size="14" onkeydown={(e) => e.key === 'Enter' && name.trim() && !loading && load()} /></label>
  <label>{t('gg.last')} <input type="number" min="10" max={O.OPP_MAX} step="50" bind:value={s.anzahl} class="n" /> {t('rp.games')}</label>
  {#if loading}<button onclick={() => ctrl?.abort()}>{t('pg.cancel')}</button> <span class="muted small">{progress}</span>
  {:else}<button class="primary" onclick={load} disabled={!name.trim()}>{t('gg.load')}</button>{/if}
  {#if Object.keys(accounts).length}
    <select bind:value={s.sel} onchange={() => { weg = []; name = accounts[s.sel]?.name ?? ''; save(); }}>
      {#each Object.entries(accounts) as [k, a]}<option value={k}>{a.name} · {a.spiele.length} {t('rp.games')} · {new Date(a.zeit).toLocaleDateString()}</option>{/each}
    </select>
    <button class="x" title={t('ab.delete')} onclick={remove}>×</button>
  {/if}
  {#if error}<span class="error small">{error}</span>{/if}
</section>

{#if !acc}
  <p class="muted">{t('gg.hint')}</p>
{:else}
  <div class="row">
    <span class="seg">
      <button class:active={heWhite} onclick={() => side(true)}>{t('gg.withWhite', { name: acc.name })} ({nWhite})</button>
      <button class:active={!heWhite} onclick={() => side(false)}>{t('gg.withBlack', { name: acc.name })} ({acc.spiele.length - nWhite})</button>
    </span>
    <label class="small" title={t('ab.gewTip')}><input type="checkbox" bind:checked={s.gewichtet} onchange={save} /> {t('ab.gew')}</label>
    {#if s.gewichtet}<label class="small">{t('ab.halbwert')} <input type="number" min="1" bind:value={s.halbwert} onchange={save} class="n s" /></label>{/if}
    {#if sum}
      <span class="muted small">{t('gg.inRep', { n: sum.inRep[ourColor], of: sum.games[ourColor] })}</span>
    {:else if folder.status !== 'ready'}
      <span class="small">{t('gg.noFolder')} <button onclick={chooseFolder}>{t('ed.choose')}</button></span>
    {/if}
  </div>

  <div class="gg">
    <div class="center">
      <Board pos={line.pos} orientation={ourColor} {shapes} onmove={onBoardMove} />
      <div class="path small">
        <button class="chip" onclick={() => back(0)}>{t('gg.start')}</button>
        {#each line.sans as san, i}<button class="mv" onclick={() => back(i + 1)}>{i % 2 === 0 ? `${i / 2 + 1}.` : ''}{san}</button>{/each}
      </div>
    </div>
    <div class="right">
      <section class="panel">
        <div class="head small">
          {#if ex}
            <span>{ex.hisTurn ? t('gg.hisMoves', { name: acc.name }) : t('gg.yourMoves', { name: acc.name })}</span>
            {#if ex.prob !== null && line.weg.length}<span class="muted" title={t('gg.probTip')}>{t('gg.prob')}: {pc(ex.prob)}</span>{/if}
          {/if}
        </div>
        {#if ex && ex.rows.length}
          <table>
            <thead><tr><th>{t('gg.move')}</th><th class="num">{t('rp.games')}</th><th class="num">{t('gg.share')}</th><th class="num" title={t('gg.scoreTip', { name: acc.name })}>{t('gg.score', { name: acc.name })}</th><th></th></tr></thead>
            <tbody>
              {#each ex.rows as r}
                <tr class:unsure={r.n < 5} onclick={() => play(r.uci)}>
                  <td><b>{r.san}</b></td>
                  <td class="num">{r.n}</td>
                  <td class="num">{pc(r.share)}</td>
                  <td class="num">{r.score === null ? '–' : pc(r.score)}</td>
                  <td>{#if idx}{#if r.rep}<span class="ok" title={ex.hisTurn ? t('gg.coveredTip') : t('gg.repTip')}>●</span>{:else if ex.hisTurn && ex.inRep}<span class="bad" title={t('gg.gapTip')}>●</span>{/if}{/if}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <p class="muted small">{t('gg.noGames')}</p>
        {/if}
        {#if ex && !ex.hisTurn && idx}
          <p class="small">{#if ex.mine.length}{t('gg.yourRep')}: <b>{ex.mine.join(', ')}</b>{:else}<span class="muted">{t('gg.notInRep')}</span>{/if}</p>
        {/if}
        <p class="small"><button onclick={() => openInEditor(ourColor, line.sans)}>{t('rp.editor')}</button></p>
      </section>

      {#if sum}
        <section class="panel">
          <h3>{t('gg.leaks', { name: acc.name })}</h3>
          {#if leaks.length}
            <table>
              <thead><tr><th>{t('ab.line')}</th><th class="num">{t('gg.times')}</th><th></th></tr></thead>
              <tbody>
                {#each leaks.slice(0, 40) as l}
                  <tr>
                    <td class="link-row" onclick={() => openLeak(l)}>{moveText(l.sans)} <b class="bad-t">{moveText([...l.sans, l.san]).split(' ').at(-1)}</b></td>
                    <td class="num">{l.n} / {l.of}</td>
                    <td><button class="small" onclick={() => openInEditor(l.farbe, l.sans)}>{t('rp.editor')}</button></td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {:else}
            <p class="muted small">{t('gg.noLeaks')}</p>
          {/if}
        </section>
      {/if}
    </div>
  </div>
{/if}

<style>
  .form, .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .row { margin: 0 0 10px; }
  input.n { width: 70px; }
  input.n.s { width: 52px; }
  select { font: inherit; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--text); padding: 3px 6px; }
  .seg { display: inline-flex; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; }
  .seg button { border: none; border-radius: 0; background: none; padding: 4px 10px; }
  .seg button.active { background: var(--accent-soft); }
  .x { border: none; background: none; color: var(--muted); font-size: 15px; }
  .gg { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
  .center { flex: 0 1 min(560px, calc(100vh - 210px)); min-width: 280px; }
  .right { flex: 1 1 340px; display: flex; flex-direction: column; gap: 12px; min-width: 280px; }
  .path { display: flex; flex-wrap: wrap; gap: 2px; margin-top: 8px; }
  .path .mv { border: none; background: none; padding: 1px 3px; }
  .path .mv:last-child { font-weight: 600; }
  .chip { padding: 1px 8px; }
  .head { display: flex; justify-content: space-between; margin-bottom: 6px; }
  h3 { margin: 0 0 8px; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; color: var(--muted); font-weight: 500; border-bottom: 1px solid var(--line); padding: 4px 6px; }
  td { padding: 3px 6px; border-bottom: 1px solid var(--line); }
  tbody tr { cursor: pointer; }
  tbody tr:hover { background: var(--accent-soft); }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  tr.unsure td { color: var(--muted); }
  .ok { color: #2e7d32; }
  .bad, .bad-t { color: #c62828; }
  .error { color: #c62828; }
</style>
