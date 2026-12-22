<script lang="ts">
  // Einstieg in 30 Sekunden (Leon 13.12.): Name eingeben → Partien laden → Start-Repertoire aus den eigenen Zügen
  // → Partien-Check. Kein Ordner, keine PGN nötig; alles liegt erst im Browser-Speicher.
  import { t, i18n } from './i18n.svelte';
  import { get } from './db';
  import { folder } from './files.svelte';
  import { schnellstart, type Plattform, type EinstiegStand, type EinstiegErgebnis } from './einstieg';
  import BeispielKnopf from './BeispielKnopf.svelte';
  import { istBeispiel } from './beispiel';
  import LichessLogo from './LichessLogo.svelte';
  import ChesscomLogo from './ChesscomLogo.svelte';

  let { kompakt = false, onstart, onfertig, onbeispiel }: { onbeispiel?: () => void; kompakt?: boolean; onstart?: () => void; onfertig?: () => void } = $props();

  let plattform = $state<Plattform>('lichess');
  let name = $state('');
  let stand = $state<EinstiegStand | null>(null);
  let fehler = $state('');
  let erg = $state<EinstiegErgebnis | null>(null);
  let ctl: AbortController | null = null;

  (async () => {
    name = (await get<string>('lichess-name')) ?? '';
    if (!name) {
      const cc = (await get<string>('chesscom-name')) ?? '';
      if (cc) {
        name = cc;
        plattform = 'chesscom';
      }
    }
  })();

  const gueltig = $derived(/^[A-Za-z0-9_-]{2,30}$/.test(name.trim()));

  async function los(e?: Event) {
    e?.preventDefault();
    if (!gueltig || stand) return;
    fehler = '';
    erg = null;
    onstart?.();
    ctl = new AbortController();
    try {
      erg = await schnellstart(name, plattform, i18n.lang === 'en', (s) => (stand = s), ctl.signal);
      if (!erg.partien) fehler = t('ei.keine');
      onfertig?.();
    } catch (err) {
      const m = (err as Error).message;
      if ((err as Error).name === 'AbortError') fehler = '';
      else fehler = m === 'notfound' ? t('ei.nichtGefunden', { name }) : m === 'name' ? t('ei.ungueltig') : t('ei.fehler', { m });
    } finally {
      stand = null;
      ctl = null;
    }
  }
  const schrittText = $derived(
    !stand
      ? ''
      : stand.schritt === 'laden'
        ? t('ei.laden', { n: stand.partien })
        : stand.schritt === 'bauen'
          ? t('ei.bauen', { n: stand.partien })
          : stand.schritt === 'pruefen'
            ? t('ei.pruefen')
            : '',
  );
</script>

<section class="einstieg" class:kompakt>
  {#if erg && erg.partien}
    <h2>{t('ei.fertigT')}</h2>
    <p>{t('ei.fertig', { n: erg.partien, w: erg.weiss, s: erg.schwarz })}</p>
    <div class="knoepfe">
      <a class="button primary" href="#games">{t('ei.abweichungen')}</a>
      <a class="button" href="#trainer">{t('ei.trainieren')}</a>
      <a class="button" href="#editor">{t('ei.ansehen')}</a>
    </div>
    <p class="klein">{folder.picker ? t('ei.speicherOrdner') : t('ei.speicher')}</p>
  {:else}
    <h2>{t('ei.titel')}</h2>
    <p>{t('ei.text')}</p>
    <form onsubmit={los}>
      <div class="plattform" role="radiogroup" aria-label={t('ei.plattform')}>
        <button type="button" class:an={plattform === 'lichess'} aria-pressed={plattform === 'lichess'} onclick={() => (plattform = 'lichess')}>
          <LichessLogo /> Lichess
        </button>
        <button type="button" class:an={plattform === 'chesscom'} aria-pressed={plattform === 'chesscom'} onclick={() => (plattform = 'chesscom')}>
          <ChesscomLogo /> Chess.com
        </button>
      </div>
      <!-- svelte-ignore a11y_autofocus -->
      <input bind:value={name} placeholder={t('ei.name')} aria-label={t('ei.name')} autocomplete="username" spellcheck="false" autofocus={!kompakt} disabled={!!stand} />
      {#if stand}
        <button type="button" onclick={() => ctl?.abort()}>{t('ei.abbrechen')}</button>
      {:else}
        <button class="primary" type="submit" disabled={!gueltig}>{t('ei.los')}</button>
      {/if}
    </form>
    {#if stand}<p class="stand"><span class="spin"></span> {schrittText}</p>{/if}
    {#if fehler}<p class="fehler">{fehler}</p>{/if}
    <p class="klein">{t('ei.hinweis')}</p>
    {#if !stand && !istBeispiel}
      <div class="beispiel"><p>{t('bs.text')}</p><BeispielKnopf vorher={onbeispiel} /></div>
    {/if}
  {/if}
</section>

<style>
  .beispiel {
    border-top: 1px solid var(--line);
    margin-top: 12px;
    padding-top: 8px;
  }
  .einstieg {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 18px 22px;
    margin: 0 0 16px;
    max-width: 760px;
  }
  .einstieg.kompakt {
    padding: 12px 16px;
  }
  h2 {
    margin: 0 0 6px;
    font-size: 20px;
  }
  p {
    margin: 6px 0;
  }
  form {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin: 12px 0 6px;
  }
  .plattform {
    display: flex;
    gap: 4px;
  }
  .plattform button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    opacity: 0.6;
  }
  .plattform button.an {
    opacity: 1;
    outline: 2px solid var(--akzent, var(--accent));
  }
  input {
    flex: 1 1 200px;
    min-width: 160px;
    font-size: 15px;
    padding: 6px 8px;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 12px 0 6px;
  }
  .klein {
    font-size: 12px;
    opacity: 0.75;
  }
  .fehler {
    color: #c62828;
  }
  .stand {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .spin {
    width: 14px;
    height: 14px;
    border: 2px solid currentColor;
    border-right-color: transparent;
    border-radius: 50%;
    animation: dreh 0.8s linear infinite;
  }
  @keyframes dreh {
    to {
      transform: rotate(360deg);
    }
  }
</style>
