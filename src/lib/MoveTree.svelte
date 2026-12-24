<script lang="ts">
  // Zugbaum wie auf Lichess: Hauptlinie fortlaufend, Varianten in Klammern darunter.
  import type { ChildNode, Node, PgnNodeData } from 'chessops/pgn';
  import { visibleComment } from './pgntree';

  interface Props {
    root: Node<PgnNodeData>;
    startPly: number;
    current: string;
    showEval?: boolean;
    showComments?: boolean;
    gameComment?: string;
    onselect: (path: number[]) => void;
  }
  let { root, startPly, current, showEval = false, showComments = false, gameComment = '', onselect }: Props = $props();

  const key = (p: number[]) => p.join('.');
  const comment = (n: ChildNode<PgnNodeData>) => visibleComment((n.data.comments ?? []).join(' '));
  const evalText = (n: ChildNode<PgnNodeData>) => (n.data.comments ?? []).join(' ').match(/\[%eval\s+([^\]\s]+)/)?.[1];
  const NAG: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' };
  const nags = (n: ChildNode<PgnNodeData>) => (n.data.nags ?? []).map((x) => NAG[x] ?? '').join('');
</script>

{#snippet move(n: ChildNode<PgnNodeData>, path: number[], ply: number, num: boolean)}
  {#if ply % 2 === 0}<span class="num">{Math.floor(ply / 2) + 1}.</span>{:else if num}<span class="num">{Math.floor(ply / 2) + 1}…</span>{/if}<button
    class="mv"
    class:active={key(path) === current}
    data-path={key(path)}
    onclick={() => onselect(path)}>{n.data.san}{nags(n)}</button
  >{#if showEval && evalText(n)}<span class="eval">{evalText(n)}</span>{/if}{#if showComments && comment(n)}<span class="comment">{comment(n)}</span>{/if}
{/snippet}

{#snippet line(parent: Node<PgnNodeData>, path: number[], ply: number, num: boolean)}
  {#if parent.children.length}
    {@const main = parent.children[0]}
    {@render move(main, [...path, 0], ply, num)}
    {#if parent.children.length > 1}
      <div class="vars">
        {#each parent.children.slice(1) as v, k}
          <div class="var">
            {@render move(v, [...path, k + 1], ply, true)}
            {@render line(v, [...path, k + 1], ply + 1, !!(showComments && comment(v)))}
          </div>
        {/each}
      </div>
    {/if}
    {@render line(main, [...path, 0], ply + 1, parent.children.length > 1 || !!(showComments && comment(main)))}
  {/if}
{/snippet}

<div class="tree">
  {#if showComments && gameComment}<div class="comment">{gameComment}</div>{/if}
  {@render line(root, [], startPly, true)}
</div>

<style>
  .tree {
    font-size: 14px;
    line-height: 1.7;
  }
  .num {
    color: var(--muted);
    margin: 0 2px 0 4px;
    font-size: 12px;
  }
  .mv {
    border: none;
    background: none;
    padding: 0 4px;
    border-radius: 4px;
    font-weight: 500;
  }
  .mv:hover {
    background: var(--accent-soft);
  }
  .mv.active {
    background: var(--accent);
    color: var(--accent-text);
  }
  .vars {
    margin: 2px 0 2px 8px;
    padding-left: 8px;
    border-left: 2px solid var(--line);
  }
  .var .mv {
    font-weight: 400;
  }
  .eval {
    color: var(--muted);
    font-size: 11px;
    margin: 0 4px;
  }
  .comment {
    color: var(--accent);
    font-size: 13px;
    margin: 0 4px;
  }
</style>
