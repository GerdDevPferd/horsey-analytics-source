<script lang="ts">
  // „Mehr Einstellungen“ (Leon 22.12.): Selteneres steckt aufklappbar darunter, damit volle Reiter ruhig bleiben.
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

<div class="mehr">
  <div class="mz">
    <button type="button" class="auf" aria-expanded={auf} onclick={klappen}><span class="pf" class:offen={auf}><Icon name="next" /></span>{t('rg.mehr')}</button>
    {#if rechts}<span class="re">{@render rechts()}</span>{/if}
  </div>
  {#if auf}<div class="inh">{@render children()}</div>
  {:else if text}<div class="abw">{text}</div>{/if}
</div>

<style>
  .mehr { flex: 1 1 100%; min-width: 0; font-size: 13px; }
  .mz { display: flex; gap: 8px; align-items: center; }
  .re { margin-left: auto; }
  .auf { white-space: nowrap; display: inline-flex; gap: 4px; align-items: center; background: none; border: none; padding: 4px 0; font: inherit; font-weight: 600; color: inherit; cursor: pointer; }
  .pf { display: inline-flex; transition: transform 0.12s; }
  .pf.offen { transform: rotate(90deg); }
  .pf :global(svg) { width: 14px; height: 14px; }
  .inh { padding-top: 6px; }
  .abw { margin: 0 0 6px 18px; font-size: 12.5px; color: var(--muted); white-space: normal; }
</style>
