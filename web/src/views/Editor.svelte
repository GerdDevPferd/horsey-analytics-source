<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { normalizeMove } from 'chessops/chess';
  import { parseUci, makeSquare, makeUci } from 'chessops/util';
  import { parseSan } from 'chessops/san';
  import type { Move, NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import MoveTree from '../lib/MoveTree.svelte';
  import EnginePanel from '../lib/EnginePanel.svelte';
  import { sfArrows, hoverArrow, repArrows } from '../lib/arrows';
  import ExplorerPanel from '../lib/ExplorerPanel.svelte';
  import type { EngineLine } from '../lib/engine';
  import { t } from '../lib/i18n.svelte';
  import { get, set, del } from '../lib/db';
  import { loadAll, type LoadedRep } from '../lib/repertoires';
  import { folder, chooseFolder, regrant, readFile, writeFile, ChangedOutside, type RepFile } from '../lib/files.svelte';
  import * as T from '../lib/pgntree';

  let file = $state<RepFile | null>(null);
  let games = $state.raw<T.PgnGame[]>([]);
  let lastModified = 0;
  let version = $state(0); // erhöht sich bei jeder Änderung am Baum
  let chapter = $state(0);
  let path = $state<number[]>([]);
  let orientation = $state<'white' | 'black'>('white');
  let color = $state<'white' | 'black'>('white');
  let engineOn = $state(false);
  let lines = $state<EngineLine[]>([]);
  let showEval = $state(false);
  let showComments = $state(true);
  let status = $state('');
  let error = $state('');
  let commentText = $state('');
  let commentDirty = false;
  let confirmDelete = $state(false);
  let saveChain: Promise<unknown> = Promise.resolve();

  const game = $derived(games[chapter]);
  const pos = $derived.by(() => {
    void version;
    return game ? T.positionAt(game, path) : null;
  });
  const lastMove = $derived.by((): [string, string] | undefined => {
    void version;
    const m = game ? (T.lastMoveAt(game, path) as NormalMove | undefined) : undefined;
    return m ? [makeSquare(m.from), makeSquare(m.to)] : undefined;
  });
  const startPly = $derived.by(() => {
    if (!game) return 0;
    const p = T.startPos(game);
    return (p.fullmoves - 1) * 2 + (p.turn === 'black' ? 1 : 0);
  });
  const known = $derived.by(() => {
    void version;
    return game ? T.nodeAt(game, path).children.map((c) => c.data.san.replace(/[+#!?]/g, '')) : [];
  });
  let hover = $state<string | null>(null);
  const repUcis = $derived.by(() => {
    void version;
    if (!game || !pos) return [];
    const out: string[] = [];
    for (const c of T.nodeAt(game, path).children) {
      const m = parseSan(pos, c.data.san);
      if (m) out.push(makeUci(m));
    }
    return out;
  });
  const shapes = $derived.by((): DrawShape[] => {
    if (hover) return [...repArrows(repUcis), ...hoverArrow(hover)];
    return [...repArrows(repUcis), ...(engineOn && pos ? sfArrows(lines, pos.turn) : [])];
  });
  const byColor = $derived({
    white: folder.files.filter((f) => colors[f.path] !== 'black'),
    black: folder.files.filter((f) => colors[f.path] === 'black'),
  });
  let colors = $state<Record<string, 'white' | 'black'>>({});

  async function openFile(f: RepFile, keepPlace = false) {
    error = '';
    const { text, lastModified: lm } = await readFile(f);
    const parsed = T.parseFile(text);
    file = f;
    games = parsed.length ? parsed : T.parseFile('[Event "?"]\n\n*');
    lastModified = lm;
    color = T.colorOf(games);
    colors[f.path] = color;
    orientation = color;
    if (!keepPlace) {
      chapter = 0;
      path = [];
    } else {
      chapter = Math.min(chapter, games.length - 1);
      path = validPath(path);
    }
    version++;
    remember();
  }

  function validPath(p: number[]): number[] {
    const out: number[] = [];
    let n = games[chapter].moves;
    for (const i of p) {
      if (!n.children[i]) break;
      out.push(i);
      n = n.children[i];
    }
    return out;
  }

  function remember() {
    if (file) set('editor-place', { file: file.path, chapter, path: $state.snapshot(path) });
  }

  function save() {
    if (!file) return;
    const f = file;
    const text = T.writeFile(games);
    status = t('ed.saving');
    saveChain = saveChain.then(async () => {
      try {
        lastModified = await writeFile(f, text, lastModified);
        status = t('ed.saved');
        setTimeout(() => status === t('ed.saved') && (status = ''), 1500);
      } catch (e) {
        status = '';
        if (e instanceof ChangedOutside) {
          error = t('ed.changedOutside', { file: f.path });
          await openFile(f, true);
        } else error = String(e);
      }
    });
  }

  function select(p: number[]) {
    flushComment();
    path = p;
    confirmDelete = false;
    remember();
  }

  function play(m: Move) {
    if (!game || !pos) return;
    flushComment();
    const nm = normalizeMove(pos, m);
    if (!pos.isLegal(nm)) return;
    const r = T.addMove(game, path, pos, nm);
    path = r.path;
    version++;
    if (r.added) save();
    remember();
  }

  function onBoardMove(orig: string, dest: string, promotion?: Role) {
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    play(m);
  }

  function edit(fn: () => number[]) {
    if (!game) return;
    flushComment();
    path = fn();
    version++;
    save();
    remember();
  }

  const doMainline = () => edit(() => T.makeMainline(game, path));
  const doPromote = () => edit(() => T.promote(game, path));
  function doDelete() {
    if (!path.length) return;
    if (!confirmDelete) {
      confirmDelete = true;
      return;
    }
    confirmDelete = false;
    edit(() => T.deleteAt(game, path));
  }

  // Kommentar: speichert nach 1,5 s Tipp-Pause oder beim Verlassen des Felds.
  let commentTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    void version;
    if (game && !commentDirty) commentText = T.getComment(game, path);
  });
  function onCommentInput() {
    commentDirty = true;
    clearTimeout(commentTimer);
    commentTimer = setTimeout(flushComment, 1500);
  }
  function flushComment() {
    clearTimeout(commentTimer);
    if (!commentDirty || !game) return;
    commentDirty = false;
    if (T.getComment(game, path) === commentText.trim()) return;
    T.setComment(game, path, commentText);
    version++;
    save();
  }

  function onKey(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !game) return;
    const node = T.nodeAt(game, path);
    if (e.key === 'ArrowLeft') select(path.slice(0, -1));
    else if (e.key === 'ArrowRight') node.children.length && select([...path, 0]);
    else if (e.key === 'ArrowUp') select(T.siblingPath(game, path, -1));
    else if (e.key === 'ArrowDown') select(T.siblingPath(game, path, 1));
    else if (e.key === 'Home') select([]);
    else if (e.key === 'End') select(T.mainlineEnd(game, path));
    else if (e.key === 'f' || e.key === 'F') orientation = orientation === 'white' ? 'black' : 'white';
    else if (e.key === ' ') engineOn = !engineOn;
    else if (e.key === 'Delete') doDelete();
    else return;
    e.preventDefault();
  }

  // aktiven Zug im Baum sichtbar halten
  let treeEl: HTMLDivElement | undefined = $state();
  $effect(() => {
    const k = path.join('.');
    tick().then(() => treeEl?.querySelector(`[data-path="${k}"]`)?.scrollIntoView({ block: 'nearest' }));
  });

  onMount(async () => {
    showEval = (await get<boolean>('editor-eval')) ?? false;
    showComments = (await get<boolean>('editor-comments')) ?? true;
  });

  // nach dem Einlesen des Ordners: zuletzt geöffnete Datei wieder öffnen, Farben der Dateien ermitteln
  let restoredFor: string | null = null;
  $effect(() => {
    if (folder.status !== 'ready' || restoredFor === folder.name) return;
    restoredFor = folder.name;
    (async () => {
      const goto = await get<{ farbe: 'white' | 'black'; sans: string[] }>('editor-goto');
      if (goto) {
        await del('editor-goto');
        if (await gotoLine(goto.farbe, goto.sans)) return finishColors();
      }
      const place = await get<{ file: string; chapter: number; path: number[] }>('editor-place');
      const f = folder.files.find((x) => x.path === place?.file) ?? folder.files[0];
      if (f) {
        await openFile(f);
        if (place && f.path === place.file) {
          chapter = Math.min(place.chapter, games.length - 1);
          path = validPath(place.path);
        }
      }
      await finishColors();
    })();
  });

  async function finishColors() {
      for (const x of folder.files) {
        if (colors[x.path]) continue;
        try {
          colors[x.path] = T.colorOf(T.parseFile((await readFile(x)).text));
        } catch {
          /* unlesbar: bleibt bei Weiß */
        }
      }
  }

  /** Von anderswo (Partien, Auswertung): Datei der passenden Farbe mit dem längsten passenden Anfang öffnen. */
  async function gotoLine(farbe: 'white' | 'black', sans: string[]): Promise<boolean> {
    const strip = (x: string) => x.replace(/[+#!?]/g, '');
    let best: { rep: LoadedRep; chapter: number; path: number[] } | null = null;
    for (const rep of await loadAll()) {
      if (rep.color !== farbe) continue;
      rep.games.forEach((g, ci) => {
        let n = g.moves;
        const p: number[] = [];
        for (const san of sans) {
          const i = n.children.findIndex((c) => strip(c.data.san) === strip(san));
          if (i < 0) break;
          p.push(i);
          n = n.children[i];
        }
        if (!best || p.length > best.path.length) best = { rep, chapter: ci, path: p };
      });
    }
    const b = best as { rep: LoadedRep; chapter: number; path: number[] } | null;
    if (!b) return false;
    await openFile(b.rep.file);
    chapter = b.chapter;
    path = b.path;
    remember();
    return true;
  }
</script>

<svelte:window onkeydown={onKey} />

{#if !folder.supported}
  <div class="panel narrow"><p>{t('ed.noSupport')}</p></div>
{:else if folder.status === 'none'}
  <div class="panel narrow">
    <h2>{t('ed.folder')}</h2>
    <p>{t('ed.intro')}</p>
    <button class="primary" onclick={chooseFolder}>{t('ed.choose')}</button>
  </div>
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow">
    <button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button>
    <button onclick={chooseFolder}>{t('ed.change')}</button>
  </div>
{:else if !folder.files.length}
  <div class="panel narrow">
    <p>{t('ed.noFiles')}</p>
    <button onclick={chooseFolder}>{t('ed.change')}</button>
  </div>
{:else}
  <div class="editor">
    <div class="col-tree">
      <div class="files">
        <select value={file?.path} onchange={(e) => { const f = folder.files.find((x) => x.path === (e.target as HTMLSelectElement).value); if (f) openFile(f); }}>
          {#each [['white', byColor.white], ['black', byColor.black]] as [c, list]}
            {#if (list as RepFile[]).length}
              <optgroup label={c === 'white' ? t('ed.white') : t('ed.black')}>
                {#each list as RepFile[] as f}<option value={f.path}>{f.path.replace(/\.pgn$/i, '')}</option>{/each}
              </optgroup>
            {/if}
          {/each}
        </select>
        {#if games.length > 1}
          <select bind:value={chapter} onchange={() => select([])}>
            {#each games as g, i}<option value={i}>{T.chapterName(g, i)}</option>{/each}
          </select>
        {/if}
      </div>
      <div class="toggles">
        <label><input type="checkbox" bind:checked={showEval} onchange={() => set('editor-eval', showEval)} /> {t('ed.showEval')}</label>
        <label><input type="checkbox" bind:checked={showComments} onchange={() => set('editor-comments', showComments)} /> {t('ed.showComments')}</label>
        <span class="status muted">{status}</span>
      </div>
      {#if error}<p class="error">{error}</p>{/if}
      <div class="panel tree" bind:this={treeEl}>
        <button class="mv start" class:active={path.length === 0} onclick={() => select([])}>{t('ed.start')}</button>
        {#if game}
          {#key `${version}-${chapter}`}
            <MoveTree root={game.moves} {startPly} current={path.join('.')} {showEval} {showComments} gameComment={T.getComment(game, [])} onselect={select} />
          {/key}
        {/if}
      </div>
      <p class="muted keys">{t('ed.keys')}</p>
    </div>

    <div class="col-board">
      {#if pos}
        <Board {pos} {orientation} {lastMove} {shapes} onmove={onBoardMove} />
      {/if}
      <div class="toolbar">
        <button onclick={() => select(path.slice(0, -1))} disabled={!path.length}>◀</button>
        <button onclick={() => game && T.nodeAt(game, path).children.length && select([...path, 0])}>▶</button>
        <span class="sep"></span>
        <button onclick={doMainline} disabled={!path.some((i) => i > 0)}>{t('ed.mainline')}</button>
        <button onclick={doPromote} disabled={!path.some((i) => i > 0)}>{t('ed.promote')}</button>
        <button class:danger={confirmDelete} onclick={doDelete} disabled={!path.length}>{confirmDelete ? t('ed.deleteAsk') : t('ed.delete')}</button>
      </div>
    </div>

    <div class="col-side">
      {#if pos}
        <EnginePanel {pos} bind:on={engineOn} bind:lines onplay={play} />
        <ExplorerPanel {pos} {known} onplay={play} onhover={(u) => (hover = u)} musterAuto={known.length === 0} />
      {/if}
      <section class="panel">
        <h2>{t('ed.comment')}</h2>
        <textarea rows="3" bind:value={commentText} oninput={onCommentInput} onblur={flushComment}></textarea>
      </section>
    </div>
  </div>
{/if}

<style>
  .narrow {
    max-width: 560px;
  }
  .narrow h2 {
    font-size: 16px;
    margin: 0 0 8px;
  }
  .narrow button {
    margin-top: 10px;
  }
  .editor {
    display: grid;
    grid-template-columns: minmax(240px, 320px) minmax(300px, 600px) minmax(280px, 1fr);
    gap: 18px;
    align-items: start;
  }
  @media (max-width: 1100px) {
    .editor {
      grid-template-columns: minmax(300px, 600px) 1fr;
    }
    .col-tree {
      grid-column: 1 / -1;
      order: 3;
    }
  }
  .files {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  select {
    font: inherit;
    padding: 5px 6px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--text);
  }
  .toggles {
    display: flex;
    gap: 12px;
    margin: 8px 0;
    font-size: 13px;
    align-items: center;
  }
  .status {
    margin-left: auto;
  }
  .tree {
    max-height: calc(100vh - 230px);
    overflow-y: auto;
    padding: 10px 12px;
  }
  .start {
    border: none;
    background: none;
    padding: 0 3px;
    border-radius: 4px;
    color: var(--muted);
    font-size: 12px;
  }
  .start.active {
    background: var(--accent);
    color: #fff;
  }
  .keys {
    font-size: 12px;
  }
  .toolbar {
    display: flex;
    gap: 6px;
    margin-top: 10px;
    flex-wrap: wrap;
  }
  .sep {
    flex: 1;
  }
  .danger {
    border-color: var(--error);
    color: var(--error);
  }
  .col-side {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  h2 {
    font-size: 15px;
    margin: 0 0 8px;
  }
  textarea {
    width: 100%;
    font: inherit;
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 6px 8px;
    resize: vertical;
  }
</style>
