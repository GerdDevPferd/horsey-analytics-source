<script lang="ts">
  // Zahnrad oben rechts (Leon 28.12.: drei Punkte zeigt in der installierten App schon das Fenster selbst), in jeder Ansicht an derselben Stelle: alles, was nicht zur Hauptsache gehört, mit Namen und Kürzel.
  import Icon from './Icon.svelte';
  import LichessLogo from './LichessLogo.svelte';
  import * as TB from './tasten.svelte';
  import { menue, abschnitte, type Punkt } from './ansichtMenue.svelte';
  import { t, i18n } from './i18n.svelte';

  let { onhilfe }: { onhilfe: () => void } = $props();
  let el = $state<HTMLElement>();
  const teile = $derived(abschnitte());
  const kuerzel = (id?: string) => (id && TB.belegung(id) ? TB.zeige(TB.belegung(id), i18n.lang === 'en') : '');
  const fest = $derived<Punkt[]>([
    { icon: 'search', text: t('mn.suche'), taste: 'suche', tun: () => (menue.suche = true) },
    { icon: 'help', text: t('mn.hilfe'), taste: 'hilfe', tun: onhilfe },
  ]);
  function waehlen(p: Punkt) {
    menue.offen = false;
    p.tun();
  }
</script>

<svelte:window onhashchange={() => (menue.offen = false)} />
<svelte:document
  onpointerdown={(e) => { if (menue.offen && !el?.contains(e.target as Node)) menue.offen = false; }}
  onkeydown={(e) => { if (menue.offen && e.key === 'Escape') menue.offen = false; }}
/>

{#snippet eintrag(p: Punkt)}
  <button type="button" class="am-p" disabled={p.aus} title={p.titel} onclick={() => waehlen(p)}>
    {#if p.icon === 'lichess'}<LichessLogo size={16} />{:else}<Icon name={p.icon} size={16} />{/if}
    <span class="text">{p.text}</span>
    {#if kuerzel(p.taste)}<kbd>{kuerzel(p.taste)}</kbd>{/if}
  </button>
{/snippet}

<div class="am" bind:this={el}>
  <button
    type="button"
    class="am-knopf"
    class:offen={menue.offen}
    title={`${t('mn.titel')} (${kuerzel('menue')})`}
    aria-label={t('mn.titel')}
    aria-expanded={menue.offen}
    onclick={() => (menue.offen = !menue.offen)}><Icon name="settings" size={20} /></button>
  <!-- bei offener Suche ist das Menü unsichtbar da, damit sie auch die Einstellungen darin findet -->
  {#if menue.offen || menue.suche}
    <div class="am-inhalt" hidden={!menue.offen}>
      <div class="teil">{#each fest as p (p.text)}{@render eintrag(p)}{/each}</div>
      {#each teile as a (a)}
        {@const punkte = a.punkte?.() ?? []}
        {#if a.inhalt || punkte.length}
          <section class="teil">
            <h4>{a.titel()}</h4>
            {#each punkte as p (p.text)}{@render eintrag(p)}{/each}
            {#if a.inhalt}<div class="einst">{@render a.inhalt()}</div>{/if}
          </section>
        {/if}
      {/each}
    </div>
  {/if}
</div>

<style>
  .am {
    position: absolute;
    top: max(12px, calc(var(--tb-h) + 4px));
    right: 24px;
    z-index: 55;
  }
  .am-knopf {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 32px;
    padding: 0;
    border-color: transparent;
    background: var(--bg);
  }
  .am-knopf:hover,
  .am-knopf.offen {
    background: var(--accent-soft);
  }
  .am-inhalt {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    box-sizing: border-box;
    width: max-content;
    min-width: 280px;
    max-width: min(860px, calc(100vw - var(--nav-w) - 48px));
    max-height: calc(100vh - 80px);
    overflow: auto;
    padding: 8px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18);
    font-size: 13.5px;
  }
  .am-inhalt[hidden] {
    display: none;
  }
  .teil + .teil {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  h4 {
    margin: 0 8px 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
  .am-p,
  .einst :global(.m-b) {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    box-sizing: border-box;
    padding: 6px 8px;
    border: none;
    border-radius: 5px;
    background: none;
    color: var(--text);
    font: inherit;
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
  }
  .am-p:hover:not(:disabled),
  .einst :global(.m-b:hover:not(:disabled)) {
    background: var(--accent-soft);
  }
  .einst :global(.m-b.gefahr) {
    color: var(--error);
  }
  .am-p:disabled {
    opacity: 0.45;
  }
  .text {
    flex: 1;
  }
  kbd {
    margin-left: 16px;
    font: inherit;
    font-size: 12px;
    color: var(--muted);
  }
  .einst {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 4px 8px;
  }
  .einst :global(.m-b:not(:has(svg))) {
    padding-left: 32px;
  }
  .einst:has(> :global(.m-b)) {
    gap: 0;
    padding: 0;
  }
  .einst > :global(label) {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: 0;
  }
  /* Aufklappmenüs im Menü öffnen an Ort und Stelle, sonst schnitte der Rand sie ab */
  .einst :global(.menu .drop) {
    position: static;
    max-height: none;
    margin-top: 4px;
    box-shadow: none;
  }
  /* Installierte App: Steht die Kopfzeile in der Titelleiste (app.css, html.wco), gehört das Menü an deren rechtes Ende.
     Darunter beginnt gleich der Inhalt, dort verdeckte es die obersten Knöpfe (Leon 25.12.: „Öffnen“ in der Analyse). */
  @media (min-width: 1100px) {
    :global(html.wco) .am {
      position: fixed;
      top: var(--tb-y);
      left: calc(var(--tb-x) + var(--tb-w) - 44px);
      right: auto;
      display: flex;
      align-items: center;
      height: var(--tb-h);
      -webkit-app-region: no-drag;
    }
    :global(html.wco) .am-knopf {
      height: min(32px, calc(var(--tb-h) - 4px));
    }
  }
  @media (max-width: 700px) {
    .am {
      top: calc(6px + env(safe-area-inset-top, 0px));
      right: 6px;
    }
    /* offen liegt es über den Meldungen unten */
    .am:has(.am-knopf.offen) {
      z-index: 190;
    }
    .am-knopf {
      width: 40px;
      height: 36px;
    }
    .am-inhalt {
      position: fixed;
      top: calc(48px + env(safe-area-inset-top, 0px));
      left: 8px;
      right: 8px;
      width: auto;
      max-width: none;
      max-height: calc(100dvh - 120px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
    }
    .am-p,
    .einst :global(.m-b) {
      min-height: 42px;
    }
    kbd {
      display: none;
    }
  }
</style>
