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
    <label title={t('vs.haengendT')}><input type="checkbox" bind:checked={sicht.haengend} /> {t('vs.haengend')}</label>
    <label title={t('vs.angreiferT')}><input type="checkbox" bind:checked={sicht.angreifer} /> {t('vs.angreifer')}</label>
  </header>
  {#if sicht.kontrolle || sicht.haengend || sicht.angreifer}
    <div class="legende">
      {#if sicht.kontrolle}<span><i class="f w"></i>{t('vs.legW')}</span><span><i class="f b"></i>{t('vs.legB')}</span><span><i class="f u"></i>{t('vs.legU')}</span><span><i class="f w dick"></i>{t('vs.legDick')}</span>{/if}
      {#if sicht.angreifer}<span><i class="p r"></i>{t('vs.legAn')}</span><span><i class="p g"></i>{t('vs.legDeck')}</span>{/if}
      {#if sicht.haengend}<span><i class="s g"></i>{t('vs.legG')}</span><span><i class="s y"></i>{t('vs.legY')}</span><span><i class="s r"></i>{t('vs.legR')}</span>{/if}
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
  .f.w { box-shadow: inset 0 0 0 2px rgb(21, 70, 230); }
  .f.b { box-shadow: inset 0 0 0 2px rgb(15, 15, 15); }
  .f.u { box-shadow: inset 0 0 0 2px rgb(240, 210, 30); }
  .f.dick { box-shadow: inset 0 0 0 4px rgb(21, 70, 230); }
  .s { border-radius: 50%; }
  .p { height: 3px !important; width: 16px !important; }
  .p.r { background: #c62828; }
  .p.g { background: #2e7d32; }
  .s.g { background: radial-gradient(circle, rgb(60, 220, 60) 30%, transparent 72%); }
  .s.y { background: radial-gradient(circle, rgb(235, 220, 40) 30%, transparent 72%); }
  .s.r { background: radial-gradient(circle, rgb(235, 40, 40) 30%, transparent 72%); }
</style>
