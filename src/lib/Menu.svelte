<script lang="ts">
  // Aufklappmenü wie „Optionen ▾“ im alten Programm: Klick öffnet, Klick daneben oder Esc schließt.
  import type { Snippet } from 'svelte';
  let { label, title = '', open = $bindable(false), children }: { label: string; title?: string; open?: boolean; children: Snippet } = $props();
  let el: HTMLDivElement;
  function outside(e: PointerEvent) {
    if (open && el && !el.contains(e.target as Node)) open = false;
  }
  function key(e: KeyboardEvent) {
    if (open && e.key === 'Escape') open = false;
  }
</script>

<svelte:document onpointerdown={outside} onkeydown={key} />
<div class="menu" bind:this={el}>
  <button type="button" class="sum" class:open {title} onclick={() => (open = !open)}>{label} <span class="arrow">▾</span></button>
  {#if open}
    <div class="drop">{@render children()}</div>
  {/if}
</div>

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
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    white-space: nowrap;
  }
  .drop :global(label) {
    display: flex;
    gap: 6px;
    align-items: center;
  }
</style>
