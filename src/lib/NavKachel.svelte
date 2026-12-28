<script lang="ts">
  // Einheitliche Navigationsleiste (Leon 13.12., 15.12.): in allen Reitern mit Brett steht sie unter dem Brett.
  // Leon 24.12.: nur eine Zeile mit zurück, vor, drehen und der Zugeingabe; Anfang, Ende, Analyse, Editor, Lichess und was
  // der Reiter beisteuert, stehen mit Namen im Menü ⚙︎ oben rechts. Darunter die aktuelle Linie und Meldungen.
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import EroeffnungsName from './EroeffnungsName.svelte';
  import { anmelden, type Punkt } from './ansichtMenue.svelte';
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
    /** weitere Einträge des Reiters für das Menü */
    menue?: Punkt[];
    /** was sichtbar bleiben muss (gleich gestylt: class „nk-b“) */
    extra?: Snippet;
    pfad?: string;
    /** Züge der Linie (UCI oder SAN) ab `start`: darunter steht der Eröffnungsname (Leon 22.12.) */
    zuege?: string[];
    start?: string;
    meldung?: string;
    meldungOk?: boolean;
    /** ohne eigenen Rahmen (in einer anderen Kachel) */
    eingebettet?: boolean;
    /** unter dem Brett (ohne Rahmen) */
    unten?: boolean;
  }
  let platzB = $state(0);
  let textB = $state(0);
  let { eingabe = $bindable(null), mitEingabe = true, anfang, zurueck, vor, ende, drehen, analyse, editor, lichess, menue = [], extra, pfad = '', zuege = [], start, meldung = '', meldungOk = false, eingebettet = false, unten = true }: Props = $props();

  const punkte = $derived<Punkt[]>([
    ...(anfang ? [{ icon: 'first', text: t('nk.anfang'), taste: 'anfang', tun: anfang }] : []),
    ...(ende ? [{ icon: 'last', text: t('nk.ende'), taste: 'ende', tun: ende }] : []),
    ...(drehen ? [{ icon: 'flip', text: t('nk.drehen'), taste: 'drehen', tun: drehen }] : []),
    ...menue,
    ...(analyse ? [{ icon: 'brett', text: t('nk.analyseT'), taste: 'analyse', tun: analyse }] : []),
    ...(editor ? [{ icon: 'baum', text: t('nk.editorT'), taste: 'editor', tun: editor }] : []),
    ...(lichess ? [{ icon: 'lichess', text: t('nk.lichess'), titel: t('ed.lichessT'), tun: lichess }] : []),
  ]);
  anmelden({ titel: () => t('mn.brett'), ord: 1, punkte: () => punkte });
</script>

<section class="nk" class:panel={!eingebettet && !unten} class:unten>
  <div class="reihe">
    <button class="nk-b weit" disabled={!zurueck} title={t('ed.zurueckT')} aria-label={t('ed.zurueckT')} onclick={() => zurueck?.()}><Icon name="prev" size={18} /></button>
    <button class="nk-b weit" disabled={!vor} title={t('ed.vorT')} aria-label={t('ed.vorT')} onclick={() => vor?.()}><Icon name="next" size={18} /></button>
    <button class="nk-b" disabled={!drehen} title={t('ed.drehT')} aria-label={t('ed.drehT')} onclick={() => drehen?.()}><Icon name="flip" size={16} /></button>
    {@render extra?.()}
    {#if mitEingabe}<div class="eingabe" bind:this={eingabe}></div>{/if}
  </div>
  {#if pfad || meldung}
    <div class="info">
      {#if pfad}<div class="pfad muted" class:lang={textB > platzB + 1} title={pfad} bind:clientWidth={platzB}><span bind:offsetWidth={textB}>{pfad}</span></div>{/if}
      {#if meldung}<div class="meldung" class:ok={meldungOk}>{meldung}</div>{/if}
    </div>
  {/if}
  {#if zuege.length}<EroeffnungsName {zuege} {start} />{/if}
</section>

<style>
  /* Leon 15.12.: Navigation steht unter dem Brett, eine Zeile, Eingabefeld rechts */
  .nk {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
  }
  .reihe {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .reihe :global(.nk-b.weit) {
    width: 72px;
  }
  .eingabe {
    flex: 1 1 90px;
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
    min-width: 38px;
    height: 34px;
    padding: 0 8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    font-size: 11px;
  }
  .reihe :global(.nk-b:disabled) {
    opacity: 0.35;
  }
  @media (max-width: 700px) {
    .reihe :global(.nk-b) {
      min-width: 48px;
      height: 42px;
    }
    .reihe :global(.nk-b.weit) {
      flex: 1;
    }
  }
  .info {
    display: flex;
    gap: 16px;
    align-items: baseline;
    min-width: 0;
  }
  .pfad {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    /* zu lang: vorne abschneiden, das Ende bleibt sichtbar. (Mit direction: rtl und „…“ druckte Safari den Anfang übereinander, Leon 28.12.) */
    display: flex;
    justify-content: flex-end;
  }
  .pfad > span {
    flex: none;
    margin-right: auto;
  }
  .pfad.lang {
    mask-image: linear-gradient(90deg, transparent, #000 32px);
  }
  .meldung {
    font-size: 12px;
    color: #c62828;
  }
  .meldung.ok {
    color: #2e7d32;
  }
</style>
