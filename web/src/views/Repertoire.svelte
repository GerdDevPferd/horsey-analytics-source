<script lang="ts">
  // Reiter „Repertoire“: Editor und Stellungen (später Prüfen, Merger, Auswertung, Ableiten, Gegner).
  import Editor from './Editor.svelte';
  import Positions from './Positions.svelte';
  import { t } from '../lib/i18n.svelte';

  type Tab = 'editor' | 'positions';
  const fromHash = (): Tab => (location.hash === '#positions' ? 'positions' : 'editor');
  let tab = $state<Tab>(fromHash());
  function go(v: Tab) {
    tab = v;
    history.replaceState(null, '', `#${v}`);
  }
</script>

<svelte:window onhashchange={() => (tab = fromHash())} />

<div class="tabs">
  <button class:active={tab === 'editor'} onclick={() => go('editor')}>{t('rep.editor')}</button>
  <button class:active={tab === 'positions'} onclick={() => go('positions')}>{t('rep.positions')}</button>
</div>
{#if tab === 'editor'}
  <Editor />
{:else}
  <Positions />
{/if}

<style>
  .tabs { display: flex; gap: 4px; margin: -8px 0 10px; }
  .tabs button { border: none; background: none; padding: 6px 12px; border-radius: 6px; color: var(--muted); }
  .tabs button.active { background: var(--panel); color: var(--text); border: 1px solid var(--line); }
</style>
