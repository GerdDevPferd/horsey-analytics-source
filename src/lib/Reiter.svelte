<script lang="ts">
  // Kleine Tableiste im Tempo-Stil (Leon 15.12.): Text, aktiver Tab unterstrichen, Linie darunter.
  // Für die Tabs rechts neben dem Brett und unten (Züge, Erklärung, Kommentar).
  import type { Snippet } from 'svelte';
  interface Props {
    tabs: [string, string, string?][];
    aktiv: string;
    onwahl: (k: string) => void;
    klein?: boolean;
    /** rechts in der Leiste (Knöpfe, Schalter) */
    rechts?: Snippet;
  }
  let { tabs, aktiv, onwahl, klein = false, rechts }: Props = $props();
</script>

<div class="reiterleiste" class:klein role="tablist">
  {#each tabs as [k, name, tip] (k)}
    <button role="tab" aria-selected={aktiv === k} title={tip} data-reiter={k} onclick={() => onwahl(k)}>{name}</button>
  {/each}
  {#if rechts}<span class="rechts">{@render rechts()}</span>{/if}
</div>
