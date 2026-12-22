<script lang="ts">
  // Export › Repertoire Report (PDF), wie report_html im alten Programm: alle Tabellen und Grafiken des
  // Partien-Checks (ohne die Partienliste), Erklärungen nur im „?“ und darum nicht im Druck. Die Seite öffnet in
  // einem eigenen Tab und ruft den Druckdialog des Browsers auf („Als PDF speichern“).
  import { onMount } from 'svelte';
  import LcRanks from './LcRanks.svelte';
  import LcStellungen from './LcStellungen.svelte';
  import LcBewertung from './LcBewertung.svelte';
  import LcEroeffnungen from './LcEroeffnungen.svelte';
  import LcVerlauf from './LcVerlauf.svelte';
  import LcVolumen from './LcVolumen.svelte';
  import Prognose from './Prognose.svelte';
  import { t } from '../lib/i18n.svelte';
  import { names, ensureLoaded } from '../lib/gamesRun.svelte';
  import { folder } from '../lib/files.svelte';

  let name = $state('');
  let hatDaten = $state<boolean | null>(null);
  const heute = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

  onMount(async () => {
    name = (await names()).lichess;
    // Repertoire-Ordner abwarten (Freigabe gilt im neuen Tab weiter), dann Partien prüfen wie im Reiter Partien
    for (let i = 0; i < 30 && folder.status !== 'ready'; i++) await new Promise((r) => setTimeout(r, 100));
    const d = await ensureLoaded();
    hatDaten = Object.keys(d.partien).length > 0;
    document.title = 'Repertoire Report' + (name ? ' – ' + name : '');
    // Grafiken und Ranglisten rechnen asynchron; danach den Druckdialog öffnen
    if (hatDaten)
      setTimeout(() => {
        document.querySelectorAll<HTMLDetailsElement>('.report details').forEach((x) => (x.open = true));
        setTimeout(() => print(), 300);
      }, 4000);
  });
</script>

<div class="report">
  <div class="werkzeug">
    <button class="primary" onclick={() => print()}>{t('ex.drucken')}</button>
    <span class="klein">{t('ex.druckenT')}</span>
  </div>
  <h1 class="rt">Repertoire Report{name ? ' – ' + name : ''}</h1>
  <p class="untertitel">{heute}</p>
  <h2 class="abschnitt erst">{t('ex.lcName')}</h2>
  {#if hatDaten === false}
    <p class="klein">{t('ex.keinLc')}</p>
  {:else if hatDaten}
    <section><h2 class="teil">{t('gm.tabNovT')}</h2><LcRanks /></section>
    <section class="neu"><h2 class="teil">{t('gm.tabPos')}</h2><LcStellungen /></section>
    <section class="neu"><h2 class="teil">{t('gm.tabBew')}</h2><LcBewertung /></section>
    <section class="neu"><h2 class="teil">{t('gm.tabOpen')}</h2><LcEroeffnungen onfilter={() => {}} /></section>
    <section class="neu"><h2 class="teil">{t('gm.tabVerlaufT')}</h2><LcVerlauf /></section>
    <section class="neu"><h2 class="teil">{t('gm.tabVol')}</h2><LcVolumen /></section>
    <section class="neu"><h2 class="teil">{t('gm.tabProg')}</h2><Prognose /></section>
  {/if}
</div>

<style>
  .report { max-width: 1000px; margin: 0 auto; padding: 10px 18px; }
  .werkzeug { display: flex; gap: 10px; align-items: center; margin-bottom: 10px; }
  .klein { font-size: 12.5px; color: var(--muted); }
  h1.rt { font-size: 24px; margin: 6px 0 2px; }
  .untertitel { color: var(--muted); margin: 0 0 14px; }
  h2.abschnitt { font-size: 20px; border-bottom: 2px solid currentColor; padding-bottom: 3px; margin: 22px 0 10px; }
  h2.teil { font-size: 17px; margin: 18px 0 8px; }
  @media print {
    :global(body) { background: #fff !important; color: #222 !important; }
    .werkzeug { display: none; }
    section.neu { break-before: page; }
    .report :global(button), .report :global(select), .report :global(input), .report :global(.q), .report :global(.help-pop), .report :global(.menu), .report :global(.filter), .report :global(.lc-tabs) { display: none !important; }
    .report :global(table) { page-break-inside: auto; }
    .report :global(tr), .report :global(figure), .report :global(svg), .report :global(.karte) { break-inside: avoid; }
    .report :global(h3), .report :global(h4) { break-after: avoid; }
  }
  @page { margin: 14mm 12mm; }
</style>
