<script lang="ts">
  import ProfilWahl from '../lib/ProfilWahl.svelte';
  import { fehlerText } from '../lib/netz';
  import { willkommen } from '../lib/modus.svelte';
  import * as TK from '../lib/tactics';
  import * as ES from '../lib/endgames';
  import * as KS from '../lib/komplettSicherung';
  import * as AB from '../lib/abgleich';
  import * as GD from '../lib/drive.svelte';
  import DriveWahl from '../lib/DriveWahl.svelte';
  import { aktivesProfil, profile } from '../lib/profile';
  import type { Stand } from '../lib/driveProfile';
  import { ask } from '../lib/dialog.svelte';
  import { lernstandZuruecksetzen } from '../lib/trainer';
  import { allesLoeschen } from '../lib/datenLoeschen';
  import { onMount, onDestroy } from 'svelte';
  import Help from '../lib/Help.svelte';
  import * as TB from '../lib/tasten.svelte';
  import { ton, TON_SAETZE } from '../lib/toene';
  import * as SS from '../lib/startseite';
  import Icon from '../lib/Icon.svelte';
  import { opt, saveOptionen, FIGUREN, SCHEMATA, type Optionen } from '../lib/options.svelte';
  import { kerne } from '../lib/engine';
  import { extraOrdner, chooseExtraOrdner, extraZugriff, sicherung, sichernAlle } from '../lib/files.svelte';
  import { t, i18n, setLang, setEnNotation, type Lang } from '../lib/i18n.svelte';
  import { lichess, login, logout } from '../lib/lichess.svelte';
  import { get, set, storageInfo, requestPersistence, type StorageInfo } from '../lib/db';
  import { theme, setTheme, type Theme } from '../lib/theme.svelte';
  import { folder, chooseFolder, regrant, ordnerGesperrt, forgetFolder, importieren, zipHerunterladen, inOrdnerVerschieben } from '../lib/files.svelte';
  import { trSettings, saveTrSettings } from '../lib/trainerSettings.svelte';
  import { loadData, saveData, mergeImport, type TrainerData } from '../lib/trainer';

  import { inst, installieren } from '../lib/installieren.svelte';
  import { STAERKEN, staerkeLesen, staerkeMerken } from '../lib/staerke';
  import { loadGames, saveGames, importOld } from '../lib/games';
  import { partienNachtragen } from '../lib/gamesRun.svelte';
  import { nach, nachrechnenSetzen } from '../lib/nachrechnen.svelte';


  let lichessName = $state('');
  let wochenStart = $state('montag');
  let gamesMsg = $state('');
  let gamesErr = $state('');

  async function importGames(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    gamesMsg = gamesErr = '';
    if (!f) return;
    try {
      const old = JSON.parse(await f.text());
      if (!old || typeof old.partien !== 'object') throw new Error('format');
      const d = await loadGames();
      const n = importOld(d, old);
      await saveGames(d);
      partienNachtragen(d);
      gamesMsg = t('set.importGamesDone', { n });
    } catch (e) {
      gamesErr = importFehler(e);
    }
  }

  /** falsche Datei oder Fehler beim Speichern? */
  const importFehler = (e: unknown) => (e instanceof SyntaxError || (e as Error)?.message === 'format' ? t('set.importBad') : t('set.importSpeichern', { e: fehlerText(e) }));

  let importMsg = $state('');
  let importErr = $state('');

  // Firefox: Repertoires im Browser-Speicher
  let ffMsg = $state('');
  async function ffImport(e: Event) {
    const inp = e.target as HTMLInputElement;
    const fs = [...(inp.files ?? [])];
    inp.value = '';
    if (!fs.length) return;
    try {
      const n = await importieren(fs);
      ffMsg = t('ff.importiert', { n });
    } catch (x) {
      ffMsg = fehlerText(x);
    }
  }

  // Alle eigenen Daten löschen (Leon 15.12.): zweimal nachfragen, Sicherung anbieten, dann neu laden
  let dlLaeuft = $state(false);
  async function datenLoeschen() {
    const r = await ask(t('dl.frage1'), t('dl.erstSichern'), t('dlg.cancel'), t('dl.weiter'), true);
    if (r === true) {
      await ksSichern();
      return;
    }
    if (r !== 2) return;
    if ((await ask(t('dl.frage2'), t('dl.ja'), t('dlg.cancel'), undefined, true)) !== true) return;
    dlLaeuft = true;
    allesLoeschen();
  }
  // Handy-Paket (lib/abgleich.ts, Leon 15.12.): Lernstände und Repertoires zwischen PC und Handy zusammenführen
  /** Ordner gesperrt? Dann erst nach der Erlaubnis fragen, sonst fehlten die Repertoires */
  async function gesperrt(): Promise<boolean> {
    if (ordnerGesperrt()) await regrant().catch(() => {});
    return ordnerGesperrt();
  }
  let hpMsg = $state('');
  let hpErr = $state('');
  let hpLaeuft = $state(false);
  async function hpErstellen() {
    hpMsg = hpErr = '';
    hpLaeuft = true;
    try {
      if (await gesperrt()) return void (hpErr = t('hp.gesperrt', { name: folder.name }));
      const p = await AB.paketBauen();
      const f = await AB.paketAlsDatei(p);
      const r = await AB.weitergeben(f);
      if (r === 'abgebrochen') return;
      await AB.paketAngekommen(p);
      hpMsg = t('hp.erstellt', { n: p.dateien.filter((d) => /\.pgn$/i.test(d.pfad)).length, mb: (f.size / 1e6).toFixed(1) });
    } catch (e) {
      hpErr = fehlerText(e);
    } finally {
      hpLaeuft = false;
    }
  }
  async function hpEinlesen(e: Event) {
    const inp = e.target as HTMLInputElement;
    const f = inp.files?.[0];
    inp.value = '';
    if (!f) return;
    hpMsg = hpErr = '';
    try {
      const p = await AB.paketLesen(f);
      const wann = new Date(p.zeit).toLocaleString(i18n.lang === 'en' ? 'en-GB' : 'de-DE');
      if ((await ask(t('hp.frage', { d: wann, g: p.geraet === 'Handy' ? t('hp.handy') : t('hp.pc') }), t('hp.ja'), t('dlg.cancel'))) !== true) return;
      if (await gesperrt()) return void (hpErr = t('hp.gesperrt', { name: folder.name }));
      hpLaeuft = true;
      const b = await AB.paketAnwenden(p);
      let text = t('hp.bericht', { k: b.karten, e: b.eintraege, n: b.dateienNeu, a: b.dateienAktualisiert });
      if (b.dateienGeloescht) text += ' ' + t('hp.geloescht', { n: b.dateienGeloescht });
      if (b.konflikte.length) text += '\n\n' + t('hp.konflikte', { liste: b.konflikte.join(', ') });
      await ask(text, t('hp.neuLaden'));
      location.reload();
    } catch (err) {
      hpErr = (err as Error).message === 'format' ? t('hp.falsch') : fehlerText(err);
    } finally {
      hpLaeuft = false;
    }
  }
  // Abgleich über Google Drive (lib/drive.svelte.ts)
  let gdStaende = $state<Stand[] | null>(null);
  async function gdAendern() {
    try {
      gdStaende = await GD.auswahl();
      if (!gdStaende) GD.anmelden();
    } catch (e) {
      GD.drive.fehler = (e as Error).message;
    }
  }
  async function gdJetzt() {
    if (!GD.angemeldet()) return GD.anmelden();
    const b = await GD.abgleichen();
    if (b === null && !GD.angemeldet()) return GD.anmelden();
    if (b && GD.drive.neuLaden) {
      let text = t('hp.bericht', { k: b.karten, e: b.eintraege, n: b.dateienNeu, a: b.dateienAktualisiert });
      if (b.dateienGeloescht) text += ' ' + t('hp.geloescht', { n: b.dateienGeloescht });
      if (b.konflikte.length) text += '\n\n' + t('hp.konflikte', { liste: b.konflikte.join(', ') });
      await ask(text, t('hp.neuLaden'));
      location.reload();
    }
  }
  async function gdTrennen() {
    const r = await ask(t('gd.trennenFrage') + (GD.drive.ordnerLink ? ' ' + t('gd.trennenOrdner') : ''), t('gd.trennenBehalten'), t('dlg.cancel'), t('gd.trennenLoeschen'));
    if (r === true) await GD.trennen(false);
    else if (r === 2) await GD.trennen(true);
  }
  // Komplett-Sicherung (lib/komplettSicherung.ts)
  let ksCache = $state(false);
  let ksMsg = $state('');
  let ksErr = $state('');
  let ksLaeuft = $state(false);
  let ksZuletzt = $state(KS.zuletztGesichert());
  async function ksSichern() {
    ksMsg = ksErr = '';
    ksLaeuft = true;
    try {
      await gesperrt();
      const r = await KS.sichern(ksCache);
      if (r) ksMsg = t(r.geteilt ? 'ks.geteilt' : 'ks.gesichert', { n: r.eintraege, mb: (r.bytes / 1e6).toFixed(1) });
      if (r?.ohne.length) ksErr = t('ks.ohne', { p: profile().filter((p) => r.ohne.includes(p.id)).map((p) => p.name || t('pf.standard')).join(', ') });
      ksZuletzt = KS.zuletztGesichert();
    } catch (e) {
      ksErr = fehlerText(e);
    } finally {
      ksLaeuft = false;
    }
  }
  async function ksLaden(e: Event) {
    const inp = e.target as HTMLInputElement;
    const f = inp.files?.[0];
    inp.value = '';
    if (!f) return;
    ksMsg = ksErr = '';
    try {
      const s = await KS.pruefen(f);
      const wann = new Date(s.zeit).toLocaleString(i18n.lang === 'en' ? 'en-GB' : 'de-DE');
      if ((await ask(t('ks.frage', { d: wann }), t('ks.ja'), t('ks.nein'), undefined, true)) !== true) return;
      ksLaeuft = true;
      if ((await KS.wiederherstellen(s)).zip) await ask(t('ks.zip'), 'OK');
      location.reload();
    } catch (err) {
      ksErr = err instanceof KS.NichtsGeaendert ? t('ks.unveraendert', { e: String(err.grund) }) : err instanceof SyntaxError || (err as Error).message === 'format' ? t('ks.falsch') : fehlerText(err);
    } finally {
      ksLaeuft = false;
    }
  }

  async function importTrainer(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    importMsg = importErr = '';
    if (!f) return;
    try {
      const old = JSON.parse(await f.text()) as TrainerData;
      if (!old || typeof old.karten !== 'object') throw new Error('format');
      const d = await loadData();
      const r = mergeImport(d, old);
      await saveData(d);
      importMsg = t('set.importDone', { added: r.added, updated: r.updated });
    } catch (e) {
      importErr = importFehler(e);
    }
  }

  // Endspiele aus dem alten Programm (repertoire_endgames.json)
  let esMsg = $state('');
  let esErr = $state('');
  async function importEndgames(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    esMsg = esErr = '';
    if (!f) return;
    try {
      const old = JSON.parse(await f.text());
      if (!old || typeof old.aufgaben !== 'object') throw new Error('format');
      let n = 0;
      await ES.endspieleAendern((d) => (n = ES.importOld(d, old)));
      esMsg = t('set.importEsDone', { n });
    } catch (e) {
      esErr = importFehler(e);
    }
  }

  // Taktik-Aufgaben aus dem alten Programm (repertoire_tactics.json)
  let tkMsg = $state('');
  let tkErr = $state('');
  async function importTactics(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    tkMsg = tkErr = '';
    if (!f) return;
    try {
      const old = JSON.parse(await f.text());
      if (!old || typeof old.aufgaben !== 'object') throw new Error('format');
      let n = 0;
      await TK.taktikAendern((d) => {
        n = TK.importOld(d, old);
        if (!d.zeit && old.zeit) d.zeit = old.zeit;
      });
      tkMsg = t('set.importTkDone', { n });
    } catch (e) {
      tkErr = importFehler(e);
    }
  }

  async function exportTrainer() {
    const d = await loadData();
    const day = new Date().toISOString().slice(0, 10);
    await AB.weitergeben(new File([JSON.stringify(d)], `repertoire_trainer ${day}.json`, { type: 'application/json' }));
  }

  let chesscom = $state('');
  let storage = $state<StorageInfo | null>(null);
  const multi = globalThis.crossOriginIsolated === true;

  onMount(async () => {
    storage = await storageInfo();
  });

  async function persist() {
    await requestPersistence();
    storage = await storageInfo();
  }

  const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${(n / 1e6).toFixed(1)} MB`);

  // ------------------------------------------------------------ Formular; Änderungen speichern sich selbst (Leon 25.12.), siehe unten
  let f = $state<Optionen>({ ...$state.snapshot(opt) });
  let autostart = $state(true);
  let startWochen = $state(12);
  let neuProTag = $state(trSettings.newPerDay < 0 ? 20 : trSettings.newPerDay);
  let neuOhneGrenze = $state(trSettings.newPerDay < 0);
  let trF = $state({ fehlerMin: trSettings.fehlerMin ?? 1, faktor: trSettings.faktor ?? 1, vorspielen: trSettings.vorspielen ?? 'normal' });
  // Leon 21.12.: was im Zahnrad des Trainers steht (Bewerten, 1-Klick, nur Hauptzüge, Kommentar, Eröffnungsname, automatisch weiter), gibt es hier nicht noch einmal
  async function lernstandWeg() {
    if (!(await ask(t('op.trResetFrage'), t('op.trResetJa'), undefined, undefined, true))) return;
    await lernstandZuruecksetzen();
    location.reload();
  }
  let sprache = $state<Lang | 'auto'>(i18n.auto ? 'auto' : i18n.lang);
  let design = $state<Theme>(theme.value);
  // Tastenkürzel: eigene Belegung (nur Abweichungen), Erfassen per Klick auf die Taste
  let fT = $state<Record<string, string>>({ ...TB.tasten.eigene });
  let erfasse = $state('');
  const tKonflikte = $derived(TB.konflikte(fT));
  const BEREICHE: TB.Bereich[] = ['global', 'start', 'brett', 'trainer', 'endspiel', 'merger'];
  function erfassen(e: KeyboardEvent) {
    if (!erfasse) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      erfasse = '';
      return;
    }
    const k = TB.kombi(e);
    if (!k) return;
    fT[erfasse] = k;
    erfasse = '';
  }
  const tName = (id: string) => (i18n.lang === 'en' ? TB.AKTIONEN.find((a) => a.id === id)?.en : TB.AKTIONEN.find((a) => a.id === id)?.de) ?? id;
  const hwKerne = navigator.hardwareConcurrency || 2;
  onMount(async () => {
    const [cc, li, auto, wochen, start] = await Promise.all([
      get<string>('chesscom-name'),
      get<string>('lichess-name'),
      get<boolean>('lc-autostart'),
      get<number>('start-wochen'),
      get<string>('wochen-start'),
    ]);
    chesscom = cc ?? '';
    lichessName = li ?? '';
    autostart = auto !== false;
    startWochen = wochenAlt = wochen || 12;
    if (start) wochenStart = start;
    if (!f.threads) f.threads = kerne();
    stand = staende();
  });

  // ------------------------------------------------------------ Speichern von selbst: Auswahl sofort, Getipptes nach kurzer Pause
  let wochenAlt = 12;
  /** Leeres Zahlenfeld (beim Tippen): der gespeicherte Wert bleibt */
  const zahl = (v: number | null | undefined, alt: number) => (typeof v === 'number' && Number.isFinite(v) ? v : alt);
  const optionen = (): Optionen => {
    const o = $state.snapshot(f) as Optionen;
    for (const k in o) {
      const key = k as keyof Optionen;
      if (typeof opt[key] === 'number') (o as unknown as Record<string, number>)[key] = zahl(o[key] as number, opt[key] as number);
    }
    // automatisch gewählte Kerne bleiben automatisch
    if (!opt.threads && o.threads === kerne()) o.threads = 0;
    return o;
  };
  const wochen = () => Math.max(4, Math.min(104, zahl(startWochen, wochenAlt)));
  const neuAlt = () => (trSettings.newPerDay < 0 ? 20 : trSettings.newPerDay);
  const trainer = () => ({ ...$state.snapshot(trF), newPerDay: neuOhneGrenze ? -1 : Math.max(0, zahl(neuProTag, neuAlt())) });
  /** Was gespeichert wird: Wert aus dem Formular und wie er abgelegt wird. Geschrieben wird nur, was sich geändert hat. */
  const FELDER: Record<string, [() => unknown, () => unknown]> = {
    tasten: [() => $state.snapshot(fT), () => TB.saveTasten($state.snapshot(fT))],
    optionen: [optionen, () => saveOptionen(optionen())],
    lichess: [() => lichessName.trim(), () => set('lichess-name', lichessName.trim())],
    chesscom: [() => chesscom.trim(), () => set('chesscom-name', chesscom.trim())],
    autostart: [() => autostart, () => set('lc-autostart', autostart)],
    wochenStart: [() => wochenStart, () => set('wochen-start', wochenStart)],
    startWochen: [wochen, () => set('start-wochen', (wochenAlt = wochen()))],
    trainer: [trainer, () => (Object.assign(trSettings, trainer()), saveTrSettings())],
    sprache: [() => sprache, () => setLang(sprache)],
    design: [() => design, () => setTheme(design)],
  };
  const staende = () => Object.fromEntries(Object.entries(FELDER).map(([k, [wert]]) => [k, JSON.stringify(wert())]));
  /** zuletzt gespeicherter Stand; null, solange die Werte noch geladen werden */
  let stand: Record<string, string> | null = null;
  let meldung = $state<'' | 'gut' | 'fehler'>('');
  let warten: ReturnType<typeof setTimeout> | undefined;
  let meldungWeg: ReturnType<typeof setTimeout> | undefined;

  async function speichern() {
    clearTimeout(warten);
    if (!stand) return;
    const alt = stand;
    const neu = staende();
    const geaendert = Object.keys(FELDER).filter((k) => neu[k] !== alt[k]);
    if (!geaendert.length) return;
    stand = neu;
    const erg = await Promise.allSettled(geaendert.map(async (k) => FELDER[k][1]()));
    // was nicht geklappt hat, kommt bei der nächsten Änderung noch einmal dran
    erg.forEach((e, i) => e.status === 'rejected' && stand && (stand[geaendert[i]] = ''));
    meldung = erg.some((e) => e.status === 'rejected') ? 'fehler' : 'gut';
    clearTimeout(meldungWeg);
    if (meldung === 'gut') meldungWeg = setTimeout(() => (meldung = ''), 2500);
  }
  /** Auswahl getroffen oder Feld verlassen: leere Zahlenfelder zeigen wieder den gespeicherten Wert */
  function geaendert() {
    if (!stand) return;
    Object.assign(f, optionen());
    if (!f.threads) f.threads = kerne();
    startWochen = wochen();
    neuProTag = Math.max(0, zahl(neuProTag, neuAlt()));
    speichern();
  }
  $effect(() => {
    staende();
    clearTimeout(warten);
    warten = setTimeout(speichern, 500);
  });
  onDestroy(speichern);

  async function tastenWeg() {
    if (Object.keys(fT).length && (await ask(t('op.tbAlleFrage'), t('op.tbAlleJa'), undefined, undefined, true))) fT = {};
  }

  let sichernLaeuft = $state(false);
  async function jetztSichern() {
    sichernLaeuft = true;
    await sichernAlle(f).catch(() => null);
    sichernLaeuft = false;
  }
  const sichText = $derived.by(() => {
    if (!sicherung.zeit) return t('op.sichNoch');
    const [n, w] = sicherung.stand.split('|').map(Number);
    const d = new Date(sicherung.zeit);
    const p = (x: number) => String(x).padStart(2, '0');
    const z = `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
    if (sicherung.fehler) return sicherung.fehler === 'zugriff' ? t('dm.sichZugriff') : t('dm.sichFehler', { l: sicherung.fehler });
    return t('op.sichStand', { z, n }) + (w ? t('op.sichWeg', { n: w }) : '');
  });
  // Leon 19.12.: Reihenfolge wie die Reiter links (Trainer, Repertoire, Auswertung, Analyse), dann der Rest
  const GRUPPEN: [string, string][] = [
    ['allg', 'op.g.allg'],
    ['tr', 'op.g.tr'],
    ['rb', 'op.g.rb'],
    ['lc', 'op.g.lc'],
    ['sf', 'op.g.sf'],
    ['dar', 'op.g.dar'],
    ['tasten', 'op.g.tasten'],
    ['sich', 'op.g.sich'],
    ['web', 'op.g.web'],
  ];
  // Seitenleiste mit den Überschriften wie bei En Croissant (Leon 15.12.): rechts steht nur die gewählte Gruppe
  let gruppe = $state(GRUPPEN.some(([id]) => id === localStorage.getItem('op-gruppe')) ? localStorage.getItem('op-gruppe')! : 'allg');
  function springe(id: string) {
    gruppe = id;
    localStorage.setItem('op-gruppe', id);
    document.querySelector('main')?.scrollTo({ top: 0 });
  }
  // die Suche (Strg+K) springt auch bei offenen Optionen in eine andere Gruppe
  $effect(() => {
    const f = () => springe(localStorage.getItem('op-gruppe') ?? 'allg');
    addEventListener('op-gruppe', f);
    return () => removeEventListener('op-gruppe', f);
  });
  // Startseite (Leon 28.12.): Spalten abwählen, Inhalte wählen, Reihenfolge
  const START_NAMEN = { trainer: 'nav.trainer', rep: 'nav.editor', games: 'nav.games', daten: 'op.stDaten' } as const;
  function startSchieben(s: SS.Spalte, um: -1 | 1) {
    f.start_folge = SS.verschieben(f, s, um);
    speichern();
  }
  const VORSCHAU = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
  /** Repertoires aus dem Browser-Speicher in einen echten Ordner (Einstieg ohne Ordner, Leon 13.12.) */
  async function verschieben() {
    try {
      const n = await inOrdnerVerschieben();
      ffMsg = t('ko.verschoben', { n, name: folder.name });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') ffMsg = fehlerText(e);
    }
  }
