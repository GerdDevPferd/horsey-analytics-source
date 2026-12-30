<script lang="ts">
  // Wie man die App in diesem Browser installiert (Willkommen am iPhone, InstallDialog)
  import { browser, getrennt } from './installieren.svelte';
  import { t } from './i18n.svelte';
  import Icon from './Icon.svelte';
  let { daten = true }: { daten?: boolean } = $props();
</script>

{#if browser === 'ios'}
  <ol>
    <li><span>{t('in.ios1')}</span> <span class="ik"><Icon name="iosTeilen" size={20} stroke={1.75} /></span></li>
    <li>{t('in.ios2')}</li>
    <li>{t('in.ios3')}</li>
  </ol>
  <p class="klein">{t('in.iosFehlt')}</p>
{:else}
  <p>{t(('wk.inst_' + browser) as never)}</p>
{/if}
{#if browser === 'chromium' || browser === 'android'}<p class="klein">{t('in.schon')}</p>{/if}
{#if getrennt && daten}<p class="klein">{t('in.daten')}</p>{/if}

<style>
  ol {
    margin: 0;
    padding-left: 24px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    line-height: 1.45;
  }
  .ik :global(svg) {
    display: inline-block;
    vertical-align: -4px;
    color: var(--accent);
  }
  p {
    margin: 0;
    line-height: 1.45;
  }
  .klein {
    font-size: 13px;
    color: var(--muted);
  }
</style>
