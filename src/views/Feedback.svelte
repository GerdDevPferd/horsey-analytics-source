<script lang="ts">
  // Feedback & Fehler melden (Leon 15.12.): Art wählen, schreiben, per E-Mail-Programm senden oder kopieren.
  import { t, i18n } from '../lib/i18n.svelte';
  import * as FB from '../lib/feedback';

  let art = $state<FB.Art>('fehler');
  let text = $state('');
  let mitLog = $state(true);
  let kopiert = $state('');
  const info = $derived(FB.geraet(i18n.lang));
  const artName = (a: FB.Art) => t(('fb.a.' + a) as never);
  const betreff = $derived(`Horsey Analytics – ${artName(art)}`);
  const kopf = $derived(`${t('fb.art')}: ${artName(art)}`);
  const log = $derived(art === 'fehler' && mitLog);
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

  <div class="arten" role="radiogroup" aria-label={t('fb.art')}>
    {#each FB.ARTEN as a (a)}
      <label class="chip" class:an={art === a}><input type="radio" name="fb-art" value={a} bind:group={art} />{artName(a)}</label>
    {/each}
  </div>

  <textarea bind:value={text} rows="9" placeholder={t(('fb.ph.' + art) as never)}></textarea>

  {#if art === 'fehler'}
    <label class="zeile"><input type="checkbox" bind:checked={mitLog} /> {t('fb.log')}</label>
  {/if}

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
  .arten { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { display: inline-flex; align-items: center; padding: 5px 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); cursor: pointer; font-size: 14px; position: relative; }
  .chip input { position: absolute; opacity: 0; pointer-events: none; }
  .chip.an { background: var(--accent); border-color: var(--accent); color: var(--accent-text); }
  .chip:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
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
