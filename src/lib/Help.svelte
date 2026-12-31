<script lang="ts">
  // „?“ mit Erklärtext wie im alten Programm: Klick öffnet, zweiter Klick, Klick daneben oder Esc schließt.
  import type { Snippet } from 'svelte';
  let { text = '', children }: { text?: string; children?: Snippet } = $props();
  let open = $state(false);
  let btn: HTMLButtonElement;
  let pos = $state({ left: 0, top: 0, w: 340 });
  function toggle(e: MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    open = !open;
    if (open) {
      const r = btn.getBoundingClientRect();
      const w = Math.min(360, innerWidth - 16);
      pos = { left: Math.max(8, Math.min(r.left - 10, innerWidth - w - 8)), top: r.bottom + 6, w };
    }
  }
  function outside(e: PointerEvent) {
    if (open && !(e.target as HTMLElement).closest?.('.help-pop') && e.target !== btn) open = false;
  }
</script>

<svelte:document onpointerdown={outside} onkeydown={(e) => e.key === 'Escape' && (open = false)} />
<button type="button" class="q" bind:this={btn} onclick={toggle} aria-label="?">?</button>
{#if open}
  <div class="help-pop" style="left:{pos.left}px;top:{pos.top}px;width:{pos.w}px">
    {#if children}{@render children()}{:else}{@html text}{/if}
  </div>
{/if}

<style>
  @media (pointer: coarse) {
    .q::after {
      content: '';
      position: absolute;
      inset: -6px;
    }
  }
  .q {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 17px;
    height: 17px;
    padding: 0;
    border-radius: 50%;
    border: none;
    background: var(--line);
    color: var(--muted);
    font-size: 11px;
    font-weight: 700;
    vertical-align: middle;
    margin-left: 8px;
    cursor: pointer;
  }
  .help-pop {
    position: fixed;
    z-index: 50;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.2);
    padding: 8px 16px;
    font-size: 13px;
    font-weight: 400;
    line-height: 1.45;
    text-align: left;
    white-space: normal;
  }
</style>
