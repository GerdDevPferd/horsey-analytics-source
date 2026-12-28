<script lang="ts">
  import { istAktiv } from './ansicht.svelte';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  // Reiterleiste mit „Mehr ▾“ (Leons Liste 31): oft genutzte Reiter stehen direkt da, seltene im Menü.
  // Welche Reiter direkt stehen, legt man im Menü mit dem Häkchen fest (localStorage <speicher>).
  import type { Snippet } from 'svelte';
  import { t } from './i18n.svelte';
  import * as TB from './tasten.svelte';

  import { hat, setProfil, type Profil } from './modus.svelte';
  import { tick, untrack } from 'svelte';
  import { autoAn, autoSetzen, benutzt, direkteReiter, unbenutzt, FRIST_TAGE } from './reiterNutzung';

  interface Props {
    tabs: [string, () => string][];
    aktiv: string;
    onwahl: (k: string) => void;
    /** localStorage-Schlüssel für die direkt sichtbaren Reiter */
    speicher: string;
    /** Reiter, die zu einem nicht gewählten Profil gehören: im Menü erreichbar, ein Klick schaltet das Profil dazu */
    weitere?: { k: string; label: () => string; profil: Profil }[];
    /** Knopf im Stil der jeweiligen Ansicht */
    knopf: Snippet<[string, string, boolean, () => void]>;
  }
  let { tabs, aktiv, onwahl, speicher, weitere = [], knopf }: Props = $props();

  // Häkchen im Menü: true = immer in der Leiste, false = nur im Menü; ohne Eintrag entscheidet die Nutzung (Leon 22.12.)
  const FEST = untrack(() => speicher) + '-fest';
  const bereich = untrack(() => speicher).split('-')[0];
  const lesen = (): Record<string, boolean> => {
    try {
      const v = JSON.parse(localStorage.getItem(FEST) ?? 'null');
      if (v && typeof v === 'object') return v;
      // bis 22.12. stand hier die Liste der sichtbaren Reiter: was abgewählt war, bleibt im Menü
      const alt = JSON.parse(localStorage.getItem(speicher) ?? 'null');
      if (Array.isArray(alt)) return Object.fromEntries(untrack(() => tabs).filter(([k]) => !alt.includes(k)).map(([k]) => [k, false]));
    } catch { /* Standard */ }
    return {};
  };
  let fest = $state(lesen());
  let auto = $state(autoAn());
  let stand = $state(0);
  const sichtbar = $derived.by(() => {
    void stand;
    return direkteReiter(tabs.map(([k]) => k), fest, auto, (k) => unbenutzt(`${bereich}|${k}`));
  });
  // Nutzung merken, sobald der Reiter wirklich zu sehen ist
  $effect(() => {
    if (!ansichtAktiv()) return;
    benutzt(`${bereich}|${aktiv}`);
    untrack(() => stand++);
  });
  const direkt = $derived(tabs.filter(([k]) => sichtbar.includes(k)));
  const mehr = $derived(tabs.filter(([k]) => !sichtbar.includes(k)));
  const aktivImMehr = $derived(mehr.find(([k]) => k === aktiv));
  let offen = $state(false);
  /** am Handy liegt das Menü fest über der Seite, direkt unter der Leiste */
  let oben = $state(56);
  let el = $state<HTMLElement>();

  function umschalten(k: string, an: boolean) {
    if (!an && sichtbar.length < 2) return;
    fest = { ...fest, [k]: an };
    localStorage.setItem(FEST, JSON.stringify(fest));
  }
  async function dazu(w: { k: string; profil: Profil }) {
    offen = false;
    const wahl = onwahl; // die Leiste wird mit dem neuen Profil neu aufgebaut
    setProfil(w.profil, true);
    await tick();
    wahl(w.k);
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
  // Handy: die Leiste rollt quer; der gewählte Reiter soll zu sehen sein
  $effect(() => {
    void aktiv;
    if (ansichtAktiv() && matchMedia('(max-width: 700px)').matches) tick().then(() => el?.parentElement?.querySelector('.active')?.scrollIntoView({ inline: 'center', block: 'nearest' }));
  });
  function aussen(e: PointerEvent) {
    if (offen && el && !el.contains(e.target as Node)) offen = false;
  }
</script>

<svelte:document onpointerdown={aussen} onkeydown={(e) => { if (offen && e.key === 'Escape') offen = false; else taste(e); }} />

{#each direkt as [k, label] (k)}{@render knopf(k, label(), aktiv === k, () => onwahl(k))}{/each}
<!-- Leon 14.12.: „Mehr ▾“ nahm zu viel Platz – liegt der gewählte Reiter im Menü, steht er als normaler Reiter da;
     das Menü selbst ist nur noch ein kleines ▾ (im Einfach-Modus ganz weg, wenn nichts versteckt ist) -->
{#if aktivImMehr}{@render knopf(aktivImMehr[0], aktivImMehr[1](), true, () => {})}{/if}
{#if mehr.length || weitere.length || hat('alles')}
<span class="mehr" bind:this={el}>
  <button class="punkte" class:offen title={mehr.length ? t('tl.mehrN', { n: mehr.length }) : t('tl.pinT')} aria-label={t('tl.mehr')} onclick={(e) => { oben = e.currentTarget.getBoundingClientRect().bottom + 4; offen = !offen; }}>▾{#if mehr.length}<span class="n">{mehr.length}</span>{/if}</button>
  {#if offen}
    <div class="drop" role="menu" style:--oben="{oben}px">
      {#each tabs as [k, label] (k)}
        <div class="zeile">
          <button class="eintrag" class:akt={aktiv === k} onclick={() => { offen = false; onwahl(k); }}>{label()}</button>
          <label class="pin" title={t('tl.pinT')}><input type="checkbox" checked={sichtbar.includes(k)} onchange={(e) => umschalten(k, e.currentTarget.checked)} /></label>
        </div>
      {/each}
      <label class="autom"><input type="checkbox" checked={auto} onchange={(e) => { auto = e.currentTarget.checked; autoSetzen(auto); }} /> {t('tl.auto', { n: FRIST_TAGE })}</label>
      <p class="hinweis">{t('tl.hinweis')}</p>
      {#if weitere.length}
        <p class="hinweis kopf">{t('tl.weitere')}</p>
        {#each weitere as w (w.k)}
          <div class="zeile"><button class="eintrag matt" title={t('tl.weitereT', { p: t(('pf.' + w.profil) as never) })} onclick={() => dazu(w)}>{w.label()}</button></div>
        {/each}
      {/if}
    </div>
  {/if}
</span>
{/if}

<style>
  .autom {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 12.5px;
    margin: 8px 4px 0;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  .drop .kopf {
    max-width: none;
    border-top: 1px solid var(--line);
    padding-top: 8px;
  }
  .eintrag.matt {
    color: var(--muted);
  }
  .punkte {
    border: none;
    background: none;
    color: var(--muted);
    font-size: 18px;
    line-height: 1;
    padding: 0 8px 10px;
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
    padding: 8px;
    min-width: 210px;
  }
  @media (max-width: 700px) {
    /* am Handy bleibt ▾ am rechten Rand stehen, auch wenn die Reiter darunter wegrollen */
    .mehr {
      display: flex;
      align-items: center;
      position: sticky;
      order: 9;
      right: 0;
      z-index: 30;
      background: var(--bg);
    }
    .punkte {
      min-width: 32px;
    }
    .eintrag {
      min-height: 40px;
    }
    .pin {
      padding: 10px;
    }
    .drop {
      position: fixed;
      top: var(--oben);
      left: 10px;
      right: 10px;
      max-height: min(70dvh, calc(100dvh - var(--oben) - 72px - env(safe-area-inset-bottom, 0px)));
      overflow: auto;
    }
  }
  .zeile {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .eintrag {
    flex: 1;
    text-align: left;
    background: none;
    border: 0;
    padding: 4px 8px;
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
    margin: 8px 4px 2px;
    font-size: 11.5px;
    color: var(--muted);
    max-width: 260px;
  }
</style>
