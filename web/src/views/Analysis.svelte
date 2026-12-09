<script lang="ts">
  import { onMount } from 'svelte';
  import { Chess, normalizeMove, type Position } from 'chessops/chess';
  import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen';
  import { makeSan } from 'chessops/san';
  import { chessgroundMove } from 'chessops/compat';
  import { parseUci, makeUci } from 'chessops/util';
  import type { Move, NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import type { EngineLine } from '../lib/engine';
  import EnginePanel from '../lib/EnginePanel.svelte';
  import ExplorerPanel from '../lib/ExplorerPanel.svelte';
  import { t } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';

  // Einfache Hauptlinie; der volle Variantenbaum kommt mit dem Editor in Etappe 2.
  let startFen = $state(INITIAL_FEN);
  let moves = $state<Move[]>([]);
  let cursor = $state(0); // Anzahl gespielter Züge bis zur gezeigten Stellung
  let orientation = $state<'white' | 'black'>('white');
  let engineOn = $state(true);
  let lines = $state<EngineLine[]>([]);
  let fenInput = $state('');
  let fenError = $state('');

  function positionAt(n: number): Position {
    const pos = Chess.fromSetup(parseFen(startFen).unwrap()).unwrap();
    for (const m of moves.slice(0, n)) pos.play(m);
    return pos;
  }

  const pos = $derived(positionAt(cursor));
  const fen = $derived(makeFen(pos.toSetup()));

  const sanList = $derived.by(() => {
    const p = positionAt(0);
    const startPly = (p.fullmoves - 1) * 2 + (p.turn === 'black' ? 1 : 0);
    return moves.map((m, i) => {
      const san = makeSan(p, m);
      p.play(m);
      return { san, ply: startPly + i };
    });
  });

  const lastMove = $derived.by((): [string, string] | undefined => {
    if (cursor === 0) return undefined;
    const [a, b] = chessgroundMove(moves[cursor - 1]);
    return [a, b];
  });

  const shapes = $derived.by((): DrawShape[] => {
    if (!engineOn) return [];
    return lines
      .filter((l) => l.pv.length)
      .map((l, i) => {
        const orig = l.pv[0].slice(0, 2);
        const dest = l.pv[0].slice(2, 4);
        return { orig: orig as Key, dest: dest as Key, brush: i === 0 ? 'paleBlue' : 'paleGrey' };
      });
  });

  function play(m: Move) {
    const p = pos;
    const nm = normalizeMove(p, m);
    if (!p.isLegal(nm)) return;
    // gleicher Zug wie der nächste in der Linie: nur vorwärts gehen
    if (cursor < moves.length && makeUci(moves[cursor]) === makeUci(nm)) {
      cursor++;
      return;
    }
    moves = [...moves.slice(0, cursor), nm];
    cursor = moves.length;
  }

  function onBoardMove(orig: string, dest: string, promotion?: Role) {
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    play(m);
  }

  function go(n: number) {
    cursor = Math.max(0, Math.min(moves.length, n));
  }

  function reset() {
    startFen = INITIAL_FEN;
    moves = [];
    cursor = 0;
  }

  function loadFen() {
    const parsed = parseFen(fenInput.trim());
    if (parsed.isErr || Chess.fromSetup(parsed.value).isErr) {
      fenError = t('an.fenBad');
      return;
    }
    fenError = '';
    startFen = makeFen(parsed.value);
    moves = [];
    cursor = 0;
    fenInput = '';
  }

  function lichessUrl() {
    const sans = sanList.slice(0, cursor).map((s) => s.san).join(' ');
    if (startFen === INITIAL_FEN) return `https://lichess.org/analysis/pgn/${encodeURIComponent(sans)}`;
    return `https://lichess.org/analysis/standard/${fen.replace(/ /g, '_')}`;
  }

  function onKey(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowLeft') go(cursor - 1);
    else if (e.key === 'ArrowRight') go(cursor + 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(moves.length);
    else if (e.key === 'f' || e.key === 'F') orientation = orientation === 'white' ? 'black' : 'white';
    else if (e.key === ' ') engineOn = !engineOn;
    else return;
    e.preventDefault();
  }

  // Stellung und Züge bleiben nach dem Schließen erhalten.
  let restored = $state(false);
  onMount(async () => {
    const saved = await get<{ startFen: string; moves: string[]; cursor: number; engineOn: boolean }>('analysis');
    if (saved) {
      startFen = saved.startFen;
      moves = saved.moves.map((u) => parseUci(u)!).filter(Boolean);
      cursor = Math.min(saved.cursor, moves.length);
      engineOn = saved.engineOn;
    }
    restored = true;
  });

  $effect(() => {
    if (!restored) return;
    set('analysis', { startFen, moves: moves.map(makeUci), cursor, engineOn });
  });

</script>

<svelte:window onkeydown={onKey} />

<div class="analysis">
  <div class="left">
    <Board {pos} {orientation} {lastMove} {shapes} onmove={onBoardMove} />
    <div class="toolbar">
      <button onclick={() => go(0)} title="Pos1">⏮</button>
      <button onclick={() => go(cursor - 1)} title="←">◀</button>
      <button onclick={() => go(cursor + 1)} title="→">▶</button>
      <button onclick={() => go(moves.length)} title="Ende">⏭</button>
      <span class="sep"></span>
      <button onclick={() => (orientation = orientation === 'white' ? 'black' : 'white')} title="F">{t('an.flip')}</button>
      <button onclick={reset}>{t('an.reset')}</button>
      <a class="button" href={lichessUrl()} target="_blank" rel="noopener">{t('an.lichess')}</a>
    </div>
  </div>

  <div class="right">
    <EnginePanel {pos} bind:on={engineOn} bind:lines onplay={play} />

    <section class="panel moves">
      {#if moves.length === 0}
        <p class="muted">{t('an.keys')}</p>
      {:else}
        <div class="movelist">
          {#each sanList as s, i}
            {#if s.ply % 2 === 0 || i === 0}<span class="num">{Math.floor(s.ply / 2) + 1}.{s.ply % 2 ? '..' : ''}</span>{/if}
            <button class="mv" class:active={cursor === i + 1} onclick={() => go(i + 1)}>{s.san}</button>
          {/each}
        </div>
      {/if}
    </section>

    <ExplorerPanel {pos} onplay={play} />

    <section class="panel fen">
      <code class="fenline">{fen}</code>
      <form onsubmit={(e) => { e.preventDefault(); loadFen(); }}>
        <input placeholder="FEN" bind:value={fenInput} />
        <button type="submit" disabled={!fenInput.trim()}>{t('an.fen')}</button>
      </form>
      {#if fenError}<p class="error">{fenError}</p>{/if}
    </section>
  </div>
</div>

<style>
  .analysis {
    display: flex;
    gap: 24px;
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .left {
    flex: 0 1 640px;
    min-width: 280px;
  }
  .right {
    flex: 1 1 320px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 280px;
  }
  .toolbar {
    display: flex;
    gap: 6px;
    margin-top: 10px;
    flex-wrap: wrap;
    align-items: center;
  }
  .sep {
    flex: 1;
  }
  .movelist {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 4px;
    align-items: baseline;
    font-size: 14px;
  }
  .num {
    color: var(--muted);
    margin-left: 4px;
  }
  .mv {
    border: none;
    background: none;
    padding: 2px 4px;
  }
  .mv.active {
    background: var(--accent-soft);
    border-radius: 4px;
  }
  .fenline {
    display: block;
    font-size: 12px;
    color: var(--muted);
    word-break: break-all;
    margin-bottom: 8px;
  }
  form {
    display: flex;
    gap: 6px;
  }
  form input {
    flex: 1;
  }
</style>
