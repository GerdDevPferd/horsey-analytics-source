<script lang="ts">
  // Einheitliche Navigationsleiste (Leon 13.12., 15.12.): in allen Reitern mit Brett steht sie unter dem Brett,
  // dieselben Knöpfe an derselben Stelle: Anfang, zurück, vor, Ende, drehen · Analyse, Editor, Lichess und die
  // Knöpfe des Reiters · rechts die Zugeingabe · darunter die aktuelle Linie und Meldungen.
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
    /** unter dem Brett (ohne Rahmen) */
    unten?: boolean;
  }
  let { eingabe = $bindable(null), mitEingabe = true, anfang, zurueck, vor, ende, drehen, analyse, editor, lichess, extra, pfad = '', meldung = '', meldungOk = false, eingebettet = false, unten = true }: Props = $props();
</script>

<section class="nk" class:panel={!eingebettet && !unten} class:unten>
  <div class="reihe">
    <span class="gruppe">
      <button class="nk-b" disabled={!anfang} title={t('ed.anfangT')} aria-label={t('ed.anfangT')} onclick={() => anfang?.()}><Icon name="first" size={16} /></button>
      <button class="nk-b" disabled={!zurueck} title={t('ed.zurueckT')} aria-label={t('ed.zurueckT')} onclick={() => zurueck?.()}><Icon name="prev" size={16} /></button>
      <button class="nk-b" disabled={!vor} title={t('ed.vorT')} aria-label={t('ed.vorT')} onclick={() => vor?.()}><Icon name="next" size={16} /></button>
      <button class="nk-b" disabled={!ende} title={t('ed.endeT')} aria-label={t('ed.endeT')} onclick={() => ende?.()}><Icon name="last" size={16} /></button>
      <button class="nk-b" disabled={!drehen} title={t('ed.drehT')} aria-label={t('ed.drehT')} onclick={() => drehen?.()}><Icon name="flip" size={16} /></button>
    </span>
    {#if analyse || editor || lichess || extra}
      <span class="gruppe">
        {#if analyse}<button class="nk-b" title={t('nk.analyseT')} aria-label={t('nk.analyseT')} onclick={analyse}><Icon name="brett" size={16} /></button>{/if}
        {#if editor}<button class="nk-b" title={t('nk.editorT')} aria-label={t('nk.editorT')} onclick={editor}><Icon name="baum" size={16} /></button>{/if}
        {#if lichess}<button class="nk-b" title={t('ed.lichessT')} aria-label={t('ed.lichessT')} onclick={lichess}><LichessLogo size={16} /></button>{/if}
        {@render extra?.()}
      </span>
    {/if}
    {#if mitEingabe}<div class="eingabe" bind:this={eingabe}></div>{/if}
  </div>
  {#if pfad || meldung}
    <div class="info">
      {#if pfad}<div class="pfad muted" title={pfad}><bdi>{pfad}</bdi></div>{/if}
      {#if meldung}<div class="meldung" class:ok={meldungOk}>{meldung}</div>{/if}
    </div>
  {/if}
</section>

<style>
  /* Leon 15.12.: Navigation steht unter dem Brett, eine Zeile, Eingabefeld rechts */
  .nk {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
  }
  .reihe {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 14px;
  }
  .gruppe {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  .gruppe > :global(span:empty) {
    width: 6px;
  }
  .eingabe {
    flex: 1 1 140px;
    max-width: 240px;
    margin-left: auto;
  }
  .eingabe:empty {
    display: none;
  }
  .eingabe :global(input) {
    width: 100%;
    box-sizing: border-box;
  }
  .reihe :global(.nk-b) {
    min-width: 34px;
    height: 30px;
    padding: 0 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    font-size: 11px;
  }
  .reihe :global(.nk-b:disabled) {
    opacity: 0.35;
  }
  .info {
    display: flex;
    gap: 12px;
    align-items: baseline;
    min-width: 0;
  }
  .pfad {
    flex: 1;
    min-width: 0;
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
