<script lang="ts">
  // Analysebrett › Sichtbare Bewertung (lib/sichtbar.ts): Schalter und Legende
  import type { Sicht } from './sichtbar';
  import { t } from './i18n.svelte';

  let { sicht = $bindable() }: { sicht: Sicht } = $props();
</script>

<section class="panel">
  <header>
    <h2 title={t('vs.titelT')}>{t('vs.titel')}</h2>
    <label title={t('vs.kontrolleT')}><input type="checkbox" bind:checked={sicht.kontrolle} /> {t('vs.kontrolle')}</label>
    <label title={t('vs.vorpostenT')}><input type="checkbox" bind:checked={sicht.vorposten} /> {t('vs.vorposten')}</label>
    <label title={t('vs.haengendT')}><input type="checkbox" bind:checked={sicht.haengend} /> {t('vs.haengend')}</label>
  </header>
  {#if sicht.kontrolle || sicht.vorposten || sicht.haengend}
    <div class="legende">
      {#if sicht.kontrolle}<span><i class="f w"></i>{t('vs.legW')}</span><span><i class="f b"></i>{t('vs.legB')}</span>{/if}
      {#if sicht.vorposten}<span><i class="k w"></i>{t('vs.legVpW')}</span><span><i class="k b"></i>{t('vs.legVpB')}</span>{/if}
      {#if sicht.haengend}<span><i class="k h"></i>{t('vs.legH')}</span>{/if}
    </div>
  {/if}
</section>

<style>
  header {
    display: flex;
    gap: 6px 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 15px;
    margin: 0 4px 0 0;
  }
  label {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    font-size: 13px;
  }
  .legende {
    display: flex;
    gap: 4px 14px;
    flex-wrap: wrap;
    margin-top: 6px;
    font-size: 12px;
    color: var(--muted);
  }
  .legende span {
    display: inline-flex;
    gap: 5px;
    align-items: center;
  }
  i {
    display: inline-block;
    width: 12px;
    height: 12px;
  }
  .f.w { background: rgba(21, 101, 192, 0.45); }
  .f.b { background: rgba(230, 81, 0, 0.45); }
  .k { border-radius: 50%; border: 2px solid; }
  .k.w { border-color: #1565c0; }
  .k.b { border-color: #e65100; }
  .k.h { border-color: #c62828; }
</style>
