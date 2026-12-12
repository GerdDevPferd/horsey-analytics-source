<script lang="ts">
  import { dialog, close } from './dialog.svelte';

  let input = $state<HTMLInputElement>();
  let btns = $state<HTMLButtonElement[]>([]);
  let value = $state('');
  let t0 = 0;

  $effect(() => {
    const c = dialog.cur;
    if (!c) return;
    value = c.value;
    t0 = Date.now();
    // erst nach kurzer Pause fokussieren: ein gerade getipptes Enter soll nicht schon einen Knopf drücken
    setTimeout(() => (c.kind === 'input' ? input?.select() : btns[c.std]?.focus()), 120);
  });

  const letzter = () => dialog.cur!.buttons[dialog.cur!.buttons.length - 1].value;
  function waehle(v: string | boolean | number | null) {
    const c = dialog.cur;
    if (!c) return;
    close(c.kind === 'input' ? (v === true ? value.trim() || null : null) : v);
  }
  function onKey(e: KeyboardEvent) {
    const c = dialog.cur;
    if (!c) return;
    // Tasten der ersten 250 ms gehören noch zu dem, was das Fenster ausgelöst hat
    if (Date.now() - t0 < 250) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      waehle(letzter());
    } else if (e.key === 'Enter' || (e.key === ' ' && c.kind !== 'input')) {
      e.preventDefault();
      e.stopPropagation();
      if (c.kind === 'input' && e.key === 'Enter') return waehle(true);
      const i = btns.findIndex((b) => b === document.activeElement);
      waehle(c.buttons[i >= 0 ? i : c.std].value);
    } else if (c.kind !== 'input' || e.key !== 'Tab') e.stopPropagation();
  }
</script>

<svelte:window onkeydowncapture={onKey} />

{#if dialog.cur}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="bg" onmousedown={(e) => { if (e.target === e.currentTarget) waehle(letzter()); }}>
    <div class="dlg panel">
      <p>{dialog.cur.text}</p>
      {#if dialog.cur.kind === 'input'}
        <input bind:this={input} bind:value />
      {/if}
      <div class="btns">
        {#each dialog.cur.buttons as b, i}
          <button class:primary={i === 0} bind:this={btns[i]} onclick={() => waehle(b.value)}>{b.label}</button>
        {/each}
      </div>
    </div>
  </div>
{/if}

<style>
  .bg {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.38);
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dlg {
    min-width: 280px;
    max-width: 460px;
  }
  .dlg p {
    margin: 0 0 12px;
    white-space: pre-line;
    line-height: 1.45;
  }
  input {
    width: 100%;
    box-sizing: border-box;
    margin-bottom: 12px;
  }
  .btns {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
