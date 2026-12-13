<script lang="ts">
  // Einheitliche Navigationskachel links unter den anderen Kacheln (Leon 13.12.): in allen Reitern mit Brett
  // stehen dieselben Knöpfe an derselben Stelle, alle gleich groß und in einem Raster.
  // Zeile 1: Zugeingabe · Zeile 2: Anfang, zurück, vor, Ende, drehen · Zeile 3: Analyse, Editor, Lichess,
  // danach die Knöpfe des Reiters · darunter die aktuelle Linie und Meldungen.
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import LichessLogo from './LichessLogo.svelte';
  import { t } from './i18n.svelte';

  interface Props {
    /** Ziel für das Zugeingabefeld des Bretts (Board inputZiel) */
    eingabe?: HTMLElement | null;
    mitEingabe?: boolean;
    anfang?: () => void;
    zurueck?: () => void;
    vor?: () => void;
    ende?: () => void;
    drehen?: () => void;
    analyse?: () => void;
    editor?: () => void;
    lichess?: () => void;
    /** Knöpfe des Reiters (gleich gestylt: class „nk-b“) */
    extra?: Snippet;
    pfad?: string;
    meldung?: string;
    meldungOk?: boolean;
    /** ohne eigenen Rahmen (in einer anderen Kachel) */
    eingebettet?: boolean;
  }
  let { eingabe = $bindable(null), mitEingabe = true, anfang, zurueck, vor, ende, drehen, analyse, editor, lichess, extra, pfad = '', meldung = '', meldungOk = false, eingebettet = false }: Props = $props();
</script>

<section class="nk" class:panel={!eingebettet}>
  {#if mitEingabe}<div class="eingabe" bind:this={eingabe}></div>{/if}
  <div class="raster">
    <button class="nk-b" disabled={!anfang} title={t('ed.anfangT')} aria-label={t('ed.anfangT')} onclick={() => anfang?.()}><Icon name="first" size={16} /></button>
    <button class="nk-b" disabled={!zurueck} title={t('ed.zurueckT')} aria-label={t('ed.zurueckT')} onclick={() => zurueck?.()}><Icon name="prev" size={16} /></button>
    <button class="nk-b" disabled={!vor} title={t('ed.vorT')} aria-label={t('ed.vorT')} onclick={() => vor?.()}><Icon name="next" size={16} /></button>
    <button class="nk-b" disabled={!ende} title={t('ed.endeT')} aria-label={t('ed.endeT')} onclick={() => ende?.()}><Icon name="last" size={16} /></button>
    <button class="nk-b" disabled={!drehen} title={t('ed.drehT')} aria-label={t('ed.drehT')} onclick={() => drehen?.()}><Icon name="flip" size={16} /></button>
  </div>
  {#if analyse || editor || lichess || extra}
    <div class="raster">
      {#if analyse}<button class="nk-b" title={t('nk.analyseT')} aria-label={t('nk.analyseT')} onclick={analyse}><Icon name="brett" size={16} /></button>{:else}<span class="leer"></span>{/if}
      {#if editor}<button class="nk-b" title={t('nk.editorT')} aria-label={t('nk.editorT')} onclick={editor}><Icon name="baum" size={16} /></button>{:else}<span class="leer"></span>{/if}
      {#if lichess}<button class="nk-b" title={t('ed.lichessT')} aria-label={t('ed.lichessT')} onclick={lichess}><LichessLogo size={16} /></button>{:else}<span class="leer"></span>{/if}
      {@render extra?.()}
    </div>
  {/if}
  {#if pfad}<div class="pfad muted" title={pfad}><bdi>{pfad}</bdi></div>{/if}
  {#if meldung}<div class="meldung" class:ok={meldungOk}>{meldung}</div>{/if}
</section>

<style>
  .nk {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .eingabe:empty {
    display: none;
  }
  .eingabe :global(input) {
    width: 100%;
    box-sizing: border-box;
  }
  .raster {
    display: grid;
    /* 8 gleich breite Spalten: Navigation in 1–5, Sprünge in 1–3, Reiter-Knöpfe ab Spalte 5 */
    grid-template-columns: repeat(8, minmax(26px, 1fr));
    gap: 4px;
  }
  .leer {
    height: 30px;
  }
  .raster :global(.nk-b) {
    width: 100%;
    height: 30px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    font-size: 11px;
  }
  .raster :global(.nk-b.breit) {
    width: auto;
    grid-column: span 2;
    padding: 0 6px;
  }
  .raster :global(.nk-b:disabled) {
    opacity: 0.35;
  }
  .pfad {
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    direction: rtl;
    text-align: left;
  }
  .meldung {
    font-size: 12px;
    color: #c62828;
  }
  .meldung.ok {
    color: #2e7d32;
  }
</style>
