<script lang="ts">
  // „Mehr Einstellungen“ (Leon 22.12.): Selteneres steckt hinter einem Symbolknopf neben den Hauptknöpfen, damit volle
  // Reiter ruhig bleiben. Der Elternkasten muss eine umbrechende Flex-Zeile sein.
  // Der Zustand wird je Reiter gemerkt (localStorage `speicher`); was vom Üblichen abweicht, steht auch zugeklappt da.
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { t } from './i18n.svelte';
  let { speicher, abweichend = [], rechts, children }: { speicher: string; abweichend?: (string | false | undefined)[]; rechts?: Snippet; children: Snippet } = $props();
  const lies = () => { try { return localStorage.getItem(speicher) === '1'; } catch { return false; } };
  let auf = $state(lies());
  function klappen() {
    auf = !auf;
    try { localStorage.setItem(speicher, auf ? '1' : '0'); } catch { /* egal */ }
  }
  const text = $derived(abweichend.filter(Boolean).join(' · '));
</script>

<!-- ohne eigenen Kasten: Symbol und Abweichungen stehen in der Zeile der Hauptknöpfe, der Inhalt klappt darunter über die ganze Breite auf -->
<div class="mehr">
  <button type="button" class="auf" class:offen={auf} aria-expanded={auf} aria-label={t('rg.mehr')} title={t('rg.mehr')} onclick={klappen}><Icon name="regler" size={18} /></button>
  {#if !auf && text}<span class="abw">{text}</span>{/if}
  {#if rechts}<span class="re">{@render rechts()}</span>{/if}
  {#if auf}<div class="inh">{@render children()}</div>{/if}
</div>

<style>
  .mehr { display: contents; }
  .re { margin-left: auto; }
  .auf { flex: none; display: inline-flex; align-items: center; justify-content: center; padding: 4px 7px; }
  .auf.offen { background: var(--accent-soft); }
  .inh { order: 3; flex: 1 1 100%; min-width: 0; padding-top: 6px; font-size: 13px; }
  .abw { flex: 0 1 auto; min-width: 0; font-size: 12.5px; color: var(--muted); white-space: normal; }
</style>
