<script lang="ts">
  // „Weiß – Schwarz“ mit Namen; der Sieger fett, bei Remis keiner (Leons Liste Punkt 14)
  import { t } from './i18n.svelte';
  let { farbe, gegner, ergebnis, ich = '' }: { farbe: 'white' | 'black'; gegner: string; ergebnis: string; ich?: string } = $props();
  const selbst = $derived(ich || t('gm.you'));
  const w = $derived(farbe === 'white' ? selbst : gegner);
  const s = $derived(farbe === 'white' ? gegner : selbst);
</script>

<span class="paarung"><span class:sieg={ergebnis === '1-0'}>{w}</span> – <span class:sieg={ergebnis === '0-1'}>{s}</span></span>

<style>
  .sieg {
    font-weight: 600;
  }
</style>
