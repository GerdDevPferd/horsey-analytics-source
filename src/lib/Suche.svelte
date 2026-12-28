<script lang="ts">
  // Suche für alles (Strg+K, Leon 24.12.): findet Knöpfe und Einstellungen der offenen Ansicht, alle Reiter, Optionen
  // und Hilfethemen. Die Einträge der Ansicht kommen aus dem Menü ⚙︎ und direkt aus der Seite, damit nichts fehlt.
  import { tick, untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import * as TB from './tasten.svelte';
  import { menue, abschnitte } from './ansichtMenue.svelte';
  import { REITER, OPTIONEN, passt, type Ziel } from './ziele';
  import { HILFE } from './hilfe';
  import { url } from './adressen';
  import { hat, setProfil } from './modus.svelte';
  import { setTheme, theme, type Theme } from './theme.svelte';
  import { t, i18n } from './i18n.svelte';

  interface Eintrag {
    text: string;
    neben?: string;
    auch?: string;
    icon: string;
    taste?: string;
    /** Rang bei gleich guter Übereinstimmung */
    rang: number;
    tun: () => void;
  }
  const tx = (k: string) => t(k as never);
  let q = $state('');
  let wahl = $state(0);
  let hier = $state.raw<Eintrag[]>([]);
  let feld = $state<HTMLInputElement>();
  let vorher: HTMLElement | null = null;

  function zu() {
    menue.suche = false;
  }
  $effect(() => {
    if (!menue.suche) return;
    untrack(async () => {
      menue.offen = false;
      vorher = document.activeElement as HTMLElement | null;
      q = '';
      wahl = 0;
      hier = [];
      await tick();
      feld?.focus();
      hier = ausAnsicht();
    });
  });

  /** Name eines Knopfs oder Felds, ohne Auswahlwerte und Erklär-Fragezeichen */
  function name(el: HTMLElement): string {
    const k = el.cloneNode(true) as HTMLElement;
    k.querySelectorAll('select, input, textarea, kbd, .q, .help-pop, svg').forEach((x) => x.remove());
    const s = (el.matches('select, input') ? '' : (k.textContent ?? '')).replace(/\s+/g, ' ').replace(/[▾▸▴:]+$/, '').trim();
    if (/\p{L}{3}/u.test(s)) return s;
    const feld = el.matches('input, select') ? (el.previousElementSibling?.matches('.lbl') ? el.previousElementSibling.textContent : '') || el.getAttribute('placeholder') : '';
    return (feld || el.getAttribute('aria-label') || el.title.split(/[.:]/)[0]).replace(/\s*\([^)]*\)$/, '').trim();
  }
  const ZUG = /^[\d.…\s]*(O-O|[KQRBNDTLS]?[a-h]?[1-8]?x?[a-h][1-8])/;

  function zeigen(el: HTMLElement) {
    el.scrollIntoView({ block: 'center' });
    el.classList.add('gefunden');
    setTimeout(() => el.classList.remove('gefunden'), 2500);
    (el.matches('select, input') ? el : el.querySelector<HTMLElement>('input, select, button, textarea, a'))?.focus({ preventScroll: true });
  }
  function ausAnsicht(): Eintrag[] {
    const out: Eintrag[] = [];
    const da = new Set<string>();
    const dazu = (e: Eintrag) => {
      const s = e.text.toLowerCase();
      if (!e.text || e.text.length > 70 || da.has(s)) return;
      da.add(s);
      out.push(e);
    };
    for (const a of abschnitte()) for (const p of a.punkte?.() ?? []) if (!p.aus) dazu({ text: p.text, neben: a.titel(), icon: p.icon === 'lichess' ? 'ext' : p.icon, taste: p.taste, rang: 5, tun: p.tun });
    for (const el of document.querySelectorAll<HTMLElement>('main :is(button, a.button, label, summary, select, input[placeholder])')) {
      const imMenue = !!el.closest('.am-inhalt');
      if (el.closest('.am-p, .am-knopf, .cg-wrap') || (el.matches('select, input') && el.closest('label')) || (!imMenue && !el.offsetParent) || (el as HTMLButtonElement).disabled) continue;
      const n = name(el);
      if (ZUG.test(n)) continue;
      const einstellung = el.matches('select, input') || (el.tagName === 'LABEL' && !el.querySelector('input[type=file]'));
      const neben = imMenue ? (el.closest('section')?.querySelector('h4')?.textContent ?? '') : t('mn.hier');
      dazu({
        text: n,
        neben,
        icon: einstellung ? 'settings' : 'next',
        rang: 4,
        tun: async () => {
          if (!einstellung) return el.click();
          if (!imMenue) return zeigen(el);
          menue.offen = true;
          await tick();
          // die Suche ist zu, das Menü bleibt dabei stehen; gesucht wird neu, falls es neu aufgebaut wurde
          const neu = [...document.querySelectorAll<HTMLElement>('.am-inhalt :is(label, select, input[placeholder])')].find((x) => name(x) === n);
          if (neu) zeigen(neu);
        },
      });
    }
    return out;
  }

  async function geheZu(z: Ziel) {
    if (z.profil && !hat(...z.profil)) {
      setProfil(z.profil[0], true);
      await tick();
    }
    location.hash = z.hash;
  }
  async function zurOption(gruppe: string, k: string) {
    localStorage.setItem('op-gruppe', gruppe);
    location.hash = '#settings';
    dispatchEvent(new Event('op-gruppe'));
    const n = tx(k);
    for (let i = 0; i < 20; i++) {
      await new Promise((ok) => setTimeout(ok, 50));
      const el = [...document.querySelectorAll<HTMLElement>('.einst .lab, .einst h2')].find((x) => x.offsetParent && name(x) === n);
      if (el) return zeigen(el.closest<HTMLElement>('.zeile') ?? el);
    }
  }
  const DESIGN: Theme[] = ['light', 'dark', 'system'];
  const ueberall = $derived.by<Eintrag[]>(() => {
    if (!menue.suche) return [];
    const nav: Record<string, string> = { '#start': 'nav0', '#trainer/openings': 'nav1', '#editor': 'nav2', '#games/tab-list': 'nav3', '#analysis': 'nav4', '#export': 'nav5', '#help': 'hilfe', '#settings': 'optionen' };
    return [
      ...REITER.map((z) => ({ text: tx(z.k), neben: z.in ? tx(z.in) : '', auch: z.auch, icon: z.icon, taste: nav[z.hash], rang: 3, tun: () => void geheZu(z) })),
      ...DESIGN.filter((d) => d !== theme.value).map((d) => ({ text: t('mn.design', { d: tx('theme.btn.' + d) }), auch: 'dark light theme', icon: d, rang: 2, tun: () => void setTheme(d) })),
      ...Object.entries(OPTIONEN).flatMap(([g, l]) => l.map(([k, auch]) => ({ text: tx(k), neben: `${t('nav.settings')} › ${tx('op.g.' + g)}`, auch, icon: 'settings', rang: 2, tun: () => void zurOption(g, k) }))),
      ...HILFE.map((x) => ({ text: (i18n.lang === 'en' ? x.en : x.de).t, neben: t('nav.help'), icon: 'help', rang: 1, tun: () => void (location.hash = url('#hilfe/' + x.a)) })),
    ];
  });
  const treffer = $derived.by(() => {
    if (!q.trim()) return [...hier.filter((e) => e.rang === 5), ...ueberall.filter((e) => e.taste)];
    return [...hier, ...ueberall]
      .map((e) => ({ e, p: passt(q, e.text, `${e.neben ?? ''} ${e.auch ?? ''}`) }))
      .filter((x) => x.p)
      .sort((a, b) => b.p + b.e.rang - (a.p + a.e.rang))
      .slice(0, 40)
      .map((x) => x.e);
  });
  const akt = $derived(Math.min(wahl, treffer.length - 1));
  const kuerzel = (id?: string) => (id && TB.belegung(id) ? TB.zeige(TB.belegung(id), i18n.lang === 'en') : '');

  async function nimm(e: Eintrag) {
    zu();
    await tick();
    e.tun();
  }
  function taste(e: KeyboardEvent) {
    e.stopPropagation(); // sonst reagiert die Ansicht dahinter
    if (e.key === 'Escape' || TB.ist(e, 'suche')) {
      e.preventDefault();
      zu();
      vorher?.focus?.();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      wahl = (akt + (e.key === 'ArrowDown' ? 1 : -1) + treffer.length) % Math.max(1, treffer.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (treffer[akt]) nimm(treffer[akt]);
    }
  }
  $effect(() => {
    void akt;
    void treffer;
    document.querySelector('.su [aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  });
</script>

{#if menue.suche}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="grund" onclick={(e) => { if (e.target === e.currentTarget) zu(); }}>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="su" role="dialog" aria-label={t('mn.suche')} tabindex="-1" onkeydown={taste}>
      <input type="search" bind:this={feld} bind:value={q} oninput={() => (wahl = 0)} placeholder={t('mn.platz')} aria-label={t('mn.suche')} autocomplete="off" spellcheck="false" />
      <div class="liste" role="listbox" aria-label={t('mn.suche')}>
        {#each treffer as e, i (e)}
          <button type="button" role="option" aria-selected={i === akt} onclick={() => nimm(e)}>
            <Icon name={e.icon} size={16} />
            <span class="text">{e.text}</span>
            {#if e.neben}<span class="neben-t">{e.neben}</span>{/if}
            {#if kuerzel(e.taste)}<kbd>{kuerzel(e.taste)}</kbd>{/if}
          </button>
        {:else}
          <p>{t('mn.nichts')}</p>
        {/each}
      </div>
    </div>
  </div>
{/if}

<style>
  .grund {
    position: fixed;
    inset: 0;
    z-index: 300;
    background: rgba(0, 0, 0, 0.25);
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding: min(14vh, 120px) 16px 16px;
  }
  .su {
    width: min(600px, 100%);
    max-height: min(520px, 100%);
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.28);
    overflow: hidden;
  }
  input {
    flex: none;
    border: none;
    border-bottom: 1px solid var(--line);
    border-radius: 0;
    background: none;
    padding: 14px 16px;
    font-size: 17px;
    outline: none;
  }
  .liste {
    overflow: auto;
    padding: 8px;
  }
  .liste button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 8px;
    border: none;
    border-radius: 5px;
    background: none;
    color: var(--text);
    text-align: left;
    font-size: 14px;
  }
  .liste button:hover {
    background: color-mix(in srgb, var(--accent-soft) 50%, transparent);
  }
  .liste button[aria-selected='true'] {
    background: var(--accent-soft);
  }
  .text {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .neben-t,
  kbd {
    flex: 0 1 auto;
    min-width: 0;
    font: inherit;
    font-size: 12px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  kbd {
    flex: none;
    margin-left: 8px;
  }
  p {
    margin: 8px;
    color: var(--muted);
  }
  @media (max-width: 700px) {
    .grund {
      padding: calc(8px + env(safe-area-inset-top, 0px)) 8px 8px;
    }
    .su {
      max-height: 60dvh;
    }
    .liste button {
      min-height: 44px;
    }
    kbd {
      display: none;
    }
  }
</style>
