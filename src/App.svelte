<script lang="ts">
  import { message } from './lib/dialog.svelte';
  import { adresse } from './lib/adressen';
  import * as TB from './lib/tasten.svelte';
  import { tick } from 'svelte';
  import { schmal } from './lib/handy.svelte';
  import Start from './views/Start.svelte';
  import Repertoire from './views/Repertoire.svelte';
  import Trainer from './views/Trainer.svelte';
  import Games from './views/Games.svelte';
  import Analysis from './views/Analysis.svelte';
  import Settings from './views/Settings.svelte';
  import Export from './views/Export.svelte';
  import Protocol from './views/Protocol.svelte';
  import Hilfe from './views/Hilfe.svelte';
  import Report from './views/Report.svelte';
  import Dialog from './lib/Dialog.svelte';
  import Prozesse from './lib/Prozesse.svelte';
  import PlanMeldung from './lib/PlanMeldung.svelte';
  import DatenMeldungen from './lib/DatenMeldungen.svelte';
  import AnsichtMenue from './lib/AnsichtMenue.svelte';
  import Suche from './lib/Suche.svelte';
  import { menue } from './lib/ansichtMenue.svelte';
  import Icon from './lib/Icon.svelte';
  import Ansicht from './lib/Ansicht.svelte';
  import { willkommen, modus, hat } from './lib/modus.svelte';
  import ProfilWahl from './lib/ProfilWahl.svelte';
  import Willkommen from './lib/Willkommen.svelte';
  import InstallDialog from './lib/InstallDialog.svelte';
  import { inst, installieren } from './lib/installieren.svelte';
  import HandyHinweis from './lib/HandyHinweis.svelte';
  import Rundgang from './lib/Rundgang.svelte';
  import { istBeispiel } from './lib/beispiel';
  import DriveHinweis from './lib/DriveHinweis.svelte';
  import FeedbackBitte from './lib/FeedbackBitte.svelte';
  import Feedback from './views/Feedback.svelte';
  import { neuladen, neuLadenWennFrei, sofortNeuLaden, beschaeftigt } from './lib/neuladen.svelte';
  import { berichtText } from './lib/abgleich';
  import { drive } from './lib/drive.svelte';
  import * as GDJ from './lib/drive.svelte';
  import { fortsetzbar } from './lib/prozesse.svelte';
  import DriveWahl from './lib/DriveWahl.svelte';
  import { t, i18n } from './lib/i18n.svelte';
  import { theme, setTheme, type Theme } from './lib/theme.svelte';
  import { verlauf, schritt, zurueck, vor } from './lib/verlauf.svelte';

  type View = 'start' | 'trainer' | 'editor' | 'analysis' | 'games' | 'export' | 'settings' | 'log' | 'hilfe' | 'feedback';
  const all: View[] = ['start', 'trainer', 'editor', 'analysis', 'games', 'export', 'settings', 'log', 'hilfe', 'feedback'];
  // in der Leiste; die Startseite öffnet das Logo
  // Reihenfolge wie im Original (tr, rb, lc, an, ex); unten Optionen und Protokoll
  // Kern oben (Leon 13.12. „weniger Breite, mehr Kern“); Export ist selten und steht unten bei Optionen/Protokoll/Hilfe
  const views: View[] = ['trainer', 'editor', 'games', 'analysis'];
  const UNTEN: View[] = ['export', 'settings', 'log', 'feedback', 'hilfe'];
  // Export gehört zum Profil Eröffnungen
  const unten = $derived(hat('eroeffnungen') ? UNTEN : UNTEN.filter((v) => v !== 'export'));
  // Profil-Menü unten links (Leon 14.12., ersetzt Einfach | Voll)
  let profilOffen = $state(false);
  let profilEl = $state<HTMLElement>();
  const profilKurz = $derived(
    hat('alles') ? t('pf.kurzAlles') : modus.profile.length ? modus.profile.map((p) => t(('pf.' + p) as never).slice(0, 1)).join('·') : t('pf.kurzBasis'),
  );
  const NAV_TASTEN: View[] = [...views, 'export'];
  const druck = location.hash.startsWith('#report');

  // Design-Knopf unten: System → Hell → Dunkel (wie Original)
  const NAECHST: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
  const T_ICON: Record<Theme, string> = { system: 'system', light: 'light', dark: 'dark' };
  const tName = (m: Theme) => t(('theme.btn.' + m) as never);

  function fromHash(): View {
    const h = adresse().slice(1).split('/')[0] as View;
    if (['positions', 'generator', 'suche', 'merger', 'derive', 'opponent'].includes(h)) return 'editor';
    // Abdeckung und Repertoire-Check stehen seit Leon 15.12. in der Auswertung
    if ((h as string) === 'check' || (h as string) === 'stats') return 'games';
    return all.includes(h) ? h : 'start';
  }

  let view = $state<View>(fromHash());

  // Leon 27.12.: Meldungen, die noch warten müssen, lassen sich zu einem kleinen Knopf verkleinern.
  // Neue Fassung: Hinweis nur, solange ein Lauf sie aufhält; sonst startet sie von selbst
  const meldung = $derived(druck ? null : drive.neuLaden ? 'daten' : neuladen.fassung && beschaeftigt() ? 'fassung' : null);
  let klein = $state(false);
  let eckeHoehe = $state(0);

  // Leon 13.12.: Reiter merken ihren Unterreiter und ihre Inhalte bis zum Neustart.
  // Die Kern-Reiter bleiben nach dem ersten Besuch im Speicher (versteckt), die übrigen bauen sich neu auf;
  // für alle merkt sich die App die letzte Adresse (Unterreiter) und kehrt dorthin zurück.
  const BLEIBEN: View[] = ['trainer', 'editor', 'games', 'analysis'];
  let besucht = $state<Partial<Record<View, true>>>({});
  $effect(() => {
    if (BLEIBEN.includes(view) && !besucht[view]) besucht[view] = true;
  });
  const letzteAdresse: Partial<Record<View, string>> = {};

  // Tabler-Icons (lib/Icon.svelte); Repertoire = eigener Zugbaum, Analyse = Brett
  const icons: Record<View, string> = { start: 'home', trainer: 'target', editor: 'baum', analysis: 'brett', games: 'games', export: 'export', settings: 'settings', log: 'log', hilfe: 'help', feedback: 'message' };
  const labels: Record<View, () => string> = {
    start: () => t('nav.start'),
    trainer: () => t('nav.trainer'),
    editor: () => t('nav.editor'),
    analysis: () => t('nav.analysis'),
    games: () => t('nav.games'),
    export: () => t('nav.export'),
    settings: () => t('nav.settings'),
    log: () => t('nav.log'),
    hilfe: () => t('nav.help'),
    feedback: () => t('fb.titel'),
  };

  // Handy: Alle Reiter teilen sich das Scrollen der Seite. Jeder merkt sich seine Stelle; über einen Link auf eine andere
  // Adresse geöffnet, beginnt er oben.
  const stelle: Partial<Record<View, number>> = {};
  function wechseln(neu: View, zurueckNach?: string) {
    if (neu === view) return;
    if (schmal.current) {
      stelle[view] = scrollY;
      const y = zurueckNach ? (stelle[neu] ?? 0) : 0;
      tick().then(() => scrollTo(0, y));
    }
    view = neu;
    mehrOffen = false;
  }
  // Handy: Optionen, Hilfe und Selteneres unter „Mehr“, dafür tragen die Hauptreiter Namen
  let mehrOffen = $state(false);
  let mehrEl = $state<HTMLElement>();

  // Leon 29.12.: eigene Farbe je Bereich (app.css, [data-bereich]); auch Dialoge und Menüs folgen dem offenen Bereich
  $effect.pre(() => {
    if (!druck && views.includes(view)) document.documentElement.dataset.bereich = view;
    else delete document.documentElement.dataset.bereich;
  });

  function goTo(v: View) {
    if (v === view) {
      // Leon 19.12.: nochmal auf denselben Reiter (oder dasselbe Tastenkürzel) → erster Tab des Reiters
      if (v === 'editor' || v === 'games' || v === 'trainer') {
        dispatchEvent(new Event('erster-reiter'));
        return;
      }
    } else if (location.hash.length > 1 && fromHash() === view) letzteAdresse[view] = location.hash;
    wechseln(v, letzteAdresse[v]);
    schritt(letzteAdresse[v] ?? `#${v}`);
  }

  function onKey(e: KeyboardEvent) {
    const a = TB.welche(e, ['suche', 'menue', 'hilfe', 'optionen', 'nav0', 'nav1', 'nav2', 'nav3', 'nav4', 'nav5', 'verlaufZurueck', 'verlaufVor']);
    if (!a) return;
    e.preventDefault();
    if (a === 'suche') return void (menue.suche = true);
    if (a === 'menue') return void (menue.offen = !menue.offen);
    if (a === 'optionen') return goTo('settings');
    if (a === 'nav0') return goTo('start'); // Leon 21.12.: Tastenkürzel für die Startseite selbst
    if (a === 'verlaufZurueck') return zurueck();
    if (a === 'verlaufVor') return vor();
    goTo(a === 'hilfe' ? 'hilfe' : NAV_TASTEN[+a.slice(3) - 1]);
  }
