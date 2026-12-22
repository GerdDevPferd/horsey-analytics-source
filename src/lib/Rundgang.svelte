<script lang="ts">
  // Rundgang zum Mitmachen (Leon 22.12.): kleine Karte am Rand, die sagt, was zu tun ist, und ein Ring um die Stelle.
  // Die App bleibt dabei ganz normal bedienbar; ohne Mitmachen geht es nur über „Überspringen“ weiter.
  import { t, zeigeSan } from './i18n.svelte';
  import { dateiStand } from './files.svelte';
  import { rundgang, station, STATIONEN, weiter, rundgangEnde, hinbringen, amOrt, antwortDa, geuebt } from './rundgang.svelte';
  import { beispielEntfernen, RUNDGANG_PARTIE } from './beispiel';

  let hash = $state(location.hash);
  const s = $derived(station());
  const da = $derived(s ? (void hash, amOrt(hash)) : true);
  /** worauf der Ring zeigt */
  const ziel = $derived(
    !s || !da || s === 'fertig'
      ? ''
      : s === 'finden'
        ? `[data-k="${RUNDGANG_PARTIE}"] [data-rg="ed"]`
        : s === 'analysieren'
          ? `[data-k="${RUNDGANG_PARTIE}"] [data-rg="an"]`
          : s === 'antworten'
            ? '.ed cg-board'
            : '.tr cg-board',
  );
  // Der Ring ist eine Umrandung des Elements selbst: Ein eigener Kasten darüber hinkte beim Scrollen hinterher (Leon 22.12.)
  $effect(() => {
    if (!ziel) return;
    let am: HTMLElement | null = null;
    let gescrollt = false;
    const setzen = () => {
      const el = [...document.querySelectorAll<HTMLElement>(ziel)].find((x) => x.getClientRects().length) ?? null;
      if (el !== am) am?.removeAttribute('data-rundgang-ring');
      am = el;
      if (!el) return;
      if (!el.hasAttribute('data-rundgang-ring')) el.setAttribute('data-rundgang-ring', '');
      if (gescrollt) return;
      gescrollt = true;
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight - (innerWidth <= 700 ? 280 : 0)) el.scrollIntoView({ block: 'center' });
    };
    setzen();
    const id = setInterval(setzen, 200);
    return () => {
      clearInterval(id);
      am?.removeAttribute('data-rundgang-ring');
    };
  });

  // Station „finden“ und „analysieren“: geschafft mit dem Klick auf das Symbol der Partie
  function geklickt(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest?.('[data-rg]') as HTMLElement | null;
    if (!el?.closest(`[data-k="${RUNDGANG_PARTIE}"]`)) return;
    if ((s === 'finden' && el.dataset.rg === 'ed') || (s === 'analysieren' && el.dataset.rg === 'an')) void weiter();
  }
  $effect(() => {
    void dateiStand.n;
    if (s === 'antworten') antwortDa().then((ok) => void (ok && station() === 'antworten' && weiter()));
  });
  $effect(() => {
    if (s !== 'trainieren') return;
    const id = setInterval(() => geuebt().then((ok) => void (ok && station() === 'trainieren' && weiter())), 500);
    return () => clearInterval(id);
  });
</script>

<svelte:window onhashchange={() => (hash = location.hash)} />
<svelte:document onclickcapture={geklickt} />

{#if s}
  <section class="rg panel" aria-live="polite" aria-label={t('rn.titel')}>
    <div class="oben">
      <span class="wo">{s === 'fertig' ? t('rn.titel') : t('rn.nr', { n: rundgang.nr + 1, m: STATIONEN.length - 1 })}</span>
      <button class="zu" onclick={rundgangEnde} title={t('rn.beenden')} aria-label={t('rn.beenden')}>✕</button>
    </div>
    <b>{t(('rn.' + s + 'T') as never)}</b>
    <p>{t(('rn.' + s + (da ? '' : 'W')) as never, { z: zeigeSan('Nd4'), a: zeigeSan('Nxd4') })}</p>
    <div class="knoepfe">
      {#if s === 'fertig'}
        <button onclick={rundgangEnde}>{t('rn.umsehen')}</button>
        <button class="primary" onclick={beispielEntfernen}>{t('bs.eigene')}</button>
      {:else}
        <button class="link" onclick={weiter}>{t('wk.ueberspringen')}</button>
        {#if !da}<button class="primary" onclick={hinbringen}>{t('rn.hin')}</button>{/if}
      {/if}
    </div>
  </section>
{/if}

<style>
  :global([data-rundgang-ring]) {
    outline: 3px solid #f0b400;
    outline-offset: 2px;
    border-radius: 6px;
    animation: rundgang-puls 1.6s ease-in-out infinite;
  }
  @keyframes -global-rundgang-puls {
    50% {
      outline-color: rgba(240, 180, 0, 0.45);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    :global([data-rundgang-ring]) {
      animation: none;
    }
  }
  /* „main .panel“ ist flach; die Karte schwebt und braucht Rand und Schatten */
  .rg {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 180;
    width: 330px;
    box-sizing: border-box;
    padding: 12px 16px 14px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-top: 3px solid #f0b400;
    border-radius: 10px;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.22);
    font-size: 14px;
    line-height: 1.45;
  }
  .oben {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .wo {
    font-size: 12px;
    color: var(--muted);
  }
  .zu {
    border: none;
    background: none;
    color: var(--muted);
    padding: 2px 4px;
  }
  b {
    font-size: 15px;
  }
  p {
    margin: 4px 0 10px;
  }
  .knoepfe {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .link {
    border: none;
    background: none;
    color: var(--muted);
    padding: 4px 6px;
  }
  @media (max-width: 700px) {
    .rg {
      left: 8px;
      right: 8px;
      width: auto;
      bottom: calc(62px + env(safe-area-inset-bottom, 0px));
      padding: 8px 12px 10px;
      font-size: 13.5px;
    }
    p {
      margin: 2px 0 6px;
    }
  }
</style>
