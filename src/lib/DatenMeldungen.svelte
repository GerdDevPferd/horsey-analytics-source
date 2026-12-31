<script lang="ts">
  // Was sonst still scheitern würde (Prüfung vom 30.12.): Speicher voll oder gesperrt, unlesbare Repertoire-Dateien,
  // gescheiterte Sicherungskopien, und auf der Startseite die Erinnerung an die Komplett-Sicherung (Leon 13.12.).
  import { t, i18n } from './i18n.svelte';
  import { fehlerText } from './netz';
  import { speicher } from './speicher.svelte';
  import { cachesLeeren } from './db';
  import { extraZugriff, folder, regrant, sicherung, sichernAlle } from './files.svelte';
  import { opt } from './options.svelte';
  import { drive, abgleichen, jetztAbgleichen, neuHochladen } from './drive.svelte';
  import { engineFehler } from './engineFehler.svelte';
  import { istBeispiel } from './beispiel';
  import { willkommen } from './modus.svelte';
  import * as KS from './komplettSicherung';

  let { start }: { start: boolean } = $props();

  // ---- Speicher
  let geleert = $state(-1);
  let leert = $state(false);
  async function platz() {
    leert = true;
    try {
      geleert = await cachesLeeren();
    } catch {
      geleert = 0; // die Meldung darüber bleibt stehen
    } finally {
      leert = false;
    }
  }
  const dbZu = () => ((speicher.fehler = null), (geleert = -1));
  $effect(() => {
    if (!speicher.fehler) geleert = -1;
  });

  // ---- Drive-Abgleich scheitert seit mehr als einem Tag: der Grund stand sonst nur in den Optionen
  let driveWeg = $state(false);
  const driveSteht = $derived(
    start && !driveWeg && drive.an && drive.auto && !drive.aus && drive.fehler && drive.fehler !== 'beschaedigt' && drive.fehler !== 'abgelehnt' && drive.zuletzt && Date.now() - drive.zuletzt > 86400000
      ? new Date(drive.zuletzt).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE')
      : '',
  );

  // ---- unlesbare Repertoires: bis zum nächsten Laden ausblendbar
  let gesehen = $state('');
  const unlesbar = $derived(folder.unlesbar.join(', '));

  // ---- Ordner nach dem Neustart noch gesperrt; ist er offen, gleich die Repertoires abgleichen
  let warZu = false;
  $effect(() => {
    if (folder.status === 'needs-permission') warZu = true;
    else if (warZu && folder.status === 'ready') {
      warZu = false;
      if (drive.an && drive.auto && !drive.aus) void abgleichen();
    }
  });

  // ---- Sicherungskopien: weggeklickt ist drei Tage Ruhe
  const RUHE = 'sich-fehler-ruhe';
  const zahl = () => {
    try {
      return +(localStorage.getItem(RUHE) ?? 0) || 0;
    } catch {
      return 0;
    }
  };
  let ruhe = $state(zahl());
  const sichZu = () => {
    ruhe = Date.now() + 3 * 86400000;
    try {
      localStorage.setItem(RUHE, String(ruhe));
    } catch { /* gilt dann nur bis zum Schließen */ }
  };
  const sichFehler = $derived(sicherung.fehler && sicherung.zeit > ruhe && opt.sich_aktiv ? sicherung.fehler : '');
  async function zugriff() {
    await extraZugriff();
    await sichernAlle(opt);
  }

  // ---- Komplett-Sicherung: nur beim Öffnen der Startseite; der Drive-Abgleich ist schon eine zweite Kopie
  let erinnern = $state(false);
  let sichert = $state(false);
  let ksFehler = $state('');
  $effect(() => {
    erinnern = start && !istBeispiel && !willkommen.offen && !(drive.an && drive.auto && !drive.aus) && KS.erinnerungFaellig();
  });
  async function ksJetzt() {
    sichert = true;
    ksFehler = '';
    try {
      if (await KS.sichern(false)) erinnern = false;
    } catch (e) {
      ksFehler = fehlerText(e);
    } finally {
      sichert = false;
    }
  }
  const letzte = $derived.by(() => {
    void erinnern;
    const z = KS.zuletztGesichert();
    return z ? t('ks.erinnAlt', { d: new Date(z).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE') }) : t('ks.erinnNie');
  });
</script>

{#if speicher.fehler}
  {@const f = speicher.fehler}
  <div class="dm panel warn" role="alert">
    <span>
      <b>{t(f.art === 'lesen' ? 'dm.lesen' : 'dm.schreiben')}</b><br />
      {#if geleert >= 0}{t(geleert ? 'dm.geleert' : 'dm.nichtsZuLeeren')}
      {:else if f.voll}{t('dm.voll')}
      {:else}{t('dm.neuLaden')} <small class="muted">({f.text})</small>{/if}
    </span>
    {#if f.voll && geleert < 0}<button class="primary" disabled={leert} onclick={platz} title={t('dm.platzT')}>{t('dm.platz')}</button>{/if}
    <button onclick={dbZu} aria-label={t('dm.zu')} title={t('dm.zu')}>✕</button>
  </div>
{/if}
{#if start && folder.status === 'needs-permission'}
  <div class="dm panel warn" role="status">
    <span>{t('dm.gesperrt', { name: folder.name })}</span>
    <button class="primary" onclick={() => regrant()}>{t('op.zugriff')}</button>
  </div>
{/if}
{#if drive.fehler === 'beschaedigt'}
  <div class="dm panel warn" role="alert">
    <span>{t('gd.beschaedigt')}</span>
    <button class="primary" disabled={drive.laeuft} onclick={() => neuHochladen()}>{t('gd.neuHochladen')}</button>
    <button onclick={() => (drive.fehler = '')} aria-label={t('dm.zu')} title={t('dm.zu')}>✕</button>
  </div>
{/if}
{#if engineFehler.text}
  <div class="dm panel warn" role="alert">
    <span>{engineFehler.text}</span>
    <button onclick={() => (engineFehler.text = '')} aria-label={t('dm.zu')} title={t('dm.zu')}>✕</button>
  </div>
{/if}
{#if driveSteht}
  <div class="dm panel warn" role="alert">
    <span>{t('dm.driveSteht', { d: driveSteht })}<br /><small class="muted">{drive.fehler}</small></span>
    <button class="primary" disabled={drive.laeuft} onclick={() => void jetztAbgleichen().catch(() => {})}>{t('gd.jetzt')}</button>
    <button onclick={() => (driveWeg = true)} aria-label={t('dm.zu')} title={t('dm.zu')}>✕</button>
  </div>
{/if}
{#if unlesbar && unlesbar !== gesehen}
  <div class="dm panel warn" role="status">
    <span>{t('dm.unlesbar', { l: unlesbar })}</span>
    <button onclick={() => (gesehen = unlesbar)} aria-label={t('dm.zu')} title={t('dm.zu')}>✕</button>
  </div>
{/if}
{#if sichFehler}
  <div class="dm panel warn" role="status">
    <span>{sichFehler === 'zugriff' ? t('dm.sichZugriff') : t('dm.sichFehler', { l: sichFehler })}</span>
    {#if sichFehler === 'zugriff'}<button class="primary" onclick={zugriff}>{t('op.zugriff')}</button>{/if}
    <button onclick={sichZu} aria-label={t('dm.zu')} title={t('dm.zu')}>✕</button>
  </div>
{/if}
{#if erinnern}
  <div class="dm panel" role="status">
    <span>{letzte}{#if ksFehler}<br /><small class="err">{ksFehler}</small>{/if}</span>
    <button class="primary" disabled={sichert} onclick={ksJetzt}>{t('ks.erinnJetzt')}</button>
    <button onclick={() => (KS.spaeter(), (erinnern = false))}>{t('ks.erinnSpaeter')}</button>
  </div>
{/if}

<style>
  .dm {
    max-width: 560px;
    display: flex;
    align-items: center;
    gap: 16px;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.22);
  }
  .dm > button {
    flex: none;
  }
  .dm > span {
    overflow-wrap: anywhere;
  }
  .warn {
    border-left: 4px solid #c62828;
  }
  .err {
    color: #c62828;
  }
  @media (max-width: 700px) {
    .dm {
      align-self: stretch;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    .dm > span {
      flex: 1 1 100%;
    }
  }
</style>
