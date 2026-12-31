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
  import { setProfil } from './modus.svelte';
  import { eroeffnungsTabelle } from './eroeffnungsTabelle';
  import { eroeffnungen, type Eroeffnung } from './erstesErgebnis';
  import Pferd from './Pferd.svelte';
  import { opt } from './options.svelte';
  import { erfolgMerken } from './installieren.svelte';
  import ErstesErgebnis from './ErstesErgebnis.svelte';
  import LichessLogo from './LichessLogo.svelte';
  import ChesscomLogo from './ChesscomLogo.svelte';

  interface Props {
    kompakt?: boolean;
    /** leere Ansicht: das Pferd steht auf der Karte und sagt, was hier entsteht (Leon 25.12.) */
    pferd?: boolean;
    /** steht im Willkommen: nach der Anmeldung dort weitermachen */
    willkommen?: boolean;
    onstart?: () => void;
    /** ok: Partien geladen (nicht abgebrochen, kein Fehler) */
    onfertig?: (ok: boolean) => void;
    /** bevor die Seite endgültig verlassen wird (Beispiel, Anmeldung nach dem Laden) */
    onverlassen?: () => void;
    /** „Rule-Bot“ oder „Taktik“ gewählt: das Willkommen schließen, bevor die Seite wechselt */
    onweg?: () => void;
  }
  let { kompakt = false, pferd = false, willkommen = false, onstart, onfertig, onverlassen, onweg }: Props = $props();

  let li = $state('');
  let cc = $state(einstiegRest?.chesscom ?? '');
  let stand = $state<EinstiegStand | null>(null);
  let fehler = $state('');
  let erg = $state<EinstiegErgebnis | null>(null);
  let gesperrt = $state(false);
  let tippt = $state(false);
  const mitPferd = $derived(pferd && opt.pferd && !gesperrt && !erg?.partien);
  let ctl: AbortController | null = null;

  const erster = (s: string | undefined) => (s ?? '').split(',')[0].trim();
  (async () => {
    // erst lesen, dann prüfen: „li ||= await …“ überschreibt, was inzwischen eingetippt wurde
    const [l, c] = await Promise.all([get<string>('lichess-name').catch(() => ''), get<string>('chesscom-name').catch(() => '')]);
    li ||= erster(l);
    cc ||= erster(c);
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
      if (!erg.partien) fehler = [t('ei.keine'), ...erg.ausgefallen.map((a) => t('ee.qAus', { p: a.plattform === 'chesscom' ? 'Chess.com' : 'Lichess', m: a.grund }))].join(' ');
    } catch (err) {
      const m = (err as Error).message;
      if ((err as Error).name === 'AbortError') fehler = '';
      else if (err instanceof NichtGefunden) fehler = t('ei.nichtGefunden', { name: err.konto, p: err.plattform === 'chesscom' ? 'Chess.com' : 'Lichess' });
      else fehler = m === 'name' ? t('ei.ungueltig') : t('ei.fehler', { m });
    } finally {
      ctl?.abort(); // ein Konto gescheitert: das andere nicht weiter laden
      stand = null;
      ctl = null;
      if ((erg as EinstiegErgebnis | null)?.partien) erfolgMerken();
      onfertig?.(!!(erg as EinstiegErgebnis | null)?.partien);
    }
  }
  /** aus den ersten Partien, während der Rest noch lädt */
  let vorab = $state.raw<{ n: number; listen: { titel: 'ee.weiss' | 'ee.schwarz'; l: Eroeffnung[] }[] } | null>(null);
  const vorabSpiele = $derived(stand?.vorab);
  $effect(() => {
    const spiele = vorabSpiele;
    if (!spiele) return void (vorab = null);
    eroeffnungsTabelle().then(
      (tab) => {
        const listen = [
          { titel: 'ee.weiss' as const, l: eroeffnungen(spiele, 'white', tab) },
          { titel: 'ee.schwarz' as const, l: eroeffnungen(spiele, 'black', tab) },
        ].filter((x) => x.l.length);
        if (spiele === vorabSpiele && listen.length) vorab = { n: spiele.length, listen };
      },
      () => {}, // offline: ohne Namen keine Liste
    );
  });

  /** ohne eigene Partien (Leon 30.12.) */
  function ohnePartien(taktik: boolean) {
    if (taktik) setProfil('lernen', true); // die Taktik-Sammlungen gehören zu diesem Profil
    onweg?.();
    location.hash = taktik ? '#trainer/woodpecker' : '#trainer/play';
  }

  const schrittText = $derived(
    !stand
      ? ''
      : stand.schritt === 'laden'
        ? t('ei.laden', { n: stand.partien })
        : t('ei.bauen', { n: stand.partien }),
  );
</script>

