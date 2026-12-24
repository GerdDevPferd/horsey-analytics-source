<script lang="ts">
  // Willkommen beim ersten Start (Leon 14.12., gekürzt 22.12.): Sprache → Wofür → eigene Partien, Beispiel oder PGN.
  // Name (Startseite › Profil ▾), Design und Spielstärke stehen in den Optionen; die Stärke ergibt sich sonst aus dem
  // Rating der geladenen Partien. Das Installieren bietet die Startseite erst nach ein paar Tagen an.
  import { willkommen } from './modus.svelte';
  import { t, i18n, setLang } from './i18n.svelte';
  import { importieren, chooseFolder, folder } from './files.svelte';
  import { einstiegRest } from './einstiegRest';
  import { istBeispiel } from './beispiel';
  import ProfilWahl from './ProfilWahl.svelte';
  import Einstieg from './Einstieg.svelte';

  const SCHRITTE = ['sprache', 'zweck', 'daten'] as const;
  // Rückkehr von der Lichess-Anmeldung: weiter beim letzten Schritt
  let i = $state(einstiegRest?.willkommen ? 2 : 0);
  const schritt = $derived(SCHRITTE[i]);
  let hochgeladen = $state(0);
  let repLaeuft = $state(false);
  let geladen = $state(false);

  try {
    // die alte Namensfrage auf der Startseite entfällt
    localStorage.setItem('profil-name-gefragt', '1');
  } catch { /* egal */ }

  function gesehen() {
    try {
      localStorage.setItem('willkommen', String(Date.now()));
    } catch { /* egal */ }
  }
  function fertig() {
    gesehen();
    willkommen.offen = false;
    i = 0;
    if (!location.hash) location.hash = '#start';
  }
  const weiter = () => (i < SCHRITTE.length - 1 ? i++ : fertig());
  async function hochladen(fl: FileList | null) {
    if (!fl?.length) return;
    hochgeladen = await importieren([...fl]);
  }
  const hatOrdnerwahl = typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
  const ordnerDa = $derived(folder.status === 'ready' && !!folder.name && !folder.intern);
  const hatDaten = $derived(geladen || !!hochgeladen || ordnerDa);
</script>

<!-- „Abweichungen ansehen“ usw. im Ergebnis des Einstiegs führen aus dem Willkommen hinaus -->
<svelte:window onhashchange={() => willkommen.offen && geladen && fertig()} />

