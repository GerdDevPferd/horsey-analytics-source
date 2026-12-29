<script lang="ts">
  // Ansichten der Spielerseite mit Brett: links das Brett, rechts der Kopf der Seite und der Inhalt. Am Handy steht der
  // Kopf über dem Brett; dort greifen die Regeln für „.tr > .tr-m“ am Ende von app.css (Brett steht, Inhalt rollt).
  import type { Snippet } from 'svelte';
  import { schmal } from './handy.svelte';
  let { kopf, brett, children }: { kopf: Snippet; brett: Snippet; children: Snippet } = $props();
</script>

{#if schmal.current}{@render kopf()}{/if}
<div class="tr gx">
  {@render brett()}
  <div class="spalte">
    {#if !schmal.current}{@render kopf()}{/if}
    {@render children()}
  </div>
</div>

<style>
  .gx { --fit: min(var(--brett-fit), calc(var(--vh) - 200px)); display: grid; grid-template-columns: auto minmax(320px, 1fr); gap: 8px 32px; align-items: start; }
  .gx > :global(.tr-m) { width: var(--fit); display: flex; flex-direction: column; gap: 8px; }
  .spalte { min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  @media (min-width: 1001px) { .spalte { height: calc(var(--vh) - 80px); } }
  @media (max-width: 1000px) { .gx { display: flex; flex-direction: column; } .gx > :global(.tr-m) { width: min(var(--brett), 92vw); } }
  @media (max-width: 700px) { .gx { gap: 8px; align-items: stretch; } .gx > :global(.tr-m) { width: var(--brett-fit); align-self: center; } }
</style>