{#if mitPferd}
  <div class="pferd-sagt"><Pferd art={stand ? 'trab' : fehler ? 'haengt' : 'schauen'} h={64} runter={tippt} /><span>{t('ei.pferd')}</span></div>
{/if}
<section class="einstieg" class:kompakt>
  {#if erg && erg.partien}
    <ErstesErgebnis {erg} onzahl={(w, s) => erg && (erg = { ...erg, weiss: w ?? erg.weiss, schwarz: s ?? erg.schwarz })} />
    {#if erg.angelegt.length}<p class="klein">{t(!erg.schwarz ? 'ei.fertigW' : !erg.weiss ? 'ei.fertigS' : 'ei.fertig', { w: erg.weiss, s: erg.schwarz })} {folder.picker ? t('ei.speicherOrdner') : t('ei.speicher')}</p>{/if}
    {#if !lichess.token}
      <div class="nachher"><p>{t('ei.liNachher')}</p><button type="button" onclick={spaeterAnmelden}><LichessLogo /> {t('ei.anmelden')}</button></div>
    {/if}
  {:else}
    <h2>{t('ei.titel')}</h2>
    <p>{t('ei.text')}</p>
    {#if gesperrt}<p class="sperre" role="alert">{t('ei.privat')}</p>{/if}
    <form onsubmit={los} onfocusin={(e) => (tippt = e.target instanceof HTMLInputElement)} onfocusout={() => (tippt = false)}>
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
    {#if lichess.error && !lichess.token}<p class="fehler">{t('ei.liFehler', { m: lichess.error })}</p>{/if}
    {#if stand}<p class="stand">{#if !mitPferd}<span class="spin"></span>{/if} {schrittText}</p>{/if}
    {#if vorab}
      <div class="vorab">
        <h3>{t('ei.vorab', { n: vorab.n })}</h3>
        <div class="vlisten">
          {#each vorab.listen as x (x.titel)}
            <div>
              <h4>{t(x.titel)}</h4>
              <ul>{#each x.l as o (o.name)}<li>{o.name} <span class="muted">{o.n === 1 ? t('ee.zeile1') : t('ee.zeile', { n: o.n })}{o.punkte === null ? '' : ` · ${t('ee.punkte', { p: o.punkte })}`}</span></li>{/each}</ul>
            </div>
          {/each}
        </div>
      </div>
    {/if}
    {#if fehler}<p class="fehler" role="alert">{fehler}</p>{/if}
    <details class="klein">
      <summary>{t('ei.genauer')}</summary>
      <p>{t('ei.hinweis')}</p>
      {#if !angemeldet}<p>{t('ei.liWozu')}</p>{/if}
    </details>
    {#if !stand}
      <div class="beispiel">
        <p>{t('ei.ohnePartien')}</p>
        <div class="ohne"><button type="button" onclick={() => ohnePartien(false)}>{t('ei.ruleBot')}</button><button type="button" onclick={() => ohnePartien(true)}>{t('ei.taktik')}</button></div>
        {#if !istBeispiel && !gesperrt}<p>{t('bs.text')}</p><BeispielKnopf vorher={onverlassen} />{/if}
      </div>
    {/if}
  {/if}
</section>

<style>
  /* steht mit den Füßen auf der Oberkante der Karte */
  .pferd-sagt {
    display: flex;
    align-items: flex-end;
    padding-left: 40px;
    --auge: var(--bg);
  }
  .pferd-sagt span {
    margin: 0 0 16px 64px;
    font-size: 16px;
  }
  .beispiel {
    border-top: 1px solid var(--line);
    margin-top: 16px;
    padding-top: 8px;
  }
  summary {
    cursor: pointer;
    padding: 4px 0;
  }
  .ohne {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .vorab {
    border-top: 1px solid var(--line);
    padding-top: 8px;
  }
  .vlisten {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 8px 32px;
  }
  h3 {
    margin: 0 0 8px;
    font-size: 15px;
  }
  h4 {
    margin: 0 0 4px;
    font-size: 13px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 13px;
  }
  li {
    padding: 2px 0;
  }
  li .muted {
    display: block;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .einstieg {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 16px 16px;
    margin: 0 0 16px;
    max-width: 760px;
  }
  .einstieg.kompakt {
    padding: 16px 16px;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 20px;
  }
  p {
    margin: 8px 0;
  }
  form {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin: 16px 0 8px;
  }
  .konto {
    flex: 1 1 100%;
    display: flex;
    flex-wrap: wrap;
    gap: 8px 8px;
    align-items: center;
  }
  .pl {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    width: 104px;
  }
  .da {
    color: var(--gut);
  }
  .sperre {
    border-left: 3px solid #ef6c00;
    padding: 4px 8px;
  }
  .nachher {
    border-top: 1px solid var(--line);
    margin-top: 16px;
    padding-top: 8px;
  }
  .nachher button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  input {
    flex: 1 1 150px;
    min-width: 130px;
    font-size: 15px;
    padding: 6px 8px;
  }
  .klein {
    font-size: 12px;
    opacity: 0.75;
  }
  .fehler {
    color: var(--error);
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
