<script lang="ts">
  // Anleitung zum Installieren, wo der Browser kein eigenes Fenster dafür anbietet (Leon 30.12.)
  import { inst } from './installieren.svelte';
  import { t } from './i18n.svelte';
  import InstallSchritte from './InstallSchritte.svelte';
  let ok = $state<HTMLButtonElement>();
  $effect(() => ok?.focus());
  const zu = () => (inst.hilfe = false);
</script>

<svelte:window onkeydowncapture={(e) => { if (inst.hilfe && e.key === 'Escape') { e.stopPropagation(); zu(); } }} />
{#if inst.hilfe}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="bg" onmousedown={(e) => e.target === e.currentTarget && zu()}>
    <div class="id panel" role="dialog" aria-modal="true" aria-label={t('in.titel')}>
      <h2>{t('in.titel')}</h2>
      <InstallSchritte />
      <button class="primary" bind:this={ok} onclick={zu}>{t('dlg.ok')}</button>
    </div>
  </div>
{/if}

<style>
  .bg {
    position: fixed;
    inset: 0;
    z-index: 1400;
    background: rgba(0, 0, 0, 0.38);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .id {
    width: min(440px, 100%);
    box-sizing: border-box;
    max-height: 90vh;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  h2 {
    margin: 0;
    font-size: 19px;
  }
  button {
    align-self: flex-end;
    min-height: 36px;
    padding: 0 16px;
  }
</style>
