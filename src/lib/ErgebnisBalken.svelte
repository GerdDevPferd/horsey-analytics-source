<script lang="ts">
  // Ein Balken für Siege, Remis und Niederlagen, dazu die Punkte in Prozent.
  import type { Bilanz } from './spieler';
  import { t } from './i18n.svelte';
  let { b, zahl = true }: { b: Bilanz; zahl?: boolean } = $props();
  const text = $derived(t('sp.balkenT', { s: b.s, r: b.r, v: b.v }));
</script>

{#if b.n}
  <span class="eb" title={text}>
    <span class="spur" role="img" aria-label={text}>
      {#each [['s', b.s], ['r', b.r], ['v', b.v]] as const as [k, n] (k)}{#if n}<i class={k} style:flex-grow={n}></i>{/if}{/each}
    </span>
    {#if zahl}<b>{b.p} %</b>{/if}
  </span>
{:else}–{/if}

<style>
  .eb { display: flex; align-items: center; gap: 8px; }
  .spur { flex: 1; display: flex; gap: 1px; height: 8px; min-width: 56px; border-radius: 4px; overflow: hidden; }
  i { flex: 1 1 0; }
  .s { background: #2e7d32; }
  .r { background: #9e9e9e; }
  .v { background: #c62828; }
  b { min-width: 42px; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
</style>
