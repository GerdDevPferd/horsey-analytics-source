<script lang="ts">
  // Persönliche Bitte um Feedback (Leon 30.12.). Regeln in feedbackBitte.ts. Erscheint nur beim Öffnen der Startseite oder
  // der Rückkehr dorthin, nie über einer Aufgabe oder einem anderen Hinweis, und nur, wenn das Absenden auch klappt.
  import { t, i18n } from './i18n.svelte';
  import { willkommen } from './modus.svelte';
  import { istBeispiel } from './beispiel';
  import { installHinweis } from './installieren.svelte';
  import { get } from './db';
  import * as FB from './feedback';
  import * as BI from './feedbackBitte';

  let { start }: { start: boolean } = $props();

  let offen = $state(false);
  let letztesMal = $state(false);
  let dlg = $state<HTMLDialogElement>();
  let text = $state('');
  let mail = $state('');
  let falle = $state('');
  let sendet = $state(false);
  let danke = $state(false);
  let fehler = $state('');
  const info = $derived(FB.geraet(i18n.lang));

  // ------------------------------------------------------------ Nutzung messen
  let bedient = 0;
  const jetztBedient = () => (bedient = Date.now());
  $effect(() => {
    if (istBeispiel) return;
    const id = setInterval(() => {
      // Nachdenken vor dem Brett zählt mit, ein offen gelassenes Fenster nicht
      if (offen || willkommen.offen || document.visibilityState !== 'visible' || Date.now() - bedient > 120_000) return;
      const x = BI.lesen();
      if (!x.aus) BI.schreiben(BI.zaehlen(x, new Date().toDateString()));
    }, BI.TAKT * 1000);
    return () => clearInterval(id);
  });

  // ------------------------------------------------------------ Zeigen
  const frei = () => start && !offen && document.visibilityState === 'visible' && !willkommen.offen && !installHinweis() && !document.querySelector('[role=dialog], .dlg');
  async function vielleicht() {
    if (istBeispiel || !frei() || !BI.faellig(BI.lesen(), Date.now())) return;
    if (await get(BI.DB_AUS)) return void BI.abschalten();
    if (!(await FB.sendenMoeglich())) return;
    // inzwischen kann jemand weitergeklickt oder ein anderes Fenster sie gezeigt haben
    const x = BI.lesen();
    if (!frei() || !BI.faellig(x, Date.now())) return;
    BI.schreiben({ ...x, n: x.n + 1, zuletzt: Date.now() });
    letztesMal = x.n + 1 >= BI.HOECHSTENS;
    offen = true;
  }
  let uhr: ReturnType<typeof setTimeout> | undefined;
  const bald = () => {
    clearTimeout(uhr);
    uhr = setTimeout(vielleicht, 1200);
  };
  $effect(() => {
    if (start) bald();
    else offen = false;
    return () => clearTimeout(uhr);
  });
  $effect(() => {
    if (offen && dlg && !dlg.open) dlg.showModal();
  });

  // ------------------------------------------------------------ Antworten
  const zu = () => (offen = false);
  function nein() {
    void BI.abschalten();
    zu();
  }
  async function absenden(e: SubmitEvent) {
    e.preventDefault();
    if (sendet || !text.trim()) return;
    sendet = true;
    fehler = '';
    const grund = await FB.senden({ text, mail, info, log: '', falle });
    sendet = false;
    if (grund) fehler = t(grund === 'mail' || grund === 'zu_viele' ? `fb.f.${grund}` : 'fi.versand');
    else danke = true;
  }
</script>

<svelte:window onpointerdowncapture={jetztBedient} onkeydowncapture={jetztBedient} onwheelcapture={jetztBedient} />
<svelte:document onvisibilitychange={() => start && document.visibilityState === 'visible' && bald()} />

