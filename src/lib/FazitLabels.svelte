<script lang="ts">
  // Labels eines Fazitsatzes zeigen und setzen (Auswertung › Fazit, Review)
  import { t } from './i18n.svelte';
  import * as FZ from './fazit.svelte';

  let { partie }: { partie: string } = $props();
  let offen = $state(false);
  let neu = $state('');
  let el = $state<HTMLElement | null>(null);
  const satz = $derived(FZ.satzVon(partie));
  const alle = $derived(FZ.labelListe());

  async function hinzu() {
    if (!neu.trim()) return;
    const n = neu;
    neu = '';
    await FZ.labelAnlegen(n, partie);
  }
  function draussen(e: PointerEvent) {
    if (offen && el && !el.contains(e.target as Node)) offen = false;
  }
  /** Reicht der Platz unter dem Knopf nicht, geht die Auswahl nach oben auf */
  let hoch = $state(false);
  let rechts = $state(false);
  function auf(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    hoch = innerHeight - r.bottom < 300 && r.top > 300;
    rechts = innerWidth - r.left < 240;
    offen = !offen;
  }
</script>

<svelte:window onpointerdown={draussen} />

<span class="fl" bind:this={el}>
  {#each FZ.labelsVonSatz(satz) as l (l.id)}<span class="fz-chip"><i class="fz-{l.farbe}"></i>{l.name}</span>{/each}
  <button type="button" class="plus" disabled={!satz} title={satz ? t('fz.labelsT') : t('fz.erstSatz')} aria-label={t('fz.labelsT')} aria-expanded={offen} onclick={auf}>{satz?.labels.length ? '+' : '+ ' + t('fz.label')}</button>
  {#if offen}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="pop" class:hoch class:rechts role="dialog" tabindex="-1" aria-label={t('fz.labelsT')} onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Escape') offen = false; }}>
      {#if alle.length}
        <div class="liste">
          {#each alle as l (l.id)}
            <label><input type="checkbox" checked={satz?.labels.includes(l.id)} onchange={() => FZ.labelUmschalten(partie, l.id)} /> <i class="fz-{l.farbe}"></i>{l.name}</label>
          {/each}
        </div>
      {/if}
      <form onsubmit={(e) => (e.preventDefault(), hinzu())}>
        <input type="text" bind:value={neu} placeholder={t('fz.neuPh')} aria-label={t('fz.neuPh')} maxlength="40" />
        <button type="submit" disabled={!neu.trim()} aria-label={t('fz.anlegen')}>+</button>
      </form>
    </div>
  {/if}
</span>

<style>
  .fl {
    position: relative;
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
  }
  .plus {
    font-size: 12px;
    padding: 1px 8px;
    border-radius: 10px;
    color: var(--muted);
    white-space: nowrap;
  }
  .pop {
    position: absolute;
    z-index: 50;
    top: calc(100% + 4px);
    left: 0;
    width: 220px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.15);
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .pop.hoch {
    top: auto;
    bottom: calc(100% + 4px);
  }
  .pop.rechts {
    left: auto;
    right: 0;
  }
  .liste {
    max-height: 210px;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .liste label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 400;
    margin: 0;
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  form {
    display: flex;
    gap: 4px;
  }
  form input {
    flex: 1;
    min-width: 0;
  }
</style>
