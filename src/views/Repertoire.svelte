<script lang="ts">
  // Reiter „Repertoire“: Editor und Stellungen (später Prüfen, Merger, Auswertung, Ableiten, Gegner).
  import { schritt } from '../lib/verlauf.svelte';
  import Editor from './Editor.svelte';
  import Positions from './Positions.svelte';
  import Check from './Check.svelte';
  import Merger from './Merger.svelte';
  import Derive from './Derive.svelte';
  import Opponent from './Opponent.svelte';
  import Stats from './Stats.svelte';
  import { t } from '../lib/i18n.svelte';

  const TABS = ['editor', 'positions', 'check', 'merger', 'stats', 'derive', 'opponent'] as const;
  type Tab = (typeof TABS)[number];
  const fromHash = (): Tab => {
    const h = location.hash.slice(1).split('/')[0];
    return (TABS as readonly string[]).includes(h) ? (h as Tab) : 'editor';
  };
  let tab = $state<Tab>(fromHash());
  function go(v: Tab) {
    tab = v;
    schritt(`#${v}`);
  }
</script>

<svelte:window onhashchange={() => (tab = fromHash())} />

<div class="tabs">
  <button class:active={tab === 'editor'} onclick={() => go('editor')}>{t('rep.editor')}</button>
  <button class:active={tab === 'positions'} onclick={() => go('positions')}>{t('rep.positions')}</button>
  <button class:active={tab === 'check'} onclick={() => go('check')}>{t('rep.check')}</button>
  <button class:active={tab === 'merger'} onclick={() => go('merger')}>{t('rep.merger')}</button>
  <button class:active={tab === 'stats'} onclick={() => go('stats')}>{t('rep.stats')}</button>
  <button class:active={tab === 'derive'} onclick={() => go('derive')}>{t('rep.derive')}</button>
  <button class:active={tab === 'opponent'} onclick={() => go('opponent')}>{t('rep.opponent')}</button>
</div>
{#if tab === 'editor'}
  <Editor />
{:else if tab === 'positions'}
  <Positions />
{:else if tab === 'check'}
  <Check />
{:else if tab === 'merger'}
  <Merger />
{:else if tab === 'stats'}
  <Stats />
{:else if tab === 'derive'}
  <Derive />
{:else}
  <Opponent />
{/if}

<style>
  .tabs { display: flex; gap: 4px; margin: -8px 0 10px; }
  .tabs button { border: none; background: none; padding: 6px 12px; border-radius: 6px; color: var(--muted); }
  .tabs button.active { background: var(--panel); color: var(--text); border: 1px solid var(--line); }
</style>
