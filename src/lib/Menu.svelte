<script lang="ts">
  // Aufklappmenü wie „Optionen ▾“ im alten Programm: Klick öffnet, Klick daneben oder Esc schließt.
  // Mit oben: kein eigener Knopf, der Inhalt steht im Menü ⚙︎ oben rechts (Leon 24.12.; früher je Ansicht ein Zahnrad).
  import { untrack, type Snippet } from 'svelte';
  import { istAktiv } from './ansicht.svelte';
  import { anmelden, menue } from './ansichtMenue.svelte';
  let { label, title = '', open = $bindable(false), oben = false, ord = 3, children }: { label: string; title?: string; open?: boolean; oben?: boolean; ord?: number; children: Snippet } = $props();
  let el = $state<HTMLDivElement>();
  if (untrack(() => oben)) {
    const aktiv = istAktiv();
    anmelden({ titel: () => label, ord: untrack(() => ord), inhalt: untrack(() => children) });
    // open folgt dem Menü ⚙︎; setzt die Ansicht open auf false (z. B. nach „Übernehmen“), schließt es
    $effect(() => {
      const auf = menue.offen && aktiv();
      untrack(() => (open = auf));
    });
    $effect(() => {
      if (!open) untrack(() => { if (menue.offen && aktiv()) menue.offen = false; });
    });
  }
  function outside(e: PointerEvent) {
    if (!oben && open && el && !el.contains(e.target as Node)) open = false;
  }
  function key(e: KeyboardEvent) {
    if (!oben && open && e.key === 'Escape') open = false;
  }
</script>

<svelte:document onpointerdown={outside} onkeydown={key} />
{#if !oben}
<div class="menu" bind:this={el}>
  <button type="button" class="sum" class:open {title} onclick={() => (open = !open)}>{label} <span class="arrow">▾</span></button>
  {#if open}
    <div class="drop">{@render children()}</div>
  {/if}
</div>
{/if}

<style>
  .menu {
    position: relative;
    display: inline-block;
  }
  .sum.open {
    background: var(--accent-soft);
  }
  .arrow {
    font-size: 0.8em;
    opacity: 0.7;
  }
  .drop {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 30;
    min-width: 220px;
    max-height: 70vh;
    overflow: auto;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18);
    padding: 8px 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    white-space: nowrap;
  }
  .drop :global(label) {
    display: flex;
    gap: 8px;
    align-items: center;
  }
</style>
