<script lang="ts">
  // Leon 21.12.: auffällige Meldung, wenn eine Aufgabe des Trainingsplans geschafft ist (über dem Prozess-Fenster)
  import { planMeldung, tagesSprung } from './plan.svelte';
  import Pferd from './Pferd.svelte';
  import { t } from './i18n.svelte';

  // die letzte Aufgabe des Tages ist geschafft: das Pferd springt über die Meldung
  let springt = $state('');
  $effect(() => {
    const m = planMeldung.liste.at(-1);
    if (m?.alle && tagesSprung()) springt = m.id;
  });

  const name = (m: { art: string; titel?: string }) => m.titel?.trim() || t(('pl.art.' + m.art) as never);
  const weg = (id: string) => (planMeldung.liste = planMeldung.liste.filter((x) => x.id !== id));
  // nach 12 Sekunden von selbst ausblenden
  $effect(() => {
    const ids = planMeldung.liste.map((m) => m.id);
    if (!ids.length) return;
    const tm = setTimeout(() => ids.forEach(weg), 12_000);
    return () => clearTimeout(tm);
  });
</script>

{#if planMeldung.liste.length}
  <div class="pm" role="status">
    {#each planMeldung.liste as m (m.id)}
      <div class="karte">
        {#if springt === m.id}<span class="sprung"><Pferd art="sprung" h={44} von={32} bis={208} onende={() => (springt = '')} /></span>{/if}
        <span class="pokal" aria-hidden="true">🏆</span>
        <div class="txt">
          <b>{t('pl.geschafft')}</b>
          <span>{name(m)} · {Math.round(m.ziel)}{m.minuten ? ' ' + t('pl.min') : ''}</span>
        </div>
        {#if m.naechste}
          <a class="plan" href={m.naechste.hash} onclick={() => weg(m.id)} title={t('pl.naechsteT')}>{t('pl.naechste')}: {name(m.naechste)} ›</a>
        {:else}
          <a class="plan" href="#trainer/plan" onclick={() => weg(m.id)}>{t('pl.zumPlan')}</a>
        {/if}
        <button type="button" class="zu" aria-label="✕" onclick={() => weg(m.id)}>✕</button>
      </div>
    {/each}
  </div>
{/if}

<style>
  .pm {
    position: fixed;
    right: 16px;
    bottom: 64px;
    z-index: 190;
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-end;
  }
  .karte {
    position: relative;
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 16px 16px;
    border-radius: 12px;
    background: linear-gradient(135deg, #1f8a3b, #2fb35a);
    color: #fff;
    box-shadow: 0 10px 30px rgba(31, 138, 59, 0.45);
    animation: rein 0.45s cubic-bezier(0.2, 1.4, 0.4, 1);
    max-width: min(460px, calc(100vw - 32px));
  }
  .sprung {
    position: absolute;
    left: 0;
    bottom: 100%;
    color: var(--text);
  }
  .pokal {
    font-size: 30px;
    line-height: 1;
  }
  .txt {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 13.5px;
    min-width: 0;
  }
  .txt b {
    font-size: 16px;
  }
  .plan {
    color: #fff;
    font-weight: 600;
    font-size: 13px;
    white-space: nowrap;
  }
  .zu {
    background: none;
    border: none;
    color: #fff;
    opacity: 0.8;
    cursor: pointer;
    padding: 0 2px;
    min-height: 0;
  }
  @keyframes rein {
    from {
      transform: translateY(20px) scale(0.9);
      opacity: 0;
    }
    to {
      transform: none;
      opacity: 1;
    }
  }
  @media (max-width: 700px) {
    .pm {
      left: 8px;
      right: 8px;
      bottom: calc(110px + env(safe-area-inset-bottom, 0px));
    }
  }
</style>
