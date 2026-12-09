<script lang="ts">
  import { set } from '../lib/db';
  import { parseFen } from 'chessops/fen';
  import { Chess, type Position } from 'chessops/chess';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import { t } from '../lib/i18n.svelte';
  import { folder, chooseFolder, regrant } from '../lib/files.svelte';
  import { loadAll } from '../lib/repertoires';
  import { run, ensureLoaded, recheck } from '../lib/gamesRun.svelte';
  import { openInEditor } from '../lib/nav';
  import * as C from '../lib/check';
  import type { Color } from '../lib/games';

  let color = $state<Color>('white');
  let st = $state.raw<{ white: C.Positions; black: C.Positions } | null>(null);
  let ignored = $state<Record<string, string>>({});
  let busy = $state(false);
  let message = $state('');
  let limit = $state<Record<string, number>>({});
  let started = false;

  $effect(() => {
    if (folder.status === 'ready' && !started) {
      started = true;
      load();
    }
  });

  async function load() {
    ignored = await C.loadIgnored();
    const reps = await loadAll();
    st = { white: C.collect(reps.filter((r) => r.color === 'white')), black: C.collect(reps.filter((r) => r.color === 'black')) };
    await ensureLoaded();
    await set('rc-zeit', Date.now()); // Startseite: „Repertoire-Check …“
  }

  const other = $derived<Color>(color === 'white' ? 'black' : 'white');
  const an = $derived(st ? C.analyse(st[color], color) : null);
  const oc = $derived(st ? C.otherColor(st[color], color, st[other]) : []);
  const tr = $derived.by(() => {
    void run.version;
    return st && run.data ? C.gameTranspositions(st[color], color, Object.values(run.data.partien)) : [];
  });
  const ocShown = $derived(oc.filter((f) => !(f.key in ignored)));
  const ocIgn = $derived(oc.filter((f) => f.key in ignored));
  const trShown = $derived(tr.filter((f) => !(f.key in ignored)));
  const trIgn = $derived(tr.filter((f) => f.key in ignored));
  const attachable = $derived(trShown.filter((f) => f.attachable));

  const posOf = (fen: string): Position => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const arrow = (u: string, brush: string): DrawShape => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush });
  const lim = (k: string) => limit[k] ?? 10;
  const more = (k: string) => (limit[k] = lim(k) + 20);

  async function ignore(key: string, text: string) {
    ignored[key] = text;
    await C.saveIgnored($state.snapshot(ignored));
  }
  async function unignore(key: string) {
    delete ignored[key];
    await C.saveIgnored($state.snapshot(ignored));
  }

  async function after(msg: string) {
    message = msg;
    await load();
    run.checkedFor = null;
    await recheck();
  }
  async function fill() {
    busy = true;
    try {
      const n = await C.fillGaps(color);
      await after(t('ck.filled', { n }));
    } catch (e) {
      message = String((e as Error).message ?? e);
    } finally {
      busy = false;
    }
  }
  async function adopt() {
    busy = true;
    try {
      const n = await C.adoptTranspositions(color, attachable);
      await after(t('ck.adopted', { n }));
    } catch (e) {
      message = String((e as Error).message ?? e);
    } finally {
      busy = false;
    }
  }
  const sansOf = (o: C.Occ[]) => o.reduce((a, b) => (b.sans.length < a.sans.length ? b : a)).sans;
</script>

