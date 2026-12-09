<script lang="ts">
  import Start from './views/Start.svelte';
  import Repertoire from './views/Repertoire.svelte';
  import Trainer from './views/Trainer.svelte';
  import Games from './views/Games.svelte';
  import Analysis from './views/Analysis.svelte';
  import Settings from './views/Settings.svelte';
  import Dialog from './lib/Dialog.svelte';
  import { t } from './lib/i18n.svelte';

  type View = 'start' | 'trainer' | 'editor' | 'analysis' | 'games' | 'settings';
  const all: View[] = ['start', 'trainer', 'editor', 'analysis', 'games', 'settings'];
  // in der Leiste; die Startseite öffnet das Logo
  const views: View[] = ['trainer', 'editor', 'analysis', 'games', 'settings'];

  function fromHash(): View {
    const h = location.hash.slice(1).split('/')[0] as View;
    if (['positions', 'check', 'merger', 'derive', 'opponent', 'stats'].includes(h)) return 'editor';
    return all.includes(h) ? h : 'start';
  }

  let view = $state<View>(fromHash());

  const icons: Record<View, string> = {
    start: 'M3 11 12 3l9 8v10h-6v-6H9v6H3z',
    trainer: 'M12 3 1 8l11 5 9-4.1V15h2V8zM5 12.2V16c0 1.7 3.1 3 7 3s7-1.3 7-3v-3.8l-7 3.2z',
    editor: 'M4 5h10v2H4zm0 4h10v2H4zm0 4h6v2H4zm11.5-1.5 2 2L13 19h-2v-2zm3-3 2 2-1.5 1.5-2-2z',
    analysis: 'M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7h-7zM4 13h7v7H4z',
    games: 'M5 3h14v2H5zm0 4h14v2H5zm0 4h14v2H5zm0 4h9v2H5zm11 0 3 3-3 3z',
    settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm9 4-2.2-.7-.6-1.5 1-2-1.4-1.4-2 1-1.5-.6L13.6 4h-2l-.7 2.2-1.5.6-2-1L6 7.2l1 2-.6 1.5L4 11.4v2l2.2.7.6 1.5-1 2L7.2 19l2-1 1.5.6.7 2.4h2l.7-2.2 1.5-.6 2 1 1.4-1.4-1-2 .6-1.5 2.4-.7z',
  };
  const labels: Record<View, () => string> = {
    start: () => t('nav.start'),
    trainer: () => t('nav.trainer'),
    editor: () => t('nav.editor'),
    analysis: () => t('nav.analysis'),
    games: () => t('nav.games'),
    settings: () => t('nav.settings'),
  };

  function goTo(v: View) {
    if (v === view && v === 'editor') return; // Unterreiter behalten
    view = v;
    history.replaceState(null, '', `#${v}`);
  }

  function onKey(e: KeyboardEvent) {
    if (!e.ctrlKey || e.altKey) return;
    const i = Number(e.key) - 1;
    if (i >= 0 && i < views.length) {
      goTo(views[i]);
      e.preventDefault();
    }
  }
</script>

<svelte:window onkeydown={onKey} onhashchange={() => (view = fromHash())} />

<div class="shell">
  <nav>
    <button class="brand" onclick={() => goTo('start')} title="Horsey Analytics">
      <img src="./icons/logo.svg" alt="Horsey Analytics" />
    </button>
    {#each views as v, i (v)}
      <button class="nav" class:active={view === v} onclick={() => goTo(v)} title={`${labels[v]()} (Strg+${i + 1})`}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[v]} /></svg>
        <span>{labels[v]()}</span>
      </button>
    {/each}
  </nav>
  <main>
    {#if view === 'start'}
      <Start />
    {:else if view === 'trainer'}
      <Trainer />
    {:else if view === 'editor'}
      <Repertoire />
    {:else if view === 'analysis'}
      <Analysis />
    {:else if view === 'games'}
      <Games />
    {:else}
      <Settings />
    {/if}
  </main>
</div>
<Dialog />

<style>
  .shell {
    display: flex;
    min-height: 100vh;
  }
  nav {
    width: 76px;
    flex: none;
    background: var(--nav);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 12px 0;
  }
  .brand {
    border: none;
    background: none;
    padding: 4px;
    margin-bottom: 12px;
  }
  .brand img {
    width: 34px;
    height: 34px;
    filter: invert(1);
  }
  .nav {
    width: 64px;
    border: none;
    background: none;
    color: var(--nav-text);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 8px 0;
    font-size: 11px;
    border-radius: 8px;
  }
  .nav svg {
    width: 22px;
    height: 22px;
    fill: currentColor;
  }
  .nav:hover {
    background: rgba(255, 255, 255, 0.08);
  }
  .nav.active {
    color: #fff;
    background: rgba(255, 255, 255, 0.14);
  }
  main {
    flex: 1;
    padding: 24px 28px;
    min-width: 0;
  }
</style>
