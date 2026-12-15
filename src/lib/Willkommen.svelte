<script lang="ts">
  import { stufeFuerElo } from '../../packages/regel-engine/src/engine';
  // Willkommen beim ersten Start (Leon 14.12.): Sprache → Name → Hell/Dunkel → Konten → Spielstärke →
  // Anwendungszwecke → Repertoire → App installieren. Alles außer der Sprache lässt sich überspringen
  // und später unter Optionen ändern.
  import { willkommen } from './modus.svelte';
  import { t, i18n, setLang } from './i18n.svelte';
  import { theme, setTheme, type Theme } from './theme.svelte';
  import { get, set } from './db';
  import * as PF from './profile';
  import { importieren, chooseFolder, folder } from './files.svelte';
  import ProfilWahl from './ProfilWahl.svelte';
  import Einstieg from './Einstieg.svelte';
  import LichessLogo from './LichessLogo.svelte';
  import ChesscomLogo from './ChesscomLogo.svelte';

  const SCHRITTE = ['sprache', 'name', 'design', 'konten', 'staerke', 'zweck', 'repertoire', 'installieren'] as const;
  type Schritt = (typeof SCHRITTE)[number];
  let i = $state(0);
  const schritt = $derived<Schritt>(SCHRITTE[i]);

  let name = $state(PF.aktivesProfil().name ?? '');
  let lichessName = $state('');
  let ccName = $state('');
  let staerke = $state<number | null>(null);
  let hochgeladen = $state(0);
  let repLaeuft = $state(false);

  (async () => {
    lichessName = (await get<string>('lichess-name')) ?? '';
    ccName = (await get<string>('chesscom-name')) ?? '';
    const s = Number(localStorage.getItem('spielstaerke'));
    if (s) staerke = s;
  })();
  try {
    // die alte Namensfrage auf der Startseite übernimmt dieser Ablauf
    localStorage.setItem('profil-name-gefragt', '1');
  } catch { /* egal */ }

  // ---- Installieren: Chrome/Edge bieten ein Ereignis an, Safari und Firefox nicht
  let installEvent = $state<(Event & { prompt: () => Promise<void> }) | null>(null);
  $effect(() => {
    const h = (e: Event) => {
      e.preventDefault();
      installEvent = e as Event & { prompt: () => Promise<void> };
    };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  });
  const ua = navigator.userAgent;
  const installiert = matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches;
  const browser = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
    ? 'ios'
    : /Firefox\//.test(ua)
      ? 'firefox'
      : /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua)
        ? 'safari'
        : /Android/.test(ua)
          ? 'android'
          : 'chromium';

  // ---- Spielstärke → Startlevel für Rule-Bot und Maia (nur wenn dort noch nichts gewählt ist)
  const STAERKEN: [number, string][] = [
    [700, 'wk.st1'],
    [1200, 'wk.st2'],
    [1600, 'wk.st3'],
    [2000, 'wk.st4'],
    [2300, 'wk.st5'],
  ];
  function staerkeMerken(s: number | null) {
    staerke = s;
    try {
      if (s === null) {
        localStorage.removeItem('spielstaerke');
        return;
      }
      localStorage.setItem('spielstaerke', String(s));
      // Rule-Bot etwas unter der eigenen Stärke beginnen
      if (!localStorage.getItem('sp-stufe')) localStorage.setItem('sp-stufe', String(stufeFuerElo(s - 150)));
      if (!localStorage.getItem('sp-maia')) localStorage.setItem('sp-maia', String(Math.max(1100, Math.min(1900, Math.round(s / 200) * 200 - 100))));
    } catch { /* egal */ }
  }

  async function weiter() {
    if (schritt === 'name' && name.trim()) PF.profilUmbenennen(PF.aktivesProfil().id, name);
    if (schritt === 'konten') {
      await set('lichess-name', lichessName.trim());
      await set('chesscom-name', ccName.trim());
    }
    if (i < SCHRITTE.length - 1) i++;
    else fertig();
  }
  function fertig() {
    try {
      localStorage.setItem('willkommen', String(Date.now()));
    } catch { /* egal */ }
    willkommen.offen = false;
    if (!location.hash || location.hash === '#start') location.hash = '#start';
  }
  async function hochladen(fl: FileList | null) {
    if (!fl?.length) return;
    hochgeladen = await importieren([...fl]);
  }
  const DESIGN: [Theme, string][] = [
    ['light', 'theme.btn.light'],
    ['dark', 'theme.btn.dark'],
    ['system', 'theme.btn.system'],
  ];
  const hatOrdnerwahl = typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
  let nameEl = $state<HTMLInputElement>();
  $effect(() => {
    if (schritt === 'name') setTimeout(() => nameEl?.focus(), 60);
  });
