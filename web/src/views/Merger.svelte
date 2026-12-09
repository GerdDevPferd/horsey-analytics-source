<script lang="ts">
  import { parseFen } from 'chessops/fen';
  import { Chess } from 'chessops/chess';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import { t } from '../lib/i18n.svelte';
  import { folder, chooseFolder, regrant, readFile } from '../lib/files.svelte';
  import { loadAll, type LoadedRep } from '../lib/repertoires';
  import { run, recheck } from '../lib/gamesRun.svelte';
  import * as M from '../lib/merge';
  import * as T from '../lib/pgntree';
  import { moveText } from '../lib/check';

  let reps = $state.raw<LoadedRep[]>([]);
  let input = $state<M.MergeInput | null>(null);
  let paste = $state('');
  let showPaste = $state(false);
  let result = $state.raw<{ entries: M.Entry[]; moves: number } | null>(null);
  let dec = $state<Record<string, M.Decision>>({});
  let message = $state('');
  let busy = $state(false);
  let started = false;

  const target = $derived(reps.find((r) => r.file.path === input?.target) ?? null);
  const COLORS = ['#e65100', '#8e24aa', '#c2185b', '#0277bd', '#6d4c41'];

  $effect(() => {
    if (folder.status === 'ready' && !started) {
      started = true;
      init();
    }
  });

  async function init() {
    reps = await loadAll();
    input = await M.loadInput();
    if (input && !reps.some((r) => r.file.path === input!.target) && reps.length) input.target = reps[0].file.path;
    await analyse();
  }

  async function analyse() {
    message = '';
    if (!input || !target) {
      result = null;
      return;
    }
    const { text } = await readFile(target.file);
    const games = T.parseFile(input.pgn);
    result = M.analyse(games, target.color, M.altMap(T.parseFile(text)));
    const d: Record<string, M.Decision> = {};
    for (const e of result.entries) d[e.key] = e.kind === 'konflikt' ? { neu: [], alt: e.alt.map((a) => a.u) } : true;
    dec = d;
  }

  async function setInput(name: string, pgn: string) {
    input = { name, pgn, target: input?.target ?? target?.file.path ?? reps[0]?.file.path ?? '' };
    await M.saveInput($state.snapshot(input));
    await analyse();
  }
  async function onFile(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) await setInput(f.name.replace(/\.pgn$/i, ''), await f.text());
  }
  async function onPaste() {
    if (paste.trim()) await setInput(t('mg.pasted'), paste);
    showPaste = false;
    paste = '';
  }
  async function onTarget() {
    if (input) await M.saveInput($state.snapshot(input));
    await analyse();
  }

  function toggleNew(key: string, u: string) {
    const d = dec[key] as { neu: string[]; alt: string[] };
    d.neu = d.neu.includes(u) ? d.neu.filter((x) => x !== u) : [...d.neu, u];
  }
  function toggleOld(key: string, u: string) {
    const d = dec[key] as { neu: string[]; alt: string[] };
    d.alt = d.alt.includes(u) ? d.alt.filter((x) => x !== u) : [...d.alt, u];
  }

  async function applyAll() {
    if (!input || !target) return;
    busy = true;
    try {
      const r = await M.apply(target.file, target.color, T.parseFile(input.pgn), $state.snapshot(dec), input.name || 'Merger');
      message = t('mg.done', { added: r.added, removed: r.removed, file: target.name });
      reps = await loadAll();
      run.checkedFor = null;
      await recheck();
      await analyse();
      message = t('mg.done', { added: r.added, removed: r.removed, file: target.name });
    } catch (e) {
      message = String((e as Error).message ?? e);
    } finally {
      busy = false;
    }
  }

  const posOf = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const arrow = (u: string, brush: string): DrawShape => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush });
  const counts = $derived(result ? { k: result.entries.filter((e) => e.kind === 'konflikt').length, w: result.entries.filter((e) => e.kind === 'weiter').length, g: result.entries.filter((e) => e.kind === 'gegner').length } : null);
</script>

