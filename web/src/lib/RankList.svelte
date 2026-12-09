<script lang="ts">
  import { makeSquare } from 'chessops/util';
  import { parseSan } from 'chessops/san';
  import type { NormalMove } from 'chessops/types';
  import Board from './Board.svelte';
  import { t } from './i18n.svelte';
  import { linkAt } from './games';
  import { openInEditor } from './nav';
  import type { Group } from './report';

  let { groups, min, kind }: { groups: Group[]; min: number; kind: 'nov' | 'end' | 'dev' } = $props();
  let shown = $state(20);
  const visible = $derived(groups.filter((g) => g.games.length >= min));
  const fmt = (ms: number) => new Date(ms).toLocaleDateString(navigator.language, { day: '2-digit', month: '2-digit', year: '2-digit' });
  const answers = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s, n]) => `${s} (${n}×)`).join(', ');

  function devShapes(g: Group) {
    if (kind !== 'dev') return [];
    const out = [];
    for (const [san] of g.answers) {
      const m = parseSan(g.fen, san) as NormalMove | undefined;
      if (m) out.push({ orig: makeSquare(m.from), dest: makeSquare(m.to), brush: 'red' });
    }
    for (const san of (g.lastMove ?? '').split(', ')) {
      const m = parseSan(g.fen, san) as NormalMove | undefined;
      if (m) out.push({ orig: makeSquare(m.from), dest: makeSquare(m.to), brush: 'green' });
    }
    return out as never[];
  }
  const sansOf = (path: string) => path.split(' ').map((x) => x.replace(/^\d+\./, ''));
</script>

{#if !visible.length}
  <p class="muted">{t('rp.empty', { n: min })}</p>
{:else}
  {#each visible.slice(0, shown) as g, i (g.key)}
    <div class="item">
      <div class="nr">{i + 1}.</div>
      <div class="mini"><Board pos={g.fen} orientation={g.farbe} shapes={devShapes(g)} interactive={false} /></div>
      <div class="text">
        <p class="head"><strong>{g.games.length}×</strong> · {g.farbe === 'white' ? '♔' : '♚'} · {t('rp.points')} <strong>{g.points ?? '–'} %</strong> · {t('rp.last')} {fmt(g.last)}</p>
        <p class="path">{g.path}</p>
        {#if kind === 'dev'}
          <p>{t('rp.expected')}: <strong>{g.lastMove}</strong> · {t('rp.played')}: {answers(g.answers)}</p>
        {:else if g.answers.size}
          <p class="muted">{t('rp.answers')}: {answers(g.answers)}</p>
        {/if}
        <p class="games">
          {#each g.games.slice(0, 6) as x}<a href={linkAt(x.g, x.ply)} target="_blank" rel="noopener">{fmt(x.g.zeit_ms)}</a>{/each}
          {#if g.games.length > 6}…{/if}
        </p>
        <button onclick={() => openInEditor(g.farbe, sansOf(g.path))}>{t('rp.editor')}</button>
      </div>
    </div>
  {/each}
  {#if visible.length > shown}<button onclick={() => (shown += 20)}>{t('gm.more')}</button>{/if}
{/if}

<style>
  .item {
    display: flex;
    gap: 16px;
    padding: 12px 0;
    border-bottom: 1px solid var(--line);
  }
  .nr {
    width: 24px;
    color: var(--muted);
  }
  .mini {
    width: 200px;
    flex: none;
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  .path {
    font-size: 13px;
  }
  .games a {
    margin-right: 8px;
    font-size: 12px;
  }
</style>
