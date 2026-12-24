<script module lang="ts">
  /** Eintrag im Menü unter dem Brett; `taste` = Aktion aus tasten.svelte.ts, ihr Kürzel steht rechts daneben. */
  export interface BrettPunkt {
    icon: string;
    text: string;
    titel?: string;
    taste?: string;
    aus?: boolean;
    tun: () => void;
  }
</script>

<script lang="ts">
  // Menü „Mehr“ unter dem Brett (Leon 24.12.): Zu sehen bleiben zurück, vor und drehen, alles Seltenere steht hier mit Namen.
  // Es klappt nach oben auf, weil unter dem Brett meist kein Platz ist.
  import Icon from './Icon.svelte';
  import LichessLogo from './LichessLogo.svelte';
  import * as TB from './tasten.svelte';
  import { t, i18n } from './i18n.svelte';

  let { punkte }: { punkte: BrettPunkt[] } = $props();
  let offen = $state(false);
  let el = $state<HTMLElement>();
  const kuerzel = (id?: string) => (id && TB.belegung(id) ? TB.zeige(TB.belegung(id), i18n.lang === 'en') : '');
  function waehlen(p: BrettPunkt) {
    offen = false;
    p.tun();
  }
</script>

<svelte:document
  onpointerdown={(e) => { if (offen && !el?.contains(e.target as Node)) offen = false; }}
  onkeydown={(e) => { if (offen && e.key === 'Escape') offen = false; }}
/>
{#if punkte.length}
  <span class="bm" bind:this={el}>
    <button type="button" class="nk-b" class:offen title={t('nk.mehr')} aria-label={t('nk.mehr')} aria-expanded={offen} onclick={() => (offen = !offen)}><Icon name="punkte" size={18} /></button>
    {#if offen}
      <div class="liste">
        {#each punkte as p (p.text)}
          <button type="button" disabled={p.aus} title={p.titel} onclick={() => waehlen(p)}>
            {#if p.icon === 'lichess'}<LichessLogo size={16} />{:else}<Icon name={p.icon} size={16} />{/if}
            <span class="text">{p.text}</span>
            {#if kuerzel(p.taste)}<kbd>{kuerzel(p.taste)}</kbd>{/if}
          </button>
        {/each}
      </div>
    {/if}
  </span>
{/if}

<style>
  .bm {
    position: relative;
    display: inline-flex;
  }
  .offen {
    background: var(--accent-soft);
  }
  .liste {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 0;
    z-index: 30;
    min-width: 230px;
    display: flex;
    flex-direction: column;
    padding: 5px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18);
  }
  .liste button {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px 9px;
    border: none;
    background: none;
    text-align: left;
    white-space: nowrap;
  }
  .liste button:hover:not(:disabled) {
    background: var(--accent-soft);
  }
  .text {
    flex: 1;
  }
  kbd {
    font: inherit;
    font-size: 12px;
    color: var(--muted);
  }
  @media (max-width: 700px) {
    .liste {
      left: auto;
      right: 0;
    }
    .liste button {
      min-height: 42px;
    }
    kbd {
      display: none;
    }
  }
</style>
