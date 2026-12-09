<script lang="ts">
  import { dialog, close } from './dialog.svelte';
  import { t } from './i18n.svelte';

  let input = $state<HTMLInputElement>();
  let okBtn = $state<HTMLButtonElement>();
  let value = $state('');

  $effect(() => {
    const c = dialog.cur;
    if (!c) return;
    value = c.value;
    // erst nach kurzer Pause fokussieren: ein gerade getipptes Enter soll nicht schon „Ja“ auslösen
    setTimeout(() => (c.kind === 'input' ? input?.select() : okBtn?.focus()), 120);
  });

  function onKey(e: KeyboardEvent) {
    if (!dialog.cur) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close(dialog.cur.kind === 'ask' ? false : null);
    }
  }
  function ok() {
    const c = dialog.cur;
    if (!c) return;
    close(c.kind === 'ask' ? true : c.kind === 'input' ? value.trim() || null : null);
  }
</script>

<svelte:window onkeydown={onKey} />

{#if dialog.cur}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="bg" onclick={() => close(dialog.cur?.kind === 'ask' ? false : null)}>
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="dlg panel" onclick={(e) => e.stopPropagation()}>
      <p>{dialog.cur.text}</p>
      {#if dialog.cur.kind === 'input'}
        <form onsubmit={(e) => { e.preventDefault(); ok(); }}><input bind:this={input} bind:value /></form>
      {/if}
      <div class="btns">
        {#if dialog.cur.kind !== 'message'}
          <button onclick={() => close(dialog.cur?.kind === 'ask' ? false : null)}>{t('dlg.cancel')}</button>
        {/if}
        <button class="primary" bind:this={okBtn} onclick={ok}>{dialog.cur.kind === 'ask' ? t('dlg.yes') : t('dlg.ok')}</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .bg {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.35);
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dlg {
    min-width: 320px;
    max-width: 480px;
  }
  .dlg p {
    margin: 0 0 12px;
    white-space: pre-line;
  }
  input {
    width: 100%;
    box-sizing: border-box;
  }
  .btns {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 14px;
  }
</style>