{#if folder.status === 'none'}
  <div class="panel narrow"><p>{t('ed.intro')}</p><button class="primary" onclick={chooseFolder}>{t('ed.choose')}</button></div>
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow"><button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button></div>
{:else}
  <section class="panel bar">
    <label class="file">{t('mg.load')}<input type="file" accept=".pgn,text/plain" onchange={onFile} /></label>
    <button onclick={() => (showPaste = !showPaste)}>{t('mg.paste')}</button>
    {#if input}<span class="small">{t('mg.loaded')}: <b>{input.name}</b></span>{/if}
    <label class="small">{t('mg.target')}
      {#if input}
        <select bind:value={input.target} onchange={onTarget}>
          {#each reps as r}<option value={r.file.path}>{r.color === 'white' ? '○' : '●'} {r.name}</option>{/each}
        </select>
      {/if}
    </label>
  </section>
  {#if showPaste}
    <section class="panel">
      <textarea bind:value={paste} rows="6" placeholder="1. e4 e5 2. Nf3 …"></textarea>
      <button class="primary" onclick={onPaste}>{t('mg.use')}</button>
    </section>
  {/if}

  {#if !input}
    <p class="muted">{t('mg.hint')}</p>
  {:else if result}
    <section class="panel">
      <div class="sum">
        <span>{t('mg.summary', { k: counts!.k, w: counts!.w, g: counts!.g })}</span>
        <button class="primary" onclick={applyAll} disabled={busy || !result.entries.length}>{t('mg.apply')}</button>
        {#if message}<span class="small">{message}</span>{/if}
      </div>
      {#if !result.entries.length}<p class="muted">{t('mg.nothing')}</p>{/if}
      {#each result.entries as e (e.key)}
        <div class="find">
          <div class="mini"><Board pos={posOf(e.fen)} orientation={target?.color ?? 'white'} shapes={[...e.alt.map((a) => arrow(a.u, 'green')), ...e.neu.map((n, i) => arrow(n.u, ['red', 'blue', 'yellow', 'paleRed', 'paleBlue'][i % 5]))]} interactive={false} /></div>
          <div class="text">
            <div class="head"><b>{t(e.kind === 'konflikt' ? 'mg.k' : e.kind === 'weiter' ? 'mg.w' : 'mg.g')}</b> <span class="path">{moveText(e.weg) || t('pg.start')}</span></div>
            {#if e.kind === 'konflikt'}
              {@const d = dec[e.key] as { neu: string[]; alt: string[] }}
              <p class="small muted">{t('mg.kHint')}</p>
              {#each e.alt as a}
                <label class="opt"><input type="checkbox" checked={d.alt.includes(a.u)} onchange={() => toggleOld(e.key, a.u)} /> <b class="old">{a.s}</b> <span class="muted small">{t('mg.yours')}</span></label>
              {/each}
              {#each e.neu as n, i}
                <label class="opt"><input type="checkbox" checked={d.neu.includes(n.u)} onchange={() => toggleNew(e.key, n.u)} /> <b style:color={COLORS[i % 5]}>{n.s}</b> <span class="muted small">{n.preview} · {t('mg.moves', { n: n.count })}</span>{#if n.comment}<span class="small"> – {n.comment}</span>{/if}</label>
              {/each}
            {:else}
              {#each e.neu as n, i}
                <label class="opt"><input type="checkbox" checked={dec[e.key] !== false} onchange={() => (dec[e.key] = dec[e.key] === false)} /> <b style:color={COLORS[i % 5]}>{n.s}</b> <span class="muted small">{n.preview} · {t('mg.moves', { n: n.count })}</span>{#if n.comment}<span class="small"> – {n.comment}</span>{/if}</label>
              {/each}
              {#if e.alt.length}<p class="small muted">{t('mg.known')}: {e.alt.map((a) => a.s).join(', ')}</p>{/if}
            {/if}
          </div>
        </div>
      {/each}
    </section>
  {/if}
{/if}

<style>
  .bar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .file { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--line); border-radius: 6px; padding: 4px 10px; cursor: pointer; background: var(--panel); }
  .file input { display: none; }
  select { font: inherit; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--text); padding: 3px 6px; margin-left: 4px; }
  textarea { width: 100%; font: 13px monospace; margin-bottom: 8px; }
  .sum { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 6px; }
  .find { display: flex; gap: 14px; padding: 10px 0; border-top: 1px solid var(--line); }
  .mini { width: 180px; flex: none; }
  .mini :global(coords) { display: none; }
  .text { flex: 1; min-width: 0; font-size: 13px; }
  .head { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
  .opt { display: block; margin: 4px 0; }
  .old { color: #2e7d32; }
  .narrow { max-width: 480px; }
</style>
