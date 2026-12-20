<script lang="ts">
  // Labels der Stellung anzeigen und setzen (Trainer, Editor)
  import { t } from './i18n.svelte';
  import { labels, labelsLaden, labelsVon, umschalten, anlegen, farbe } from './labels.svelte';

  let { epd }: { epd: string } = $props();
  labelsLaden();

  let offen = $state(false);
  let neu = $state('');
  let el = $state<HTMLElement | null>(null);
  const aktiv = $derived.by(() => {
    void labels.d;
    return labels.geladen ? labelsVon(epd) : [];
  });

  async function hinzu() {
    if (!neu.trim()) return;
    await anlegen(epd, neu);
    neu = '';
  }
  function draussen(e: PointerEvent) {
    if (offen && el && !el.contains(e.target as Node)) offen = false;
  }
</script>

<svelte:window onpointerdown={draussen} />

<span class="lw" bind:this={el}>
  {#each aktiv as n (n)}<span class="chip" style:--f={farbe(n)}>{n}</span>{/each}
  <button type="button" class="plus" title={t('lb.setzenT')} aria-label={t('lb.setzenT')} aria-expanded={offen} onclick={() => (offen = !offen)}>🏷{aktiv.length ? '' : ' ' + t('lb.label')}</button>
  {#if offen}
    <div class="pop" role="dialog" aria-label={t('lb.setzenT')}>
      {#if labels.d.namen.length}
        <div class="liste">
          {#each labels.d.namen as n (n)}
            <label class="zeile"><input type="checkbox" checked={aktiv.includes(n)} onchange={() => umschalten(epd, n)} /> <span class="punkt" style:background={farbe(n)}></span>{n}</label>
          {/each}
        </div>
      {/if}
      <form class="neu" onsubmit={(e) => (e.preventDefault(), hinzu())}>
        <input type="text" bind:value={neu} placeholder={t('lb.neuPh')} maxlength="40" />
        <button type="submit" disabled={!neu.trim()}>+</button>
      </form>
    </div>
  {/if}
</span>

<style>
  .lw {
    position: relative;
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
  }
  .chip {
    font-size: 11.5px;
    padding: 1px 8px;
    border-radius: 10px;
    color: #fff;
    background: var(--f);
    white-space: nowrap;
  }
  .plus {
    font-size: 12px;
    padding: 1px 7px;
    border-radius: 10px;
  }
  .pop {
    position: absolute;
    z-index: 50;
    top: calc(100% + 4px);
    left: 0;
    min-width: 220px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.15);
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .liste {
    max-height: 220px;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .zeile {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    cursor: pointer;
  }
  .punkt {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex: none;
  }
  .neu {
    display: flex;
    gap: 4px;
  }
  .neu input {
    flex: 1;
    min-width: 0;
  }
</style>
