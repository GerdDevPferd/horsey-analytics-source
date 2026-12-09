<script lang="ts">
  import { onMount } from 'svelte';
  import { t, i18n, setLang, type Lang } from '../lib/i18n.svelte';
  import { lichess, login, logout } from '../lib/lichess.svelte';
  import { get, set, storageInfo, requestPersistence, type StorageInfo } from '../lib/db';
  import { theme, setTheme, type Theme } from '../lib/theme.svelte';
  import { folder, chooseFolder, regrant, forgetFolder } from '../lib/files.svelte';
  import { trSettings, saveTrSettings } from '../lib/trainerSettings.svelte';
  import { loadData, saveData, mergeImport, type TrainerData } from '../lib/trainer';

  import { loadGames, saveGames, importOld } from '../lib/games';

  // Als App installieren (Chromium bietet das über dieses Ereignis an)
  let installEvent = $state<(Event & { prompt: () => Promise<void> }) | null>(null);
  const standalone = matchMedia('(display-mode: standalone)').matches;
  onMount(() => {
    const h = (e: Event) => {
      e.preventDefault();
      installEvent = e as Event & { prompt: () => Promise<void> };
    };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  });
  async function install() {
    await installEvent?.prompt();
    installEvent = null;
  }

  let lichessName = $state('');
  let wochenStart = $state('montag');
  get<string>('wochen-start').then((v) => v && (wochenStart = v));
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
      gamesMsg = t('set.importGamesDone', { n });
    } catch {
      gamesErr = t('set.importBad');
    }
  }

  let importMsg = $state('');
  let importErr = $state('');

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
    } catch {
      importErr = t('set.importBad');
    }
  }

  async function exportTrainer() {
    const d = await loadData();
    const blob = new Blob([JSON.stringify(d)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const day = new Date().toISOString().slice(0, 10);
    a.download = `repertoire_trainer ${day}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  let chesscom = $state('');
  let savedNote = $state(false);
  let storage = $state<StorageInfo | null>(null);
  const multi = globalThis.crossOriginIsolated === true;
  const threads = multi ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1;

  onMount(async () => {
    chesscom = (await get<string>('chesscom-name')) ?? '';
    lichessName = (await get<string>('lichess-name')) ?? '';
    storage = await storageInfo();
  });

  async function saveChesscom() {
    await set('chesscom-name', chesscom.trim());
    savedNote = true;
    setTimeout(() => (savedNote = false), 1500);
  }

  async function persist() {
    await requestPersistence();
    storage = await storageInfo();
  }

  const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${(n / 1e6).toFixed(1)} MB`);
</script>

<div class="settings">
  <section class="panel">
    <h2>{t('set.lichess')}</h2>
    {#if lichess.username}
      <p>{t('set.loggedIn')} <strong>{lichess.username}</strong></p>
      <button onclick={logout}>{t('set.logout')}</button>
    {:else}
      <button class="primary" onclick={login}>{t('set.login')}</button>
      <p class="muted">{t('set.loginWhy')}</p>
    {/if}
    {#if lichess.error}<p class="error">{lichess.error}</p>{/if}
  </section>

  <section class="panel">
    <h2>{t('ed.folder')}</h2>
    {#if !folder.supported}
      <p>{t('ed.noSupport')}</p>
    {:else}
      {#if folder.name}<p><strong>{folder.name}</strong> · {folder.files.length} PGN</p>{/if}
      {#if folder.status === 'needs-permission'}<button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button>{/if}
      <button onclick={chooseFolder}>{folder.name ? t('ed.change') : t('ed.choose')}</button>
      {#if folder.name}<button onclick={forgetFolder}>×</button>{/if}
    {/if}
  </section>

  <section class="panel">
    <h2>{t('set.trainer')}</h2>
    <label>{t('set.newPerDay')} <input type="number" min="0" max="500" bind:value={trSettings.newPerDay} onchange={saveTrSettings} class="num" /></label>
    <h2 class="mt">{t('set.import')}</h2>
    <p class="muted">{t('set.importHint')}</p>
    <input type="file" accept=".json,application/json" onchange={importTrainer} />
    {#if importMsg}<p>{importMsg}</p>{/if}
    {#if importErr}<p class="error">{importErr}</p>{/if}
    <p><button onclick={exportTrainer}>{t('set.exportTr')}</button></p>
  </section>

  <section class="panel">
    <h2>{t('set.lichessName')}</h2>
    <form onsubmit={(e) => { e.preventDefault(); set('lichess-name', lichessName.trim()); }}>
      <input bind:value={lichessName} autocomplete="off" placeholder={lichess.username} />
      <button type="submit">{t('set.save')}</button>
    </form>
    <label class="mt" title={t('set.weekStartHint')}>
      {t('set.weekStart')}
      <select bind:value={wochenStart} onchange={() => set('wochen-start', wochenStart)}>
        <option value="montag">{t('lsv.monday')}</option>
        <option value="sonntag">{t('lsv.sunday')}</option>
      </select>
    </label>
    <h2 class="mt">{t('set.importGames')}</h2>
    <p class="muted">{t('set.importGamesHint')}</p>
    <input type="file" accept=".json,application/json" onchange={importGames} />
    {#if gamesMsg}<p>{gamesMsg}</p>{/if}
    {#if gamesErr}<p class="error">{gamesErr}</p>{/if}
  </section>

  <section class="panel">
    <h2>{t('set.chesscom')}</h2>
    <form onsubmit={(e) => { e.preventDefault(); saveChesscom(); }}>
      <input bind:value={chesscom} autocomplete="off" />
      <button type="submit">{t('set.save')}</button>
      {#if savedNote}<span class="muted">{t('set.saved')}</span>{/if}
    </form>
  </section>

  <section class="panel">
    <h2>{t('set.design')}</h2>
    <div class="seg">
      {#each [['system', t('set.system')], ['light', t('set.light')], ['dark', t('set.dark')]] as [v, label]}
        <button class:active={theme.value === v} onclick={() => setTheme(v as Theme)}>{label}</button>
      {/each}
    </div>
    <h2 class="mt">{t('set.lang')}</h2>
    <div class="seg">
      {#each [['auto', 'Auto'], ['de', 'Deutsch'], ['en', 'English']] as [v, label]}
        <button class:active={(v === 'auto' && i18n.auto) || (!i18n.auto && i18n.lang === v)} onclick={() => setLang(v as Lang | 'auto')}>{label}</button>
      {/each}
    </div>
  </section>

  <section class="panel">
    <h2>{t('set.engine')}</h2>
    <p>{multi ? t('set.engineMulti', { n: threads }) : t('set.engineSingle')}</p>
  </section>

  <section class="panel">
    <h2>{t('set.storage')}</h2>
    {#if storage}
      <p>{storage.persisted ? t('set.persisted') : t('set.notPersisted')}</p>
      {#if !storage.persisted}<button onclick={persist}>{t('set.persist')}</button>{/if}
      <p class="muted">{t('set.usage', { used: mb(storage.usage), quota: mb(storage.quota) })}</p>
    {/if}
    <p class="muted">
      {#if standalone}
        {t('start.installed')}
      {:else if installEvent}
        <button onclick={install}>{t('start.install')}</button>
      {:else}
        {t('start.installHint')}
      {/if}
    </p>
  </section>
</div>

<style>
  .settings {
    max-width: 640px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  h2 {
    font-size: 15px;
    margin: 0 0 10px;
  }
  .num {
    width: 80px;
    margin-left: 8px;
  }
  .mt {
    margin-top: 18px;
  }
  form {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 8px;
    overflow: hidden;
  }
  .seg button {
    border: none;
    border-radius: 0;
  }
  .seg button.active {
    background: var(--accent-soft);
    font-weight: 600;
  }
</style>
