<script lang="ts">
  import * as TB from './lib/tasten.svelte';
  import Start from './views/Start.svelte';
  import Repertoire from './views/Repertoire.svelte';
  import Trainer from './views/Trainer.svelte';
  import Games from './views/Games.svelte';
  import Analysis from './views/Analysis.svelte';
  import Settings from './views/Settings.svelte';
  import Export from './views/Export.svelte';
  import Protocol from './views/Protocol.svelte';
  import Hilfe from './views/Hilfe.svelte';
  import Report from './views/Report.svelte';
  import Dialog from './lib/Dialog.svelte';
  import Prozesse from './lib/Prozesse.svelte';
  import Icon from './lib/Icon.svelte';
  import { t, i18n } from './lib/i18n.svelte';
  import { theme, setTheme, type Theme } from './lib/theme.svelte';

  type View = 'start' | 'trainer' | 'editor' | 'analysis' | 'games' | 'export' | 'settings' | 'log' | 'hilfe';
  const all: View[] = ['start', 'trainer', 'editor', 'analysis', 'games', 'export', 'settings', 'log', 'hilfe'];
  // in der Leiste; die Startseite öffnet das Logo
  // Reihenfolge wie im Original (tr, rb, lc, an, ex); unten Optionen und Protokoll
  const views: View[] = ['trainer', 'editor', 'games', 'analysis', 'export'];
  const unten: View[] = ['settings', 'log', 'hilfe'];
  const druck = location.hash.startsWith('#report');

  // Design-Knopf unten: System → Hell → Dunkel (wie Original)
  const NAECHST: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
  const T_ICON: Record<Theme, string> = { system: 'system', light: 'light', dark: 'dark' };
  const tName = (m: Theme) => t(('theme.btn.' + m) as never);

  function fromHash(): View {
    const h = location.hash.slice(1).split('/')[0] as View;
    if (['positions', 'check', 'merger', 'derive', 'opponent', 'stats'].includes(h)) return 'editor';
    return all.includes(h) ? h : 'start';
  }

  let view = $state<View>(fromHash());

  // Tabler-Icons (lib/Icon.svelte); Repertoire = eigener Zugbaum, Analyse = Brett
  const icons: Record<View, string> = { start: 'home', trainer: 'trainer', editor: 'baum', analysis: 'brett', games: 'games', export: 'export', settings: 'settings', log: 'log', hilfe: 'help' };
  const labels: Record<View, () => string> = {
    start: () => t('nav.start'),
    trainer: () => t('nav.trainer'),
    editor: () => t('nav.editor'),
    analysis: () => t('nav.analysis'),
    games: () => t('nav.games'),
    export: () => t('nav.export'),
    settings: () => t('nav.settings'),
    log: () => t('nav.log'),
    hilfe: () => t('nav.help'),
  };

  function goTo(v: View) {
    if (v === view && v === 'editor') return; // Unterreiter behalten
    view = v;
    history.replaceState(null, '', `#${v}`);
  }

  function onKey(e: KeyboardEvent) {
    const a = TB.welche(e, ['hilfe', 'nav1', 'nav2', 'nav3', 'nav4', 'nav5']);
    if (!a) return;
    e.preventDefault();
    goTo(a === 'hilfe' ? 'hilfe' : views[+a.slice(3) - 1]);
  }
</script>

<svelte:window onkeydown={onKey} onhashchange={() => (view = fromHash())} />

{#if druck}
  <Report />
{:else}
<div class="shell">
  <nav>
    <button class="brand" onclick={() => goTo('start')} title="Horsey Analytics">
      <img src="./icons/logo.svg" alt="Horsey Analytics" />
    </button>
    {#each views as v, i (v)}
      <button class="nav" class:active={view === v} onclick={() => goTo(v)} title={`${labels[v]()} (${TB.zeige(TB.belegung('nav' + (i + 1)), i18n.lang === 'en')})`}>
        <Icon name={icons[v]} size={22} stroke={1.75} />
        <span>{labels[v]()}</span>
      </button>
    {/each}
    <div class="luecke"></div>
    {#each unten as v (v)}
      <button class="nav" class:active={view === v} onclick={() => goTo(v)} title={v === 'hilfe' ? `${labels[v]()} (${TB.zeige(TB.belegung('hilfe'), i18n.lang === 'en')})` : labels[v]()}>
        <Icon name={icons[v]} size={22} stroke={1.75} />
        <span>{labels[v]()}</span>
      </button>
    {/each}
    <button
      class="nav"
      onclick={() => setTheme(NAECHST[theme.value])}
      title={t('theme.btn.title', { a: tName(theme.value), b: t(('theme.btn.next.' + NAECHST[theme.value]) as never) })}
    >
      <Icon name={T_ICON[theme.value]} size={22} stroke={1.75} />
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
    {:else if view === 'export'}
      <Export />
    {:else if view === 'log'}
      <Protocol />
    {:else if view === 'hilfe'}
      <Hilfe />
    {:else}
      <Settings />
    {/if}
  </main>
</div>
{/if}
<Dialog />
<Prozesse />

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
  .luecke {
    flex: 1;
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
