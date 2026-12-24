<script lang="ts">
  // Trainer › Endspiele: Umschalter Lektionen (Endspielschule) | Aus deinen Partien (bisheriger Endspiel-Trainer)
  import { t } from '../lib/i18n.svelte';
  import Endgames from './Endgames.svelte';
  import EndgameSchool from './EndgameSchool.svelte';

  const lies = () => {
    try {
      return sessionStorage.getItem('es-ansicht') === 'partien' ? 'partien' : 'schule';
    } catch {
      return 'schule';
    }
  };
  let ansicht = $state<'schule' | 'partien'>(lies());
  let kapitel = $state('');
  function setze(a: 'schule' | 'partien') {
    ansicht = a;
    if (a === 'schule') kapitel = '';
    try {
      sessionStorage.setItem('es-ansicht', a);
    } catch {}
  }
</script>

{#snippet umschalter()}
  <span class="seg" role="tablist">
    <button role="tab" aria-selected={ansicht === 'schule'} class:an={ansicht === 'schule'} title={t('esk.lektionenT')} onclick={() => setze('schule')}>{t('esk.lektionen')}</button>
    <button role="tab" aria-selected={ansicht === 'partien'} class:an={ansicht === 'partien'} title={t('esk.partienT')} onclick={() => setze('partien')}>{t('esk.partien')}</button>
  </span>
{/snippet}

{#if ansicht === 'schule'}
  <EndgameSchool vorne={umschalter} zuPartien={(k) => { setze('partien'); kapitel = k; }} />
{:else}
  <Endgames vorne={umschalter} {kapitel} onKapitelWeg={() => (kapitel = '')} />
{/if}

<style>
  .seg { display: inline-flex; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; margin-right: 8px; }
  .seg button { border: none; border-radius: 0; padding: 4px 12px; font-size: 13px; background: var(--panel); }
  .seg button + button { border-left: 1px solid var(--line); }
  .seg button.an { background: var(--accent); color: var(--accent-text); }
</style>
