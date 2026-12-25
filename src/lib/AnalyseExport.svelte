<script lang="ts">
  // Analyse › Exportieren (PGN-Datei, in die Zwischenablage) und PDF (Leon 14.12.).
  import * as D from './analyseDruck';
  import type { Snippet } from 'svelte';
  import { t } from './i18n.svelte';

  interface Props {
    art: 'pgn' | 'pdf';
    hatReview: boolean;
    hatMarkiert: boolean;
    hatKommentare: boolean;
    dreh: boolean;
    /** Erklärungen des Rule-Bots vorhanden */
    hatRegel?: boolean;
    pgn: (mitKommentar: boolean, mitRegel: boolean) => string;
    dateiname: string;
    onpdf: (o: D.DruckOptionen, heftTitel: string) => void;
    onzu: () => void;
    /** Turnierheft: Zahl der Partien (dann nur PDF, mit Titel) */
    heft?: number;
    /** Partie gegen den Rule-Bot: diese Auswahl statt der Punkte, die es nur im Analysebrett gibt */
    spiel?: Snippet;
    /** gesetzt: noch nicht fertig, die Knöpfe warten */
    wartet?: string;
  }
  let { art: art0, hatReview, hatMarkiert, hatKommentare, dreh, pgn, dateiname, onpdf, onzu, heft, hatRegel = false, spiel, wartet = '' }: Props = $props();
  let heftTitel = $state(localStorage.getItem('an-heft-titel') ?? '');
  // svelte-ignore state_referenced_locally
  let art = $state(art0);
  const gespeichert = (() => {
    try {
      return { ...D.STANDARD, ...JSON.parse(localStorage.getItem('an-druck') ?? '{}') } as D.DruckOptionen;
    } catch {
      return { ...D.STANDARD };
    }
  })();
  // svelte-ignore state_referenced_locally
  let o = $state<D.DruckOptionen>({ ...gespeichert, dreh });
  let mitKom = $state(true);
  const mitRegel = $derived(!!spiel || (o.regel && hatRegel));
  let kopiert = $state(false);

  function pdf() {
    const { dreh: _d, ...rest } = o;
    localStorage.setItem('an-druck', JSON.stringify(rest));
    if (heft) localStorage.setItem('an-heft-titel', heftTitel);
    onpdf({ ...$state.snapshot(o), regel: mitRegel }, heftTitel.trim() || t('ax.heftStandard'));
  }
  function herunterladen() {
    const blob = new Blob([pgn(mitKom, mitRegel)], { type: 'application/x-chess-pgn' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = dateiname;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function kopieren() {
    await navigator.clipboard.writeText(pgn(mitKom, mitRegel));
    kopiert = true;
    setTimeout(() => (kopiert = false), 1500);
  }
</script>

{#snippet regelHaken()}
  <label class="h" title={hatRegel ? '' : t('rr.expLeer')}><input type="checkbox" checked={o.regel && hatRegel} onchange={(e) => (o.regel = e.currentTarget.checked)} disabled={!hatRegel} /> {t('rr.zeig')}</label>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="bg" onmousedown={(e) => { if (e.target === e.currentTarget) onzu(); }} onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onzu(); }}>
  <div class="dlg panel" role="dialog" aria-label={t('ax.titel')}>
    <div class="reiter">
      {#if heft}
        <b>{t('ax.heft', { n: heft })}</b>
      {:else}
        <button class:akt={art === 'pgn'} onclick={() => (art = 'pgn')}>PGN</button>
        <button class:akt={art === 'pdf'} onclick={() => (art = 'pdf')}>PDF</button>
      {/if}
      <button class="x" onclick={onzu} aria-label={t('dlg.cancel')}>×</button>
    </div>
    {#if heft}
      <label class="h">{t('ax.heftTitel')} <input type="text" bind:value={heftTitel} placeholder={t('ax.heftStandard')} style="flex:1" /></label>
    {/if}
    {#if art === 'pgn' && !heft}
      {#if spiel}{@render spiel()}{:else}
        <label class="h"><input type="checkbox" bind:checked={mitKom} disabled={!hatKommentare} /> {t('ax.kommentare')}</label>
        {@render regelHaken()}
      {/if}
      <p class="muted small">{wartet || t('ax.pgnHinweis')}</p>
      <div class="btns">
        <button class="primary" disabled={!!wartet} onclick={herunterladen}>{t('ax.datei')}</button>
        <button disabled={!!wartet} onclick={kopieren}>{kopiert ? t('ax.kopiert') : t('ax.kopieren')}</button>
      </div>
    {:else}
      <fieldset>
        <legend>{t('ax.inhalt')}</legend>
        {#if spiel}{@render spiel()}{:else}
          <label class="h"><input type="checkbox" bind:checked={o.kommentare} /> {t('ax.kommentare')}</label>
          {@render regelHaken()}
          <label class="h"><input type="checkbox" bind:checked={o.varianten} /> {t('ax.varianten')}</label>
          <label class="h" title={hatReview ? '' : t('ax.reviewLeer')}><input type="checkbox" checked={o.review && hatReview} onchange={(e) => (o.review = e.currentTarget.checked)} disabled={!hatReview} /> {t('ax.review')}</label>
          <label class="h" title={hatReview ? t('ax.zeichenT') : t('ax.reviewLeer')}><input type="checkbox" checked={o.zeichen && hatReview} onchange={(e) => (o.zeichen = e.currentTarget.checked)} disabled={!hatReview} /> {t('ax.zeichen')}</label>
        {/if}
      </fieldset>
      <fieldset>
        <legend>{t('ax.diagramme')}</legend>
        {#if !spiel}<label class="h" title={t('ax.markiertT')}><input type="checkbox" bind:checked={o.markiert} /> {t('ax.markiert')}{#if !hatMarkiert}<span class="muted small"> · {t('ax.keineMarkiert')}</span>{/if}</label>
        <label class="h"><input type="checkbox" bind:checked={o.nachKommentar} /> {t('ax.nachKommentar')}</label>{/if}
        <label class="h"><input type="checkbox" bind:checked={o.aktuell} /> {t('ax.aktuell')}</label>
        <label class="h"><input type="checkbox" bind:checked={o.ende} /> {t('ax.ende')}</label>
        <label class="h">{t('ax.alleN1')} <select bind:value={o.alleN}>{#each [0, 5, 10, 15, 20] as n (n)}<option value={n}>{n || t('ax.nie')}</option>{/each}</select> {t('ax.alleN2')}</label>
        <label class="h" title={t('ax.pfeileT')}><input type="checkbox" bind:checked={o.pfeile} /> {t('ax.pfeile')}</label>
        <label class="h"><input type="checkbox" bind:checked={o.dreh} /> {t('ax.dreh')}</label>
      </fieldset>
      <fieldset>
        <legend>{t('ax.satz')}</legend>
        <label class="h"><input type="checkbox" bind:checked={o.figurinen} /> {t('ax.figurinen')} <span class="muted small">(1. ♘f3 ♘f6)</span></label>
        <label class="h"><input type="checkbox" bind:checked={o.zweispaltig} /> {t('ax.zweispaltig')}</label>
        <label class="h"><input type="radio" bind:group={o.papier} value="A4" /> A4 <span class="muted small">(210 × 297 mm)</span></label>
        <label class="h"><input type="radio" bind:group={o.papier} value="Letter" /> US Letter <span class="muted small">(8.5 × 11 in)</span></label>
      </fieldset>
      <p class="muted small">{wartet || t('ax.pdfHinweis')}</p>
      <div class="btns">
        <button class="primary" disabled={!!wartet} onclick={pdf}>{t('ax.pdf')}</button>
      </div>
    {/if}
  </div>
</div>

<style>
  .bg {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.38);
    z-index: 900;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dlg {
    width: min(460px, 94vw);
    max-height: 90vh;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .reiter {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .reiter button {
    border-radius: 14px;
    padding: 3px 14px;
  }
  .reiter button.akt {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text, #fff);
  }
  .x {
    margin-left: auto;
    border: none !important;
    background: none !important;
    font-size: 20px;
    color: var(--muted);
  }
  fieldset {
    border: 1px solid var(--line);
    border-radius: 7px;
    padding: 8px 8px 8px;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  legend {
    font-size: 12px;
    color: var(--muted);
    padding: 0 4px;
  }
  .h {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13.5px;
  }
  .btns {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
  .small {
    font-size: 12px;
  }
  p {
    margin: 0;
  }
</style>
