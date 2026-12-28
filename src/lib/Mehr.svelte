<script lang="ts">
  // „Mehr Einstellungen“ (Leon 22.12.): Selteneres bleibt aus der Ansicht heraus, damit volle Reiter ruhig sind.
  // Seit 24.12. steht es im Menü ⚙︎ oben rechts. In der Ansicht erscheint nur, was vom Üblichen abweicht; ein Klick
  // darauf öffnet das Menü.
  import { untrack, type Snippet } from 'svelte';
  import { anmelden, menue } from './ansichtMenue.svelte';
  import { t } from './i18n.svelte';
  let { titel, abweichend = [], rechts, children }: { titel?: string; abweichend?: (string | false | undefined)[]; rechts?: Snippet; children: Snippet } = $props();
  anmelden({ titel: () => titel ?? t('rg.mehr'), ord: 2, inhalt: untrack(() => children) });
  const text = $derived(abweichend.filter(Boolean).join(' · '));
</script>

{#if text}<button type="button" class="abw" title={t('mn.abwT')} onclick={() => (menue.offen = true)}>{text}</button>{/if}
{#if rechts}<span class="re">{@render rechts()}</span>{/if}

<style>
  .re { margin-left: auto; }
  .abw { flex: 0 1 auto; min-width: 0; padding: 0; border: none; background: none; text-align: left; font-size: 12.5px; color: var(--muted); white-space: normal; }
  .abw:hover { color: var(--text); text-decoration: underline; }
</style>