</script>

<svelte:window onkeydown={onKey} onhashchange={(e) => {
  const neu = fromHash();
  if (neu !== view) {
    const alt = new URL(e.oldURL).hash;
    if (alt.length > 1) letzteAdresse[view] = alt;
  }
  wechseln(neu, location.hash === letzteAdresse[neu] ? location.hash : undefined);
}} />

{#if druck}
  <Report />
{:else}
<div class="shell" inert={willkommen.offen}>
  <!-- installierte App mit eigener Kopfzeile: Streifen zum Verschieben des Fensters -->
  <div class="kopf"></div>
  <div class="ios-kopf" aria-hidden="true"></div>
  <nav>
    <div class="verlauf">
      <button onclick={zurueck} disabled={verlauf.pos <= 0} title={`${t('nav.zurueck')} (${TB.zeige(TB.belegung('verlaufZurueck'), i18n.lang === 'en')})`} aria-label={t('nav.zurueck')}>
        <Icon name="prev" size={16} stroke={2} />
      </button>
      <button onclick={vor} disabled={verlauf.pos >= verlauf.max} title={`${t('nav.vor')} (${TB.zeige(TB.belegung('verlaufVor'), i18n.lang === 'en')})`} aria-label={t('nav.vor')}>
        <Icon name="next" size={16} stroke={2} />
      </button>
    </div>
    <button class="brand" class:active={view === 'start'} onclick={() => goTo('start')} title={labels.start()}>
      <img src="./icons/logo.svg" alt="Horsey Analytics" />
      <span class="name nurklein" aria-hidden="true">{labels.start()}</span>
    </button>
    {#if istBeispiel}<a class="beta demo" href="#start" title={t('bs.demoT')}>Demo</a>{:else}<a class="beta" href="#help/about" title={t('app.betaT')}>Beta</a>{/if}
    {#each views as v, i (v)}
      <button class="nav" data-nav={v} data-bereich={v} class:active={view === v} onclick={() => goTo(v)} title={`${labels[v]()} (${TB.zeige(TB.belegung('nav' + (i + 1)), i18n.lang === 'en')})`} aria-label={labels[v]()}>
        <Icon name={icons[v]} size={22} stroke={1.75} />
        <span class="name">{labels[v]()}</span>
      </button>
    {/each}
    <div class="luecke"></div>
    {#if !inst.laeuft}
      <!-- Leon 30.12.: verschwindet in der installierten App -->
      <button class="nav klein nurgross" data-nav="installieren" onclick={installieren} title={t('in.eintrag')} aria-label={t('in.eintrag')}>
        <Icon name="installieren" size={18} stroke={1.75} />
      </button>
    {/if}
    {#each unten as v (v)}
      <button class="nav klein nurgross" class:active={view === v} onclick={() => goTo(v)} title={v === 'hilfe' ? `${labels[v]()} (${TB.zeige(TB.belegung('hilfe'), i18n.lang === 'en')})` : v === 'export' ? `${labels[v]()} (${TB.zeige(TB.belegung('nav5'), i18n.lang === 'en')})` : labels[v]()} aria-label={labels[v]()}>
        <Icon name={icons[v]} size={18} stroke={1.75} />
      </button>
    {/each}
    <span class="profil nurgross" bind:this={profilEl}>
      <button class="nav klein modus" class:einfach={!hat('alles')} class:offen={profilOffen} onclick={() => (profilOffen = !profilOffen)} title={t('pf.knopfT')} aria-label={t('pf.knopfT')} aria-expanded={profilOffen}>
        {profilKurz}
      </button>
      {#if profilOffen}
        <div class="profil-pop panel" role="dialog" aria-label={t('pf.titel')}>
          <div class="pp-t">{t('pf.titel')}</div>
          <ProfilWahl />
        </div>
      {/if}
    </span>
    <button
      class="nav klein nurgross"
      onclick={() => setTheme(NAECHST[theme.value])}
      title={t('theme.btn.title', { a: tName(theme.value), b: t(('theme.btn.next.' + NAECHST[theme.value]) as never) })}
      aria-label={tName(theme.value)}
    >
      <Icon name={T_ICON[theme.value]} size={18} stroke={1.75} />
    </button>
    <span class="mehr nurklein" bind:this={mehrEl}>
      <button class="nav" data-nav="mehr" class:active={UNTEN.includes(view)} class:offen={mehrOffen} onclick={() => (mehrOffen = !mehrOffen)} aria-label={t('nav.mehr')} aria-expanded={mehrOffen}>
        <Icon name="punkte" size={22} stroke={1.75} />
        <span class="name">{t('nav.mehr')}</span>
      </button>
      {#if mehrOffen}
        <div class="mehr-pop panel" role="dialog" aria-label={t('nav.mehr')}>
          {#if !inst.laeuft}<button class="mp" data-nav="installieren" onclick={() => { mehrOffen = false; installieren(); }}><Icon name="installieren" size={20} stroke={1.75} /> {t('in.eintrag')}</button>{/if}
          {#each unten as v (v)}
            <button class="mp" class:akt={view === v} onclick={() => { mehrOffen = false; if (v !== view) goTo(v); }}><Icon name={icons[v]} size={20} stroke={1.75} /> {labels[v]()}</button>
          {/each}
          <button class="mp" onclick={() => setTheme(NAECHST[theme.value])}><Icon name={T_ICON[theme.value]} size={20} stroke={1.75} /> {t('nav.design')}<span class="wert">{theme.value === 'system' ? t('nav.wieGeraet') : tName(theme.value)}</span></button>
          <details>
            <summary class="mp">{t('pf.titel')}<span class="wert">{profilKurz}</span></summary>
            <ProfilWahl />
          </details>
        </div>
      {/if}
    </span>
  </nav>
  <main style:--ecke-h={eckeHoehe ? eckeHoehe + 8 + 'px' : '0px'}>
    <AnsichtMenue onhilfe={() => goTo('hilfe')} />
    {#if besucht.trainer || view === 'trainer'}<Ansicht aktiv={view === 'trainer'}><Trainer /></Ansicht>{/if}
    {#if besucht.editor || view === 'editor'}<Ansicht aktiv={view === 'editor'}><Repertoire /></Ansicht>{/if}
    {#if besucht.games || view === 'games'}<Ansicht aktiv={view === 'games'}><Games /></Ansicht>{/if}
    {#if besucht.analysis || view === 'analysis'}<Ansicht aktiv={view === 'analysis'}><Analysis /></Ansicht>{/if}
    {#if BLEIBEN.includes(view)}
      <!-- oben im Speicher -->
    {:else if view === 'start'}
      <Start />
    {:else if view === 'export'}
      <Export />
    {:else if view === 'log'}
      <Protocol />
    {:else if view === 'hilfe'}
      <Hilfe />
    {:else if view === 'feedback'}
      <Feedback />
    {:else}
      <Settings />
    {/if}
  </main>
</div>
{/if}
<Dialog />
{#if !druck}<Suche />{/if}
{#if !druck}<Willkommen /><Rundgang /><HandyHinweis /><DriveHinweis /><FeedbackBitte start={view === 'start'} /><InstallDialog />{/if}
<!-- Leon 25.12.: Meldungen stapeln sich über dem Prozess-Fenster, statt es zu verdecken -->
<div class="ecke" bind:clientHeight={eckeHoehe}>
  <PlanMeldung />
  {#if !druck}<DatenMeldungen start={view === 'start'} />{/if}
  {#if drive.abgelaufen && !drive.neuLaden && !druck}
    <!-- Leon 21.12.: nach einer Stunde läuft die Google-Anmeldung ab; dann pausiert der automatische Abgleich bis zum Klick -->
    <div class="sync-meldung panel" role="status">
      <span>{t('gd.abgelaufen')}</span>
      <button class="primary" onclick={() => void GDJ.jetztAbgleichen().catch((e) => message(t('gd.fehlgeschlagen', { m: GDJ.driveFehlerText(e) })))}>{t('gd.neuAnmelden')}</button>
      <button onclick={() => GDJ.ablaufAusblenden()} aria-label="✕">✕</button>
    </div>
  {/if}
  {#if drive.wahl && !drive.abgelaufen && !drive.neuLaden && !druck}
    <!-- Leon 22.12.: jedes Profil hat einen eigenen Stand; auf einem neuen Gerät weiß die App nicht, welcher gemeint ist -->
    <div class="sync-meldung wahl panel" role="status">
      <span>{t('gd.wahl')}</span>
      <DriveWahl staende={drive.wahl} />
    </div>
  {:else if drive.gemischt && !drive.abgelaufen && !drive.neuLaden && !druck}
    <div class="sync-meldung panel" role="status">
      <span>{t('gd.gemischt')}</span>
      <button class="primary" onclick={() => GDJ.gemischtGelesen()}>OK</button>
    </div>
  {:else if drive.weitere.length && !drive.abgelaufen && !drive.neuLaden && !druck}
    <div class="sync-meldung panel" role="status">
      <span>{t('gd.weitere', { l: drive.weitere.join(', ') })}</span>
      <button class="primary" onclick={() => GDJ.weitereGelesen()}>OK</button>
    </div>
  {/if}
  {#if meldung && klein}
    <button class="sync-klein" onclick={() => (klein = false)} title={t('gd.gross')}><Icon name="refresh" size={14} stroke={2} /> {t(meldung === 'daten' ? 'gd.kurz' : 'nf.kurz')}</button>
  {:else if meldung}
    {@const wartet = meldung === 'fassung' || neuladen.wartet}
    <div class="sync-meldung panel" role="status">
      <span>
        {t(meldung === 'daten' ? 'gd.meldung' : 'nf.meldung')}
        {#if meldung === 'daten' && drive.letzterBericht}<br /><small>{berichtText(drive.letzterBericht)}</small>{/if}
        {#if wartet}<br /><small>{t('gd.meldungWartet')}</small>{/if}
      </span>
      {#if !wartet}
        <button class="primary" onclick={() => neuLadenWennFrei()}>{t('gd.meldungKnopf')}</button>
      {:else if fortsetzbar()}
        <button title={t('gd.sofortT')} onclick={() => sofortNeuLaden()}>{t('gd.sofort')}</button>
      {/if}
      <button class="minimieren" onclick={() => (klein = true)} title={t('gd.mini')} aria-label={t('gd.mini')}>–</button>
    </div>
  {/if}
  <Prozesse />
</div>
<svelte:document onpointerdown={(e) => { if (mehrOffen && mehrEl && !mehrEl.contains(e.target as Node)) mehrOffen = false; if (profilOffen && profilEl && !profilEl.contains(e.target as Node)) profilOffen = false; }} onkeydown={(e) => { if (e.key === 'Escape') profilOffen = mehrOffen = false; }} />

<style>
  .ecke {
    position: fixed;
    right: 16px;
    bottom: 16px;
    z-index: 180;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
    pointer-events: none;
  }
  .ecke > :global(*) {
    pointer-events: auto;
  }
  .sync-meldung {
    max-width: 560px;
    display: flex;
    align-items: center;
    gap: 16px;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.22);
  }
  .sync-meldung > button {
    flex: none;
  }
  .sync-klein {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    border-radius: 16px;
    background: var(--panel);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
  }
  .sync-meldung.wahl {
    flex-direction: column;
    align-items: flex-start;
  }
  @media (max-width: 700px) {
    .ecke {
      left: 8px;
      right: 8px;
      bottom: calc(64px + env(safe-area-inset-bottom, 0px));
    }
    .sync-meldung {
      align-self: stretch;
      justify-content: space-between;
    }
  }
  .beta {
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
    text-decoration: none;
    margin: -4px 0 4px;
    text-align: center;
  }
  .beta.demo {
    color: #fff;
    background: #a05f00;
    border-radius: 4px;
    padding: 1px 4px;
  }
  .beta:hover {
    color: var(--accent);
  }
  .nav.modus {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.02em;
    width: auto;
    padding: 2px 4px;
  }
  /* Leon 13.12.: „Einfach“ grün hervorheben, damit man merkt, dass es einen Vollmodus gibt */
  :global(.dark) .nav.modus.einfach {
    color: #81c784;
  }
  .nav.modus.einfach {
    color: #1b5e20;
    background: rgba(46, 125, 50, 0.12);
    border: 1px solid rgba(46, 125, 50, 0.45);
    border-radius: 10px;
    height: auto;
    padding: 2px 6px;
  }
  :global(.dark) .nav.modus.einfach {
    color: #81c784;
    background: rgba(129, 199, 132, 0.14);
    border-color: rgba(129, 199, 132, 0.5);
  }
  .profil {
    position: relative;
    display: flex;
    justify-content: center;
  }
  .profil-pop {
    position: fixed;
    left: calc(var(--nav-w) + 6px);
    bottom: 12px;
    z-index: 200;
    width: 330px;
    max-height: calc(100vh - 30px);
    overflow: auto;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.22);
  }
  .pp-t {
    font-weight: 700;
    margin: 0 0 8px 4px;
  }
  .shell {
    display: flex;
    min-height: 100vh;
  }
  /* Window Controls Overlay (Edge/Chrome, installierte App): env(titlebar-area-*) ist sonst 0 */
  .kopf {
    position: fixed;
    top: var(--tb-y);
    /* erst rechts von der Seitenleiste (52 px), damit die Pfeile über dem Logo klickbar bleiben */
    left: calc(var(--tb-x) + var(--nav-w));
    width: max(0px, calc(var(--tb-w) - var(--nav-w)));
    height: var(--tb-h);
    /* deckt den Inhalt ab, der beim Scrollen unter die Leiste läuft (Leon 27.12.: Haken über der Überschrift) */
    background: var(--bg);
    -webkit-app-region: drag;
    z-index: 50;
  }
  nav {
    width: var(--nav-w);
    flex: none;
    background: var(--nav);
    border-right: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 10px 0 8px;
    position: sticky;
    top: 0;
    height: 100vh;
    box-sizing: border-box;
    z-index: 51; /* über dem Zieh-Streifen: Logo bleibt klickbar */
    /* der Zieh-Streifen der installierten App schluckte sonst die Klicks auf die Pfeile über dem Logo (Leon 13.12.) */
    -webkit-app-region: no-drag;
  }
  .brand {
    border: none;
    background: none;
    padding: 2px;
    margin-bottom: 8px;
  }
  .brand img {
    width: 30px;
    height: 30px;
    display: block;
  }
  :global(.dark) .brand img {
    filter: invert(1);
  }
  .verlauf {
    display: flex;
    margin: 0 0 4px;
  }
  .verlauf button {
    width: 22px;
    height: 22px;
    padding: 0;
    border: none;
    background: none;
    color: var(--nav-text);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .verlauf button:hover:not(:disabled) {
    color: var(--nav-active);
  }
  .verlauf button:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .nav {
    width: 100%;
    height: 54px;
    flex: none;
    flex-direction: column;
    gap: 4px;
    border: none;
    background: none;
    color: var(--nav-text);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border-radius: 0;
    position: relative;
  }
  .nav.klein {
    height: 30px;
  }
  /* Leon 24.12.: die vier Hauptreiter mit Namen */
  .name {
    font-size: 11px;
    line-height: 1.2;
    font-weight: 500;
  }
  .nav.active .name {
    font-weight: 700;
  }
  .luecke {
    flex: 1;
  }
  .nav:hover:not(.active) {
    color: var(--nav-active);
  }
  .nav.active {
    color: var(--accent);
  }
  /* aktiver Reiter: schmaler Strich am linken Rand statt Kachel */
  .nav.active::before {
    content: '';
    position: absolute;
    left: 0;
    top: 8px;
    bottom: 8px;
    width: 3px;
    border-radius: 2px;
    background: var(--accent);
  }
  main {
    position: relative;
    flex: 1;
    padding: max(24px, calc(var(--tb-h) + 8px)) 24px 24px;
    min-width: 0;
  }
  /* iPhone/iPad (Leon 20.12., 22.12.): Seit iOS 26 legt Safari einen unscharfen Schleier über den oberen Rand, solange dort
     kein festes, deckendes Element über die ganze Breite steht. Es muss anklickbar und höher als 10 px sein, sonst
     zählt es nicht (Befund aus github.com/rexdotsh/ios-pwa-top-blur). Darum ein echter Streifen statt ::before. */
  .ios-kopf {
    display: none;
  }
  @supports (-webkit-touch-callout: none) {
    .ios-kopf {
      display: block;
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      height: var(--ios-kopf);
      background: var(--bg);
      z-index: 70;
    }
  }
  .nurklein {
    display: none;
  }
  /* Handy quer: schmale Leiste ohne Namen, damit alles hineinpasst */
  @media (min-width: 701px) and (max-height: 500px) and (orientation: landscape) and (pointer: coarse) {
    nav {
      height: 100dvh;
      padding: 4px 0 4px env(safe-area-inset-left, 0px);
      overflow-y: auto;
      scrollbar-width: none;
    }
    .verlauf,
    .beta,
    .name {
      display: none;
    }
    .nav {
      height: 38px;
    }
    main {
      padding: 8px calc(12px + env(safe-area-inset-right, 0px)) 16px 12px;
    }
  }
  /* Handy (Leon 15.12.): Leiste unten statt links, wenig Rand; Selteneres steht unter „Mehr“ */
  @media (max-width: 700px) {
    .shell {
      flex-direction: column;
    }
    .kopf,
    .verlauf,
    .beta,
    .luecke,
    .nurgross {
      display: none;
    }
    .nurklein {
      display: flex;
    }
    nav {
      position: fixed;
      top: auto;
      bottom: 0;
      left: 0;
      right: 0;
      width: auto;
      height: calc(56px + env(safe-area-inset-bottom, 0px));
      flex-direction: row;
      gap: 0;
      padding: 0 2px env(safe-area-inset-bottom, 0px);
      border-right: none;
      border-top: 1px solid var(--line);
      z-index: 60;
    }
    .nav,
    .brand,
    .mehr {
      flex: 1 1 0;
      min-width: 0;
      width: auto;
      height: 100%;
    }
    .brand {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      margin: 0;
      padding: 0;
      border-radius: 0;
      color: var(--nav-text);
    }
    .brand img {
      width: 22px;
      height: 22px;
    }
    .brand.active {
      color: var(--accent);
    }
    .brand.active .name {
      font-weight: 700;
    }
    /* offen liegt „Mehr“ über den Meldungen unten */
    nav:has(.mehr-pop) {
      z-index: 190;
    }
    .mehr-pop {
      position: fixed;
      left: 8px;
      right: 8px;
      bottom: calc(64px + env(safe-area-inset-bottom, 0px));
      max-height: calc(100dvh - 100px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
      overflow: auto;
      padding: 8px;
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.22);
    }
    .mp {
      display: flex;
      align-items: center;
      gap: 16px;
      box-sizing: border-box;
      width: 100%;
      min-height: 46px;
      padding: 0 8px;
      border: none;
      border-radius: 6px;
      background: none;
      text-align: left;
      font-size: 15px;
      cursor: pointer;
    }
    .mp.akt {
      color: var(--accent);
      font-weight: 600;
    }
    .mp .wert {
      margin-left: auto;
      color: var(--muted);
      font-size: 13px;
      font-weight: 400;
    }
    .nav.active::before {
      left: 8px;
      right: 8px;
      top: 0;
      bottom: auto;
      width: auto;
      height: 3px;
    }
    main {
      padding: calc(12px + env(safe-area-inset-top, 0px)) 10px calc(70px + var(--ecke-h, 0px) + env(safe-area-inset-bottom, 0px)); /* --ecke-h: Meldungen unten verdecken das Ende der Seite nicht */
      overflow-x: clip;
    }
  }
  /* schmale Handys: Breite nach dem Namen, sonst stoßen „Repertoire“ und „Auswertung“ aneinander */
  @media (max-width: 374px) {
    .nav,
    .brand,
    .mehr {
      flex: 1 1 auto;
    }
  }
</style>