{#if willkommen.offen}
  <div class="bg">
    <div class="karte panel" role="dialog" aria-label={t('wk.titel')}>
      <div class="punkte" aria-hidden="true">
        {#each SCHRITTE as s, j (s)}<span class:an={j <= i}></span>{/each}
      </div>

      {#if schritt === 'sprache'}
        <img class="logo" src="./icons/logo.svg" alt="" />
        <h2>Horsey Analytics</h2>
        <p class="lead satz">{t('wk.satz')}</p>
        <div class="wahl">
          <button class:an={i18n.lang === 'de' && !i18n.auto} onclick={() => setLang('de')}>Deutsch</button>
          <button class:an={i18n.lang === 'en' && !i18n.auto} onclick={() => setLang('en')}>English</button>
        </div>
        <p class="hinweis">🔒 {t('wk.datenschutzKurz')} <a href="./privacy.html" target="_blank" rel="noopener">{t('re.datenschutz')}</a> · <a href="./terms.html" target="_blank" rel="noopener">{t('re.bedingungen')}</a></p>
      {:else if schritt === 'zweck'}
        <h2>{t('wk.zweckT')}</h2>
        <p class="lead">{t('wk.zweck')}</p>
        <ProfilWahl gross />
      {:else}
        {#if !geladen}<h2>{t('wk.datenT')}</h2>{/if}
        {#if !istBeispiel}
          <div class="block"><Einstieg kompakt willkommen onverlassen={gesehen} onstart={() => (repLaeuft = true)} onfertig={(ok) => { repLaeuft = false; geladen ||= ok; }} /></div>
        {/if}
        <div class="dateien">
          <span class="lead">{t(geladen ? 'wk.repSchon' : 'ko.oder')}</span>
          <label class="datei">{t('wk.repDatei')}<input type="file" accept=".pgn" multiple onchange={(e) => hochladen(e.currentTarget.files)} /></label>
          {#if hatOrdnerwahl}<button onclick={chooseFolder}>{t('wk.repOrdner')}</button>{/if}
        </div>
        {#if hochgeladen}<p class="ok">✓ {t('wk.repOk', { n: hochgeladen })}</p>{/if}
        {#if ordnerDa}<p class="ok">✓ {folder.name}</p>{/if}
      {/if}

      <div class="unten">
        {#if i > 0}<button class="link" onclick={() => i--}>{t('wk.zurueck')}</button>{/if}
        <span class="luecke"></span>
        {#if schritt === 'daten' && !hatDaten}
          <button class="link" disabled={repLaeuft} onclick={fertig}>{t('wk.ohne')}</button>
        {:else}
          <!-- steht das Ergebnis da, ist dessen Knopf der wichtigste -->
          <button class:primary={!geladen || schritt !== 'daten'} disabled={repLaeuft} onclick={weiter}>{schritt !== 'daten' ? t('wk.weiter') : t(geladen ? 'wk.zurStart' : 'wk.los')}</button>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .bg {
    position: fixed;
    inset: 0;
    z-index: 1500;
    background: rgba(0, 0, 0, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px;
  }
  .karte {
    width: min(520px, 100%);
    max-height: 94vh;
    overflow: auto;
    padding: 22px 26px 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .punkte {
    display: flex;
    gap: 5px;
    justify-content: center;
  }
  .punkte span {
    width: 22px;
    height: 4px;
    border-radius: 2px;
    background: var(--line);
  }
  .punkte span.an {
    background: var(--accent);
  }
  .logo {
    width: 56px;
    height: 56px;
    align-self: center;
  }
  h2 {
    margin: 4px 0 0;
    font-size: 21px;
    text-align: center;
  }
  .lead {
    margin: 0;
    text-align: center;
    color: var(--muted);
    line-height: 1.45;
  }
  .wahl {
    display: flex;
    gap: 8px;
    justify-content: center;
    flex-wrap: wrap;
  }
  .wahl button,
  .datei {
    padding: 9px 18px;
    font-size: 15px;
    border-radius: 8px;
  }
  .wahl button.an {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text, #fff);
  }
  .datei {
    border: 1px solid var(--line);
    cursor: pointer;
    background: var(--panel);
  }
  .datei input {
    display: none;
  }
  .satz {
    font-size: 17px;
    color: var(--text);
  }
  .block :global(.einstieg) {
    padding: 0;
    margin: 0;
    border: none;
  }
  .block :global(.einstieg h2) {
    font-size: 16px;
    text-align: left;
  }
  .dateien {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    border-top: 1px solid var(--line);
    padding-top: 10px;
    font-size: 14px;
  }
  .hinweis {
    margin: 0;
    font-size: 12.5px;
    color: var(--muted);
    text-align: center;
    line-height: 1.45;
  }
  .ok {
    margin: 0;
    color: #2e7d32;
    text-align: center;
  }
  .unten {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-top: 6px;
    /* bleibt sichtbar, wenn die Auswahl höher ist als das Fenster */
    position: sticky;
    bottom: -18px;
    margin-bottom: -18px;
    padding: 8px 0 18px;
    background: var(--panel);
  }
  .luecke {
    flex: 1;
  }
  .link {
    border: none;
    background: none;
    color: var(--muted);
    padding: 4px 6px;
  }
  .unten .primary {
    padding: 8px 22px;
    font-size: 15px;
  }
</style>
