<script lang="ts">
  // „Mit Beispiel ausprobieren“ (Leon 22.12.): legt das Beispiel-Profil an; davor wird nichts Eigenes angefasst.
  import { t, i18n } from './i18n.svelte';
  import { fehlerText } from './netz';
  import { beispielStarten, istBeispiel } from './beispiel';
  import { rundgangStarten } from './rundgang.svelte';

  let { vorher, primaer = false }: { vorher?: () => void; primaer?: boolean } = $props();
  let laeuft = $state(false);
  let fehler = $state('');
  async function los(rundgang: boolean) {
    laeuft = true;
    fehler = '';
    try {
      vorher?.();
      const en = i18n.lang === 'en';
      await (rundgang ? rundgangStarten(en) : beispielStarten(en));
    } catch (e) {
      fehler = t('bs.fehler', { m: fehlerText(e) });
      laeuft = false;
    }
  }
</script>

{#if !istBeispiel}
  <div class="bk">
    <button type="button" class:primary={primaer} disabled={laeuft} onclick={() => los(true)}>{t('bs.rundgang')}</button>
    <button type="button" disabled={laeuft} onclick={() => los(false)}>{t('bs.ausprobieren')}</button>
  </div>
  {#if fehler}<p class="fehler">{fehler}</p>{/if}
{/if}

<style>
  .bk {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .fehler {
    color: var(--error);
    margin: 8px 0 0;
  }
</style>