{#if offen}
  <!-- Escape heißt „Später“, aber nie, wenn schon etwas geschrieben ist; Tasten der App bleiben draußen -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <dialog
    bind:this={dlg}
    class="fi panel"
    aria-labelledby="fi-titel"
    onkeydown={(e) => {
      e.stopPropagation();
      if (e.key === 'Escape' && text.trim() && !danke) e.preventDefault();
    }}
    onclose={zu}
  >
    {#if danke}
      <h2 id="fi-titel">{t('fi.dankeT')}</h2>
      <p role="status">{t(mail.trim() ? 'fi.dankeMail' : 'fi.danke')}</p>
      <div class="knoepfe"><button class="primary" onclick={zu}>{t('fi.zu')}</button></div>
    {:else}
      <form onsubmit={absenden} novalidate>
        <!-- svelte-ignore a11y_autofocus -->
        <h2 id="fi-titel" tabindex="-1" autofocus>{t('fi.titel')}</h2>
        <p>{t('fi.text')}</p>
        <label class="frage" for="fi-feld">{t('fi.frage')}</label>
        <textarea id="fi-feld" bind:value={text} rows="4" maxlength="10000" disabled={sendet} placeholder={t('fi.ph')}></textarea>
        <label class="adresse">{t('fb.adresse')}<input type="email" bind:value={mail} autocomplete="email" maxlength="254" disabled={sendet} /></label>
        <!-- unsichtbar: füllen nur Programme aus -->
        <input class="falle" bind:value={falle} tabindex="-1" autocomplete="off" aria-hidden="true" />
        <details>
          <summary>{t('fb.mitgeschickt')}</summary>
          <pre>{info}</pre>
          <a href="./privacy.html" target="_blank" rel="noopener">{t('re.datenschutz')}</a>
        </details>
        {#if fehler}<p class="fehler" role="alert">{fehler}</p>{/if}
        <div class="knoepfe">
          <button type="button" class="leise" onclick={nein} disabled={sendet}>{t('fi.nein')}</button>
          <span class="luecke"></span>
          {#if !letztesMal}<button type="button" onclick={zu} disabled={sendet}>{t('fi.spaeter')}</button>{/if}
          <button type="submit" class="primary" disabled={sendet || !text.trim()}>{sendet ? t('fb.sendet') : t('fb.senden')}</button>
        </div>
      </form>
    {/if}
  </dialog>
{/if}

<style>
  .fi {
    width: min(500px, calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    box-sizing: border-box;
    overflow: auto;
    margin: auto;
    padding: 24px;
    color: var(--text);
    line-height: 1.5;
  }
  .fi::backdrop {
    background: rgba(0, 0, 0, 0.45);
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  h2 {
    margin: 0;
    font-size: 19px;
    line-height: 1.3;
    outline: none;
  }
  p {
    margin: 0;
  }
  h2 + p[role='status'] {
    margin: 8px 0 16px;
  }
  .frage {
    font-weight: 600;
    margin-bottom: -8px;
  }
  textarea,
  .adresse input {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg);
    color: var(--text);
  }
  textarea {
    resize: vertical;
  }
  .adresse {
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--muted);
    font-size: 13px;
  }
  .adresse input {
    padding: 6px 10px;
  }
  .falle {
    position: absolute;
    left: -9999px;
    width: 1px;
    height: 1px;
  }
  details {
    color: var(--muted);
    font-size: 13px;
  }
  summary {
    cursor: pointer;
  }
  pre {
    margin: 8px 0;
    white-space: pre-wrap;
    font-size: 12px;
  }
  .fehler {
    color: var(--error);
  }
  .knoepfe {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .luecke {
    flex: 1;
  }
  .leise {
    border: none;
    background: none;
    color: var(--muted);
    padding-left: 0;
  }
  @media (max-width: 700px) {
    .fi {
      padding: 16px;
    }
    textarea,
    .adresse input {
      font-size: 16px;
    }
    .knoepfe button {
      min-height: 40px;
    }
  }
</style>