</script>

{#if willkommen.offen}
  <div class="bg">
    <div class="karte panel" role="dialog" aria-label={t('wk.titel')}>
      <div class="punkte" aria-hidden="true">
        {#each SCHRITTE as s, j (s)}<span class:an={j <= i}></span>{/each}
      </div>

      {#if schritt === 'sprache'}
        <img class="logo" src="./icons/logo.svg" alt="" />
        <h2>Willkommen · Welcome</h2>
        <p class="lead">{t('wk.sprache')}</p>
        <div class="wahl">
          <button class:an={i18n.lang === 'de' && !i18n.auto} onclick={() => setLang('de')}>Deutsch</button>
          <button class:an={i18n.lang === 'en' && !i18n.auto} onclick={() => setLang('en')}>English</button>
        </div>
        <p class="hinweis">🔒 {t('wk.datenschutz')} <a href="./privacy.html" target="_blank" rel="noopener">{t('re.datenschutz')}</a> · <a href="./terms.html" target="_blank" rel="noopener">{t('re.bedingungen')}</a></p>
      {:else if schritt === 'name'}
        <h2>{t('wk.nameT')}</h2>
        <p class="lead">{t('wk.name')}</p>
        <input bind:this={nameEl} class="gross" bind:value={name} maxlength="40" placeholder={t('wk.namePh')} onkeydown={(e) => e.key === 'Enter' && weiter()} />
      {:else if schritt === 'design'}
        <h2>{t('wk.designT')}</h2>
        <div class="wahl">
          {#each DESIGN as [d, k] (d)}<button class:an={theme.value === d} onclick={() => setTheme(d)}>{t(k as never)}</button>{/each}
        </div>
      {:else if schritt === 'konten'}
        <h2>{t('wk.kontenT')}</h2>
        <p class="lead">{t('wk.konten')}</p>
        <label class="konto"><LichessLogo size={20} /><input bind:value={lichessName} placeholder={t('wk.lichessPh')} autocomplete="off" /></label>
        <label class="konto"><ChesscomLogo size={20} /><input bind:value={ccName} placeholder={t('wk.ccPh')} autocomplete="off" /></label>
      {:else if schritt === 'staerke'}
        <h2>{t('wk.staerkeT')}</h2>
        <p class="lead">{t('wk.staerke')}</p>
        <div class="wahl spalte">
          {#each STAERKEN as [s, k] (s)}<button class:an={staerke === s} onclick={() => staerkeMerken(s)}>{t(k as never)}</button>{/each}
          <button class:an={staerke === null} onclick={() => staerkeMerken(null)}>{t('wk.stWeissNicht')}</button>
        </div>
      {:else if schritt === 'zweck'}
        <h2>{t('wk.zweckT')}</h2>
        <p class="lead">{t('wk.zweck')}</p>
        <ProfilWahl gross />
      {:else if schritt === 'repertoire'}
        <h2>{t('wk.repT')}</h2>
        <p class="lead">{t('wk.rep')}</p>
        {#if lichessName.trim() || ccName.trim()}
          <div class="block"><Einstieg kompakt onstart={() => (repLaeuft = true)} onfertig={() => (repLaeuft = false)} /></div>
        {/if}
        <div class="wahl">
          <label class="datei">{t('wk.repDatei')}<input type="file" accept=".pgn" multiple onchange={(e) => hochladen(e.currentTarget.files)} /></label>
          {#if hatOrdnerwahl}<button onclick={chooseFolder}>{t('wk.repOrdner')}</button>{/if}
        </div>
        {#if hochgeladen}<p class="ok">✓ {t('wk.repOk', { n: hochgeladen })}</p>{/if}
        {#if folder.status === 'ready' && folder.name && !folder.intern}<p class="ok">✓ {folder.name}</p>{/if}
      {:else}
        <h2>{t('wk.instT')}</h2>
        {#if installiert}
          <p class="lead">{t('wk.instSchon')}</p>
        {:else}
          <p class="lead">{t('wk.inst')}</p>
          {#if installEvent}
            <button class="primary" onclick={() => installEvent?.prompt()}>{t('wk.instKnopf')}</button>
          {:else}
            <p class="anleitung">{t(('wk.inst_' + browser) as never)}</p>
          {/if}
        {/if}
        <p class="hinweis">{t('wk.spaeter')}</p>
      {/if}

      <div class="unten">
        {#if i > 0}<button class="link" onclick={() => i--}>{t('wk.zurueck')}</button>{/if}
        <span class="luecke"></span>
        {#if i > 0 && i < SCHRITTE.length - 1}<button class="link" onclick={() => (i++)}>{t('wk.ueberspringen')}</button>{/if}
        <button class="primary" disabled={repLaeuft} onclick={weiter}>{i === SCHRITTE.length - 1 ? t('wk.los') : t('wk.weiter')}</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .bg {
    position: fixed;
    inset: 0;
    z-index: 1500;
    background: rgba(0, 0, 0, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px;
  }
  .karte {
    width: min(520px, 100%);
    max-height: 94vh;
    overflow: auto;
    padding: 22px 26px 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .punkte {
    display: flex;
    gap: 5px;
    justify-content: center;
  }
  .punkte span {
    width: 22px;
    height: 4px;
    border-radius: 2px;
    background: var(--line);
  }
  .punkte span.an {
    background: var(--accent);
  }
  .logo {
    width: 56px;
    height: 56px;
    align-self: center;
  }
  h2 {
    margin: 4px 0 0;
    font-size: 21px;
    text-align: center;
  }
  .lead {
    margin: 0;
    text-align: center;
    color: var(--muted);
    line-height: 1.45;
  }
  .wahl {
    display: flex;
    gap: 8px;
    justify-content: center;
    flex-wrap: wrap;
  }
  .wahl.spalte {
    flex-direction: column;
    align-items: stretch;
  }
  .wahl button,
  .datei {
    padding: 9px 18px;
    font-size: 15px;
    border-radius: 8px;
  }
  .wahl button.an {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text, #fff);
  }
  input.gross {
    font-size: 17px;
    padding: 9px 12px;
    text-align: center;
  }
  .konto {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .konto input {
    flex: 1;
    font-size: 15px;
    padding: 7px 10px;
  }
  .datei {
    border: 1px solid var(--line);
    cursor: pointer;
    background: var(--panel);
  }
  .datei input {
    display: none;
  }
  .block {
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px;
  }
  .hinweis {
    margin: 0;
    font-size: 12.5px;
    color: var(--muted);
    text-align: center;
    line-height: 1.45;
  }
  .anleitung {
    margin: 0;
    padding: 10px 12px;
    border-radius: 8px;
    background: var(--accent-soft);
    line-height: 1.5;
  }
  .ok {
    margin: 0;
    color: #2e7d32;
    text-align: center;
  }
  .unten {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-top: 6px;
  }
  .luecke {
    flex: 1;
  }
  .link {
    border: none;
    background: none;
    color: var(--muted);
    padding: 4px 6px;
  }
  .unten .primary {
    padding: 8px 22px;
    font-size: 15px;
  }
</style>
