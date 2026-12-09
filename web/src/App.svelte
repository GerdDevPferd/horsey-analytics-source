<script lang="ts">
  import Start from './views/Start.svelte';
  import Repertoire from './views/Repertoire.svelte';
  import Trainer from './views/Trainer.svelte';
  import Games from './views/Games.svelte';
  import Analysis from './views/Analysis.svelte';
  import Settings from './views/Settings.svelte';
  import Dialog from './lib/Dialog.svelte';
  import { t } from './lib/i18n.svelte';
  import { theme, setTheme, type Theme } from './lib/theme.svelte';

  type View = 'start' | 'trainer' | 'editor' | 'analysis' | 'games' | 'settings';
  const all: View[] = ['start', 'trainer', 'editor', 'analysis', 'games', 'settings'];
  // in der Leiste; die Startseite öffnet das Logo
  // Reihenfolge wie im Original (tr, rb, lc, an); Optionen unten
  const views: View[] = ['trainer', 'editor', 'games', 'analysis'];
  const unten: View[] = ['settings'];

  // Design-Knopf unten: System → Hell → Dunkel (wie Original)
  const NAECHST: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
  const T_ICON: Record<Theme, string> = {
    system: "<rect x='3' y='4.5' width='18' height='12' rx='2'/><path d='M9 20h6M12 16.5V20'/>",
    light: "<circle cx='12' cy='12' r='4'/><path d='M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4'/>",
    dark: "<path d='M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'/>",
  };
  const tName = (m: Theme) => t(('theme.btn.' + m) as never);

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
    <div class="luecke"></div>
    {#each unten as v (v)}
      <button class="nav" class:active={view === v} onclick={() => goTo(v)} title={labels[v]()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[v]} /></svg>
        <span>{labels[v]()}</span>
      </button>
    {/each}
    <button
      class="nav"
      onclick={() => setTheme(NAECHST[theme.value])}
      title={t('theme.btn.title', { a: tName(theme.value), b: t(('theme.btn.next.' + NAECHST[theme.value]) as never) })}
    >
      <svg class="strich" viewBox="0 0 24 24" aria-hidden="true">{@html T_ICON[theme.value]}</svg>
      <span>{tName(theme.value)}</span>
    </button>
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
    position: sticky;
    top: 0;
    height: 100vh;
    box-sizing: border-box;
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
  .luecke {
    flex: 1;
  }
  .nav svg.strich {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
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
