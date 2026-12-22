<script lang="ts">
  // Startseite › Profil ▾ (Leons Liste 26): Profile anlegen, wechseln, umbenennen, löschen
  import Menu from './Menu.svelte';
  import * as PF from './profile';
  import { BEISPIEL_ID, beispielEntfernen } from './beispiel';
  import { ordnerUebernehmen } from './db';
  import * as GD from './drive.svelte';
  import { ask, promptText, message } from './dialog.svelte';
  import { t } from './i18n.svelte';

  let { onumbenannt, stand = 0, schlicht = false, anzeige = '' }: { onumbenannt?: (id: string, name: string) => void; stand?: number; schlicht?: boolean; anzeige?: string } = $props();
  let open = $state(false);
  let neu_ = $state(0);
  // neu lesen, wenn die Startseite den Namen gesetzt hat (stand) oder hier etwas geändert wurde
  const liste = $derived.by(() => (void stand, void neu_, PF.profile()));
  const aktiv = $derived.by(() => (void stand, void neu_, PF.aktivesProfil()));
  const nameVon = (p: PF.Profil) => p.name || t('pf.standard');

  async function neu() {
    open = false;
    const name = await promptText(t('pf.neuName'));
    if (!name?.trim()) return;
    const teilen = await ask(t('pf.ordnerFrage', { p: nameVon(aktiv) }), t('pf.ordnerEigen'), undefined, t('pf.ordnerTeilen', { p: nameVon(aktiv) }));
    if (teilen === false) return;
    const p = PF.profilAnlegen(name as string);
    if (teilen === 2) await ordnerUebernehmen(aktiv.id, p.id);
    PF.profilWechseln(p.id);
  }
  async function umbenennen(p: PF.Profil) {
    open = false;
    const name = await promptText(t('pf.umbenennen'), p.name);
    if (!name?.trim()) return;
    PF.profilUmbenennen(p.id, name as string);
    neu_++;
    onumbenannt?.(p.id, (name as string).trim());
  }
  async function loeschen(p: PF.Profil) {
    open = false;
    if (p.id === BEISPIEL_ID) return beispielEntfernen();
    if (p.id === PF.STANDARD_ID) return message(t('pf.standardBleibt'));
    const frage = t('pf.loeschenFrage', { p: nameVon(p) });
    const r = GD.hatStand(p.id) ? await ask(frage + ' ' + t('pf.driveFrage'), t('pf.loeschen'), undefined, t('pf.loeschenDrive'), true) : await ask(frage, t('pf.loeschen'), undefined, undefined, true);
    if (!r) return;
    try {
      await GD.profilVergessen(p.id, r === 2);
    } catch {
      return message(t('pf.driveFehler'));
    }
    const warAktiv = p.id === aktiv.id;
    await PF.profilLoeschen(p.id);
    if (warAktiv) PF.profilWechseln(PF.STANDARD_ID);
    neu_++;
  }
  async function ordnerVon(p: PF.Profil) {
    open = false;
    if (!(await ask(t('pf.ordnerVonFrage', { p: nameVon(p) }), t('pf.ordnerTeilen', { p: nameVon(p) })))) return;
    await ordnerUebernehmen(p.id, aktiv.id);
    location.reload();
  }
</script>

<Menu label={schlicht ? anzeige || nameVon(aktiv) : t('pf.label', { p: nameVon(aktiv) })} title={t('pf.labelT')} bind:open>
  <ul class="pf">
    {#each liste as p (p.id)}
      <li class:akt={p.id === aktiv.id}>
        <button class="name" onclick={() => p.id !== aktiv.id && PF.profilWechseln(p.id)} title={p.id === aktiv.id ? '' : t('pf.wechselnT')}>{p.id === aktiv.id ? '● ' : '○ '}{nameVon(p)}</button>
        <button class="ik" title={t('pf.umbenennen')} onclick={() => umbenennen(p)}>✎</button>
        {#if p.id !== aktiv.id}<button class="ik" title={t('pf.ordnerVonT', { p: nameVon(p) })} onclick={() => ordnerVon(p)}>📁</button>{/if}
        {#if p.id !== PF.STANDARD_ID}<button class="ik" title={t('pf.loeschen')} onclick={() => loeschen(p)}>🗑</button>{/if}
      </li>
    {/each}
  </ul>
  <div><button onclick={neu}>+ {t('pf.neu')}</button></div>
  <p class="small muted">{t('pf.hinweis')}</p>
</Menu>

<style>
  .pf {
    list-style: none;
    padding: 0;
    margin: 0 0 6px;
    min-width: 240px;
  }
  .pf li {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .name {
    flex: 1;
    text-align: left;
    background: none;
    border: 0;
    padding: 3px 4px;
    font: inherit;
    font-size: 14px;
    color: inherit;
    cursor: pointer;
  }
  .akt .name {
    font-weight: 700;
    cursor: default;
  }
  .ik {
    font-size: 12px;
    padding: 1px 5px;
  }
  .small {
    font-size: 12px;
    font-weight: normal;
    max-width: 300px;
    margin: 8px 0 0;
  }
</style>
