<script lang="ts">
  // Feedback & Fehler melden (Leon 15.12.; 19.12.: Arten nur nennen, frei schreiben): per E-Mail-Programm senden oder kopieren.
  import { t, i18n } from '../lib/i18n.svelte';
  import * as FB from '../lib/feedback';

  let text = $state('');
  let mitLog = $state(true);
  let kopiert = $state('');
  const info = $derived(FB.geraet(i18n.lang));
  const betreff = 'Horsey Analytics – Feedback';
  const kopf = '';
  const log = $derived(mitLog);
  const link = $derived(FB.mailLink(betreff, kopf, text, info, log, t('fb.gekuerzt')));
  const leer = $derived(!text.trim());

  async function kopieren() {
    try {
      await navigator.clipboard.writeText(`${betreff}\n${FB.volltext(kopf, text, info, log)}`);
      kopiert = t('fb.kopiert');
    } catch {
      kopiert = t('fb.kopierenFehler');
    }
  }
</script>

<div class="fb">
  <h1>{t('fb.titel')}</h1>
  <p>{t('fb.intro')}</p>

  <textarea bind:value={text} rows="10" placeholder={t('fb.ph')}></textarea>

  <label class="zeile"><input type="checkbox" bind:checked={mitLog} /> {t('fb.log')}</label>

  <details class="info">
    <summary>{t('fb.mitgeschickt')}</summary>
    <pre>{info}</pre>
  </details>

  <div class="knoepfe">
    {#if link}<a class="btn primary" href={link} class:aus={leer} aria-disabled={leer}>{t('fb.mail')}</a>{/if}
    <button type="button" class:primary={!link} onclick={kopieren} disabled={leer}>{t('fb.kopieren')}</button>
    <span class="klein">{kopiert}</span>
  </div>
  <p class="klein">{link ? t('fb.ohneMail') : t('fb.keineAdresse')}</p>
</div>

<style>
  .fb { max-width: 680px; display: flex; flex-direction: column; gap: 12px; }
  h1 { font-size: 18px; margin: 0; }
  p { margin: 0; line-height: 1.5; }
  textarea { width: 100%; box-sizing: border-box; font: inherit; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--text); resize: vertical; }
  .zeile { display: flex; align-items: center; gap: 6px; }
  .info summary { cursor: pointer; color: var(--muted); font-size: 13px; }
  .info pre { white-space: pre-wrap; font-size: 12px; margin: 6px 0 0; color: var(--muted); }
  .knoepfe { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .btn { display: inline-flex; align-items: center; padding: 6px 14px; border-radius: 6px; text-decoration: none; }
  .btn.primary { background: var(--accent); color: var(--accent-text); }
  .btn.aus { opacity: 0.5; pointer-events: none; }
  .klein { color: var(--muted); font-size: 13px; }
  @media (max-width: 700px) { .knoepfe .btn, .knoepfe button { min-height: 40px; } }
</style>