{#snippet mini(fen: string, shapes: DrawShape[] = [])}
  <div class="mini"><Board pos={posOf(fen)} orientation={color} {shapes} interactive={false} /></div>
{/snippet}

{#snippet occList(group: C.Occ[])}
  <ul>
    {#each group as o}
      <li>
        <span class="path">{C.moveText(o.sans) || t('pg.start')}</span>
        {#if o.next.size}→ <b>{[...o.next.values()].join(', ')}</b>{:else}<span class="muted">→ {t('ck.ends')}</span>{/if}
        <span class="muted small">{o.chapter}</span>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet groupSection(id: string, title: string, hint: string, list: C.Occ[][], cls: string)}
  <details class="sec" open={list.length > 0}>
    <summary>{title} <span class="badge {list.length ? cls : 'ok'}">{list.length}</span></summary>
    {#if list.length}<p class="muted small">{hint}</p>{/if}
    {#each list.slice(0, lim(id)) as g}
      <div class="find">
        {@render mini(g[0].fen, [...new Set(g.flatMap((o) => [...o.next.keys()]))].map((u) => arrow(u, 'green')))}
        <div class="text">
          <div class="head"><span class="muted small">{g[0].file}</span>
            <button class="small" onclick={() => openInEditor(color, sansOf(g))}>{t('rp.editor')}</button></div>
          {@render occList(g)}
        </div>
      </div>
    {/each}
    {#if list.length > lim(id)}<button class="link" onclick={() => more(id)}>{t('ck.more', { n: list.length - lim(id) })}</button>{/if}
  </details>
{/snippet}

{#if folder.status === 'none'}
  <div class="panel narrow"><p>{t('ed.intro')}</p><button class="primary" onclick={chooseFolder}>{t('ed.choose')}</button></div>
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow"><button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button></div>
{:else}
  <section class="panel bar">
    <select bind:value={color}>
      <option value="white">♔ {t('ed.white')}</option>
      <option value="black">♚ {t('ed.black')}</option>
    </select>
    <button onclick={fill} disabled={busy || !an?.gaps.length} title={t('ck.fillTip')}>{t('ck.fill')}</button>
    <button onclick={adopt} disabled={busy || !attachable.length} title={t('ck.adoptTip')}>{t('ck.adopt', { n: attachable.length })}</button>
    {#if message}<span class="small">{message}</span>{/if}
  </section>

  {#if !st || !an}
    <p class="muted">…</p>
  {:else}
    <section class="panel">
      {@render groupSection('c', t('ck.conflicts'), t('ck.conflictsHint'), an.conflicts, 'bad')}
      {@render groupSection('g', t('ck.gaps'), t('ck.gapsHint'), an.gaps, 'warn')}

      <details class="sec" open={ocShown.length > 0}>
        <summary>{t('ck.other', { c: t(other === 'white' ? 'ed.white' : 'ed.black') })} <span class="badge {ocShown.length ? 'warn' : 'ok'}">{ocShown.length}</span></summary>
        {#if ocShown.length}<p class="muted small">{t('ck.otherHint')}</p>{/if}
        {#each ocShown.slice(0, lim('o')) as f (f.key)}
          <div class="find">
            {@render mini(f.fen, [...[...f.known.keys()].map((u) => arrow(u, 'green')), ...[...f.missing.keys()].map((u) => arrow(u, 'yellow'))])}
            <div class="text">
              <div class="head"><b>{t('ck.missing')}: {[...f.missing.values()].join(', ')}</b>
                <button class="small" onclick={() => openInEditor(color, f.pathThis)}>{t('rp.editor')}</button>
                <button class="x" title={t('ck.ignore')} onclick={() => ignore(f.key, C.moveText(f.pathThis))}>×</button></div>
              <ul>
                <li><span class="path">{C.moveText(f.pathOther)}</span> → <b class="mine">{[...f.missing.values()].join(', ')}</b> <span class="muted small">{t('ck.youPlay')}</span></li>
                <li><span class="path">{C.moveText(f.pathThis)}</span> → <b class="known">{[...f.known.values()].join(', ')}</b> <span class="muted small">{t('ck.prepared', { file: f.file })}</span></li>
              </ul>
            </div>
          </div>
        {/each}
        {#if ocShown.length > lim('o')}<button class="link" onclick={() => more('o')}>{t('ck.more', { n: ocShown.length - lim('o') })}</button>{/if}
        {#if ocIgn.length}
          <details class="ign"><summary class="small">{t('ck.ignored', { n: ocIgn.length })}</summary>
            {#each ocIgn as f}<div class="small">{C.moveText(f.pathThis)} → {[...f.missing.values()].join(', ')} <button class="x" title={t('ps.restore')} onclick={() => unignore(f.key)}>↺</button></div>{/each}
          </details>
        {/if}
      </details>

      <details class="sec" open={trShown.length > 0}>
        <summary>{t('ck.trans')} <span class="badge {trShown.length ? 'warn' : 'ok'}">{trShown.length}</span></summary>
        {#if trShown.length}<p class="muted small">{t('ck.transHint')}</p>{/if}
        {#each trShown.slice(0, lim('t')) as f (f.key)}
          <div class="find">
            {@render mini(f.fen, [arrow(f.uci, 'green')])}
            <div class="text">
              <div class="head"><b>{f.games.length}× · {t('ck.oppPlayed', { mv: f.san })}</b>
                <button class="small" onclick={() => openInEditor(color, f.pathRep)}>{t('rp.editor')}</button>
                <button class="x" title={t('ck.ignore')} onclick={() => ignore(f.key, C.moveText(f.pathGame) + ' ' + f.san)}>×</button></div>
              <ul>
                <li><span class="path">{C.moveText([...f.pathGame, f.san])}</span> <span class="muted small">{t('ck.inGames')}</span></li>
                <li><span class="path">{C.moveText(f.pathRep)}</span> <span class="muted small">{t('ck.inRep')}</span></li>
              </ul>
              {#if !f.attachable}<p class="muted small">{t('ck.notAttachable')}</p>{/if}
              <p class="small">{#each f.games.slice(0, 6) as x}<a href={x.g.link + (x.g.link.includes('lichess') ? (color === 'black' ? '/black' : '') + '#' + x.ply : '')} target="_blank" rel="noreferrer">{new Date(x.g.zeit_ms).toLocaleDateString()}</a>{' '}{/each}</p>
            </div>
          </div>
        {/each}
        {#if trShown.length > lim('t')}<button class="link" onclick={() => more('t')}>{t('ck.more', { n: trShown.length - lim('t') })}</button>{/if}
        {#if trIgn.length}
          <details class="ign"><summary class="small">{t('ck.ignored', { n: trIgn.length })}</summary>
            {#each trIgn as f}<div class="small">{C.moveText(f.pathGame)} {f.san} <button class="x" title={t('ps.restore')} onclick={() => unignore(f.key)}>↺</button></div>{/each}
          </details>
        {/if}
      </details>

      {@render groupSection('s', t('ck.sides'), t('ck.sidesHint'), an.sides, 'info')}
    </section>
  {/if}
{/if}

<style>
  .bar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  select { font: inherit; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--text); padding: 4px 6px; }
  .sec { border-bottom: 1px solid var(--line); padding: 8px 0; }
  .sec > summary { cursor: pointer; font-weight: 600; font-size: 14px; }
  .badge { display: inline-block; min-width: 20px; text-align: center; border-radius: 10px; padding: 0 6px; font-size: 12px; font-weight: 500; color: #fff; background: var(--muted); }
  .badge.ok { background: #2e7d32; }
  .badge.bad { background: #c62828; }
  .badge.warn { background: #e65100; }
  .badge.info { background: #1565c0; }
  .find { display: flex; gap: 14px; padding: 10px 0; border-top: 1px solid var(--line); }
  .mini { width: 180px; flex: none; }
  .mini :global(coords) { display: none; }
  .text { flex: 1; min-width: 0; font-size: 13px; }
  .head { display: flex; gap: 8px; align-items: center; }
  .head .x { margin-left: auto; }
  ul { margin: 6px 0; padding-left: 18px; }
  li { margin: 3px 0; }
  .path { font-variant-numeric: tabular-nums; }
  .mine { color: #e65100; }
  .known { color: #2e7d32; }
  .x { border: none; background: none; color: var(--muted); font-size: 15px; }
  .link { border: none; background: none; color: var(--accent); padding: 6px 0; }
  .ign { margin-top: 6px; color: var(--muted); }
  .narrow { max-width: 480px; }
</style>
