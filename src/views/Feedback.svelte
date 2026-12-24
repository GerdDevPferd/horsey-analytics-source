<script lang="ts">
  // Feedback & Fehler melden (Leon 15.12.; 19.12.: Arten nur nennen, frei schreiben; 24.12.: Formular):
  // direkt senden, auch anonym; ersatzweise per E-Mail-Programm oder kopieren.
  import { t, i18n } from '../lib/i18n.svelte';
  import * as FB from '../lib/feedback';

  let text = $state('');
  // aus, weil im Protokoll Benutzernamen stehen können und die Nachricht sonst nicht anonym wäre
  let mitLog = $state(false);
  let mail = $state('');
  let falle = $state('');
  let direkt = $state<boolean | null>(null); // null = wird noch geprüft
  let sendet = $state(false);
  let danke = $state(false);
  let fehler = $state('');
  FB.sendenMoeglich().then((x) => (direkt = x));
  let kopiert = $state('');
  const info = $derived(FB.geraet(i18n.lang));
  const betreff = 'Horsey Analytics – Feedback';
  const kopf = '';
  const log = $derived(mitLog);
  const link = $derived(FB.mailLink(betreff, kopf, text, info, log, t('fb.gekuerzt')));
  const leer = $derived(!text.trim());

  async function absenden(e: SubmitEvent) {
    e.preventDefault();
    if (leer || sendet || !direkt) return;
    sendet = true;
    fehler = '';
    danke = false;
    const grund = await FB.senden({ text, mail, info, log: mitLog ? FB.protokollSauber().slice(-20000) : '', falle });
    sendet = false;
    if (grund) fehler = t(grund === 'mail' || grund === 'zu_viele' ? `fb.f.${grund}` : 'fb.f.versand');
    else {
      danke = true;
      text = '';
    }
  }

  async function kopieren() {
    try {
      await navigator.clipboard.writeText(`${betreff}\n${FB.volltext(kopf, text, info, log)}`);
      kopiert = t('fb.kopiert');
    } catch {
      kopiert = t('fb.kopierenFehler');
    }
  }
</script>

<form class="fb" onsubmit={absenden} novalidate>
  <h1>{t('fb.titel')}</h1>
  <p>{t('fb.intro')}</p>

  <textarea bind:value={text} rows="10" maxlength="10000" disabled={sendet} oninput={() => (danke = false)} placeholder={t('fb.ph')} aria-label={t('fb.titel')}></textarea>

  {#if direkt !== false}
    <label class="adresse">{t('fb.adresse')}<input type="email" bind:value={mail} autocomplete="email" maxlength="254" disabled={sendet} /></label>
    <p class="klein">{t('fb.anonym')}</p>
    <!-- unsichtbar: füllen nur Programme aus -->
    <input class="falle" bind:value={falle} tabindex="-1" autocomplete="off" aria-hidden="true" />
  {/if}

  <label class="zeile"><input type="checkbox" bind:checked={mitLog} /> {t('fb.log')}</label>

  <details class="info">
    <summary>{t('fb.mitgeschickt')}</summary>
    <pre>{info}{mitLog ? '\n\n' + FB.protokollSauber().slice(-20000) : ''}</pre>
  </details>

  {#if direkt !== false}
    <div class="knoepfe">
      <button type="submit" class="primary" disabled={leer || sendet || !direkt}>{sendet ? t('fb.sendet') : t('fb.senden')}</button>
      <a class="klein" href="./privacy.html" target="_blank" rel="noopener">{t('re.datenschutz')}</a>
    </div>
  {/if}
  <p class="meldung" class:fehler={!!fehler} role="status">{fehler || (danke ? t('fb.danke') : '')}</p>

  <div class="knoepfe">
    {#if direkt !== false}<span class="klein">{t('fb.andereWege')}</span>{/if}
    {#if link}<a class="btn" class:primary={direkt === false} href={link} class:aus={leer} aria-disabled={leer}>{t('fb.mail')}</a>{/if}
    <button type="button" class:primary={!link && direkt === false} onclick={kopieren} disabled={leer}>{t('fb.kopieren')}</button>
    <span class="klein">{kopiert}</span>
  </div>
  <p class="klein">{link ? t('fb.ohneMail') : t('fb.keineAdresse')}</p>
</form>

<style>
  .fb { max-width: 680px; display: flex; flex-direction: column; gap: 12px; }
  h1 { font-size: 18px; margin: 0; }
  p { margin: 0; line-height: 1.5; }
  textarea { width: 100%; box-sizing: border-box; font: inherit; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--text); resize: vertical; }
  .adresse { display: flex; flex-direction: column; gap: 4px; }
  .adresse input { max-width: 340px; }
  .falle { position: absolute; left: -9999px; width: 1px; height: 1px; }
  .meldung:empty { display: none; }
  .meldung.fehler { color: var(--error); }
  .zeile { display: flex; align-items: center; gap: 6px; }
  .info summary { cursor: pointer; color: var(--muted); font-size: 13px; }
  .info pre { max-height: 240px; overflow: auto; white-space: pre-wrap; font-size: 12px; margin: 6px 0 0; color: var(--muted); }
  .knoepfe { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .btn { display: inline-flex; align-items: center; padding: 6px 14px; border: 1px solid var(--line); border-radius: 6px; color: var(--text); text-decoration: none; }
  .btn.primary { background: var(--accent); color: var(--accent-text); }
  .btn.aus { opacity: 0.5; pointer-events: none; }
  .klein { color: var(--muted); font-size: 13px; }
  @media (max-width: 700px) { .knoepfe .btn, .knoepfe button { min-height: 40px; } }
</style>
