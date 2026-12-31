<script module lang="ts">
  import { willkommen } from './modus.svelte';
  import { istBeispiel } from './beispiel';
  import { adresse } from './adressen';

  const KEY = 'handy-hinweis';
  const schmal = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 700px)').matches;
  const stand = $state({ gesehen: (() => { try { return !!localStorage.getItem(KEY); } catch { return true; } })() });
  // Leon 30.12.: nicht mehr auf der Startseite, wo er „Jetzt üben“ verdeckte, sondern erst bei Funktionen, die am Handy
  // schlechter gehen: lange Rechnungen, breite Tabellen, Dateien
  const BRAUCHT_PC = /^#(positions|derive|generator|merger|check|suche|opponent|export|stats|games\/tab-(prog|stats|check|verlauf|bew))\b/;
  const ort = $state({ hash: '' });
  if (typeof location !== 'undefined') {
    const lesen = () => (ort.hash = adresse());
    lesen();
    addEventListener('hashchange', lesen);
  }
  export const handyHinweisOffen = () => schmal && !stand.gesehen && !willkommen.offen && !istBeispiel && BRAUCHT_PC.test(ort.hash);
</script>

<script lang="ts">
  // Leon 15.12.: auf dem Handy einmal sagen, dass die App für den PC gebaut ist und was dort weniger gut geht.
  // Leon 22.12.: nur ein Satz, der Rest zum Ausklappen.
  // Erscheint nur bei schmalem Bildschirm, nach dem Willkommen, bis man „Verstanden“ tippt (localStorage handy-hinweis).
  import { t } from './i18n.svelte';

  function ok() {
    stand.gesehen = true;
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* egal */ }
  }
  const punkte = ['hh.p1', 'hh.p2', 'hh.p3', 'hh.p4'] as const;
</script>

{#if handyHinweisOffen()}
  <div class="hh panel" role="dialog" aria-label={t('hh.titel')}>
    <p>{t('hh.gut')}</p>
    <details>
      <summary>{t('hh.weniger')}</summary>
      <ul>
        {#each punkte as p}<li>{t(p)}</li>{/each}
      </ul>
    </details>
    <div class="zeile">
      <a href="#help" onclick={ok}>{t('hh.hilfe')}</a>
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
    margin: 8px 0;
  }
  summary {
    color: var(--muted);
    cursor: pointer;
    margin-bottom: 8px;
  }
  ul {
    margin: 0 0 8px;
    padding-left: 16px;
    font-size: 13px;
  }
  li {
    margin-bottom: 4px;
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