</script>

<svelte:window onkeydowncapture={erfassen} onpagehide={speichern} />
<svelte:document onvisibilitychange={speichern} />

{#snippet hinweis()}
  <span class={meldung === 'fehler' ? 'error' : 'muted'} role="status">{t(meldung === 'fehler' ? 'op.saveErr' : meldung ? 'op.saved' : 'op.selbst')}</span>
{/snippet}

<div class="einst" onchange={geaendert}>
  <nav class="seite" aria-label={t('nav.settings')}>
    <h1>{t('nav.settings')}</h1>
    {#each GRUPPEN as [id, k]}<button type="button" class:akt={gruppe === id} aria-current={gruppe === id ? 'page' : undefined} onclick={() => springe(id)}>{t(k as never)}</button>{/each}
    <div class="speichern">{@render hinweis()}</div>
  </nav>
  <div class="inhalt">

  <!-- Allgemein -->
  <section class="gruppe" id="g-allg" hidden={gruppe !== 'allg'}>
    <h2>{t('op.g.allg')}</h2>
    <div class="zeile">
      <span class="lab">{t('pf.titel')}</span>
      <span class="feld spalte"><ProfilWahl /><button type="button" onclick={() => (willkommen.offen = true)}>{t('wk.nochmal')}</button></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.lichessName')}<Help text={t('op.namenH')} /></span>
      <span class="feld"><input bind:value={lichessName} autocomplete="off" placeholder={lichess.username} /></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.ccName')}<Help text={t('op.ccNameH')} /></span>
      <span class="feld"><input bind:value={chesscom} autocomplete="off" /></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.token')}<Help text={t('op.tokenH')} /></span>
      <span class="feld">
        {#if lichess.username}
          <span>{t('set.loggedIn')} <strong>{lichess.username}</strong></span>
          <button type="button" onclick={logout}>{t('set.logout')}</button>
        {:else}
          <button type="button" onclick={login}>{t('set.login')}</button>
        {/if}
        {#if lichess.error}<span class="error">{lichess.error}</span>{/if}
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.haupt')}<Help text={t('op.hauptH')} /></span>
      <span class="feld">
        {#if !folder.picker}
          <span class="muted">{t('op.noOrdner')}</span>
        {:else}
          <input readonly value={extraOrdner.haupt} />
          <button type="button" onclick={() => chooseExtraOrdner('haupt')}>{t('op.browse')}</button>
          {#if extraOrdner.haupt}<button type="button" onclick={() => chooseExtraOrdner('haupt', true)} title={t('op.clear')}>×</button>{/if}
          {#if !extraOrdner.hauptZugriff}<button type="button" class="primary" onclick={extraZugriff}>{t('op.zugriff')}</button>{/if}
        {/if}
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.repOrdner')}<Help text={t('op.repOrdnerH')} /></span>
      <span class="feld">
        {#if !folder.picker}
          <span class="feld spalte">
            <span class="klein">{folder.intern ? t('ff.intern', { n: folder.files.length }) : t('ff.hinweis')}</span>
            <span class="reihe">
              <label class="button">{t('ff.dateien')}<input type="file" multiple accept=".pgn" hidden onchange={(e) => ffImport(e)} /></label>
              <label class="button">{t('ff.ordner')}<input type="file" webkitdirectory hidden onchange={(e) => ffImport(e)} /></label>
              {#if folder.intern && folder.files.length}<button type="button" onclick={() => zipHerunterladen()}>{t('ff.zip')}</button>{/if}
            </span>
            {#if ffMsg}<span>{ffMsg}</span>{/if}
          </span>
        {:else}
          <input readonly value={folder.name ? `${folder.name} · ${folder.files.length} PGN` : ''} />
          {#if folder.intern}
            <button type="button" class="primary" onclick={verschieben} title={t('ko.verschiebenT')}>{t('ko.verschieben')}</button>
            {#if folder.files.length}<button type="button" onclick={() => zipHerunterladen()}>{t('ff.zip')}</button>{/if}
          {:else}
            <button type="button" onclick={chooseFolder}>{t('op.browse')}</button>
          {/if}
          {#if folder.name}<button type="button" onclick={forgetFolder} title={t('op.clear')}>×</button>{/if}
          {#if folder.status === 'needs-permission'}<button type="button" class="primary" onclick={regrant}>{t('op.zugriff')}</button>{/if}
          {#if ffMsg}<span>{ffMsg}</span>{/if}
        {/if}
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.daten')}<Help text={t('op.datenH')} /></span>
      <span class="feld">
        {#if storage}
          <span>{t('op.datenText', { used: mb(storage.usage) })} · {storage.persisted ? t('set.persisted') : t('set.notPersisted')}</span>
          {#if !storage.persisted}<button type="button" onclick={persist}>{t('set.persist')}</button>{/if}
        {/if}
      </span>
    </div>
  </section>

  <!-- Stockfish -->
  <section class="gruppe" id="g-sf" hidden={gruppe !== 'sf'}>
    <h2>{t('op.g.sf')}</h2>
    <div class="zeile">
      <span class="lab">{t('op.sf')}<Help text={t('op.sfH')} /></span>
      <span class="feld muted">{multi ? t('op.sfMulti', { n: hwKerne }) : t('op.sfSingle')}</span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.threads')}<Help text={t('op.threadsH')} /></span>
      <span class="feld"><input class="zahl" type="number" min="1" max={hwKerne} bind:value={f.threads} disabled={!multi} /></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.cloud')}<Help text={t('op.cloudH')} /></span>
      <span class="feld"><label><input type="checkbox" bind:checked={f.sf_cloud} /> {t('op.ja')}</label></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.modus')}<Help text={t('op.modusH')} /></span>
      <span class="feld"
        ><select bind:value={f.rb_bewertung_modus}><option value="zeit">{t('op.zeit')}</option><option value="tiefe">{t('op.tiefe')}</option></select></span
      >
    </div>
    <div class="zeile">
      <span class="lab">{t('op.sek')}<Help text={t('op.sekH')} /></span>
      <span class="feld"><input class="zahl" type="number" min="0.1" step="0.1" bind:value={f.rb_bewertung_zeit} /></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.tief')}<Help text={t('op.tiefH')} /></span>
      <span class="feld"><input class="zahl" type="number" min="1" max="60" bind:value={f.rb_bewertung_tiefe} /></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.pfeile')}<Help text={t('op.pfeileH')} /></span>
      <span class="feld"><input class="zahl" type="number" min="0" max="5" bind:value={f.ed_pfeile} /></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.lcZeit')}<Help text={t('op.lcZeitH')} /></span>
      <span class="feld"><input class="zahl" type="number" min="0.1" step="0.1" bind:value={f.lc_analyse_zeit} /></span>
    </div>
  </section>

  <!-- Partien-Check -->
  <section class="gruppe" id="g-lc" hidden={gruppe !== 'lc'}>
    <h2>{t('op.g.lc')}</h2>
    <div class="zeile">
      <span class="lab">{t('op.lcTempo')}<Help text={t('op.lcTempoH')} /></span>
      <span class="feld"><input bind:value={f.lc_tempo} /></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.gewertet')}</span>
      <span class="feld"><label><input type="checkbox" bind:checked={f.lc_nur_gewertet} /> {t('op.ja')}</label></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.autostart')}<Help text={t('op.autostartH')} /></span>
      <span class="feld"><label><input type="checkbox" bind:checked={autostart} /> {t('op.ja')}</label></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.wochenStart')}<Help text={t('op.wochenStartH')} /></span>
      <span class="feld"
        ><select bind:value={wochenStart}><option value="montag">{t('lsv.monday')}</option><option value="sonntag">{t('lsv.sunday')}</option></select></span
      >
    </div>
    <div class="zeile">
      <span class="lab">{t('op.startWochen')}<Help text={t('op.startWochenH')} /></span>
      <span class="feld"><input class="zahl" type="number" min="4" max="104" bind:value={startWochen} /></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.lokal')}</span>
      <span class="feld"><label><input type="checkbox" bind:checked={f.lc_lokale_analyse} /> {t('op.ja')}</label></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.nach')}<Help text={t('op.nachH')} /></span>
      <span class="feld"><label><input type="checkbox" checked={nach.an} disabled={!f.lc_lokale_analyse} onchange={(e) => nachrechnenSetzen(e.currentTarget.checked)} /> {t('op.ja')}</label></span>
    </div>
  </section>

  <!-- Repertoire-Builder -->
  <!-- Trainer (Leon 19.12.) -->
  <section class="gruppe" id="g-tr" hidden={gruppe !== 'tr'}>
    <h2>{t('op.g.tr')}</h2>
    <div class="zeile">
      <span class="lab">{t('op.staerke')}<Help text={t('wk.staerke')} /></span>
      <span class="feld">
        <select value={String(staerkeLesen() ?? '')} onchange={(e) => staerkeMerken(+e.currentTarget.value || null, true)}>
          <option value="">{t('wk.stWeissNicht')}</option>
          {#each STAERKEN as [s, k] (s)}<option value={String(s)}>{t(k as never)}</option>{/each}
        </select>
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.neuProTag')}<Help text={t('op.neuProTagH')} /></span>
      <span class="feld">
        <input class="zahl" type="number" min="0" max="500" bind:value={neuProTag} disabled={neuOhneGrenze} />
        <label><input type="checkbox" bind:checked={neuOhneGrenze} /> {t('op.ohneGrenze')}</label>
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.fehlerWieder')}<Help text={t('op.fehlerWiederH')} /></span>
      <span class="feld">
        <select bind:value={trF.fehlerMin}>
          {#each [1, 5, 10, 30, 60, 240, 1440] as m}<option value={m}>{m < 60 ? t('op.min', { n: m }) : m < 1440 ? t('op.std', { n: m / 60 }) : t('op.morgen')}</option>{/each}
        </select>
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.trTempo')}<Help text={t('op.trTempoH')} /></span>
      <span class="feld">
        <select bind:value={trF.faktor}>
          <option value={0.5}>{t('op.trTempo05')}</option>
          <option value={0.75}>{t('op.trTempo075')}</option>
          <option value={1}>{t('op.trTempo1')}</option>
          <option value={1.5}>{t('op.trTempo15')}</option>
          <option value={2}>{t('op.trTempo2')}</option>
        </select>
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.vorspielen')}<Help text={t('op.vorspielenH')} /></span>
      <span class="feld">
        <select bind:value={trF.vorspielen}>
          <option value="aus">{t('op.vsAus')}</option>
          <option value="schnell">{t('op.vsSchnell')}</option>
          <option value="normal">{t('op.vsNormal')}</option>
          <option value="langsam">{t('op.vsLangsam')}</option>
        </select>
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.trReset')}<Help text={t('op.trResetH')} /></span>
      <span class="feld"><button type="button" class="warn" onclick={lernstandWeg}>{t('op.trResetK')}</button></span>
    </div>
  </section>

  <section class="gruppe" id="g-rb" hidden={gruppe !== 'rb'}>
    <h2>{t('op.g.rb')}</h2>
    <div class="zeile">
      <span class="lab">{t('op.rbTempo')}<Help text={t('op.rbTempoH')} /></span>
      <span class="feld"><input bind:value={f.rb_tempo} /></span>
    </div>
  </section>

  <!-- Darstellung -->
  <section class="gruppe" id="g-dar" hidden={gruppe !== 'dar'}>
    <h2>{t('op.g.dar')}</h2>
    <div class="zeile">
      <span class="lab">{t('op.sprache')}<Help text={t('op.spracheH')} /></span>
      <span class="feld"
        ><select bind:value={sprache}><option value="auto">{t('op.auto')}</option><option value="de">Deutsch</option><option value="en">English</option></select></span
      >
    </div>
    {#if sprache === 'de' || (sprache === 'auto' && i18n.lang === 'de')}
      <div class="zeile">
        <span class="lab">{t('op.notation')}<Help text={t('op.notationH')} /></span>
        <span class="feld"><label><input type="checkbox" checked={i18n.enNotation} onchange={(e) => setEnNotation(e.currentTarget.checked)} /> {t('op.ja')}</label></span>
      </div>
    {/if}
    <div class="zeile">
      <span class="lab">{t('op.design')}<Help text={t('op.designH')} /></span>
      <span class="feld"
        ><select bind:value={design}
          ><option value="system">{t('op.wieWin')}</option><option value="light">{t('op.hell')}</option><option value="dark">{t('op.dunkel')}</option></select
        ></span
      >
    </div>
    <div class="zeile">
      <span class="lab">{t('op.schema')}<Help text={t('op.schemaH')} /></span>
      <span class="feld akzente">
        {#each SCHEMATA as [k, hell, dunkel] (k)}
          <button
            type="button"
            class="schema"
            class:akt={(f.schema || 'standard') === k}
            style="--hb:{hell[0]};--ha:{hell[1]};--db:{dunkel[0]};--da:{dunkel[1]}"
            title={t(('op.sch.' + k) as never)}
            aria-label={t(('op.sch.' + k) as never)}
            onclick={() => ((f.schema = k), speichern())}
          ><span class="hell"><i></i></span><span class="dunkel"><i></i></span><em>{t(('op.sch.' + k) as never)}</em></button>
        {/each}
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.bereich')}<Help text={t('op.bereichH')} /></span>
      <span class="feld"><label><input type="checkbox" bind:checked={f.bereichsfarben} /> {t('op.ja')}</label></span>
    </div>
    <div class="zeile" id="op-startseite">
      <span class="lab">{t('op.start')}<Help text={t('op.startH')} /></span>
      <div class="feld spalte">
      <select class="st-ansicht" bind:value={f.start_ansicht} aria-label={t('op.stAnsicht')}>
        <option value="zeilen">{t('op.stZeilen')}</option>
        <option value="spalten">{t('op.stSpalten')}</option>
      </select>
      <ul class="st-liste">
        {#each SS.folge(f) as s, i (s)}
          {@const an = SS.spalteAn(f, s)}
          {@const name = t(START_NAMEN[s])}
          <li class="st-zeile">
            <label class="st-name"><input type="checkbox" checked={an} onchange={(e) => (f.start_aus = SS.spalteSetzen(f, s, e.currentTarget.checked))} /> {name}</label>
            <span class="st-pfeile">
              <button type="button" class="ik" disabled={!i} title={t('op.stVor')} aria-label={`${name}: ${t('op.stVor')}`} onclick={() => startSchieben(s, -1)}><Icon name="up" size={15} /></button>
              <button type="button" class="ik runter" disabled={i === 3} title={t('op.stNach')} aria-label={`${name}: ${t('op.stNach')}`} onclick={() => startSchieben(s, 1)}><Icon name="up" size={15} /></button>
            </span>
            <span class="st-inhalte">
              {#each SS.SPALTEN[s] as x (x)}
                <label><input type="checkbox" disabled={!an} checked={an && SS.inhaltAn(f, s, x)} onchange={(e) => (f.start_aus = SS.inhaltSetzen(f, s, x, e.currentTarget.checked))} /> {t(`op.st.${s}.${x}` as never)}</label>
              {/each}
              {#if s === 'games'}
                <label>{t('op.stPartien')} <select disabled={!an} bind:value={f.start_partien}>{#each SS.PARTIEN_WAHL as n (n)}<option value={n}>{n}</option>{/each}</select></label>
              {/if}
            </span>
          </li>
        {/each}
      </ul>
      </div>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.pferd')}<Help text={t('op.pferdH')} /></span>
      <span class="feld"><label><input type="checkbox" bind:checked={f.pferd} /> {t('op.ja')}</label></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.toene')}<Help text={t('op.toeneH')} /></span>
      <span class="feld">
        <select bind:value={f.ton_satz} onchange={() => ton('Move', f.ton_satz, f.ton_lautstaerke)}>
          {#each TON_SAETZE as s (s)}<option value={s}>{t(('op.ton.' + s) as never)}</option>{/each}
        </select>
        <input type="range" class="laut" min="0" max="100" step="5" bind:value={f.ton_lautstaerke} disabled={f.ton_satz === 'aus'} onchange={() => ton('Move', f.ton_satz, f.ton_lautstaerke)} title={t('op.tonLaut')} />
        <span class="muted">{f.ton_lautstaerke} %</span>
        <button type="button" class="ik" disabled={f.ton_satz === 'aus'} title={t('op.tonTest')} onclick={() => ton('Move', f.ton_satz, f.ton_lautstaerke)}>▶</button>
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.brett')}</span>
      <span class="feld"
        ><select bind:value={f.brett}>
          {#each ['braun', 'blau', 'gruen', 'grau', 'lila'] as b}<option value={b}>{t(('op.' + b) as never)}</option>{/each}
        </select></span
      >
    </div>
    <div class="zeile">
      <span class="lab">{t('op.balken')}<Help text={t('op.balkenH')} /></span>
      <span class="feld"><label><input type="checkbox" bind:checked={f.bewertungsbalken} /> {t('op.ja')}</label></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.hinweise')}<Help text={t('op.hinweiseH')} /></span>
      <span class="feld"><label><input type="checkbox" bind:checked={f.brett_hinweise} /> {t('op.ja')}</label></span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.ziehen')}<Help text={t('op.ziehenH')} /></span>
      <span class="feld">
        <select bind:value={f.brett_ziehen}>
          <option value="beides">{t('op.ziehenBeides')}</option>
          <option value="ziehen">{t('op.ziehenZiehen')}</option>
          <option value="klicken">{t('op.ziehenKlicken')}</option>
        </select>
      </span>
    </div>
    <div class="zeile">
      <span class="lab">
        {t('op.figuren')}<Help text={t('op.figurenH')} />
        <span class="fig-vorschau cg-wrap brett-{f.brett}">
          {#each ['black', 'white'] as farbe, r}
            {#each VORSCHAU as fig, c}
              <span class="feld-v" class:dunkel={(r + c) % 2 === 1}><piece class="{fig} {farbe}"></piece></span>
            {/each}
          {/each}
        </span>
      </span>
      <span class="feld"
        ><select bind:value={f.figuren}>
          {#each FIGUREN as [k, n]}<option value={k}>{n}</option>{/each}
        </select></span
      >
    </div>
    <div class="zeile">
      <span class="lab">{t('op.unsicher')}<Help text={t('op.unsicherH')} /></span>
      <span class="feld"
        ><select bind:value={f.unsicher}><option value="grau">{t('op.grauZeigen')}</option><option value="aus">{t('op.ausblenden')}</option></select></span
      >
    </div>
  </section>

  <!-- Tastenkürzel (Idee aus En Croissant) -->
  <section class="gruppe" id="g-tasten" hidden={gruppe !== 'tasten'}>
    <h2>{t('op.g.tasten')}<Help text={t('op.tastenH')} /></h2>
    {#each BEREICHE as b (b)}
      <div class="tb-kopf">{t(('op.tb.' + b) as never)}</div>
      {#each TB.AKTIONEN.filter((a) => a.b === b) as a (a.id)}
        {@const k = fT[a.id] ?? a.std}
        <div class="zeile tb-zeile">
          <span class="lab">{i18n.lang === 'en' ? a.en : a.de}</span>
          <span class="feld">
            <button type="button" class="tb-taste" class:erfasse={erfasse === a.id} class:geaendert={k !== a.std} onclick={() => (erfasse = erfasse === a.id ? '' : a.id)}
              >{erfasse === a.id ? t('op.tbDruecken') : TB.zeige(k, i18n.lang === 'en')}</button
            >
            {#if k !== a.std}<button type="button" class="ik" title={t('op.tbStd', { k: TB.zeige(a.std, i18n.lang === 'en') })} onclick={() => delete fT[a.id]}>↺</button>{/if}
            {#if tKonflikte.has(a.id)}<span class="error">{t('op.tbDoppelt', { a: tKonflikte.get(a.id)!.map(tName).join(', ') })}</span>{/if}
          </span>
        </div>
      {/each}
    {/each}
    <div class="zeile"><span class="lab"></span><span class="feld"><button type="button" onclick={tastenWeg}>{t('op.tbAlle')}</button></span></div>
  </section>

  <!-- Sicherungskopien -->
  <section class="gruppe" id="g-sich" hidden={gruppe !== 'sich'}>
    <h2>{t('op.g.sich')}</h2>
    <div class="zeile">
      <span class="lab">{t('op.sichOrdner')}<Help text={t('op.sichOrdnerH')} /></span>
      <span class="feld spalte">
        <span class="reihe">
          {#if !folder.picker}
            <span class="muted">{t('op.noOrdner')}</span>
          {:else}
            <input readonly value={extraOrdner.sich} />
            <button type="button" onclick={() => chooseExtraOrdner('sich')}>{t('op.browse')}</button>
            {#if extraOrdner.sich}<button type="button" onclick={() => chooseExtraOrdner('sich', true)} title={t('op.clear')}>×</button>{/if}
            {#if !extraOrdner.sichZugriff}<button type="button" class="primary" onclick={extraZugriff}>{t('op.zugriff')}</button>{/if}
          {/if}
        </span>
        <span class="klein" class:err={!!sicherung.fehler}>{sichText} · <button type="button" class="klein-btn" disabled={sichernLaeuft || folder.status !== 'ready'} onclick={jetztSichern}>{t('op.sichJetzt')}</button></span>
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('op.sichAktiv')}<Help text={t('op.sichAktivH')} /></span>
      <span class="feld"><label><input type="checkbox" bind:checked={f.sich_aktiv} /> {t('op.ja')}</label></span>
    </div>
  </section>

  <!-- nur Web-App: Daten aus dem alten Programm übernehmen, als App installieren -->
  <section class="gruppe" id="g-web" hidden={gruppe !== 'web'}>
    <h2>{t('op.g.web')}</h2>
    <div class="zeile" id="handy-paket">
      <span class="lab">{t('hp.titel')}<Help text={t('hp.hilfe')} /></span>
      <span class="feld spalte">
        <span class="reihe">
          <button type="button" class="primary" disabled={hpLaeuft} onclick={hpErstellen}>{t('hp.erstellen')}</button>
        </span>
        <span class="reihe"><span class="klein">{t('hp.einlesen')}</span> <input type="file" accept=".gz,.json,application/json,application/gzip" disabled={hpLaeuft} onchange={hpEinlesen} /></span>
        {#if hpMsg}<span>{hpMsg}</span>{/if}
        {#if hpErr}<span class="error">{hpErr}</span>{/if}
      </span>
    </div>
    {#if GD.driveMoeglich}
    <div class="zeile" id="google-drive">
      <span class="lab">{t('gd.titel')}<Help text={t('gd.hilfe')} /></span>
      <span class="feld spalte">
        {#if !GD.drive.an}
          <span class="reihe"><button type="button" class="primary" onclick={() => GD.anmelden()}>{t('gd.verbinden')}</button></span>
          <span class="klein">{t('gd.klein')}</span>
        {:else}
          <span class="reihe">
            <button type="button" class="primary" disabled={GD.drive.laeuft || GD.drive.aus} onclick={gdJetzt}>{GD.drive.laeuft ? t('gd.laeuft') : t('gd.jetzt')}</button>
            <label><input type="checkbox" checked={GD.drive.auto} onchange={(e) => GD.setAuto(e.currentTarget.checked)} /> {t('gd.auto')}</label>
            <button type="button" onclick={gdTrennen}>{t('gd.trennen')}</button>
          </span>
          <span class="klein">{GD.drive.zuletzt ? t('gd.zuletzt', { d: new Date(GD.drive.zuletzt).toLocaleString(i18n.lang === 'en' ? 'en-GB' : 'de-DE') }) : t('gd.nochNie')}{GD.angemeldet() ? '' : ' · ' + t('gd.abgelaufen')}</span>
          <span class="reihe klein">{t(GD.drive.aus ? 'gd.profilAus' : 'gd.profil', { p: aktivesProfil().name || t('pf.standard') })} <button type="button" class="link" onclick={gdAendern}>{t('gd.aendern')}</button></span>
          {#if gdStaende}<span class="klein">{t('gd.wahlOpt')}</span><DriveWahl staende={gdStaende} onfertig={() => (gdStaende = null)} />{/if}
          <span class="reihe">
            {#if GD.drive.ordner}
              {#if GD.drive.ordnerLink}<a href={GD.drive.ordnerLink} target="_blank" rel="noopener">{t('gd.ordnerOeffnen')}</a>{:else}<span>{t('gd.ordnerBald')}</span>{/if}
              <button type="button" onclick={() => GD.ordnerAusschalten()}>{t('gd.ordnerAus')}</button>
            {:else}<button type="button" disabled={GD.drive.aus} onclick={() => GD.ordnerEinschalten()}>{t('gd.ordnerAn')}</button>{/if}
            <Help text={t('gd.ordnerHilfe')} />
          </span>
          {#if GD.drive.ordnerFehler}<span class="error">{GD.drive.ordnerFehler === 'erlaubnis' ? t('gd.ordnerErlaubnis') : GD.drive.ordnerFehler}</span>{/if}
        {/if}
        {#if GD.drive.fehler}<span class="error">{GD.drive.fehler === 'abgelehnt' ? t('gd.abgelehnt') : GD.drive.fehler === 'beschaedigt' ? t('gd.beschaedigt') : GD.drive.fehler}</span>{/if}
        {#if GD.drive.fehler === 'beschaedigt'}<span class="reihe"><button type="button" disabled={GD.drive.laeuft} onclick={() => GD.neuHochladen()}>{t('gd.neuHochladen')}</button></span>{/if}
      </span>
    </div>
    {/if}
    <div class="zeile">
      <span class="lab">{t('ks.titel')}<Help text={t('ks.hilfe')} /></span>
      <span class="feld spalte">
        <span class="reihe">
          <button type="button" class="primary" disabled={ksLaeuft} onclick={ksSichern}>{t('ks.sichern')}</button>
          <label title={t('ks.cacheT')}><input type="checkbox" bind:checked={ksCache} /> {t('ks.cache')}</label>
        </span>
        <span class="klein">{t('ks.zuletzt', { d: ksZuletzt ? new Date(ksZuletzt).toLocaleString() : t('ks.nie') })}</span>
        <span class="reihe"><span class="klein">{t('ks.laden')}</span> <input type="file" accept=".gz,.json,application/json,application/gzip" disabled={ksLaeuft} onchange={ksLaden} /></span>
        {#if ksMsg}<span>{ksMsg}</span>{/if}
        {#if ksErr}<span class="error">{ksErr}</span>{/if}
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('dl.titel')}<Help text={t('dl.hilfe')} /></span>
      <span class="feld spalte">
        <span><button type="button" class="gefahr" disabled={dlLaeuft} onclick={datenLoeschen}>{dlLaeuft ? t('dl.laeuft') : t('dl.knopf')}</button></span>
        <span class="klein">{t('dl.klein')}</span>
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('set.import')}<Help text={t('set.importHint')} /></span>
      <span class="feld spalte">
        <input type="file" accept=".json,application/json" onchange={importTrainer} />
        {#if importMsg}<span>{importMsg}</span>{/if}
        {#if importErr}<span class="error">{importErr}</span>{/if}
        <span><button type="button" onclick={exportTrainer}>{t('set.exportTr')}</button></span>
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('set.importTk')}<Help text={t('set.importTkHint')} /></span>
      <span class="feld spalte">
        <input type="file" accept=".json,application/json" onchange={importTactics} />
        {#if tkMsg}<span>{tkMsg}</span>{/if}
        {#if tkErr}<span class="error">{tkErr}</span>{/if}
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('set.importEs')}<Help text={t('set.importEsHint')} /></span>
      <span class="feld spalte">
        <input type="file" accept=".json,application/json" onchange={importEndgames} />
        {#if esMsg}<span>{esMsg}</span>{/if}
        {#if esErr}<span class="error">{esErr}</span>{/if}
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('set.importGames')}<Help text={t('set.importGamesHint')} /></span>
      <span class="feld spalte">
        <input type="file" accept=".json,application/json" onchange={importGames} />
        {#if gamesMsg}<span>{gamesMsg}</span>{/if}
        {#if gamesErr}<span class="error">{gamesErr}</span>{/if}
      </span>
    </div>
    <div class="zeile">
      <span class="lab">{t('start.install')}</span>
      <span class="feld">
        {#if inst.laeuft}
          {t('start.installed')}
        {:else}
          <button type="button" onclick={installieren}>{t('start.install')}</button>
        {/if}
      </span>
    </div>
  </section>

  <div class="fuss">{@render hinweis()}</div>
  </div>
</div>

<style>
  .gefahr {
    color: #c0392b;
    border-color: #c0392b;
  }
  .einst {
    max-width: 1100px;
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    gap: 0 32px;
    align-items: start;
  }
  .seite {
    position: sticky;
    top: var(--tb-h);
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-right: 16px;
    border-right: 1px solid var(--line);
    min-height: calc(var(--vh) - 60px);
  }
  .seite h1 {
    font-size: 20px;
    margin: 4px 0 16px 8px;
  }
  .seite > button {
    text-align: left;
    border: none;
    background: none;
    padding: 7px 10px;
    border-radius: 6px;
    font-size: 14px;
    color: var(--muted);
    cursor: pointer;
  }
  .seite > button:hover {
    color: inherit;
    background: color-mix(in srgb, currentColor 6%, transparent);
  }
  .seite > button.akt {
    color: inherit;
    font-weight: 600;
    background: var(--accent-soft);
  }
  .speichern {
    margin-top: 16px;
    padding: 0 8px;
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .gruppe h2 {
    margin: 4px 0 8px;
    padding: 0 0 8px;
    font-size: 20px;
    border-bottom: 1px solid var(--line);
  }
  .zeile {
    display: grid;
    grid-template-columns: 280px 1fr;
    gap: 16px;
    padding: 8px 0;
    border-top: 1px solid color-mix(in srgb, var(--line) 60%, transparent);
    align-items: start;
  }
  .gruppe h2 + .zeile {
    border-top: 0;
  }
  .lab {
    font-weight: 600;
    font-size: 14px;
    padding-top: 4px;
  }
  .feld {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
    min-width: 0;
  }
  .feld.spalte {
    flex-direction: column;
    align-items: stretch;
  }
  .reihe {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .feld input:not([type='checkbox']):not([type='file']):not(.zahl),
  .reihe input {
    flex: 1;
    min-width: 0;
  }
  .zahl {
    width: 110px;
  }
  .feld select {
    min-width: 160px;
  }
  .klein {
    font-size: 12px;
    opacity: 0.75;
  }
  .klein-btn {
    font-size: 12px;
    padding: 2px 10px;
  }
  /* Speicher-Hinweis: am PC links unter den Gruppen, schmal unter den Optionen */
  .fuss {
    display: none;
    margin: 8px 0 32px;
  }
  .fig-vorschau {
    display: grid;
    grid-template-columns: repeat(6, 45px);
    margin-top: 16px;
    font-weight: 400;
  }
  .feld-v {
    width: 45px;
    height: 45px;
    background: #f0d9b5;
    position: relative;
  }
  .feld-v.dunkel {
    background: #b58863;
  }
  .brett-blau .feld-v { background: #dee3e6; }
  .brett-blau .feld-v.dunkel { background: #8ca2ad; }
  .brett-gruen .feld-v { background: #ffffdd; }
  .brett-gruen .feld-v.dunkel { background: #86a666; }
  .brett-grau .feld-v { background: #e3e3e3; }
  .brett-grau .feld-v.dunkel { background: #a6a6a6; }
  .brett-lila .feld-v { background: #ece6f2; }
  .brett-lila .feld-v.dunkel { background: #9f90b0; }
  .fig-vorschau :global(piece) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transform: none;
    background-size: cover;
  }
  @media (max-width: 900px) {
    .einst {
      grid-template-columns: minmax(0, 1fr);
    }
    .seite {
      position: static;
      flex-direction: row;
      overflow-x: auto;
      overflow-y: hidden;
      min-height: 0;
      border-right: none;
      border-bottom: 1px solid var(--line);
      padding: 0 0 8px;
      margin-bottom: 8px;
    }
    .seite h1 {
      display: none;
    }
    .seite > button {
      white-space: nowrap;
      flex: none;
    }
    .speichern {
      display: none;
    }
    .fuss {
      display: block;
    }
  }
  @media (max-width: 700px) {
    .zeile {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }
    .reihe {
      flex-wrap: wrap;
    }
    .feld input[type='file'] {
      max-width: 100%;
    }
  }
  .st-ansicht {
    align-self: flex-start;
    max-width: 100%;
  }
  .st-liste {
    list-style: none;
    margin: 0;
    padding: 0;
    max-width: 640px;
  }
  .st-zeile {
    display: grid;
    grid-template-columns: minmax(150px, auto) auto 1fr;
    gap: 4px 16px;
    align-items: start;
  }
  .st-name {
    font-weight: 600;
    width: 190px;
  }
  .st-pfeile {
    display: flex;
    gap: 4px;
  }
  .st-pfeile button {
    padding: 2px 6px;
    display: inline-flex;
  }
  .runter :global(svg) {
    transform: rotate(180deg);
  }
  .st-inhalte {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
  }
  .st-inhalte select {
    min-width: 0;
  }
  @media (max-width: 700px) {
    .st-zeile {
      grid-template-columns: 1fr auto;
    }
    .st-name {
      width: auto;
    }
    .st-inhalte {
      grid-column: 1 / -1;
      padding-left: 32px;
    }
  }
  .akzente {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .schema {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 78px;
    padding: 0;
    overflow: hidden;
    border-radius: 6px;
    border: 2px solid var(--line);
  }
  .schema.akt {
    border-color: var(--accent);
  }
  .schema .hell,
  .schema .dunkel {
    height: 26px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .schema .hell { background: var(--hb); }
  .schema .dunkel { background: var(--db); }
  .schema .hell i,
  .schema .dunkel i {
    width: 12px;
    height: 12px;
    border-radius: 50%;
  }
  .schema .hell i { background: var(--ha); }
  .schema .dunkel i { background: var(--da); }
  .schema em {
    grid-column: 1 / 3;
    font-style: normal;
    font-size: 11px;
    padding: 2px 0;
    background: var(--panel);
    color: var(--text);
  }
  .tb-kopf {
    font-weight: 600;
    padding: 8px 16px 2px;
    color: var(--muted);
    font-size: 13px;
  }
  .tb-zeile {
    padding-top: 4px !important;
    padding-bottom: 4px !important;
  }
  .tb-taste {
    min-width: 110px;
    font-family: Consolas, monospace;
    font-size: 12px;
  }
  .tb-taste.geaendert {
    border-color: var(--accent);
    color: var(--accent);
  }
  .tb-taste.erfasse {
    background: var(--accent-soft);
  }
  .laut {
    width: 160px;
    accent-color: var(--accent);
  }
</style>
