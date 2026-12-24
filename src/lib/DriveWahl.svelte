<script lang="ts">
  // Mit welchem Stand in Google Drive gleicht dieses Profil ab (Leon 22.12.)? Als Meldung, wenn die App es nicht selbst
  // wissen kann, und unter Optionen › Abgleich.
  import { t, i18n } from './i18n.svelte';
  import * as GD from './drive.svelte';
  import { HAUPT, type Stand } from './driveProfile';

  let { staende, onfertig }: { staende: Stand[]; onfertig?: () => void } = $props();
  const name = (s: Stand) => s.description || (s.name === HAUPT ? t('pf.standard') : t('gd.ohneName'));
  const wann = (s: Stand) => new Date(s.modifiedTime).toLocaleString(i18n.lang === 'en' ? 'en-GB' : 'de-DE', { dateStyle: 'short', timeStyle: 'short' });
  async function waehle(ziel: string | 'neu' | 'aus') {
    onfertig?.();
    await GD.standWaehlen(ziel);
  }
</script>

<div class="wahl">
  {#each staende as s (s.id)}
    <button onclick={() => waehle(s.name)}>{t('gd.wahlStand', { p: name(s), d: wann(s) })}</button>
  {/each}
  <button onclick={() => waehle('neu')}>{t('gd.wahlNeu')}</button>
  <button onclick={() => waehle('aus')}>{t('gd.wahlAus')}</button>
</div>

<style>
  .wahl {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
