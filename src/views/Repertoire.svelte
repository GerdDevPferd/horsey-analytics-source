<script lang="ts">
  // Reiter „Repertoire“: Editor und Stellungen (später Prüfen, Merger, Auswertung, Ableiten, Gegner).
  import { schritt } from '../lib/verlauf.svelte';
  import Editor from './Editor.svelte';
  import Positions from './Positions.svelte';
  import Check from './Check.svelte';
  import Merger from './Merger.svelte';
  import Derive from './Derive.svelte';
  import Opponent from './Opponent.svelte';
  import Stats from './Stats.svelte';
  import { t } from '../lib/i18n.svelte';
  import TabLeiste from '../lib/TabLeiste.svelte';
  import { hat, type Profil } from '../lib/modus.svelte';

  // Leon 13.12.: Nischen (Stellungen mit neu/selten/schwach/Fallen, Merger, Ableiten) gebündelt unter „Werkzeuge“
  const TABS = ['editor', 'check', 'stats', 'opponent', 'werkzeuge'] as const;
  type Tab = (typeof TABS)[number];
  const WERKZEUGE = ['positions', 'merger', 'derive'] as const;
  type Wz = (typeof WERKZEUGE)[number];
  const ADRESSEN: readonly string[] = [...TABS.filter((k) => k !== 'werkzeuge'), ...WERKZEUGE];
  const TAB_NAMEN: [string, () => string][] = TABS.map((k) => [k, () => t(('rep.' + k) as never)]);
  const kopfHash = () => location.hash.slice(1).split('/')[0];
  const fromHash = (): Tab => {
    const h = kopfHash();
    if ((WERKZEUGE as readonly string[]).includes(h)) return 'werkzeuge';
    return (TABS as readonly string[]).includes(h) ? (h as Tab) : 'editor';
  };
  let tab = $state<Tab>(fromHash());
  let wz = $state<Wz>(((h) => ((WERKZEUGE as readonly string[]).includes(h) ? (h as Wz) : ((sessionStorage.getItem('rep-wz') as Wz) || 'positions')))(kopfHash()));
  // Anwendungsprofile (Leon 14.12.): Editor immer; Prüfen, Auswertung, Werkzeuge für Eröffnungen; Gegner für Eröffnungen und Vorbereiten
  const PROFIL_VON: Partial<Record<Tab, Profil[]>> = { check: ['eroeffnungen'], stats: ['eroeffnungen'], werkzeuge: ['eroeffnungen'], opponent: ['eroeffnungen', 'vorbereiten'] };
  const erlaubt = $derived(TABS.filter((k) => !PROFIL_VON[k] || hat(...PROFIL_VON[k]!)));
  const tabNamen = $derived(TAB_NAMEN.filter(([k]) => erlaubt.includes(k as Tab)));
  $effect(() => {
    if (!erlaubt.includes(tab)) tab = 'editor';
  });
  function go(v: Tab) {
    tab = v;
    schritt(v === 'werkzeuge' ? `#${wz}` : `#${v}`);
  }
  function wzWahl(w: Wz) {
    wz = w;
    sessionStorage.setItem('rep-wz', w);
    schritt(`#${w}`);
  }
  function hashWechsel() {
    const h = kopfHash();
    if (!ADRESSEN.includes(h)) return; // Reiter bleibt im Speicher: nur auf eigene Adressen hören
    tab = fromHash();
    if ((WERKZEUGE as readonly string[]).includes(h)) {
      wz = h as Wz;
      sessionStorage.setItem('rep-wz', wz);
    }
  }
</script>

<svelte:window onhashchange={hashWechsel} />

<div class="tabs titelzeile" hidden={erlaubt.length < 2}>
  {#key erlaubt.join()}
  <TabLeiste tabs={tabNamen} aktiv={tab} onwahl={(k) => go(k as Tab)} speicher={hat('alles') ? 'rep-tabs2' : 'rep-tabs-' + erlaubt.join('-')} standard={hat('alles') ? ['editor', 'check', 'werkzeuge'] : erlaubt}>
    {#snippet knopf(k: string, label: string, aktiv: boolean, klick: () => void)}<button class:active={aktiv} onclick={klick} data-tab={k}>{label}</button>{/snippet}
  </TabLeiste>
  {/key}
  {#if tab === 'werkzeuge'}
    <span class="wz" role="tablist">
      {#each WERKZEUGE as w (w)}
        <button class:an={wz === w} onclick={() => wzWahl(w)} data-wz={w}>{t(('rep.' + w) as never)}</button>
      {/each}
    </span>
  {/if}
</div>
{#if tab === 'editor'}
  <Editor />
{:else if tab === 'check'}
  <Check />
{:else if tab === 'stats'}
  <Stats />
{:else if tab === 'opponent'}
  <Opponent />
{:else if wz === 'positions'}
  <Positions />
{:else if wz === 'merger'}
  <Merger />
{:else}
  <Derive />
{/if}

<style>
  .tabs { display: flex; gap: 4px; margin: -8px 0 10px; }
  .tabs[hidden] { display: none; }
  .tabs { align-items: center; }
  .wz { display: inline-flex; margin-left: 10px; border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
  .wz button { border: none; border-radius: 0; background: none; padding: 3px 11px; font-size: 13px; color: var(--muted); }
  .wz button + button { border-left: 1px solid var(--line); }
  .wz button.an { background: var(--accent); color: var(--accent-text, #fff); }
  .tabs button { border: none; background: none; padding: 6px 12px; border-radius: 6px; color: var(--muted); }
  .tabs button.active { background: var(--panel); color: var(--text); border: 1px solid var(--line); }
</style>
