<script lang="ts">
  // Leon 15.12.: auf dem Handy auf den Abgleich über Google Drive aufmerksam machen. Einmal, nach dem Hinweis
  // „Für den PC gebaut“ (erst beim nächsten Start, damit nicht zwei Fenster übereinander stehen), solange Drive
  // nicht verbunden ist. „Nicht jetzt“ blendet ihn für immer aus (localStorage drive-hinweis); Optionen › Abgleich bleibt.
  import { t } from './i18n.svelte';
  import { message } from './dialog.svelte';
  import { willkommen } from './modus.svelte';
  import * as GD from './drive.svelte';

  const KEY = 'drive-hinweis';
  const lies = (k: string) => { try { return localStorage.getItem(k); } catch { return '1'; } };
  const schmal = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 700px)').matches;
  const handyHinweisGesehen = !!lies('handy-hinweis');
  let gesehen = $state(!!lies(KEY));
  function weg() {
    gesehen = true;
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* egal */ }
  }
  async function verbinden() {
    weg();
    if (!(await GD.anmelden())) void message(GD.drive.fehler);
  }
</script>

{#if GD.driveMoeglich && schmal && handyHinweisGesehen && !gesehen && !GD.drive.an && !willkommen.offen}
  <div class="dh panel" role="dialog" aria-label={t('dh.titel')}>
    <b>{t('dh.titel')}</b>
    <p>{t('dh.text')}</p>
    <p class="klein">{t('dh.klein')}</p>
    <div class="zeile">
      <button onclick={weg}>{t('dh.nein')}</button>
      <button class="primary" onclick={verbinden}>{t('dh.ja')}</button>
    </div>
  </div>
{/if}

<style>
  .dh {
    position: fixed;
    left: 8px;
    right: 8px;
    bottom: calc(64px + env(safe-area-inset-bottom, 0px));
    z-index: 190;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.25);
    font-size: 14px;
    line-height: 1.45;
  }
  p {
    margin: 8px 0;
  }
  .klein {
    color: var(--muted);
    font-size: 13px;
  }
  .zeile {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 8px;
  }
  .zeile button {
    min-height: 40px;
    padding: 0 16px;
  }
</style>
