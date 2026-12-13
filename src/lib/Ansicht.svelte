<script lang="ts">
  // Hülle für einen Reiter, der beim Wechsel erhalten bleibt (versteckt statt abgebaut).
  import type { Snippet } from 'svelte';
  import { setzeAktiv } from './ansicht.svelte';
  let { aktiv, children }: { aktiv: boolean; children: Snippet } = $props();
  setzeAktiv(() => aktiv);
</script>

<div class="ansicht" hidden={!aktiv}>{@render children()}</div>

<style>
  .ansicht[hidden] {
    display: none !important;
  }
</style>
