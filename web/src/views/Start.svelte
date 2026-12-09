<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../lib/i18n.svelte';
  import { lichess } from '../lib/lichess.svelte';

  // Chromium bietet die Installation über dieses Ereignis an.
  let installEvent = $state<(Event & { prompt: () => Promise<void> }) | null>(null);
  const standalone = matchMedia('(display-mode: standalone)').matches;

  onMount(() => {
    const h = (e: Event) => {
      e.preventDefault();
      installEvent = e as Event & { prompt: () => Promise<void> };
    };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  });

  async function install() {
    await installEvent?.prompt();
    installEvent = null;
  }
</script>

<div class="start">
  <img src="./icons/logo.svg" alt="" class="logo" />
  <h1>{t('start.title')}</h1>
  <p class="lead">{t('start.lead')}</p>

  {#if standalone}
    <p class="muted">{t('start.installed')}</p>
  {:else if installEvent}
    <button class="primary" onclick={install}>{t('start.install')}</button>
  {:else}
    <p class="muted">{t('start.installHint')}</p>
  {/if}

  {#if lichess.username}
    <p>{t('set.loggedIn')} <strong>{lichess.username}</strong></p>
  {/if}
  <p class="muted">{t('start.next')}</p>
</div>

<style>
  .start {
    max-width: 560px;
    margin: 48px auto;
    text-align: center;
  }
  .logo {
    width: 72px;
    height: 72px;
  }
  :global(.dark) .logo {
    filter: invert(1);
  }
  h1 {
    font-size: 24px;
    margin: 16px 0 8px;
  }
  .lead {
    font-size: 16px;
    line-height: 1.5;
  }
</style>
