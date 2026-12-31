<script lang="ts">
  // „Das nehme ich mit“ (Leon 23.12.): Satz zur Partie. Beim Verlassen des Feldes wird er mit der ganzen Review gespeichert.
  import { onDestroy, untrack } from 'svelte';
  import { fehlerText } from './netz';
  import { t } from './i18n.svelte';
  import * as FZ from './fazit.svelte';
  import FazitLabels from './FazitLabels.svelte';

  interface Props {
    partie: string;
    onsichern: (partie: string, text: string) => Promise<void>;
    zeilen?: number;
  }
  let { partie: p0, onsichern: sichernAussen, zeilen = 3 }: Props = $props();
  // fest: Beim Abbauen (Tab gewechselt) zeigen die Props schon auf die nächste Partie
  // svelte-ignore state_referenced_locally
  const partie = p0;
  let text = $state('');
  let geaendert = $state(false);
  let laeuft = $state(false);
  let fehler = $state('');
  // Bis zum ersten Tippen gilt der gespeicherte Satz, auch wenn er gerade erst geladen wird
  $effect(() => {
    const s = FZ.satzVon(partie)?.text ?? '';
    untrack(() => {
      if (!geaendert) text = s;
    });
  });
  FZ.fazitLaden();

  async function sichern() {
    if (!geaendert) return;
    geaendert = false;
    laeuft = true;
    fehler = '';
    try {
      await sichernAussen(partie, text);
    } catch (e) {
      geaendert = true;
      fehler = fehlerText(e);
    }
    laeuft = false;
  }
  onDestroy(() => void sichern());
</script>

<div class="ff">
  <label for="fazit-{partie}">{t('dw.notiz')}</label>
  <textarea id="fazit-{partie}" rows={zeilen} bind:value={text} placeholder={t('dw.notizPh')} oninput={() => (geaendert = true)} onchange={sichern}></textarea>
  <div class="unter">
    <button type="button" onclick={sichern} disabled={!geaendert || laeuft} title={t('fz.sichernT')}>{t('fz.sichern')}</button>
    <span class="stand" role="status">{#if fehler}<span class="error">{fehler}</span>{:else if laeuft}…{:else if !geaendert && text}{t('fz.gesichert')}{/if}</span>
    <FazitLabels {partie} />
  </div>
</div>

<style>
  label {
    display: block;
    margin: 16px 0 4px;
    font-weight: 600;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
  }
  .unter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 8px;
    margin-top: 8px;
  }
  .stand {
    font-size: 12.5px;
    color: var(--muted);
  }
</style>
