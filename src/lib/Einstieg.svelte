<script lang="ts">
  // Einstieg in 30 Sekunden (Leon 13.12.): Name eingeben → Partien laden → Start-Repertoire aus den eigenen Zügen
  // → Partien-Check. Kein Ordner, keine PGN nötig; alles liegt erst im Browser-Speicher.
  // Leon 22.12.: Lichess und Chess.com in einem Schritt, Anmeldung bei Lichess gleich hier.
  import { t, i18n } from './i18n.svelte';
  import { get } from './db';
  import { folder, speicherGeht } from './files.svelte';
  import { lichess, loginAusEinstieg } from './lichess.svelte';
  import { einstiegRest } from './einstiegRest';
  import { schnellstart, NichtGefunden, type EinstiegStand, type EinstiegErgebnis } from './einstieg';
  import BeispielKnopf from './BeispielKnopf.svelte';
  import { istBeispiel } from './beispiel';
  import LichessLogo from './LichessLogo.svelte';
  import ChesscomLogo from './ChesscomLogo.svelte';

  interface Props {
    kompakt?: boolean;
    /** steht im Willkommen: nach der Anmeldung dort weitermachen */
    willkommen?: boolean;
    onstart?: () => void;
    /** ok: Partien geladen (nicht abgebrochen, kein Fehler) */
    onfertig?: (ok: boolean) => void;
    /** bevor die Seite endgültig verlassen wird (Beispiel, Anmeldung nach dem Laden) */
    onverlassen?: () => void;
  }
  let { kompakt = false, willkommen = false, onstart, onfertig, onverlassen }: Props = $props();

  let li = $state('');
  let cc = $state(einstiegRest?.chesscom ?? '');
  let stand = $state<EinstiegStand | null>(null);
  let fehler = $state('');
  let erg = $state<EinstiegErgebnis | null>(null);
  let gesperrt = $state(false);
  let ctl: AbortController | null = null;

  const erster = (s: string | undefined) => (s ?? '').split(',')[0].trim();
  (async () => {
    li ||= erster(await get<string>('lichess-name').catch(() => ''));
    cc ||= erster(await get<string>('chesscom-name').catch(() => ''));
  })();
  speicherGeht().then((ok) => (gesperrt = !ok));

  const angemeldet = $derived(lichess.token ? lichess.username : '');
  const liName = $derived(angemeldet || li.trim());
  const ok = (n: string) => !n || /^[A-Za-z0-9_-]{2,30}$/.test(n);
  const gueltig = $derived(!!(liName || cc.trim()) && ok(liName) && ok(cc.trim()));

  const anmelden = () => loginAusEinstieg({ chesscom: cc.trim(), willkommen, hash: location.hash });
  function spaeterAnmelden() {
    onverlassen?.();
    void loginAusEinstieg({ chesscom: '', willkommen: false, hash: location.hash });
  }

  async function los(e?: Event) {
    e?.preventDefault();
    if (!gueltig || stand || gesperrt) return;
    fehler = '';
    erg = null;
    onstart?.();
    const dieser = (ctl = new AbortController());
    try {
      erg = await schnellstart({ lichess: liName, chesscom: cc }, i18n.lang === 'en', (s) => {
        // nach einem Fehler meldet sich die andere Plattform vielleicht noch einmal
        if (ctl === dieser) stand = s;
      }, dieser.signal);
      if (!erg.partien) fehler = t('ei.keine');
    } catch (err) {
      const m = (err as Error).message;
      if ((err as Error).name === 'AbortError') fehler = '';
      else if (err instanceof NichtGefunden) fehler = t('ei.nichtGefunden', { name: err.konto, p: err.plattform === 'chesscom' ? 'Chess.com' : 'Lichess' });
      else fehler = m === 'name' ? t('ei.ungueltig') : t('ei.fehler', { m });
    } finally {
      ctl?.abort(); // ein Konto gescheitert: das andere nicht weiter laden
      stand = null;
      ctl = null;
      onfertig?.(!!(erg as EinstiegErgebnis | null)?.partien);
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
    {#if !lichess.token}
      <div class="nachher"><p>{t('ei.liNachher')}</p><button type="button" onclick={spaeterAnmelden}><LichessLogo /> {t('ei.anmelden')}</button></div>
    {/if}
    <p class="klein">{folder.picker ? t('ei.speicherOrdner') : t('ei.speicher')}</p>
  {:else}
    <h2>{t('ei.titel')}</h2>
    <p>{t('ei.text')}</p>
    {#if gesperrt}<p class="sperre" role="alert">{t('ei.privat')}</p>{/if}
    <form onsubmit={los}>
      <div class="konto">
        <span class="pl"><LichessLogo /> Lichess</span>
        {#if angemeldet}
          <span class="da">✓ {t('ei.angemeldet', { name: angemeldet })}</span>
        {:else}
          <button type="button" onclick={anmelden} disabled={!!stand || gesperrt}>{t('ei.anmelden')}</button>
          <input bind:value={li} placeholder={t('ei.nurName')} aria-label={t('ei.nameBei', { p: 'Lichess' })} autocomplete="username" spellcheck="false" disabled={!!stand} />
        {/if}
      </div>
      <div class="konto">
        <span class="pl"><ChesscomLogo /> Chess.com</span>
        <input bind:value={cc} placeholder={t('ei.name')} aria-label={t('ei.nameBei', { p: 'Chess.com' })} autocomplete="off" spellcheck="false" disabled={!!stand} />
      </div>
      {#if stand}
        <button type="button" onclick={() => ctl?.abort()}>{t('ei.abbrechen')}</button>
      {:else}
        <button class="primary" type="submit" disabled={!gueltig || gesperrt}>{t('ei.los')}</button>
      {/if}
    </form>
    {#if !angemeldet}<p class="klein">{t('ei.liWozu')}</p>{/if}
    {#if lichess.error && !lichess.token}<p class="fehler">{t('ei.liFehler', { m: lichess.error })}</p>{/if}
    {#if stand}<p class="stand"><span class="spin"></span> {schrittText}</p>{/if}
    {#if fehler}<p class="fehler">{fehler}</p>{/if}
    <p class="klein">{t('ei.hinweis')}</p>
    {#if !stand && !istBeispiel && !gesperrt}
      <div class="beispiel"><p>{t('bs.text')}</p><BeispielKnopf vorher={onverlassen} /></div>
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
  .konto {
    flex: 1 1 100%;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 8px;
    align-items: center;
  }
  .pl {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    width: 104px;
  }
  .da {
    color: #2e7d32;
  }
  .sperre {
    border-left: 3px solid #ef6c00;
    padding: 4px 10px;
  }
  .nachher {
    border-top: 1px solid var(--line);
    margin-top: 12px;
    padding-top: 6px;
  }
  .nachher button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  input {
    flex: 1 1 150px;
    min-width: 130px;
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
