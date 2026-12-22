<script lang="ts">
  // Leon 15.12.: auf dem Handy einmal sagen, dass die App für den PC gebaut ist und was dort weniger gut geht.
  // Leon 22.12.: nur ein Satz, der Rest zum Ausklappen, und erst, wenn ein eigenes Repertoire da ist.
  // Erscheint nur bei schmalem Bildschirm, nach dem Willkommen, bis man „Verstanden“ tippt (localStorage handy-hinweis).
  import { t } from './i18n.svelte';
  import { willkommen } from './modus.svelte';
  import { istBeispiel } from './beispiel';
  import { folder } from './files.svelte';

  const KEY = 'handy-hinweis';
  const schmal = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 700px)').matches;
  let gesehen = $state((() => { try { return !!localStorage.getItem(KEY); } catch { return true; } })());
  function ok() {
    gesehen = true;
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* egal */ }
  }
  const punkte = ['hh.p1', 'hh.p2', 'hh.p3', 'hh.p4', 'hh.p5'] as const;
</script>

{#if schmal && !gesehen && !willkommen.offen && !istBeispiel && folder.files.length}
  <div class="hh panel" role="dialog" aria-label={t('hh.titel')}>
    <p>{t('hh.gut')}</p>
    <details>
      <summary>{t('hh.weniger')}</summary>
      <ul>
        {#each punkte as p}<li>{t(p)}</li>{/each}
      </ul>
    </details>
    <div class="zeile">
      <a href="#hilfe" onclick={ok}>{t('hh.hilfe')}</a>
      <button class="primary" onclick={ok}>{t('hh.ok')}</button>
    </div>
  </div>
{/if}

<style>
  .hh {
    position: fixed;
    left: 8px;
    right: 8px;
    bottom: calc(64px + env(safe-area-inset-bottom, 0px));
    z-index: 190;
    max-height: 75vh;
    overflow: auto;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.25);
    font-size: 14px;
    line-height: 1.45;
  }
  p {
    margin: 6px 0;
  }
  summary {
    color: var(--muted);
    cursor: pointer;
    margin-bottom: 6px;
  }
  ul {
    margin: 0 0 8px;
    padding-left: 18px;
    font-size: 13px;
  }
  li {
    margin-bottom: 3px;
  }
  .zeile {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .zeile button {
    min-height: 40px;
    padding: 0 18px;
  }
</style>
