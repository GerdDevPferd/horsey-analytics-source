<script lang="ts">
  // Reiter „Repertoire“: Editor und Stellungen (später Prüfen, Merger, Auswertung, Ableiten, Gegner).
  import { adresse } from '../lib/adressen';
  import { schritt } from '../lib/verlauf.svelte';
  import Editor from './Editor.svelte';
  import Positions from './Positions.svelte';
  import Merger from './Merger.svelte';
  import Derive from './Derive.svelte';
  import Opponent from './Opponent.svelte';
  import StellungsSuche from './StellungsSuche.svelte';
  import Generator from './Generator.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { t } from '../lib/i18n.svelte';
  import TabLeiste from '../lib/TabLeiste.svelte';
  import { hat, type Profil } from '../lib/modus.svelte';

  // Leon 13.12.: Nischen (Stellungen mit neu/selten/schwach/Fallen, Merger, Ableiten) gebündelt unter „Werkzeuge“
  // Leon 15.12.: Reihenfolge Editor, Werkzeuge, Gegner; Prüfen und Statistik stehen jetzt in der Auswertung
  const TABS = ['editor', 'werkzeuge', 'opponent'] as const;
  type Tab = (typeof TABS)[number];
  const WERKZEUGE = ['positions', 'generator', 'suche', 'merger', 'derive'] as const;
  type Wz = (typeof WERKZEUGE)[number];
  const ADRESSEN: readonly string[] = [...TABS.filter((k) => k !== 'werkzeuge'), ...WERKZEUGE];
  const TAB_NAMEN: [string, () => string][] = TABS.map((k) => [k, () => t(('rep.' + k) as never)]);
  const kopfHash = () => adresse().slice(1).split('/')[0];
  const fromHash = (): Tab => {
    const h = kopfHash();
    if ((WERKZEUGE as readonly string[]).includes(h)) return 'werkzeuge';
    return (TABS as readonly string[]).includes(h) ? (h as Tab) : 'editor';
  };
  let tab = $state<Tab>(fromHash());
  let wz = $state<Wz>(((h) => ((WERKZEUGE as readonly string[]).includes(h) ? (h as Wz) : ((sessionStorage.getItem('rep-wz') as Wz) || 'positions')))(kopfHash()));
  // Anwendungsprofile (Leon 14.12.): Editor immer; Prüfen, Auswertung, Werkzeuge für Eröffnungen; Gegner für Eröffnungen und Vorbereiten
  const PROFIL_VON: Partial<Record<Tab, Profil[]>> = { werkzeuge: ['eroeffnungen'], opponent: ['eroeffnungen', 'vorbereiten'] };
  const erlaubt = $derived(TABS.filter((k) => !PROFIL_VON[k] || hat(...PROFIL_VON[k]!)));
  const tabNamen = $derived(TAB_NAMEN.filter(([k]) => erlaubt.includes(k as Tab)));
  $effect(() => {
    if (!erlaubt.includes(tab)) tab = 'editor';
  });
  // Leon 22.12.: Reiter aus anderen Profilen unten im Menü ⋯
  const weitere = $derived(TAB_NAMEN.filter(([k]) => !erlaubt.includes(k as Tab)).map(([k, label]) => ({ k, label, profil: PROFIL_VON[k as Tab]![0] })));
  const schmal = new MediaQuery('max-width: 700px');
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

<div class="tabs titelzeile reiterleiste" >
  {#key erlaubt.join()}
  <TabLeiste tabs={tabNamen} aktiv={tab} onwahl={(k) => go(k as Tab)} speicher={hat('alles') ? 'rep-tabs3' : 'rep-tabs3-' + erlaubt.join('-')} weitere={weitere}>
    {#snippet knopf(k: string, label: string, aktiv: boolean, klick: () => void)}<button class:active={aktiv} onclick={klick} data-tab={k}>{label}</button>{/snippet}
  </TabLeiste>
  {/key}
  {#if !schmal.current}{@render wzTabs()}{/if}
</div>
{#if schmal.current}{@render wzTabs()}{/if}
{#snippet wzTabs()}
  {#if tab === 'werkzeuge'}
    <span class="wz" role="tablist">
      {#each WERKZEUGE as w (w)}
        <button class:an={wz === w} onclick={() => wzWahl(w)} data-wz={w}>{t(('rep.' + w) as never)}</button>
      {/each}
    </span>
  {/if}
{/snippet}
{#if tab === 'editor'}
  <Editor />
{:else if tab === 'opponent'}
  <Opponent />
{:else if wz === 'positions'}
  <Positions />
{:else if wz === 'generator'}
  <Generator />
{:else if wz === 'suche'}
  <StellungsSuche />
{:else if wz === 'merger'}
  <Merger />
{:else}
  <Derive />
{/if}

<style>
  .tabs { margin: -8px 0 14px; }
  .wz { display: inline-flex; margin: 0 0 6px 10px; align-self: center; border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
  .wz button { border: none; border-radius: 0; background: none; padding: 3px 11px; font-size: 13px; color: var(--muted); }
  .wz button + button { border-left: 1px solid var(--line); }
  @media (max-width: 700px) { .wz { display: flex; flex-wrap: wrap; margin: -6px 0 10px; border: none; border-radius: 0; gap: 4px; } .wz button, .wz button + button { border: 1px solid var(--line); border-radius: 14px; padding: 5px 11px; } }
  .wz button.an { background: var(--accent); color: var(--accent-text, #fff); }
</style>
