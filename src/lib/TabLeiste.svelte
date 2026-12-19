<script lang="ts">
  import { istAktiv } from './ansicht.svelte';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  // Reiterleiste mit „Mehr ▾“ (Leons Liste 31): oft genutzte Reiter stehen direkt da, seltene im Menü.
  // Welche Reiter direkt stehen, legt man im Menü mit dem Häkchen fest (localStorage <speicher>).
  import type { Snippet } from 'svelte';
  import { t } from './i18n.svelte';
  import * as TB from './tasten.svelte';
  import { hat } from './modus.svelte';

  interface Props {
    tabs: [string, () => string][];
    aktiv: string;
    onwahl: (k: string) => void;
    /** localStorage-Schlüssel für die direkt sichtbaren Reiter */
    speicher: string;
    /** standardmäßig direkt sichtbar */
    standard: string[];
    /** Knopf im Stil der jeweiligen Ansicht */
    knopf: Snippet<[string, string, boolean, () => void]>;
  }
  let { tabs, aktiv, onwahl, speicher, standard, knopf }: Props = $props();

  const lesen = (): string[] => {
    try {
      const v = JSON.parse(localStorage.getItem(speicher) ?? 'null');
      if (Array.isArray(v)) return v;
    } catch { /* Standard */ }
    return standard;
  };
  let sichtbar = $state<string[]>(lesen());
  const direkt = $derived(tabs.filter(([k]) => sichtbar.includes(k)));
  const mehr = $derived(tabs.filter(([k]) => !sichtbar.includes(k)));
  const aktivImMehr = $derived(mehr.find(([k]) => k === aktiv));
  let offen = $state(false);
  let el = $state<HTMLElement>();

  function umschalten(k: string, an: boolean) {
    const neu = an ? [...sichtbar, k] : sichtbar.filter((x) => x !== k);
    if (!neu.length) return;
    sichtbar = tabs.map(([x]) => x).filter((x) => neu.includes(x));
    localStorage.setItem(speicher, JSON.stringify(sichtbar));
  }
  // Alt+Bild↓/↑: durch alle Unterreiter blättern, auch die unter „Mehr“ (Leon 13.12.)
  function taste(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    const a = TB.welche(e, ['reiterVor', 'reiterZurueck']);
    if (!a) return;
    e.preventDefault();
    const i = tabs.findIndex(([k]) => k === aktiv);
    const n = tabs.length;
    onwahl(tabs[(i + (a === 'reiterVor' ? 1 : -1) + n) % n][0]);
  }
  // Leon 19.12.: zweiter Klick auf den Reiter links (oder nochmal sein Tastenkürzel) springt zum ersten Tab
  $effect(() => {
    const f = () => {
      if (ansichtAktiv() && tabs.length) onwahl((direkt[0] ?? tabs[0])[0]);
    };
    addEventListener('erster-reiter', f);
    return () => removeEventListener('erster-reiter', f);
  });
  function aussen(e: PointerEvent) {
    if (offen && el && !el.contains(e.target as Node)) offen = false;
  }
</script>

<svelte:document onpointerdown={aussen} onkeydown={(e) => { if (offen && e.key === 'Escape') offen = false; else taste(e); }} />

{#each direkt as [k, label] (k)}{@render knopf(k, label(), aktiv === k, () => onwahl(k))}{/each}
<!-- Leon 14.12.: „Mehr ▾“ nahm zu viel Platz – liegt der gewählte Reiter im Menü, steht er als normaler Reiter da;
     das Menü selbst ist nur noch ein kleines ⋯ (im Einfach-Modus ganz weg, wenn nichts versteckt ist) -->
{#if aktivImMehr}{@render knopf(aktivImMehr[0], aktivImMehr[1](), true, () => {})}{/if}
{#if mehr.length || hat('alles')}
<span class="mehr" bind:this={el}>
  <button class="punkte" class:offen title={mehr.length ? t('tl.mehrN', { n: mehr.length }) : t('tl.pinT')} aria-label={t('tl.mehr')} onclick={() => (offen = !offen)}>⋯{#if mehr.length}<span class="n">{mehr.length}</span>{/if}</button>
  {#if offen}
    <div class="drop" role="menu">
      {#each tabs as [k, label] (k)}
        <div class="zeile">
          <button class="eintrag" class:akt={aktiv === k} onclick={() => { offen = false; onwahl(k); }}>{label()}</button>
          <label class="pin" title={t('tl.pinT')}><input type="checkbox" checked={sichtbar.includes(k)} onchange={(e) => umschalten(k, e.currentTarget.checked)} /></label>
        </div>
      {/each}
      <p class="hinweis">{t('tl.hinweis')}</p>
    </div>
  {/if}
</span>
{/if}

<style>
  .punkte {
    border: none;
    background: none;
    color: var(--muted);
    font-size: 18px;
    line-height: 1;
    padding: 2px 6px 6px;
    border-radius: 6px;
    cursor: pointer;
    position: relative;
  }
  .punkte:hover,
  .punkte.offen {
    background: var(--accent-soft);
    color: var(--text);
  }
  .punkte .n {
    font-size: 10px;
    vertical-align: super;
    margin-left: 1px;
  }
  .mehr {
    position: relative;
    display: inline-block;
  }
  .drop {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 50;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
    padding: 6px;
    min-width: 210px;
  }
  @media (max-width: 700px) {
    .drop {
      position: fixed;
      top: 56px;
      left: 10px;
      right: 10px;
      max-height: 70vh;
      overflow: auto;
    }
  }
  .zeile {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .eintrag {
    flex: 1;
    text-align: left;
    background: none;
    border: 0;
    padding: 5px 8px;
    border-radius: 5px;
    color: var(--text);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }
  .eintrag:hover {
    background: var(--accent-soft);
  }
  .eintrag.akt {
    font-weight: 700;
  }
  .pin {
    padding: 0 4px;
    cursor: pointer;
  }
  .hinweis {
    margin: 6px 4px 2px;
    font-size: 11.5px;
    color: var(--muted);
    max-width: 220px;
  }
</style>
