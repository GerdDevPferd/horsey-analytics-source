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
  import TabLeiste from '../lib/TabLeiste.svelte';
  import { modus } from '../lib/modus.svelte';

  const TABS = ['editor', 'positions', 'check', 'merger', 'stats', 'derive', 'opponent'] as const;
  type Tab = (typeof TABS)[number];
  const TAB_NAMEN: [string, () => string][] = TABS.map((k) => [k, () => t(('rep.' + k) as never)]);
  const fromHash = (): Tab => {
    const h = location.hash.slice(1).split('/')[0];
    return (TABS as readonly string[]).includes(h) ? (h as Tab) : 'editor';
  };
  let tab = $state<Tab>(fromHash());
  // Einfach: nur der Editor (Merger, Ableiten, Stellungen, Prüfen, Auswertung, Gegner sind Voll-Funktionen)
  $effect(() => {
    if (modus.einfach && tab !== 'editor') tab = 'editor';
  });
  function go(v: Tab) {
    tab = v;
    schritt(`#${v}`);
  }
</script>

<!-- Reiter bleibt im Speicher: nur auf eigene Adressen hören (#editor, #positions …), nicht auf #analysis usw. -->
<svelte:window onhashchange={() => { if ((TABS as readonly string[]).includes(location.hash.slice(1).split('/')[0])) tab = fromHash(); }} />

<div class="tabs" hidden={modus.einfach}>
  <TabLeiste tabs={TAB_NAMEN} aktiv={tab} onwahl={(k) => go(k as Tab)} speicher="rep-tabs" standard={['editor', 'positions', 'check']}>
    {#snippet knopf(k: string, label: string, aktiv: boolean, klick: () => void)}<button class:active={aktiv} onclick={klick} data-tab={k}>{label}</button>{/snippet}
  </TabLeiste>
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
  .tabs[hidden] { display: none; }
  .tabs button { border: none; background: none; padding: 6px 12px; border-radius: 6px; color: var(--muted); }
  .tabs button.active { background: var(--panel); color: var(--text); border: 1px solid var(--line); }
</style>
